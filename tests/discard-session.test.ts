// Discard changes and Start fresh against a real session (Dec 3: "Discard changes doesn't seem to be working").
// @vitest-environment jsdom
import {it,expect,beforeEach,afterEach} from 'vitest';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {response,action} from '../extension/assistant/schema';
import {copyLabel} from '../extension/content/tabClipboard';
let session:Session,rect:typeof Element.prototype.getBoundingClientRect;
beforeEach(async()=>{
 rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:40,width:120,height:40,toJSON(){}} as DOMRect;};
 localStorage.clear();document.body.innerHTML='<main><h2 id="title">Activities</h2><p>Body</p></main>';
 session=new Session(document.querySelector('main')!,new Repository(new BrowserStorage()),new URL('https://app.example.test/home'),{assistantEnabled:true});
 await session.init();await session.dispatch({type:'edit'});
});
afterEach(()=>{session.destroy();Element.prototype.getBoundingClientRect=rect;});
async function rename(text:string){
 const c=(await session.dispatch({type:'assistantContext'})).assistant!.context!;const h=c.elements.find(e=>e.tag==='h2')!;
 await session.dispatch({type:'assistantApply',token:c.token,plan:response('edit','Renamed.',[action('text',[h.ref],{text})])}).catch(e=>{if(!/^Preview kept/.test((e as Error).message))throw e;});
}
const heading=()=>[...document.querySelectorAll('h2')].filter(h=>(h as HTMLElement).offsetParent!==undefined).map(h=>h.textContent).join('|');
it('discards unsaved changes on a flow that was never saved',async()=>{
 await rename('Weekly Review');expect(heading()).toContain('Weekly Review');expect(session.snapshot().dirty).toBe(true);
 await session.dispatch({type:'reset'});
 expect(heading()).not.toContain('Weekly Review');
 // Nothing is left to save, and Undo brings the change back.
 expect(session.snapshot().dirty).toBe(false);expect(session.snapshot().canUndo).toBe(true);
 await session.dispatch({type:'undo'});expect(heading()).toContain('Weekly Review');expect(session.snapshot().dirty).toBe(true);
});
it('discards back to the last saved version',async()=>{
 await rename('Weekly Review');await session.dispatch({type:'save'});expect(session.snapshot().dirty).toBe(false);
 await rename('Monthly Review');expect(session.snapshot().dirty).toBe(true);
 const s=session.snapshot();await session.dispatch({type:'restore',version:s.currentVersion});
 expect(heading()).toContain('Weekly Review');expect(heading()).not.toContain('Monthly');expect(session.snapshot().dirty).toBe(false);
});
it('starts fresh',async()=>{
 await rename('Weekly Review');await session.dispatch({type:'new',discard:true});
 expect(heading()).not.toContain('Weekly Review');
});

it('names a copied card by its heading, not its run-together text',()=>{
 const card=document.createElement('section');card.innerHTML='<h3>Takeaways</h3><small>Last updated at 8:16 on Nov 10, 2026</small><p>Here’s what I got</p>';
 expect(copyLabel(card)).toBe('Takeaways');
 const plain=document.createElement('div');plain.innerHTML='<span>Due</span>\n<span>Friday</span>';expect(copyLabel(plain)).toBe('Due Friday');
});
