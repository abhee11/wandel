import {Session} from '../content/session';
import {Repository,type StorageAdapter} from '../storage/store';
import {RecordSchema,type Workflow} from '../shared/model';
import {samePage,type LiveContext,type LiveNavigation} from '../shared/liveNavigation';
/** Runs a published prototype on its frozen page, with no extension and no account. Storage lives in memory: the page's sandbox has none, and nothing here is saved. */
class MemoryStorage implements StorageAdapter{
 private values=new Map<string,unknown>();
 async read(key:string){return this.values.get(key);}
 async write(key:string,value:unknown){this.values.set(key,value);}
 async remove(key:string){this.values.delete(key);}
 async keys(){return [...this.values.keys()];}
}
type Page={url:string;styles:Node[];body:string;bodyClass:string};
/** The other app pages the link carries, read once and taken out of the page so they stay inert until opened. */
function readPages():Map<string,Page>{
 const pages=new Map<string,Page>();
 for(const template of [...document.querySelectorAll<HTMLTemplateElement>('template[data-wandel-page]')]){
  const url=template.dataset.url||'',body=template.content.querySelector('[data-wandel-body]');template.remove();if(!url||!body)continue;
  pages.set(url,{url,styles:[...template.content.querySelectorAll('style,link[rel=stylesheet]')].map(node=>node.cloneNode(true)),body:body.innerHTML,bodyClass:template.dataset.bodyClass||''});
 }
 return pages;
}
/** The page that is open now, kept so the flow can come back to it. */
function currentPage(url:string):Page{return {url,styles:[...document.head.querySelectorAll('style,link[rel=stylesheet]')].map(node=>node.cloneNode(true)),body:[...document.body.childNodes].filter(node=>!(node instanceof HTMLScriptElement)).map(node=>node instanceof Element?node.outerHTML:node.textContent||'').join(''),bodyClass:document.body.className};}
function showPage(page:Page){
 for(const node of document.head.querySelectorAll('style,link[rel=stylesheet]'))node.remove();
 for(const node of page.styles)document.head.append(node.cloneNode(true));
 for(const node of [...document.body.childNodes])if(!(node instanceof HTMLScriptElement))node.remove();
 document.body.insertAdjacentHTML('afterbegin',page.body);document.body.className=page.bodyClass;window.scrollTo(0,0);
}
/** Moving to a screen on another app page opens the copy of that page the link carries, and the flow carries on there. */
class CopiedPages implements LiveNavigation{
 private context:LiveContext|null=null;
 constructor(private pages:Map<string,Page>,private open:(url:string)=>Promise<void>){}
 has(url:string){return [...this.pages.keys()].some(known=>samePage(known,url));}
 async go(url:string,context:LiveContext){
  const page=[...this.pages.values()].find(known=>samePage(known.url,url));
  if(!page)throw new Error('That screen is on another page of the app, which isn’t included in this link.');
  this.context=context;await this.open(page.url);
 }
 async read(){const context=this.context;this.context=null;return context;}
 async clear(){this.context=null;}
 keep(page:Page){if(!this.has(page.url))this.pages.set(page.url,page);}
 page(url:string){return [...this.pages.values()].find(known=>samePage(known.url,url));}
}
function bar(current:()=>Session,workflow:Workflow,pages:CopiedPages){
 const host=document.createElement('div');host.dataset.dxIgnore='true';host.style.cssText='position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483646;';
 const shadow=host.attachShadow({mode:'open'}),box=document.createElement('nav');box.setAttribute('aria-label','Prototype screens');
 box.style.cssText='display:flex;align-items:center;gap:6px;max-width:calc(100vw - 32px);overflow-x:auto;padding:6px 8px;border-radius:12px;background:#1e1b2e;color:#fff;font:13px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px #0005;white-space:nowrap;';
 const label=document.createElement('span');label.textContent='Prototype preview';label.style.cssText='padding:0 8px;font-weight:600;';box.append(label);
 const screens=workflow.states.filter(state=>!state.liveURL||state.id===workflow.entry||pages.has(state.liveURL));
 const paint=()=>{const now=current().snapshot().stateId;for(const button of box.querySelectorAll('button'))button.style.background=button.dataset.id===now?'#6d5ae6':'transparent';};
 if(screens.length>1)for(const state of screens){const button=document.createElement('button');button.type='button';button.dataset.id=state.id;button.textContent=state.id===workflow.entry?'Original':state.title;button.style.cssText='padding:6px 10px;border:0;border-radius:8px;color:#fff;font:inherit;cursor:pointer;';button.onclick=()=>{void current().dispatch({type:'state',id:state.id}).catch(()=>{/* A screen that cannot open keeps the current one. */});};box.append(button);}
 shadow.append(box);document.documentElement.append(host);
 return paint;
}
/** Parts of the page the app's own code switched (a slider's items, tabs), recorded before sharing: a click on one of those controls shows its recorded state. */
function nativeSwitches(){
 const states=new Map<string,{region:string;html:string}>();
 for(const template of [...document.querySelectorAll<HTMLTemplateElement>('template[data-wandel-native]')]){
  const region=template.dataset.region||'',control=template.dataset.control||'';template.remove();if(!region||!control)continue;
  const holder=document.createElement('div');holder.append(template.content.cloneNode(true));states.set(control,{region,html:holder.innerHTML});
 }
 // One listener per page: a later call (another app page opened) replaces the earlier one.
 const scope=window as unknown as {wandelNative?:AbortController};scope.wandelNative?.abort();if(!states.size)return;
 const stop=new AbortController();scope.wandelNative=stop;
 document.addEventListener('click',event=>{
  for(let node=event.target instanceof Element?event.target:null;node;node=node.parentElement){
   const id=node.getAttribute('data-testid'),state=id?states.get(id):undefined;if(!state)continue;
   const region=[...document.querySelectorAll('[data-testid]')].find(el=>el.getAttribute('data-testid')===state.region);if(!region||!region.contains(node))return;
   const holder=document.createElement('div');holder.innerHTML=state.html;const next=holder.firstElementChild;if(next)region.replaceWith(next);
   event.preventDefault();return;
  }
 },{capture:true,signal:stop.signal});
}
/** States the app opened in place (a card opening its details), recorded before sharing: a click on the opener shows that state, and its close control or Escape goes back. */
function openedStates(){
 const states=new Map<string,{html:string;closer?:string}>();
 for(const template of [...document.querySelectorAll<HTMLTemplateElement>('template[data-wandel-open]')]){
  const opener=template.dataset.opener||'';template.remove();if(!opener)continue;
  const holder=document.createElement('div');holder.append(template.content.cloneNode(true));states.set(opener,{html:holder.innerHTML,...(template.dataset.closer?{closer:template.dataset.closer}:{})});
 }
 if(!states.size)return;
 const body=()=>[...document.body.childNodes].filter(node=>!(node instanceof HTMLScriptElement));
 // The page as shared, before the prototype's changes are drawn on it; they are drawn again when it comes back.
 const clean=body().map(n=>n instanceof Element?n.outerHTML:n.textContent||'').join('');let open=false,closer:string|undefined;
 const show=(html:string)=>{for(const node of body())node.remove();document.body.insertAdjacentHTML('afterbegin',html);window.scrollTo?.(0,0);};
 const back=()=>{if(!open)return;show(clean);open=false;closer=undefined;};
 document.addEventListener('click',event=>{
  // While a recorded state is open, its own close control goes back, even after a switch inside it redrew that control.
  const button=event.target instanceof Element?event.target.closest('button,[role=button]'):null;
  if(open&&button&&/^(close|back|done|collapse|hide|×|✕|x)$|\b(close|go back|collapse)\b/i.test((button.getAttribute('aria-label')||button.textContent||'').trim())){event.preventDefault();back();return;}
  for(let node=event.target instanceof Element?event.target:null;node;node=node.parentElement){
   const id=node.getAttribute('data-testid');if(!id)continue;
   if(open&&id===closer){event.preventDefault();back();return;}
   const state=states.get(id);if(!state)continue;
   open=true;closer=state.closer;show(state.html);event.preventDefault();return;
  }
 },true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape')back();},true);
}
async function start(){
 const source=document.getElementById('wandel-public');if(!source)return;
 const record=RecordSchema.parse({draft:JSON.parse(source.textContent||'null'),enabled:true,currentVersion:0,versions:[]});source.remove();
 const workflow=record.draft,repository=new Repository(new MemoryStorage()),first=workflow.origin+workflow.route;await repository.put(record);
 const known=readPages();let session:Session,paint=()=>{};
 const pages:CopiedPages=new CopiedPages(known,async url=>{
  // The page being left is kept as it was first shown, so coming back opens it clean.
  pages.keep(here);session.destroy();showPage(pages.page(url)!);here=pages.page(url)!;nativeSwitches();
  session=new Session(document.body,repository,new URL(url),{viewer:true,liveNavigation:pages});await session.init();session.subscribe(()=>paint());paint();
 });
 nativeSwitches();openedStates();let here=currentPage(first);
 session=new Session(document.body,repository,new URL(first),{viewer:true,liveNavigation:pages});
 await session.init();await session.dispatch({type:'loadRecord',record});await session.dispatch({type:'replay'});
 paint=bar(()=>session,workflow,pages);session.subscribe(()=>paint());paint();
}
void start();
