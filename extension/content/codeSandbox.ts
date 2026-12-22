/**
 * Runs JavaScript an AI wrote for a prototype, on the user's real page, without letting it reach the network.
 *
 * sval interprets the code (Chrome extensions may not use eval). sval's own sandbox is not a wall: its global object
 * inherits from the real window. So the wall is built here:
 * - every browser global is hidden except a short list of plain language built-ins;
 * - the code only ever holds wrapped page objects ("the membrane"), which refuse anything that loads a web address
 *   (fetch, image and link addresses, url() in styles, forms, frames, the window and its storage);
 * - turning text into a function (Function, eval) is switched off while the code runs.
 * Changes to the app's own elements are recorded and put back on dispose, and app elements are hidden instead of
 * removed or moved, so the app (often React) keeps working and undo restores the page exactly.
 */
import Sval from 'sval';
import {sanitizeCss,sanitizeMarkup,unsafeValue} from './customMarkup';

export class Blocked extends Error{constructor(what:string){super(`Prototypes can’t ${what}.`);this.name='Blocked';}}

/** Language built-ins the code may use as they are: none of them reaches the page or the network. */
const builtIns=['Object','Array','Number','String','Boolean','Symbol','BigInt','Math','JSON','Date','RegExp','Map','Set','WeakMap','WeakSet','Promise',
 'Error','TypeError','RangeError','SyntaxError','ReferenceError','parseInt','parseFloat','isNaN','isFinite','Infinity','NaN','undefined',
 'Intl','encodeURIComponent','decodeURIComponent','encodeURI','decodeURI','Proxy','Reflect','structuredClone','queueMicrotask',
 'Uint8Array','Int32Array','Float64Array','ArrayBuffer','DataView'];
/** Properties that lead to the window, the network or stored data; reading them is refused on any object. */
const noRead=new Set(['defaultView','contentWindow','contentDocument','location','cookie','opener','top','frames','parent','localStorage','sessionStorage',
 'indexedDB','caches','fetch','XMLHttpRequest','WebSocket','EventSource','sendBeacon','serviceWorker','navigator','write','writeln','execCommand',
 'submit','requestSubmit','view','srcdoc','createContextualFragment','setHTMLUnsafe','parseHTMLUnsafe','importScripts','window','self','globalThis',
 'paintWorklet','audioWorklet','fonts','styleSheets','adoptedStyleSheets','sheet','__lookupGetter__','__lookupSetter__','__defineGetter__','__defineSetter__']);
/** Attributes and properties that load a web address or run text as code. */
const addressing=new Set(['src','srcset','href','xlink:href','action','formaction','data','poster','background','ping','codebase','srcdoc','manifest','longdesc','lowsrc','dynsrc','imagesrcset']);
/** Elements that load or run something; the code may not create them. */
const noCreate=new Set(['script','iframe','frame','frameset','object','embed','link','meta','base','form','portal','video','audio','source','track','image','use','feimage','foreignobject','applet','noscript','template']);
/** Objects the code must never hold, by their [object …] tag. */
const deniedTags=/^\[object (Window|Location|CSSStyleSheet|StyleSheetList|FontFaceSet|Storage|Navigator|History|IDBFactory|CacheStorage|Worker|ServiceWorkerContainer|CookieStore|Performance|Screen|Crypto|ExternalProtocolHandler)\]$/;
const imageData=/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i;
// Element properties the code may set to text that is checked first: HTML is cleaned, styles may not load anything.
const markupProps=new Set(['innerHTML','outerHTML']);
const textProps=new Set(['textContent','innerText','outerText']);
type Restore=()=>void;
export type Sandbox={
 /** Runs the component's script with these extra globals (already wrapped as needed). Errors are thrown, Blocked included. */
 run(js:string,globals:Record<string,unknown>):void;
 /** The page object as the code may hold it. */
 wrap<T>(value:T):T;
 unwrap<T>(value:T):T;
 /** A host function the page can call (an event handler, a timer) that runs code from the sandbox safely. */
 host<F extends (...args:any[])=>any>(fn:F):F;
 /** Marks nodes the component made itself, so it may change and remove them freely. */
 own(node:Node):void;
 mine(node:Node):boolean;
 /** Records a change to an app element so dispose can put it back. */
 remember(restore:Restore):void;
 setTimer(kind:'timeout'|'interval',fn:unknown,ms:unknown):number;
 clearTimer(id:unknown):void;
 dispose():void;
 /** Errors thrown later, inside handlers and timers. */
 errors:string[];
};

/** Text-to-function (fn.constructor('…')) is the one way out that never touches a page object. Chrome's extension and
 * share-page policies already forbid it; where a page allows it (tests, some sites' main world), it is switched off while any sandbox lives. */
let holders=0,savedConstructors:[object,PropertyDescriptor][]|null=null;
const evalAllowed=()=>{try{return new Function('return 1')()===1;}catch{return false;}};
function holdFunctionsFromText(){
 if(holders++>0||!evalAllowed())return;
 const kinds=[Function,Object.getPrototypeOf(async function(){}).constructor,Object.getPrototypeOf(function*(){}).constructor,Object.getPrototypeOf(async function*(){}).constructor].map(kind=>kind.prototype as object);
 savedConstructors=kinds.map(proto=>[proto,Object.getOwnPropertyDescriptor(proto,'constructor')!]);
 const blocked=function(){throw new Blocked('build functions from text');};
 for(const proto of kinds)Object.defineProperty(proto,'constructor',{value:blocked,writable:true,configurable:true});
}
function releaseFunctionsFromText(){if(--holders>0||!savedConstructors)return;for(const [proto,descriptor] of savedConstructors)Object.defineProperty(proto,'constructor',descriptor);savedConstructors=null;}
/** A blocked spot names itself in the error the AI sees. */
const refuse=(what:string):never=>{throw new Blocked(what);};

/** options.eventsOnComponents: a sandbox (the checks) may also click and fire events on any Wandel component's elements, never the app's. */
export function createSandbox(id:string,doc:Document=document,options:{eventsOnComponents?:boolean}={}):Sandbox{
 const proxies=new WeakMap<object,object>(),targets=new WeakMap<object,object>(),hosted=new WeakMap<Function,Function>();
 const created=new WeakSet<Node>(),createdList:Node[]=[],owners=new WeakMap<object,Element>(),restores:Restore[]=[],snapshots=new WeakMap<Node,Set<string>>();
 const timers=new Map<number,'timeout'|'interval'>(),listeners:[EventTarget,string,EventListener,unknown][]=[],errors:string[]=[];
 const view=doc.defaultView as (Window&typeof globalThis)|null,realm=(view||globalThis) as typeof globalThis;
 const deniedFunctions=new Set<unknown>([realm.Function,realm.eval,(realm as any).fetch,(realm as any).XMLHttpRequest,(realm as any).WebSocket,(realm as any).EventSource,(realm as any).Worker,(realm as any).SharedWorker,(realm as any).open,(realm as any).Request,(realm as any).FontFace,(realm as any).DOMParser,(realm as any).Image,(realm as any).Audio,(realm as any).importScripts,
  Object.getPrototypeOf(async function(){}).constructor,Object.getPrototypeOf(function*(){}).constructor,Object.getPrototypeOf(async function*(){}).constructor].filter(Boolean));
 let disposed=false;
 holdFunctionsFromText();
 const guarded=<T,>(fn:()=>T):T=>fn();

 const isNode=(value:unknown):value is Node=>!!value&&typeof value==='object'&&typeof (value as Node).nodeType==='number'&&typeof (value as Node).cloneNode==='function';
 const mine=(node:Node)=>{if(created.has(node))return true;const el=node.nodeType===1?node as Element:node.parentElement;return !!el?.closest(`[data-dx-owned="${id.replace(/["\\]/g,'\\$&')}"]`);};
 const own=(node:Node)=>{if(created.has(node))return;created.add(node);createdList.push(node);if(node.nodeType===1&&!(node as Element).hasAttribute('data-dx-owned'))(node as Element).setAttribute('data-dx-owned',id);};
 const ownTree=(node:Node)=>{own(node);node.childNodes.forEach(ownTree);};
 // An app element changed by the code: what it looked like first is kept, once per property.
 const before=(el:Element,key:string,read:()=>unknown,write:(value:any)=>void)=>{if(mine(el))return;let seen=snapshots.get(el);if(!seen)snapshots.set(el,seen=new Set());if(seen.has(key))return;seen.add(key);const value=read();restores.push(()=>{try{write(value);}catch{/* the app replaced it */}});};
 const keepAttribute=(el:Element,name:string)=>before(el,'@'+name,()=>el.getAttribute(name),value=>value===null?el.removeAttribute(name):el.setAttribute(name,value as string));
 const keepProperty=(el:Element,name:string)=>before(el,'.'+name,()=>(el as any)[name],value=>{(el as any)[name]=value;});
 // App nodes are hidden, never removed or moved: the app still owns them and undo shows them again.
 const hidden=new WeakMap<Node,{display:string;priority:string}|string>();
 const hide=(node:Node)=>{if(mine(node))return void (node as ChildNode).remove();if(node.nodeType===1){const el=node as HTMLElement;keepAttribute(el,'style');if(!hidden.has(el))hidden.set(el,{display:el.style.getPropertyValue('display'),priority:el.style.getPropertyPriority('display')});el.style.setProperty('display','none','important');}else if(node.nodeType===3){const text=node as Text;before(text as unknown as Element,'.data',()=>text.data,value=>{text.data=value;});if(text.data)hidden.set(text,text.data);text.data='';}};
 /** An app node the code hid shows again, unless the app has written something new there since. */
 const reveal=(node:Node)=>{const was=hidden.get(node);if(was===undefined)return;hidden.delete(node);if(typeof was==='string'){if(!(node as Text).data)(node as Text).data=was;return;}const style=(node as HTMLElement).style;if(was.display)style.setProperty('display',was.display,was.priority);else style.removeProperty('display');};
 // Hiding removes the code's own nodes from the list being walked, so it always walks a copy.
 const hideChildren=(el:Element,except:unknown[]=[])=>{for(const node of [...el.childNodes])if(!except.includes(node))hide(node);};
 const appNode=(value:unknown)=>isNode(value)&&value.isConnected&&!mine(value);
 const checkStyleText=(css:string)=>{if(unsafeValue.test(css))refuse('load images, fonts or files from a web address in styles');return css;};
 const insertable=(node:unknown,where:string)=>{
  if(typeof node==='string')return node;
  if(isNode(node)){if(appNode(node))refuse(`move the app’s own elements (${where}); hide them and add your own instead`);if(node.nodeType===11)node.childNodes.forEach(ownTree);else ownTree(node);}
  return node;
 };
 const cleanMarkup=(html:unknown)=>{const fragment=sanitizeMarkup(String(html??''),{data:true});fragment.childNodes.forEach(ownTree);return fragment;};

 const unwrap=<T,>(value:T):T=>value&&(typeof value==='object'||typeof value==='function')?((targets.get(value as object) as T)??value):value;
 /** A function from the sandbox, made safe for the page to call. */
 const host=<F extends (...args:any[])=>any>(fn:F):F=>{
  if(targets.has(fn))return targets.get(fn) as F;
  let made=hosted.get(fn);
  if(!made){made=function(this:unknown,...args:unknown[]){if(disposed)return undefined;try{return unwrap(guarded(()=>fn.apply(wrap(this),args.map(wrap))));}catch(error){report(error);return undefined;}};hosted.set(fn,made);}
  return made as F;
 };
 const report=(error:unknown)=>{const text=error instanceof Error?`${error.name}: ${error.message}`:String(error);if(errors.length<20&&!errors.includes(text))errors.push(text);};
 const toHost=(value:unknown):unknown=>typeof value==='function'&&!targets.has(value)?host(value as (...args:any[])=>any):unwrap(value);
 const ownerOf=(target:object)=>target instanceof Element?target:owners.get(target);

 const SKIP:unique symbol=Symbol('skip') as any;
 // What a call does before it runs: refuse it, clean its arguments or record what it changes.
 const beforeCall=(key:string,target:any,args:unknown[]):unknown[]|typeof SKIP=>{
  const el=target instanceof Element?target:null,owner=ownerOf(target);
  switch(key){
   case 'createElement':case 'createElementNS':{const tag=String(args[key==='createElement'?0:1]||'').toLowerCase().replace(/^.*:/,'');if(noCreate.has(tag))refuse(`create <${tag}> elements`);return args;}
   case 'setAttribute':case 'setAttributeNS':case 'toggleAttribute':case 'removeAttribute':case 'removeAttributeNS':{
    const name=String(args[key.endsWith('NS')&&key!=='removeAttributeNS'?1:key==='removeAttributeNS'?1:0]||'').toLowerCase(),value=String(args[key==='setAttributeNS'?2:1]??'');
    if(key.startsWith('set')){if(name.startsWith('on'))refuse('add event handlers as text; use addEventListener');if(addressing.has(name)&&!(name==='src'&&imageData.test(value)))refuse(`set ${name} (it loads a web address)`);if(name==='style')checkStyleText(value);}
    if(el)keepAttribute(el,name);return args;}
   case 'setProperty':{if(unsafeValue.test(String(args[1]??'')))checkStyleText(String(args[1]));if(owner)keepAttribute(owner,'style');return args;}
   case 'removeProperty':{if(owner)keepAttribute(owner,'style');return args;}
   case 'add':case 'remove':case 'toggle':case 'replace':
    if(!(target instanceof Element)){if(owner)keepAttribute(owner,'class');return args;}
    if(key==='remove'&&el){hide(el);return SKIP;}
    return args;
   case 'append':case 'prepend':case 'appendChild':case 'insertBefore':case 'before':case 'after':case 'insertAdjacentElement':case 'replaceChildren':case 'replaceWith':case 'replaceChild':case 'removeChild':{
    if(el&&el.tagName==='STYLE')refuse('add to a <style> element; set its textContent instead');
    // Code that saved an app element's children and puts them back: they never left, so they show again where they are.
    if(el&&!mine(el)&&['append','prepend','appendChild','insertBefore','replaceChildren'].includes(key)){
     const back=(key==='insertBefore'?[args[0]]:args).filter(node=>appNode(node)&&(node as Node).parentNode===el) as Node[];
     if(back.length){const rest=args.filter(node=>!back.includes(node as Node));for(const node of rest)insertable(node,key);if(key==='replaceChildren')hideChildren(el,back);back.forEach(reveal);if(key!=='insertBefore'&&rest.length)(key==='prepend'?el.prepend(...rest as Node[]):el.append(...rest as Node[]));return SKIP;}
    }
    const nodes=key==='insertBefore'||key==='replaceChild'?[args[0]]:key==='insertAdjacentElement'?[args[1]]:key==='removeChild'?[]:args;
    for(const node of nodes)insertable(node,key);
    if(key==='removeChild'&&appNode(args[0])){hide(args[0] as Node);return SKIP;}
    if(key==='replaceChild'&&appNode(args[1])){const old=args[1] as Node;old.parentNode?.insertBefore(args[0] as Node,old);hide(old);return SKIP;}
    if(key==='replaceWith'&&el&&!mine(el)){el.after(...args as Node[]);hide(el);return SKIP;}
    if(key==='replaceChildren'&&el&&!mine(el)){hideChildren(el);el.append(...args as Node[]);return SKIP;}
    return args;}
   case 'insertAdjacentHTML':{if(el?.tagName==='STYLE')refuse('add to a <style> element');const fragment=cleanMarkup(args[1]);const at=String(args[0]).toLowerCase();
    if(at==='beforebegin')el?.before(fragment);else if(at==='afterend')el?.after(fragment);else if(at==='afterbegin')el?.prepend(fragment);else el?.append(fragment);return SKIP;}
   case 'click':case 'dispatchEvent':if(isNode(target)&&!mine(target)&&target!==doc as unknown&&!(options.eventsOnComponents&&(target as Node).parentElement?.closest('[data-dx-code]')))refuse('click or send events to the app’s own controls; react to the user’s clicks with wandel.onAppClick');return args;
   case 'addEventListener':case 'removeEventListener':{const fn=args[1];if(typeof fn!=='function'&&!(fn&&typeof fn==='object'))return args;const real=toHost(fn) as EventListener;
    if(key==='addEventListener')listeners.push([target,String(args[0]),real,args[2]]);return [args[0],real,args[2]];}
  }
  return args;
 };
 // What a call's result needs: elements the code creates are its own.
 const afterCall=(key:string,result:unknown)=>{if((key==='createElement'||key==='createElementNS'||key==='createTextNode'||key==='createDocumentFragment'||key==='cloneNode'||key==='importNode')&&isNode(result))ownTree(result);return result;};
 const methods=new WeakMap<Function,Map<string,Function>>();
 const method=(fn:Function,key:string,holder:object)=>{
  let byKey=methods.get(fn);if(!byKey)methods.set(fn,byKey=new Map());let made=byKey.get(key);if(made)return made;
  made=new Proxy(fn,{apply(real,self,args){const target=unwrap(self) as object;const cleaned=beforeCall(key,target,args.map(toHost));if(cleaned===SKIP)return undefined;return wrap(afterCall(key,Reflect.apply(real,target,cleaned as unknown[])));},
   construct(){return refuse('construct that');},get(real,prop){if(prop==='call'||prop==='apply'||prop==='bind')return (Reflect.get(Function.prototype,prop) as Function).bind(made!);return wrap(Reflect.get(real,prop));}});
  void holder;byKey.set(key,made);targets.set(made,fn);return made;
 };
 // A property set: refused, cleaned, or recorded so dispose can put it back.
 const beforeSet=(target:any,key:string,value:unknown):'set'|'done'=>{
  if(target instanceof CharacterData){
   if(key==='data'||key==='nodeValue'||key==='textContent'){if(target.parentElement?.tagName==='STYLE')refuse('write into <style> text');if(!mine(target)){const text=target;before(text as unknown as Element,'.data',()=>text.data,v=>{text.data=v;});}}
   return 'set';
  }
  if(target instanceof Element){
   const el=target as Element;
   if(key.startsWith('on')&&typeof value!=='function'&&value!==null)refuse('add event handlers as text; use addEventListener');
   if(addressing.has(key.toLowerCase())&&!(key==='src'&&imageData.test(String(value))))refuse(`set ${key} (it loads a web address)`);
   if(markupProps.has(key)){if(key==='outerHTML'&&!mine(el))refuse('replace the app’s own elements; hide them and add your own');if(el.tagName==='STYLE')refuse('write HTML into <style>');
    if(!mine(el))hideChildren(el);else el.replaceChildren();if(key==='innerHTML')el.append(cleanMarkup(value));else{const fragment=cleanMarkup(value);el.replaceWith(fragment);}return 'done';}
   if(textProps.has(key)&&target instanceof Element){if(el.tagName==='STYLE'){el.textContent=sanitizeCss(String(value??''));return 'done';}
    if(!mine(el)){hideChildren(el);const text=doc.createTextNode(String(value??''));own(text);el.append(text);return 'done';}return 'set';}
   if(key==='style'){checkStyleText(String(value??''));keepAttribute(el,'style');}else if(key==='className')keepAttribute(el,'class');else keepProperty(el,key);
   return 'set';
  }
  // A style object: values may not load anything; its element is recorded.
  if(typeof CSSStyleDeclaration!=='undefined'&&target instanceof CSSStyleDeclaration){checkStyleText(String(value??''));const owner=owners.get(target);if(owner)keepAttribute(owner,'style');return 'set';}
  const owner=owners.get(target);if(owner){if(key==='className'||target===owner.classList)keepAttribute(owner,'class');else keepAttribute(owner,'data-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()));}
  return 'set';
 };
 function wrap<T>(value:T):T{
  if(value===null||(typeof value!=='object'&&typeof value!=='function'))return value;
  const object=value as unknown as object;
  if(targets.has(object))return value;
  const known=proxies.get(object);if(known)return known as T;
  if(deniedFunctions.has(object)||object===realm||object===view)return refuse('reach the browser window or the network') as T;
  if(typeof object==='object'&&deniedTags.test(Object.prototype.toString.call(object)))return refuse('reach the browser window, its storage or the network') as T;
  if(typeof object==='function'&&!(object instanceof realm.Function)&&!isNode(object)){/* a function from another realm is wrapped the same way */}
  const proxy=new Proxy(object,{
   get(target,key,receiver){
    if(typeof key==='string'&&(noRead.has(key)||key==='open'&&target===doc))return refuse(`use ${key}`);
    let result=Reflect.get(target,key,target);void receiver;
    if(typeof key==='string'&&(key==='style'||key==='classList'||key==='dataset'||key==='attributes'||key==='relList')&&result&&typeof result==='object'&&target instanceof Element)owners.set(result,target);
    if(typeof result==='function'&&typeof key==='string'&&!deniedFunctions.has(result))return method(result,key,target);
    if(typeof result==='function'&&typeof key==='symbol')return method(result,String(key),target);
    return wrap(result);
   },
   set(target,key,value){if(typeof key!=='string')return Reflect.set(target,key,toHost(value),target);const how=beforeSet(target,key,value);if(how==='done')return true;return Reflect.set(target,key,toHost(value),target);},
   apply(target,self,args){return wrap(Reflect.apply(target as Function,unwrap(self),args.map(toHost)));},
   construct(target,args){return wrap(Reflect.construct(target as Function,args.map(toHost)));},
   has(target,key){return Reflect.has(target,key);},
   getPrototypeOf(){return null;},setPrototypeOf(){return false;},
   defineProperty(){return refuse('define properties on page objects');},
   deleteProperty(target,key){return Reflect.deleteProperty(target,key);},
   ownKeys(target){return Reflect.ownKeys(target);},
   getOwnPropertyDescriptor(target,key){const d=Reflect.getOwnPropertyDescriptor(target,key);if(!d)return d;if(typeof key==='string'&&noRead.has(key))return refuse(`use ${key}`);
    // A proxy must report non-configurable properties as they are; their values still come out wrapped.
    if(!d.configurable)return d;return {configurable:true,enumerable:d.enumerable,...('value' in d?{value:wrap(d.value),writable:d.writable}:{get:d.get&&wrap(d.get),set:d.set&&wrap(d.set)})};},
  });
  proxies.set(object,proxy);targets.set(proxy,object);return proxy as T;
 }
 const setTimer=(kind:'timeout'|'interval',fn:unknown,ms:unknown)=>{if(typeof fn!=='function')refuse('run timers from text');const real=host(fn as ()=>void);
  const timerId=(kind==='timeout'?realm.setTimeout(()=>{timers.delete(timerId);real();},Number(ms)||0):realm.setInterval(real,Math.max(16,Number(ms)||0))) as unknown as number;timers.set(timerId,kind);return timerId;};
 const clearTimer=(timerId:unknown)=>{const kind=timers.get(timerId as number);if(!kind)return;if(kind==='timeout')realm.clearTimeout(timerId as number);else realm.clearInterval(timerId as number);timers.delete(timerId as number);};
 return {
  errors,wrap,unwrap,host,own:ownTree,mine,setTimer,clearTimer,
  remember(restore){restores.push(restore);},
  run(js,globals){
   const vm=new Sval({ecmaVer:'latest',sourceType:'script',sandBox:true});
   // Every global of the real window is hidden first; then the allowed built-ins and the component's own globals.
   const hidden:Record<string,undefined>={};for(let o:object|null=realm;o&&o!==Object.prototype;o=Object.getPrototypeOf(o))for(const name of Object.getOwnPropertyNames(o))if(/^[A-Za-z_$][\w$]*$/.test(name))hidden[name]=undefined;
   // sval declares these itself; they are emptied by the first line of the script instead.
   for(const name of [...builtIns,'window','self','globalThis','this','exports'])delete hidden[name];
   vm.import({...hidden,...Object.fromEntries(builtIns.filter(name=>name in realm).map(name=>[name,(realm as any)[name]])),...globals});
   // Strict mode: `this` is never the global object.
   guarded(()=>vm.run(`"use strict";window=self=globalThis=Object.freeze(Object.create(null));(function(){"use strict";\n${js}\n}).call(undefined);`));
  },
  dispose(){
   if(disposed)return;disposed=true;releaseFunctionsFromText();
   for(const [timerId] of timers)clearTimer(timerId);
   for(const [target,type,fn,options] of listeners)target.removeEventListener(type,fn,options as boolean|EventListenerOptions);
   for(const node of createdList.reverse())if(node.isConnected&&!(node.parentNode&&created.has(node.parentNode)))(node as ChildNode).remove();
   for(const restore of restores.reverse())restore();
  },
 };
}
