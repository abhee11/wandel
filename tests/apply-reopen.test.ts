// Nov 29 on M2: "add Manage activities… to the Activity dropdown" failed to apply twice because the dropdown had
// closed, then the AI's next step ("I'll open the Activity dropdown…") was shown as the answer and nothing happened.
import {it,expect,vi} from 'vitest';
vi.mock('../extension/sidepanel/accountClient',()=>({accountToken:vi.fn(async()=>'token'),tokenMissReport:vi.fn(()=>null)}));
import {applyVerifiedPlan} from '../extension/assistant/applyVerified';
import {response,action} from '../extension/assistant/schema';
const element=(ref:string,name:string)=>({ref,tag:'button',role:'',name,text:name,attributes:{},classes:[],bounds:{x:0,y:0,width:10,height:10},visible:true,disabled:false,parent:null,children:[],style:{},interactive:true,owned:false});
const page=(...refs:[string,string][])=>({elements:refs.map(([r,n])=>element(r,n)),stateId:'s',workflowId:'w',token:'t'} as any);
const closed=page(['menu','Open Select activity']),opened=page(['menu','Open Select activity'],['option','Week 1']);
const edit=response('edit','Adding the option.',[action('create',['option'],{position:'after',element:'button',text:'Manage activities…'} as any)]);

it('opens a control that closed again and applies the edit on what it shows',async()=>{
 const apply=vi.fn().mockRejectedValueOnce(new Error('Preview not applied: unknown element option')).mockResolvedValue(undefined);
 const replan=vi.fn().mockResolvedValueOnce(response('open','I’ll open the Activity dropdown.',[],['menu'])).mockResolvedValueOnce(edit);
 const open=vi.fn(async()=>opened),failed=vi.fn();
 const plan=await applyVerifiedPlan('add it',edit,opened,{apply,refresh:async()=>closed,replan,open,failed,active:()=>true,repairing:()=>{}});
 expect(open).toHaveBeenCalledWith('menu');expect(plan.status).toBe('edit');expect(apply).toHaveBeenCalledTimes(2);
 expect(failed).toHaveBeenCalledWith('Preview not applied: unknown element option');
});

it('says plainly that nothing changed when it can’t get the control open again',async()=>{
 const apply=vi.fn().mockRejectedValue(new Error('Preview not applied: unknown element option'));
 const replan=vi.fn().mockResolvedValue(response('open','I’ll open the Activity dropdown.',[],['menu']));
 const plan=await applyVerifiedPlan('add it',edit,opened,{apply,refresh:async()=>closed,replan,open:async()=>null,active:()=>true,repairing:()=>{}});
 expect(plan.status).toBe('answer');expect(plan.message).toBe('I couldn’t apply that change: “Open Select activity” closed before I could use it, so nothing changed. Open it yourself and ask again, or try it in smaller steps.');
});
