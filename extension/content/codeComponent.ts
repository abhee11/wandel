/**
 * A code component: a prototype change the AI wrote as HTML, CSS and JavaScript, the way a person would build it.
 * Its markup is placed next to (or inside) an app element, its styles apply to the page, and its script runs in the
 * sandbox with a small toolkit for what only Wandel can do: find the app elements it was written against, keep values
 * that survive reloads and share links, and react to the user's clicks on the app's own controls.
 */
import {eventConstructors,styleReader} from './codeMode';
import {createSandbox,type Sandbox} from './codeSandbox';
import {sanitizeCss,sanitizeMarkup} from './customMarkup';

export type CodeSpec={id:string;position:'before'|'after'|'inside'|'prepend';html:string;css:string;js:string};
export type CodeHooks={
 /** The app element saved under this name when the component was written, as it is on the page now. */
 element:(name:string)=>HTMLElement|null;
 data:()=>Record<string,string>;
 setData:(key:string,value:string)=>void;
};
export type RunningCode={host:HTMLElement;dispose:()=>void;errors:string[];logs:string[];
 /** Tells the component which shared values changed (from another component, a behavior or a reload). */
 changed:(keys:string[])=>void};

/** Saved values are named with letters, digits and _: any other name ("lp-selected") is kept under its safe form. */
const stateKey=(key:unknown)=>{const name=String(key).replace(/[^a-zA-Z0-9_]/g,'_').slice(0,80);return /^[a-zA-Z]/.test(name)?name:'v_'+name.slice(0,77);};
export function runCode(spec:CodeSpec,target:HTMLElement,hooks:CodeHooks):RunningCode{
 const doc=target.ownerDocument,box:Sandbox=createSandbox(spec.id,doc),logs:string[]=[];
 // The host takes no room of its own: its children sit in the target's layout as if placed there directly.
 const host=doc.createElement('div');host.dataset.dxOwned=spec.id;host.dataset.dxCode='true';host.style.display='contents';
 if(spec.css.trim()){const style=doc.createElement('style');style.dataset.dxOwned=spec.id;style.textContent=sanitizeCss(spec.css);host.append(style);}
 host.append(sanitizeMarkup(spec.html,{data:true}));
 box.own(host);
 if(spec.position==='before')target.before(host);else if(spec.position==='after')target.after(host);else if(spec.position==='prepend')target.prepend(host);else target.append(host);
 const watchers=new Map<string,((value:string|null)=>void)[]>();
 const appClicks:[(event:Event)=>void,boolean][]=[];
 const log=(kind:string)=>(...parts:unknown[])=>{if(logs.length<50)logs.push(kind+': '+parts.map(part=>{try{return typeof part==='string'?part:JSON.stringify(box.unwrap(part))??String(part);}catch{return String(part);}}).join(' ').slice(0,300));};
 const wandel={
  root:box.wrap(host),
  /** An app element the component was written against, by the name it was given. */
  el:(name:unknown)=>box.wrap(hooks.element(String(name))),
  state:{
   get:(key:unknown)=>hooks.data()[stateKey(key)]??null,
   set:(key:unknown,value:unknown)=>{hooks.setData(stateKey(key),String(value??'').slice(0,300));},
   on:(key:unknown,fn:unknown)=>{if(typeof fn!=='function')return;const name=stateKey(key),list=watchers.get(name)||[];list.push(box.host(fn as (value:string|null)=>void));watchers.set(name,list);},
  },
  /** Runs fn after the user clicks an app element matching the selector (or this element), once the app has handled the click itself. */
  onAppClick:(match:unknown,fn:unknown)=>{
   if(typeof fn!=='function')return;const call=box.host(fn as (el:unknown,event:unknown)=>void);const element=box.unwrap(match) as unknown;
   const listener=(event:Event)=>{const at=event.target instanceof Element?event.target:null;if(!at||box.mine(at))return;
    const hit=typeof match==='string'?at.closest(match):element instanceof Element&&element.contains(at)?element:null;if(!hit)return;
    box.setTimer('timeout',()=>call(hit,event),0);};
   doc.addEventListener('click',listener);appClicks.push([listener,false]);
  },
  /** Runs fn instead of the app's own handling when the user clicks an app element matching the selector (or this element): the app never sees that click. */
  takeOverClick:(match:unknown,fn:unknown)=>{
   if(typeof fn!=='function')return;const call=box.host(fn as (el:unknown,event:unknown)=>void);const element=box.unwrap(match) as unknown;
   const listener=(event:Event)=>{const at=event.target instanceof Element?event.target:null;if(!at||box.mine(at))return;
    const hit=typeof match==='string'?at.closest(match):element instanceof Element&&element.contains(at)?element:null;if(!hit)return;
    event.preventDefault();event.stopImmediatePropagation();box.setTimer('timeout',()=>call(hit,event),0);};
   doc.addEventListener('click',listener,true);appClicks.push([listener,true]);
  },
 };
 const globals={...eventConstructors(doc.defaultView!),document:box.wrap(doc),wandel,console:{log:log('log'),warn:log('warn'),error:log('error')},
  setTimeout:(fn:unknown,ms:unknown)=>box.setTimer('timeout',fn,ms),setInterval:(fn:unknown,ms:unknown)=>box.setTimer('interval',fn,ms),
  clearTimeout:box.clearTimer,clearInterval:box.clearTimer,requestAnimationFrame:(fn:unknown)=>box.setTimer('timeout',fn,16),cancelAnimationFrame:box.clearTimer,
  getComputedStyle:(el:unknown,pseudo?:unknown)=>{const node=box.unwrap(el);if(!(node instanceof Element))throw new TypeError('getComputedStyle needs an element.');return styleReader(node,pseudo);}};
 const dispose=()=>{for(const [listener,capture] of appClicks)doc.removeEventListener('click',listener,capture);box.dispose();host.remove();};
 try{if(spec.js.trim())box.run(spec.js,globals);}
 catch(error){dispose();throw new Error(`The component’s script failed: ${error instanceof Error?error.message:String(error)}`.slice(0,400));}
 return {host,dispose,errors:box.errors,logs,changed(keys){for(const key of keys)for(const fn of watchers.get(key)||[])fn(hooks.data()[key]??null);}};
}
