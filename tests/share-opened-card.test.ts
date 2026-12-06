// @vitest-environment jsdom
// Dec 6: still nothing clicked in the shared link. The changes were inside My Feedback's details, which the app draws only
// after the card is clicked, so the copy had nothing for them to land on and no way to open the card. Before sharing, Wandel
// now tries the page's clickable things until those changes appear, records that state (and the switches inside it), and
// puts the page back; the link opens the recorded state when the card is clicked.
import {it,expect,vi} from 'vitest';
import {stableLocator} from '../extension/content/locator';
import {publicSnapshot,captureNative} from '../extension/content/publicSnapshot';
import type {Workflow} from '../extension/shared/model';
const origin='https://app.example.test',page=origin+'/groups/1?activity=4',now=new Date().toISOString();
const texts:Record<string,string>={Engagement:'You drew contributions from many students.','Talk Time':'You used lots of quick questions.'};
const home='<section class="Takeaways" style="cursor:pointer"><h4>Takeaways</h4><p>Summary</p></section><article class="Feedback" style="cursor:pointer"><h4>My Feedback</h4><blockquote>Shao can’t change what he says, right?</blockquote></article><button>Delete recording</button>';
/** Like the app: cards open views in place; the feedback view has a slider and a close button. */
function app(){
 const main=document.createElement('main');document.body.replaceChildren(main);
 const wire=()=>{
  main.querySelector('.Feedback')?.addEventListener('click',()=>detail('Engagement'));
  main.querySelector('.Takeaways')?.addEventListener('click',()=>{main.innerHTML='<div class="Insights"><h3>Insights</h3><button aria-label="Close">×</button></div>';main.querySelector('button')!.addEventListener('click',()=>{main.innerHTML=home;wire();});});
 };
 const detail=(item:string)=>{main.innerHTML=`<article class="FeedbackDetail"><h3>My Feedback</h3><div class="Slider">${Object.keys(texts).map(name=>`<button aria-label="Select ${name}" aria-pressed="${name===item}">${name}</button>`).join('')}</div><p class="Text">${texts[item]}</p><button aria-label="Close">×</button></article>`;
  for(const b of main.querySelectorAll<HTMLButtonElement>('.Slider button'))b.addEventListener('click',()=>detail(b.textContent!));
  main.querySelector('[aria-label=Close]')!.addEventListener('click',()=>{main.innerHTML=home;wire();});};
 main.innerHTML=home;wire();
 return {open:()=>detail('Engagement'),close:()=>{main.innerHTML=home;wire();}};
}
async function play(html:string,w:Workflow){
 vi.resetModules();(window as unknown as {wandelNative?:AbortController}).wandelNative?.abort();
 document.documentElement.innerHTML=html.replace(/^<!doctype html>/i,'').replace(/^<html>|<\/html>$/g,'');
 const data=document.createElement('script');data.type='application/json';data.id='wandel-public';data.textContent=JSON.stringify(w);document.body.append(data);
 await import('../extension/public/player');
 await vi.waitFor(()=>expect([...document.documentElement.children].some(node=>node.shadowRoot?.querySelector('nav'))).toBe(true));
}
const click=(el:Element|null)=>el!.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
it('a card whose details hold the changes opens in the shared link, with its slider and a way back',async()=>{
 const r=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){const big=(this as Element).matches('section,article');return {x:0,y:0,top:0,left:0,right:big?600:80,bottom:big?300:30,width:big?600:80,height:big?300:30,toJSON(){}} as DOMRect;};
 try{
  const live=app();const deleted=vi.fn();document.querySelector('main>button')!.addEventListener('click',deleted);
  // The changes were made with the card open.
  live.open();
  const w={schemaVersion:1,id:'w1',name:'Groups',origin,route:'/groups/1?activity=4',createdAt:now,updatedAt:now,entry:'s1',maxStates:30,edges:[],states:[
   {id:'s1',title:'Existing application',parent:null,view:'base',operations:[
    {id:'o1',kind:'css',target:stableLocator(document.querySelector('.Slider')!),css:'display:grid;gap:0'},
    {id:'o2',kind:'text',target:stableLocator(document.querySelector('.FeedbackDetail h3')!),text:'Your feedback'}]}]} as unknown as Workflow;
  live.close();deleted.mockClear();
  const native=await captureNative(document,w,new Map(),'s1',5,300);
  // The live page is back as it was, and nothing risky was clicked.
  expect(document.querySelector('.Feedback blockquote')).not.toBeNull();expect(document.querySelector('.Insights')).toBeNull();expect(deleted).not.toHaveBeenCalled();
  expect(native.opened).toHaveLength(1);expect(native.variants.length).toBeGreaterThanOrEqual(2);
  const snapshot=publicSnapshot(document,w,new Map(),false,page,'s1',[],native.variants,native.opened,native.stamps);native.cleanup();
  expect(document.querySelector('[data-testid]')).toBeNull();
  await play(snapshot.html,snapshot.workflow);
  expect(document.querySelector('.FeedbackDetail')).toBeNull();
  click(document.querySelector('.Feedback blockquote'));
  await vi.waitFor(()=>expect(document.querySelector('.FeedbackDetail h3')?.textContent).toBe('Your feedback'));
  expect(document.querySelector<HTMLElement>('.Slider')!.style.display).toBe('grid');
  click(document.querySelector('[aria-label="Select Talk Time"]'));
  await vi.waitFor(()=>expect(document.querySelector('.Text')?.textContent).toBe(texts['Talk Time']));
  await vi.waitFor(()=>expect(document.querySelector<HTMLElement>('.Slider')!.style.display).toBe('grid'));
  expect(document.querySelector('.FeedbackDetail h3')!.textContent).toBe('Your feedback');
  click(document.querySelector('[aria-label=Close]'));
  await vi.waitFor(()=>expect(document.querySelector('.Feedback blockquote')).not.toBeNull());
 }finally{Element.prototype.getBoundingClientRect=r;}
});
