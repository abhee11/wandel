// @vitest-environment jsdom
// Dec 4: shared links showed the original page with none of the changes. The flow started on one M2 activity and was
// shared from another (a live screen of the flow): the link replayed the first screen's edits on the other page's copy.
import {it,expect} from 'vitest';
import {publicSnapshot} from '../extension/content/publicSnapshot';
import {Session} from '../extension/content/session';
import {Repository,type StorageAdapter} from '../extension/storage/store';
import type {Workflow} from '../extension/shared/model';
class Memory implements StorageAdapter{private v=new Map<string,unknown>();async read(k:string){return this.v.get(k);}async write(k:string,x:unknown){this.v.set(k,x);}async remove(k:string){this.v.delete(k);}async keys(){return [...this.v.keys()];}}
const origin='https://app.example.test',first=origin+'/groups/1?activity=1',other=origin+'/groups/1?activity=5';
const heading=(name:string)=>({ancestorTags:['main','body','html'],tag:'h2',role:'heading',name,text:name,attrs:{},parent:{tag:'main',id:'',role:'main',label:''},previous:'',next:''});
const now=new Date().toISOString();
const workflow={schemaVersion:1,id:'w1',name:'Groups',origin,route:'/groups/1?activity=1',createdAt:now,updatedAt:now,entry:'s1',maxStates:30,edges:[],states:[
 {id:'s1',title:'Existing application',parent:null,view:'base',operations:[{id:'o1',kind:'text',target:heading('Activity One'),text:'First screen edit'}]},
 {id:'s2',title:'Activity 5',parent:'s1',view:'base',liveURL:other,operations:[{id:'o2',kind:'text',target:heading('Activity Five'),text:'Weekly Review'}]}]} as unknown as Workflow;

async function view(snapshot:{html:string;workflow:Workflow}){
 // As the published page: the frozen copy, then the player.
 document.documentElement.innerHTML=snapshot.html.replace(/^<!doctype html>/i,'').replace(/^<html>|<\/html>$/g,'');
 const w=snapshot.workflow,session=new Session(document.body,new Repository(new Memory()),new URL(w.origin+w.route),{viewer:true});
 await session.init();await session.dispatch({type:'loadRecord',record:{draft:w,enabled:true,currentVersion:0,versions:[]}});await session.dispatch({type:'replay'});
 return session;
}
it('shows the changes of the screen the link was shared from',async()=>{
 const r=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:40,width:120,height:40,toJSON(){}} as DOMRect;};
 try{
  document.body.innerHTML='<main><h2>Activity Five</h2><p>Cards</p></main>';
  const snapshot=publicSnapshot(document,workflow,new Map(),false,other,'s2');
  const session=await view(snapshot);
  expect(document.querySelector('h2')!.textContent).toBe('Weekly Review');session.destroy();
  // The screen on the first page can't open in this copy, and says so.
  expect(snapshot.skippedScreens).toBe(1);
  // Shared from the first screen, the link shows that screen's edits as before.
  document.documentElement.innerHTML='<head></head><body><main><h2>Activity One</h2></main></body>';
  const fromFirst=publicSnapshot(document,workflow,new Map(),false,first,'s1');const again=await view(fromFirst);
  expect(document.querySelector('h2')!.textContent).toBe('First screen edit');again.destroy();
 }finally{Element.prototype.getBoundingClientRect=r;}
});
