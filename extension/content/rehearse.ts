import {editableNow,selectRows,selectBox,type Behaviors,type Effect} from './behavior';
import type {Operation} from '../shared/model';

/** Visible as far as styles go: nothing on the way up is display:none or hidden. */
export const shown=(el:HTMLElement)=>{for(let node:HTMLElement|null=el;node;node=node.parentElement)if(node.hidden||getComputedStyle(node).display==='none')return false;return el.isConnected;};
export const label=(el:HTMLElement)=>`“${((el.getAttribute('aria-label')||el.textContent||el.tagName).replace(/\s+/g,' ').trim()).slice(0,50)}”`;

/**
 * Tries the behaviors a change just added, the way a person would use them, without clicking the app's own controls:
 * each click's effects run on the live preview and their outcome is checked (text editable and keeping what is typed,
 * a value stored, something shown or hidden, the ticked rows changed). Followed behaviors are tried by setting the value
 * they wait for. Returns problems in plain words; the caller restores the page afterwards.
 */
export function rehearse(ops:Operation[],behaviors:Behaviors,data:Record<string,string>,update:(data:Record<string,string>)=>void,root:HTMLElement):string[]{
 const problems:string[]=[];
 const setValues=new Map<string,string[]>();for(const op of ops)if(op.kind==='behavior')for(const effect of op.effects)if(effect.action==='set'){const [key,...rest]=(effect.value||'').split('=');setValues.set(key.trim(),[...(setValues.get(key.trim())||[]),rest.join('=').trim()]);}
 for(const op of ops){
  if(op.kind!=='behavior')continue;const entry=behaviors.entry(op.id);
  // Waiting for words on the page: unless they are there now or something here makes them appear, nobody can tell this ever starts.
  if(op.when?.text&&op.event==='load'&&!(root.textContent||'').toLowerCase().includes(op.when.text.toLowerCase())&&op.when.present){
   problems.push(`This only starts once “${op.when.text}” appears on the page, but nothing on the page shows those words, so I can’t tell it will ever start. Tie it to a click on the control the user named, or let clicking the element itself do it.`);continue;}
  if(!entry)continue;
  // A behavior that waits for a value: give it that value, as the click that sets it would, and see it take effect.
  if(op.when?.key){const before=data[op.when.key];const wanted=op.when.present?(op.when.is??'on'):'';
   if(op.when.present&&!setValues.has(op.when.key)&&!Object.hasOwn(data,op.when.key)&&op.event==='load'){/* set by an earlier step or a field; nothing to check here */}
   data[op.when.key]=wanted;update(data);if(entry.kind==='follow'&&!entry.test(data)){data[op.when.key]=before as string;update(data);continue;}
   if(entry.kind==='follow')problems.push(...check(entry.effects,'while '+op.when.key+' is '+JSON.stringify(wanted)));
   if(before===undefined)delete data[op.when.key];else data[op.when.key]=before;update(data);if(entry.kind==='follow')continue;}
  if(entry.kind!=='click')continue;
  // Rows a change to ticked rows works on: tick the first one, as a person would, if none is ticked.
  for(const effect of entry.effects)if(effect.group&&effect.action!=='select'){const rows=selectRows(root,effect.group);if(!rows.length){problems.push(`Clicking ${label(entry.source)} should change the ticked rows, but there are no checkboxes on the rows (group “${effect.group}”).`);continue;}const box=selectBox(rows[0],effect.group);if(box&&!rows.some(row=>selectBox(row,effect.group!)?.checked)){box.checked=true;}}
  const before=entry.effects.map(effect=>({effect,shown:shown(effect.el),text:effect.el.textContent}));
  behaviors.run(entry.effects,op.id);
  problems.push(...check(entry.effects,'after clicking '+label(entry.source),before));
  behaviors.endAllEdits();
 }
 return [...new Set(problems)];

 function check(effects:Effect[],when:string,before?:{effect:Effect;shown:boolean;text:string|null}[]):string[]{
  const found:string[]=[];
  for(const effect of effects){const el=effect.el,prior=before?.find(item=>item.effect===effect);
   if(!el.isConnected){found.push(`${label(el)} is gone ${when}.`);continue;}
   if(effect.action==='edit'){
    if(!editableNow(el)){found.push(`${label(el)} should become editable ${when}, but it doesn’t.`);continue;}
    if(!shown(el)){found.push(`${label(el)} becomes editable ${when}, but it is hidden, so nobody can type in it.`);continue;}
    // Type, as a person would, and check it is kept.
    const original=el.textContent||'',probe=original+' ';el.textContent=probe;el.dispatchEvent(new Event('input'));
    const key=el.dataset.dxEditKey;if(key&&data[key]!==probe.trim())found.push(`Typing in ${label(el)} ${when} is not kept.`);
    el.textContent=original;el.dispatchEvent(new Event('input'));if(key&&Object.hasOwn(data,key)&&data[key]===original.trim())delete data[key];continue;}
   if(effect.action==='show'&&!shown(el))found.push(`${label(el)} should show ${when}, but it stays hidden.`);
   if(effect.action==='hide'&&shown(el)&&!el.querySelector('[data-dx-owned]'))found.push(`${label(el)} should hide ${when}, but it stays visible.`);
   if(effect.action==='toggle'&&prior&&shown(el)===prior.shown)found.push(`${label(el)} should show or hide ${when}, but nothing changes.`);
   if(effect.action==='set'){const [key,...rest]=(effect.value||'').split('=');if(!key.trim()||!Object.hasOwn(data,key.trim()))found.push(`${when}, the value “${key.trim()}” is not stored.`);else void rest;}
   if(effect.action==='select'&&!selectRows(root,effect.group||'').length)found.push(`${when}, there are no row checkboxes to tick (group “${effect.group}”).`);
   if(effect.action==='text'&&!effect.group&&prior&&el.textContent===prior.text&&!(effect.value||'').includes('|'))found.push(`${label(el)} should change its text ${when}, but it stays the same.`);
  }
  return found;
 }
}
