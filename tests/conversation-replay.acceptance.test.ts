// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://replay.test/"}
// Opt-in, live AI: whole conversations from beta reports, replayed against captured pages. The panel's own request loop
// (runRequest), the real client and the real server run; only the browser around them is simulated: pages are captured
// HTML (words blanked when they came from a user's account), moving between pages loads the next capture, and the
// panel's outer loop (scope changes, next steps, kept requests) is reproduced by the small headless panel below.
// REPLAY_CASE picks a case; every reply is checked for dead ends the user should never see.
import {it,expect,vi} from 'vitest';
// The page is simulated in jsdom, which Anthropic's client takes for a browser; the server calling it is plain Node.
vi.mock('@anthropic-ai/sdk',async original=>{const sdk:any=await original();class Node extends sdk.default{constructor(options:any){super({...options,dangerouslyAllowBrowser:true});}}return {...sdk,default:Node};});
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {database} from '../platform/server/db';
import {createPlatform} from '../platform/server/app';
import {configuration} from '../platform/server/config';
import {MockAIProvider} from '../platform/server/providers';
import {OpenAIAssistant} from '../platform/server/assistant';
import {Session,pressTarget} from '../extension/content/session';
import {Repository,BrowserStorage} from '../extension/storage/store';
import {runRequest} from '../extension/assistant/requestLoop';
import {planConversation,verifyConversation,setKnowledgeTarget,codeConversation,codeReview} from '../extension/assistant/client';
import {shareLearned} from '../extension/knowledge/share';
import {runCodeRequest,codeSuits} from '../extension/assistant/codeRequest';
import {blankCopy,screenPattern} from '../extension/knowledge/blank';
import {drawnBy} from '../extension/content/codeMode';
import {captureCopy} from '../extension/content/duplicate';
import {setLibrary} from '../extension/knowledge/library';
import {chooseTeam} from '../extension/knowledge/store';
import {learnFrom} from '../extension/knowledge/learn';
import {type ChatTurn} from '../extension/assistant/conversation';
import {peekCarry,dropCarry} from '../extension/assistant/carry';
import {contextAtURL,stateURL,type LiveContext,type LiveNavigation} from '../extension/shared/liveNavigation';
import {accountConfig} from '../extension/shared/accountConfig';
import type {Command,Snapshot} from '../extension/shared/model';
import type {AssistantPlan} from '../extension/assistant/schema';
const live=process.env.WANDEL_RUN_DESIGNER_ACCEPTANCE==='1';
const scratch=process.env.REPLAY_PAGES||'';
type Step={user:string}|{switchTo:string};
type Case={pages:Record<string,string>;start:string;
 /** Seeds the team's App knowledge first: a component taken from a page (blanked, as the panel would save it). */
 knowledge?:{fromPage:string;component:string;name:string};script:Step[];answer:(question:string)=>string;check:(page:{url:string;root:HTMLElement;session:Session})=>void|Promise<void>;
 /** Clicking an element whose text matches takes the app to that page, as the app's own switcher would. */
 links?:{text:RegExp;url:string}[];
 /** The app's own code on a page, wired when the page loads, before Wandel starts. */
 setup?:(root:HTMLElement)=>void};
/** Words the user must never see: fixed dead ends from before 0.4.8. */
const deadEnds=[/Open it from Your flow/i,/Existing application/i,/Active tab changed/i,/couldn’t confirm you’re signed in/i,/Sign in first to continue/i,/pick one of them/i,/open that screen first/i];

const report:string[]=[];
const settle=()=>new Promise(resolve=>setTimeout(resolve,400));
const shown=(el:Element|null|undefined)=>{for(let n=el as HTMLElement|null;n;n=n.parentElement)if(getComputedStyle(n).display==='none'||n.hidden)return false;return !!el;};
const RUBRIC_REQUEST='Put a summary text above the rubric meters/bars that show a summary of all the rubrics. Put 3 sentences maximum. \nText should be in same format as text below the rubrics. No title.\nSummary should not change when i click on different rubrics. Clicking on edit should allow to edit that field as well.';
function rubricCase(retry:boolean):Case{return {pages:{'https://replay.test/observations':'tests/fixtures/made-up-observation-clips.html'},start:'https://replay.test/observations',
 script:[{user:RUBRIC_REQUEST},...(retry?[{user:'There shouldnt be a separate box for editing. It should allow editing within the same text field.'}]:[])],
 answer:()=>'Yes, do it as I described',
 check:async({root,session})=>{
  const clips=[...root.querySelectorAll<HTMLElement>('.Clip-sc-61')];
  // As M2 really behaves (Dec 12): the pencil is "Edit name" and opens a rename dialog over the page; nothing appears inside the clip.
  let dialogs=0;
  for(const clip of clips)clip.querySelector<HTMLElement>('button.edit')!.addEventListener('click',()=>{dialogs++;const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.className='RenameDialog';
   dialog.innerHTML='<h2>Edit name</h2><input value="Clip name"><button class="close">Cancel</button><button class="close">Save</button>';dialog.querySelectorAll('.close').forEach(b=>b.addEventListener('click',()=>dialog.remove()));root.append(dialog);dialog.querySelector('input')!.focus();});
  await session.dispatch({type:'interact'});await settle();
  const summaryOf=(clip:HTMLElement)=>{const bars=clip.querySelector('.Rubrics-sc-70')!;return [...clip.querySelectorAll<HTMLElement>('[data-dx-owned]')].filter(n=>shown(n)&&(n.textContent||'').trim().length>40&&!!(n.compareDocumentPosition(bars)&Node.DOCUMENT_POSITION_FOLLOWING)).sort((a,b)=>a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];};
  const summaries=clips.map(summaryOf);report.push('summaries: '+summaries.map(s=>JSON.stringify((s?.textContent||'').trim().slice(0,160))).join(' | '));
  expect(summaries.every(Boolean),'a summary above the rubric bars in every clip').toBe(true);
  for(const s of summaries)expect((s!.textContent||'').split(/[.!?](\s|$)/).filter(x=>x&&x.trim().length>2).length,'at most 3 sentences').toBeLessThanOrEqual(3);
  const extra=[...root.querySelectorAll('[data-dx-owned] textarea,[data-dx-owned] input,textarea[data-dx-owned],input[data-dx-owned]')].filter(shown);report.push('separate edit boxes: '+extra.length);
  expect(extra.length,'no separate editing box').toBe(0);
  const editable=(n:HTMLElement)=>n.isContentEditable||['true','plaintext-only'].includes(n.getAttribute('contenteditable')||'')||!!n.querySelector('[contenteditable=true],[contenteditable=plaintext-only]');
  // What a person does: click the clip's pencil, close its dialog, and try to type in the summary; if that isn't it, click the summary.
  clips[0].querySelector<HTMLElement>('button.edit')!.click();await settle();
  const opened=dialogs;{const close=root.querySelector<HTMLElement>('.RenameDialog .close');close?.focus();close?.click();}await settle();await new Promise(r=>setTimeout(r,500));
  let how='Edit name';if(!editable(summaries[0]!)){how='clicking the summary';summaries[0]!.click();await settle();}
  report.push('rename dialog still opened: '+(opened===1)+'; summary editable via '+how+': '+editable(summaries[0]!)+', clip 2 editable '+editable(summaries[1]!));
  expect(opened,'the app’s own Edit name still works').toBe(1);
  expect(editable(summaries[0]!),'clip 1 summary editable in place').toBe(true);expect(editable(summaries[1]!),'clip 2 untouched').toBe(false);
  const target=summaries[0]!.getAttribute('contenteditable')?summaries[0]!:summaries[0]!.querySelector<HTMLElement>('[contenteditable]')!;
  target.textContent='Edited overview of all rubrics.';target.dispatchEvent(new Event('input'));
  // Finish as a person would: click away (a real click moves the focus).
  clips[1].querySelector<HTMLElement>('.Rubrics-sc-70')?.setAttribute('tabindex','-1');clips[1].querySelector<HTMLElement>('.Rubrics-sc-70')?.focus();if(document.activeElement===target)target.blur();
  await settle();
  report.push('after finishing: '+JSON.stringify(summaries[0]!.textContent)+', still editable '+editable(summaries[0]!));
  expect(summaries[0]!.textContent).toContain('Edited overview of all rubrics.');expect(editable(summaries[0]!)).toBe(false);
 }};}
const cases:Record<string,()=>Case>={

 // Beta report (2026-12-09), chat 1: correct speaker labels on the ticked transcript turns. Page made up from the report.
 'speaker-labels':()=>({pages:{'https://replay.test/groups/1/record':'tests/fixtures/made-up-my-record-transcript.html'},start:'https://replay.test/groups/1/record',
  script:[{user:'Add an option in the 3 dots menu to "Correct speaker labels" in the my record card.\nClicking this should show checkboxes next to each transcript section (marked with Educator/Participant labels). The bottom floating bar should change to support radio buttons for "Change to Educator" and "Change to Participant" and a save button instead of Generate. Keep the select all checkbox function as is. I should be able to select items and choose to change to educator and participant and it should make the changes after clicking save.'}],
  answer:()=>'Yes, build all of it as I described',
  check:async({root,session})=>{
   await session.dispatch({type:'interact'});await settle();
   const byText=(text:RegExp)=>[...root.querySelectorAll<HTMLElement>('button,a,label,[role=menuitem],div,span,li')].filter(n=>text.test((n.textContent||'').trim())&&shown(n)).sort((a,b)=>a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];
   const item=byText(/^Correct speaker labels\W{0,3}$/i);expect(item,'menu item').toBeTruthy();item!.click();await settle();
   const turns=[...root.querySelectorAll<HTMLElement>('.Turn-sc-44')],box=(turn:HTMLElement)=>[...turn.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].find(shown);
   report.push('turn checkboxes: '+turns.filter(turn=>box(turn)).length+'/'+turns.length);
   expect(turns.every(turn=>box(turn)),'a checkbox beside every turn in the mode').toBe(true);
   const save=byText(/^Save$/i),educator=[...root.querySelectorAll<HTMLElement>('[data-dx-owned] label,label[data-dx-owned]')].find(n=>/^(Change to )?Educator$/i.test((n.textContent||'').trim())&&shown(n))||byText(/Change to Educator/i),generate=[...root.querySelectorAll<HTMLElement>('button')].find(b=>b.textContent?.trim()==='Generate');
   report.push('save shown: '+!!save+', educator choice: '+JSON.stringify(educator?.textContent?.trim()||null)+', generate hidden: '+!shown(generate!));
   report.push('owned: '+[...root.querySelectorAll<HTMLElement>('[data-dx-owned]')].filter(n=>!n.dataset.dxSelect).map(n=>`${n.tagName}${shown(n)?'':'(hidden by '+(()=>{for(let u:HTMLElement|null=n;u;u=u.parentElement)if(getComputedStyle(u).display==='none')return u.tagName+'.'+String(u.className).slice(0,30)+(u.dataset.dxOwned?'[owned]':'');return '?';})()+')'} ${JSON.stringify((n.textContent||'').trim().slice(0,40))} style=${n.getAttribute('style')?.slice(0,60)}`).join(' | '));
   expect(save&&educator,'Save and the Educator choice in the mode').toBeTruthy();
   box(turns[1])!.click();box(turns[3])!.click();
   const radio=educator!.querySelector<HTMLInputElement>('input[type=radio]')||educator!;radio.click();await settle();save!.click();await settle();
   const speakers=turns.map(turn=>turn.querySelector('.Speaker-sc-45')!.textContent!.trim());report.push('speakers after save: '+speakers.join(','));
   expect(speakers).toEqual(['Educator','Educator','Educator','Educator','Participant','Educator','Educator','Participant','Educator','Educator']);
  }}),
 // Beta report (2026-12-16): three metric tabs like Talk Time, each with its own score and feedback, from a pasted JSON. Page made up from the screenshot.
 'feedback-metrics':()=>{
  const feedback:Record<string,string>={engagement:'You drew contributions from multiple students, but sustained attention and productive participation were uneven across vocabulary practice, reading, and discussion. Consider assigning alternating reader and listener roles for each paragraph.',talk:'You spoke for 78% of the lesson. Students’ turns were short; consider pausing after questions so more students answer.'};
  return {pages:{'https://replay.test/groups/1/feedback':'tests/fixtures/m2-feedback-metrics.html'},start:'https://replay.test/groups/1/feedback',
  // As M2's React code (read from the real page, Dec 17): the invisible button over each item takes the click, handled at the root, and only for the items the
  // app rendered itself; the app rewrites each item's className, which swaps the ::before shading and ::after bar.
  setup:root=>{const items=new Map([...root.querySelectorAll<HTMLElement>('.SlideItem-sc-14v1ufw-2')].map(item=>[item.querySelector('.SlideItemButton-sc-14v1ufw-8')!,item]));
   root.addEventListener('click',event=>{const item=items.get(event.target as HTMLElement);if(!item)return;
    for(const other of items.values())other.className='SlideItem-sc-14v1ufw-2 '+(other===item?'iDFmbb':'dopxfo');root.querySelector('.FeedbackText-sc-40')!.textContent=feedback[item.dataset.metric!];});},
  script:[{user:readFileSync('tests/fixtures/metrics-request.txt','utf8')}],
  answer:()=>'Yes, add all three as I described: each shows its score as a percentage like Talk Time, and selecting it highlights it like the other tabs and shows its feedback.',
  check:async({root,session})=>{
   await session.dispatch({type:'interact'});await settle();
   const text=(n:Element)=>(n.textContent||'').replace(/\s+/g,' ').trim();
   const smallest=(test:(n:HTMLElement)=>boolean)=>[...root.querySelectorAll<HTMLElement>('*')].filter(n=>shown(n)&&test(n)).sort((a,b)=>a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];
   const metrics=[{key:'coverage',label:/coverage/i,score:'55',marker:'stretching and earlier blend vocabulary'},{key:'fidelity',label:/fidelity/i,score:'67',marker:'retained dictation and explicit instruction'},{key:'on time',label:/on[ -]?time/i,score:'39',marker:'returned to warm-up and review'},
    {key:'engagement',label:/^ENGAGEMENT/i,score:'Developing',marker:'drew contributions from multiple students'},{key:'talk time',label:/talk time/i,score:'78.0%',marker:'spoke for 78% of the lesson'}];
   const tabOf=(m:typeof metrics[number])=>smallest(n=>m.label.test(text(n).replace(/^.*?(ENGAGEMENT|TALK TIME|LESSON PLAN|COVERAGE|FIDELITY|ON TIME)/i,'$1'))&&text(n).includes(m.score)&&text(n).length<160);
   const tabs=metrics.map(tabOf);report.push('tabs: '+metrics.map((m,i)=>m.key+'='+(tabs[i]?JSON.stringify(text(tabs[i]!).slice(0,50)):'missing')).join(' | '));
   const problems:string[]=[];metrics.forEach((m,i)=>{if(!tabs[i])problems.push(m.key+' tab with its score is missing');});
   // Looks selected: an underline, inset shadow or bar like the app's own, or marked selected.
   const looksSelected=(tab:HTMLElement)=>{const lit=(el:HTMLElement)=>{const css=getComputedStyle(el),color=css.borderBottomColor||'',width=parseFloat(css.borderBottomWidth||'0');
     return (width>0&&css.borderBottomStyle!=='none'&&!/transparent|rgba\(0, 0, 0, 0\)/.test(color)&&!/230, 230, 235/.test(color))||/inset/.test(css.boxShadow||'')||/underline/.test(css.textDecorationLine||css.textDecoration||'');};
    // M2 draws its selected bar in ::after; anything drawn there or in ::before counts as a mark.
    const drawn=(el:HTMLElement)=>/::after: [^;]*(background rgb\((?!0, 0, 0)|border-bottom)/.test(drawnBy(el));
    return lit(tab)||drawn(tab)||tab.getAttribute('aria-selected')==='true'||[...tab.querySelectorAll<HTMLElement>('*')].some(n=>shown(n)&&(lit(n)||(/^[1-6]px$/.test(n.style.height)&&!!n.style.backgroundColor&&!/transparent/.test(n.style.backgroundColor))));};
   // Text a person can see: hidden descendants don't count, though they are still in a parent's textContent.
   const visibleText=(n:Node):string=>n.nodeType===3?n.textContent||'':n instanceof HTMLElement&&(getComputedStyle(n).display==='none'||n.hidden)?'':[...n.childNodes].map(visibleText).join('');
   const feedbackShown=(marker:string)=>visibleText(root).replace(/\s+/g,' ').includes(marker);
   if(!problems.length)for(const i of [0,1,2,3,0,4,2]){
    const m=metrics[i];pressTarget(tabs[i]!).click();await settle();
    const selected=metrics.filter((_,j)=>looksSelected(tabs[j]!)).map(x=>x.key),showing=metrics.filter(x=>feedbackShown(x.marker)).map(x=>x.key);
    report.push(`clicked ${m.key}: selected [${selected.join(', ')}], feedback shown [${showing.join(', ')}]`);
    if(selected.join()!==m.key)problems.push(`after clicking ${m.key}, selected looks like [${selected.join(', ')}]`);
    if(showing.join()!==m.key)problems.push(`after clicking ${m.key}, feedback shown is [${showing.join(', ')}]`);
   }
   report.push('problems: '+(problems.length?problems.join('; '):'none'));
   expect(problems).toEqual([]);
  }};},
 // Beta report (2026-12-09), chat 2: a summary above each clip's rubric bars, editable in place with the app's own Edit. Page made up from the screenshot.
 'rubric-summary':()=>rubricCase(false),
 'rubric-summary-retry':()=>rubricCase(true),
 // Same path, different query, like M2's activities: copy something from the first page onto the second.
 'hn-pages':()=>({pages:{'https://replay.test/news?p=1':scratch+'/hn-p1.html','https://replay.test/news?p=2':scratch+'/hn-p2.html'},start:'https://replay.test/news?p=1',
  script:[{user:'Look at the first story row on this page. I will switch to page 2 next and want it copied there.'},{switchTo:'https://replay.test/news?p=2'},{user:'ok, now copy that first story row from page 1 to the top of this list'}],
  answer:()=>'Yes, copy the exact row from page 1 and put it at the top here',
  check:({url,root})=>{expect(url).toContain('p=2');const owned=[...root.querySelectorAll('[data-dx-owned]')].map(n=>n.textContent||'').join(' ');expect(owned.length).toBeGreaterThan(20);}}),
 // Like M2: the user only had Wandel look at page 1, then asks for its row on page 2. Wandel has to go back, copy, return, paste.
 'hn-fetch':()=>({pages:{'https://replay.test/news?p=1':scratch+'/hn-p1.html','https://replay.test/news?p=2':scratch+'/hn-p2.html'},start:'https://replay.test/news?p=1',
  script:[{user:'Have a look at the first story row on this page, I will want it on page 2. Do not change anything yet.'},{switchTo:'https://replay.test/news?p=2'},{user:'add that first story row from page 1 at the top of this list'}],
  answer:()=>'Yes, use the exact row from page 1 and put it at the top here',
  check:({url,root})=>{expect(url).toContain('p=2');const owned=[...root.querySelectorAll('[data-dx-owned]')].map(n=>n.textContent||'').join(' ');expect(owned.length).toBeGreaterThan(20);}}),
 // App knowledge: a teammate saved Activity 4's My Record card to the team library. On Activity 5, someone who never
 // opened Activity 4 asks for it, and Wandel pastes it from the library without going anywhere.
 'm2-my-record-known':()=>({pages:{'https://replay.test/groups/1?activityContainerId=5':'tests/fixtures/m2-activity-5.html'},start:'https://replay.test/groups/1?activityContainerId=5',
  knowledge:{fromPage:'tests/fixtures/m2-activity-4.html',component:'My Record',name:'My Record card'},
  script:[{user:'add the my record card from activity 4 here, above the cards'}],
  answer:()=>'Yes, use the team’s My Record card and put it above the cards',
  check:({url,root})=>{expect(url).toContain('activityContainerId=5');const card=[...root.querySelectorAll<HTMLElement>('[data-dx-owned]')].find(n=>/My Record/.test(n.textContent||''));expect(card).toBeTruthy();}}),
 // The M2 report (2026-11-24): understand Activity 4, switch to Activity 5, add Activity 4's My Record card on top.
 'm2-my-record':()=>({pages:{'https://replay.test/groups/1?activityContainerId=4':'tests/fixtures/m2-activity-4.html','https://replay.test/groups/1?activityContainerId=5':'tests/fixtures/m2-activity-5.html'},start:'https://replay.test/groups/1?activityContainerId=4',
  links:[{text:/^\s*Activity 4\s*$/,url:'https://replay.test/groups/1?activityContainerId=4'},{text:/^\s*Activity 5\s*$/,url:'https://replay.test/groups/1?activityContainerId=5'}],
  script:[{user:'I want to create a new page which is a combination of Activity 4 and Activity 5. For now the only addition should be the my record card preview on top of activity 5. First understand what activity 4 looks like before i switch over to activity 5.'},{switchTo:'https://replay.test/groups/1?activityContainerId=5'},{user:'ok done, add the my record card here'}],
  answer:()=>'Yes, use the exact My Record card from Activity 4 and put it above Activity 5’s cards',
  check:({url,root})=>{expect(url).toContain('activityContainerId=5');const card=[...root.querySelectorAll<HTMLElement>('[data-dx-owned]')].find(n=>/My Record/.test(n.textContent||''));expect(card).toBeTruthy();}}),
};
it.skipIf(!live||!process.env.REPLAY_CASE)('replays the conversation without dead ends and reaches the goal',async()=>{
 const spec=cases[process.env.REPLAY_CASE!]();for(const file of Object.values(spec.pages))if(!existsSync(file))throw new Error('Missing page capture: '+file);
 const env=Object.fromEntries(readFileSync('.env','utf8').split(/\r?\n/).flatMap(l=>{const m=l.match(/^([A-Z_]+)=(.*)$/);return m?[[m[1],m[2].trim().replace(/^['"]|['"]$/g,'')]]:[];}));
 const provider=new OpenAIAssistant(env.OPENAI_API_KEY,env.OPENAI_MODEL,undefined,{anthropic:env.ANTHROPIC_API_KEY,xai:env.XAI_API_KEY}),db=database(':memory:');
 // REPLAY_MODEL runs the case on another model, as if picked in the panel.
 const pick=process.env.REPLAY_MODEL;
 const config=configuration({WANDEL_AUTH_MODE:'legacy'},'verification-only-test-pepper-32-characters');
 const app=createPlatform({db,config,ai:new MockAIProvider(),mail:{reset:async()=>{}},assistant:{transcribe:bytes=>provider.transcribe(bytes),plan:input=>provider.plan(pick?{...input,model:pick}:input).catch(error=>{console.error('PLAN_ERROR',error instanceof Error?error.stack:String(error));throw error;}),
  // REPLAY_CODE=1 runs the case in code mode: the AI writes one component and its checks.
  // REPLAY_ANSWER=<saved .answer-*.json> judges that saved answer again with no AI call: Wandel builds it and the case's check runs.
  codeReview:input=>process.env.REPLAY_ANSWER?Promise.resolve({pass:true,problems:[]}):provider.codeReview(pick?{...input,model:pick}:input),
  code:input=>process.env.REPLAY_ANSWER?(()=>{const saved=JSON.parse(readFileSync(process.env.REPLAY_ANSWER!,'utf8')).answer;
   // A fix round gets the same answer back, replacing the one already built (never a second copy).
   const id=input.previous?.problems.join(' ').match(/component’s id is (code-[\w-]+)|component's id is (code-[\w-]+)/);
   return Promise.resolve({...saved,status:'component',component:{...saved.component,...(id?{replaces:id[1]||id[2],anchor:'',refs:[]}:{replaces:''})}});})():provider.code(pick?{...input,model:pick}:input).then(answer=>{if(process.env.TRACE_OUT)writeFileSync(process.env.TRACE_OUT+'.answer'+(input.previous?'-fix':'')+'-'+Date.now()+'.json',JSON.stringify({answer,problems:input.previous?.problems},null,2));log({code:answer.status,title:answer.component.title,html:answer.component.html.length,js:answer.component.js.length,checks:answer.checks.length,fix:!!input.previous,problems:input.previous?.problems});return answer;}).catch(error=>{console.error('CODE_ERROR',error instanceof Error?error.stack:String(error),(error as any)?.rejectedPlan?.slice?.(0,1500));throw error;})}});
 const cookie=(await app.handle(new Request(config.origin+'/api/auth/signup',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:'replay@example.test',password:'synthetic-test-password-123'})}))).headers.get('set-cookie')!.split(';')[0];
 const trace:unknown[]=[];const log=(x:unknown)=>{trace.push(x);writeFileSync(process.env.TRACE_OUT||'/dev/null',JSON.stringify(trace,null,2));};
 // The browser around the panel: extension storage, the account token, and the API reaching the in-process server.
 const areas={session:new Map<string,unknown>(),local:new Map<string,unknown>()};
 const area=(m:Map<string,unknown>)=>({get:async(k:string|null)=>k===null?Object.fromEntries(m):m.has(k)?{[k]:m.get(k)}:{},set:async(v:Record<string,unknown>)=>{for(const [k,x] of Object.entries(v))m.set(k,x);},remove:async(k:string)=>{m.delete(k);}});
 (globalThis as any).chrome={runtime:{id:'replay',sendMessage:async(m:any)=>m?.type==='WANDEL_ACCOUNT_TOKEN'?{token:'replay'}:{}},storage:{session:area(areas.session),local:{...area(areas.local),onChanged:{addListener(){}}},onChanged:{addListener(){}}}};
 const realFetch=globalThis.fetch;
 globalThis.fetch=(async(input:any,init:any={})=>{const url=String(input);if(!url.startsWith(accountConfig.apiOrigin))return realFetch(input,init);
  const headers={...init.headers,Origin:config.origin,Cookie:cookie};delete (headers as any).Authorization;
  return app.handle(new Request(config.origin+url.slice(accountConfig.apiOrigin.length),{...init,headers}));}) as typeof fetch;
 (globalThis as any).confirm=()=>true;
 const rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:32,width:120,height:32,toJSON(){}} as DOMRect;};
 // Pages and moving between them, as Chrome and Wandel's background do.
 const repository=new Repository(new BrowserStorage());let session!:Session,url=spec.start,generation=0,moving:Promise<void>=Promise.resolve();
 let live:LiveContext|null=null;const nav:LiveNavigation&{paused:any}={paused:null,sharedWait:null,
  read:async()=>{if(!live)return null;const record=await repository.get(live.workflowId);if(!record)return null;const next=contextAtURL(record.draft,live,url);if(!next){nav.paused={...live,name:record.draft.name,url:stateURL(record.draft,live.stateId)};return null;}nav.paused=null;live=next;return live;},
  remember:async c=>{live=c;},clear:async()=>{live=null;},go:async(to,c)=>{live=c;moving=load(to);}};
 const load=async(to:string)=>{generation++;session?.destroy();url=to;history.replaceState(null,'',to);localStorage.setItem('replay:url',to);
  document.body.innerHTML=readFileSync(spec.pages[to],'utf8').replace(/^<!--.*?-->\n/,'');
  spec.setup?.(document.querySelector<HTMLElement>('[data-site-root]')!);
  session=new Session(document.querySelector<HTMLElement>('[data-site-root]')!,repository,new URL(to),{assistantEnabled:true,liveNavigation:nav});
  await session.init();await session.dispatch({type:'edit'});log({loaded:to,state:session.snapshot().stateId,paused:!!nav.paused});await panelSees();};
 document.addEventListener('click',event=>{const hit=(spec.links||[]).find(link=>link.text.test((event.target as HTMLElement)?.textContent||''));if(hit&&hit.url!==url){moving=load(hit.url);}},true);
 // The headless panel: the same outer loop as AssistantPanel (scope, kept requests, next steps, questions).
 const turns:ChatTurn[]=[],replies:string[]=[];const ref=<T,>(current:T)=>({current});
 const reopen=ref<{text:string;id:string;hops?:number}|null>(null),clarificationRequest=ref<{text:string;id:string;scope:string}|null>(null),continuation=ref<string|null>(null),epoch=ref(0);
 const scopeOf=(s:Snapshot)=>s.workflow.id+':'+s.stateId+':'+s.workflow.route;let scope='';const scopeRef={get current(){return scope;}};
 const queue:Promise<void>[]=[];let autoSteps=0,knowledgeTeam='';
 async function panelSees(){const s=session.snapshot();
  // Wandel's own move onto a page outside the flow joins the flow without asking (the panel's resumeChoice effect).
  if((s as any).resumeChoice&&(await peekCarry()||reopen.current)){await session.dispatch({type:'continueWorkflowHere'});}
  const next=scopeOf(session.snapshot());if(next===scope)return;scope=next;epoch.current++;
  const moved=reopen.current;reopen.current=null;if(moved){await dropCarry();queue.push(submit(moved.text,false,moved.id,moved.hops||1));}}
 const bridge={send:async(command:Command)=>{const at=generation;await moving;if(at!==generation)throw new Error('Active tab changed. Try again on the current page.');const result=await session.dispatch(command).catch((error:unknown)=>{log({command:command.type,error:error instanceof Error?error.message.slice(0,400):String(error),...(error instanceof Error&&/reading|undefined|null/.test(error.message)?{stack:error.stack?.split('\n').slice(0,8).join(' | ')}:{})});throw error;});await moving;if(at!==generation)throw new Error('Active tab changed. Try again on the current page.');return result;}};
 async function submit(text:string,recordTurn=true,existingId?:string,hops=0,auto=false):Promise<void>{
  const followUp=clarificationRequest.current;clarificationRequest.current=null;const value=text.trim(),request=++epoch.current,origin=scope,userId=existingId||crypto.randomUUID(),controller=new AbortController();
  if(recordTurn)turns.push({id:userId,role:'user',text:value,status:'sending',...(auto?{auto:true}:{})} as ChatTurn);log({user:value,hops});
  let waiting=false;
  // As the panel does before each request: the team App knowledge for this app and screen.
  setKnowledgeTarget(knowledgeTeam?{team:knowledgeTeam,origin:'https://replay.test',pattern:screenPattern(url)}:null);
  const run=process.env.REPLAY_CODE==='1'&&(followUp&&recordTurn?!!(followUp as {code?:boolean}).code:codeSuits(value))?(io:Parameters<typeof runRequest>[0])=>runCodeRequest({...io,codeConversation,codeReview,knowledge:knowledgeTeam?{team:knowledgeTeam,origin:'https://replay.test',pattern:screenPattern(url)}:null,share:learned=>shareLearned(knowledgeTeam?{team:knowledgeTeam,origin:'https://replay.test',pattern:screenPattern(url)}:null,learned),candidates:process.env.REPLAY_CANDIDATES==='1'?1:2}):runRequest;
  try{({waiting}=await run({learn:page=>{void learnFrom(page,url,'https://replay.test');},bridge,context:async(inspect,instruction)=>(await bridge.send({type:'assistantContext',chat:true,...(inspect?{inspect}:{}),...(instruction?{instruction}:{})} as Command)).assistant!.context!,
   capture:async()=>undefined,planConversation:(...args)=>planConversation(...args).then(plan=>{const page=args[1];log({plan:plan.status,views:page.views.map(v=>v.title.slice(0,30)+' '+(v.route||'')+(v.id===page.stateId?' (here)':'')),opens:plan.status==='open'?page.elements.find(e=>e.ref===plan.candidates[0])?.name?.slice(0,60):undefined,message:plan.message.slice(0,300),candidates:plan.candidates,actions:plan.actions.map(a=>a.kind+' '+a.targets.join(',')+(a.text?' “'+a.text+'”':'')+(a.resultRef?' → '+a.resultRef:'')),next:plan.next});return plan;}),verifyConversation:(...args)=>verifyConversation(...args),
   talkContext:page=>page,workflow:()=>session.snapshot().workflow,setProgress:t=>log({progress:t}),setMessage:t=>{replies.push(t);log({message:t});},
   answer:t=>{replies.push(t);turns.push({role:'assistant',text:t,status:'sent'} as ChatTurn);log({reply:t});},remember:async(plan:AssistantPlan)=>{if(plan.memory)await bridge.send({type:'assistantRemember',memory:plan.memory} as Command).catch(()=>{});},
   setClarification:()=>{},applying:()=>{},onSave:()=>{},stillHere:()=>request===epoch.current&&!controller.signal.aborted&&origin===scope,
   conversation:{get current(){return turns;}} as any,reopen,lastPlan:ref(''),spokenLine:ref(''),clarificationRequest,continuation,pending:ref(''),watchRequest:ref(null),epoch,scopeRef:scopeRef as any,referenceRef:ref(undefined),
   request,controller,followUp,recordTurn,value,origin,userId,hops}));}
  // As the panel: a failure is shown only while this request is still the current one; a request that moved screens has ended.
  catch(error){const m=error instanceof Error?error.message:String(error);log({failed:m,shown:request===epoch.current});if(request===epoch.current)replies.push(m);return;}
  await moving;await panelSees();
  if(waiting)return;
  // As the panel's finally block: a suggested next step runs by itself, at most 4 in a row.
  const next=continuation.current;continuation.current=null;if(next&&request===epoch.current&&autoSteps<4){autoSteps++;await submit(next,true,undefined,0,true);}
 }
 try{
  if(spec.knowledge){
   // As teammate A did: a team learns this app, and the component goes to its library, blanked except labels.
   const post=async(path:string,method:string,body?:unknown)=>{const r=await app.handle(new Request(config.origin+path,{method,headers:{Origin:config.origin,Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));const v=await r.json();if(!r.ok)throw new Error(JSON.stringify(v));return v;};
   const team=await post('/api/teams','POST',{name:'Replay team'});await post(`/api/knowledge/${team.id}/enable`,'POST',{origin:'https://replay.test'});
   document.body.innerHTML=readFileSync(spec.knowledge.fromPage,'utf8').replace(/^<!--.*?-->\n/,'');
   const source=[...document.querySelectorAll<HTMLElement>('article,section,div')].filter(n=>new RegExp(spec.knowledge!.component).test(n.querySelector('h1,h2,h3,h4,h5,h6')?.textContent||'')).sort((a,b)=>a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];
   if(!source)throw new Error('Component not found on '+spec.knowledge.fromPage);
   const saved=await post(`/api/knowledge/${team.id}/components`,'POST',{origin:'https://replay.test',component:{name:spec.knowledge.name,pattern:'/groups/:id?activityContainerId',copy:blankCopy(captureCopy(source))}});
   const library=(await post(`/api/knowledge/${team.id}?origin=${encodeURIComponent('https://replay.test')}`,'GET')).components;setLibrary(library);await chooseTeam('https://replay.test',team.id);
   knowledgeTeam=team.id;log({seeded:saved,component:spec.knowledge.name});
  }
  // REPLAY_TEAM=1: a team already learns this app, so what a working request learned is saved for it and logged below.
  const api=async(path:string,method='GET',body?:unknown)=>(await app.handle(new Request(config.origin+path,{method,headers:{Origin:config.origin,Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}))).json();
  if(process.env.REPLAY_TEAM==='1'&&!knowledgeTeam){knowledgeTeam=(await api('/api/teams','POST',{name:'Replay team'})).id;await api(`/api/knowledge/${knowledgeTeam}/enable`,'POST',{origin:'https://replay.test'});}
  await load(spec.start);
  for(const step of spec.script){
   if('switchTo' in step){await load(step.switchTo);if((session.snapshot() as any).resumeChoice)await session.dispatch({type:'continueWorkflowHere'});await panelSees();continue;}
   autoSteps=0;await submit(step.user);
   for(let asked=0;asked<3;asked++){while(queue.length)await queue.shift();if(!clarificationRequest.current)break;await submit(spec.answer(clarificationRequest.current.text));}
   while(queue.length)await queue.shift();
  }
  if(process.env.REPLAY_TEAM==='1'){await new Promise(r=>setTimeout(r,200));log({learned:await api(`/api/knowledge/${knowledgeTeam}?origin=${encodeURIComponent('https://replay.test')}`),builds:db.prepare('SELECT title,html,js FROM knowledge_builds').all()});}
  log({replies,url,owned:[...document.querySelectorAll('[data-dx-owned]')].map(n=>(n.textContent||'').slice(0,80)).slice(0,6)});
  for(const reply of replies)for(const bad of deadEnds)expect(reply,'dead end shown to the user').not.toMatch(bad);
  try{await spec.check({url,root:document.querySelector<HTMLElement>('[data-site-root]')!,session});}finally{log({report});console.log('REPORT\n'+report.join('\n'));}
 }finally{Element.prototype.getBoundingClientRect=rect;globalThis.fetch=realFetch;session?.destroy();db.close();}
},1800000);
