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
 const doc=hooks.root.ownerDocument,box=createSandbox('check-'+crypto.randomUUID().slice(0,8),doc),problems:string[]=[];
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
   getComputedStyle:(el:unknown)=>{const node=box.unwrap(el);if(!(node instanceof Element))throw new TypeError('getComputedStyle needs an element.');const css=view.getComputedStyle(node);return new Proxy({},{get:(_,key)=>typeof key==='string'?(key==='getPropertyValue'?(name:unknown)=>css.getPropertyValue(String(name)):(css as unknown as Record<string,unknown>)[key]):undefined});},
   setTimeout:(fn:unknown,ms:unknown)=>box.setTimer('timeout',fn,ms),clearTimeout:box.clearTimer});
  let timer:ReturnType<typeof setTimeout>|undefined;
  await Promise.race([Promise.resolve(done),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('The checks took longer than 30 seconds; check fewer combinations.')),timeout);})]).finally(()=>clearTimeout(timer));
 }catch(error){problems.push(`The check script failed: ${error instanceof Error?error.message:String(error)}`.slice(0,300));}
 finally{box.dispose();}
 return [...new Set(problems)].slice(0,8);
}
