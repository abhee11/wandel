import {resolve,atStructure} from './locator';
import type {Locator,Workflow} from '../shared/model';
import {visibleNodeIds,lineage} from '../prototype/engine';
import {samePage} from '../shared/liveNavigation';
/** A public, no-install view of a prototype: a sanitized copy of the page, for Wandel's player to run on. It carries no scripts, entered values, links or handlers. */
export const MAX_SNAPSHOT_BYTES=6*1024*1024;
const words=['a','to','the','text','short','sample','preview','example','prototype','placeholder'];
/** Plain placeholder words of the same length, so the layout holds while the content is gone. Numbers stay numbers in shape only. */
function maskWord(word:string){
 if(/^[\d.,:%/-]+$/.test(word))return word.replace(/\d/g,'0');
 let out='';while(out.length<word.length){const left=word.length-out.length,next=words.find(item=>item.length>=left)||words.at(-1)!;out+=next.slice(0,left);}
 return /^[A-Z]/.test(word)?out[0].toUpperCase()+out.slice(1):out;
}
const maskText=(text:string)=>text.replace(/\S+/g,maskWord);
const isLocator=(value:unknown):value is Locator=>!!value&&typeof value==='object'&&'ancestorTags' in value&&'tag' in value;
function eachLocator(value:unknown,visit:(locator:Locator)=>void){
 if(!value||typeof value!=='object')return;
 if(isLocator(value))visit(value);
 for(const child of Object.values(value))eachLocator(child,visit);
}
/** With masking on, nothing read from the real page may stay in the published data: references lose their words, and copied content that matches the page is replaced. */
function scrub(value:unknown,real:Set<string>):void{
 if(!value||typeof value!=='object')return;
 const record=value as Record<string,unknown>;
 if(isLocator(value)){const locator=value as Locator;locator.name='';locator.text='';locator.previous='';locator.next='';locator.parent={...locator.parent,label:''};if(locator.popup)locator.popup={...locator.popup,label:''};if(!locator.owned&&!locator.attrs['data-testid'])locator.attrs={};}
 for(const [key,child] of Object.entries(record)){
  // A pick-one group is named by a saved reference written out as text; it only has to stay unique.
  if(key==='group'&&typeof child==='string'){let hash=5381;for(const c of child)hash=(hash*33+c.charCodeAt(0))>>>0;record[key]='group-'+hash.toString(36);}
  else if(typeof child==='string'){if(real.has(child.trim())&&!['id','kind','tag','role'].includes(key))record[key]=maskText(child);}
  else scrub(child,real);
 }
}
function collectStyles(doc:Document){
 const origin=doc.location.origin,parts:string[]=[],links:string[]=[];
 for(const sheet of [...doc.styleSheets,...(doc.adoptedStyleSheets||[])]){
  if((sheet.ownerNode as Element|null)?.closest?.('[data-dx-ignore]'))continue;
  try{parts.push([...sheet.cssRules].map(rule=>rule.cssText).join('\n').replace(/url\(\s*(["']?)\/(?!\/)/g,`url($1${origin}/`));}catch{if(sheet.href)links.push(sheet.href);}
 }
 return {css:parts.join('\n'),links};
}
function sanitize(root:Element,origin:string,mask:boolean){
 for(const node of root.querySelectorAll('script,noscript,iframe,object,embed,frame,frameset,meta,base,link,style,template,canvas,video,audio,source,[data-dx-ignore],[data-dx-editor],[data-dx-owned]'))node.remove();
 for(const el of root.querySelectorAll('*')){
  for(const attribute of [...el.attributes]){
   const name=attribute.name.toLowerCase();
   if(name.startsWith('on')||name==='srcset'||name==='srcdoc'||name==='href'||name==='data-extension-id'||name==='action'||name==='formaction'||name==='ping'||name==='style'&&/url\(\s*["']?javascript:/i.test(attribute.value))el.removeAttribute(attribute.name);
   else if(mask&&['aria-label','aria-description','title','alt','placeholder','value'].includes(name))el.setAttribute(attribute.name,'Sample');
  }
  if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement){el.removeAttribute('value');if(el instanceof HTMLTextAreaElement)el.textContent='';}
  if(el instanceof HTMLImageElement){if(mask)el.removeAttribute('src');else{const src=el.getAttribute('src');if(src&&!/^(https?:|data:image\/)/i.test(src)){try{el.setAttribute('src',new URL(src,origin).href);}catch{el.removeAttribute('src');}}}}
 }
 if(mask){const walk=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode())if(node.textContent?.trim())node.textContent=maskText(node.textContent);}
}
export type PublicSnapshot={html:string;workflow:Workflow;masked:boolean;skippedScreens:number;bytes:number;missingPages?:string[]};
/** A clean copy of one app page of a flow, kept while the person works there, so a shared link can open that page too.
 * `page` is the screen that page starts at; `stamps` maps each saved reference on that page to the stamp it carries in the copy. */
export type PageCopy={workflowId:string;page:string;url:string;title:string;html:string;stamps:Record<string,string>;at:number};
/** The screen whose app page a screen is on: its nearest screen with its own address, or the flow's first screen. */
export function pageOf(workflow:Workflow,stateId:string){return lineage(workflow,stateId).reverse().find(state=>state.liveURL)?.id||workflow.entry;}
const keyOf=(locator:Locator)=>JSON.stringify(locator);
/** Stamps the elements the given screens' changes point at, then copies the page. Call with the prototype's own changes off. */
function stampAndCopy(doc:Document,states:Workflow['states'],owned:Map<string,HTMLElement>,mask:boolean,title:string){
 const stamped=new Map<HTMLElement,string|null>(),stamps=new Map<Locator,string>();let count=0;
 eachLocator(states,locator=>{
  if(locator.owned)return;
  const node=resolve(locator,doc.body,owned)||atStructure(locator,doc.body);if(!node)return;
  let id=node.dataset.dxStamp;if(!id){id='dxs'+(++count);stamped.set(node,node.getAttribute('data-testid'));node.dataset.dxStamp=id;node.setAttribute('data-testid',id);}
  stamps.set(locator,id);
 });
 try{return {html:copyDocument(doc,mask,title),stamps};}
 finally{for(const [node,previous] of stamped){delete node.dataset.dxStamp;if(previous===null)node.removeAttribute('data-testid');else node.setAttribute('data-testid',previous);}}
}
function copyDocument(doc:Document,mask:boolean,title:string){
 const {css,links}=collectStyles(doc),copy=doc.documentElement.cloneNode(true) as HTMLElement;
 sanitize(copy,doc.location.origin,mask);
 for(const node of copy.querySelectorAll('[data-dx-stamp]'))node.removeAttribute('data-dx-stamp');
 const head=copy.querySelector('head')||copy.insertBefore(doc.createElement('head'),copy.firstChild);
 const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');head.prepend(charset);
 // Phones lay out a page without a viewport setting at desktop width and shrink it, so the page's own setting is kept.
 const viewport=doc.querySelector('meta[name="viewport"]')?.getAttribute('content')||'';
 if(/^[\w\s=,.-]{1,200}$/.test(viewport)){const meta=doc.createElement('meta');meta.setAttribute('name','viewport');meta.setAttribute('content',viewport);charset.after(meta);}
 for(const href of links){const link=doc.createElement('link');link.rel='stylesheet';link.href=href;head.append(link);}
 const style=doc.createElement('style');style.textContent=css;head.append(style);
 const name=head.querySelector('title')||head.appendChild(doc.createElement('title'));name.textContent=title;
 return '<!doctype html>'+copy.outerHTML;
}
/** A copy of the page the person is on, for the screens on it. It keeps real content; masking happens when it is shared. */
export function capturePage(doc:Document,workflow:Workflow,owned:Map<string,HTMLElement>,stateId:string,url:string):PageCopy{
 const page=pageOf(workflow,stateId),states=workflow.states.filter(state=>pageOf(workflow,state.id)===page);
 const {html,stamps}=stampAndCopy(doc,structuredClone(states),owned,false,workflow.name);
 const keyed:Record<string,string>={};for(const [locator,id] of stamps)keyed[keyOf(locator)]=id;
 return {workflowId:workflow.id,page,url,title:workflow.states.find(state=>state.id===page)?.title||doc.title,html,stamps:keyed,at:Date.now()};
}
/** One recorded state of a part of the page, as an inert template the player swaps in. Masked here when the link is. */
function nativeTemplate(doc:Document,variant:NativeVariant,mask:boolean,real:Set<string>){
 const template=doc.createElement('template');template.dataset.wandelNative='';template.dataset.region=variant.region;template.dataset.control=variant.control;
 const holder=doc.createElement('div');holder.innerHTML=variant.html;
 if(mask){const walk=doc.createTreeWalker(holder,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode()){const text=node.textContent?.trim();if(text)real.add(text);}sanitize(holder,doc.location.origin,true);}
 template.content.append(...holder.childNodes);return template.outerHTML;
}
/** A state the app opens in place, as an inert template holding the page's body in that state. Masked here when the link is. */
function openedTemplate(doc:Document,state:OpenedState,mask:boolean,real:Set<string>){
 const template=doc.createElement('template');template.dataset.wandelOpen='';template.dataset.opener=state.opener;if(state.closer)template.dataset.closer=state.closer;
 const holder=doc.createElement('div');holder.innerHTML=state.html;
 if(mask){const walk=doc.createTreeWalker(holder,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode()){const text=node.textContent?.trim();if(text)real.add(text);}sanitize(holder,doc.location.origin,true);}
 template.content.append(...holder.childNodes);return template.outerHTML;
}
/** Another page's copy as a template the player can swap in: its styles, its body and the body's classes. Masked here when the link is. */
function pageTemplate(doc:Document,copy:PageCopy,mask:boolean,real:Set<string>){
 const parsed=new DOMParser().parseFromString(copy.html,'text/html');
 if(mask){const walk=parsed.createTreeWalker(parsed.body,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode()){const text=node.textContent?.trim();if(text)real.add(text);}sanitize(parsed.documentElement,new URL(copy.url).origin,true);}
 const template=doc.createElement('template');template.dataset.wandelPage=copy.page;template.dataset.url=copy.url;template.dataset.bodyClass=parsed.body.className.slice(0,500);
 for(const node of parsed.head.querySelectorAll('style,link[rel=stylesheet]'))template.content.append(doc.importNode(node,true));
 const body=doc.createElement('div');body.dataset.wandelBody='';body.innerHTML=parsed.body.innerHTML;template.content.append(body);
 return template.outerHTML;
}
/** Call with the prototype's own changes off, so the copy is the page they apply to. */
/** The flow as seen from the page it is shared from. A link always starts on its flow's first screen, but the page copy is
 * the page the person is on; when that is another real page of the app (another activity), the link starts there instead,
 * with that page's screens. Otherwise the first screen's edits found nothing to land on and the link showed the page unchanged. */
export function fromPage(workflow:Workflow,pageURL:string,stateId?:string):Workflow{
 const byId=new Map(workflow.states.map(state=>[state.id,state]));
 let root:string|undefined;
 for(let id=stateId;id;id=byId.get(id)?.parent||undefined)if(byId.get(id)?.liveURL===pageURL){root=id;break;}
 root??=workflow.states.find(state=>state.liveURL===pageURL)?.id;
 if(!root||root===workflow.entry)return workflow;
 const kept=new Set([root]);let grew=true;
 while(grew){grew=false;for(const state of workflow.states)if(state.parent&&kept.has(state.parent)&&!kept.has(state.id)){kept.add(state.id);grew=true;}}
 const page=new URL(pageURL);
 const next:Workflow={...structuredClone(workflow),entry:root,route:page.pathname+page.search+page.hash,states:structuredClone(workflow.states.filter(state=>kept.has(state.id))),edges:[]};
 next.states.find(state=>state.id===root)!.parent=null;
 next.edges=structuredClone(workflow.edges.filter(edge=>kept.has(edge.from)&&kept.has(edge.to)&&(!edge.otherwise||kept.has(edge.otherwise))&&visibleNodeIds(next,edge.from).has(edge.source)));
 return next;
}
/** One state of a part of the page that the app's own code switches, such as a slider's selected item: clicking `control` shows `html` in place of `region`. */
export type NativeVariant={region:string;control:string;html:string};
const NATIVE_CONTROLS='button,[role=tab],[role=option],[role=radio],[role=switch],[aria-selected],[aria-pressed],[aria-expanded]';
// Clicked for real on the live page, so anything that could send, change or open something elsewhere is left alone.
const RISKY=/delete|remove|send|submit|save|pay|publish|sign.?(in|out)|log.?(in|out)|upload|share|invite|archive|record|start|stop|play|pause|download|copy|print|close|cancel|edit|new|add|create|reflect|join|leave|buy|book|menu|more/i;
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
/** A frozen copy has none of the app's code, so a card whose own buttons switch what it shows (a slider, tabs, an accordion) would not respond.
 * Before sharing, each such button inside the parts this page's changes touch is clicked once on the live page and the result recorded;
 * the page is then put back as it was. Call with the prototype's own changes off. The stamps it leaves stay until `cleanup`. */
/** A state of the page that the app opens in place when something is clicked (My Feedback opening its details), with the prototype's changes inside it.
 * Clicking `opener` shows `html` as the page's body; `closer`, when the app had one, or Escape goes back. */
export type OpenedState={opener:string;closer?:string;html:string};
const CLOSERS=/^(close|back|done|collapse|hide|×|✕|x)$|\b(close|go back|collapse)\b/i;
export async function captureNative(doc:Document,workflow:Workflow,owned:Map<string,HTMLElement>,stateId:string,settle=350,wait=2500):Promise<{variants:NativeVariant[];opened:OpenedState[];stamps:Record<string,string>;cleanup:()=>void}>{
 const page=pageOf(workflow,stateId),marked=new Map<HTMLElement,string|null>();let count=0;
 const mark=(node:HTMLElement,id:string,stamp=false)=>{if(!marked.has(node))marked.set(node,node.getAttribute('data-testid'));node.setAttribute('data-testid',id);if(stamp)node.dataset.dxStamp=id;};
 const cleanup=()=>{for(const [node,previous] of marked){delete node.dataset.dxStamp;if(previous===null)node.removeAttribute('data-testid');else node.setAttribute('data-testid',previous);}marked.clear();};
 // The elements this page's changes point at keep one stamp in every recorded state, so the changes land in each.
 const locators:[Locator,string][]=[];
 eachLocator(workflow.states.filter(state=>pageOf(workflow,state.id)===page),locator=>{if(!locator.owned)locators.push([locator,'dxo'+(++count)]);});
 const restamp=()=>{for(const [locator,id] of locators){const node=resolve(locator,doc.body,owned);if(node&&node.dataset.dxStamp!==id&&!node.dataset.dxStamp)mark(node,id,true);}};
 const missing=()=>locators.filter(([locator])=>!resolve(locator,doc.body,owned)).length;
 const name=(el:Element)=>(el.getAttribute('aria-label')||el.getAttribute('title')||el.textContent||'').trim().slice(0,200);
 const variants:NativeVariant[]=[];let clicks=0,regionCount=0;const done=new Set<HTMLElement>();
 const controlsIn=(region:HTMLElement)=>[...region.querySelectorAll<HTMLElement>(NATIVE_CONTROLS)].filter(el=>!el.closest('a[href],form,[data-dx-ignore],[data-dx-owned],[data-dx-editor]')&&!el.matches('[disabled],[type=submit],[aria-haspopup=dialog],[aria-haspopup=menu],[aria-haspopup=listbox],[aria-haspopup=true]')&&!RISKY.test(name(el))).slice(0,8);
 /** Records the switches inside the parts the changes touch that are on screen now. */
 const switches=async()=>{
  restamp();const regions:HTMLElement[]=[],anchors=new Map<HTMLElement,Locator>();const REGION='article,section,[role=region],[role=tabpanel]';
  for(const [locator] of locators){const node=resolve(locator,doc.body,owned),region=node?.closest<HTMLElement>(REGION);if(region&&region!==doc.body&&!done.has(region)&&!regions.some(r=>r===region||r.contains(region))&&region.getElementsByTagName('*').length<=1500){for(let i=regions.length-1;i>=0;i--)if(region.contains(regions[i]))regions.splice(i,1);regions.push(region);anchors.set(region,locator);}}
  for(const start of regions){
   done.add(start);const index=regionCount++;
   let region:HTMLElement=start;const regionId=region.getAttribute('data-testid')||'dxr'+index;mark(region,regionId);
   const controls=controlsIn(region);if(controls.length<2&&!controls.some(el=>el.hasAttribute('aria-expanded')))continue;
   const ids=controls.map((el,i)=>el.getAttribute('data-testid')||`dxn${index}-${i}`);
   // An app that draws the part anew replaces it: it is found again through the changed element inside it.
   const anchor=anchors.get(start);
   const find=()=>region.isConnected?region:doc.querySelector<HTMLElement>(`[data-testid="${regionId}"]`)||(anchor?resolve(anchor,doc.body,owned)?.closest<HTMLElement>(REGION):null)||null;
   const stampControls=(root:HTMLElement)=>controlsIn(root).forEach((el,i)=>{if(ids[i])mark(el,ids[i]);});
   const mine:NativeVariant[]=[];
   const record=(root:HTMLElement,control:string)=>{restamp();stampControls(root);mark(root,regionId);const copy=root.cloneNode(true) as HTMLElement;sanitize(copy,doc.location.origin,false);for(const node of [copy,...copy.querySelectorAll('[data-dx-stamp]')])node.removeAttribute('data-dx-stamp');mine.push({region:regionId,control,html:copy.outerHTML});};
   stampControls(region);
   const chosen=controls.findIndex(el=>['aria-selected','aria-pressed','aria-current'].some(attr=>el.getAttribute(attr)==='true'));
   if(chosen>=0)record(region,ids[chosen]);
   let changed=false;
   for(let i=0;i<ids.length&&clicks<16;i++){
    const control=controlsIn(region)[i];if(!control||i===chosen)continue;
    const before=region.innerHTML;control.click();clicks++;await pause(settle);
    const now=find();if(!now)break;region=now;
    if(region.innerHTML===before){if(control.hasAttribute('aria-expanded')){control.click();await pause(settle);}else if(chosen<0)record(region,ids[i]);continue;}
    changed=true;record(region,ids[i]);
    // A toggle is closed again, so each recorded state starts from the page as it was.
    if(control.hasAttribute('aria-expanded')){controlsIn(region)[i]?.click();await pause(settle);region=find()||region;}
   }
   // Put the part back the way it was found; the app may have drawn it anew, so it is stamped again.
   if(changed&&chosen>=0){controlsIn(region)[chosen]?.click();await pause(settle);region=find()||region;}
   mark(region,regionId);stampControls(region);
   if(changed)variants.push(...mine);
  }
  restamp();
 };
 await switches();
 // Changes made inside something the app opens in place (a card that opens its details) have nothing to land on until it is open.
 // Clickable things on the page are tried one at a time until those changes appear; that state is recorded and the page put back.
 const opened:OpenedState[]=[];
 const until=async(test:()=>boolean)=>{for(let t=0;t<wait;t+=150){if(test())return true;await pause(150);}return test();};
 const closed=missing();
 if(closed){
  const url=location.href;
  const pointer=(el:HTMLElement)=>{try{return getComputedStyle(el).cursor==='pointer';}catch{return false;}};
  const candidates=()=>[...doc.body.querySelectorAll<HTMLElement>('[role=button],button,[tabindex],article,section,li,div')].filter(el=>!el.closest('a[href],form,[data-dx-ignore],[data-dx-owned],[data-dx-editor],[role=dialog]')&&!el.matches('[disabled],[type=submit],[aria-haspopup]')&&name(el)&&!RISKY.test(name(el))&&(el.matches('[role=button],button,[tabindex]')||pointer(el))&&(!el.parentElement||!pointer(el.parentElement)||el.matches('button,[role=button]')))
   // Larger targets first: a whole card before the small buttons inside other cards.
   .map(el=>({el,area:el.getBoundingClientRect().width*el.getBoundingClientRect().height})).sort((a,b)=>b.area-a.area).map(c=>c.el);
  const closeControl=()=>[...doc.body.querySelectorAll<HTMLElement>('button,[role=button]')].find(el=>CLOSERS.test(name(el))&&!el.closest('[data-dx-ignore]'));
  /** Back to the page as it was: the app's own close control, then Escape, then the opener again, then the browser's Back. Says whether it worked, and which control did it. */
  const undo=async(candidate:HTMLElement,back:()=>boolean,close?:HTMLElement):Promise<{ok:boolean;closed?:boolean}>=>{
   if(back())return {ok:true};
   if(close?.isConnected){close.click();if(await until(back))return {ok:true,closed:true};}
   (doc.activeElement||doc.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));if(await until(back))return {ok:true};
   if(candidate.isConnected){candidate.click();if(await until(back))return {ok:true};}
   if(location.href!==url){history.back();if(await until(back))return {ok:true};}
   return {ok:false};
  };
  // The app may draw the page anew after each try, so candidates are found again each time and told apart by what they say.
  const tried=new Set<string>();const key=(el:HTMLElement)=>el.tagName+'|'+name(el).slice(0,120);
  const deadline=Date.now()+60000;
  for(let k=0;k<10&&missing()&&Date.now()<deadline;k++){
   const candidate=candidates().find(el=>!tried.has(key(el)));if(!candidate)break;const candidateKey=key(candidate);tried.add(candidateKey);
   const id=candidate.getAttribute('data-testid')||'dxp'+k;mark(candidate,id);
   const before=missing(),bodyBefore=doc.body.innerHTML;candidate.click();clicks++;
   if(await until(()=>missing()<before)){
    await pause(settle);await switches();restamp();
    const close=closeControl(),closeId=close?close.getAttribute('data-testid')||'dxc'+k:'';if(close)mark(close,closeId);
    const copy=doc.body.cloneNode(true) as HTMLElement;sanitize(copy,doc.location.origin,false);for(const node of copy.querySelectorAll('[data-dx-stamp]'))node.removeAttribute('data-dx-stamp');
    const result=await undo(candidate,()=>missing()>=before,close);
    opened.push({opener:id,...(result.closed?{closer:closeId}:{}),html:copy.innerHTML});
    if(!result.ok)break;
    // The page put back may be a fresh drawing: the opener in it gets the same stamp, so the link knows what to click.
    const again=candidate.isConnected?candidate:candidates().find(el=>key(el)===candidateKey);if(again)mark(again,id);
    restamp();
   }else{
    // Nothing we need appeared: undo whatever the click opened, and stop if the page can't be put back.
    await pause(settle);
    const plain=(html:string)=>html.replace(/ data-(testid|dx-stamp)="[^"]*"/g,''),same=()=>plain(doc.body.innerHTML)===plain(bodyBefore);
    if(!(await undo(candidate,same,closeControl())).ok)break;
   }
  }
 }
 restamp();
 // Each change's stamp, for the link to find its element in the recorded states, even where it isn't on the page as shared.
 const stamps:Record<string,string>={};for(const [locator,id] of locators)stamps[keyOf(locator)]=id;
 return {variants,opened,stamps,cleanup};
}
export function publicSnapshot(doc:Document,workflow:Workflow,owned:Map<string,HTMLElement>,mask:boolean,pageURL:string,stateId?:string,copies:PageCopy[]=[],native:NativeVariant[]=[],opened:OpenedState[]=[],recorded:Record<string,string>={}):PublicSnapshot{
 const published=structuredClone(fromPage(workflow,pageURL,stateId)),here=published.entry;
 // Screens on other app pages open from the copies kept of those pages; this page is copied now.
 const pages=new Map(copies.filter(copy=>copy.workflowId===workflow.id&&copy.page!==here&&published.states.some(state=>state.id===copy.page)&&!samePage(copy.url,pageURL)).map(copy=>[copy.page,copy]));
 const onPage=(page:string)=>published.states.filter(state=>pageOf(published,state.id)===page);
 // References are rewritten to stamped identities, so edits still land when the page's words are masked.
 for(const [page,copy] of pages)eachLocator(onPage(page),locator=>{const id=copy.stamps[keyOf(locator)];if(id&&!locator.owned)locator.attrs={'data-testid':id};});
 // A frozen copy has no app behind it and its words may be masked, so a condition on page text is settled now: it always applies, or it never does. The words themselves stay out of the link.
 const pageText=(doc.body.textContent||'').toLowerCase();
 for(const state of published.states)state.operations=state.operations.filter(op=>{if(op.kind!=='behavior'||!op.when?.text)return true;const holds=pageText.includes(op.when.text.toLowerCase())===op.when.present;delete op.when;return holds;});
 // A viewer needs neither the conversation that built this nor pictures of the real screens.
 delete published.assistantMemory;delete published.projectContext;for(const state of published.states)delete state.screen;
 // Stamps go on before masking, which takes the words that find each element out of the link.
 // Recorded stamps first, from before this page's copy rewrites anything; the copy's own stamps then win where they exist.
 if(opened.length||native.length)eachLocator(onPage(here),locator=>{const id=recorded[keyOf(locator)];if(id&&!locator.owned)locator.attrs={...locator.attrs,'data-testid':id};});
 const {html:main,stamps}=stampAndCopy(doc,onPage(here),owned,mask,workflow.name);
 for(const [locator,id] of stamps)locator.attrs={'data-testid':id};
 if(opened.length||native.length)eachLocator(onPage(here),locator=>{if(!locator.owned&&locator.attrs['data-testid']?.startsWith('dxo'))locator.attrs={'data-testid':locator.attrs['data-testid']};});
 const real=new Set<string>();
 if(mask){const walk=doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT);for(let node=walk.nextNode();node;node=walk.nextNode()){const text=node.textContent?.trim();if(text&&!node.parentElement?.closest('[data-dx-ignore],[data-dx-owned],script,style'))real.add(text);}}
 // Other pages go in as inert templates, as many as fit; a page that doesn't fit is left out like one never copied.
 const encoder=new TextEncoder(),limit=MAX_SNAPSHOT_BYTES-JSON.stringify(published).length;let html=main,bytes=encoder.encode(main).length;const included=new Set<string>(),extra:string[]=[];
 if(bytes>limit)throw new Error('This page is too large to publish. Hide large sections first.');
 for(const [page,copy] of pages){const part=pageTemplate(doc,copy,mask,real),size=encoder.encode(part).length;if(bytes+size>limit)continue;extra.push(part);bytes+=size;included.add(page);}
 for(const state of opened){const part=openedTemplate(doc,state,mask,real),size=encoder.encode(part).length;if(bytes+size>limit)continue;extra.push(part);bytes+=size;}
 for(const variant of native){const part=nativeTemplate(doc,variant,mask,real),size=encoder.encode(part).length;if(bytes+size>limit)continue;extra.push(part);bytes+=size;}
 if(extra.length){const at=html.toLowerCase().lastIndexOf('</body>');html=at<0?html+extra.join(''):html.slice(0,at)+extra.join('')+html.slice(at);}
 if(mask){
  // Copied elements keep only the words chosen for them; anything else was read from the page, even if it isn't on screen now.
  for(const state of published.states)for(const op of state.operations)if(op.kind==='insert'&&op.node.copy)for(const part of op.node.copy)if(part.tag==='#text'&&part.text&&part.text.trim()!==op.node.text.trim())part.text=maskText(part.text);
  for(const state of published.states)scrub(state,real);
 }
 bytes+=JSON.stringify(published).length;
 // Screens on other pages that have no copy can't open in the link: those left out, and those still listed.
 const missing=published.states.filter(state=>state.liveURL&&!samePage(state.liveURL,pageURL)&&!included.has(state.id));
 const skippedScreens=workflow.states.length-published.states.length+missing.length;
 return {html,workflow:published,masked:mask,skippedScreens,bytes,missingPages:missing.map(state=>state.title)};
}
