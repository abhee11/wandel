// @vitest-environment jsdom
import {it,expect,beforeEach,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Session} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {runCodeRequest} from '../extension/assistant/codeRequest';
import {groupAround} from '../extension/content/codeMode';
if(!document.elementsFromPoint)document.elementsFromPoint=()=>[];
const texts:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'};
let session:Session;
beforeEach(async()=>{localStorage.clear();document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,tabs=[...root.querySelectorAll<HTMLElement>('.Metric-sc-31')];
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');if(!tab||!tabs.includes(tab))return;for(const el of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');root.querySelector('.FeedbackText-sc-40')!.textContent=texts[tab.dataset.metric!];});
 session=new Session(root,new Repository(new BrowserStorage()),new URL('https://app.test/groups/1/feedback'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});});
afterEach(()=>session.destroy());
const at=(html:string,selector:string)=>{const box=document.createElement('div');box.innerHTML=html;return box.querySelector(selector)!.getAttribute('data-w')!;};
const answer=(over:any={},component:any={})=>({status:'component',message:'Done.',question:'',checks:'',criteria:[],explore:[],notes:'',...over,component:{title:'New metric',replaces:'',anchor:'',position:'inside',css:'',js:'',html:'',refs:[],...component}}) as any;
const run=async(codeConversation:any)=>{const said:string[]=[],ref=<T>(current:T)=>({current});await runCodeRequest({bridge:{send:(c:any)=>session.dispatch(c)},context:async()=>({}),capture:async()=>undefined,setProgress(){},answer:(t:string)=>said.push(t),applying(){},onSave(){},conversation:ref([]),clarificationRequest:ref(null),pending:ref(''),epoch:ref(1),scopeRef:ref('h'),referenceRef:ref(undefined),request:1,controller:new AbortController(),value:'Add a metric',origin:'h',userId:'u',followUp:null,recordTurn:true,candidates:1,codeConversation} as any);return said;};

it('when no fix works, the best attempt comes back exactly as it was, still wired to its own elements',{timeout:60000},async()=>{
 let n=0;const said=await run(async({page}:any)=>{n++;
  // The first answer works but for one failing check; the later ones, on a page whose elements are numbered differently, are worse.
  const good=answer({checks:"check.expect(false,'One thing is off.');"},{anchor:at(page.html,'.FeedbackText-sc-40'),position:'before',html:'<button class="lp-a">Try</button><i class="lp-pad"></i>',refs:[{name:'text',ref:at(page.html,'.FeedbackText-sc-40')}],js:"wandel.root.querySelector('.lp-a').addEventListener('click',()=>{wandel.el('text').textContent='From the best attempt';});"});
  return [n===1?good:answer({checks:"check.expect(false,'A.');check.expect(false,'B.');"},{replaces:page.components[0].id,html:`<b class="lp-worse">Worse ${n}</b>`})];});
 expect(n).toBe(3);expect(said[0]).toContain('One thing is off.');expect(document.querySelector('.lp-worse')).toBeNull();
 document.querySelector<HTMLElement>('.lp-a')!.click();expect(document.querySelector('.FeedbackText-sc-40')!.textContent).toBe('From the best attempt');
});

it('writing a saved copy over what the app shows is caught, and the AI hears what the app shows by itself',{timeout:60000},async()=>{
 const page=(await session.dispatch({type:'codeContext'})).codePage!;
 const js=(clear:string)=>`const f=wandel.el('f'),t=wandel.root.querySelector('.lp-t'),apps=[...document.querySelectorAll('.Metric-sc-31')];let saved=null;
  const look=(el,on)=>{el.style.borderBottom='4px solid '+(on?'rgb(123, 41, 255)':'transparent');};look(t,false);
  t.addEventListener('click',()=>{if(saved===null)saved=f.textContent;look(t,true);apps.forEach(a=>look(a,false));f.textContent='Coverage feedback';});
  wandel.onAppClick('.Metric-sc-31',()=>{look(t,false);${clear}});`;
 const place=(script:string,replaces='')=>session.dispatch({type:'codeApply',token:crypto.randomUUID(),checks:'',answer:answer({},{replaces,anchor:replaces?'':at(page.html,'.Metrics-sc-30'),html:'<div class="lp-t" style="cursor:pointer">55% COVERAGE</div>',refs:replaces?[]:[{name:'f',ref:at(page.html,'.FeedbackText-sc-40')}],js:script}).component});
 const bad=(await place(js('if(saved!==null){f.textContent=saved;saved=null;}'))).codeResult!;
 expect(bad.problems.join('\n')).toMatch(/by itself shows “(Talk time|Engagement) feedback”, but that isn’t showing/);
 expect(bad.facts!.join('\n')).toMatch(/TALK TIME.* shows “Talk time feedback”/);
 expect((await place(js('saved=null;'),bad.id)).codeResult!.problems).toEqual([]);
});

it('a panel the component brings along isn’t taken for one of the group’s items',()=>{
 document.body.innerHTML='<div><div class="Item x" style="border-bottom:4px solid red"><button></button>A</div><div class="Item y"><button></button>B</div><section id="h" data-dx-code><div class="Item y"><button></button>C</div><div class="lp-panel">What C shows</div></section></div>';
 expect(groupAround(document.getElementById('h')!)!.mine.map(el=>el.textContent)).toEqual(['C']);
});

it('a question the AI gives twice is asked once',async()=>{
 expect(await run(async()=>[answer({status:'question',message:'Which one?',question:'Which one?'})])).toEqual(['Which one?']);
 expect(await run(async()=>[answer({status:'question',message:'I see two lists.',question:'Which one?'})])).toEqual(['I see two lists.\n\nWhich one?']);
});
