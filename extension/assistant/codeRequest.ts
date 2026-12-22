/**
 * One request in code mode, worked the way a developer would:
 * 1. look: the page as HTML with its styles, a screenshot, what earlier requests learned about this app;
 * 2. explore when needed: the AI inspects elements, clicks app controls to see what they do, runs scripts (up to 3 rounds);
 * 3. build two independent answers, each with criteria restating the request, and try them in turn:
 *    the AI's own checks with real clicks, Wandel's own tests, then an independent screenshot review;
 *    of the page before, after, and after each main click;
 * 4. send what failed back, up to twice, before saying anything is done; keep what it learned for next time, for the
 *    whole team when one learns this app.
 */
import {conversationHistory} from './conversation';
import type {RequestIO} from './requestLoop';
import type {CodeAnswer,CodeRequest,CodeReviewRequest} from './codeSchema';

export const CODE_FIX_ROUNDS=2,EXPLORE_ROUNDS=3,STEP_SHOTS=4;
export type CodeIO=Pick<RequestIO,'bridge'|'context'|'capture'|'setProgress'|'answer'|'applying'|'onSave'|'conversation'|'clarificationRequest'|'pending'|'epoch'|'scopeRef'|'referenceRef'|'request'|'controller'|'value'|'origin'|'userId'|'followUp'|'recordTurn'>&{
 codeConversation(input:Omit<CodeRequest,'requestId'|'model'>,signal:AbortSignal):Promise<CodeAnswer[]>;
 codeReview?(input:Omit<CodeReviewRequest,'requestId'|'model'>,signal:AbortSignal):Promise<{pass:boolean;problems:string[]}>;
 /** The team learning this app, whose knowledge goes with each request. */
 knowledge?:CodeRequest['knowledge']|null;
 /** Gives a working request's notes and component to that team. False when they weren't saved there. */
 share?(learned:{notes:string;component:CodeAnswer['component']}):Promise<boolean>;
 /** Two independent answers per build (default on); off halves the cost. */
 candidates?:1|2;
};

/** Requests that need another screen, copying between pages, the team library or screen links stay on the step-by-step path, which can do those. */
export function codeSuits(text:string){
 return !/\b(copy|paste|duplicate)\b.*\b(from|to)\b|\bfrom (activity|page|screen|tab) ?\w*|\b(another|other|next|previous) (page|screen|activity|view)\b|\b(go to|switch to|navigate|open the \w+ page)\b|\b(link|connect)\w* (it|this|them|the \w+) to\b|\b(team|component) library\b|\bactivity \d+\b.*\bactivity \d+\b|\bnew (page|screen)\b|\bflow\b.*\bscreens?\b/i.test(text);
}

const notesKey=(url:string)=>{try{return 'wandel:app-notes:'+new URL(url).origin;}catch{return 'wandel:app-notes:';}};
export function readAppNotes(url:string){try{return localStorage.getItem(notesKey(url))||'';}catch{return '';}}
/** What a successful request learned, newest first, kept per app (origin). */
export function rememberAppNotes(url:string,notes:string){
 const fresh=notes.split(/(?<=[.!?])\s+|\n+/).map(line=>line.trim()).filter(line=>line.length>8);if(!fresh.length)return;
 const old=readAppNotes(url).split('\n').filter(Boolean),seen=new Set<string>(),kept:string[]=[];
 for(const line of [...fresh,...old]){const key=line.toLowerCase().replace(/\W+/g,' ');if(seen.has(key))continue;seen.add(key);kept.push(line);}
 let text='';for(const line of kept){if(text.length+line.length>5000)break;text+=line+'\n';}
 try{localStorage.setItem(notesKey(url),text.trim());}catch{/* memory is optional */}
}

/** Notes go to the team when one learns this app, with any this browser kept from before; otherwise they stay in this browser. */
async function keepLearned(io:CodeIO,url:string,reply:CodeAnswer){
 if(io.knowledge&&io.share&&await io.share({notes:[reply.notes,readAppNotes(url)].filter(Boolean).join('\n'),component:reply.component}).catch(()=>false)){try{localStorage.removeItem(notesKey(url));}catch{/* kept twice, harmless */}return;}
 rememberAppNotes(url,reply.notes);
}

const turnUUID=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id:undefined;

export async function runCodeRequest(io:CodeIO):Promise<{waiting:boolean}>{
 const {bridge,context,capture,setProgress,answer,applying,onSave,conversation,clarificationRequest,pending,epoch,scopeRef,referenceRef,request,controller,value,origin,userId,followUp,recordTurn}=io;
 const instruction=followUp&&recordTurn?`${followUp.text}\n\n(Answering your question:) ${value}`:value;
 const history=conversationHistory(conversation.current.filter(turn=>turn.id!==userId));
 const current=()=>request===epoch.current&&origin===scopeRef.current;
 const turnId=turnUUID(userId);
 const shot=async()=>{try{return await capture(await context(undefined,instruction));}catch{return undefined;}};
 const look=async()=>{const snapshot=await bridge.send({type:'codeContext'});if(!snapshot.codePage)throw new Error('This page can’t be read for building yet. Reload the tab and try again.');return snapshot.codePage;};
 setProgress('Reading the page…');
 let page=await look();const before=await shot(),appNotes=readAppNotes(page.url);
 const base=()=>({instruction,page,...(history.length?{history}:{}),...(before?{pageScreenshot:before}:{}),...(referenceRef.current?{referenceImage:referenceRef.current}:{}),...(appNotes?{appNotes}:{}),...(io.knowledge?{knowledge:io.knowledge}:{}),...(before?{canShoot:true}:{}),...(shots.length?{exploreImages:shots}:{}),...(turnId?{turnId}:{})});
 const explored:NonNullable<CodeRequest['explored']>=[],shots:NonNullable<CodeRequest['exploreImages']>=[];let taken=0;
 const ask=async(extra:Partial<CodeRequest>,candidates:1|2)=>{
  // Explore first, as a developer would, until the AI has what it needs.
  for(let round=0;;round++){
   const replies=await io.codeConversation({...base(),...(explored.length?{explored}:{}),...(round>=EXPLORE_ROUNDS?{mustAnswer:true}:{}),...extra,...(candidates===2?{candidates:2}:{})},controller.signal);
   if(!current())return null;
   const built=replies.filter(reply=>reply.status==='component');if(built.length)return built;
   const first=replies[0];
   if(first.status!=='explore'||round>=EXPLORE_ROUNDS)return [first];
   setProgress('Looking at how the page works…');
   // The steps run in order; the page waits after each screenshot step while the panel takes the picture.
   for(let at=0;at<first.explore.length;){
    const stop=first.explore.findIndex((step,i)=>i>=at&&step.tool==='screenshot'),end=stop<0?first.explore.length:stop+1;
    const result=await bridge.send({type:'codeExplore',steps:first.explore.slice(at,end)}),found=(result.codeExplored||[]).map(step=>({...step,result:step.result.slice(0,6000)}));at=end;
    if(!current())return null;
    if(stop>=0&&found.length){const image=await shot(),last=found[found.length-1];if(image){const label=`Exploring screenshot ${++taken}`;shots.push({label,image});shots.splice(0,Math.max(0,shots.length-3));last.result+=` See “${label}”.`;}else last.result='The page couldn’t be photographed; use inspect instead.';}
    explored.push(...found);
   }
   explored.splice(0,Math.max(0,explored.length-24));
   page=await look();
  }
 };
 let id='',facts:string[]=[];
 // Goes through the component's main clicks again, with a picture after each; the page is put back at the end.
 const stepShots=async()=>{
  const steps:CodeReviewRequest['steps']=[];
  try{for(let start=true;steps.length<=STEP_SHOTS;start=false){
   const at=(await bridge.send({type:'codeWalk',start})).codeWalk;if(!at||!current())break;
   const image=steps.length<STEP_SHOTS?await shot():undefined;if(image)steps.push({label:at.label.slice(0,200),image});
  }}catch{/* the review works without them */}
  return steps;
 };
 // Places one answer, tries it every way Wandel can, and returns what's wrong with it.
 const attempt=async(reply:CodeAnswer,token:string):Promise<string[]>=>{
  const component={...reply.component,replaces:reply.component.replaces||id};
  let problems:string[];
  try{const result=await bridge.send({type:'codeApply',answer:component,checks:reply.checks,token});id=result.codeResult?.id||id;facts=result.codeResult?.facts||facts;problems=result.codeResult?.problems||[];}
  catch(error){problems=[error instanceof Error?error.message:'It couldn’t be placed on the page.'];}
  if(!problems.length&&before&&io.codeReview){
   setProgress('Checking how it looks…');const after=await shot();
   if(after){try{const review=await io.codeReview({instruction,criteria:reply.criteria,before,after,steps:await stepShots(),...(turnId?{turnId}:{})},controller.signal);if(!review.pass)problems=review.problems.map(p=>'Review of the screenshot: '+p);}catch{/* the review is a second opinion; without it the checks stand */}}
  }
  return problems;
 };
 let best:{reply:CodeAnswer;problems:string[];token:string}|null=null,previous:CodeRequest['previous'];
 for(let round=0;round<=CODE_FIX_ROUNDS;round++){
  setProgress(round?'Fixing what didn’t work…':'Designing it…');
  const replies=await ask(previous?{previous}:{},io.candidates??2);if(!replies)return {waiting:false};
  const first=replies[0];
  if(first.status==='question'){clarificationRequest.current={text:instruction,id:userId,scope:origin,code:true} as typeof clarificationRequest.current;{const said=first.message.trim(),asked=first.question.trim();answer(!asked||said.includes(asked)?said:asked.includes(said)?asked:said+'\n\n'+asked);}return {waiting:true};}
  if(first.status!=='component'){answer(first.message||'I looked, but couldn’t build this. Tell me more about what you want.');pending.current='';return {waiting:false};}
  applying();
  for(const [index,reply] of replies.entries()){
   setProgress(round?'Trying the fix…':index?'Trying another way…':'Building it and trying it…');
   const token=crypto.randomUUID(),tried=id,problems=await attempt(reply,token);if(!current())return {waiting:false};
   // An answer that couldn't be placed is never the best while another one is on the page.
   if(id&&(!best||problems.length<best.problems.length)&&(tried!==id||!problems.some(p=>/no longer on the page|isn’t on the page it was shown/.test(p))))best={reply,problems,token};else if(!best)best={reply,problems,token};
   if(!problems.length){onSave();pending.current='';answer(reply.message,true);void keepLearned(io,page.url,reply);return {waiting:false};}
  }
  if(round===CODE_FIX_ROUNDS)break;
  // The next fix starts from the version its problems are about.
  if(id)await bridge.send({type:'codeRestore',token:best!.token}).catch(()=>{});
  page=await look();
  previous={answer:{...best!.reply,component:{...best!.reply.component,replaces:id}},problems:[...(id?[`The component's id is ${id}; answer with replaces "${id}". Element numbers (data-w) are renumbered on every request, so use the ones in the page below.`]:[]),...best!.problems.slice(0,6),...facts.map(fact=>fact.slice(0,400))].slice(0,10)};
 }
 // Still not right after the fixes: the best attempt stays for the user to see, and they hear exactly what doesn't work.
 if(best&&id){await bridge.send({type:'codeRestore',token:best.token}).catch(()=>{});onSave();}
 pending.current='';
 answer(`${best?.reply.message.trim()||'I built it.'}\n\nI tried it and it isn’t fully working yet: ${(best?.problems||[]).slice(0,2).join(' ')}${id?' You can undo it, or tell me what to change.':''}`,!!id);
 return {waiting:false};
}
