// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {Session} from '../extension/content/session';
import {BrowserStorage,Repository} from '../extension/storage/store';
import {action,response} from '../extension/assistant/schema';
import {interpret} from '../extension/assistant/interpret';
import {groundPlan} from '../extension/assistant/grounding';
let session:Session;afterEach(()=>{session?.destroy();localStorage.clear();vi.restoreAllMocks();});
async function setup(){document.body.innerHTML='<main id="app"><nav id="nav"><a href="/">Home</a><a href="/help">Help</a></nav><section id="cards" style="display:flex;overflow:hidden"><article style="width:900px;min-width:900px;flex-shrink:0"><h2>Select Group</h2><button>General</button></article><article style="width:900px;min-width:900px;flex-shrink:0"><h2>Product</h2><p>Track priorities and discuss product updates.</p></article><article style="width:900px;min-width:900px;flex-shrink:0"><h2>Design</h2></article><article style="width:900px;min-width:900px;flex-shrink:0"><h2>Engineering</h2></article></section></main>';session=new Session(document.getElementById('app')!,new Repository(new BrowserStorage()),new URL('https://example.test/page'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});}
const context=async()=>(await session.dispatch({type:'assistantContext'})).assistant!.context!;
it('resolves the converted navigation as the header despite an unrelated selection and restores its separator after save/load',async()=>{
 await setup();let c=await context();const nav=c.regions!.find(r=>r.kind==='navigation')!;await session.dispatch({type:'assistantApply',token:c.token,plan:{...response('edit','Header',[action('layout',[nav.ref],{layout:'header'})]),scope:'page'}});
 document.querySelector('article h2')!.dispatchEvent(new MouseEvent('click',{bubbles:true}));c=await context();const plan=groundPlan('add a dark blue line under the header',c,response('edit','Added the line.',[action('style',[nav.ref],{style:{borderBottomColor:'#102a56',borderBottomStyle:'solid',borderBottomWidth:2}})]));expect(plan.status).toBe('edit');await session.dispatch({type:'assistantApply',token:c.token,plan});expect(document.getElementById('nav')!.style.borderBottomColor).toBe('rgb(16, 42, 86)');expect(document.getElementById('cards')!.style.borderBottomWidth).toBe('');await session.dispatch({type:'saveTemporary'});const record=(await session.repository.get(session.workflow.id))!;await session.dispatch({type:'loadRecord',record});expect(document.getElementById('nav')!.style.borderBottomWidth).toBe('2px');
});
it('counts generated text-only panels with the original card in the same grid',async()=>{
 await setup();for(const card of [...document.getElementById('cards')!.children].slice(1))card.remove();let c=await context();const original=c.elements.find(e=>e.tag==='article')!;
 await session.dispatch({type:'assistantApply',token:c.token,plan:response('edit','Added sections',['Product Track priorities and discuss product updates.','Marketing Plan campaigns and coordinate upcoming launches.','Design Team Share ideas and organize design projects.'].map(text=>action('create',[original.ref],{element:'panel',text,position:'after'})))});
 c=await context();const plan=interpret('they needs to be visible - grid meaning 2x2',c)!;expect(plan.status).toBe('edit');expect(c.groups!.find(group=>group.ref===plan.actions[0].targets[0])!.members).toHaveLength(4);
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockImplementation(function(this:Element){let x=0,y=0,width=0,height=0;if(this.isConnected&&this.id==='cards'){width=1000;height=500;}else if(this.isConnected&&this.parentElement?.id==='cards'){const index=[...this.parentElement.children].indexOf(this);x=index%2*512;y=Math.floor(index/2)*224;width=488;height=200;}return {x,y,width,height,top:y,left:x,right:x+width,bottom:y+height,toJSON(){return {};}};});
 await session.dispatch({type:'assistantApply',token:c.token,plan});expect(document.getElementById('cards')!.children).toHaveLength(4);
});
