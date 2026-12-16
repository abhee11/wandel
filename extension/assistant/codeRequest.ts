/**
 * One request in code mode, from the page to the reply: the AI sees the page as HTML with its styles and a screenshot,
 * answers with one component and the checks that prove it, Wandel places it and runs the checks with real clicks,
 * and what fails goes back to the AI to fix, up to twice, before Wandel says anything is done.
 */
import {conversationHistory} from './conversation';
import type {RequestIO} from './requestLoop';
import type {CodeAnswer,CodeRequest} from './codeSchema';

export const CODE_FIX_ROUNDS=2;
export type CodeIO=Pick<RequestIO,'bridge'|'context'|'capture'|'setProgress'|'answer'|'applying'|'onSave'|'conversation'|'clarificationRequest'|'pending'|'epoch'|'scopeRef'|'referenceRef'|'request'|'controller'|'value'|'origin'|'userId'|'followUp'|'recordTurn'>&{
 codeConversation(input:Omit<CodeRequest,'requestId'|'model'>,signal:AbortSignal):Promise<CodeAnswer>;
};

export async function runCodeRequest(io:CodeIO):Promise<{waiting:boolean}>{
 const {bridge,context,capture,setProgress,answer,applying,onSave,conversation,clarificationRequest,pending,epoch,scopeRef,referenceRef,request,controller,value,origin,userId,followUp,recordTurn}=io;
 // An answer to Wandel's question continues the request it asked about.
 const instruction=followUp&&recordTurn?`${followUp.text}\n\n(Answering your question:) ${value}`:value;
 const history=conversationHistory(conversation.current.filter(turn=>turn.id!==userId));
 const current=()=>request===epoch.current&&origin===scopeRef.current;
 const look=async()=>{
  const snapshot=await bridge.send({type:'codeContext'});if(!snapshot.codePage)throw new Error('This page can’t be read for building yet. Reload the tab and try again.');
  // The screenshot is taken by the panel's usual capture, which works from a page description.
  let screenshot:string|undefined;try{screenshot=await capture(await context(undefined,instruction));}catch{screenshot=undefined;}
  return {page:snapshot.codePage,screenshot};
 };
 setProgress('Reading the page…');
 let {page,screenshot}=await look();
 let previous:CodeRequest['previous'];let id='';let problems:string[]=[];let last:CodeAnswer|undefined;
 for(let round=0;round<=CODE_FIX_ROUNDS;round++){
  setProgress(round?'Fixing what didn’t work…':'Designing it…');
  const reply=await io.codeConversation({instruction,page,...(history.length?{history}:{}),...(screenshot?{pageScreenshot:screenshot}:{}),...(referenceRef.current?{referenceImage:referenceRef.current}:{}),...(previous?{previous}:{})},controller.signal);
  if(!current())return {waiting:false};
  last=reply;
  if(reply.status==='question'){clarificationRequest.current={text:instruction,id:userId,scope:origin};answer([reply.message.trim(),reply.question.trim()].filter(Boolean).join('\n\n'));return {waiting:true};}
  if(reply.status==='answer'){answer(reply.message);pending.current='';return {waiting:false};}
  applying();setProgress(round?'Trying the fix…':'Building it and trying it…');
  const component={...reply.component,replaces:reply.component.replaces||id};
  try{const result=await bridge.send({type:'codeApply',answer:component,checks:reply.checks,token:crypto.randomUUID()});id=result.codeResult?.id||id;problems=result.codeResult?.problems||[];}
  catch(error){problems=[error instanceof Error?error.message:'It couldn’t be placed on the page.'];}
  if(!current())return {waiting:false};
  if(!problems.length){onSave();pending.current='';answer(reply.message,true);return {waiting:false};}
  if(round===CODE_FIX_ROUNDS)break;
  // The page is read again: the component is on it now, and every element is numbered afresh.
  previous={answer:{...reply,component},problems:[...(id?[`The component's id is ${id}; answer with replaces "${id}". Element numbers (data-w) are renumbered on every request, so use the ones in the page below.`]:[]),...problems].slice(0,10)};
  ({page,screenshot}=await look());
 }
 // Still not right after the fixes: the change stays for the user to see, and they hear exactly what doesn't work.
 if(id)onSave();pending.current='';
 answer(`${last?.message.trim()||'I built it.'}\n\nI tried it and it isn’t fully working yet: ${problems.slice(0,2).join(' ')}${id?' You can undo it, or tell me what to change.':''}`,!!id);
 return {waiting:false};
}
