// Nov 29 on M2: a step had just added five "Archive this activity?" confirmations as screens. The next step asked to look at
// one; the panel looked it up in its own, older copy of the flow, threw "State not found." and the request ended with a generic error.
import {it,expect,vi} from 'vitest';
vi.mock('../extension/sidepanel/accountClient',()=>({accountToken:vi.fn(async()=>'token'),tokenMissReport:vi.fn(()=>null)}));
import {runRequest} from '../extension/assistant/requestLoop';
import {createWorkflow} from '../extension/prototype/engine';
import {response} from '../extension/assistant/schema';
const ref=<T,>(current:T)=>({current});

it('reaches a screen that the previous step just added',async()=>{
 const stale=createWorkflow(new URL('https://app.example.test/groups/1'));
 const fresh={...stale,states:[...stale.states,{...stale.states[0],id:'confirm',parent:stale.entry,title:'Archive this activity?',operations:[]}]};
 const page={elements:[],recent:[],lastGroup:null,lastView:null,token:'t',workflowId:stale.id,stateId:stale.entry,views:fresh.states.map(s=>({id:s.id,title:s.title}))} as any;
 const sent:any[]=[];const bridge={send:vi.fn(async(command:any)=>{sent.push(command);return {workflow:fresh,stateId:stale.entry} as any;})};
 const reopen=ref<any>(null);
 await runRequest({bridge,context:async()=>page,capture:async()=>undefined,planConversation:vi.fn(async()=>response('inspect','Checking the confirmation.',[],['view:confirm'])) as any,verifyConversation:vi.fn() as any,
  talkContext:p=>p,workflow:()=>stale,setProgress:()=>{},setMessage:()=>{},answer:()=>{},remember:async()=>{},setClarification:()=>{},applying:()=>{},onSave:()=>{},stillHere:()=>true,
  conversation:ref([]),reopen,lastPlan:ref(''),spokenLine:ref(''),clarificationRequest:ref(null),continuation:ref(null),pending:ref(''),watchRequest:ref(null),epoch:ref(1),scopeRef:ref('s'),referenceRef:ref(undefined),
  request:1,controller:new AbortController(),followUp:null,recordTurn:true,value:'Wire the Archive buttons',origin:'s',userId:'u'});
 // It went to that screen and kept the request to continue there.
 expect(sent).toContainEqual({type:'state',id:'confirm'});expect(reopen.current?.id).toBe('u');
});
