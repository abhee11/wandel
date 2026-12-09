import {normalizePlan} from './plan';
import {response,type AssistantPlan,type PageContext} from './schema';

const stalled='Inspection is not revealing new information. Use the DOM details already supplied to complete the request. Do not inspect again: this response must be edit, clarify or answer. People name things on screen in their own words: when no element carries the words they used (a modal, a section, rubrics, metrics), map those words to the visible structures that fit best (repeated cards, slides or groups that look alike) and complete the edit on them; if two readings are equally likely, or what they name is not on the page, clarify with one question that names what you see. If a genuine user decision is missing, return clarify with a concrete question. If the available evidence cannot support the edit, return answer explaining the specific missing evidence without promising further work or asking the user to select an already identified element. No edit has been performed by this inspection step.';
/** Inspection is internal work, not a user choice. Bound it by new evidence as well as calls. */
export async function resolveInspections(initial:AssistantPlan,context:PageContext,options:{
 inspect:(refs:string[])=>Promise<PageContext|null>;
 replan:(context:PageContext,feedback:string)=>Promise<AssistantPlan>;
 active:()=>boolean;
 limit?:number;
}){
 let plan=initial,current=context;const seen=new Set<string>(),looked=new Set<string>();
 const assertActive=()=>{if(!options.active())throw new Error('Request canceled.');};
 for(let round=0;plan.status==='inspect'&&round<(options.limit??4);round++){
  assertActive();const refs=[...new Set(plan.candidates)];
  if(!refs.length)break;
  // Asking again for elements it has already seen in full brings nothing new: go straight to a decision.
  if(refs.every(ref=>looked.has(ref)))break;
  refs.forEach(ref=>looked.add(ref));
  const inspected=await options.inspect(refs);assertActive();
  if(!inspected)return {plan,context:current,interrupted:true,exhausted:false};
  if(inspected.workflowId!==context.workflowId||inspected.stateId!==context.stateId)throw new Error('The page changed during inspection.');
  current=inspected;
  // Ignore volatile context tokens, element reference IDs and bounds. Re-reading
  // an animated or repositioned element must not look like new structural evidence.
  const identities=new Map(current.elements.map(e=>[e.ref,e.tag+':'+e.name+':'+e.text]));
  const evidence=JSON.stringify({targets:refs.map(ref=>current.elements.find(e=>e.ref===ref)?.name||ref),elements:current.elements},(key,value)=>['ref','bounds','token'].includes(key)?undefined:typeof value==='string'&&identities.has(value)?identities.get(value):value);
  if(seen.has(evidence))break;
  seen.add(evidence);
  plan=normalizePlan(await options.replan(current,'The requested elements have now been inspected. Use their supplied labels, descendants and styles to continue. Ask the user only for a real unresolved decision, not for permission to inspect.'));assertActive();
 }
 if(plan.status==='inspect'||plan.status==='clarify'&&!plan.question?.trim()){
  // One decision pass, with the evidence and the reason for stopping. Never
  // forward an unfinished inspect response to the clarification UI.
  plan=normalizePlan(await options.replan(current,stalled+' A clarify response must include the actual question in question, not an inspection announcement.'));assertActive();
  // Give the real reason it stopped, when the last plan said one; never blame the request's wording for it.
  const why=plan.message?.trim().replace(/\s+/g,' ').slice(0,400);
  if(plan.status==='inspect'||plan.status==='clarify'&&!plan.question?.trim())return {plan:response('answer',why&&!/^(inspect|looking|let me|i'?ll (inspect|look))/i.test(why)?`Nothing changed yet. Where I got stuck: ${why}`:'Nothing changed yet: I couldn’t find the parts of the page this needs in what I can read here. Point at one example item it should work on, and I’ll build the rest from it.'),context:current,interrupted:false,exhausted:true};
 }
 return {plan,context:current,interrupted:false,exhausted:false};
}
