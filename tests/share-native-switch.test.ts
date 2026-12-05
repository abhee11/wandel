// @vitest-environment jsdom
// Dec 5: in a shared link the My Feedback card's Engagement and Talk Time items did nothing. They are the app's own slider:
// its code swaps the feedback text, and a frozen copy has none of that code. Before sharing, Wandel now clicks each of the
// card's own switches once, records what the card shows, puts the page back, and the link replays those states.
import {it,expect,vi} from 'vitest';
import {stableLocator} from '../extension/content/locator';
import {publicSnapshot,captureNative} from '../extension/content/publicSnapshot';
import type {Workflow} from '../extension/shared/model';
const origin='https://app.example.test',page=origin+'/groups/1?activity=5',now=new Date().toISOString();
const texts:Record<string,string>={Engagement:'You drew contributions from many students.','Talk Time':'You used lots of quick questions.'};
/** Like the app: a slider whose buttons re-render the card with the chosen item's feedback. */
function app(){
 document.body.innerHTML='<main><article class="Feedback"></article><button>Delete recording</button></main>';
 const card=document.querySelector('article')!;
 const show=(item:string)=>{card.innerHTML=`<h4>My Feedback</h4><div class="Slider">${Object.keys(texts).map(name=>`<button aria-label="Select ${name}" aria-pressed="${name===item}">${name}</button>`).join('')}</div><p class="Text">${texts[item]}</p>`;
  for(const button of card.querySelectorAll('button'))button.addEventListener('click',()=>show(button.textContent!));};
 show('Engagement');
}
async function play(html:string,w:Workflow){
 vi.resetModules();
 document.documentElement.innerHTML=html.replace(/^<!doctype html>/i,'').replace(/^<html>|<\/html>$/g,'');
 const data=document.createElement('script');data.type='application/json';data.id='wandel-public';data.textContent=JSON.stringify(w);document.body.append(data);
 await import('../extension/public/player');
 await vi.waitFor(()=>expect([...document.documentElement.children].some(node=>node.shadowRoot?.querySelector('nav'))).toBe(true));
}
it('the app’s own slider items still switch the card in a shared link, with the prototype’s changes on each state',async()=>{
 const r=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:40,width:120,height:40,toJSON(){}} as DOMRect;};
 try{
  for(const mask of [false,true]){
   (window as unknown as {wandelNative?:AbortController}).wandelNative?.abort();
   app();const deleted=vi.fn();document.querySelector('main>button')!.addEventListener('click',deleted);
   const w={schemaVersion:1,id:'w1',name:'Groups',origin,route:'/groups/1?activity=5',createdAt:now,updatedAt:now,entry:'s1',maxStates:30,edges:[],states:[
    {id:'s1',title:'Existing application',parent:null,view:'base',operations:[
     {id:'o1',kind:'css',target:stableLocator(document.querySelector('.Slider')!),css:'display:grid;gap:0'},
     {id:'o2',kind:'text',target:stableLocator(document.querySelector('h4')!),text:'Your feedback'}]}]} as unknown as Workflow;
   const native=await captureNative(document,w,new Map(),'s1',5);
   // The live page is back as it was, and nothing outside the card was clicked.
   expect(document.querySelector('.Text')!.textContent).toBe(texts.Engagement);expect(deleted).not.toHaveBeenCalled();
   expect(native.variants.map(v=>v.control)).toHaveLength(2);
   const snapshot=publicSnapshot(document,w,new Map(),mask,page,'s1',[],native.variants);native.cleanup();
   expect(document.querySelector('[data-testid]')).toBeNull();
   if(mask)expect(snapshot.html).not.toContain('quick questions');
   await play(snapshot.html,snapshot.workflow);
   expect(document.querySelector('h4')!.textContent).toBe('Your feedback');
   const pick=(name:string)=>document.querySelector<HTMLElement>(`[aria-label="Select ${name}"],[aria-label="Sample"]:nth-of-type(${name==='Engagement'?1:2})`)!;
   pick('Talk Time').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
   await vi.waitFor(()=>expect(document.querySelector('h4')!.textContent).toBe('Your feedback'));
   if(!mask)expect(document.querySelector('.Text')!.textContent).toBe(texts['Talk Time']);
   expect(document.querySelector<HTMLElement>('.Slider')!.style.display).toBe('grid');
   expect(document.querySelectorAll('button[aria-pressed="true"]')[0]?.textContent===(mask?document.querySelectorAll('.Slider button')[1].textContent:'Talk Time')).toBe(true);
   pick('Engagement').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
   if(!mask)await vi.waitFor(()=>expect(document.querySelector('.Text')!.textContent).toBe(texts.Engagement));
  }
 }finally{Element.prototype.getBoundingClientRect=r;}
});
