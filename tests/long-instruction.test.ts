// @vitest-environment jsdom
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {database,type DB} from '../platform/server/db';
import {createPlatform} from '../platform/server/app';
import {configuration} from '../platform/server/config';
import {MockAIProvider} from '../platform/server/providers';
import {response,INSTRUCTION_LIMIT,type PageContext} from '../extension/assistant/schema';
import {conversationInstruction,conversationHistory,continueRequest} from '../extension/assistant/conversation';

// A tester pasted scores and feedback for three metrics: nearly 6,000 characters, of which only the first 1,600 used to arrive.
const feedback=(name:string,score:number)=>`"${name}": {"score": ${score}, "feedback": "${('Students practiced the '+name+' work through modeling, repetition and blending. ').repeat(22)}"}`;
const pasted=`Add 3 more metrics similar to talk time for the following\n\nLesson plan coverage\nLesson plan fidelity\nLesson plan on time\n\n{\n${feedback('coverage',55)},\n${feedback('fidelity',67)},\n${feedback('on_time',39)}\n}\n\nask questions before proceeding`;

let db:DB,app:ReturnType<typeof createPlatform>,plan:ReturnType<typeof vi.fn>;
const config=configuration({WANDEL_AUTH_MODE:'legacy'},'long-instruction-pepper-32-characters');
const call=async(path:string,method='GET',body?:unknown,cookie='')=>{const r=await app.handle(new Request(config.origin+path,{method,headers:{Origin:config.origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}));return {status:r.status,data:await r.json()};};
const person=async(email:string)=>(await app.handle(new Request(config.origin+'/api/auth/signup',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email,password:'a-strong-test-password'})}))).headers.get('set-cookie')!.split(';')[0];
const context:PageContext={token:'token',workflowId:'workflow',stateId:'base',route:'/',selected:null,hover:null,styleReference:null,elements:[{ref:'e1',tag:'section',role:'',name:'Cards',text:'Cards',attributes:{},classes:[],bounds:{x:0,y:0,width:50,height:20},visible:true,disabled:false,parent:null,children:[],style:{},interactive:false,owned:false}],recent:[],lastGroup:null,lastView:null,views:[{id:'base',title:'Existing application'}],limitations:[]};
beforeEach(()=>{vi.spyOn(console,'info').mockImplementation(()=>{});db=database(':memory:');plan=vi.fn().mockResolvedValue(response('answer','Ok.'));app=createPlatform({db,config,assistant:{plan,transcribe:vi.fn()},ai:new MockAIProvider(),mail:{reset:async()=>{}},shareMail:{send:async()=>{},sendInvite:async()=>{}}});});
afterEach(()=>{db.close();vi.restoreAllMocks();});

it('the pasted request is long enough to have been cut before',()=>{expect(pasted.length).toBeGreaterThan(5000);expect(pasted.length).toBeLessThan(INSTRUCTION_LIMIT);});

it('the server takes the whole pasted request and hands all of it to the AI',async()=>{
 const cookie=await person('tester@studio.test');
 const result=await call('/api/assistant/plan','POST',{instruction:pasted,context,requestId:crypto.randomUUID(),history:[{role:'user',text:pasted,status:'sent'}]},cookie);
 expect(result.status).toBe(200);
 const sent=plan.mock.calls[0][0];expect(sent.instruction).toBe(pasted);expect(sent.instruction).toContain('"on_time": {"score": 39');expect(sent.history[0].text).toBe(pasted.replace(/\s+/g,' ').trim());
});

it('a request over the limit is refused, not cut short',async()=>{
 const cookie=await person('tester@studio.test');
 const result=await call('/api/assistant/plan','POST',{instruction:'x'.repeat(INSTRUCTION_LIMIT+1),context,requestId:crypto.randomUUID()},cookie);
 expect(result.status).toBe(400);expect(plan).not.toHaveBeenCalled();
});

it('answers to Wandel’s questions keep the whole pasted data',()=>{
 let request=continueRequest(pasted,'just do the first one for now');request=continueRequest(request,'Yes');
 expect(request).toContain(pasted);expect(request).toContain('User clarification: Yes');
});

it('later turns still carry the pasted data, and recent context still rides along',()=>{
 const turns=[{role:'user' as const,text:pasted,status:'sent' as const},{role:'assistant' as const,text:'Added Lesson plan coverage at 55%.'}];
 expect(conversationHistory(turns)[0].text).toBe(pasted);
 const next=conversationInstruction('styling is a bit off',turns);expect(next.endsWith('styling is a bit off')).toBe(true);expect(next).toContain('Added Lesson plan coverage');
 expect(conversationInstruction(pasted,turns).endsWith(pasted)).toBe(true);
});
