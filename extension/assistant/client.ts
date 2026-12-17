import {withDeadline} from './deadline';
import {accountConfig} from '../shared/accountConfig';
import {accountToken,tokenMissReport} from '../sidepanel/accountClient';
import {conversationHistory,type ChatTurn} from './conversation';
import {AssistantPlanSchema,PageContextSchema,VisualVerdictSchema,type AssistantPlan,type PageContext} from './schema';
import {continuesChat,stableNames} from './stableRefs';
import type {ModelChoice} from '../shared/models';
import {CodeAnswerSchema,CodeReviewSchema,type CodeAnswer,type CodeRequest,type CodeReviewRequest} from './codeSchema';
async function request(path:string,body:BodyInit,contentType:string,signal:AbortSignal,ms?:number){
 return withDeadline(async bounded=>{
 const token=await accountToken();if(bounded.aborted)throw new Error('Request canceled.');const result=await fetch(accountConfig.apiOrigin+'/api/assistant/'+path,{method:'POST',credentials:'omit',headers:{'Content-Type':contentType,Authorization:'Bearer '+token},body,signal:bounded});
 const data=await result.json();
 // The token worked this time; if it went missing before, the server log hears why.
 if(result.ok&&path!=='diagnostic'){const miss=tokenMissReport();if(miss)reportFailure({detail:miss.slice(0,600)});}
 // Limit codes travel with the message so the conversation can say which limit applies and when it clears.
 if(!result.ok){const e=data.error||{},tag=['AI_LIMIT_REACHED','RATE_LIMITED','AI_RATE_LIMITED','AI_NOT_CONFIGURED','ASSISTANT_DISABLED','ASSISTANT_TIMEOUT','INCOMPLETE_PLAN'].includes(e.code)?` [${e.code}${e.resetsAt?';resets='+e.resetsAt:''}${e.retryAfter?';wait='+e.retryAfter:''}]`:'';throw new Error((e.message||'The assistant is unavailable. Your draft is unchanged.')+tag);}
 return data;
 },signal,ms);
}
// turnId groups every call for one chat message, which counts as one AI action.
/** The models this server offers. An older server, or none signed in, simply shows no switcher. */
export async function availableModels(){const token=await accountToken();const result=await fetch(accountConfig.apiOrigin+'/api/assistant/models',{credentials:'omit',headers:{Authorization:'Bearer '+token}});if(!result.ok)return {models:[] as ModelChoice[],default:''};const list=await result.json() as {models:ModelChoice[];default:string;code?:boolean};serverCode=!!list.code;return list;}
let serverCode=false;
/** Whether requests are built as code components: the server says so (WANDEL_CODE_MODE), or this browser turned it on to try it. */
export const codeMode=()=>{try{const local=localStorage.getItem('wandel:code');return local==='1'||(local!=='0'&&(serverCode||builtWithCode));}catch{return serverCode||builtWithCode;}};
const builtWithCode=process.env.WANDEL_CODE_DEFAULT==='true';
/** Code mode: the page as HTML to the AI, one component and its checks back. A component takes longer to write than a plan. */
export async function codeConversation(input:Omit<CodeRequest,'requestId'|'model'>,signal:AbortSignal):Promise<CodeAnswer[]>{const model=chosenModel();
 const data=await request('code',JSON.stringify({...(model?{model}:{}),...input,requestId:crypto.randomUUID()}),'application/json',signal,300000);
 return (Array.isArray(data.answers)?data.answers:[data.answer]).map((answer:unknown)=>CodeAnswerSchema.parse(answer));}
/** The independent screenshot review of a built component; a server without it passes everything. */
export async function codeReview(input:Omit<CodeReviewRequest,'requestId'|'model'>,signal:AbortSignal):Promise<{pass:boolean;problems:string[]}>{const model=chosenModel();
 const data=await request('code-review',JSON.stringify({...(model?{model}:{}),...input,requestId:crypto.randomUUID()}),'application/json',signal,120000);
 return CodeReviewSchema.parse(data.review);}
const modelKey='wandel:model';
export const chosenModel=()=>localStorage.getItem(modelKey)||undefined;
export const chooseModel=(id:string)=>localStorage.setItem(modelKey,id);
/** The team App knowledge this panel plans with: set by the panel for the app it is on, or null when no team learns it. */
let knowledgeTarget:{team:string;origin:string;pattern:string}|null=null;
export function setKnowledgeTarget(target:typeof knowledgeTarget){knowledgeTarget=target;}
export async function planConversation(instruction:string,context:PageContext,signal:AbortSignal,history:ChatTurn[]=[],referenceImage?:string,pageScreenshot?:string,turnId?:string,retry=false,slim=false,note?:string){const model=chosenModel();
 // slim: the first call of a request, where the server may send the AI a slimmer page; calls after an inspection,
 // a failed check or an opened screen leave it out, so what was inspected or opened reaches the AI in full.
 // A fresh request leaves out the chat and the session's memory, so the same request on the same screen gets the same input.
 // A retry or repair keeps the chat: it carries why the last attempt failed.
 // `note` is Wandel's own word to the AI inside one request (what an inspection found, that it must decide now). It is
 // always sent, and doesn't count as chat: without it a fresh request asked the AI the very same question again.
 const fresh=!continuesChat(instruction,history);let sent=context;
 if(fresh){const candidate=PageContextSchema.safeParse({...context,workspace:undefined,recent:[],edits:[],lastCard:null,lastGroup:null});if(candidate.success)sent=candidate.data;}
 const named=stableNames(JSON.stringify(sent));
 const data=await request('plan',JSON.stringify({...(model?{model}:{}),instruction,context:JSON.parse(named.text),history:conversationHistory([...(fresh&&!retry?[]:history),...(note?[{role:'assistant' as const,text:note,status:'sent' as const}]:[])]),...(referenceImage?{referenceImage}:{}),...(pageScreenshot?{pageScreenshot}:{}),requestId:crypto.randomUUID(),...(turnId?{turnId}:{}),steps:true,every:true,compact:true,capabilities:['every','compact','copy','library'],...(knowledgeTarget?{knowledge:knowledgeTarget}:{}),...(slim?{slim:true}:{}),...(retry?{retry:true}:{})}),'application/json',signal);
 return AssistantPlanSchema.parse(JSON.parse(named.restore(JSON.stringify(data.plan))));}
export async function transcribeInstruction(wav:Blob,signal:AbortSignal,turnId?:string){const data=await request('transcribe?requestId='+crypto.randomUUID()+(turnId?'&turnId='+turnId:''),wav,'audio/wav',signal);if(typeof data.text!=='string'||!data.text.trim())throw new Error('No instruction was recognized. Try again or type instead.');return data.text as string;}

/** A natural spoken version of a short reply, as playable audio. */
export async function speakReply(text:string,signal:AbortSignal){const data=await request('speak',JSON.stringify({text}),'application/json',signal);if(typeof data.audio!=='string'||!data.audio)throw new Error('No audio came back.');return 'data:audio/mpeg;base64,'+data.audio;}
/** Sends a failed edit's reason to the server log so it can be diagnosed without asking the user; failures to report are ignored. */
export function reportFailure(report:{detail:string;instruction?:string;plan?:string;page?:string;applied?:boolean}){void request('diagnostic',JSON.stringify(report),'application/json',new AbortController().signal).catch(()=>{});}
export async function verifyConversation(instruction:string,plan:AssistantPlan,before:string,after:string,signal:AbortSignal,turnId?:string,reference?:string){const data=await request('verify',JSON.stringify({instruction,plan,before,after,...(reference?{reference}:{}),requestId:crypto.randomUUID(),...(turnId?{turnId}:{})}),'application/json',signal);return VisualVerdictSchema.parse(data.verdict);}
