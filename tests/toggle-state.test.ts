// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {Behaviors,type Effect} from '../extension/content/behavior';
const click=(b:Behaviors,el:Element)=>{for(const entry of b.forClick(el)||[])b.run(entry.effects,entry.key);};
it('a toggle trigger turns its icon with the state and marks itself expanded',()=>{
 document.body.innerHTML='<button id="t">Details <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button><div id="p">Body</div>';
 const b=new Behaviors(),t=document.getElementById('t')!,p=document.getElementById('p')!,svg=t.querySelector('svg')!;
 b.add(p,'load',[{action:'hide',el:p}],'load');b.add(t,'click',[{action:'toggle',el:p}],'click');
 click(b,t);expect(p.style.display).toBe('');expect(svg.style.getPropertyValue('rotate')).toBe('180deg');expect(t.getAttribute('aria-expanded')).toBe('true');
 click(b,t);expect(p.style.display).toBe('none');expect(svg.style.getPropertyValue('rotate')).toBe('');expect(t.getAttribute('aria-expanded')).toBe('false');
 b.reset();expect(t.hasAttribute('aria-expanded')).toBe(false);expect(svg.getAttribute('style')).toBeNull();
});
it('swaps an arrow or plus glyph, and leaves the trigger alone when the plan relabels it',()=>{
 document.body.innerHTML='<div class="h"><span id="t">Checklist</span><span>+</span></div><ul id="l"><li>a</li></ul><button id="u">More ▾</button><p id="q">x</p>';
 const b=new Behaviors(),t=document.getElementById('t')!,l=document.getElementById('l')!,sign=t.nextElementSibling!;
 b.add(t,'click',[{action:'toggle',el:l}],'k1');
 click(b,t);expect(l.style.display).toBe('none');expect(sign.textContent).toBe('−');
 click(b,t);expect(sign.textContent).toBe('+');
 const u=document.getElementById('u')!,q=document.getElementById('q')!;
 b.add(u,'click',[{action:'toggle',el:q},{action:'text',el:u,value:'More ▾|Less ▴'}],'k2');
 click(b,u);expect(u.textContent).toBe('Less ▴');
});
it('a summary starts short and expands back to the full original wording on click',()=>{
 document.body.innerHTML='<ul><li><label id="i">Confirm the learner <b>completed</b> every step of the practice session before marking done</label></li></ul>';
 const b=new Behaviors(),i=document.getElementById('i')!,full=i.textContent;
 const effects:Effect[]=[{action:'text',el:i,value:'Confirm steps done|{original}'}];
 b.add(i,'click',effects,'sum');expect(i.textContent).toBe('Confirm steps done');
 click(b,i);expect(i.textContent).toBe(full);expect(i.querySelector('b')!.textContent).toBe('completed');
 click(b,i);expect(i.textContent).toBe('Confirm steps done');
 b.reset();expect(i.textContent).toBe(full);
});
