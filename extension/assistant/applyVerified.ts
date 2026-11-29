import {resolveInspections} from './inspection';
import {normalizePlan,validatePlanReferences} from './plan';
import {response,type AssistantPlan,type PageContext} from './schema';
export const rolledBackPreview='Preview rolled back: ';
/** A rendered change with diagnostic evidence for AI review and targeted correction. */
export const keptPreview='Preview kept: ';
/** Diagnostic evidence that a new item differs from its neighbours; AI judges whether it matters. */
export const neighbourMismatch='Does not match its neighbours: ';
/** Retry only a confirmed preflight rejection or fully restored preview, and only with a changed plan. */
export async function applyVerifiedPlan(instruction:string,initial:AssistantPlan,context:PageContext,options:{apply:(plan:AssistantPlan,c:PageContext)=>Promise<void>;refresh:()=>Promise<PageContext>;inspect?:(refs:string[])=>Promise<PageContext>;replan:(feedback:string,c:PageContext)=>Promise<AssistantPlan>;active:()=>boolean;repairing:()=>void;
 /** Click a control of the app again (a menu or dropdown that closed) and read the page once it is open; null if it can't. */
 open?:(ref:string)=>Promise<PageContext|null>;
 /** Each failed apply, with its real reason, for the failure report. */
 failed?:(message:string)=>void}){
 let plan=initial,current=context,reopened=false;
 // Result refs are names, and element refs are reissued with each fresh context;
 // compare the elements themselves, since anything else equal repeats the same failure.
 const identity=(ref:string|null,c:PageContext)=>{const e=ref&&c.elements.find(element=>element.ref===ref);return e?[e.tag,e.role,e.name,e.text,Math.round(e.bounds.x),Math.round(e.bounds.y)].join('|'):ref;};
 const signature=(p:AssistantPlan,c:PageContext)=>JSON.stringify(p.actions.map(({resultRef,targets,relativeTo,styleRef,...action})=>({...action,targets:targets.map(ref=>identity(ref,c)),relativeTo:identity(relativeTo??null,c),styleRef:identity(styleRef??null,c)}))),failed=new Set<string>();
 for(let attempt=0;attempt<3;attempt++){
  if(!options.active())throw new Error('Request canceled.');
  try{await options.apply(plan,current);return plan;}catch(error){
   const message=error instanceof Error?error.message:'';
   if(!(message.startsWith(rolledBackPreview)||message.startsWith('Preview not applied: '))||!options.active())throw error;
   options.failed?.(message);
   failed.add(signature(plan,current));if(attempt===2)throw error;
   options.repairing();current=await options.refresh();
   if(!options.active()||current.workflowId!==context.workflowId||current.stateId!==context.stateId)throw new Error('The page changed. The failed preview was restored.');
   const feedback=message.slice(0,700);plan=normalizePlan(await options.replan(feedback,current));
   if(plan.status==='inspect'||plan.status==='clarify'&&!plan.question?.trim()){
    const resolved=await resolveInspections(plan,current,{active:options.active,inspect:refs=>options.inspect?options.inspect(refs):Promise.resolve(current),replan:(expanded,note)=>options.replan(feedback+'\n'+note,expanded)});
    plan=resolved.plan;current=resolved.context;
   }
   // What the edit needed closed meanwhile (an app's dropdown closes when focus moves): open it once more and plan on it.
   if(plan.status==='open'&&plan.candidates[0]&&options.open&&!reopened){
    reopened=true;const opened=await options.open(plan.candidates[0]);
    if(opened&&options.active()){current=opened;plan=normalizePlan(await options.replan(feedback+'\nWandel opened that control again. Plan the edit on what it shows now; do not open or inspect anything else.',current));}
   }
   // Never leave the user with the AI's next step ("I'll open the dropdown…") as if it were the answer.
   if(plan.status==='open'||plan.status==='inspect'){
    const name=current.elements.find(e=>e.ref===plan.candidates[0])?.name||context.elements.find(e=>e.ref===plan.candidates[0])?.name||'';
    return response('answer',`I couldn’t apply that change${name?`: “${name.slice(0,60)}” closed before I could use it`:''}, so nothing changed. Open it yourself and ask again, or try it in smaller steps.`);
   }
   if(!options.active())throw new Error('Request canceled.');validatePlanReferences(plan,current.elements.map(e=>e.ref));
   if(plan.status!=='edit')return plan;
   if(failed.has(signature(plan,current)))throw error;
  }
 }
 return plan;
}
