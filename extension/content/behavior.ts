import {remoteCss} from './customMarkup';
import {appToastLook} from './appToast';
import {fill} from './blockData';
/** General prototype behavior: when something happens on one element, show, hide, toggle, relabel or restyle others. Every change is reversible from a snapshot. */
export type Effect={action:'show'|'hide'|'toggle'|'text'|'style'|'choose'|'toast'|'flip'|'set'|'select'|'edit';el:HTMLElement;value?:string;seconds?:number;look?:Record<string,string>;of?:HTMLElement[];
 /** With `path`: the effect lands on the same spot in every row of this group whose checkbox is ticked. With select: the group to tick. */
 group?:string;path?:number[];
 /** For edit: 'blur' ends editing when focus leaves (click the text to edit it); 'toggle' ends it on the next click of the trigger or Escape. */
 until?:'blur'|'toggle'};
/** The rows Wandel put a checkbox on, and each row's checkbox. Wandel's checkbox is left out when counting a row's children, so a spot inside a row is the same in every row. */
/** An element, or when Wandel's own controls sit inside it, its page parts around them. */
export function pagePartsOf(el:HTMLElement):HTMLElement[]{
 if(!el.querySelector('[data-dx-owned]:not([data-dx-select])'))return [el];
 return [...el.children].flatMap(child=>!(child instanceof HTMLElement)||child.matches('[data-dx-owned]')?[]:pagePartsOf(child));
}
/** The ticked rows of a group as a stored list, so {{group.count}} shows how many are ticked. */
export const tickedValue=(root:ParentNode,group:string)=>JSON.stringify(selectRows(root,group).flatMap((row,index)=>selectBox(row,group)?.checked?[String(index)]:[]));
/** Whether an element can be typed in now (the attribute, since not every engine reports isContentEditable). */
export const editableNow=(el:HTMLElement)=>el.isContentEditable||['true','plaintext-only'].includes(el.getAttribute('contenteditable')||'');
export const selectRows=(root:ParentNode,group:string)=>[...root.querySelectorAll<HTMLElement>('[data-dx-select-row]')].filter(row=>row.dataset.dxSelectRow===group);
export const selectBox=(row:HTMLElement,group:string)=>[...row.children].find((node):node is HTMLInputElement=>node instanceof HTMLInputElement&&node.dataset.dxSelect===group);
const rowChildren=(node:Element)=>[...node.children].filter(child=>!(child instanceof HTMLElement&&child.dataset.dxSelect));
/** Where an element sits inside its row, as child positions. */
export function rowPath(row:HTMLElement,el:HTMLElement){const path:number[]=[];for(let node:HTMLElement=el;node!==row;node=node.parentElement!)path.unshift(rowChildren(node.parentElement!).indexOf(node));return path;}
export const atRowPath=(row:HTMLElement,path:number[])=>{let node:Element|undefined=row;for(const index of path)node=node&&rowChildren(node)[index];return node instanceof HTMLElement?node:undefined;};
/** In a text effect, the element's own wording as it was before Wandel changed it. */
export const ORIGINAL='{original}';
/** Collapsed and expanded forms of the arrows and signs a disclosure trigger commonly shows. */
const flips:Record<string,string>={'▾':'▴','▴':'▾','▼':'▲','▲':'▼','▸':'▾','►':'▼','▶':'▼','›':'⌄','⌄':'⌃','⌃':'⌄','∨':'∧','∧':'∨','+':'−','−':'+','⊕':'⊖','⊖':'⊕',expand_more:'expand_less',expand_less:'expand_more',keyboard_arrow_down:'keyboard_arrow_up',keyboard_arrow_up:'keyboard_arrow_down',chevron_right:'expand_more',add:'remove',remove:'add'};
const words=/^[a-z_]+$/;
const squash=(text:string)=>text.replace(/\s+/g,' ').trim();
/** One copied option of a pick-one group, with the original option it was copied from. */
export interface ChoiceMember{original:HTMLElement;item:HTMLElement;carrier:HTMLElement;text:string;originalText:string;background:string;labels:HTMLElement[];container?:HTMLElement}
interface ChoiceGroup{original:HTMLElement;members:ChoiceMember[];background:string;originalText:string;labels:HTMLElement[];container?:HTMLElement}
export const choiceOption='[role=option],[role=menuitemradio],[role=tab],[role=radio],input[type=radio]';
/** The visible option label, excluding dates, checkmarks and screen-reader helpers. */
export function choiceLabel(el:HTMLElement){const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode()){const text=node.textContent?.trim();if(!text||text==='✓')continue;let hidden=false;for(let p=node.parentElement;p&&el.contains(p);p=p.parentElement){const css=getComputedStyle(p);if(p.closest('[data-dx-ignore]')||css.display==='none'||css.visibility==='hidden'||css.clip!=='auto'||css.clipPath!=='none'||parseFloat(css.width)<=1&&parseFloat(css.height)<=1&&css.overflow==='hidden'){hidden=true;break;}}if(!hidden)return text;}return '';}
/** Find a popup's displayed value without depending on the host's choice of tags.
 * Prefer its explicit ARIA owner; otherwise accept only the nearest, unambiguous
 * visible label above the popup. A date or an unrelated matching heading is not an owner. */
export function choiceLabels(root:HTMLElement,container:HTMLElement,texts:string[]):HTMLElement[]{
 const names=new Set(texts.filter(Boolean)),box=container.getBoundingClientRect();
 const candidates=[...root.querySelectorAll<HTMLElement>('*')].filter(node=>!container.contains(node)&&!node.closest('[data-dx-ignore],[data-dx-owned]')&&[...node.childNodes].some(child=>child.nodeType===Node.TEXT_NODE&&names.has((child.textContent||'').trim()))&&node.getBoundingClientRect().height>0&&getComputedStyle(node).visibility!=='hidden');
 const owners=container.id?[...root.querySelectorAll<HTMLElement>('[aria-controls],[aria-owns]')].filter(node=>[node.getAttribute('aria-controls'),node.getAttribute('aria-owns')].join(' ').split(/\s+/).includes(container.id)):[];
 const explicit=candidates.filter(node=>owners.some(owner=>owner===node||owner.contains(node)));if(explicit.length)return explicit;
 if(!box.height)return [];
 const nearby=candidates.map(node=>({node,rect:node.getBoundingClientRect()})).filter(({rect})=>rect.bottom<=box.top+8&&box.top-rect.bottom<180&&rect.right>=box.left&&rect.left<=box.right).sort((a,b)=>(box.top-a.rect.bottom)-(box.top-b.rect.bottom));
 if(!nearby.length||nearby[1]&&Math.abs(nearby[0].rect.bottom-nearby[1].rect.bottom)<8)return [];
 return [nearby[0].node];
}
/** Identify selection marks, never all SVGs (rows can contain ordinary icons). */
export function choiceChecks(root:Element):SVGElement[]{return [...root.querySelectorAll<SVGElement>('svg')].filter(svg=>/check|tick/i.test([svg.getAttribute('data-icon'),svg.getAttribute('aria-label'),svg.getAttribute('class')].join(' '))||[...svg.querySelectorAll('path,polyline')].some(p=>/^M\s*5[ ,]+12\s*l\s*4[ ,]+4\s*L\s*19[ ,]+6$/i.test(p.getAttribute('d')||'')||/^20[ ,]+6[ ,]+9[ ,]+17[ ,]+4[ ,]+12$/.test(p.getAttribute('points')||'')));}
/** Declarations the assistant writes for any element, kept only when they are plain properties with safe values. */
export function safeDeclarations(css:string):[string,string][]{
 return css.split(';').map(part=>{const at=part.indexOf(':');return at<0?null:[part.slice(0,at).trim().toLowerCase(),part.slice(at+1).replace(/!important/gi,'').trim()] as [string,string];})
  .filter((pair):pair is [string,string]=>!!pair&&/^-?[a-z][a-z-]*$/.test(pair[0])&&!!pair[1]&&pair[1].length<=400&&!/[<>{}]|expression\s*\(|javascript:|@import|url\s*\((?!\s*['"]?data:image\/)/i.test(pair[1])&&!remoteCss.test(pair[1]));
}
interface Snapshot{css:string;texts:[Text,string][];attrs:[string,string|null][]}
export class Behaviors{
 private snapshots=new Map<HTMLElement,Snapshot>();private keys=new Set<string>();private styled=new Map<string,boolean>();
 private choices=new Map<string,ChoiceGroup>();
 /** The option chosen in each group; it outlives a re-render, so a menu reopened later still shows the choice. */
 private chosen=new Map<string,string>();private workflow='';private copiedChoices=new Map<string,Set<string>>();private choiceTimers=new Set<ReturnType<typeof setTimeout>>();private addedChecks=new Map<HTMLElement,HTMLElement>();
 syncChoices(workflow:string,groups:Map<string,Set<string>>){
  if(this.workflow!==workflow){this.chosen.clear();this.copiedChoices.clear();this.workflow=workflow;}
  for(const [key,value] of this.chosen)if(!groups.has(key)||this.copiedChoices.get(key)?.has(value)&&!groups.get(key)?.has(value))this.chosen.delete(key);
  this.copiedChoices=groups;
 }
 setChoice(group:string,text:string){this.chosen.set(group,text);this.showChoice(group);}
 choiceOriginal(group:string){const node=this.choices.get(group)?.original;return node?.isConnected?node:undefined;}
 choiceTitle(group:string,labels:HTMLElement[]){const value=this.chosen.get(group);if(!value)return;for(const label of labels){if(!label.isConnected)continue;const node=[...label.childNodes].find((n):n is Text=>n instanceof Text&&!!n.data.trim());if(node&&node.data.trim()!==value){this.remember(label);node.data=node.data.replace(node.data.trim(),value);}}}
 readonly click=new Map<HTMLElement,{effects:Effect[];key:string;when?:()=>boolean}[]>();
 private toastNode:HTMLElement|null=null;private toastTimer?:ReturnType<typeof setTimeout>;
 /** A short message that leaves by itself: the app's own look when one was watched, otherwise a neutral one. */
 private toast(text:string,seconds=3,look?:Record<string,string>){
  this.clearToast();const node=document.createElement('div');node.dataset.dxIgnore='true';node.setAttribute('role','status');
  const shape=appToastLook()||look||{},edge=shape['--edge']||'top',align=shape['--align']||'center',offset=shape['--offset']||'24px',inset=shape['--inset']||'24px';
  node.style.cssText=`position:fixed;${edge}:${offset};z-index:2147483646;width:max-content;max-width:min(520px,calc(100vw - 32px));box-sizing:border-box;padding:12px 18px;border-radius:12px;background-color:#1e1b2e;color:#fff;font:500 14px/1.4 ${getComputedStyle(document.body).fontFamily||'system-ui'};box-shadow:0 8px 28px #0003;display:flex;align-items:center;gap:10px;${align==='center'?'left:50%;transform:translateX(-50%);':`${align}:${inset};`}`;
  for(const [key,value] of Object.entries(shape))if(!key.startsWith('--'))node.style.setProperty(key,value);
  if(shape['--icon']){const icon=document.createElement('span');icon.style.cssText=`flex:none;width:18px;height:18px;background:${shape['--icon']} center/contain no-repeat;`;node.append(icon);}
  node.append(text);document.documentElement.append(node);this.toastNode=node;this.toastTimer=setTimeout(()=>this.clearToast(),seconds*1000);
 }
 private clearToast(){clearTimeout(this.toastTimer);this.toastNode?.remove();this.toastNode=null;}private cleanups:(()=>void)[]=[];
 /** Keeps an element's inline style and text as they were before the first behavior touched it. */
 private remember(el:HTMLElement){if(!this.snapshots.has(el)){const texts:[Text,string][]=[];const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode())texts.push([n as Text,(n as Text).data]);this.snapshots.set(el,{css:el.getAttribute('style')||'',texts,attrs:['aria-selected','aria-checked','aria-label','aria-expanded','role','contenteditable','spellcheck'].map(key=>[key,el.getAttribute(key)])});}}
 private hidden(el:HTMLElement){return getComputedStyle(el).display==='none';}
 private show(el:HTMLElement){el.style.removeProperty('display');if(this.hidden(el))el.style.setProperty('display',/^(span|a|strong|em|b|i|small|label)$/i.test(el.tagName)?'inline':'block','important');}
 /** Receives the elements a behavior just brought on screen, so they are checked once visible. */
 onReveal?:(revealed:HTMLElement[])=>void;
 /** Prototype values, for an effect whose value names one ({{key}}), and where an effect stores one. */
 data?:()=>Record<string,string>;onSet?:(key:string,value:string)=>void;
 private filled(value?:string){return value&&value.includes('{{')?fill(value,this.data?.()||{}):value;}
 run(effects:Effect[],key:string){
  const revealed:HTMLElement[]=[];
  // An effect for ticked rows lands on the same spot in each of them.
  effects=effects.flatMap(effect=>{
   if(!effect.group||effect.action==='select'||effect.action==='set')return [effect];
   if(!effect.path){const row=effect.el.closest<HTMLElement>('[data-dx-select-row]');if(row?.dataset.dxSelectRow!==effect.group)return [];effect.path=rowPath(row,effect.el);}
   return selectRows(effect.el.ownerDocument,effect.group).filter(row=>selectBox(row,effect.group!)?.checked).flatMap(row=>{const el=atRowPath(row,effect.path!);return el?[{...effect,el,group:undefined,path:undefined}]:[];});
  });
  effects.forEach((effect,index)=>{const el=effect.el;if(!el.isConnected)return;this.remember(el);const wasHidden=(effect.action==='show'||effect.action==='toggle')&&this.hidden(el);
   if(effect.action==='toast'){this.toast(this.filled(effect.value)||'',effect.seconds,effect.look);return;}
   if(effect.action==='edit'){if(effect.until==='toggle'&&this.editing.has(el)){this.endEdit(el);return;}this.makeEditable(el,effect.value||key,effect.until);return;}
   if(effect.action==='set'){const at=(effect.value||'').indexOf('=');if(at>0)this.onSet?.(effect.value!.slice(0,at).trim(),this.filled(effect.value!.slice(at+1).trim())||'');return;}
   if(effect.action==='select'){
    // all, none or toggle: toggle ticks every row unless all are ticked already.
    const boxes=selectRows(el.ownerDocument,effect.group||'').map(row=>selectBox(row,effect.group!)).filter((box):box is HTMLInputElement=>!!box);
    const on=effect.value==='all'?true:effect.value==='none'?false:!boxes.every(box=>box.checked);for(const box of boxes)box.checked=on;this.onSet?.(effect.group||'',tickedValue(el.ownerDocument,effect.group||''));return;
   }
   // Hiding a part of the page that now holds controls Wandel added (a bar whose own buttons a mode replaces) hides only the page's own parts of it.
   if(effect.action==='hide'){const parts=pagePartsOf(el);if(parts.length!==1||parts[0]!==el)this.hiddenParts.set(el,parts);for(const part of parts){this.remember(part);part.style.setProperty('display','none','important');}}
   else if(effect.action==='show')this.show(el);
   else if(effect.action==='toggle'){if(this.hidden(el))this.show(el);else el.style.setProperty('display','none','important');}
   else if(effect.action==='text'){
    // Several labels separated by | take turns: "Show items ▾|Hide items ▴".
    const labels=(this.filled(effect.value)||'').split('|').map(label=>label.trim()).filter(Boolean);if(!labels.length)return;
    // {original} stands for the element's own wording, so a summary can expand back to all of it.
    if(labels.includes(ORIGINAL)){const shown=this.isOriginal(el)?ORIGINAL:squash(el.textContent||''),at=labels.findIndex(label=>label===shown||squash(label)===shown);this.setWording(el,labels[(at+1)%labels.length]);}
    else{const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node:Text|null=null;for(let n=walk.nextNode();n;n=walk.nextNode())if((n as Text).data.trim()){node=n as Text;break;}
    const current=(node?.data||'').trim(),next=labels[(labels.indexOf(current)+1)%labels.length];if(node)node.data=node.data.replace(current,next);else el.append(document.createTextNode(next));}
   }else if(effect.action==='flip'){this.flip(el,effect.of||[]);
   }else if(effect.action==='choose'){this.choose(effect.value||'',el);
   }else if(effect.action==='style'){
    const id=key+':'+index,on=!this.styled.get(id),pairs=safeDeclarations(effect.value||'');this.styled.set(id,on);
    for(const [property,value] of pairs){if(on)el.style.setProperty(property,value,'important');else el.style.removeProperty(property);}
    if(!on){const before=this.snapshots.get(el)!;for(const [property] of pairs){const kept=new RegExp(`(^|;)\\s*${property}\\s*:([^;]*)`,'i').exec(before.css);if(kept)el.style.setProperty(property,kept[2].replace(/!important/i,'').trim());}}
   }
   if(wasHidden&&!this.hidden(el))revealed.push(el);
  });
  if(revealed.length)this.onReveal?.(revealed);
 }
 /** Effects that follow a prototype value: they apply while it matches and undo when it stops. */
 private following:{effects:Effect[];key:string;test:(data:Record<string,string>)=>boolean;on:boolean}[]=[];
 /** A registered behavior by its key, for trying it out: a click's source and effects, or a followed behavior's effects and test. */
 entry(key:string){for(const [source,list] of this.click){const found=list.find(item=>item.key===key);if(found)return {kind:'click' as const,source,effects:found.effects};}
  const follow=this.following.find(item=>item.key===key);return follow?{kind:'follow' as const,effects:follow.effects,test:follow.test}:null;}
 /** Every element a behavior shows, hides or toggles: it coming and going is meant. */
 moving(){const els:HTMLElement[]=[];for(const list of this.click.values())for(const item of list)for(const effect of item.effects)if(['show','hide','toggle'].includes(effect.action))els.push(effect.el);for(const item of this.following)for(const effect of item.effects)if(['show','hide','toggle'].includes(effect.action))els.push(effect.el);return els;}
 /** Ends any click-started editing, as clicking away would. */
 endAllEdits(){for(const el of [...this.editing.keys()])this.endEdit(el);}
 follow(effects:Effect[],key:string,test:(data:Record<string,string>)=>boolean){if(this.keys.has(key))return;this.keys.add(key);for(const effect of effects)if(effect.action==='edit')this.edits.set(effect.el,effect.value||key);this.following.push({effects,key,test,on:false});}
 syncFollowing(data:Record<string,string>){for(const entry of this.following){const on=entry.test(data);if(on===entry.on)continue;entry.on=on;if(on)this.run(entry.effects,entry.key);else{for(const effect of entry.effects)this.restore(effect.el);entry.effects.forEach((_,index)=>this.styled.delete(entry.key+':'+index));}}
  this.showEdits(data);}
 /** Text made editable in place: what was typed is kept as a prototype value and shown again after editing ends or the page redraws. */
 private edits=new Map<HTMLElement,string>();
 /** Elements being edited by a click, with the look they had before. */
 private editing=new Map<HTMLElement,{style:string|null;until?:'blur'|'toggle'}>();
 private makeEditable(el:HTMLElement,key:string,until?:'blur'|'toggle'){
  this.edits.set(el,key);if(until&&!this.editing.has(el))this.editing.set(el,{style:el.getAttribute('style'),until});
  el.setAttribute('contenteditable','plaintext-only');if(el.contentEditable!=='plaintext-only')el.setAttribute('contenteditable','true');el.setAttribute('spellcheck','true');
  // The same look, with a quiet outline so it reads as editable.
  el.style.setProperty('outline','1px dashed color-mix(in srgb, currentColor 35%, transparent)');el.style.setProperty('outline-offset','4px');el.style.setProperty('cursor','text');
  // Started by a click: the cursor goes into the text, at its end.
  if(until){try{el.focus({preventScroll:true});const range=el.ownerDocument.createRange();range.selectNodeContents(el);range.collapse(false);const selection=el.ownerDocument.getSelection();selection?.removeAllRanges();selection?.addRange(range);}catch{/* focus is a convenience */}}
  if(el.dataset.dxEditKey)return;el.dataset.dxEditKey=key;
  const save=()=>{if(editableNow(el))this.onSet?.(el.dataset.dxEditKey!,(el.innerText??el.textContent??'').replace(/\n{3,}/g,'\n\n').trim().slice(0,5000));};
  const leave=()=>{if(this.editing.get(el)?.until==='blur')queueMicrotask(()=>{if(el.ownerDocument.activeElement!==el)this.endEdit(el);});};
  const key2=(event:KeyboardEvent)=>{if(event.key==='Escape'&&this.editing.has(el)){this.endEdit(el);el.blur();}};
  el.addEventListener('blur',leave);el.addEventListener('keydown',key2);this.cleanups.push(()=>{el.removeEventListener('blur',leave);el.removeEventListener('keydown',key2);});
  const stop=(event:Event)=>{if(editableNow(el))event.stopPropagation();};
  el.addEventListener('input',save);el.addEventListener('blur',save);for(const type of ['click','keydown','keyup','pointerdown'])el.addEventListener(type,stop);
  this.cleanups.push(()=>{el.removeEventListener('input',save);el.removeEventListener('blur',save);for(const type of ['click','keydown','keyup','pointerdown'])el.removeEventListener(type,stop);delete el.dataset.dxEditKey;this.edits.delete(el);});
 }
 /** Ends a click-started edit: what was typed is kept, the element looks as before and is no longer editable. */
 private endEdit(el:HTMLElement){const was=this.editing.get(el);if(!was)return;
  const key=el.dataset.dxEditKey;if(key&&editableNow(el))this.onSet?.(key,(el.innerText??el.textContent??'').replace(/\n{3,}/g,'\n\n').trim().slice(0,5000));
  this.editing.delete(el);el.removeAttribute('contenteditable');el.removeAttribute('spellcheck');if(was.style===null)el.removeAttribute('style');else el.setAttribute('style',was.style);}
 /** Whether an element is being edited, so clicks inside it place the cursor instead of running behaviors. */
 isEditing(target:Element|null){const el=target?.closest<HTMLElement>('[contenteditable]');return !!el&&editableNow(el)&&this.edits.has(el);}
 /** Behaviors that only make text editable add to a page control's click: its own click (open a dialog, rename) still runs. */
 static additive(entries:{effects:Effect[]}[]){return entries.every(entry=>entry.effects.every(effect=>effect.action==='edit'||effect.action==='flip'));}
 private showEdits(data:Record<string,string>){for(const [el,key] of this.edits){if(!el.isConnected||el.ownerDocument.activeElement===el||!Object.hasOwn(data,key))continue;if((el.textContent||'')!==data[key])el.textContent=data[key];}}
 /** Registers a behavior; load effects run at once, hover effects undo themselves when the pointer leaves. */
 add(source:HTMLElement,event:'click'|'hover'|'load',effects:Effect[],key:string,when?:()=>boolean){
  // A page re-render applies operations again; a behavior registers once until the next reset, so a list the user expanded stays expanded.
  if(this.keys.has(key))return;this.keys.add(key);
  if(event==='load'){this.run(effects,key);return;}
  if(event==='click'){
   // A summary with {original} starts as its first wording; each click moves to the next.
   for(const effect of effects)if(effect.action==='text'){const labels=(effect.value||'').split('|').map(label=>label.trim()).filter(Boolean);if(labels.includes(ORIGINAL)&&labels[0]!==ORIGINAL&&effect.el.isConnected){this.remember(effect.el);this.setWording(effect.el,labels[0]);}}
   // A trigger that opens and closes something shows which: its arrow or sign follows, unless the plan already changes the trigger itself.
   const shown=effects.filter(e=>['toggle','show','hide'].includes(e.action)).map(e=>e.el);
   if(shown.length&&!effects.some(e=>(e.action==='text'||e.action==='style')&&(e.el===source||source.contains(e.el))))effects=[...effects,{action:'flip',el:source,of:shown}];
   // Editing started by a click: clicking the text itself ends when focus leaves; another control toggles it.
   effects=effects.map(e=>e.action==='edit'?{...e,until:e.el===source||e.el.contains(source)||source.contains(e.el)?'blur' as const:'toggle' as const}:e);
   const list=this.click.get(source)||[];list.push({effects,key,...(when?{when}:{})});this.click.set(source,list);this.remember(source);source.style.setProperty('cursor',effects.every(e=>e.action==='edit'&&e.until==='blur')?'text':'pointer');return;}
  const enter=()=>this.run(effects.map(e=>e.action==='toggle'?{...e,action:'show' as const}:e),key),leave=()=>{for(const e of effects)this.restore(e.el);this.styled.delete(key+':0');};
  source.addEventListener('pointerenter',enter);source.addEventListener('pointerleave',leave);this.cleanups.push(()=>{source.removeEventListener('pointerenter',enter);source.removeEventListener('pointerleave',leave);});
 }
 /** Registers a copied option; its original joins the group too, so the user can pick it again. */
 addChoice(group:string,member:ChoiceMember){
  let entry=this.choices.get(group);
  if(!entry||entry.original!==member.original||!entry.original.isConnected){entry={original:member.original,members:[],background:member.background,originalText:member.originalText,labels:member.labels,container:member.container};this.choices.set(group,entry);}
  entry.members=entry.members.filter(m=>m.item.isConnected&&m.item!==member.item).concat(member);if(member.labels.length)entry.labels=member.labels;
  for(const native of this.nativeOptions(entry))this.onClick(native,group);
  this.onClick(member.item,group);this.showChoice(group);
 }
 /** The pick-one group an element belongs to, as an original option or a copied one. */
 groupFor(el:Element){for(const [key,entry] of this.choices)if(this.nativeOptions(entry).some(node=>node===el||node.contains(el))||entry.members.some(member=>member.item===el||member.item.contains(el)))return key;return undefined;}
 private nativeOptions(entry:ChoiceGroup){return entry.container?[...entry.container.querySelectorAll<HTMLElement>(choiceOption)].filter(el=>!el.closest('[data-dx-owned]')):[entry.original];}
 private onClick(el:HTMLElement,group:string){const list=(this.click.get(el)||[]).filter(entry=>entry.key!=='choice:'+group);list.push({effects:[{action:'choose',el,value:group}],key:'choice:'+group});this.click.set(el,list);}
 private choose(group:string,el:HTMLElement){
  const entry=this.choices.get(group);if(!entry)return;
  const member=entry.members.find(m=>m.item===el||m.item.contains(el));this.chosen.set(group,member?member.text:choiceLabel(el)||entry.originalText);this.showChoice(group);
  // Tabs and radio groups stay open. Only dismiss a popup, and only click its backdrop.
  const menu=entry.container||entry.original.closest<HTMLElement>('[role=listbox],[role=menu]');if(!menu?.matches('[role=listbox],[role=menu]'))return;
  const key={key:'Escape',code:'Escape',bubbles:true,cancelable:true};(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',key));
  const dismiss=()=>{if(!menu.isConnected||!menu.getBoundingClientRect().height)return;
   let overlay=menu.parentElement;while(overlay&&getComputedStyle(overlay).position!=='fixed')overlay=overlay.parentElement;
   if(!overlay)return;const r=overlay.getBoundingClientRect();
   for(const [x,y] of [[r.left+2,r.top+2],[r.right-2,r.top+2],[r.left+2,r.bottom-2],[r.right-2,r.bottom-2]]){if(x<0||y<0||x>=innerWidth||y>=innerHeight)continue;const hit=document.elementFromPoint(x,y);if(hit!==overlay)continue;
    for(const type of ['pointerdown','mousedown','pointerup','mouseup','click'])hit.dispatchEvent(new (type.startsWith('pointer')?PointerEvent:MouseEvent)(type,{bubbles:true,cancelable:true,view:window,clientX:x,clientY:y}));break;}
  };dismiss();
  // A menu that ignores both closes through its own button.
  const timer=setTimeout(()=>{this.choiceTimers.delete(timer);if(menu.isConnected&&menu.getBoundingClientRect().height)entry.labels.find(label=>label.isConnected&&label.matches('button,[role=button],[role=combobox]'))?.click();},80);this.choiceTimers.add(timer);
 }
 private showChoice(group:string){
  const entry=this.choices.get(group);if(!entry)return;const chosen=this.chosen.get(group)||entry.originalText;
  const paint=(item:HTMLElement,carrier:HTMLElement,text:string)=>{
   const on=text===chosen;this.remember(carrier);const color=on?entry.background:'transparent';if(carrier.style.backgroundColor!==color)carrier.style.setProperty('background-color',color,'important');
   const role=entry.container?.getAttribute('role')==='menu'?'menuitemradio':entry.container?.getAttribute('role')==='tablist'?'tab':entry.container?.getAttribute('role')==='radiogroup'?'radio':'option';
   if(carrier.getAttribute('role')!==role)carrier.setAttribute('role',role);const attr=['radio','menuitemradio'].includes(role)?'aria-checked':'aria-selected';if(carrier.getAttribute(attr)!==String(on))carrier.setAttribute(attr,String(on));
   const label=carrier.getAttribute('aria-label');if(label&&/[, ]+selected\b/i.test(label))carrier.setAttribute('aria-label',label.replace(/,?\s*selected\b/ig,'').trim());
   const checks=choiceChecks(item);for(const check of checks){const wrapper=check.parentElement?.matches('[data-dx-owned]')&&check.parentElement.childElementCount===1?check.parentElement:check as unknown as HTMLElement;this.remember(wrapper);const display=on?'inline-flex':'none';if(wrapper.style.display!==display)wrapper.style.setProperty('display',display,'important');}
   // Unselected source rows may have no checkmark to copy.
   if(!checks.length){let check=this.addedChecks.get(carrier);if(!check){check=document.createElement('span');check.dataset.dxIgnore='true';check.setAttribute('aria-hidden','true');check.textContent='✓';check.style.cssText='margin-inline-start:auto;flex:none';carrier.append(check);this.addedChecks.set(carrier,check);}check.hidden=!on;}
  };
  for(const native of this.nativeOptions(entry))paint(native,native,choiceLabel(native));
  for(const member of entry.members)paint(member.item,member.carrier,member.text);
  this.choiceTitle(group,entry.labels);
 }
 /** Whether an element still shows the wording it had before the first behavior touched it. */
 private isOriginal(el:HTMLElement){const before=this.snapshots.get(el);return !before||before.texts.every(([node,data])=>!node.isConnected||node.data===data);}
 /** Shows {original} by putting the element's own text back, or any other wording in place of all of it. */
 private setWording(el:HTMLElement,wording:string){
  const before=this.snapshots.get(el);
  if(wording===ORIGINAL){for(const [node,data] of before?.texts||[])if(node.isConnected)node.data=data;return;}
  const nodes=(before?.texts.map(([node])=>node)||[]).filter(node=>node.isConnected&&el.contains(node));const first=nodes.find(node=>node.data.trim());
  if(!first){el.append(document.createTextNode(wording));return;}
  for(const node of nodes)if(node!==first)node.data='';first.data=wording;
 }
 private flipStart=new WeakMap<HTMLElement,boolean>();private flipText=new WeakMap<Text,string>();
 /** Turns the trigger's arrow or swaps its sign when what it opens changes state, and marks it expanded for assistive technology. */
 private flip(source:HTMLElement,targets:HTMLElement[]){
  const open=targets.some(t=>t.isConnected&&!this.hidden(t));if(!this.flipStart.has(source))this.flipStart.set(source,!open);const changed=open!==this.flipStart.get(source);
  source.setAttribute('aria-expanded',String(open));
  const holder=this.indicator(source)||(source.parentElement&&!targets.some(t=>source.parentElement!.contains(t))&&source.parentElement.childElementCount<=4?this.indicator(source.parentElement):null);if(!holder)return;
  const owner=holder instanceof Text?holder.parentElement:holder as unknown as HTMLElement;if(owner)this.remember(owner);
  if(holder instanceof Text){if(!this.flipText.has(holder))this.flipText.set(holder,holder.data);const first=this.flipText.get(holder)!,glyph=first.trim(),mark=words.test(glyph)?glyph:glyph.slice(-1);holder.data=changed?first.slice(0,first.lastIndexOf(mark))+flips[mark]+first.slice(first.lastIndexOf(mark)+mark.length):first;return;}
  if(changed)holder.style.setProperty('rotate','180deg');else holder.style.removeProperty('rotate');
 }
 /** The arrow, sign or small icon inside an element: a trailing glyph first, then its last small SVG. */
 private indicator(root:HTMLElement):Text|SVGElement|null{
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let found:Text|null=null;
  for(let n=walk.nextNode();n;n=walk.nextNode()){const node=n as Text,text=(this.flipText.get(node)??node.data).trim();if(!text)continue;
   const iconFont=/icon|symbol|material/i.test([node.parentElement?.className,node.parentElement&&getComputedStyle(node.parentElement).fontFamily].join(' '));
   if(words.test(text)?iconFont&&flips[text]:flips[text.slice(-1)]&&(text.length===1||/\s/.test(text.slice(-2,-1))))found=node;}
  if(found)return found;
  const svgs=[...root.querySelectorAll<SVGElement>('svg')].filter(svg=>{const box=svg.getBoundingClientRect();return box.width<=48&&box.height<=48&&!svg.closest('[hidden]');});
  return svgs[svgs.length-1]||null;
 }
 private hiddenParts=new Map<HTMLElement,HTMLElement[]>();
 private restore(el:HTMLElement){const parts=this.hiddenParts.get(el);if(parts){this.hiddenParts.delete(el);for(const part of parts)if(part!==el)this.restore(part);}const before=this.snapshots.get(el);if(!before)return;if(before.css)el.setAttribute('style',before.css);else el.removeAttribute('style');for(const [node,data] of before.texts)if(node.isConnected)node.data=data;for(const [key,value] of before.attrs){if(value===null)el.removeAttribute(key);else el.setAttribute(key,value);}this.snapshots.delete(el);}
 /** The click behaviors of the element a click landed in, nearest first. */
 /** A radio or checkbox keeps ticking itself when a behavior runs on its click. */
 static keepsDefault(target:Element|null){const boxes='input[type=radio],input[type=checkbox]';return !!target?.closest(boxes)||!!target?.closest('label')?.querySelector(boxes);}
 forClick(target:Element|null){if(this.isEditing(target))return null;for(let el=target;el;){const found=this.click.get(el as HTMLElement)?.filter(entry=>!entry.when||entry.when());if(found?.length)return found;const root=el.getRootNode();el=el.parentElement||(root instanceof ShadowRoot?root.host:null);}return null;}
 reset(){for(const el of [...this.editing.keys()])this.endEdit(el);this.hiddenParts.clear();this.following=[];this.edits.clear();this.flipStart=new WeakMap();this.flipText=new WeakMap();this.clearToast();for(const timer of this.choiceTimers)clearTimeout(timer);this.choiceTimers.clear();for(const check of this.addedChecks.values())check.remove();this.addedChecks.clear();this.keys.clear();for(const cleanup of this.cleanups)cleanup();this.cleanups=[];for(const el of [...this.snapshots.keys()].reverse())this.restore(el);this.click.clear();this.styled.clear();this.choices.clear();}
}
