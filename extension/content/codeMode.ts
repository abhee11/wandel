/**
 * Code mode, page side: what the AI sees of the page, how its answer becomes a saved code component,
 * and how the checks it wrote are run with real clicks before Wandel says the change works.
 */
import {sensitive} from '../assistant/privacy';
import {describe as describeElement} from './locator';
import {selectorPath} from './selectorPath';
import {createSandbox} from './codeSandbox';
import type {Operation,Workflow} from '../shared/model';
import {renderLineage} from '../prototype/engine';

export type CodeOperation=Extract<Operation,{kind:'code'}>;
/** What the AI returns for a change: markup, styles and script, placed at one of the page's referenced elements. */
export type ComponentAnswer={title:string;/** The id of a component already on the screen that this answer rewrites, or empty for a new one. */replaces:string;anchor:string;position:'before'|'after'|'inside'|'prepend';html:string;css:string;js:string;refs:{name:string;ref:string}[]};

const skipTags=new Set(['script','style','noscript','template','link','meta','head','iframe','object','embed','canvas','video','audio']);
const keepAttribute=(name:string,value:string)=>name==='id'||name==='class'||name==='role'||name==='type'||name==='name'||name==='placeholder'||name==='alt'||name==='title'||name==='for'||name==='disabled'||name==='checked'||name==='hidden'||name==='open'
 ||name.startsWith('aria-')||(name.startsWith('data-')&&!name.startsWith('data-dx')&&value.length<=80)||(name==='style'&&value.length<=300)||name==='href';
const quote=(value:string)=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const textOf=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;');
type VNode={el:Element;open:string;close:string;children:(VNode|string)[];size:number;depth:number;collapsed:boolean;keep:boolean;inView:boolean;elements:number};

/** The page as HTML for the AI: cleaned of anything private or irrelevant, every element tagged data-w="N" so the answer can point at it. */
export function pageForAI(root:HTMLElement,options:{focus?:Element|null;budget?:number}={}){
 const refs=new Map<string,HTMLElement>(),budget=options.budget??80000,focus=options.focus||null;let count=0;
 const view=root.ownerDocument.defaultView;const vw=view?.innerWidth||1280,vh=view?.innerHeight||800;
 const hiddenBy=(el:Element)=>{const css=view?.getComputedStyle(el);return !!css&&(css.display==='none'||css.visibility==='hidden');};
 const build=(el:Element,depth:number,hidden:boolean):VNode|null=>{
  const tag=el.tagName.toLowerCase();
  if(skipTags.has(tag)||el.matches('[data-dx-ignore],[data-dx-selection]'))return null;
  const id='w'+(++count);refs.set(id,el as HTMLElement);
  const attributes:string[]=[`data-w="${id}"`];
  for(const attribute of [...el.attributes]){const name=attribute.name.toLowerCase();if(!keepAttribute(name,attribute.value))continue;
   let value=attribute.value;if(name==='href'){try{const url=new URL(value,root.ownerDocument.baseURI);value=url.origin===location.origin?url.pathname:url.origin+url.pathname;}catch{value='';}}
   attributes.push(value===''&&['disabled','checked','hidden','open'].includes(name)?name:`${name}="${quote(value)}"`);}
  if(el instanceof HTMLInputElement&&['checkbox','radio'].includes(el.type)&&el.checked&&!el.hasAttribute('checked'))attributes.push('checked');
  const owned=(el as HTMLElement).dataset?.dxCode?(el as HTMLElement).dataset.dxOwned:undefined;if(owned)attributes.push(`wandel-component="${quote(owned)}"`);
  const isHidden=hidden||hiddenBy(el);if(isHidden&&!hidden)attributes.push('wandel-hidden');
  // What CSS draws in ::before/::after isn't in the markup: often the selected tab's underline or shading.
  if(!isHidden){const marks=drawnBy(el);if(marks)attributes.push(`wandel-draws="${quote(marks)}"`);}
  const r=el.getBoundingClientRect(),inView=!isHidden&&r.bottom>0&&r.right>0&&r.top<vh&&r.left<vw;
  const node:VNode={el,open:`<${tag} ${attributes.join(' ')}>`,close:`</${tag}>`,children:[],size:0,depth,collapsed:false,keep:!!focus&&(el===focus||el.contains(focus)||focus.contains(el)),inView,elements:1};
  if(sensitive(el)){node.children.push('[private]');}
  else if(tag==='svg'){node.children.push('<!-- icon -->');}
  else if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement){/* values are never sent */}
  else for(const child of el.childNodes){
   if(child.nodeType===3){const text=(child.textContent||'').replace(/\s+/g,' ');if(text.trim())node.children.push(textOf(text.length>400?text.slice(0,400)+`… [${text.length-400} more characters]`:text));}
   else if(child.nodeType===1){const sub=build(child as Element,depth+1,isHidden);if(sub){node.children.push(sub);node.elements+=sub.elements;}}
   // An open shadow root (a web component) is read like light DOM.
  }
  if((el as HTMLElement).shadowRoot)for(const child of (el as HTMLElement).shadowRoot!.children){const sub=build(child,depth+1,isHidden);if(sub){node.children.push(sub);node.elements+=sub.elements;}}
  return node;
 };
 const tree=build(root,0,false);if(!tree)return {html:'',css:'',refs};
 const size=(node:VNode):number=>node.size=node.open.length+node.close.length+(node.collapsed?60:node.children.reduce((sum,child)=>sum+(typeof child==='string'?child.length:size(child)),0));
 const all:VNode[]=[];const walk=(node:VNode)=>{all.push(node);for(const child of node.children)if(typeof child!=='string')walk(child);};walk(tree);
 // Too long: fold away the biggest parts far from the selection, off-screen parts first, until it fits.
 let total=size(tree);
 for(let rounds=0;total>budget&&rounds<2000;rounds++){
  let best:VNode|null=null,score=0;
  for(const node of all)if(!node.collapsed&&!node.keep&&node!==tree&&node.children.length){const s=node.size*(node.inView?0.35:1)*(node.depth<3?0.5:1);if(s>score){score=s;best=node;}}
  if(!best)break;best.collapsed=true;total=size(tree);
 }
 const used=new Set<string>();
 const print=(node:VNode):string=>{
  if(!node.collapsed)for(const name of node.el.classList)used.add(name);
  if(node.collapsed){const text=(node.el.textContent||'').replace(/\s+/g,' ').trim().slice(0,80);return `${node.open}<!-- folded: ${node.elements-1} elements${text?`, text “${textOf(text)}…”`:''} -->${node.close}`;}
  return node.open+node.children.map(child=>typeof child==='string'?child:print(child)).join('')+node.close;
 };
 const html=print(tree);
 return {html,css:pageCss(root.ownerDocument,used),refs};
}

/** The page's own CSS rules for the classes the AI can see, and its custom properties, so new parts can match exactly. */
export function pageCss(doc:Document,classes:Set<string>,limit=25000){
 const out:string[]=[];let length=0;
 const wanted=(selector:string)=>/^:root\b|^html\b|^body\b/.test(selector.trim())||[...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].some(match=>classes.has(match[1]));
 const visit=(rules:CSSRuleList,wrap?:string)=>{for(const rule of rules){
  if(length>limit)return;
  if(rule instanceof CSSStyleRule){if(!wanted(rule.selectorText))continue;const text=wrap?`${wrap}{${rule.cssText}}`:rule.cssText;out.push(text);length+=text.length;}
  else if(rule instanceof CSSMediaRule)visit(rule.cssRules,'@media '+rule.conditionText);
  else if(typeof CSSSupportsRule!=='undefined'&&rule instanceof CSSSupportsRule)visit(rule.cssRules,'@supports '+rule.conditionText);
 }};
 for(const sheet of doc.styleSheets){try{visit(sheet.cssRules);}catch{/* another site's stylesheet can't be read */}}
 return out.join('\n').slice(0,limit);
}

/** The saved change for an answer. Elements are named by the data-w references of the page the AI was shown. */
export function componentOperation(answer:ComponentAnswer,refs:Map<string,HTMLElement>,root:HTMLElement,existing?:CodeOperation):CodeOperation{
 const element=(ref:string,what:string)=>{const el=refs.get(ref.trim());if(!el)throw new Error(`The answer points at ${what} “${ref}”, which isn’t on the page it was shown.`);if(!el.isConnected)throw new Error(`The element “${ref}” for ${what} is no longer on the page.`);return el;};
 const pathOf=(el:HTMLElement,what:string)=>{const path=selectorPath(el,root);if(!path)throw new Error(`Wandel can’t find ${what} again reliably; point at a nearby element with an id or distinct classes.`);return path;};
 let anchor=existing?.anchor||'',target=existing?.target;
 if(answer.anchor.trim()){const el=element(answer.anchor,'its place');anchor=pathOf(el,'its place');target=describeElement(el).locator;}
 if(!anchor||!target)throw new Error('The answer doesn’t say where the component goes.');
 const named:Record<string,string>={};
 for(const {name,ref} of answer.refs){if(!/^[a-zA-Z][\w-]{0,40}$/.test(name))throw new Error(`Element names are letters, digits, _ and - (got “${name}”).`);named[name]=pathOf(element(ref,`“${name}”`),`“${name}”`);}
 const keptRefs=existing&&!answer.refs.length?existing.refs:named;
 return {id:existing?.id||'code-'+crypto.randomUUID().slice(0,12),kind:'code',title:answer.title.slice(0,120)||existing?.title||'Prototype component',target,anchor,position:answer.anchor.trim()?answer.position:existing?.position||answer.position,
  html:answer.html,css:answer.css,js:answer.js,refs:keptRefs};
}

/** The code components on this screen, as the AI wrote them, so it can change one instead of adding another. */
export function componentsOn(w:Workflow,stateId:string):CodeOperation[]{return renderLineage(w,stateId).flatMap(state=>state.operations).filter((op):op is CodeOperation=>op.kind==='code');}

/** The workflow with this component added, or replacing the one with its id. */
export function withComponent(w:Workflow,stateId:string,op:CodeOperation):Workflow{
 const holder=w.states.find(state=>state.operations.some(item=>item.id===op.id));
 if(holder)return {...w,states:w.states.map(state=>state===holder?{...state,operations:state.operations.map(item=>item.id===op.id?op:item)}:state)};
 return {...w,states:w.states.map(state=>state.id===stateId?{...state,operations:[...state.operations,op]}:state)};
}

export type CheckHooks={root:HTMLElement;press:(el:HTMLElement)=>Promise<void>;element:(name:string)=>HTMLElement|null;
 /** Elements a check may click: the component's own and the app's within the given areas. */
 clickable:(el:HTMLElement)=>boolean};
/** Runs the AI's check script with real clicks. Returns what failed, in words the AI can act on. */
export async function runChecks(js:string,hooks:CheckHooks,timeout=30000):Promise<string[]>{
 if(!js.trim())return [];
 const doc=hooks.root.ownerDocument,box=createSandbox('check-'+crypto.randomUUID().slice(0,8),doc,{eventsOnComponents:true}),problems:string[]=[];
 const view=doc.defaultView!;
 const shownNow=(el:Element|null)=>{if(!el||!el.isConnected)return false;for(let n:Element|null=el;n;n=n.parentElement){const css=view.getComputedStyle(n);if(css.display==='none'||css.visibility==='hidden'||(n as HTMLElement).hidden)return false;}return true;};
 const describe=(el:Element|null)=>el?`“${(el.textContent||el.getAttribute('aria-label')||el.tagName).replace(/\s+/g,' ').trim().slice(0,60)}”`:'(nothing)';
 const check={
  click:async(target:unknown)=>{const el=box.unwrap(target) as HTMLElement|null;
   if(!el||!el.isConnected){problems.push('A check tried to click something that isn’t on the page.');return;}
   if(!shownNow(el)){problems.push(`${describe(el)} isn’t visible, so nobody can click it.`);return;}
   if(el.matches(':disabled,[aria-disabled=true]')){problems.push(`${describe(el)} is disabled, so clicking it does nothing.`);return;}
   if(!hooks.clickable(el)){problems.push(`A check may only click the component’s own controls and the app controls it works with, not ${describe(el)}.`);return;}
   await hooks.press(el);},
  shown:(target:unknown)=>shownNow(box.unwrap(target) as Element|null),
  text:(target:unknown)=>((box.unwrap(target) as Element|null)?.textContent||'').replace(/\s+/g,' ').trim(),
  expect:(ok:unknown,message:unknown)=>{if(!ok)problems.push(String(message||'A check failed.').slice(0,300));},
  el:(name:unknown)=>box.wrap(hooks.element(String(name))),
  wait:(ms:unknown)=>new Promise(resolve=>setTimeout(resolve,Math.min(2000,Number(ms)||0))),
 };
 let done:Promise<unknown>=Promise.resolve();
 try{
  box.run(`__done((async()=>{\n${js}\n})());`,{document:box.wrap(doc),check,__done:(promise:unknown)=>{done=promise as Promise<unknown>;},console:{log(){},warn(){},error(){}},
   getComputedStyle:(el:unknown,pseudo?:unknown)=>{const node=box.unwrap(el);if(!(node instanceof Element))throw new TypeError('getComputedStyle needs an element.');return styleReader(node,pseudo);},
   setTimeout:(fn:unknown,ms:unknown)=>box.setTimer('timeout',fn,ms),clearTimeout:box.clearTimer,...eventConstructors(view)});
  let timer:ReturnType<typeof setTimeout>|undefined;
  await Promise.race([Promise.resolve(done),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('The checks took longer than 30 seconds; check fewer combinations.')),timeout);})]).finally(()=>clearTimeout(timer));
 }catch(error){problems.push(`The check script failed: ${error instanceof Error?error.message:String(error)}`.slice(0,300));}
 finally{box.dispose();}
 return [...new Set(problems)].slice(0,8);
}

/** The computed styles that matter for matching a look, as short text. */
const lookProps=['display','position','color','background-color','background-image','font-family','font-size','font-weight','line-height','letter-spacing','text-transform','text-decoration-line','border-top','border-right','border-bottom','border-left','border-radius','box-shadow','padding','margin','gap','width','height','opacity','cursor','flex-direction','align-items','justify-content'];
const defaults=new Set(['none','normal','auto','0px','static','visible','0px none rgb(0, 0, 0)','rgba(0, 0, 0, 0)','1']);
export function lookOf(el:Element){const css=el.ownerDocument.defaultView!.getComputedStyle(el);const own=lookProps.map(name=>[name,css.getPropertyValue(name)] as const).filter(([,value])=>value&&!defaults.has(value)).map(([name,value])=>`${name}:${value}`).join(';');const marks=drawnBy(el);return marks?own+(own?';':'')+marks:own;}

type Pseudo='::before'|'::after';
/** getComputedStyle for sandboxed code, read-only, with ::before/::after (which the page's own rules give where the engine can't compute them). */
export function styleReader(node:Element,pseudo?:unknown){
 const view=node.ownerDocument.defaultView!,which=typeof pseudo==='string'?pseudo.trim().toLowerCase().replace(/^:(?!:)/,'::'):'';
 if(which&&which!=='::before'&&which!=='::after')throw new TypeError('getComputedStyle reads an element, its ::before or its ::after.');
 if(which&&!engineHasPseudo(view)){const values=pseudoStyle(node,which as Pseudo)||{};const read=(name:string)=>values[name.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())]??(name==='content'?'none':'');
  return new Proxy({},{get:(_,key)=>typeof key==='string'?(key==='getPropertyValue'?(name:unknown)=>read(String(name)):read(key)):undefined});}
 const css=which?view.getComputedStyle(node,which):view.getComputedStyle(node);
 return new Proxy({},{get:(_,key)=>typeof key==='string'?(key==='getPropertyValue'?(name:unknown)=>css.getPropertyValue(String(name)):(css as unknown as Record<string,unknown>)[key]):undefined});
}
const pseudoProps=['content','background-color','background-image','border-bottom','border-top','box-shadow','height','width','opacity','transform'] as const;
/** The rules that style a ::before or ::after, per document: only elements matching one of them can draw anything there. */
const pseudoRules=new WeakMap<Document,{at:string;rules:{base:string;which:Pseudo;style:CSSStyleDeclaration}[]}>();
function rulesFor(doc:Document){
 // Pages add rules as they go (styled-components does for each new class): read them again whenever the sheets change.
 let now=String(doc.styleSheets.length);for(const sheet of doc.styleSheets){try{now+=':'+sheet.cssRules.length;}catch{now+=':x';}}
 const cached=pseudoRules.get(doc);if(cached&&cached.at===now&&cached.rules.every(rule=>rule.style.parentRule?.parentStyleSheet?.ownerNode?.isConnected!==false))return cached.rules;
 const rules:{base:string;which:Pseudo;style:CSSStyleDeclaration}[]=[];
 const visit=(list:CSSRuleList)=>{for(const rule of list){
  if(rule instanceof CSSStyleRule){for(const part of rule.selectorText.split(',')){const match=part.trim().match(/^(.*?)(::?)(before|after)$/i);if(match)rules.push({base:match[1].trim()||'*',which:('::'+match[3].toLowerCase()) as Pseudo,style:rule.style});}}
  else if(rule instanceof CSSMediaRule){if(doc.defaultView?.matchMedia?.(rule.conditionText)?.matches!==false)visit(rule.cssRules);}
  else if(typeof CSSSupportsRule!=='undefined'&&rule instanceof CSSSupportsRule)visit(rule.cssRules);
 }};
 for(const sheet of doc.styleSheets){try{visit(sheet.cssRules);}catch{/* another site's stylesheet can't be read */}}
 pseudoRules.set(doc,{at:now,rules});return rules;
}
const engineHasPseudo=(view:Window)=>!/jsdom/i.test(view.navigator.userAgent);
/** A ::before or ::after's style. Browsers compute it; where they can't (tests), the matching rules are applied in order, !important first. */
export function pseudoStyle(el:Element,which:Pseudo):Record<string,string>|null{
 const doc=el.ownerDocument,view=doc.defaultView!,rules=rulesFor(doc).filter(rule=>rule.which===which&&(()=>{try{return el.matches(rule.base);}catch{return false;}})());
 if(!rules.length)return null;
 if(engineHasPseudo(view)){const css=view.getComputedStyle(el,which);return Object.fromEntries(pseudoProps.map(name=>[name,css.getPropertyValue(name)]));}
 const out:Record<string,string>={},important=new Set<string>();
 for(const rule of rules)for(const name of pseudoProps){
  const longhand=name==='background-color'?['background-color','background']:name==='background-image'?['background-image','background']:[name];
  for(const prop of longhand){let value=rule.style.getPropertyValue(prop).trim();if(!value)continue;
   if(prop==='background'){if(name==='background-color'&&/gradient|url\(/.test(value))continue;if(name==='background-image'&&!/gradient|url\(/.test(value)){if(/^(none|transparent)$/.test(value))value='none';else continue;}}
   value=value.replace(/\s*,\s*/g,', ').replace(/^transparent$/,'rgba(0, 0, 0, 0)');const strong=rule.style.getPropertyPriority(prop)==='important';if(important.has(name)&&!strong)continue;out[name]=value;if(strong)important.add(name);}
 }
 return out;
}
/** What an element's ::before and ::after draw, as short text ("" when nothing): apps often draw a selected underline or shading there. */
export function drawnBy(el:Element):string{
 const parts:string[]=[];
 for(const which of ['::before','::after'] as Pseudo[]){const css=pseudoStyle(el,which);if(!css)continue;
  const content=css['content']||'';if(!content||content==='none'||content==='normal')continue;
  const bits:string[]=[];const color=css['background-color']||'',image=css['background-image']||'';
  if(color&&!/^(transparent|rgba\(0, 0, 0, 0\)|none)$/.test(color))bits.push('background '+color);
  if(image&&image!=='none')bits.push('background '+(/gradient/.test(image)?'gradient':'image'));
  for(const side of ['border-bottom','border-top']){const value=css[side]||'';if(value&&!/^0px|none/.test(value))bits.push(side+' '+value);}
  if(css['box-shadow']&&css['box-shadow']!=='none')bits.push('shadow');
  if(!bits.length)continue;
  if(css['height']&&css['height']!=='auto')bits.push(css['height']+' tall');
  if(css['opacity']&&css['opacity']!=='1')bits.push('opacity '+css['opacity']);
  parts.push(which+': '+bits.join(', '));
 }
 return parts.join('; ');
}

/** Event constructors for sandboxed code: events can be fired on Wandel's own elements (the sandbox refuses the app's). */
export function eventConstructors(view:Window){
 const make=(Kind:typeof Event)=>function(type:unknown,init?:unknown){const options=init&&typeof init==='object'?Object.fromEntries(Object.entries(init).filter(([,v])=>['string','number','boolean'].includes(typeof v))):undefined;return new Kind(String(type),options);};
 const w=view as unknown as Record<string,typeof Event>;
 return {Event:make(w.Event),CustomEvent:make(w.CustomEvent||w.Event),InputEvent:make(w.InputEvent||w.Event),KeyboardEvent:make(w.KeyboardEvent||w.Event),MouseEvent:make(w.MouseEvent||w.Event),FocusEvent:make(w.FocusEvent||w.Event)};
}
export type ExploreStep={tool:'inspect'|'click'|'run'|'screenshot';ref:string;js:string};
export type ExploreHooks={root:HTMLElement;refs:Map<string,HTMLElement>;press:(el:HTMLElement)=>Promise<void>;
 /** Brings an element into the visible part of the page. */
 reveal?:(el:HTMLElement)=>void};
export const risky=/\b(delete|remove|send|submit|save|publish|post|pay|buy|purchase|confirm|sign ?out|log ?out|archive|invite|share|upload|generate)\b/i;
/** Runs the AI's exploring steps and says what each found, in words and short HTML. */
export async function explore(steps:ExploreStep[],hooks:ExploreHooks):Promise<{tool:ExploreStep['tool'];ref:string;js:string;result:string}[]>{
 const out=[];
 for(const step of steps.slice(0,6)){
  let result='';
  try{result=await exploreOne(step,hooks);}catch(error){result='Error: '+(error instanceof Error?error.message:String(error));}
  out.push({...step,result:result.slice(0,6000)});
 }
 return out;
}
async function exploreOne(step:ExploreStep,{root,refs,press,reveal}:ExploreHooks):Promise<string>{
 const target=step.ref?refs.get(step.ref.trim()):undefined;
 // The panel takes the picture once this step returns; here the element is only brought into view.
 if(step.tool==='screenshot'){if(step.ref&&!target?.isConnected)return `“${step.ref}” isn’t on the page any more; this is the page as it is.`;if(target)reveal?.(target);return 'The page at that moment.';}
 if(step.tool!=='run'&&(!target||!target.isConnected))return `“${step.ref}” isn’t on the page any more.`;
 if(step.tool==='inspect'){
  const el=target!,page=pageForAI(el,{budget:5000});
  const looks=[el,...el.querySelectorAll('*')].slice(0,40).map(node=>{const w=[...page.refs].find(([,n])=>n===node)?.[0];return w?`${w} ${node.tagName.toLowerCase()}: ${lookOf(node)}`:'';}).filter(Boolean);
  return `HTML:\n${page.html}\n\nComputed styles:\n${looks.join('\n')}`;
 }
 if(step.tool==='click'){
  const el=target!,label=(el.getAttribute('aria-label')||el.textContent||'').replace(/\s+/g,' ').trim().slice(0,80);
  if(el.closest('a[href],[type=submit],form button:not([type=button])'))return `Not clicked: “${label}” is a link or submits a form.`;
  if(risky.test(label))return `Not clicked: “${label}” may change real data.`;
  if(el.closest('[data-dx-code]'))return 'Not clicked: that is a Wandel component; explore the app’s own controls.';
  const changes:string[]=[];const describe=(node:Node)=>{const e=node instanceof Element?node:node.parentElement;if(!e)return '?';const w=[...refs].find(([,n])=>n===e)?.[0];return `${w||e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.split(/\s+/)[0]:'')} “${(e.textContent||'').replace(/\s+/g,' ').trim().slice(0,40)}”`;};
  const watched=new Map<Element,string>();for(const node of [root,...root.querySelectorAll("*")].slice(0,1500))watched.set(node,lookOf(node));
  const shownBefore=new Map([...watched.keys()].map(node=>[node,(node as HTMLElement).offsetParent!==null||getComputedStyle(node).display!=='none']));
  const observer=new MutationObserver(records=>{for(const r of records){if(changes.length>40)return;
   if(r.type==='attributes'&&r.attributeName!=='style')changes.push(`${describe(r.target)}: ${r.attributeName} became ${JSON.stringify((r.target as Element).getAttribute(r.attributeName!))}`);
   if(r.type==='characterData')changes.push(`${describe(r.target)}: text became ${JSON.stringify((r.target.textContent||'').slice(0,160))}`);
   if(r.type==='childList'){for(const n of r.addedNodes)if(n.nodeType===1||n.textContent?.trim())changes.push(`${describe(r.target)}: added ${n.nodeType===1?(n as Element).tagName.toLowerCase():'text'} ${JSON.stringify((n.textContent||'').replace(/\s+/g,' ').trim().slice(0,120))}`);for(const n of r.removedNodes)if(n.nodeType===1||n.textContent?.trim())changes.push(`${describe(r.target)}: removed ${JSON.stringify((n.textContent||'').replace(/\s+/g,' ').trim().slice(0,80))}`);}
  }});
  observer.observe(root,{subtree:true,attributes:true,characterData:true,childList:true});
  await press(el);observer.disconnect();
  for(const [node,before] of watched){if(!node.isConnected)continue;const after=lookOf(node);if(after!==before){const a=new Map(before.split(';').map(x=>x.split(/:(.*)/s) as [string,string])),b=new Map(after.split(';').map(x=>x.split(/:(.*)/s) as [string,string]));
    const diff=[...new Set([...a.keys(),...b.keys()])].filter(k=>k&&a.get(k)!==b.get(k)).map(k=>`${k} ${a.get(k)??'default'} → ${b.get(k)??'default'}`);if(diff.length)changes.push(`${describe(node)} style: ${diff.join(', ')}`);}
   const nowShown=(node as HTMLElement).offsetParent!==null||getComputedStyle(node).display!=='none';if(nowShown!==shownBefore.get(node))changes.push(`${describe(node)} ${nowShown?'appeared':'was hidden'}`);}
  return `Clicked “${label}”. ${changes.length?'What changed:\n'+[...new Set(changes)].slice(0,40).join('\n'):'Nothing on the page changed.'}`;
 }
 // run: a read-mostly script in the component sandbox; anything it changes is undone straight after.
 const box=createSandbox('explore-'+crypto.randomUUID().slice(0,8),root.ownerDocument),view=root.ownerDocument.defaultView!;
 let value:unknown,logs:string[]=[];
 try{box.run(`__out((function(){\n${step.js}\n})());`,{document:box.wrap(root.ownerDocument),getComputedStyle:(el:unknown,pseudo?:unknown)=>{const node=box.unwrap(el);if(!(node instanceof Element))throw new TypeError('getComputedStyle needs an element.');return styleReader(node,pseudo);},
  console:{log:(...args:unknown[])=>{logs.push(args.map(String).join(' ').slice(0,300));}},__out:(v:unknown)=>{value=v;}});}
 finally{box.dispose();}
 const plain=(v:unknown,depth=0):unknown=>{const raw=box.unwrap(v);if(raw instanceof Element)return `<${raw.tagName.toLowerCase()}> “${(raw.textContent||'').replace(/\s+/g,' ').trim().slice(0,60)}”`;if(Array.isArray(v)&&depth<3)return v.slice(0,60).map(x=>plain(x,depth+1));if(v&&typeof v==='object'&&depth<3)return Object.fromEntries(Object.entries(v).slice(0,60).map(([k,x])=>[k,plain(x,depth+1)]));return v;};
 let text:string;try{text=JSON.stringify(plain(value),null,1)??'undefined';}catch{text=String(value);}
 return `Returned: ${text}${logs.length?'\nLogged:\n'+logs.join('\n'):''}`;
}

/** How an item looks for "is it the selected one": its own and its children's borders, colours, weight and marks. */
function selectionLook(el:Element,depth:'own'|'shallow'|'deep'='deep'){
 const view=el.ownerDocument.defaultView!;
 const box=(c:CSSStyleDeclaration)=>[c.borderBottomColor,c.borderBottomWidth,c.borderBottomStyle,c.borderTopColor,c.backgroundColor,c.backgroundImage,c.color,c.fontWeight,c.boxShadow,c.textDecorationLine,c.opacity,c.outlineColor,c.outlineStyle].join('|');
 // Apps often draw the selected underline with ::after or ::before, or a bar element inside the item.
 const css=(node:Element)=>box(view.getComputedStyle(node))+'|'+drawnBy(node)+'|'+((node as HTMLElement).style?.borderBottom||'');
 return [el.getAttribute('aria-selected')||'',el.getAttribute('aria-current')||'',el.getAttribute('data-state')||'',el.className&&typeof el.className==='string'?el.className.split(/\s+/).filter(name=>/active|selected|current|checked|on$/i.test(name)).join(' '):'',css(el),...(depth==='deep'?[...el.querySelectorAll('*')].slice(0,16):depth==='shallow'?[...el.children].slice(0,6).filter(child=>!(child.textContent||'').trim()):[]).map(css)].join('/');
}
/** The selectable group a component joined: the app's items beside it that look alike, one of them looking selected, plus the component's own items of the same kind. */
export function groupAround(host:HTMLElement):{app:HTMLElement[];mine:HTMLElement[]}|null{
 const container=host.parentElement;if(!container)return null;
 const app=[...container.children].filter((el):el is HTMLElement=>el!==host&&el instanceof HTMLElement&&!el.closest('[data-dx-code]')&&!el.matches('a[href],[type=submit]'));
 // Items of one kind share their structural class (styled-components add a per-item hash class after it, so only the first counts) and their role.
 const key=(el:Element)=>el.tagName+'.'+(el.classList[0]||'')+'.'+(el.getAttribute('role')||'');
 const kinds=new Map<string,HTMLElement[]>();for(const el of app){const list=kinds.get(key(el))||[];list.push(el);kinds.set(key(el),list);}
 const peers=[...kinds.values()].sort((a,b)=>b.length-a.length)[0]||[];
 if(peers.length<2&&!(peers.length===1&&peers[0].matches('[role=tab],[aria-selected]')))return null;
 const parts=[...host.children].filter((el):el is HTMLElement=>el instanceof HTMLElement);
 // The component may also bring a panel for its content. Its items are what a person can click, or what is built like the app's items; only without any does the tag alone decide.
 const items=parts.filter(el=>el.matches('button,[role=tab],[tabindex]')||getComputedStyle(el).cursor==='pointer'||!!peers[0].classList[0]&&el.classList.contains(peers[0].classList[0])||!!el.querySelector(':scope > button,:scope > [role=button]'));
 const mine=items.length?items:parts.filter(el=>el.tagName===peers[0].tagName);
 if(!mine.length)return null;
 // A selection group: a tab role, or one item (the app's or the component's) looks different from the rest right now.
 // Looked at two ways: with the item's empty inner parts (a bar element), and its own box alone (the component's items may be built differently inside).
 const all=[...peers,...mine],tabby=peers.some(el=>el.matches('[role=tab],[aria-selected]'));
 const oddOut=(looks:string[])=>{const odd=looks.filter(look=>looks.filter(other=>other===look).length===1).length;return odd>=1&&odd<=2;};
 if(!tabby&&!oddOut(all.map(el=>selectionLook(el,'shallow')))&&!oddOut(all.map(el=>selectionLook(el,'own'))))return null;
 return {app:peers,mine};
}
/** Text a person can see in an element: hidden descendants don't count. */
export function visibleText(node:Node,skip?:Set<Node>):string{
 if(skip?.has(node))return '';
 if(node.nodeType===3)return node.textContent||'';
 if(!(node instanceof Element))return '';
 const css=node.ownerDocument.defaultView!.getComputedStyle(node);if(css.display==='none'||css.visibility==='hidden'||(node as HTMLElement).hidden)return '';
 return [...node.childNodes].map(child=>visibleText(child,skip)).join(' ');
}
/** Wandel's own test of a component that joined a group. Each item's selected look is what it looks like right after it is clicked;
 * then, clicking each item in turn (in the other order), no other item may still look that way, every item must look different
 * when not selected, and what the section shows after clicking an item must not depend on what was clicked before it. */
const groupRegion=(container:HTMLElement)=>(container.parentElement?.closest('section,article,main,[role=main],[role=dialog],[role=tabpanel]')||container.parentElement||container) as HTMLElement;
/** The separate pieces of text a person can see in an element, longer than a label. */
function passages(node:Node,skip:Set<Node>,out:string[]=[]):string[]{
 if(skip.has(node))return out;
 if(node.nodeType===3){const text=(node.textContent||'').replace(/\s+/g,' ').trim();if(text.length>=12)out.push(text);return out;}
 if(!(node instanceof Element))return out;
 const css=node.ownerDocument.defaultView!.getComputedStyle(node);if(css.display==='none'||css.visibility==='hidden'||(node as HTMLElement).hidden)return out;
 node.childNodes.forEach(child=>passages(child,skip,out));return out;
}
/** What the app itself shows after each of its items is clicked, with Wandel's changes off: only the text that differs between items. */
export type AppShows=Map<HTMLElement,string[]>;
export async function whatAppShows(items:HTMLElement[],press:(el:HTMLElement)=>Promise<void>):Promise<AppShows>{
 const container=items[0]?.parentElement;if(!container||items.length<2||items.length>8)return new Map();
 const region=groupRegion(container),seen=new Map<HTMLElement,string[]>();
 for(const item of items){if(!item.isConnected)return new Map();await press(item);seen.set(item,passages(region,new Set(items)));}
 const all=[...seen.values()];
 return new Map([...seen].map(([item,texts])=>[item,[...new Set(texts)].filter(text=>!all.every(other=>other.includes(text))).slice(0,6)]));
}
export async function checkGroup(host:HTMLElement,press:(el:HTMLElement)=>Promise<void>,appShows:AppShows=new Map()):Promise<string[]>{
 const group=groupAround(host);if(!group)return [];
 const wrong=(item:HTMLElement)=>{
  const own=appShows.get(item);if(!own)return;const now=passages(region,skip),quote=(text:string)=>`“${text.slice(0,90)}${text.length>90?'…':''}”`;
  const missing=own.find(text=>!now.includes(text)),left=[...appShows].flatMap(([other,texts])=>other===item?[]:texts.filter(text=>!own.includes(text)&&now.includes(text)))[0];
  if(missing||left)problems.push(`Wandel’s own test: after clicking the app’s ${name(item)}, ${missing?`the app by itself shows ${quote(missing)}, but that isn’t showing`:`${quote(left!)} is showing too, which the app doesn’t show there`}. Leave the app’s own content as it is after its click; don’t write back a copy saved earlier.`);
 };
 const items=[...group.mine,...group.app],name=(el:HTMLElement)=>`“${(el.textContent||'').replace(/\s+/g,' ').trim().slice(0,40)}”`,problems:string[]=[];
 const container=host.parentElement!,region=groupRegion(container);
 // What shows outside the group itself: the content the selected item is meant to bring up.
 const skip=new Set<Node>(items),content=()=>visibleText(region,skip).replace(/\s+/g,' ').trim();
 const on=new Map<HTMLElement,string>(),off=new Map<HTMLElement,string>(),shows=new Map<HTMLElement,string>();
 for(const item of items){if(!item.isConnected)continue;await press(item);on.set(item,selectionLook(item));shows.set(item,content());wrong(item);}
 // Each item again, straight after one of the other kind (a component item before an app item, and the reverse): where leftovers hide.
 for(const item of [...items].reverse()){if(!item.isConnected)continue;const other=group.mine.includes(item)?group.app.find(el=>el.isConnected):group.mine.find(el=>el.isConnected&&el!==item);if(other)await press(other);await press(item);
  const still=items.filter(other=>other!==item&&other.isConnected&&selectionLook(other)===on.get(other));
  for(const other of items)if(other!==item&&!off.has(other))off.set(other,selectionLook(other));
  if(still.length)problems.push(`Wandel’s own test: after clicking ${name(item)}, ${still.map(name).join(' and ')} still look${still.length===1?'s':''} selected; only the clicked item should.`);
  wrong(item);
  const now=content(),then=shows.get(item);
  if(then!==undefined&&now!==then){let at=0;while(at<now.length&&now[at]===then[at])at++;const cut=(text:string)=>JSON.stringify(text.slice(Math.max(0,at-30),at+90));
   problems.push(`Wandel’s own test: what shows after clicking ${name(item)} depends on what was clicked before it. One time it showed …${cut(then)}…, another time …${cut(now)}….`);}
  if(problems.length>=4)break;}
 for(const item of items)if(off.has(item)&&off.get(item)===on.get(item))problems.push(`Wandel’s own test: clicking ${name(item)} doesn’t make it look selected.`);
 return [...new Set(problems)].slice(0,5);
}
