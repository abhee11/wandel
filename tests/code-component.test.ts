// @vitest-environment jsdom
import {it,expect,beforeEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {describe as describeElement} from '../extension/content/locator';
import {selectorPath} from '../extension/content/selectorPath';
import {Renderer} from '../extension/content/renderer';
import {createWorkflow,addOperation} from '../extension/prototype/engine';
import type {Operation} from '../extension/shared/model';

// The made-up My Feedback card, with its tabs wired like M2's React code: only the app's own tabs have handlers.
const texts:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'};
function page(){
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8').replace(/^<!--.*?-->\n/,'');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,tabs=new Map([...root.querySelectorAll<HTMLElement>('.Metric-sc-31')].map(tab=>[tab,tab.dataset.metric!]));
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');const metric=tab&&tabs.get(tab);if(!metric)return;
  for(const [el] of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');root.querySelector('.FeedbackText-sc-40')!.textContent=texts[metric];});
 return root;
}
const at=(selector:string)=>describeElement(document.querySelector<HTMLElement>(selector)!).locator,path=(selector:string)=>selectorPath(document.querySelector(selector)!,root)!;
// What an AI would write for “add Coverage and Fidelity tabs like Talk Time, each with its own feedback”.
const component=():Operation=>({id:'code-1',kind:'code',title:'Lesson plan metrics',target:at('.Metrics-sc-30'),anchor:path('.Metrics-sc-30'),position:'inside',
 refs:{feedback:path('.FeedbackText-sc-40'),engagement:path('[data-metric=engagement]'),talk:path('[data-metric=talk]')},
 css:'.lp-tab{display:flex;flex-direction:column;align-items:center;width:320px;padding:16px 0;cursor:pointer;border-bottom:4px solid transparent}.lp-score{font-size:40px;font-weight:600}',
 html:'<div class="lp-tab" data-metric="coverage"><span class="lp-score">55%</span><span>LESSON PLAN COVERAGE</span></div><div class="lp-tab" data-metric="fidelity"><span class="lp-score">67%</span><span>LESSON PLAN FIDELITY</span></div>',
 js:`const feedback=wandel.el('feedback'),appTabs=[wandel.el('engagement'),wandel.el('talk')];
  const texts={coverage:'Coverage feedback',fidelity:'Fidelity feedback'};
  const mine=[...wandel.root.querySelectorAll('[data-metric]')];
  const look=(el,on)=>{el.style.borderBottom='4px solid '+(on?'rgb(123, 41, 255)':'transparent');};
  function show(key){wandel.state.set('metric',key);for(const t of mine)look(t,t.dataset.metric===key);if(key in texts){for(const t of appTabs)look(t,false);feedback.textContent=texts[key];}}
  for(const t of mine)t.addEventListener('click',()=>show(t.dataset.metric));
  wandel.onAppClick('.Metric-sc-31',el=>{if(!wandel.root.contains(el)){wandel.state.set('metric','');for(const t of mine)look(t,false);}});
  const saved=wandel.state.get('metric');if(saved&&saved in texts)show(saved);`});
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
const selected=()=>[...document.querySelectorAll<HTMLElement>('.Metric-sc-31,.lp-tab')].filter(t=>t.style.borderBottom.includes('123, 41, 255')).map(t=>t.dataset.metric);
const shown=()=>document.querySelector('.FeedbackText-sc-40')!.textContent;
let root:HTMLElement;
beforeEach(()=>{root=page();});

it('a saved code change builds tabs that switch with the app’s own, one selected at a time',async()=>{
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));w=addOperation(w,w.entry,component());
 expect(r.reconcile(w,w.entry)).toEqual([]);
 const coverage=document.querySelector<HTMLElement>('[data-metric=coverage]')!;expect(coverage.closest('.Metrics-sc-30')).toBeTruthy();
 coverage.click();await tick();expect(selected()).toEqual(['coverage']);expect(shown()).toBe('Coverage feedback');
 document.querySelector<HTMLElement>('[data-metric=fidelity]')!.click();await tick();expect(selected()).toEqual(['fidelity']);expect(shown()).toBe('Fidelity feedback');
 document.querySelector<HTMLElement>('[data-metric=talk]')!.click();await tick();expect(selected()).toEqual(['talk']);expect(shown()).toBe('Talk time feedback');
 expect(r.codeReport()[0].errors).toEqual([]);
});

it('keeps running across re-renders, restarts with its saved choice when the app redraws its parts, and undoes cleanly',async()=>{
 const before=root.innerHTML,data:Record<string,string>={};
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));w=addOperation(w,w.entry,component());
 r.reconcile(w,w.entry,data);document.querySelector<HTMLElement>('[data-metric=coverage]')!.click();await tick();
 const host=document.querySelector('[data-dx-code]');r.reconcile(w,w.entry,data);expect(document.querySelector('[data-dx-code]')).toBe(host);
 // The app redraws its feedback text (as React might), so the component starts again and shows the saved choice.
 const old=document.querySelector('.FeedbackText-sc-40')!,fresh=old.cloneNode(true) as HTMLElement;fresh.textContent=texts.engagement;old.replaceWith(fresh);
 expect(r.reconcile(w,w.entry,data)).toEqual([]);expect(document.querySelector('[data-dx-code]')).not.toBe(host);expect(selected()).toEqual(['coverage']);expect(shown()).toBe('Coverage feedback');
 r.reset();
 // Back to the page as it was before the component, apart from the redraw the app itself did.
 expect(root.innerHTML).toBe(before.replace(/(<p class="FeedbackText-sc-40[^>]*>)[^<]*/,'$1'+texts.engagement));
});

it('a script that fails reports why instead of half-building',()=>{
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));
 w=addOperation(w,w.entry,{...component(),js:'wandel.el("feedback").textContent="x";fetch("https://evil.test");'} as Operation);
 const errors=r.reconcile(w,w.entry);expect(errors.join()).toMatch(/script failed/);expect(document.querySelector('[data-dx-code]')).toBeNull();expect(shown()).not.toBe('x');
});

it('an export keeps a component’s code exactly as written',async()=>{
 const {implementationSpec}=await import('../extension/implementation/brief');
 let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));const op=component() as Extract<Operation,{kind:'code'}>;w=addOperation(w,w.entry,{...op,js:'// first line\n'+op.js});
 const exported=implementationSpec(w).screens[0] as any,change=JSON.stringify(exported);
 expect(change).toContain(JSON.stringify('// first line\n'+op.js).slice(1,-1));
});

it('takeOverClick runs instead of the app’s own handling, and the app gets its clicks back on undo',async()=>{
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));
 w=addOperation(w,w.entry,{...component(),html:'',css:'',js:`wandel.takeOverClick('[data-metric=talk]',()=>{wandel.el('feedback').textContent='Taken over';});`} as Operation);
 r.reconcile(w,w.entry);document.querySelector<HTMLElement>('[data-metric=talk]')!.click();await tick();expect(shown()).toBe('Taken over');
 r.reset();document.querySelector<HTMLElement>('[data-metric=talk]')!.click();await tick();expect(shown()).toBe(texts.talk);
});

it('markup keeps hidden and contenteditable, which components use to show and edit',()=>{
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://replay.test/groups/1/feedback'));
 w=addOperation(w,w.entry,{...component(),html:'<div class="bar" hidden>Bar</div><p class="s" contenteditable="plaintext-only">S</p>',js:''} as Operation);r.reconcile(w,w.entry);
 expect(document.querySelector<HTMLElement>('.bar')!.hidden).toBe(true);expect(document.querySelector('.s')!.getAttribute('contenteditable')).toBe('plaintext-only');
});
