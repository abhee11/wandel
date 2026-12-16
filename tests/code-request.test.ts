// @vitest-environment jsdom
import {it,expect,beforeEach,afterEach,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {runCodeRequest} from '../extension/assistant/codeRequest';
import {OpenAIAssistant} from '../platform/server/assistant';
import {codeOutputSchema,CodeAnswerSchema,type CodeAnswer} from '../extension/assistant/codeSchema';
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
 const on=t=>t.style.borderBottom.includes('123, 41, 255');
 for(const first of tabs)for(const tab of tabs){await check.click(first);await check.click(tab);const lit=tabs.filter(on);check.expect(lit.length===1&&lit[0]===tab,'After clicking '+check.text(tab)+', '+lit.length+' tabs look selected.');}
 await check.click(document.querySelector('[data-metric=coverage]'));check.expect(check.text(check.el('feedback'))==='Coverage feedback','Coverage shows the wrong feedback.');`;

const reply=(page:{html:string},js:string,replaces=''):CodeAnswer=>({status:'component',message:'I added Lesson Plan Coverage and Fidelity next to Talk Time.',question:'',checks,
 component:{title:'Lesson plan metrics',replaces,anchor:replaces?'':ref(page.html,'.Metrics-sc-30'),position:'inside',css:'.lp-tab{cursor:pointer}',js,
  html:'<div class="lp-tab" data-metric="coverage">55% COVERAGE</div><div class="lp-tab" data-metric="fidelity">67% FIDELITY</div>',
  refs:replaces?[]:[{name:'feedback',ref:ref(page.html,'.FeedbackText-sc-40')},{name:'engagement',ref:ref(page.html,'[data-metric=engagement]')},{name:'talk',ref:ref(page.html,'[data-metric=talk]')}]}});

it('the answer format is strict for OpenAI and has nothing Claude refuses',()=>{
 const walk=(node:any)=>{expect(JSON.stringify(node)).not.toMatch(/anyOf|oneOf|"null"/);if(node.type==='object'){expect(node.additionalProperties).toBe(false);expect([...node.required].sort()).toEqual(Object.keys(node.properties).sort());Object.values(node.properties).forEach(walk);}if(node.type==='array')walk(node.items);};
 walk(codeOutputSchema);
});

it('the server sends the page HTML, its CSS and the problems to fix, and reads the component back',async()=>{
 const answer=reply({html:'<div data-w="w2" class="Metrics-sc-30"></div><p data-w="w3" class="FeedbackText-sc-40"></p><div data-w="w4" data-metric="engagement"></div><div data-w="w5" data-metric="talk"></div>'},'');
 const fetch=vi.fn(async(_url:string,init:any)=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}],usage:{input_tokens:1,output_tokens:1}}),{status:200}));
 vi.stubGlobal('fetch',fetch);
 try{
  const got=await new OpenAIAssistant('sk-test','gpt-6.1-sol').code({instruction:'Add coverage and fidelity tabs like Talk Time',page:{url:'https://app.test/',title:'Feedback',viewport:{width:1280,height:800},html:'<main data-w="w1">PAGE-HTML</main>',css:'.Metric-sc-31{color:red}',components:[]},
   previous:{answer,problems:['After clicking Talk Time, 2 tabs look selected.']},requestId:crypto.randomUUID()});
  expect(CodeAnswerSchema.parse(got)).toEqual(answer);
  const body=JSON.parse(fetch.mock.calls[0][1].body),sent=JSON.stringify(body.input);
  expect(body.text.format).toMatchObject({type:'json_schema',strict:true});expect(body.reasoning.effort).toBe('medium');
  expect(sent).toContain('PAGE-HTML');expect(sent).toContain('.Metric-sc-31{color:red}');expect(sent).toContain('2 tabs look selected');
 }finally{vi.unstubAllGlobals();}
});

it('the panel loop builds, tries it, sends what failed back, and only says done once the fix passes',{timeout:60000},async()=>{
 session=new Session(document.querySelector<HTMLElement>('[data-site-root]')!,new Repository(new BrowserStorage()),new URL('https://app.test/groups/1/feedback'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});
 const s=session,calls:any[]=[],said:{text:string;edited?:boolean}[]=[];
 const codeConversation=async(input:any)=>{calls.push(input);return calls.length===1?reply(input.page,script(false)):reply(input.page,script(true),input.previous.answer.component.replaces);};
 const ref0=<T>(current:T)=>({current});
 const result=await runCodeRequest({bridge:{send:command=>s.dispatch(command)},context:async()=>({} as any),capture:async()=>undefined,setProgress:()=>{},answer:(text,edited)=>said.push({text,edited}),applying:()=>{},onSave:()=>{},
  conversation:ref0([]),clarificationRequest:ref0(null),pending:ref0(''),epoch:ref0(1),scopeRef:ref0('here'),referenceRef:ref0(undefined),request:1,controller:new AbortController(),value:'Add coverage and fidelity tabs like Talk Time',origin:'here',userId:'u1',followUp:null,recordTurn:true,codeConversation});
 expect(result).toEqual({waiting:false});expect(calls).toHaveLength(2);
 expect(calls[1].previous.problems.join('\n')).toMatch(/2 tabs look selected/);expect(calls[1].page.components.map((c:any)=>c.title)).toEqual(['Lesson plan metrics']);
 expect(said).toEqual([{text:'I added Lesson Plan Coverage and Fidelity next to Talk Time.',edited:true}]);
 const snap=await s.dispatch({type:'snapshot'});expect(snap.workflow.states[0].operations.filter(op=>op.kind==='code')).toHaveLength(1);expect(document.querySelectorAll('.lp-tab')).toHaveLength(2);
});
