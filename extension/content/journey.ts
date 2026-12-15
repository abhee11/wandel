import {selectRows,selectBox,Behaviors,type Effect} from './behavior';
import type {Operation} from '../shared/model';
import {shown,label} from './rehearse';

export type JourneyHooks={
 /** A real press on the element: pointer, mouse and click events through the page, so the app's own handlers run too; resolves once the page settles. */
 press:(el:HTMLElement)=>Promise<void>;
 /** Controls the journey must not press, such as ones that open another screen. */
 skip?:(el:HTMLElement)=>boolean;
};

const disabled=(el:HTMLElement)=>{const control=el.closest<HTMLElement>('button,input,select,textarea,[aria-disabled]')||el;return (control as HTMLButtonElement).disabled===true||control.getAttribute('aria-disabled')==='true'||getComputedStyle(control).pointerEvents==='none';};
/** Parts of the app a person would notice going away: headings, rows, paragraphs, labels and buttons. A menu or popup closing after a pick is expected, and Wandel's own parts come and go by their own rules, so neither counts. */
const landmarks=(root:HTMLElement)=>[...root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,[role=heading],p,li,label,button,[data-dx-select-row]')].filter(el=>!el.closest('[role=menu],[role=listbox],[role=tooltip],[data-dx-owned],[data-dx-logic]')&&shown(el));

/**
 * Walks what a change built the way a person would use it: real presses on the controls Wandel built, in the order the plan gives
 * them, through the page's own handlers as well as Wandel's. Finds what a person would hit and the effect checks cannot see: a control
 * that never shows or stays disabled, or a click the page also reacts to by closing or removing other parts of it.
 * The caller restores Wandel's values and re-renders afterwards.
 */
export async function journey(ops:Operation[],behaviors:Behaviors,root:HTMLElement,hooks:JourneyHooks):Promise<string[]>{
 type Step={source:HTMLElement;effects:Effect[]};
 const steps:Step[]=[];
 for(const op of ops){
  if(op.kind!=='behavior'||op.event!=='click')continue;
  const entry=behaviors.entry(op.id);if(!entry||entry.kind!=='click')continue;
  // Pressed for real: what Wandel built, and app controls whose click Wandel takes over entirely. An app control whose own click still runs (an Edit that also renames) is tried without pressing it (rehearse).
  if(hooks.skip?.(entry.source)||!entry.source.closest('[data-dx-owned]')&&Behaviors.additive([entry]))continue;
  const known=steps.find(step=>step.source===entry.source);if(known)known.effects.push(...entry.effects);else steps.push({source:entry.source,effects:[...entry.effects]});
 }
 // Parts a behavior shows or hides on purpose, at a click or while a mode is on: their coming and going is the point.
 const meant=behaviors.moving();
 // An entry point may sit in a menu of the app that is closed now: start from the first control a person can see.
 const first=steps.findIndex(step=>shown(step.source));if(first<0)return [];
 const problems:string[]=[],done:string[]=[];
 const after=()=>done.length?' after clicking '+done.join(', then '):'';
 for(const step of steps.slice(first)){
  const el=step.source;if(!el.isConnected)continue;
  if(!shown(el)){problems.push(`${label(el)} never shows${after()}, so nobody can click it.`);break;}
  if(disabled(el)){problems.push(`${label(el)} stays disabled${after()}, so clicking it does nothing.`);break;}
  // An app control is pressed only while Wandel takes its click over (its condition holds); otherwise the app's own click would run.
  if(!el.closest('[data-dx-owned]')){const taken=behaviors.forClick(el);if(!taken||Behaviors.additive(taken))continue;}
  // A change to the ticked rows needs one ticked, as a person would tick it first.
  for(const effect of step.effects)if(effect.group&&effect.action!=='select'){const rows=selectRows(root,effect.group);if(rows.length&&!rows.some(row=>selectBox(row,effect.group!)?.checked)){const box=selectBox(rows[0],effect.group);if(box&&shown(box)&&!box.disabled)await hooks.press(box);}}
  const watched=landmarks(root).filter(part=>!el.contains(part)&&!part.contains(el)&&!meant.some(hidden=>hidden.contains(part)));
  const before=step.effects.map(effect=>({effect,shown:shown(effect.el)}));
  await hooks.press(el);
  const lost=watched.filter(part=>!part.isConnected||!shown(part));
  if(lost.length){const named=lost.find(part=>part.matches('h1,h2,h3,h4,h5,h6,[role=heading]'))||lost[0];
   problems.push(`Clicking ${label(el)} also made ${label(named)}${lost.length>1?` and ${lost.length-1} other part${lost.length>2?'s':''} of the page`:''} disappear${after()}: the page itself reacted to the click as well, so the rest of the steps can’t be used.`);break;}
  for(const {effect,shown:was} of before){
   if(!effect.el.isConnected)continue;
   if(effect.action==='show'&&!shown(effect.el))problems.push(`${label(effect.el)} should show after clicking ${label(el)}, but it stays hidden.`);
   if(effect.action==='toggle'&&shown(effect.el)===was)problems.push(`${label(effect.el)} should show or hide after clicking ${label(el)}, but nothing changes.`);
  }
  if(problems.length)break;
  done.push(label(el));
 }
 return [...new Set(problems)];
}
