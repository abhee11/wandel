// @vitest-environment jsdom
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {database,type DB} from '../platform/server/db';
import {createPlatform} from '../platform/server/app';
import {configuration} from '../platform/server/config';
import {MockAIProvider} from '../platform/server/providers';
import {scrubBuild,scrubNotes,scrubNote} from '../extension/knowledge/scrub';
import {runCodeRequest,readAppNotes,rememberAppNotes} from '../extension/assistant/codeRequest';
let db:DB,app:ReturnType<typeof createPlatform>,seen:any[];
const config=configuration({WANDEL_AUTH_MODE:'legacy'},'knowledge-test-pepper-32-characters-xx'),origin='https://app.test',pattern='/groups/:id';
const call=async(path:string,method='GET',body?:unknown,cookie='')=>{const r=await app.handle(new Request(config.origin+path,{method,headers:{Origin:config.origin,Cookie:cookie,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}));return {status:r.status,data:await r.json()};};
const person=async(email:string)=>(await app.handle(new Request(config.origin+'/api/auth/signup',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email,password:'a-strong-test-password'})}))).headers.get('set-cookie')!.split(';')[0];
const blankAnswer={status:'answer',message:'ok',question:'',criteria:[],explore:[],component:{title:'',replaces:'',anchor:'',position:'inside',html:'',css:'',js:'',refs:[]},checks:'',notes:''} as any;
beforeEach(()=>{localStorage.clear();seen=[];vi.spyOn(console,'info').mockImplementation(()=>{});db=database(':memory:');
 app=createPlatform({db,config,ai:new MockAIProvider(),assistant:{code:async(input:any)=>{seen.push(input);return blankAnswer;}} as any,mail:{reset:async()=>{}},shareMail:{send:async()=>{},sendInvite:async()=>{}}});});
afterEach(()=>{db.close();vi.restoreAllMocks();});

const secrets=['Priya','Sharma','Anderson','photosynthesis','priya@school.edu','102949','leaves are green','Great pacing'];
const build={title:'Priya’s coverage metrics',html:'<div class="lp-tab" data-metric="coverage" title="Ms. Anderson">55% Priya Sharma asked about photosynthesis</div><button class="lp-save">Save</button><img src="https://x.test/priya.png" alt="Priya"><p style="color:red">leaves are green</p>',
 css:'/* for Priya */.lp-tab{color:#7b29ff;background:url(https://x.test/a.png)}.lp-tab::after{content:"Anderson"}',
 js:`// Priya Sharma's class
const texts={coverage:'Great pacing, Priya',Anderson:"photosynthesis"},id=102949;
const mine=[...wandel.root.querySelectorAll('.lp-tab')],app=document.querySelector('[aria-label="Priya Sharma"]');
for(const t of mine)t.addEventListener('click',()=>{wandel.state.set('metric',t.dataset.metric);t.style.borderBottom='4px solid rgb(123, 41, 255)';wandel.el('feedback').textContent=texts[t.dataset.metric];});
wandel.root.innerHTML+=\`<b class="lp-x">leaves are green \${texts.coverage} and Ms. Anderson</b>\`;
if(/Priya/.test(app.textContent))app.classList.add('lp-on');`};
const notes='The selected metric gets class iDFmbb-x and a 4px bar drawn with ::after. The heading “Great pacing” is redrawn after a click. Priya Sharma is the teacher in .Card-sc-1. Reach priya@school.edu for help. Group 102949 is the science one.';

it('page text is taken out of notes and components, what makes them work stays, and doing it twice changes nothing',()=>{
 const out=scrubBuild(build)!,facts=scrubNotes(notes),all=JSON.stringify(out)+facts.join('\n');
 for(const secret of secrets)expect(all,secret).not.toContain(secret);
 expect(facts[0]).toBe('The selected metric gets class iDFmbb-x and a 4px bar drawn with ::after.');expect(facts).toHaveLength(3);
 for(const part of ["querySelectorAll('.lp-tab')".replace(/'/g,'"'),'addEventListener("click"','"4px solid rgb(123, 41, 255)"','wandel.state.set("metric"','wandel.el("feedback")','classList.add("lp-on")'])expect(out.js).toContain(part);
 expect(out.html).toContain('data-metric=');expect(out.html).toContain('>Save<');expect(out.css).toContain('color:#7b29ff');
 expect(()=>new Function(out.js)).not.toThrow();
 expect(scrubBuild(out)).toEqual(out);expect(scrubNotes(facts.join('\n'))).toEqual(facts);
 expect(scrubBuild({...build,js:'const ='})).toBeNull();expect(scrubNote('Call +1 415 555 0100 now')).toBeNull();
});

it('a teammate’s next request gets what an earlier one learned; it can be removed, and forgetting the app wipes it',async()=>{
 const ana=await person('ana@studio.test'),raj=await person('raj@studio.test'),eve=await person('eve@other.test');
 const team=(await call('/api/teams','POST',{name:'Studio'},ana)).data.id as string,at=`/api/knowledge/${team}`,q='?origin='+encodeURIComponent(origin);
 const token=new URL((await call(`/api/teams/${team}/invites`,'POST',{emails:['raj@studio.test']},ana)).data.invited[0].url).searchParams.get('token')!;await call('/api/invites/accept','POST',{token},raj);
 // Raw text, as a buggy extension might send it: the server takes it out itself.
 const learned={notes,build:{...build,title:'Coverage metrics',pattern}};
 expect((await call(at+'/learned','POST',{origin,learned},ana)).data.error.code).toBe('KNOWLEDGE_OFF');
 await call(at+'/enable','POST',{origin},ana);
 expect((await call(at+'/learned','POST',{origin,learned},ana)).data).toEqual({notes:3,build:true});
 await call(at+'/learned','POST',{origin,learned},raj);// the same again adds nothing
 await call(at+'/rules','POST',{origin,rule:{text:'Brand purple is #7B29FF'}},ana);
 const known=(await call(at+q,'GET',undefined,raj)).data;expect(known.notes).toHaveLength(3);expect(known.builds).toEqual([{id:expect.any(String),title:'Coverage metrics',pattern}]);
 const stored=JSON.stringify([db.prepare('SELECT * FROM knowledge_notes').all(),db.prepare('SELECT * FROM knowledge_builds').all()]);for(const secret of secrets)expect(stored,secret).not.toContain(secret);
 const ask=(cookie:string,instruction='Add more metrics like talk time',where=pattern)=>call('/api/assistant/code','POST',{instruction,page:{url:origin+'/groups/1',title:'x',viewport:{width:1,height:1},html:'<main></main>',css:'',components:[]},knowledge:{team,origin,pattern:where},requestId:crypto.randomUUID()},cookie);
 expect((await ask(raj)).status).toBe(200);const brief=seen.at(-1).appKnowledge;
 expect(brief).toContain('Brand purple is #7B29FF');expect(brief).toContain('iDFmbb-x');expect(brief).toContain('## Coverage metrics');expect(brief).toContain('querySelectorAll(".lp-tab")');expect(brief.match(/<\/app_knowledge>/g)).toHaveLength(1);
 // A request about something else on another screen gets the facts, not that component. Someone outside the team gets nothing.
 await ask(raj,'Make the header blue','/settings');expect(seen.at(-1).appKnowledge).toContain('iDFmbb-x');expect(seen.at(-1).appKnowledge).not.toContain('## Coverage metrics');
 expect((await ask(eve)).status).toBe(200);expect(seen.at(-1).appKnowledge).toBeUndefined();
 expect((await call(at+'/learned','POST',{origin,learned},eve)).status).toBe(404);
 expect((await call(`${at}/notes/${known.notes[0].id}${q}`,'DELETE',undefined,eve)).status).toBe(404);
 await call(`${at}/notes/${known.notes[0].id}${q}`,'DELETE',undefined,raj);await call(`${at}/builds/${known.builds[0].id}${q}`,'DELETE',undefined,raj);
 const after=(await call(at+q,'GET',undefined,ana)).data;expect(after.notes).toHaveLength(2);expect(after.builds).toEqual([]);
 await call(at+q,'DELETE',undefined,ana);expect(db.prepare('SELECT count(*) n FROM knowledge_notes').get()).toEqual({n:0});
});

it('the oldest notes and builds make room for new ones',async()=>{
 const ana=await person('ana@studio.test'),team=(await call('/api/teams','POST',{name:'Studio'},ana)).data.id,at=`/api/knowledge/${team}`;await call(at+'/enable','POST',{origin},ana);
 const words=['alpha','bravo','cargo','delta','eagle','fable','grape','hotel','input'];
 for(let i=0;i<31;i++)await call(at+'/learned','POST',{origin,learned:{notes:['one','two','six'].map(w=>`The row uses ${words[i%9]}-${words[Math.floor(i/9)]}-${w} class.`).join('\n'),build:{title:`Item ${i}`,pattern,html:'<i></i>',css:'',js:''}}},ana);
 const known=(await call(at+'?origin='+encodeURIComponent(origin),'GET',undefined,ana)).data;expect(known.notes).toHaveLength(80);expect(known.builds).toHaveLength(30);expect(known.builds[0].title).toBe('Item 30');
});

it('learned notes go to the team when one learns the app, taking this browser’s older ones along, and stay here otherwise',async()=>{
 const ref=<T>(current:T)=>({current}),reply={...blankAnswer,status:'component',message:'Done.',notes:'Tabs use a purple bar.',component:{...blankAnswer.component,title:'Tabs',html:'<i></i>'}};
 const run=async(extra:any)=>{const said:string[]=[];await runCodeRequest({bridge:{send:async(c:any)=>c.type==='codeContext'?{codePage:{url:origin+'/a',title:'',viewport:{width:1,height:1},html:'',css:'',components:[]}}:{codeResult:{id:'c1',problems:[]}}},context:async()=>({}),capture:async()=>undefined,setProgress(){},answer:(t:string)=>said.push(t),applying(){},onSave(){},conversation:ref([]),clarificationRequest:ref(null),pending:ref(''),epoch:ref(1),scopeRef:ref('here'),referenceRef:ref(undefined),request:1,controller:new AbortController(),value:'Add tabs',origin:'here',userId:'u',followUp:null,recordTurn:true,candidates:1,...extra} as any);expect(said).toEqual(['Done.']);await new Promise(r=>setTimeout(r));};
 rememberAppNotes(origin,'An older fact kept here.');const asked:any[]=[],shared:any[]=[],knowledge={team:crypto.randomUUID(),origin,pattern};
 const codeConversation=async(input:any)=>{asked.push(input);return [reply];};
 await run({codeConversation,knowledge,share:async(x:any)=>{shared.push(x);return true;}});
 expect(asked[0].knowledge).toEqual(knowledge);expect(shared[0].notes).toBe('Tabs use a purple bar.\nAn older fact kept here.');expect(shared[0].component.title).toBe('Tabs');expect(readAppNotes(origin)).toBe('');
 await run({codeConversation,knowledge,share:async()=>false});expect(readAppNotes(origin)).toBe('Tabs use a purple bar.');
 localStorage.clear();await run({codeConversation,knowledge:null,share:async()=>{throw new Error('must not be called');}});expect(readAppNotes(origin)).toBe('Tabs use a purple bar.');
});
