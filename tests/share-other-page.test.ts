// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://app.example.test/groups/1/feedback"}
// Dec 5: in a shared link, the My Feedback card did nothing. The card led to another page of the app, where the changes
// were made, and the link only carried a copy of the page it was shared from. Each app page of a flow is now copied while
// the person works there, and the link opens that copy when the flow moves to it.
import {it,expect,vi} from 'vitest';
import {stableLocator} from '../extension/content/locator';
import {publicSnapshot,capturePage,type PageCopy} from '../extension/content/publicSnapshot';
import type {Workflow} from '../extension/shared/model';
const origin='https://app.example.test',activity=origin+'/groups/1?activity=5',feedback=origin+'/groups/1/feedback';
const now=new Date().toISOString();
const pageA='<main><h2>Activity Five</h2><section class="Feedback"><h4>My Feedback</h4><p>Open your feedback</p></section></main>';
const pageB='<main><h2>Feedback</h2><p class="summary">Old summary</p><button>Back</button></main>';
function flow():Workflow{
 document.body.innerHTML=pageA;const card=stableLocator(document.querySelector('section')!);
 document.body.innerHTML=pageB;const summary=stableLocator(document.querySelector('.summary')!),back=stableLocator(document.querySelector('button')!);
 return {schemaVersion:1,id:'w1',name:'Groups',origin,route:'/groups/1?activity=1',createdAt:now,updatedAt:now,entry:'s0',maxStates:30,states:[
  {id:'s0',title:'Existing application',parent:null,view:'base',operations:[]},
  {id:'s1',title:'Activity 5',parent:'s0',view:'base',liveURL:activity,operations:[{id:'t1',kind:'trigger',target:card,source:'src-card'}]},
  {id:'s2',title:'My Feedback',parent:'s1',view:'base',liveURL:feedback,operations:[{id:'o2',kind:'text',target:summary,text:'New feedback summary'},{id:'t2',kind:'trigger',target:back,source:'src-back'}]}],
  edges:[{id:'e1',from:'s1',source:'src-card',to:'s2'},{id:'e2',from:'s2',source:'src-back',to:'s1'}]} as unknown as Workflow;
}
async function play(html:string,w:Workflow){
 vi.resetModules();
 document.documentElement.innerHTML=html.replace(/^<!doctype html>/i,'').replace(/^<html>|<\/html>$/g,'');
 const data=document.createElement('script');data.type='application/json';data.id='wandel-public';data.textContent=JSON.stringify(w);document.body.append(data);
 await import('../extension/public/player');
 await vi.waitFor(()=>expect([...document.documentElement.children].some(node=>node.shadowRoot?.querySelector('nav[aria-label="Prototype screens"]'))).toBe(true));
}
it('a card that leads to another app page opens that page, with its changes, in the shared link',async()=>{
 const r=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:40,width:120,height:40,toJSON(){}} as DOMRect;};
 try{
  for(const mask of [false,true]){
   const w=flow();
   // Kept while the person was on the feedback page.
   document.body.innerHTML=pageB;const copy:PageCopy=capturePage(document,w,new Map(),'s2',feedback);
   expect(copy.page).toBe('s2');expect(copy.html).toContain('Old summary');
   // Shared from the activity page.
   document.body.innerHTML=pageA;const snapshot=publicSnapshot(document,w,new Map(),mask,activity,'s1',[copy]);
   expect(snapshot.missingPages).toEqual([]);expect(snapshot.html).toContain('data-wandel-page="s2"');
   if(mask)expect(snapshot.html).not.toContain('Old summary');
   await play(snapshot.html,snapshot.workflow);
   expect(document.querySelector('template')).toBeNull();
   document.querySelector('section')!.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
   await vi.waitFor(()=>expect(document.querySelector('.summary')?.textContent).toBe('New feedback summary'));
   expect(document.querySelector('section')).toBeNull();
   // And back again, to the activity page as it was.
   document.querySelector('main button')!.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
   await vi.waitFor(()=>expect(document.querySelector('section.Feedback')).not.toBeNull());
  }
 }finally{Element.prototype.getBoundingClientRect=r;}
});
it('names the pages a link leaves out because no copy was kept',()=>{
 const w=flow();document.body.innerHTML=pageA;
 const snapshot=publicSnapshot(document,w,new Map(),false,activity,'s1',[]);
 expect(snapshot.missingPages).toEqual(['My Feedback']);expect(snapshot.html).not.toContain('data-wandel-page');
});
it('keeps a clean copy of the app page it is on, without the prototype changes, for later shares',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository}=await import('../extension/storage/store');
 class Memory{private v=new Map<string,unknown>();async read(k:string){return this.v.get(k);}async write(k:string,x:unknown){this.v.set(k,x);}async remove(k:string){this.v.delete(k);}async keys(){return [...this.v.keys()];}}
 const w=flow();document.documentElement.innerHTML='<head></head><body>'+pageB+'</body>';
 const copies:PageCopy[]=[];
 const session=new Session(document.body,new Repository(new Memory()),new URL(feedback),{pageCopies:{write:async copy=>{copies.push(copy);},read:async()=>copies}});
 try{
  await session.init();await session.dispatch({type:'loadRecord',record:{draft:w,enabled:true,currentVersion:0,versions:[]}});
  expect(session.snapshot().stateId).toBe('s2');
  await vi.waitFor(()=>expect(copies).toHaveLength(1),{timeout:6000,interval:200});
  expect(copies[0]).toMatchObject({workflowId:'w1',page:'s2',url:feedback});
  expect(copies[0].html).toContain('Old summary');expect(copies[0].html).not.toContain('New feedback summary');
  expect(Object.keys(copies[0].stamps)).toHaveLength(2);
 }finally{session.destroy();}
},10000);
