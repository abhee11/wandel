// Dec 12 on M2: "Clicking on edit should allow to edit that field" was built on words the app never shows, and Wandel said it was done.
// Now what is built is tried; if it doesn't work the AI is told exactly what failed, and if it still fails the change is taken off and the user hears why.
import {it,expect,vi} from 'vitest';
vi.mock('../extension/sidepanel/accountClient',()=>({accountToken:vi.fn(async()=>'token'),tokenMissReport:vi.fn(()=>null)}));
import {runRequest,triedPrefix} from '../extension/assistant/requestLoop';
import {keptPreview} from '../extension/assistant/applyVerified';
import {createWorkflow} from '../extension/prototype/engine';
import {response} from '../extension/assistant/schema';
const ref=<T,>(current:T)=>({current});
const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null,resultRef:null,radioGroup:null,inputType:null};

const run=async(fixWorks:boolean)=>{
 const workflow=createWorkflow(new URL('https://app.example.test/clips'));
 const page={elements:[{ref:'e1',tag:'p',text:'Overall summary.',name:''},{ref:'e2',tag:'button',text:'',name:'Edit name'}],recent:[],lastGroup:null,lastView:null,token:'t',workflowId:workflow.id,stateId:workflow.entry,views:[]} as any;
 const sent:any[]=[];let applies=0;
 const bridge={send:vi.fn(async(command:any)=>{sent.push(command.type);
  if(command.type==='assistantApply'){applies++;if(applies===1||!fixWorks)throw new Error(keptPreview+triedPrefix+'This only starts once “Cancel” appears on the page, but nothing on the page shows those words.');}
  return {workflow,stateId:workflow.entry} as any;})};
 const first=response('edit','Summary editable in Edit mode.',[{...blank,kind:'behavior',event:'load',targets:['e1'],condition:{ref:null,text:'Cancel',key:null,is:null,present:true},effects:[{action:'edit',targets:['e1'],value:'s',group:null,seconds:null}]} as any]);
 const fix=response('edit','Editing now follows Edit name.',[{...blank,kind:'behavior',event:'click',targets:['e2'],effects:[{action:'edit',targets:['e1'],value:'s',group:null,seconds:null}]} as any]);
 const requests:string[]=[];const planConversation=vi.fn(async(request:string)=>{requests.push(request);return requests.length===1?first:fix;});
 const answers:string[]=[];
 await runRequest({bridge,context:async()=>page,capture:async()=>undefined,planConversation:planConversation as any,verifyConversation:vi.fn() as any,
  talkContext:(p:any)=>p,workflow:()=>workflow,setProgress:()=>{},setMessage:()=>{},answer:(text:string)=>{answers.push(text);},remember:async()=>{},setClarification:()=>{},applying:()=>{},onSave:()=>{},stillHere:()=>true,
  conversation:ref([]),reopen:ref(null),lastPlan:ref(''),spokenLine:ref(''),clarificationRequest:ref(null),continuation:ref(null),pending:ref(''),watchRequest:ref(null),epoch:ref(1),scopeRef:ref('s'),referenceRef:ref(undefined),
  request:1,controller:new AbortController(),followUp:null,recordTurn:true,value:'Clicking on edit should allow to edit that field',origin:'s',userId:'u'} as any);
 return {sent,requests,answers};
};

it('tells the AI exactly what failed when it was tried, and keeps the fixed version',async()=>{
 const {requests,answers,sent}=await run(true);
 expect(requests[1]).toMatch(/TRIED the way a person would use it, and it does not work yet: This only starts once “Cancel”/);
 expect(sent).not.toContain('undo');expect(answers.at(-1)).not.toMatch(/doesn’t work/);
});

it('takes a change that still doesn’t work off the page and says why, instead of calling it done',async()=>{
 const {answers,sent}=await run(false);
 expect(sent.filter(type=>type==='undo').length).toBe(3);
 expect(answers.at(-1)).toMatch(/^I built it and tried it the way you would use it, and it doesn’t work yet.*“Cancel”/);
 expect(answers.at(-1)).not.toMatch(/screenshot|review|signal/i);
});
