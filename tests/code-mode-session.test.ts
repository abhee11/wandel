// @vitest-environment jsdom
import {it,expect,beforeEach,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import type {ComponentAnswer} from '../extension/content/codeMode';
if(!document.elementsFromPoint)document.elementsFromPoint=()=>[];
const texts:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'};
let session:Session|undefined;
beforeEach(()=>{localStorage.clear();document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,tabs=new Map([...root.querySelectorAll<HTMLElement>('.Metric-sc-31')].map(tab=>[tab,tab.dataset.metric!]));
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');const metric=tab&&tabs.get(tab);if(!metric)return;
  for(const [el] of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');root.querySelector('.FeedbackText-sc-40')!.textContent=texts[metric];});});
afterEach(()=>{session?.destroy?.();session=undefined;});
const ref=(html:string,selector:string)=>{const box=document.createElement('div');box.innerHTML=html;return box.querySelector(selector)!.getAttribute('data-w')!;};
const script=(clearOnApp:boolean)=>`const feedback=wandel.el('feedback'),appTabs=[wandel.el('engagement'),wandel.el('talk')];
 const texts={coverage:'Coverage feedback',fidelity:'Fidelity feedback'},mine=[...wandel.root.querySelectorAll('[data-metric]')];
 const look=(el,on)=>{el.style.borderBottom='4px solid '+(on?'rgb(123, 41, 255)':'transparent');};
 function show(key){wandel.state.set('metric',key);for(const t of mine)look(t,t.dataset.metric===key);for(const t of appTabs)look(t,false);feedback.textContent=texts[key];}
 for(const t of mine)t.addEventListener('click',()=>show(t.dataset.metric));
 ${clearOnApp?"wandel.onAppClick('.Metric-sc-31',el=>{if(!wandel.root.contains(el)){wandel.state.set('metric','');for(const t of mine)look(t,false);}});":''}`;
// Written as the AI would: click each tab, then exactly one looks selected and its feedback shows.
const checks=`const tabs=[...document.querySelectorAll('.lp-tab,.Metric-sc-31')];
 const on=t=>getComputedStyle(t).borderBottomColor.includes('123, 41, 255')&&t.style.borderBottom.includes('123, 41, 255');
 for(const first of tabs)for(const tab of tabs){await check.click(first);await check.click(tab);const lit=tabs.filter(on);check.expect(lit.length===1&&lit[0]===tab,'After clicking '+check.text(tab)+', '+lit.length+' tabs look selected.');}
 await check.click(document.querySelector('[data-metric=coverage]'));check.expect(check.text(check.el('feedback'))==='Coverage feedback','Coverage shows the wrong feedback.');`;
async function start(){session=new Session(document.querySelector<HTMLElement>('[data-site-root]')!,new Repository(new BrowserStorage()),new URL('https://app.test/groups/1/feedback'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});return session;}
const answer=(html:string,js:string):ComponentAnswer=>({title:'Lesson plan metrics',replaces:'',anchor:ref(html,'.Metrics-sc-30'),position:'inside',
 html:'<div class="lp-tab" data-metric="coverage">55% LESSON PLAN COVERAGE</div><div class="lp-tab" data-metric="fidelity">67% LESSON PLAN FIDELITY</div>',css:'.lp-tab{cursor:pointer;padding:16px}',js,
 refs:[{name:'feedback',ref:ref(html,'.FeedbackText-sc-40')},{name:'engagement',ref:ref(html,'[data-metric=engagement]')},{name:'talk',ref:ref(html,'[data-metric=talk]')}]});

it('shows the AI the page as HTML it can point into, with the page’s styles',async()=>{
 const s=await start();const {codePage}=await s.dispatch({type:'codeContext'}) as any;
 expect(codePage.html).toMatch(/<div data-w="w\d+" class="[^"]*Metrics-sc-30/);expect(codePage.html).toContain('TALK TIME');expect(codePage.html).not.toMatch(/<script|<style/);
 expect(codePage.components).toEqual([]);
});

it('saves a component whose checks pass, and reports none',{timeout:30000},async()=>{
 const s=await start();const {codePage}=await s.dispatch({type:'codeContext'}) as any;
 const result=await s.dispatch({type:'codeApply',answer:answer(codePage.html,script(true)),checks,token:'t1'}) as any;
 expect(result.codeResult.problems).toEqual([]);expect(document.querySelectorAll('.lp-tab')).toHaveLength(2);
 expect(result.workflow.states[0].operations.at(-1)).toMatchObject({kind:'code',title:'Lesson plan metrics'});
 // The component is listed for the next request, so a fix rewrites it instead of adding another.
 const next=await s.dispatch({type:'codeContext'}) as any;expect(next.codePage.components.map((c:any)=>c.title)).toEqual(['Lesson plan metrics']);expect(next.codePage.html).toContain('wandel-component=');
});

it('catches the tester’s bug: two tabs highlighted after clicking an app tab',{timeout:30000},async()=>{
 const s=await start();const {codePage}=await s.dispatch({type:'codeContext'}) as any;
 const result=await s.dispatch({type:'codeApply',answer:answer(codePage.html,script(false)),checks,token:'t2'}) as any;
 expect(result.codeResult.problems.join('\n')).toMatch(/2 tabs look selected/);
 // The fix rewrites the same component.
 const again=await s.dispatch({type:'codeContext'}) as any;
 const fixed=await s.dispatch({type:'codeApply',answer:{...answer(again.codePage.html,script(true)),replaces:result.codeResult.id,anchor:'',refs:[]},checks,token:'t3'}) as any;
 expect(fixed.codeResult).toMatchObject({id:result.codeResult.id,problems:[]});expect(document.querySelectorAll('.lp-tab')).toHaveLength(2);
 expect(fixed.workflow.states[0].operations.filter((op:any)=>op.kind==='code')).toHaveLength(1);
});
