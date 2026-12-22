// @vitest-environment jsdom
import {it,expect,beforeEach,afterEach,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {runCodeRequest,codeSuits,readAppNotes} from '../extension/assistant/codeRequest';
import {skillsFor} from '../extension/assistant/codeSkills';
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

const reply=(page:{html:string},js:string,replaces=''):CodeAnswer=>({status:'component',message:'I added Lesson Plan Coverage and Fidelity next to Talk Time.',question:'',checks,criteria:['Exactly one metric looks selected'],explore:[],notes:'The app marks the selected metric with a 4px purple bottom border.',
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
 const codeConversation=async(input:any)=>{calls.push(input);return [calls.length===1?reply(input.page,script(false)):reply(input.page,script(true),input.previous.answer.component.replaces)];};
 const ref0=<T>(current:T)=>({current});
 const result=await runCodeRequest({bridge:{send:command=>s.dispatch(command)},context:async()=>({} as any),capture:async()=>undefined,setProgress:()=>{},answer:(text,edited)=>said.push({text,edited}),applying:()=>{},onSave:()=>{},
  conversation:ref0([]),clarificationRequest:ref0(null),pending:ref0(''),epoch:ref0(1),scopeRef:ref0('here'),referenceRef:ref0(undefined),request:1,controller:new AbortController(),value:'Add coverage and fidelity tabs like Talk Time',origin:'here',userId:'u1',followUp:null,recordTurn:true,codeConversation,candidates:1});
 expect(result).toEqual({waiting:false});expect(calls).toHaveLength(2);
 expect(calls[1].previous.problems.join('\n')).toMatch(/2 tabs look selected/);expect(calls[1].page.components.map((c:any)=>c.title)).toEqual(['Lesson plan metrics']);
 expect(said).toEqual([{text:'I added Lesson Plan Coverage and Fidelity next to Talk Time.',edited:true}]);
 const snap=await s.dispatch({type:'snapshot'});expect(snap.workflow.states[0].operations.filter(op=>op.kind==='code')).toHaveLength(1);expect(document.querySelectorAll('.lp-tab')).toHaveLength(2);
});

const io=(s:Session,codeConversation:any,said:{text:string;edited?:boolean}[],extra:any={})=>{const ref0=<T>(current:T)=>({current});return {bridge:{send:(command:any)=>s.dispatch(command)},context:async()=>({} as any),capture:async()=>undefined,setProgress:()=>{},answer:(text:string,edited?:boolean)=>said.push({text,edited}),applying:()=>{},onSave:()=>{},
 conversation:ref0([]),clarificationRequest:ref0(null),pending:ref0(''),epoch:ref0(1),scopeRef:ref0('here'),referenceRef:ref0(undefined),request:1,controller:new AbortController(),value:'Add coverage and fidelity tabs like Talk Time',origin:'here',userId:'u1',followUp:null,recordTurn:true,codeConversation,...extra} as any;};
async function open(){session=new Session(document.querySelector<HTMLElement>('[data-site-root]')!,new Repository(new BrowserStorage()),new URL('https://app.test/groups/1/feedback'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});return session;}

it('the AI explores first: it clicks the app’s tab, learns what changed, then builds; what it learned is kept for this app',{timeout:60000},async()=>{
 const s=await open(),calls:any[]=[],said:any[]=[];
 const codeConversation=async(input:any)=>{calls.push(input);
  if(calls.length===1)return [{...reply(input.page,''),status:'explore',message:'',component:{...reply(input.page,'').component,html:'',js:''},checks:'',explore:[{tool:'click',ref:ref(input.page.html,'[data-metric=talk]'),js:''},{tool:'inspect',ref:ref(input.page.html,'[data-metric=engagement]'),js:''},{tool:'run',ref:'',js:"return [...document.querySelectorAll('.Metric-sc-31')].map(t=>t.dataset.metric)"}]}];
  return [reply(input.page,script(true))];};
 await runCodeRequest(io(s,codeConversation,said,{candidates:1}));
 const found=calls[1].explored;expect(found.map((x:any)=>x.tool)).toEqual(['click','inspect','run']);
 expect(found[0].result).toMatch(/Clicked “.*TALK TIME/);expect(found[0].result).toMatch(/border-bottom/);expect(found[0].result).toMatch(/Talk time feedback/);
 expect(found[1].result).toMatch(/Computed styles/);expect(found[2].result).toContain('"engagement"');
 expect(said.at(-1).edited).toBe(true);expect(readAppNotes('https://app.test/x')).toMatch(/4px purple/);
 // The next request on the same app gets it.
 const next:any[]=[];await runCodeRequest(io(s,async(input:any)=>{next.push(input);return [{...reply(input.page,''),status:'answer',message:'ok'}];},[],{candidates:1}));expect(next[0].appNotes).toMatch(/4px purple/);
});

it('of two answers, the one that works is kept, and Wandel’s own test catches what the AI’s checks missed',{timeout:60000},async()=>{
 const s=await open(),said:any[]=[];let calls=0;
 // The first answer's checks are empty, so only Wandel's own group test can tell it leaves the app's tab highlighted.
 const codeConversation=async(input:any)=>{calls++;return [{...reply(input.page,script(false)),checks:'',message:'FIRST'},{...reply(input.page,script(true)),message:'SECOND'}];};
 await runCodeRequest(io(s,codeConversation,said));
 expect(calls).toBe(1);expect(said).toEqual([{text:'SECOND',edited:true}]);
 const snap=await s.dispatch({type:'snapshot'});expect(snap.workflow.states[0].operations.filter(op=>op.kind==='code')).toHaveLength(1);
});

it('a failed screenshot review sends its problems back to fix',{timeout:60000},async()=>{
 const s=await open(),said:any[]=[],calls:any[]=[];let reviews=0;
 const codeConversation=async(input:any)=>{calls.push(input);return [reply(input.page,script(true),input.previous?.answer.component.replaces||'')];};
 const codeReview=async()=>(++reviews===1?{pass:false,problems:['The new tabs use a different font from Talk Time.']}:{pass:true,problems:[]});
 await runCodeRequest(io(s,codeConversation,said,{candidates:1,codeReview,capture:async()=>'data:image/png;base64,AAAA'}));
 expect(calls).toHaveLength(2);expect(calls[1].previous.problems.join()).toMatch(/different font/);expect(said.at(-1).edited).toBe(true);
});

it('requests that need another screen, copying or the library stay on the step-by-step path',()=>{
 for(const text of ['copy the my record card from activity 4 here','go to the settings page and add a toggle','link this button to the next screen','add the card from the team library','I want a new page combining Activity 4 and Activity 5'])expect(codeSuits(text),text).toBe(false);
 for(const text of ['Add 3 more metrics similar to talk time','Put a summary text above the rubric bars','Add an option in the 3 dots menu to correct speaker labels','make the header blue'])expect(codeSuits(text),text).toBe(true);
});

it('skills are picked for the kind of request',()=>{
 expect(skillsFor('Add 3 more metrics similar to talk time').map(s=>s.id)).toContain('join-group');
 expect(skillsFor('Add an option in the 3 dots menu to "Correct speaker labels"... checkboxes ... save').map(s=>s.id)).toContain('mode-from-menu');
 expect(skillsFor('Put a summary text above the rubric meters. Clicking on edit should allow to edit that field as well.').map(s=>s.id)).toEqual(expect.arrayContaining(['edit-in-place']));
});

it('the reviewer sees the page after each main click, and the page is put back as it was',{timeout:60000},async()=>{
 const s=await open(),said:any[]=[],reviews:any[]=[];
 // A picture is what the page shows at that moment: which tabs are lit, and the feedback.
 const capture=async()=>JSON.stringify({lit:[...document.querySelectorAll<HTMLElement>('.lp-tab,.Metric-sc-31')].filter(t=>t.style.borderBottom.includes('123, 41, 255')).map(t=>t.dataset.metric),text:document.querySelector('.FeedbackText-sc-40')!.textContent});
 await runCodeRequest(io(s,async(input:any)=>[reply(input.page,script(true))],said,{candidates:1,capture,codeReview:async(input:any)=>{reviews.push(input);return {pass:true,problems:[]};}}));
 expect(said.at(-1).edited).toBe(true);expect(reviews).toHaveLength(1);
 const steps=reviews[0].steps.map((step:any)=>({label:step.label,...JSON.parse(step.image)}));expect(steps).toHaveLength(4);
 const coverage=steps.find((x:any)=>/COVERAGE/.test(x.label)),talk=steps.find((x:any)=>/TALK TIME/.test(x.label));
 expect(coverage).toMatchObject({lit:['coverage'],text:'Coverage feedback'});expect(talk).toMatchObject({lit:['talk'],text:'Talk time feedback'});expect(talk.label).toMatch(/the app’s own/);
 // Nothing is left held or selected by the walk, and the prototype still works.
 expect((s as any).walk).toBeNull();expect([...document.querySelectorAll<HTMLElement>('.lp-tab')].some(t=>t.style.borderBottom.includes('123, 41, 255'))).toBe(false);
});

it('a walk left waiting ends as soon as anything else happens',{timeout:60000},async()=>{
 const s=await open(),page=(await s.dispatch({type:'codeContext'})).codePage!,answer=reply(page,script(true));
 expect((await s.dispatch({type:'codeApply',answer:answer.component,checks:answer.checks,token:'t'})).codeResult!.problems).toEqual([]);
 expect((await s.dispatch({type:'codeWalk',start:true})).codeWalk!.label).toMatch(/After clicking/);expect((s as any).walk).not.toBeNull();
 await s.dispatch({type:'undo'});expect((s as any).walk).toBeNull();expect(document.querySelectorAll('.lp-tab')).toHaveLength(0);
 expect((await s.dispatch({type:'codeWalk',start:false})).codeWalk).toBeNull();
});

it('exploring can take a screenshot between clicks, and the AI gets it with its next turn',{timeout:60000},async()=>{
 const s=await open(),calls:any[]=[];let shots=0;
 const capture=async()=>`shot ${++shots}: ${document.querySelector('.FeedbackText-sc-40')!.textContent}`;
 const codeConversation=async(input:any)=>{calls.push(input);const click=(m:string)=>({tool:'click',ref:ref(input.page.html,`[data-metric=${m}]`),js:''}),shot={tool:'screenshot',ref:'',js:''};
  return [calls.length===1?{...reply(input.page,''),status:'explore',explore:[click('talk'),shot,click('engagement'),shot]}:{...reply(input.page,''),status:'answer',message:'ok'}];};
 await runCodeRequest(io(s,codeConversation,[],{candidates:1,capture}));
 expect(calls[0].canShoot).toBe(true);expect(calls[1].explored.map((x:any)=>x.tool)).toEqual(['click','screenshot','click','screenshot']);
 expect(calls[1].exploreImages).toEqual([{label:'Exploring screenshot 1',image:'shot 2: Talk time feedback'},{label:'Exploring screenshot 2',image:'shot 3: Engagement feedback'}]);
 expect(calls[1].explored[1].result).toContain('Exploring screenshot 1');
});
