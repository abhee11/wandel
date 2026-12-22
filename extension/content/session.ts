import {Behaviors} from './behavior';
import {journey} from './journey';
import {holdCopy,clearCopy} from './tabClipboard';
import {showSharedNotice,clearSharedNotice,signInPage,sharedLeftKey} from './sharedNotice';
import type {SharedWait} from '../shared/liveNavigation';
import {collectEvidence} from './designEvidence';
import {sharedValues,onSharedValues,publishShared} from './sharedValues';
import {AssistantMemorySchema} from '../shared/assistantMemory';
import {watchNextClick,watched,clearWatched} from './watch';
import {captureScreen,type CaptureRect} from './screenCapture';
import {compareScreens} from './comparison';
import {copyPlacement} from './copyPlacement';
import {rolledBackPreview,keptPreview} from '../assistant/applyVerified';
import {AssistantController} from '../assistant/controller';
import {inScope} from '../assistant/dom';
import {beneathCover} from './cover';
import {stateURL,sameApplicationURL,samePage,type LiveNavigation,type LiveContext,type PausedWorkflow} from '../shared/liveNavigation';
import {isTextEntry,shortcutKey} from '../shared/keyboard';
import {fieldFor,eventsFor,conditionPasses} from './connections';
import {choicePlan} from '../ai/choicePlan';
import {captureDesign,nativeOperations,inferDestination,readStyle,inspectLayout} from './nativeDesign';
import {nativeChoices} from './nativeChoices';
import {advancedTarget,isSettingsRequest} from './settingsFeature';
import {chooseLayout} from './layouts';
import {freeBuild,assistantEnabled} from '../shared/build';
import {sectionOperations} from '../ai/section';
import {sectionTarget} from './selection';
import {findDrop,floats,type Drop} from './dropTarget';
import {screenDataKeys} from './blockData';
import {publicSnapshot,capturePage,captureNative,pageOf,type PageCopy} from './publicSnapshot';
const behindModal=['pointerdown','mousedown','pointerup','mouseup','click'];
/** The parts of a press before its click: the app reacts to these too (menus pick an item on pointerup, cards fold on mousedown). */
const pressEvents=['pointerdown','mousedown','pointerup','mouseup','touchstart','touchend'];
const staleTabMessage='This prototype changed in another tab. Reload this tab to continue. Changes made here since then were not saved.';
import {compileFlow,buttonTheme} from '../ai/flow';
import {BatchSchema} from '../ai/planSchema';
import {duplicateIntent} from '../ai/duplicateIntent';
import {copyWithHeading} from './duplicateHeading';
import { captureCopy } from './duplicate';
import { ProjectContextSchema, VisitedScreenSchema, ConnectionSpecSchema, RecordSchema, OperationSchema, StyleSchema, clone, routeOf, uid, type Workflow, type Selection, type Snapshot, type Command, type SavedRecord, type CopyNode, type ConnectionEvent,type ConnectionWorkspace } from '../shared/model';
import { renderLineage } from '../prototype/engine';
import { createWorkflow, addOperation, addChild, addCapturedScreen, addLiveScreen, transition, History, validateWorkflow } from '../prototype/engine';
import { operationFromPlan } from '../ai/planner';
import { promptOperations } from '../ai/batch';
import { Repository } from '../storage/store';
import { PageEditor } from './pageEditor';
import { editableText } from './text';
import { textAlignment } from './textAlignment';
import { Renderer } from './renderer';
import {pageForAI,componentOperation,componentsOn,withComponent,runChecks,checkGroup,groupAround,whatAppShows,explore,risky,type AppShows} from './codeMode';
import type {CodeOperation} from './codeMode';
import { describe, resolve, stableLocator } from './locator';
export class Session {
  private destroyed=false;
  private assistant:AssistantController|undefined;
  workflow:Workflow; stateId:string; selected:Selection|null=null; picking=false; dragging=false; replay=false; enabled=true; dirty=false;
  connectionWorkspace:ConnectionWorkspace|null=null;
  get connectionViewport(){return this.options.connectionViewport?.()||{width:innerWidth,height:innerHeight};}
  get externalConnections(){return !!this.options.externalConnections;}
  publishConnection(view:ConnectionWorkspace|null){this.connectionWorkspace=view;this.emit();}
  openConnectionPanel(){try{const request=this.options.requestConnections?.();if(request)void request.catch(()=>this.pageEditor.notify('Click the Wandel extension icon to open Connections in the right panel.'));}catch{this.pageEditor.notify('Click the Wandel extension icon to open Connections in the right panel.');}}
  private seenViews=new Set<string>();
  private replayData:Record<string,string>={};
  private replayHistory:Record<string,string>[]=[];
  private defaults(){return {...Object.fromEntries((this.workflow.variables||[]).map(v=>[v.key,v.value])),...sharedValues()};}
  /** A shared value changed in another tab, so this page follows it. */
  private stopShared=onSharedValues(()=>{Object.assign(this.replayData,sharedValues());if(this.projectionActive)this.renderer.updateData(this.replayData);});
  private authoring=false;
  private interacting=false;
  private previewOriginal=false;
  private closeComparison:(()=>void)|undefined;
  private panelMinimized=false;
  private restoringPanel=false;
  /** Whether the page is already showing the prototype. Closing the panel switches it off, so a live session alone doesn't mean it's running. */
  panelAttached(){if(this.sharedWaiting||this.liveSession&&this.projectionActive)return true;if(!this.panelMinimized&&!this.restoringPanel)return false;this.restoringPanel=false;this.panelMinimized=false;this.emit();return true;}
  private styleClipboard:{selection:Selection;style:CopyNode['style']}|null=null;
  private projectionActive=false;
  private resizeHeld=false;
  private selectionOutline=document.createElement('div');
  private selectionElement:HTMLElement|null=null;
  private selectionFrame:number|undefined;
  /** The elements of the page last shown to the AI in code mode, by the data-w number it saw. */
  private codeRefs=new Map<string,HTMLElement>();
  /** Where the page was scrolled before exploring or a walk moved it. */
  private codeScroll:{el:Element;top:number;left:number}[]=[];
  /** The last component that passed, its checks and which of their clicks to photograph; a walk goes through them again. */
  private codeTried:{id:string;checks:string;shots:string[]}|null=null;
  /** What each attempt of this request placed, by its token, so the best one can come back exactly as it was. */
  private codePlaced=new Map<string,CodeOperation>();
  /** A walk under way, held at a click while the panel takes a picture. */
  private walk:{next():Promise<string|null>;stop():Promise<void>}|null=null;
  private assistantCheckpoint:{token:string;before:Workflow;stateId:string;dirty:boolean;past:History['past'];future:History['future'];after:string}|null=null;
  history=new History(); visits:string[]=[]; unresolved:string[]=[]; library:SavedRecord[]=[];
  private loadedRecord:SavedRecord|null=null;
  get record(){return this.loadedRecord;}
  // A record read or saved as a whole replaces what this tab last knew about storage.
  set record(value:SavedRecord|null){this.loadedRecord=value;this.savedStamp=null;}
  /** The version this tab last wrote, so a save can tell when another tab has written since. */
  private savedStamp:{id:string;updatedAt:string}|null=null;
  private staleTab=false;private staleBanner:HTMLElement|null=null;
  private pageEditor:PageEditor;
  private historyGroup:string|undefined;
  private closeLayouts:(()=>void)|undefined;
  renderer:Renderer; private observer:MutationObserver; private timer:ReturnType<typeof setTimeout>|undefined;
  private draftTimer:ReturnType<typeof setTimeout>|undefined;
  private draftPending=false;
  private dropMark:HTMLElement;
  private listeners=new Set<(s:Snapshot)=>void>(); private outline:HTMLElement; private queue:Promise<unknown>=Promise.resolve();
  constructor(public root:HTMLElement,public repository:Repository,public url:URL, private options:{ historyStore?:{read(id:string):Promise<unknown>;write(id:string,value:unknown):Promise<void>};assistantEnabled?:boolean;liveNavigation?:LiveNavigation;connectionViewport?:()=>{width:number;height:number};externalConnections?:boolean;requestConnections?:()=>void|Promise<void>;directSelection?:boolean;requestSectionChat?:(rect:DOMRect,label:string)=>void;requestSave?:()=>void;viewer?:boolean;pageCopies?:{write(copy:PageCopy):Promise<void>;read(workflowId:string):Promise<PageCopy[]>};requestSignIn?:()=>Promise<void>;requestClose?:()=>Promise<void>;requestPlan?:(prompt:string,selection:Selection)=>Promise<unknown> } = {}) {
    this.projectionActive=!!options.directSelection;this.workflow=createWorkflow(url);this.stateId=this.workflow.entry;
    this.renderer=new Renderer(root,id=>this.click(id),id=>{if(this.runningConnections)this.click(id);else{const node=this.renderer.owned.get(id);if(node)this.select(node);}});
    this.renderer.onDataSet=()=>{if(this.runningConnections)publishShared(this.replayData);};this.renderer.afterTakeover=el=>this.closeHostMenu(el);
    this.renderer.onReveal=issues=>this.revealed(issues);
    document.addEventListener('visibilitychange',this.checkStale);window.addEventListener('focus',this.checkStale);
    for(const type of behindModal)window.addEventListener(type,this.modalGuard,true);
    this.dropMark=document.createElement('div');this.dropMark.dataset.dxIgnore='true';this.dropMark.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;display:none;box-sizing:border-box;border-radius:3px;';document.documentElement.append(this.dropMark);
    this.outline=document.createElement('div');this.outline.dataset.dxIgnore='true';this.outline.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #6473f4;border-radius:4px;background:#6c7afa12;display:none;box-sizing:border-box;';document.documentElement.append(this.outline);
    this.selectionOutline.dataset.dxIgnore='true';this.selectionOutline.dataset.dxSelection='true';this.selectionOutline.setAttribute('aria-hidden','true');
    this.selectionOutline.style.cssText='position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #7770df;border-radius:4px;background:rgba(119,112,223,.10);display:none;box-sizing:border-box;';document.documentElement.append(this.selectionOutline);
    window.addEventListener('scroll',this.paintSelection,true);window.addEventListener('resize',this.paintSelection);
    // Live block parts (progress, streaming charts) redraw themselves; their own updates are not page changes.
    this.observer=new MutationObserver(records=>{if(records.every(r=>(r.target instanceof Element?r.target:r.target.parentElement)?.closest('[data-dx-live]')))return;clearTimeout(this.timer);this.timer=setTimeout(()=>this.render(),160);});
    this.pageEditor=new PageEditor(this);
    this.observe();
    window.addEventListener('change',this.connectionChange,true);window.addEventListener('keydown',this.connectionEnter,true);window.addEventListener('dx-progress-done',this.progressDone,true);window.addEventListener('click',this.handleClick,true);window.addEventListener('input',this.inputMirror,true);window.addEventListener('change',this.inputMirror,true);
    window.addEventListener('pointermove',this.hover,true);
    window.addEventListener('keydown',this.escape,true);window.addEventListener('keyup',this.keyup,true);
    window.addEventListener('dragstart',this.nativeDrag,true);window.addEventListener('pointerdown',this.dragStart,true);window.addEventListener('pointermove',this.dragMove,true);window.addEventListener('pointerup',this.dragEnd,true);window.addEventListener('pointercancel',this.cancelDrag,true);for(const type of pressEvents)window.addEventListener(type,this.pressGuard,true);window.addEventListener('blur',this.blur);
  }
  // Returning to a page restores the draft last edited there; Start new workflow is an explicit choice.
  async init() {if(!await this.resumeLive())await this.loadRoute();this.emit();this.schedulePageCopy(2500,true);}
  private copyTimer?:ReturnType<typeof setTimeout>;private copied=new Map<string,string>();
  /** A flow that spans app pages keeps a clean copy of each, so a shared link can open them all. Waits for the page to settle. */
  private schedulePageCopy(delay=2000,force=false,tries=3){
    if(!this.options.pageCopies||this.options.viewer)return;
    clearTimeout(this.copyTimer);this.copyTimer=setTimeout(()=>{
      // A page still loading has changes with nothing to land on yet: try again a little later.
      if(this.unresolved.length&&tries>1){this.schedulePageCopy(3000,force,tries-1);return;}
      // In the queue, so it never redraws the page in the middle of a command.
      const work=this.queue.then(()=>this.copyPage(force)).catch(()=>{});this.queue=work;
    },delay);
  }
  /** Copies this page with the prototype's changes off. It redraws the changes, so it runs while editing, on arrival, or on the way out, not while someone is clicking through. */
  private async copyPage(force=false){
    const store=this.options.pageCopies;if(!store||this.destroyed||this.options.viewer||this.sharedExperience||this.navigationError||this.previewOriginal||!this.enabled)return;
    if(this.assistantCheckpoint||this.dragData||!force&&(this.replay||this.interacting))return;
    if(!this.workflow.states.some(s=>s.liveURL)||!samePage(stateURL(this.workflow,this.stateId),this.url.href)||!samePage(location.href,this.url.href))return;
    const page=pageOf(this.workflow,this.stateId),signature=this.workflow.id+'|'+JSON.stringify(this.workflow.states.filter(s=>pageOf(this.workflow,s.id)===page).map(s=>s.operations));
    if(this.copied.get(page)===signature)return;
    this.previewOriginal=true;this.render(true);let copy:PageCopy;
    try{copy=capturePage(document,this.workflow,this.renderer.owned,this.stateId,this.url.href);}finally{this.previewOriginal=false;this.render(true);}
    this.copied.set(page,signature);await store.write(copy);
  }
  private observe() { if(this.destroyed)return;this.observer.observe(this.root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['id','data-testid','data-test','data-qa','aria-label','hidden']}); }
  private render(reset=false) {
    if(this.destroyed)return;
    this.revealIssues=[];
    this.observer.disconnect();
    try {const matchingPage=samePage(stateURL(this.workflow,this.stateId),this.url.href);if(reset||!matchingPage)this.renderer.reset();this.unresolved=this.enabled&&this.projectionActive&&!this.previewOriginal?(matchingPage?this.renderer.reconcile(this.workflow,this.stateId,this.runningConnections?this.replayData:this.defaults()):['This step belongs to another application page. Open its connected route before editing.']):[];} finally { this.observe(); }
    this.emit();
  }
  async loadRoute(restore=true) {
    this.liveSession=false;this.navigating=false;
    this.replayData={};this.replayHistory=[];
    this.library=await this.repository.list(this.url.origin,routeOf(this.url));
    const active=await this.repository.active(this.url.origin,routeOf(this.url));
    // A workflow that spans pages is listed under its first page; its other pages find it through their live screen.
    const spanning=active&&!this.library.some(r=>r.draft.id===active)?await this.repository.get(active):null;
    this.record=restore?this.library.find(r=>r.draft.id===active)||(spanning&&spanning.draft.origin===this.url.origin&&spanning.draft.states.some(s=>s.liveURL&&samePage(s.liveURL,this.url.href))?spanning:null):null;
    this.workflow=clone(this.record?.draft || createWorkflow(this.url));this.stateId=this.workflow.states.find(s=>s.liveURL&&samePage(s.liveURL,this.url.href))?.id||this.workflow.entry;this.enabled=this.record?.enabled??true;
    // A restored draft with edits after its last saved version is still unsaved work.
    const last=this.record?.versions.at(-1)?.workflow;this.dirty=!!this.record&&(last?JSON.stringify(this.record.draft)!==JSON.stringify(last):this.record.draft.states.length>1||this.record.draft.edges.length>0||this.record.draft.states.some(s=>s.operations.length>0));this.history=await this.historyFor(this.workflow.id);this.visits=[];this.selected=null;this.picking=this.authoring;this.outline.style.display='none';this.replay=false;this.render(true);
  }
  navigate(url:URL):Promise<void> {const work=this.queue.then(()=>this.changeRoute(url));this.queue=work.catch(()=>undefined);return work;}
  private routeDrafts=new Map<string,{workflow:Workflow;dirty:boolean;record:SavedRecord|null;enabled:boolean}>();
  private async changeRoute(url:URL) {
    if(url.href===this.url.href)return;
    if(this.dirty)this.routeDrafts.set(this.workflow.id,{workflow:clone(this.workflow),dirty:this.dirty,record:this.record,enabled:this.enabled});
    if(this.dirty)await this.checkpoint(false);
    this.suspend();this.url=url;if(await this.resumeLive())return;await this.loadRoute();
    this.projectionActive=this.authoring;this.picking=this.authoring;this.render(true);
  }
  private navigationError='';
  private pausedWorkflow:PausedWorkflow|null=null;
  private liveSession=false;
  private navigating=false;
  private leaving=false;
  private liveDialogs:Record<string,string>={};
  async pageRestored(){this.leaving=false;await this.resumeLive();}
  // Undo history belongs to a workflow, not a page: it survives route changes in memory and full page loads through the history store.
  private histories=new Map<string,History>();
  private async historyFor(id:string){
    let history=this.histories.get(id);if(history)return history;history=new History();
    try{const saved=await this.options.historyStore?.read(id) as {past?:unknown;future?:unknown}|undefined;const entries=(value:unknown)=>Array.isArray(value)?value.filter((e):e is {workflow:Workflow;stateId:string}=>!!e&&typeof e==='object'&&typeof (e as {stateId?:unknown}).stateId==='string'&&!!(e as {workflow?:unknown}).workflow):[];history.past=entries(saved?.past);history.future=entries(saved?.future);}catch{/* history is a convenience; the draft itself is unaffected */}
    this.histories.set(id,history);return history;
  }
  private persistHistory(){const id=this.workflow.id;this.histories.set(id,this.history);void this.options.historyStore?.write(id,{past:this.history.past.slice(-20),future:this.history.future.slice(-20)}).catch(()=>{});}
  // A draft save still waiting on its short delay is written now, so leaving right after an edit keeps it.
  pageLeaving(){const pending=this.draftPending;clearTimeout(this.draftTimer);this.draftPending=false;if(pending&&!this.navigating)void this.checkpoint(false).catch(()=>{});this.leaving=true;this.suspend();}
  private async resumeLive(){
    if(!this.options.liveNavigation)return false;
    try{
    const context=await this.options.liveNavigation.read();this.pausedWorkflow=this.options.liveNavigation.paused||null;
    const wait=this.options.liveNavigation.sharedWait;if(wait){this.waitForShared(wait);this.emit();return true;}
    if(!context)return false;
    const record=await this.repository.get(context.workflowId);if(!record)throw new Error('The active workflow draft is unavailable. Restore it from Saved workflows.');
    if(record.draft.origin!==this.url.origin||!samePage(stateURL(record.draft,context.stateId),this.url.href)){
     // Usually a sign-in page or an account without that page. When the right page loads this runs again and the experience starts.
     if(context.shared){const target=stateURL(record.draft,context.stateId);showSharedNotice({title:'This shared prototype can’t open here yet',body:'It opens on a page you’re not on, usually because you’re signed out or using a different account. Sign in with the same account as the person who shared it, then try again.',actions:[{label:'Close',run:()=>clearSharedNotice()},{label:'Try again',primary:true,run:()=>location.assign(target)}]});return true;}
     throw new Error('Return to a connected screen and retry. The active workflow could not be matched to this page.');
    }
    this.navigationError='';
    this.workflow=clone(record.draft);this.record=record;this.stateId=context.stateId;this.enabled=record.enabled;this.visits=context.visits;this.liveDialogs=context.dialogs;this.liveSession=true;this.sharedExperience=!!context.shared;this.sharedWaiting=false;if(context.shared){clearSharedNotice();try{sessionStorage.removeItem(sharedLeftKey);}catch{/* nothing to clear */}}this.leaving=false;this.navigating=false;
    this.authoring=true;this.projectionActive=true;this.interacting=context.mode==='interact';this.replay=context.mode==='replay';this.picking=context.mode==='edit';this.panelMinimized=context.minimized;this.replayData=this.defaults();this.selected=null;this.dirty=false;this.history=await this.historyFor(this.workflow.id);
    this.library=await this.repository.list(this.url.origin,this.workflow.route);this.render(true);this.restoreDialog();if(context.shared)this.checkSharedReady();return true;
    }catch(error){this.navigationError='Wandel could not resume your workflow. '+(error instanceof Error?error.message:'Retry from a connected screen.');this.suspend();this.emit();return true;}
  }
  /** A shared experience only runs when what it was built on is here. Apps load in stages, so the page gets a moment first. */
  private sharedExperience=false;private sharedWaiting=false;
  /** A shared link landed somewhere else. On a sign-in page it waits; anywhere else it heads to the shared page, and only asks for the right account when the app sends it back. */
  private waitForShared(wait:SharedWait){
    this.sharedExperience=true;this.sharedWaiting=true;
    const signIn=()=>showSharedNotice({title:'Sign in to see this prototype',body:`“${wait.name}” opens after you sign in. Use the same account as the person who shared it.`,actions:[{label:'I’ve signed in',primary:true,run:()=>location.assign(wait.url)}]});
    if(!wait.sameSite||signInPage()){signIn();return;}
    const here=location.pathname;let left='';try{left=sessionStorage.getItem(sharedLeftKey)||'';}catch{/* no memory: ask rather than loop */left=here;}
    if(left===here){showSharedNotice({title:'Make sure you’re signed in with the right account',body:`“${wait.name}” opens on a page this account can’t reach. Sign in with the same account as the person who shared it, or ask them for access.`,actions:[{label:'Try again',primary:true,run:()=>location.assign(wait.url)}]});return;}
    try{sessionStorage.setItem(sharedLeftKey,here);}catch{/* the app's next redirect still ends at the notice */}
    location.assign(wait.url);
  }
  private checkSharedReady(deadline=Date.now()+12000){
    const known=new Set(this.workflow.shareBaseline||[]),missing=()=>this.unresolved.filter(issue=>!known.has(issue.slice(0,400)));
    if(!missing().length){clearSharedNotice();return;}
    if(Date.now()<deadline){setTimeout(()=>{if(this.destroyed||this.leaving)return;this.render(true);this.checkSharedReady(deadline);},1500);return;}
    const count=missing().length,wasReplay=this.replay;this.projectionActive=false;this.replay=false;this.render(true);this.emit();
    const resume=()=>{clearSharedNotice();this.projectionActive=true;this.replay=wasReplay;this.render(true);this.emit();};
    showSharedNotice({title:'This prototype doesn’t match what you can see',body:`${count===1?'One part of it isn’t':count+' parts of it aren’t'} on your page, so it didn’t start. Please use the same account as the person who shared it, or ask them for access to the same data, then check again.`,actions:[{label:'Open anyway',run:resume},{label:'Check again',primary:true,run:()=>{clearSharedNotice();this.projectionActive=true;this.replay=wasReplay;this.render(true);this.emit();this.checkSharedReady(Date.now()+3000);}}]});
  }
  private restoreDialog(){
    const title=this.liveDialogs[this.stateId];if(!title)return;
    const dialogs=[...this.root.querySelectorAll('[role=dialog],dialog[open]')];if(dialogs.some(d=>d.textContent?.includes(title)))return;
    const candidates=[...this.root.querySelectorAll<HTMLElement>('button,[role=button],[aria-haspopup=dialog]')].filter(n=>!n.closest('[role=dialog],dialog,[data-dx-ignore]')&&(n.textContent?.trim()===title||n.getAttribute('aria-label')===title));
    if(candidates.length===1){this.renderer.forwarding=true;try{candidates[0].click();}finally{this.renderer.forwarding=false;}}else this.pageEditor.notify('Open “'+title+'” in the application to return to this step. Your workflow is restored.');
  }
  private async navigateState(id:string,visits:string[],mode:'edit'|'interact'|'replay'=this.mode()==='closed'?'edit':this.mode() as 'edit'|'interact'|'replay'){
    const url=sameApplicationURL(stateURL(this.workflow,id),this.workflow.origin);if(samePage(url,this.url.href))return false;
    if(!this.options.liveNavigation)throw new Error('Live application navigation is unavailable. Reload Wandel and refresh this page.');
    const dialog=[...this.root.querySelectorAll<HTMLElement>('[role=dialog],dialog[open]')].filter(n=>n.getBoundingClientRect().width>0).at(-1);
    const title=(dialog?.querySelector('h1,h2,h3')?.textContent||dialog?.getAttribute('aria-label')||'').trim().slice(0,120);if(title)this.liveDialogs[this.stateId]=title;
    clearTimeout(this.copyTimer);await this.copyPage(true).catch(()=>{});
    await this.checkpoint();this.navigating=true;
    try{await this.options.liveNavigation.go(url,{workflowId:this.workflow.id,stateId:id,visits:visits.slice(-60),mode,minimized:this.panelMinimized,...(this.sharedExperience?{shared:true}:{}),dialogs:this.liveDialogs});}catch(error){this.navigating=false;throw error;}return true;
  }
  /** Synchronous teardown also runs before BFCache/pagehide freezes the document. */
  suspend(){this.closeComparison?.();this.previewOriginal=false;this.assistant?.reset();this.restoringPanel=false;this.panelMinimized=false;this.styleClipboard=null;this.replayData={};this.replayHistory=[];this.closeLayouts?.();this.resizeHeld=false;this.cancelDrag();this.projectionActive=false;this.picking=false;this.dragging=false;this.replay=false;this.selected=null;this.hovered=null;this.render(true);}

  subscribe(listener:(s:Snapshot)=>void) {this.listeners.add(listener);listener(this.snapshot());return()=>{this.listeners.delete(listener);};}
  snapshot():Snapshot {this.seenViews.add(this.stateId);const capture=watched();return clone({...(this.sharedExperience?{sharedExperience:true}:{}),...(this.sharedWaiting?{sharedWaiting:true}:{}),staleTab:this.staleTab,watching:this.watching,watched:capture?{id:capture.id,kind:capture.kind,title:capture.title,outline:capture.outline,trigger:capture.trigger}:null,...(this.watchError?{watchError:this.watchError}:{}),previewOriginal:this.previewOriginal,...(this.assistant?{assistant:this.assistant.snapshot()}:{}),navigationError:this.navigationError,...(this.pausedWorkflow?{resumeChoice:{name:this.pausedWorkflow.name,page:new URL(this.pausedWorkflow.url).pathname}}:{}),liveSession:this.liveSession,panelMinimized:this.panelMinimized,panelRestoring:this.restoringPanel,connectionWorkspace:this.connectionWorkspace,visited:[...new Set([...this.seenViews,...this.visits])],mode:this.mode(),styleSource:this.styleClipboard?.selection||null,workflow:this.workflow,stateId:this.stateId,selected:this.selected,picking:this.picking,dragging:this.dragging,replay:this.replay,enabled:this.enabled,dirty:this.dirty,canUndo:!!this.history.past.length,canRedo:!!this.history.future.length,canBack:!!this.visits.length,unresolved:[...this.unresolved.filter(issue=>!/clipped|beyond a clipping container|overlap/i.test(issue)),...this.revealIssues],currentVersion:this.record?.currentVersion||this.record?.versions.at(-1)?.number||0,versions:this.record?.versions.map(({number,savedAt,workflow})=>({number,savedAt,name:workflow.name}))||[],library:[...this.library.map(r=>({id:r.draft.id,name:this.routeDrafts.has(r.draft.id)?this.routeDrafts.get(r.draft.id)!.workflow.name+' (unsaved)':r.draft.name,versions:r.versions.length})),...[...this.routeDrafts.values()].filter(d=>d.workflow.origin===this.url.origin&&d.workflow.route===routeOf(this.url)&&!this.library.some(r=>r.draft.id===d.workflow.id)).map(d=>({id:d.workflow.id,name:d.workflow.name+' (unsaved)',versions:d.record?.versions.length||0}))]});}
  private lastEmission='';
  private emit() {if(this.destroyed)return;this.updateSelection();const s=this.snapshot(),serialized=JSON.stringify(s);if(serialized===this.lastEmission)return;this.lastEmission=serialized;this.listeners.forEach(fn=>fn(s));}
  private updateSelection(){
    this.selectionElement=this.selecting?this.findSelected():null;
    if(!this.selectionElement){this.selectionOutline.style.display='none';if(this.selectionFrame!==undefined)window.cancelAnimationFrame(this.selectionFrame);this.selectionFrame=undefined;return;}
    this.paintSelection();
    if(this.selectionFrame===undefined&&typeof window.requestAnimationFrame==='function')this.selectionFrame=window.requestAnimationFrame(this.trackSelection);
  }
  private trackSelection=()=>{this.selectionFrame=undefined;if(!this.selectionElement?.isConnected){this.updateSelection();return;}this.paintSelection();this.selectionFrame=window.requestAnimationFrame(this.trackSelection);};
  private paintSelection=()=>{
    const el=this.selectionElement;if(!el?.isConnected){this.selectionOutline.style.display='none';return;}
    const r=el.getBoundingClientRect();
    const styles={display:r.width&&r.height?'block':'none',left:`${r.left}px`,top:`${r.top}px`,width:`${r.width}px`,height:`${r.height}px`};
    for(const [key,value] of Object.entries(styles))if(this.selectionOutline.style.getPropertyValue(key)!==value)this.selectionOutline.style.setProperty(key,value);
  };
  chatHere(){const target=this.findSelected();if(!target||!this.selected)return;this.assistant??=new AssistantController(this.root,this.renderer.owned);this.assistant.collector.reset();this.assistant.collector.focusLocator=this.selected.locator;this.options.requestSectionChat?.(target.getBoundingClientRect(),this.selected.label);}
  clearChatFocus(){if(this.assistant)this.assistant.collector.focusLocator=null;}
  private select(el:HTMLElement) {this.historyGroup=undefined;this.selected=describe(el,this.renderer.idFor(el));this.outline.style.display='none';this.emit();}
  private get selecting() {return !this.previewOriginal&&!this.panelMinimized&&!this.interacting&&this.projectionActive&&this.enabled&&!this.replay&&(this.picking||!!this.options.directSelection);}
  private hovered:HTMLElement|null=null;
  private hoverHint:HTMLElement|null=null;
  private paintHover(el:HTMLElement,text?:string) {
    const r=el.getBoundingClientRect();
    Object.assign(this.outline.style,{display:'block',left:`${r.left}px`,top:`${r.top}px`,width:`${r.width}px`,height:`${r.height}px`});
    if(!this.hoverHint){this.hoverHint=document.createElement('span');this.hoverHint.style.cssText='position:absolute;left:0;white-space:nowrap;background:#5451bf;color:#fff;padding:5px 8px;border-radius:5px;font:11px/1.4 system-ui,sans-serif;box-shadow:0 2px 6px #0002;';this.outline.append(this.hoverHint);}
    this.hoverHint.style.top=r.top<34?'100%':'-30px';
    this.hoverHint.textContent=text||'Click to select · Double-click to edit · Drag selected item to move';
  }
  private hover=(event:PointerEvent)=>{
    if(this.dragData)return;
    const origin=(assistantEnabled||this.options.assistantEnabled)?event.composedPath()[0]:event.target;const target=origin instanceof HTMLElement?origin:origin instanceof Element?origin.closest<HTMLElement>('button,a,[role="button"],[role="link"]'):null;
    if(!this.selecting||!target||!((assistantEnabled||this.options.assistantEnabled)?inScope(this.root,target):this.root.contains(target))||target.closest('[data-dx-ignore]')){this.hovered=null;this.outline.style.display='none';return;}
    this.hovered=target;this.paintHover(target);
  };
  private dragData:{el:HTMLElement;selection:Selection;mode:'move'|'resize';startX:number;startY:number;x:number;y:number;width:number;height:number;styles:{key:string;value:string;priority:string}[];dx:number;dy:number;pointerId?:number;pending:boolean;floating:boolean;free?:boolean;drop?:Drop|null}|null=null;
  private suppressClick=false;
  private dimensions(el:HTMLElement){const css=getComputedStyle(el),rect=el.getBoundingClientRect();return {width:parseFloat(css.width)||rect.width||1,height:parseFloat(css.height)||rect.height||1};}
  private offset(el:HTMLElement){const parts=getComputedStyle(el).translate.split(' ').map(parseFloat);return {x:Number.isFinite(parts[0])?parts[0]:0,y:Number.isFinite(parts[1])?parts[1]:0};}
  private bound=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(n)));
  private nativeDrag=(event:DragEvent)=>{
    const target=event.target;if(this.selecting&&target instanceof Element&&this.root.contains(target)&&!target.closest('[data-dx-ignore]')){event.preventDefault();event.stopImmediatePropagation();}
  };
  private dragStart=(e:PointerEvent)=>{
    if(!this.selecting||e.ctrlKey||e.metaKey||e.button!==0)return;
    const target=e.target instanceof HTMLElement?e.target:e.target instanceof Element?e.target.closest<HTMLElement>('button,a,[role="button"],[role="link"]'):null;
    if(!target||!this.root.contains(target)||target.closest('[data-dx-ignore],[data-dx-interactive],[contenteditable="true"]'))return;
    if(target.matches('[data-dx-field]')){
      this.select(target);this.beginGesture(target,e.altKey&&this.resizeHeld?'resize':'move',e,!e.altKey&&!this.dragging);return;
    }
    if(!e.altKey&&!this.dragging&&!this.findSelected()?.contains(target))return;
    const el=e.altKey?target:this.findSelected();
    if(!el||!el.contains(target))return;
    this.beginGesture(el,e.altKey&&this.resizeHeld?'resize':'move',e,!e.altKey&&!this.dragging);
  };
  beginGesture(el:HTMLElement,mode:'move'|'resize',e:PointerEvent,pending=false){
    if(!this.selecting)return;
    if(!pending){e.preventDefault();e.stopImmediatePropagation();}
    this.dragData={el,selection:describe(el,this.renderer.idFor(el)),mode,startX:e.clientX,startY:e.clientY,...this.offset(el),...this.dimensions(el),styles:(mode==='resize'?['width','height','display']:['translate','display','position','z-index']).map(key=>({key,value:el.style.getPropertyValue(key),priority:el.style.getPropertyPriority(key)})),dx:0,dy:0,pointerId:e.pointerId,pending,floating:mode==='move'&&floats(el)};
    if(!pending){try{el.setPointerCapture(e.pointerId);}catch{/* Synthetic events may not support pointer capture. */}this.paintHover(el,mode==='resize'?'Resizing · Esc to cancel':'Moving · Esc to cancel');}
  };
  private gestureStyle(d:NonNullable<Session['dragData']>) {return d.mode==='resize'?{width:this.bound(d.width+d.dx,1,4000),height:this.bound(d.height+d.dy,1,4000)}:{x:this.bound(d.x+d.dx,-10000,10000),y:this.bound(d.y+d.dy,-10000,10000)};}
  private dragMove=(e:PointerEvent)=>{
    const d=this.dragData;if(!d||(d.pointerId!==undefined&&e.pointerId!==undefined&&d.pointerId!==e.pointerId))return;
    d.dx=e.clientX-d.startX;d.dy=e.clientY-d.startY;
    if(d.pending&&Math.abs(d.dx)+Math.abs(d.dy)<4)return;
    if(d.pending){d.pending=false;try{d.el.setPointerCapture(e.pointerId);}catch{/* Pointer capture unavailable. */}}
    e.preventDefault();e.stopImmediatePropagation();
    const style=this.gestureStyle(d);
    if('width' in style){if(getComputedStyle(d.el).display==='inline')d.el.style.setProperty('display','inline-block','important');d.el.style.setProperty('width',`${style.width}px`,'important');d.el.style.setProperty('height',`${style.height}px`,'important');}
    else {d.free=e.shiftKey||d.floating;d.drop=d.free?null:findDrop(d.el,e.clientX,e.clientY,this.root);d.el.style.setProperty('position',getComputedStyle(d.el).position==='static'?'relative':getComputedStyle(d.el).position,'important');d.el.style.setProperty('z-index','1000','important');if(getComputedStyle(d.el).display==='inline')d.el.style.setProperty('display','inline-block','important');d.el.style.setProperty('translate',`${style.x}px ${style.y}px`,'important');this.paintDrop(d.drop||null);}
    this.paintHover(d.el,d.mode==='resize'?`${Math.round(d.width+d.dx)} × ${Math.round(d.height+d.dy)} px · Esc to cancel`:d.free?'Moving freely · Esc to cancel':d.drop?'Release to drop here · Shift for free position · Esc to cancel':'Drag onto a panel or between items · Shift for free position · Esc to cancel');
  };
  /** Shows where the element will land: a line beside its new neighbour, or a highlight on the panel it joins. */
  private paintDrop(drop:Drop|null){
    if(!drop){this.dropMark.style.display='none';return;}
    const box=drop.anchor.getBoundingClientRect(),end=drop.position==='after',thick=4;
    const area=drop.position==='inside'?{left:box.left,top:box.top,width:box.width,height:box.height,border:'3px solid #6473f4',background:'#6c7afa22'}:{border:'0',background:'#6473f4',...(drop.axis==='horizontal'?{left:(end?box.right:box.left)-thick/2,top:box.top,width:thick,height:box.height}:{left:box.left,top:(end?box.bottom:box.top)-thick/2,width:box.width,height:thick})};
    Object.assign(this.dropMark.style,{display:'block',left:`${area.left}px`,top:`${area.top}px`,width:`${area.width}px`,height:`${area.height}px`,border:area.border,background:area.background});
  }
  private cancelDrag=()=>{
    const d=this.dragData;if(d){for(const {key,value,priority} of d.styles){if(value)d.el.style.setProperty(key,value,priority);else d.el.style.removeProperty(key);}try{if(d.pointerId!==undefined)d.el.releasePointerCapture(d.pointerId);}catch{/* Pointer may already be released. */}}
    this.dragData=null;this.outline.style.display='none';this.paintDrop(null);
  };
  private gestureError=(error:unknown)=>{this.unresolved=[error instanceof Error?error.message:'Gesture could not be applied.'];this.emit();};
  private dragEnd=(e:PointerEvent)=>{
    const d=this.dragData;if(!d)return;if(d.pending){this.dragData=null;return;}e.preventDefault();e.stopImmediatePropagation();this.cancelDrag();
    this.suppressClick=true;setTimeout(()=>{this.suppressClick=false;},0);
    if(Math.abs(d.dx)+Math.abs(d.dy)<=2)return;
    this.selected=d.selection;
    if(d.mode==='resize'||d.free){void this.dispatch({type:'style',style:this.gestureStyle(d)}).catch(this.gestureError);return;}
    // With no slot under the pointer the element simply goes back; it never lands in a place the layout doesn't hold.
    if(!d.drop)return;
    const target=stableLocator(d.drop.item,this.renderer.idFor(d.drop.item)),anchor=stableLocator(d.drop.anchor,this.renderer.idFor(d.drop.anchor));
    // These references are what the move replays from, so they must find exactly these two elements.
    if(resolve(target,this.root,this.renderer.owned)!==d.drop.item||resolve(anchor,this.root,this.renderer.owned)!==d.drop.anchor){this.gestureError(new Error('These items can’t be told apart reliably, so nothing was moved. Try a nearby spot, or hold Shift for free position.'));return;}
    void this.dispatch({type:'move',target,anchor,position:d.drop.position}).catch(this.gestureError);
  };
  private keyup=(e:KeyboardEvent)=>{const key=shortcutKey(e);if(!key)return;if(e.code==='KeyS'||key==='s')this.resizeHeld=false;};
  private blur=()=>{this.resizeHeld=false;this.cancelDrag();};
  private escape=(e:KeyboardEvent)=>{
    // The Escape a choice sends to dismiss the app's menu is for the app, not a Wandel shortcut.
    if(!e.isTrusted)return;
    const key=shortcutKey(e);if(!key)return;
    if(e.key==='Escape'&&this.closeLayouts){e.preventDefault();e.stopImmediatePropagation();this.closeLayouts();return;}
    const path=e.composedPath(),origin=path[0];const selected=this.selecting?this.findSelected():null;const editable=isTextEntry(origin)&&!(origin instanceof Element&&selected?.contains(origin)&&!path.includes(this.pageEditor.host));
    if(!editable&&this.selecting&&(e.code==='KeyS'||key==='s')){this.resizeHeld=true;if(e.altKey){e.preventDefault();e.stopImmediatePropagation();}return;}
    if(!editable&&this.selecting&&!this.dragData&&e.altKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&this.hovered?.isConnected){
      e.preventDefault();e.stopImmediatePropagation();
      const el=this.hovered,dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
      this.selected=describe(el,this.renderer.idFor(el));
      const {width,height}=this.dimensions(el),{x,y}=this.offset(el);
      void this.dispatch({type:'style',style:this.resizeHeld?{width:this.bound(width+dx,1,4000),height:this.bound(height+dy,1,4000)}:{x:this.bound(x+dx,-10000,10000),y:this.bound(y+dy,-10000,10000)}}).catch(this.gestureError);return;
    }
    if(!editable&&this.selecting&&(e.metaKey||e.ctrlKey)&&key==='z'){e.preventDefault();e.stopImmediatePropagation();void this.dispatch({type:e.shiftKey?'redo':'undo'});return;}
    if(e.key==='Escape'&&e.composedPath().some(node=>node instanceof HTMLElement&&node.hasAttribute('data-dx-editor')))return;
    // In Interact the app's own Escape (closing its dialogs and menus) must reach it.
    if(e.key==='Escape'&&this.mode()==='interact')return;
    if(e.key==='Escape'&&!editable&&!e.repeat&&this.projectionActive){
      e.preventDefault();e.stopImmediatePropagation();
      if(this.dragData){this.cancelDrag();this.dragging=false;return;}
      void this.dispatch({type:'escape'}).catch(this.gestureError);
    }
  };
  private get runningConnections(){return this.projectionActive&&this.enabled&&(this.replay||this.interacting||this.panelMinimized);}
  connectionSaved(){this.pageEditor.success("Connected. Switch to Interact to use it.");}
  private inputMirror=(event:Event)=>{if(this.runningConnections)try{const update=this.renderer.readPrototypeInput(event);if(update){this.replayData[update.key]=update.value;this.renderer.updateData(this.replayData);publishShared(this.replayData);event.stopImmediatePropagation();return;}if(this.replay)this.renderer.forwardInput(event);}catch(error){this.gestureError(error);}};
  /** Problems found in content a click or hover just showed. They last until the next render. */
  private revealIssues:string[]=[];
  /** The last applied plan's own checks, re-run against content once it is shown; only while that plan's result is the current workflow. */
  private revealChecks:{verify:()=>void;workflow:string}|null=null;
  private revealed(issues:string[]){
    let failed='';const checks=this.revealChecks;
    if(checks&&checks.workflow===JSON.stringify(this.workflow)){try{checks.verify();}catch(error){failed=error instanceof Error?error.message:'A check failed after the content was shown.';}}
    const next=[...issues,...(failed?[failed]:[])].map(issue=>'After it was shown: '+issue);
    if(JSON.stringify(next)===JSON.stringify(this.revealIssues))return;
    this.revealIssues=next;this.emit();
  }
  private handleClick=(event:MouseEvent)=>{
    if(this.renderer.forwarding)return;
    if(this.suppressClick){event.preventDefault();event.stopImmediatePropagation();return;}
    // A click can change prototype data and still follow its connection.
    if(this.runningConnections&&event.target instanceof Element&&this.renderer.dataClick(event.target,this.replayData)){this.renderer.updateData(this.replayData);publishShared(this.replayData);}
    const original=(this.assistant||assistantEnabled||this.options.assistantEnabled)?(event.composedPath()[0]||event.target):event.target;let target=original instanceof HTMLElement?original:original instanceof Element?original.closest<HTMLElement>('button,a,[role=button]'):null;if(target instanceof HTMLElement&&this.selecting)target=beneathCover(target,event.clientX,event.clientY);if(!(target instanceof HTMLElement)||!((this.assistant||assistantEnabled||this.options.assistantEnabled)?inScope(this.root,target):this.root.contains(target))||target.closest('[data-dx-ignore]'))return;
    if(target.closest('[data-dx-interactive]'))return;
    if(this.selecting&&(event.ctrlKey||event.metaKey||this.styleClipboard)){
      event.preventDefault();event.stopImmediatePropagation();
      const el=target.closest<HTMLElement>('button,a,[role="button"],[role="link"]')||target;
      const selection=describe(el,this.renderer.idFor(el));
      if(!this.styleClipboard){this.styleClipboard={selection,style:readStyle(el)};this.select(el);}
      else void this.dispatchAt(selection,this.workflow.id,this.stateId,{type:'pasteStyle'}).catch(this.gestureError);
      return;
    }
    if(this.selecting){event.preventDefault();event.stopImmediatePropagation();if(target.closest('[contenteditable]:not([contenteditable="false"])')){const editor=target.closest<HTMLElement>('[contenteditable]:not([contenteditable="false"])')!;this.select(editor.closest<HTMLElement>('[data-block-id]')||editor.parentElement||editor);return;}if(target.matches('input,textarea,select')){const field=this.renderer.findOwned(target);if(field?.node instanceof HTMLElement)this.select(field.node);else this.select(target);return;}this.select(event.shiftKey?sectionTarget(target,this.root):target.closest<HTMLElement>('button,a,[role="button"],[role="link"]')||target);return;}
    if(this.runningConnections){
      const label=target.closest('label'),labelField=label?fieldFor(label):null;
      if(labelField&&labelField!==target&&labelField instanceof HTMLInputElement&&['checkbox','radio'].includes(labelField.type)){
        const source=this.connectionSource(labelField,'change');
        if(source){event.preventDefault();event.stopImmediatePropagation();const checked=labelField.type==='radio'||!labelField.checked,state=this.stateId,workflow=this.workflow.id;queueMicrotask(()=>{if(this.runningConnections&&state===this.stateId&&workflow===this.workflow.id&&labelField.isConnected){labelField.checked=checked;this.click(source,'change');}});return;}
        if(labelField.hasAttribute('data-dx-field')){event.stopImmediatePropagation();return;}
      }
      const changeSource=this.connectionSource(target,'change');
      if(changeSource&&target instanceof HTMLInputElement&&['checkbox','radio'].includes(target.type)){
        const checked=target.checked;event.preventDefault();event.stopImmediatePropagation();const state=this.stateId,workflow=this.workflow.id;
        queueMicrotask(()=>{if(this.runningConnections&&state===this.stateId&&workflow===this.workflow.id&&target.isConnected){target.checked=checked;this.click(changeSource,'change');}});return;
      }
      const trigger=this.connectionSource(target,'click');
      if(trigger){event.preventDefault();event.stopImmediatePropagation();
        // A connected option still performs its switcher selection/dismissal.
        // Navigation must not bypass the existing menu interaction.
        for(const behavior of this.renderer.behaviors.forClick(target)||[]){const choices=behavior.effects.filter(effect=>effect.action==='choose');if(choices.length)this.renderer.behaviors.run(choices,behavior.key);}
        this.click(trigger);return;}
      // Cancel, Close, Done or Stop inside a modal returns to the page it opened from.
      const closer=target.closest<HTMLElement>('button,a,[role=button]'),modal=closer?.closest<HTMLElement>('[data-dx-owned^="view:"][role=dialog]'),modalId=modal?.dataset.dxOwned?.slice(5);
      if(closer&&modalId&&/^(cancel|close|done|dismiss|not now|stop|×|✕|✖|x)$/i.test((closer.getAttribute('aria-label')||closer.textContent||'').trim())&&this.workflow.edges.some(edge=>edge.from===this.stateId&&edge.source==='modal:'+modalId+':close')){event.preventDefault();event.stopImmediatePropagation();this.click('modal:'+modalId+':close');return;}
      // A prototype behavior on the clicked element (expand, collapse, reveal, relabel) runs in place of the page's own click.
      const clicked=event.composedPath()[0] instanceof Element?event.composedPath()[0] as Element:target;
      const behaviors=this.renderer.behaviors.forClick(clicked);if(behaviors&&Behaviors.additive(behaviors)){for(const b of behaviors)this.renderer.behaviors.run(b.effects,b.key);return;}if(behaviors){if(!Behaviors.keepsDefault(clicked))event.preventDefault();event.stopImmediatePropagation();for(const b of behaviors)this.renderer.behaviors.run(b.effects,b.key);this.closeHostMenu(clicked);
        // The app's own option of a switcher Wandel extended (General beside a copied Test) goes back to its screen from a screen a copy opened.
        const group=this.renderer.behaviors.groupFor(clicked),siblings=group?this.siblingSources('',group):[],self=this.renderer.sourcesFor(clicked).find(source=>siblings.includes(source))||'',back=group?this.returnThrough(siblings,self):undefined;if(back)this.click(back.source,'click',back);
        return;}
      const option=this.optionSource(target,'click',event);if(option){event.preventDefault();event.stopImmediatePropagation();this.click(option);return;}
      // A part with no connection of its own uses the nearest enclosing element that has one, such as the section it sits in.
      // A click inside a custom part's shadow root starts from the part itself, since parent links stop at the shadow boundary.
      const root=target.getRootNode();let owned=this.renderer.findOwned(root instanceof ShadowRoot?root.host:target);const connected=(id:string)=>!!this.lead(id,'click');
      for(let depth=0;owned&&!connected(owned.id)&&depth<6;depth++){const outer=owned.node.parentElement;owned=outer?this.renderer.findOwned(outer):null;}
      if(owned&&connected(owned.id)){event.preventDefault();event.stopImmediatePropagation();this.click(owned.id);return;}
      // A prototype control linked to an app control runs it wherever the page is live: Interact and Play.
      try{if(this.renderer.forwardClick(target)){event.preventDefault();event.stopImmediatePropagation();return;}}catch(error){event.preventDefault();event.stopImmediatePropagation();this.gestureError(error);return;}
      if(target.matches('input,textarea')&&this.renderer.findOwned(target)){event.stopImmediatePropagation();return;}
    }
    if(target.matches('[data-dx-field]'))return;
    if(!this.interacting&&!this.panelMinimized)this.renderer.captureClick(event);
  };
  private connectionSource(target:Element,event:ConnectionEvent){return this.renderer.sourcesFor(target).find(source=>this.lead(source,event));}
  /** Where a connection source leads from the current screen.
   * Navigation persists on the screens it opens: a menu, tab row or switcher that is
   * still shown there keeps going to its other screens, and an option with no
   * connection of its own (such as the original "General") returns to the screen on
   * which it was the current option. A source that leads to the screen already shown leads nowhere. */
  private lead(source:string,event:ConnectionEvent):Workflow['edges'][number]|undefined{
    const edges=this.workflow.edges,on=(edge:Workflow['edges'][number])=>edge.source===source&&(edge.event||'click')===event;
    const own=edges.find(edge=>edge.from===this.stateId&&on(edge));if(own)return own;
    const chain=renderLineage(this.workflow,this.stateId).map(state=>state.id).reverse();
    for(const id of chain.slice(1)){const inherited=edges.find(edge=>edge.from===id&&on(edge));if(inherited)return inherited.to===this.stateId?undefined:inherited;}
    return event==='click'?this.returnThrough(this.siblingSources(source),source):undefined;
  }
  /** The other options of the same menu, tab row or pick-one group as a source. */
  private siblingSources(source:string,group?:string){
    if(!group&&source.includes('#')){const part=source.slice(0,source.indexOf('#')+1);return [...new Set(this.workflow.edges.map(edge=>edge.source).filter(other=>other.startsWith(part)))];}
    const choices=renderLineage(this.workflow,this.stateId).flatMap(state=>state.operations).flatMap(op=>op.kind==='choice'?[op]:[]);
    const key=group||choices.find(op=>op.target.owned===source)?.group;if(!key)return [];
    return choices.filter(op=>op.group===key).flatMap(op=>op.target.owned?[op.target.owned]:[]);
  }
  /** Return to the screen a sibling option was picked on, when this screen (or one it sits on) was reached through it. */
  private returnThrough(siblings:string[],self:string):Workflow['edges'][number]|undefined{
    if(!siblings.length)return;
    const chain=renderLineage(this.workflow,this.stateId).map(state=>state.id).reverse();
    for(const id of chain){const came=this.workflow.edges.find(edge=>edge.to===id&&edge.from!==id&&edge.source!==self&&siblings.includes(edge.source));if(came)return came.from===this.stateId?undefined:{id:'return:'+came.id,from:this.stateId,source:self||came.source,to:came.from,event:'click'};}
    return undefined;
  }
  // A progress bar that finished filling moves its screen on through a finish connection.
  private watching=false;private watchError='';private stopWatch?:()=>void;
  private async enterInteract(){
    if(!this.runningConnections)this.replayData=this.defaults();
    // Opening Wandel on a page shows its draft: after a browser restart nothing else switches the prototype back on.
    const inactive=!this.projectionActive;this.authoring=true;this.projectionActive=true;if(inactive)this.render(true);
    this.cancelDrag();this.interacting=true;this.picking=false;this.replay=false;this.dragging=false;this.selected=null;this.hovered=null;this.styleClipboard=null;this.outline.style.display='none';this.emit();if(this.liveSession)await this.checkpoint();
  }
  private progressDone=(event:Event)=>{if(!this.runningConnections||!(event.target instanceof HTMLElement))return;const source=event.target.dataset.dxOwned;if(source&&this.workflow.edges.some(edge=>edge.from===this.stateId&&edge.source===source&&edge.event==='finish'))this.click(source,'finish');};
  /** The connection source for one option of a composed switcher, dropdown, tab row or menu: its part id and the option's position. */
  private optionSource(target:Element,event:'click'|'change',origin?:Event){
    // Inside a custom part's shadow root, the clicked element is only visible through the event's path.
    const inner=origin?.composedPath()[0];if(event==='click'&&inner instanceof Element&&inner.getRootNode() instanceof ShadowRoot){const root=inner.getRootNode() as ShadowRoot,host=root.host as HTMLElement,option=inner.closest('[data-option]');if(host.dataset.dxCustom&&option&&host.dataset.dxOwned){const label=option.getAttribute('data-option'),source=host.dataset.dxOwned+'#'+[...root.querySelectorAll('[data-option]')].findIndex(o=>o.getAttribute('data-option')===label);return this.lead(source,'click')?source:null;}}
    const select=event==='change'&&target instanceof HTMLSelectElement?target:null,item=event==='click'?target.closest<HTMLElement>('[data-dx-tab],[data-dx-menu-item]'):null;if(!select&&!item)return null;
    const part=(select||item)!.closest<HTMLElement>('[data-dx-block] [data-dx-owned]');if(!part?.dataset.dxOwned)return null;
    const index=select?select.selectedIndex:[...item!.parentElement!.children].filter(child=>child.matches('[data-dx-tab],[data-dx-menu-item]')).indexOf(item!);
    const source=part.dataset.dxOwned+'#'+index;return this.lead(source,event)?source:null;
  }
  private connectionChange=(event:Event)=>{if(!this.runningConnections||!(event.target instanceof Element))return;const option=this.optionSource(event.target,'change');if(option){event.stopImmediatePropagation();this.click(option,'change');return;}const source=this.connectionSource(event.target,'change');if(source){event.stopImmediatePropagation();this.click(source,'change');}};
  private connectionEnter=(event:KeyboardEvent)=>{if(!this.runningConnections||event.key!=='Enter'||event.shiftKey||event.isComposing||event.repeat||!(event.target instanceof Element)||event.target.closest('[data-dx-ignore]'))return;const source=this.connectionSource(event.target,'enter');if(source){event.preventDefault();event.stopImmediatePropagation();this.click(source,'enter');}};
  private click(source:string,event:ConnectionEvent='click',given?:Workflow['edges'][number]) {
    // An option with no connection of its own uses its whole part's.
    if(!given&&source.includes('#')&&!this.lead(source,event))source=source.slice(0,source.indexOf('#'));
    // A part with no connection of its own uses the nearest enclosing element that has one.
    const wired=(id:string)=>!!this.lead(id,event);
    if(!given&&!wired(source))for(let node=this.renderer.owned.get(source)?.parentElement,depth=0;node&&depth<6;depth++){const outer=this.renderer.findOwned(node);if(!outer)break;if(wired(outer.id)){source=outer.id;break;}node=outer.node.parentElement;}
    const edge=given||this.lead(source,event);
    if(edge?.conditions?.some(condition=>!fieldFor(resolve(condition.target,this.root,this.renderer.owned)))){this.pageEditor.notify('A connection field is missing. Return to Edit and reconnect it.');return;}
    const passes=!!edge&&(edge.conditions||[]).every(condition=>conditionPasses(condition,fieldFor(resolve(condition.target,this.root,this.renderer.owned))));
    const next=edge?(passes?edge.to:edge.otherwise):undefined;
    if(edge&&!next){this.pageEditor.notify('Complete the connection conditions before continuing.');return;}
    if(next&&passes&&this.runningConnections&&this.workflow.states.findIndex(s=>s.id===next)>this.workflow.states.findIndex(s=>s.id===this.stateId)&&!this.renderer.validateInputs(source))return;
    if(next&&!samePage(stateURL(this.workflow,next),this.url.href)){
      if(this.navigating)return;const from=this.stateId,workflow=this.workflow.id;this.navigating=true;
      const work=this.queue.then(async()=>{if(this.stateId!==from||this.workflow.id!==workflow){this.navigating=false;return;}try{await this.navigateState(next,[...this.visits,from]);}catch(error){this.navigating=false;this.pageEditor.notify(error instanceof Error?error.message:'Could not open the connected page.');}});this.queue=work;return;
    }
    if(next){this.replayHistory.push(clone(this.replayData));for(const effect of (passes?edge?.effects:[])||[])this.replayData[effect.key]=effect.value;publishShared(this.replayData);
      // Cancel or close means start over; moving on through a connection keeps what was entered.
      if(source==='modal:'+this.stateId+':close')for(const key of screenDataKeys(this.workflow.states.find(state=>state.id===this.stateId)?.operations||[]))delete this.replayData[key];
      this.visits.push(this.stateId);this.stateId=next;this.selected=null;this.render(true);this.renderer.owned.get(`view:${next}`)?.scrollIntoView?.({behavior:'smooth',block:'center'});void this.rememberLivePosition().catch(()=>{/* The position is saved again at the next change. */});}
    else if(!this.replay){const el=this.renderer.owned.get(source);if(el)this.select(el);}
  }
  private commit(next:Workflow,nextState=this.stateId,group?:string,repaint=true) {const validated=validateWorkflow(next);if(!group||group!==this.historyGroup)this.history.push(this.workflow,this.stateId);this.historyGroup=group;this.workflow=validated;this.workflow.updatedAt=new Date().toISOString();this.stateId=nextState;this.dirty=true;if(repaint)this.render(true);this.scheduleDraft();}
  private scheduleDraft(){
    if(this.destroyed)return;    clearTimeout(this.draftTimer);this.draftPending=true;this.draftTimer=setTimeout(()=>{this.draftPending=false;const work=this.queue.then(()=>this.checkpoint());this.queue=work.catch(this.gestureError);},500);
  }
  /** The dimming around a prototype modal is only a shadow, so the real page behind it is still there. A click on it must never reach the application. */
  /** A click Wandel takes over is the whole press: the app never sees its pointer or mouse events either, as it never sees the click. A copy of an app's menu item has none of the app's handlers, so letting the press through let the page act on it as on any other spot (closing the card it sits in). */
  private pressGuard=(event:Event)=>{
    if(this.renderer.forwarding||this.selecting||!this.projectionActive||!this.enabled)return;
    const origin=event.composedPath()[0];if(!(origin instanceof Element))return;
    const found=this.renderer.behaviors.forClick(origin);if(!found||Behaviors.additive(found))return;
    event.stopImmediatePropagation();
  };
  /** After Wandel's own item in an app's menu runs, the menu closes as it does after any pick: its opener is pressed again, the way a person closes it. */
  private closeHostMenu(el:Element){
    if(!el.closest('[data-dx-owned]'))return;const menu=el.closest<HTMLElement>('[role=menu],[role=listbox]');if(!menu||menu.closest('[data-dx-owned]'))return;
    const byId=(id:string|null)=>id?document.getElementById(id):null,opener=(menu.id?document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(menu.id)}"]`):null)||byId(menu.getAttribute('aria-labelledby'));
    if(!opener||opener.getAttribute('aria-expanded')!=='true'||menu.contains(opener))return;
    queueMicrotask(()=>{if(!opener.isConnected||opener.getAttribute('aria-expanded')!=='true')return;this.renderer.forwarding=true;try{firePress(opener);}finally{this.renderer.forwarding=false;}});
  }
  /** Presses an element for real and waits for the page to settle, as a person would before the next click. */
  /** Names a clicked control the same way each time the checks run, though the component may have been drawn again. */
  private clickKey(el:HTMLElement){const own=!!el.closest('[data-dx-code]'),label=(el.getAttribute('aria-label')||el.textContent||'').replace(/\s+/g,' ').trim().slice(0,60)||el.tagName.toLowerCase();return {own,label,key:(own?'own ':'app ')+label};}
  /** For a component that joined one of the app's groups: what the app shows for each of its own items with the component
   * off. Only when nothing else on this screen has been changed, since another change may alter that on purpose. */
  private async appByItself(host:HTMLElement):Promise<AppShows>{
    const group=groupAround(host);if(!group||group.app.some(el=>el.closest('a[href],[type=submit]')||risky.test(this.clickKey(el).label))||renderLineage(this.workflow,this.stateId).flatMap(state=>state.operations).length!==1)return new Map();
    this.previewOriginal=true;this.render(true);
    try{return await whatAppShows(group.app,el=>this.press(el));}catch{return new Map();}
    finally{this.previewOriginal=false;this.render(true);}
  }
  /** Everything Wandel tries on a component: the checks the AI wrote, with real clicks through the app's own handlers, then
   * Wandel's group test. Values they set are put back afterwards. */
  private async tryComponent(op:CodeOperation,host:HTMLElement,checks:string,press:(el:HTMLElement)=>Promise<void>,timeout?:number,appShows?:AppShows):Promise<string[]>{
    const region=(host.parentElement?.closest('section,article,main,[role=main],[role=dialog]')||host.parentElement)!;
    const named=(path?:string)=>{try{return path?this.root.querySelector<HTMLElement>(path):null;}catch{return null;}};
    const clickable=(el:HTMLElement)=>!el.closest('a[href],[type=submit]')&&(!!el.closest('[data-dx-code]')||region.contains(el)||Object.values(op.refs).some(path=>!!named(path)?.contains(el)));
    const values={...this.replayData};
    try{return await this.renderer.trial(async()=>[...await runChecks(checks,{root:this.root,press,element:name=>named(op.refs[name]),clickable},timeout),...await checkGroup(host,press,appShows)]);}
    finally{for(const key of Object.keys(this.replayData))delete this.replayData[key];Object.assign(this.replayData,values);this.render(true);}
  }
  /** Goes through the same clicks again, holding after each one worth a picture until the panel asks for the next. */
  private startWalk(){
    const tried=this.codeTried,op=tried&&componentsOn(this.workflow,this.stateId).find(item=>item.id===tried.id),host=op&&[...this.root.querySelectorAll<HTMLElement>('[data-dx-code]')].find(el=>el.dataset.dxOwned===op.id);
    if(!tried||!op||!host||!tried.shots.length)return;
    const wanted=new Set(tried.shots);let stopped=false,tell:(label:string|null)=>void=()=>{},go:()=>void=()=>{},finished=false;
    const press=async(el:HTMLElement)=>{
      const {key,own,label}=this.clickKey(el);
      // A second run never repeats an app click that could change real data.
      if(stopped||!own&&risky.test(label)){stopped=true;throw new Error('The walk ended.');}
      if(wanted.has(key))this.reveal(el);
      await this.press(el);if(!wanted.delete(key))return;
      await new Promise(resolve=>setTimeout(resolve,300));// let transitions finish before the picture
      await new Promise<void>(resolve=>{const limit=setTimeout(()=>{stopped=true;resolve();},20000);go=()=>{clearTimeout(limit);resolve();};tell(`After clicking “${label}”${own?'':' (the app’s own)'}`);});
      if(stopped)throw new Error('The walk ended.');
    };
    let done:Promise<void>|undefined;
    const walk={
      next:()=>finished?Promise.resolve(null):new Promise<string|null>(resolve=>{tell=resolve;
        if(done)go();else done=this.tryComponent(op,host,tried.checks,press,90000).then(()=>{},()=>{}).then(()=>{finished=true;this.scrollBack();if(this.walk===walk)this.walk=null;tell(null);});}),
      stop:async()=>{stopped=true;go();await done;if(this.walk===walk)this.walk=null;},
    };
    this.walk=walk;
  }
  /** Scrolls an element into view if it isn't, remembering where the page was. */
  private reveal(el:HTMLElement){
    const box=el.getBoundingClientRect();if(box.top>=0&&box.left>=0&&box.bottom<=innerHeight&&box.right<=innerWidth)return;
    if(!this.codeScroll.length){for(let node=el.parentElement;node;node=node.parentElement)this.codeScroll.push({el:node,top:node.scrollTop,left:node.scrollLeft});}
    el.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant' as ScrollBehavior});
  }
  private scrollBack(){for(const {el,top,left} of this.codeScroll.splice(0)){el.scrollTop=top;el.scrollLeft=left;}}
  private async press(el:HTMLElement){firePress(el);await settle();}
  private modalGuard=(event:Event)=>{
    if(!this.runningConnections)return;
    const state=this.workflow.states.find(entry=>entry.id===this.stateId);if(state?.presentation!=='modal'&&state?.presentation!=='drawer')return;
    const dialog=this.renderer.owned.get('view:'+this.stateId);if(!dialog?.isConnected)return;
    for(const node of event.composedPath())if(node===dialog||node instanceof Element&&node.closest('[data-dx-ignore]'))return;
    event.preventDefault();event.stopImmediatePropagation();
  };
  /** Whether another tab saved this workflow after this tab last read or wrote it. */
  private async changedElsewhere(){
    if(this.staleTab)return true;
    const id=this.workflow.id,known=this.savedStamp?.id===id?this.savedStamp.updatedAt:this.record?.draft.id===id?this.record.draft.updatedAt:undefined;
    if(known===undefined)return false;
    const stored=await this.repository.get(id);
    return !!stored&&stored.draft.updatedAt!==known;
  }
  private warnStale(){
    if(this.staleTab)return;this.staleTab=true;clearTimeout(this.draftTimer);this.draftPending=false;
    // Its own element: the editor's bar and messages change with the selection and mode, and this must stay until the tab reloads.
    const banner=document.createElement('div'),text=document.createElement('span'),reload=document.createElement('button');
    banner.dataset.dxIgnore='true';banner.setAttribute('role','alert');banner.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:12px;max-width:min(640px,calc(100vw - 32px));padding:10px 14px;border-radius:10px;background:#3a2a06;color:#fff;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px #0004;';
    text.textContent=staleTabMessage;reload.type='button';reload.textContent='Reload this tab';reload.style.cssText='flex:none;padding:6px 10px;border:0;border-radius:6px;background:#fff;color:#3a2a06;font:600 13px system-ui,sans-serif;cursor:pointer;';reload.onclick=()=>location.reload();
    banner.append(text,reload);document.documentElement.append(banner);this.staleBanner=banner;this.emit();
  }
  /** Returning to a tab shows the warning before any work is done here. */
  private checkStale=()=>{if(document.visibilityState!=='visible'||this.destroyed||this.staleTab)return;void this.changedElsewhere().then(changed=>{if(changed&&!this.destroyed)this.warnStale();}).catch(()=>{/* A failed check is repeated by the next save. */});};
  get viewer(){return !!this.options.viewer;}
  private async checkpoint(remember=true){
    if(this.options.viewer)return;
    if(this.destroyed||this.navigating||this.leaving)return;clearTimeout(this.draftTimer);
    if(await this.changedElsewhere()){this.warnStale();return;}
    const record:SavedRecord={draft:clone(this.workflow),enabled:this.enabled,currentVersion:this.record?.currentVersion||0,versions:this.record?.versions||[]};
    await this.repository.put(record);this.savedStamp={id:record.draft.id,updatedAt:record.draft.updatedAt};await this.repository.setActive(record.draft);this.persistHistory();
    if(remember)await this.rememberLivePosition();
    this.library=await this.repository.list(this.url.origin,routeOf(this.url));this.emit();
  }
  /** Set once the chat is used on this page. Before, a page where the user only talked to Wandel wasn't kept in the flow, so
   * moving to the next page (Activity 4 → Activity 5) started a new flow and the AI lost the page it had just looked at. */
  private assistantUsed=false;
  private async rememberLivePosition(){if(!this.navigationError&&!this.navigating&&(this.liveSession||this.dirty||this.record||this.workflow.edges.length||this.assistantUsed))await this.options.liveNavigation?.remember?.({workflowId:this.workflow.id,stateId:this.stateId,visits:this.visits.slice(-60),mode:this.mode()==='closed'?'edit':this.mode() as 'edit'|'interact'|'replay',minimized:this.panelMinimized,...(this.sharedExperience?{shared:true}:{}),dialogs:this.liveDialogs});}
  scopedSelection(scope:'element'|'section'|'page'='element'){
    const selected=this.findSelected();if(!selected)throw new Error('Select an element first.');
    const target=scope==='page'?this.root:scope==='section'?sectionTarget(selected,this.root):selected;
    return describe(target,this.renderer.idFor(target));
  }
  highlightScope(scope:'element'|'section'|'page'){this.selectionElement=resolve(this.scopedSelection(scope).locator,this.root,this.renderer.owned);this.paintSelection();}
  isPreviewingLayouts(){return Boolean(this.closeLayouts);}
  async promptHere(prompt:string,scope:'element'|'section'|'page'){
    if(duplicateIntent(prompt))return this.dispatch({type:'copyPrompt',prompt});
    if(isSettingsRequest(prompt))return this.dispatch({type:'settingsPrompt',prompt});
    if(/(?:generate|show|create).*(?:layouts?|alternatives)|^reimagine (?:this|this section)[.!]?$/i.test(prompt)){this.openLayouts(/\b5\b|five/i.test(prompt)?5:3);return this.snapshot();}
    const current=this.snapshot(),selection=this.scopedSelection(scope);
    const choices=choicePlan(prompt);
    if(choices)return this.dispatch({type:'prompt',prompt,scope,plan:choices,context:{workflowId:current.workflow.id,stateId:current.stateId,selection:JSON.stringify(current.selected?.locator)}});

    let local=false;try{if(/\b(flow|workflow|journey|multi.step|screens?|feature|approve|reject|dropdown|menu|tabs?|switch|toggle|options|validation|cards?)\b/i.test(prompt))throw new Error('Plan a flow');const target=resolve(selection.locator,this.root,this.renderer.owned);if(target){promptOperations(prompt,undefined,target,selection.locator,this.root,this.renderer.owned);local=true;}}catch{/* Broader requests use the connected planner. */}
    if(freeBuild&&!local)throw new Error('This local release supports quick edits such as Add Review beside this, Rename this to Review, and Make this red. Build connected steps using On click.');
    const plan=!local&&this.options.requestPlan?await this.options.requestPlan(prompt,selection):undefined;
    return this.dispatch({type:'prompt',prompt,scope,plan,context:{workflowId:current.workflow.id,stateId:current.stateId,selection:JSON.stringify(current.selected?.locator)}});
  }
  openLayouts(count=3){
    if(!this.isAuthoring())throw new Error('Return to Edit and select a section.');
    const selected=this.findSelected();if(!selected)throw new Error('Select a section first.');
    const target=selected.children.length>=2?selected:sectionTarget(selected,this.root),selection=describe(target,this.renderer.idFor(target));
    if(target===this.root)throw new Error('Select a section inside the page, rather than the entire document.');
    if(!resolve(selection.locator,this.root,this.renderer.owned))throw new Error('This section cannot be identified reliably. Select a smaller section or one with a distinct heading.');
    const expected=JSON.stringify(this.workflow),state=this.stateId;
    this.closeLayouts?.();this.closeLayouts=chooseLayout(target,count,(copy,name,sources)=>{
      const work=this.queue.then(()=>{
        if(JSON.stringify(this.workflow)!==expected||this.stateId!==state||!this.isAuthoring())throw new Error('The workflow changed while previewing. Generate layouts again.');
        if(resolve(selection.locator,this.root,this.renderer.owned)!==target)throw new Error('The original section changed. Select it again.');
        // Apply layout styles to the original nodes. Keeping their identities
        // preserves connections, entered values and native component handlers.
        let next=clone(this.workflow);
        for(const part of copy){const node=sources.get(part.id);if(!node||!node.isConnected)continue;const locator=describe(node,this.renderer.idFor(node)).locator;if(resolve(locator,this.root,this.renderer.owned)!==node)throw new Error('A section item changed while previewing. Generate layouts again.');const style=Object.fromEntries(Object.entries(part.style).filter(([key,value])=>getComputedStyle(node).getPropertyValue(key)!==value));if(Object.keys(style).length)next=addOperation(next,this.stateId,OperationSchema.parse({id:uid(),kind:'appearance',target:locator,style}));}
        this.commit(next);if(target.isConnected)this.select(target);this.emit();
      });this.queue=work.catch(this.gestureError);
    },()=>{this.closeLayouts=undefined;});
  }
  dispatch(command:Command):Promise<Snapshot> {
    if(command.type==='connectionAction')return this.pageEditor.connectionAction(command.change).then(()=>this.snapshot());
    const work=this.queue.then(()=>this.execute(command));this.queue=work.catch(()=>undefined);
    if(!['snapshot','publicSnapshot','pause','reloadTab'].includes(command.type))void work.then(()=>this.schedulePageCopy(),()=>{});
    return work;
  }
  dispatchAt(selection:Selection,workflowId:string,stateId:string,command:Command):Promise<Snapshot>{
    const work=this.queue.then(()=>{
      if(this.workflow.id!==workflowId||this.stateId!==stateId)throw new Error('The workflow changed. Select the element again.');
      this.selected=selection;return this.execute(command);
    });this.queue=work.catch(()=>undefined);return work;
  }
  mode():'edit'|'interact'|'replay'|'closed'{return !this.projectionActive?'closed':this.replay?'replay':this.interacting?'interact':'edit';}
  isAuthoring(){return this.selecting;}
  findSelected(){return this.selected?resolve(this.selected.locator,this.root,this.renderer.owned):null;}
  private async execute(c:Command):Promise<Snapshot> {
    if(this.destroyed)throw new Error('Wandel was disconnected. Reload this page to reconnect.');
    // Anything but looking ends a walk first, so the page is back as it was.
    if(this.walk&&!['codeWalk','assistantContext','snapshot'].includes(c.type))await this.walk.stop();
    if(c.type==='resumeWorkflow'){await this.resumeLive();return this.snapshot();}
    if(c.type==='dismissResumeChoice'){this.pausedWorkflow=null;await this.options.liveNavigation?.clear();this.emit();return this.snapshot();}
    if(c.type==='continueWorkflowHere'){
      // This page joins the paused workflow as another live application screen.
      const paused=this.pausedWorkflow;if(!paused)throw new Error('There is no paused workflow to continue.');
      const record=await this.repository.get(paused.workflowId);if(!record)throw new Error('The paused workflow draft is unavailable. Open it from Saved workflows.');
      if(record.draft.origin!==this.url.origin)throw new Error('Continue a workflow only on pages of the same application.');
      const next=clone(record.draft);if(next.states.length>=next.maxStates)throw new Error('This workflow has reached its screen limit. Start a new workflow for this page.');
      const id=uid();next.states.push({id,title:(document.title||routeOf(this.url)).slice(0,120),parent:paused.stateId,view:'base',liveURL:this.url.href,operations:[]});
      this.workflow=validateWorkflow(next);this.record=record;this.stateId=id;this.visits=[...paused.visits,paused.stateId].slice(-60);this.liveDialogs={};this.liveSession=true;this.pausedWorkflow=null;this.navigationError='';
      this.dirty=true;this.history=await this.historyFor(this.workflow.id);this.selected=null;this.render(true);await this.checkpoint();return this.snapshot();
    }
    if(this.navigationError&&!['snapshot','new','reset'].includes(c.type))throw new Error(this.navigationError);
    if(['reset','new'].includes(c.type)){this.navigationError='';this.pausedWorkflow=null;await this.options.liveNavigation?.clear();this.liveSession=false;}
    if(this.dragData&&c.type!=='snapshot')this.cancelDrag();
    const editing=['appearance','alignText','insertElement','fieldSettings','pasteStyle','image','prompt','text','child','link','undo','redo','style','remove','move','drag','duplicateElement','copyPrompt','mirror'];
    if(this.staleTab&&[...editing,'assistantApply','connect'].includes(c.type))throw new Error(staleTabMessage);
    if(c.type==='reloadTab'){location.reload();return this.snapshot();}
    if(c.type==='publicSnapshot'){
      // The copy is the page itself; the prototype's own changes run on top of it when viewed.
      const copies=await this.options.pageCopies?.read(this.workflow.id).catch(()=>[])||[];
      const showing=this.previewOriginal;this.previewOriginal=true;this.render(true);
      try{
        // The app's own switches (a slider's items, tabs) are clicked once and recorded, so they still respond in the link.
        const native=await captureNative(document,this.workflow,this.renderer.owned,this.stateId).catch(()=>({variants:[],opened:[],stamps:{},cleanup:()=>{}}));
        try{return {...this.snapshot(),publicSnapshot:publicSnapshot(document,this.workflow,this.renderer.owned,c.mask,this.url.href,this.stateId,copies,native.variants,native.opened,native.stamps)};}
        finally{native.cleanup();}
      }
      finally{this.previewOriginal=showing;this.render(true);}
    }
    if(editing.includes(c.type)&&this.replay)throw new Error('Return to Edit to change the workflow.');
    if(['appearance','alignText','insertElement','fieldSettings','pasteStyle','image','prompt','text','child','link','style','remove','move','drag','duplicateElement','copyPrompt','mirror'].includes(c.type)&&!this.enabled)throw new Error('Enable the workflow before editing.');
    if(c.type==='connectionAnchor'){this.pageEditor.connectionAnchor(c.ratio);return this.snapshot();}
    if(c.type==='snapshot')return this.snapshot();
    if(c.type==='previewOriginal'){this.previewOriginal=c.value;this.cancelDrag();this.selected=null;this.hovered=null;this.closeComparison?.();this.render(true);return this.snapshot();}
    if(c.type==='compareOriginal'){
      const showingOriginal=this.previewOriginal;this.closeComparison?.();
      let current:ReturnType<typeof captureScreen>,original:ReturnType<typeof captureScreen>;const currentGeometry=new Map<string,CaptureRect>(),originalGeometry=new Map<string,CaptureRect>();
      try{this.previewOriginal=false;this.render(true);current=captureScreen(document,this.url,this.renderer.owned.get('view:'+this.stateId)||this.root,currentGeometry);this.renderer.reset();original=captureScreen(document,this.url,this.root,originalGeometry);}finally{this.previewOriginal=showingOriginal;this.render(true);}
      this.closeComparison=compareScreens(original!,current!,originalGeometry,currentGeometry);return this.snapshot();
    }
    if(this.previewOriginal&&!['pause','closeEditor','minimizePanel','restorePanel','checkpointDraft'].includes(c.type))throw new Error('Return to your changes before editing the prototype.');
    if(c.type==='tagPage'){const title=c.title.trim();if(!title||title.length>300)throw new Error('Enter a page name.');const next=clone(this.workflow),state=next.states.find(state=>state.id===this.stateId)!;state.title=title;state.tagged=true;this.commit(next);return this.snapshot();}
    if(c.type==='createPage'){
      if(!/^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(c.route)||c.route.length>200)throw new Error('Use a prototype route such as /feedback.');
      if(this.workflow.states.some(state=>state.virtualRoute===c.route))throw new Error('That prototype page already exists in Your flow.');
      if(this.workflow.states.length>=this.workflow.maxStates)throw new Error('This workflow has reached its screen limit.');
      const next=clone(this.workflow),id=uid(),title=c.title?.trim()||c.route.split('/').filter(Boolean).join(' ')||'New page';
      next.states.push({id,title,parent:this.stateId,view:'panel',presentation:'screen',virtualRoute:c.route,tagged:true,design:{...captureDesign(this.findSelected()||this.root.querySelector<HTMLElement>('h1,h2,h3,button,[role=button]')||this.root),surface:{'background-color':'#fff',color:'#242333','font-family':'system-ui, sans-serif','font-size':'16px','font-weight':'400',padding:'32px'}},operations:[]});
      this.previewOriginal=false;this.selected=null;this.interacting=true;this.projectionActive=true;this.picking=false;this.replay=false;this.commit(next,id);return this.snapshot();
    }

    if(c.type==='checkpointDraft'){await this.checkpoint();if(c.navigating){clearTimeout(this.draftTimer);this.navigating=true;}return this.snapshot();}
    if(c.type==='cancelWorkflowNavigation'){if(this.workflow.id===c.workflowId)this.navigating=false;return this.snapshot();}
    if(c.type==='codeContext'||c.type==='codeApply'||c.type==='codeExplore'||c.type==='codeWalk'||c.type==='codeRestore'){
      if(!assistantEnabled&&!this.options.assistantEnabled)throw new Error('The offline build supports local editing. Open regular Wandel for conversational edits.');
      // Code mode: the AI sees the page as cleaned HTML with the page's styles, and answers with one component.
    // The AI looking before it builds: elements in detail, real clicks on app controls and what they changed, sandboxed scripts.
    if(c.type==='codeExplore'){
      this.interacting=true;
      const values={...this.replayData};let found:Awaited<ReturnType<typeof explore>>;
      try{found=await this.renderer.trial(()=>explore(c.steps,{root:this.root,refs:this.codeRefs,press:el=>this.press(el),reveal:el=>this.reveal(el)}));}
      finally{for(const key of Object.keys(this.replayData))delete this.replayData[key];Object.assign(this.replayData,values);this.render(true);}
      return {...this.snapshot(),codeExplored:found};
    }
    if(c.type==='codeWalk'){
      if(c.start){await this.walk?.stop();this.startWalk();}
      const label=await this.walk?.next()??null;
      return {...this.snapshot(),codeWalk:label===null?null:{label}};
    }
    if(c.type==='codeContext'){
      this.scrollBack();
      const page=pageForAI(this.root,{focus:this.findSelected()});this.codeRefs=page.refs;
      const components=componentsOn(this.workflow,this.stateId).map(op=>({id:op.id,title:op.title,html:op.html,css:op.css,js:op.js,refs:Object.keys(op.refs)}));
      const focus=this.findSelected(),selected=focus?[...page.refs].find(([,el])=>el===focus)?.[0]:undefined;
      return {...this.snapshot(),codePage:{url:this.url.href,title:document.title.slice(0,300),viewport:{width:innerWidth,height:innerHeight},html:page.html,css:page.css,components,...(selected?{selected}:{})}};
    }
    if(c.type==='codeRestore'){
      const op=this.codePlaced.get(c.token);if(!op)throw new Error('That version is no longer available.');
      this.authoring=true;this.projectionActive=true;this.replay=false;this.interacting=true;
      this.commit(withComponent(this.workflow,this.stateId,op),this.stateId);this.emit();
      return {...this.snapshot(),codeResult:{id:op.id,problems:[]}};
    }
    if(c.type==='codeApply'){
      this.authoring=true;this.projectionActive=true;this.replay=false;this.interacting=true;this.picking=false;this.dragging=false;
      const existing=c.answer.replaces?componentsOn(this.workflow,this.stateId).find(op=>op.id===c.answer.replaces):undefined;
      if(c.answer.replaces&&!existing)throw new Error(`There is no component “${c.answer.replaces}” on this screen to change.`);
      const op=componentOperation(c.answer,this.codeRefs,this.root,existing);
      this.codePlaced.set(c.token,op);if(this.codePlaced.size>12)this.codePlaced.delete(this.codePlaced.keys().next().value!);
      const checkpoint={token:c.token,before:this.workflow,stateId:this.stateId,dirty:this.dirty,past:[...this.history.past],future:[...this.history.future]};
      const known=new Set(this.unresolved);this.codeTried=null;
      this.commit(withComponent(this.workflow,this.stateId,op),this.stateId);
      const problems=this.unresolved.filter(issue=>!known.has(issue)&&/component|script/i.test(issue));
      const host=[...this.root.querySelectorAll<HTMLElement>('[data-dx-code]')].find(el=>el.dataset.dxOwned===op.id);
      if(!problems.length&&!host)problems.push('The component didn’t appear on the page: its place wasn’t found.');
      let facts:string[]=[];
      if(!problems.length&&host){
        const appShows=await this.appByItself(host);
        facts=[...appShows].filter(([,texts])=>texts.length).map(([item,texts])=>`Fact about the app, not a problem: with nothing added, clicking its ${this.clickKey(item).label} shows “${texts[0].slice(0,160)}”. If a check expects something else there, the check is wrong.`).slice(0,4);
        const placed=[...this.root.querySelectorAll<HTMLElement>('[data-dx-code]')].find(el=>el.dataset.dxOwned===op.id)||host;
        const clicked=new Map<string,boolean>();
        problems.push(...await this.tryComponent(op,placed,c.checks,async el=>{const {key,own}=this.clickKey(el);clicked.set(key,own);await this.press(el);},undefined,appShows));
        // Worth a picture: the component's own controls first, then the app's it works with; four at most.
        const own=[...clicked].filter(([,mine])=>mine).map(([key])=>key),app=[...clicked].filter(([,mine])=>!mine).map(([key])=>key);
        this.codeTried={id:op.id,checks:c.checks,shots:[...own.slice(0,app.length?3:4),...app].slice(0,4)};
        problems.push(...(this.renderer.codeReport().find(report=>report.id===op.id)?.errors||[]).map(error=>'While it ran: '+error));
      }
      this.assistantCheckpoint={...checkpoint,after:JSON.stringify(this.workflow)};
      this.emit();return {...this.snapshot(),codeResult:{id:op.id,problems:[...new Set(problems)].slice(0,8),...(facts.length?{facts}:{})}};
    }
    }
    if(c.type.startsWith('assistant')){
      if(!assistantEnabled&&!this.options.assistantEnabled)throw new Error('The offline build supports local editing. Open regular Wandel for voice and conversational edits.');
      // Chat can inspect a page even when its prototype overlay is off.
      if(c.type==='assistantApply')this.enabled=true;
      this.assistant??=new AssistantController(this.root,this.renderer.owned);
      if(c.type==='assistantContext'&&c.chat&&!this.assistantUsed){this.assistantUsed=true;if(!this.record)await this.checkpoint();else await this.rememberLivePosition();}
      if(c.type==='assistantClearCopy'){await clearCopy();return this.snapshot();}
      if(c.type==='assistantCopy'){
        // Puts an element the AI found on Wandel's clipboard, the same one a user's "Copy from page" fills, so it can be
        // pasted on another screen or tab. Nothing on the page changes.
        const el=this.assistant?.collector.get(c.ref);if(!el)throw new Error('That element is no longer on the page.');
        await holdCopy(el);return this.snapshot();
      }
      if(c.type==='assistantContext'){
        if(c.chat){const inactive=!this.projectionActive;this.cancelDrag();this.interacting=true;this.projectionActive=true;this.picking=false;this.dragging=false;this.replay=false;this.outline.style.display='none';if(inactive||this.workflow.states.find(state=>state.id===this.stateId)?.view==='panel'&&!this.renderer.owned.get('view:'+this.stateId)?.isConnected)this.render();}
        this.assistant.collect(this.workflow,this.stateId,this.selected,this.hovered,c.inspect,c.instruction);
      }
      if(c.type==='assistantProjectContext'){if(c.context?.text.trim())this.workflow.projectContext=ProjectContextSchema.parse(c.context);else delete this.workflow.projectContext;this.dirty=true;this.scheduleDraft();}
      if(c.type==='assistantRemember'){this.workflow.assistantMemory=AssistantMemorySchema.parse(c.memory);this.dirty=true;this.scheduleDraft();}
      if(c.type==='assistantReset')this.assistant.reset();
      if(c.type==='assistantStyle')this.assistant.style(c.ref);
      if(c.type==='assistantCandidates')this.assistant.highlight(c.refs);
      if(c.type==='assistantCandidate'){this.assistant.clearHighlights();const node=this.assistant.collector.get(c.ref);this.select(node);}
      if(c.type==='assistantRollback'){
        const checkpoint=this.assistantCheckpoint;
        if(!checkpoint||checkpoint.token!==c.token||checkpoint.after!==JSON.stringify(this.workflow))throw new Error('The workflow changed after the preview; automatic rollback was skipped to preserve newer work.');
        this.workflow=checkpoint.before;this.stateId=checkpoint.stateId;this.dirty=checkpoint.dirty;this.history.past=checkpoint.past;this.history.future=checkpoint.future;this.selected=null;this.assistantCheckpoint=null;this.assistant.rollback();this.render(true);this.scheduleDraft();
      }
      if(c.type==='assistantApply'){
        // Render conversational changes without enabling visual selection or
        // drag handles. Only the explicit Edit command enters visual editing.
        this.authoring=true;this.projectionActive=true;this.replay=false;this.interacting=true;this.picking=false;this.dragging=false;

        const previousTarget=this.selected?resolve(this.selected.locator,this.root,this.renderer.owned):null;
        const previousOwned=[...this.renderer.owned].find(([,node])=>node===previousTarget)?.[0];
        const checkpoint={token:c.token,before:this.workflow,stateId:this.stateId,dirty:this.dirty,past:[...this.history.past],future:[...this.history.future]};
        let flagged='',planChecks:(()=>void)|undefined;
        const result=await this.assistant.apply(c.plan,c.token,this.workflow,this.stateId,async(next,stateId,verify)=>{
          const previous=this.workflow,previousState=this.stateId,dirty=this.dirty,past=[...this.history.past],future=[...this.history.future];
          // Cosmetic layout issues (clipping, spilling past a container, overlap) keep the change and flag it; only a change that did not render rolls back.
          let cosmetic='';
          const serious=(issue:string)=>!/clipped|beyond a clipping container|overlap/i.test(issue);
          try{this.commit(next,stateId);
          // Earlier edits may belong to a view that isn't open now. Their missing targets say nothing about this change, so only problems it caused can reject it.
          let known=new Set<string>();
          if(this.unresolved.some(serious)){this.commit(previous,previousState);known=new Set(this.unresolved);this.history.past=[...past];this.history.future=[...future];this.commit(next,stateId);}
          const caused=this.unresolved.filter(issue=>!known.has(issue)),fatal=caused.filter(serious);if(fatal.length)throw new Error('Preview could not be applied: '+fatal[0]);cosmetic=caused[0]||'';await new Promise<void>(resolve=>{const fallback=setTimeout(resolve,300);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);resolve();}));});
          // A menu or dialog that is still opening reports its contents as clipped; only a clip that remains once it settles is worth a warning.
          if(/clipped|beyond a clipping container/i.test(cosmetic)){await new Promise(resolve=>setTimeout(resolve,500));cosmetic=inspectLayout(this.renderer.owned.values()).find(issue=>/clipped|beyond a clipping container/i.test(issue))||'';}}
          catch(error){this.workflow=previous;this.stateId=previousState;this.dirty=dirty;this.history.past=past;this.history.future=future;this.render(true);throw new Error(rolledBackPreview+(error instanceof Error?error.message:'The preview did not pass verification.'));}
          // Layout checks are evidence for AI review, not automatic rollback decisions.
          planChecks=verify;try{verify();}catch(error){flagged=error instanceof Error?error.message:'A layout check did not pass.';}
          // Try what was built, as a person would, before saying it is done; problems go back to the planner to fix.
          if(!flagged){const before=new Set(previous.states.flatMap(state=>state.operations.map(op=>op.id)));const added=next.states.flatMap(state=>state.operations).filter(op=>!before.has(op.id));
           if(added.some(op=>op.kind==='behavior')){let tried:string[]=[];
            // First the whole journey with real clicks, through the app's own handlers too; then each behavior on its own.
            const values={...this.replayData};try{tried=await this.renderer.trial(()=>journey(added,this.renderer.behaviors,this.root,{press:el=>this.press(el),skip:el=>this.renderer.sourcesFor(el).some(source=>!!this.lead(source,'click'))}));}finally{for(const key of Object.keys(this.replayData))delete this.replayData[key];Object.assign(this.replayData,values);this.render(true);}
            if(!tried.length)try{tried=this.renderer.rehearse(added);}finally{this.render(true);}if(tried.length)flagged='Tried it and it doesn’t work yet: '+tried.slice(0,3).join(' ');}}
          if(!flagged&&cosmetic)flagged=cosmetic;
        });
        this.assistantCheckpoint={...checkpoint,after:JSON.stringify(this.workflow)};this.revealChecks=planChecks?{verify:planChecks,workflow:this.assistantCheckpoint.after}:null;
        if(result.view){const heading=this.renderer.owned.get('heading:'+result.view);if(heading)this.select(heading);}
        const recent=result.view?null:this.assistant.collector.recent.at(-1);if(recent){try{this.select(this.assistant.collector.get(recent));}catch{this.selected=null;}}else if(!result.view){const retained=previousOwned?this.renderer.owned.get(previousOwned):previousTarget;if(retained?.isConnected)this.select(retained);else this.selected=null;}
        if(flagged){this.emit();throw new Error(keptPreview+flagged);}
      }
      this.emit();return this.snapshot();
    }

    // Before the result screenshot, an off-screen change is scrolled into view so the review can see it.
    if(c.type==='revealChange'){const node=this.findSelected();if(!node)return this.snapshot();const r=node.getBoundingClientRect(),off=r.top<0||r.bottom>innerHeight||r.right<=0||r.left>=innerWidth;if(off){node.scrollIntoView({block:r.height>innerHeight?'start':'center',inline:'nearest'});await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));}return {...this.snapshot(),revealed:off};}
    if(c.type==='minimizePanel'){
      await this.checkpoint();this.cancelDrag();if(!this.runningConnections)this.replayData=this.defaults();this.panelMinimized=true;this.outline.style.display='none';this.emit();
      try{await this.rememberLivePosition();await this.options.requestClose?.();}catch(error){this.panelMinimized=false;this.emit();throw error;}return this.snapshot();
    }
    if(c.type==='restorePanel'){
      this.restoringPanel=true;try{await this.options.requestConnections?.();}catch(error){this.restoringPanel=false;throw error;}this.panelMinimized=false;this.emit();return this.snapshot();
    }
    if(c.type==='interact'){await this.enterInteract();return this.snapshot();}
    if(c.type==='openControl'){
      // One level deep: opens a card, modal, menu, tab or expander of the app so the assistant can see and change what it shows. Never anything that changes data or leaves the page.
      const el=this.assistant?.collector.get(c.ref);if(!el)throw new Error('That control is no longer on the page.');
      const control=el.closest<HTMLElement>('button,summary,[role=button],[role=tab],[role=menuitem],[aria-haspopup],[aria-expanded],a')||el,label=(control.getAttribute('aria-label')||control.textContent||'').replace(/\s+/g,' ').trim();
      // A control that changes real data is clicked only after the user confirms that one click; the panel asks.
      if(!c.confirmed&&/\b(delete|remove|send|submit|save|pay|purchase|buy|checkout|publish|archive|log ?out|sign ?out|unsubscribe|cancel subscription|confirm|approve|reject)\b/i.test(label))throw new Error('CONFIRM:'+label.slice(0,80));
      // Links may open other pages of this app, never other sites.
      const link=control.closest<HTMLAnchorElement>('a[href]');if(link){const href=link.getAttribute('href')||'';if(!/^#|^javascript:void/.test(href)){let target:URL;try{target=new URL(href,location.href);}catch{throw new Error('That link can’t be opened.');}if(target.origin!==location.origin)throw new Error('That link goes to another site, so Wandel won’t follow it.');}}
      // The click reaches the app's own handler; Wandel's selection is bypassed as it is for forwarded clicks.
      this.renderer.forwarding=true;try{control.click();}finally{this.renderer.forwarding=false;}
      await new Promise<void>(resolve=>{let quiet:ReturnType<typeof setTimeout>;const done=()=>{watcher.disconnect();clearTimeout(limit);resolve();};const watcher=new MutationObserver(()=>{clearTimeout(quiet);quiet=setTimeout(done,450);});watcher.observe(document.documentElement,{subtree:true,childList:true,attributes:true});quiet=setTimeout(done,700);const limit=setTimeout(done,3500);});
      return this.snapshot();
    }
    if(c.type==='watch'){
      // The next real click opens something in the app; Wandel captures what appeared so a prototype can recreate it.
      this.stopWatch?.();await this.enterInteract();this.watching=true;this.watchError='';
      this.stopWatch=watchNextClick(result=>{this.watching=false;this.stopWatch=undefined;if('error' in result)this.watchError=result.error;else{this.watchError='';this.pageEditor.notify(`Captured: ${result.title}`);}this.emit();});
      this.pageEditor.notify('Click the control once in the page. Wandel is watching what opens.');this.emit();return this.snapshot();
    }
    if(c.type==='watchClear'){this.stopWatch?.();this.stopWatch=undefined;this.watching=false;this.watchError='';clearWatched();this.emit();return this.snapshot();}
    if(c.type==='closeEditor'){
      await this.checkpoint();await this.options.liveNavigation?.clear();this.liveSession=false;if(this.options.requestClose)await this.options.requestClose();this.authoring=false;this.suspend();this.emit();return this.snapshot();
    }
    if(c.type==='importScreen'){
      if(!this.isAuthoring())throw new Error('Return to Edit before choosing a destination.');
      const {workflow:next}=addCapturedScreen(this.workflow,this.stateId,c.screen);
      this.commit(next);this.emit();return this.snapshot();
    }
    if(c.type==='connect'){
      if(!this.isAuthoring())throw new Error('Return to Edit to connect views.');
      const spec=ConnectionSpecSchema.parse({to:c.to,newTitle:c.newTitle,screen:c.screen,event:c.event,conditions:c.conditions,otherwise:c.otherwise});
      const selected=this.findSelected();if(!selected||!this.selected)throw new Error('Select the source control again.');
      const target=selected.matches('button,a,[role="button"],[role="link"]')?selected:fieldFor(selected)||selected;
      if(!target||!eventsFor(target).includes(spec.event))throw new Error('Choose a supported event for this control.');
      for(const condition of spec.conditions)if(!fieldFor(resolve(condition.target,this.root,this.renderer.owned)))throw new Error('A condition field is missing. Select it again.');
      let next=clone(this.workflow),source=this.renderer.idFor(target)||this.renderer.triggerFor(target);
      if(!source){source=uid();next=addOperation(next,this.stateId,{id:uid(),kind:'trigger',target:describe(target).locator,source});}
      let to=spec.to;
      if(spec.screen){const captured=addLiveScreen(next,this.stateId,spec.screen);next=captured.workflow;to=captured.stateId;}
      if(spec.newTitle){const created=addChild(next,this.stateId,source,spec.newTitle);next=created.workflow;to=created.stateId;next.states.find(s=>s.id===to)!.design=captureDesign(selected);}
      if(!to||!next.states.some(s=>s.id===to))throw new Error('Choose a saved destination view.');
      const previous=next.edges.find(e=>e.from===this.stateId&&e.source===source);
      next.edges=next.edges.filter(e=>e.from!==this.stateId||e.source!==source);
      next.edges.push({id:uid(),from:this.stateId,source,to,event:spec.event,conditions:spec.conditions,...(spec.otherwise?{otherwise:spec.otherwise}:{}),...(previous?.to===to&&previous.effects?{effects:previous.effects}:{})});
      this.commit(next);await this.checkpoint();this.emit();return this.snapshot();
    }
    if(c.type==='replayConnection'){
      const edge=this.workflow.edges.find(e=>e.id===c.id);if(!edge)throw new Error('This connection no longer exists.');
      if(await this.navigateState(edge.from,[],'replay'))return this.snapshot();this.replayData=this.defaults();this.replayHistory=[];this.interacting=false;this.projectionActive=true;this.replay=true;this.picking=false;this.selected=null;this.stateId=edge.from;this.visits=[];this.render(true);return this.snapshot();
    }
    if(c.type==='appearance'){
      const target=this.findSelected(),locator=this.selected?.locator;if(!target||!locator)throw new Error('Select an element to style.');
      this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'appearance',target:locator,style:c.style})));
      const current=resolve(locator,this.root,this.renderer.owned);if(current)this.select(current);this.emit();return this.snapshot();
    }
    if(c.type==='alignText'){
      const target=this.findSelected();if(!target||!this.selected)throw new Error('Select text to align first.');
      const style=textAlignment(target,c),locator=this.selected.locator;
      this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'appearance',target:this.selected.locator,style})));
      const current=resolve(locator,this.root,this.renderer.owned);if(current)this.select(current);this.emit();return this.snapshot();
    }
    if(c.type==='cancelStyle'){this.styleClipboard=null;this.emit();return this.snapshot();}
    if(c.type==='copyStyle'){
      const el=this.findSelected();if(!el||!this.selected)throw new Error('Select the source element first.');
      this.styleClipboard={selection:clone(this.selected),style:readStyle(el)};this.emit();return this.snapshot();
    }
    if(c.type==='pasteStyle'){
      if(!this.styleClipboard||!this.selected)throw new Error('Ctrl/Cmd-click a source, then a destination.');
      const target=this.findSelected();if(!target)throw new Error('Select the destination again.');const locator=this.selected.locator;
      this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'appearance',target:this.selected.locator,style:this.styleClipboard.style})));
      const current=resolve(locator,this.root,this.renderer.owned);if(current)this.select(current);this.styleClipboard=null;this.emit();return this.snapshot();
    }
    if(c.type==='insertElement'){
      const target=this.findSelected();if(!target||!this.selected)throw new Error('Select where the new element should go.');
      const text=c.text?.trim()||({button:'New button',text:'Your text here',field:'New field',panel:'New section'}[c.kind]);
      const op=OperationSchema.parse({id:uid(),kind:'insert',target:this.selected.locator,position:c.position,node:{id:uid(),kind:c.kind,text,...(c.kind==='field'?{inputType:c.inputType||'text',...(c.inputType==='select'?{options:['Option 1','Option 2']}:{})}:{})}});
      const operations=nativeOperations([op],target);let next=this.workflow;for(const operation of operations)next=addOperation(next,this.stateId,operation);
      this.commit(next);if(op.kind==='insert'){const node=this.renderer.owned.get(op.node.id);if(node)this.select(node);}this.emit();return this.snapshot();
    }
    if(c.type==='fieldSettings'){
      const id=this.selected?.locator.owned?.replace(/:input$/,'');if(!id)throw new Error('Select a prototype field to change its type.');
      const next=clone(this.workflow),op=next.states.flatMap(s=>s.operations).find(op=>op.kind==='insert'&&op.node.id===id);
      if(op?.kind!=='insert'||op.node.kind!=='field'||op.node.copy)throw new Error('Select a field added with Wandel.');
      op.node.inputType=c.inputType;if(c.required!==undefined)op.node.required=c.required;if(c.options)op.node.options=c.options;if(c.radioGroup!==undefined)op.node.radioGroup=c.radioGroup;
      const validated=OperationSchema.parse(op);Object.assign(op,validated);this.commit(next);const node=this.renderer.owned.get(id);if(node)this.select(node);this.emit();return this.snapshot();
    }

    if(c.type==='selectDestination'){
      if(this.replay)throw new Error('Return to Edit before choosing a destination.');
      if(!c.prompt.trim()||c.prompt.length>2000)throw new Error('Describe a change under 2,000 characters.');
      if(this.selected&&!this.findSelected())throw new Error('The selected section is no longer available. Select it again.');
      if(!this.selected||/\b(?:in|inside|within|to)\s+(?:the\s+)?["“]?[\w -]{2,60}["”]?\s+(?:section|settings?|panel|dialog)\b/i.test(c.prompt))this.select(inferDestination(c.prompt,this.root));
      this.emit();return this.snapshot();
    }
    if(c.type==='validateSelection'){
      if(!this.findSelected())throw new Error('The selected section is no longer available. Click its heading or content area again before generating.');
      return this.snapshot();
    }
    if(c.type==='settingsPlayback'){
      const state=this.stateId,workflow=this.workflow.id;
      const buttons=()=>[...this.root.querySelectorAll<HTMLButtonElement>('[data-dx-interactive] button')];
      if(!buttons().length)throw new Error('Open the state containing the prototype settings before playing.');
      for(const label of ['Dark','Light','Resize preview','Mobile · 375','Tablet · 768','Reset size','Close','Original']){
        if(!this.projectionActive||this.stateId!==state||this.workflow.id!==workflow)break;
        buttons().find(b=>b.textContent===label)?.click();
        await new Promise(resolve=>setTimeout(resolve,650));
      }
      return this.snapshot();
    }
    if(c.type==='settingsPrompt'){
      if(this.replay)throw new Error('Return to Edit before adding settings.');
      if(!isSettingsRequest(c.prompt)||c.prompt.length>2000)throw new Error('Describe the theme or screen size options to add to Advanced settings.');
      let target:HTMLElement;
      try{target=advancedTarget(this.root);}catch(error){const selected=this.findSelected();if(!selected||selected===this.root||selected.matches('button,a,input,select,textarea')||!selected.querySelector('input'))throw error;target=selected;}
      const locator=describe(target,this.renderer.idFor(target)).locator;
      if(resolve(locator,this.root,this.renderer.owned)!==target)throw new Error('This section is ambiguous. Select a more distinctive settings container.');
      let next=this.workflow;
      for(const widget of ['theme','viewport'] as const){
        if(!(widget==='theme'?/theme|dark|light/i:/resize|screen size/i).test(c.prompt))continue;
        const duplicate=next.states.find(st=>st.id===this.stateId)!.operations.some(op=>op.kind==='insert'&&op.node.widget===widget&&JSON.stringify(op.target)===JSON.stringify(locator));
        if(!duplicate)next=addOperation(next,this.stateId,{id:uid(),kind:'insert',target:locator,position:'inside',node:{id:uid(),kind:'panel',text:widget==='theme'?'Appearance':'Screen size',widget}});
      }
      this.enabled=true;this.projectionActive=true;this.authoring=true;this.interacting=false;this.picking=true;
      this.commit(next);this.select(target);target.querySelector<HTMLElement>('[data-dx-interactive]')?.scrollIntoView?.({behavior:'smooth',block:'center'});return this.snapshot();
    }
    if(c.type==='layouts'){this.openLayouts(c.count);return this.snapshot();}
    if(c.type==='image'){const target=this.findSelected();if(!(target instanceof HTMLImageElement)||!this.selected)throw new Error('Select an image first.');this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'image',target:this.selected.locator,src:c.src,fit:c.fit})));this.emit();return this.snapshot();}
    if(c.type!=='style')this.historyGroup=undefined;
    if(c.type==='escape'){
      if(!this.projectionActive)return this.snapshot();
      if(!this.interacting){
        this.interacting=true;this.styleClipboard=null;this.picking=false;this.selected=null;this.hovered=null;this.replay=false;this.dragging=false;this.outline.style.display='none';this.emit();
      }else{
        // Checkpoint before closing; a failed write keeps the editor available.
        await this.checkpoint();
        if(this.options.requestClose)await this.options.requestClose();
        this.authoring=false;this.suspend();
      }
    }
    else if(c.type==='signIn'){if(!this.options.requestSignIn)throw new Error('Open the Wandel panel and sign in under Account.');await this.options.requestSignIn();}
    else if(c.type==='selectSection'||c.type==='selectParent'){const current=this.findSelected();if(!current)throw new Error('Select an element first.');const target=c.type==='selectSection'?sectionTarget(current,this.root):current.parentElement;if(target&&this.root.contains(target))this.select(target);}
    else if(c.type==='pick'){if(this.replay)throw new Error('Return to Edit to select elements.');const selecting=this.selecting;this.interacting=selecting;this.projectionActive=true;this.picking=!selecting;if(selecting){this.selected=null;this.styleClipboard=null;}this.render();this.outline.style.display='none';}
    else if(c.type==='pause'){if(!this.panelMinimized&&!this.navigating&&!this.leaving){if(this.dirty||this.record||this.workflow.edges.length)await this.checkpoint();this.authoring=false;this.suspend();}}
    else if(c.type==='drag'){if(!this.selected)throw new Error('Select an element first.');this.dragging=!this.dragging;this.picking=true;}
    else if(c.type==='style'||c.type==='remove'){
      if(!this.selected)throw new Error('Select an element first.');
      const locator=this.selected.locator;
      if(!resolve(locator,this.root,this.renderer.owned))throw new Error('Select the element again.');
      const op=OperationSchema.parse(c.type==='style'?{id:uid(),kind:'style',target:locator,style:StyleSchema.parse(c.style)}:{id:uid(),kind:'remove',target:locator});
      let next=addOperation(this.workflow,this.stateId,op);
      if(c.type==='style'&&c.group&&c.group===this.historyGroup){const previous=this.workflow.states.find(st=>st.id===this.stateId)!.operations.at(-1);if(previous?.kind==='style'&&JSON.stringify(previous.target)===JSON.stringify(locator)){next=clone(this.workflow);next.states.find(st=>st.id===this.stateId)!.operations.splice(-1,1,{...previous,style:{...previous.style,...c.style}});}}
      this.commit(next,this.stateId,c.type==='style'?c.group:undefined);
      if(c.type==='remove'){this.selected=null;this.dragging=false;}else{const el=resolve(locator,this.root,this.renderer.owned);if(el){this.hovered=el;this.select(el);this.historyGroup=c.type==='style'?c.group:undefined;}}
    }
    else if(c.type==='move'){
      const target=resolve(c.target,this.root,this.renderer.owned),anchor=resolve(c.anchor,this.root,this.renderer.owned);
      if(!target||!anchor||target===anchor||target.contains(anchor))throw new Error('Choose a different place to move this to.');
      this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'reorder',target:c.target,anchor:c.anchor,position:c.position})),this.stateId);
      const moved=resolve(c.target,this.root,this.renderer.owned);if(moved){this.hovered=moved;this.select(moved);}
    }
    else if(c.type==='mirror'){
      if(!this.selected?.owned)throw new Error('Duplicate a button or field first, then mirror its behavior.');
      const insertion=this.workflow.states.flatMap(s=>s.operations).find(o=>o.kind==='insert'&&o.node.id===this.selected!.locator.owned);
      if(insertion?.kind!=='insert'||!insertion.node.copy)throw new Error('Select a copied button or field.');
      const source=resolve(insertion.target,this.root,this.renderer.owned);
      if(!source||!source.matches('button,a,[role="button"],[role="link"],input:not([type="file"]),textarea,label'))throw new Error('Mirror a single button or input field, rather than a whole section.');
      this.commit(addOperation(this.workflow,this.stateId,OperationSchema.parse({id:uid(),kind:'mirror',target:this.selected.locator,source:insertion.target})));
    }
    else if(c.type==='duplicateElement'||c.type==='copyPrompt'){
      const intent=c.type==='copyPrompt'?duplicateIntent(c.prompt):null;
      if(c.type==='copyPrompt'&&!intent)throw new Error('Use Copy this with heading "Recently Deleted", or describe additional changes separately.');
      if(c.type==='copyPrompt'&&c.context&&(c.context.workflowId!==this.workflow.id||c.context.stateId!==this.stateId||c.context.selection!==JSON.stringify(this.selected?.locator)))throw new Error('Your selection changed. Select the card again before copying.');
      const target=this.findSelected();if(!target||!this.selected)throw new Error('Select an item to duplicate first.');
      if(target===this.root||target.matches('html,body'))throw new Error('Select an item inside the page to duplicate.');
      const original=this.workflow.states.flatMap(st=>st.operations).find(op=>op.kind==='insert'&&op.node.id===this.selected?.locator.owned?.replace(/:input$/,''));
      const node=!intent?.heading&&original?.kind==='insert'&&original.node.kind==='field'&&!original.node.copy?{...clone(original.node),id:uid(),binding:undefined}:{id:uid(),kind:'panel' as const,text:intent?.heading||this.selected.label||'Copy',copy:intent?.heading?copyWithHeading(target,intent.heading):captureCopy(target)};
      const anchor=original?.kind==='insert'&&original.node.kind==='field'?{...this.selected.locator,owned:original.node.id}:this.selected.locator;
      const op=OperationSchema.parse({id:uid(),kind:'insert',target:anchor,position:'after',node});
      let next=this.workflow;for(const layout of copyPlacement(target,el=>[...this.renderer.owned].find(([,owned])=>owned===el)?.[0]))next=addOperation(next,this.stateId,layout);this.commit(addOperation(next,this.stateId,op));
      const copied=this.renderer.owned.get(node.id);if(copied){this.select(copied);if(assistantEnabled||this.options.assistantEnabled)this.assistant??=new AssistantController(this.root,this.renderer.owned);this.assistant?.collect(this.workflow,this.stateId,this.selected,null);this.assistant?.recordExternal(intent?.heading?'Duplicated and renamed to '+intent.heading:'Duplicated selected element',[copied],copied);}
    }
    else if(c.type==='reset'){
      this.cancelDrag();this.dragging=false;
      const next=clone(this.workflow);next.states=[{id:next.entry,title:'Existing application',parent:null,view:'base',operations:[]}];next.edges=[];delete next.assistantMemory;
      this.selected=null;this.replay=false;this.picking=true;this.visits=[];this.commit(next,next.entry);
      // A flow that was never saved and now holds no changes has nothing left to save (Discard changes, then the dot and
      // Discard button stayed, so it looked as if nothing happened). Undo still brings the changes back.
      if(!this.record?.versions.length)this.dirty=false;
    }
    else if(c.type==='prompt'||c.type==='text') {
      const generatedPlan=c.type==='prompt'?(choicePlan(c.prompt)||c.plan):undefined;

      if(!this.selected)throw new Error('Select an element on the page first.');
      if(c.type==='prompt'&&c.context&&(c.context.workflowId!==this.workflow.id||c.context.stateId!==this.stateId||c.context.selection!==JSON.stringify(this.selected.locator)))throw new Error('The page, state, or selection changed while planning. Submit the prompt again.');
      const selection=c.type==='prompt'&&c.scope?this.scopedSelection(c.scope):this.selected;
      const target=resolve(selection.locator,this.root,this.renderer.owned);
      if(!target)throw new Error('The selected element moved or is ambiguous. Select it again.');
      if(c.type==='prompt'&&generatedPlan&&typeof generatedPlan==='object'&&'section' in generatedPlan&&generatedPlan.section){
        const plan=BatchSchema.parse(generatedPlan);
        if(target===this.root||target.matches('html,body'))throw new Error('Select a section inside the page before reimagining it.');
        const redesign=sectionOperations(selection.locator,plan.section,buttonTheme(target),captureDesign(target));
        let next=this.workflow;for(const operation of nativeOperations(redesign.operations,target))next=addOperation(next,this.stateId,operation);
        this.commit(next);const panel=this.renderer.owned.get(redesign.id);if(panel)this.select(panel);this.emit();return this.snapshot();
      }
      if(c.type==='prompt'&&generatedPlan&&typeof generatedPlan==='object'&&'flow' in generatedPlan&&generatedPlan.flow){
        const plan=BatchSchema.parse(generatedPlan);
        const generated=compileFlow(this.workflow,this.stateId,selection.locator,plan.flow,buttonTheme(target),target===this.root||target.matches('div,section,article,main,form,[role="dialog"],[role="region"]')||!!selection.locator.owned?.startsWith('view:'),captureDesign(target));
        const parent=generated.workflow.states.find(s=>s.id===this.stateId)!;
        const existing=this.workflow.states.find(s=>s.id===this.stateId)!.operations.length;
        parent.operations=[...parent.operations.slice(0,existing),...nativeOperations(parent.operations.slice(existing),target)];
        this.commit(generated.workflow);
        const entry=this.renderer.owned.get(generated.entry);if(entry)this.select(entry);
        this.emit();return this.snapshot();
      }
      const ops=c.type==='prompt'?nativeOperations(nativeChoices(c.prompt,promptOperations(c.prompt,generatedPlan,target,selection.locator,this.root,this.renderer.owned),target),target):[operationFromPlan({kind:'text',position:'after',element:'text',text:c.text},this.selected.locator)];
      if(c.type==='prompt'&&choicePlan(c.prompt)&&!ops.some(op=>op.kind==='insert'&&op.node.choices))throw new Error('Select the open category container that includes an existing pill section, such as Metrics. No changes were applied.');
      const op=ops.at(-1)!;
      if(ops.length===1&&op.kind==='text'&&!target.matches('input,textarea')&&!editableText(resolve(op.target,this.root,this.renderer.owned)||target,op.target.textPath))throw new Error('Double-click a specific text label to edit it.');
      if(op.kind==='insert'&&op.position==='inside'&&target.matches('button,a,input,textarea,select,img,br,hr'))throw new Error('Select a panel or container to add UI inside.');
      let next=this.workflow;for(const operation of ops)next=addOperation(next,this.stateId,operation);
      this.commit(next);
      if(op.kind==='remove'){this.selected=null;}else if(op.kind==='insert'){const node=this.renderer.owned.get(op.node.id);if(node)this.select(node);}else {const renamed=target.isConnected?target:resolve(op.target,this.root,this.renderer.owned);if(renamed)this.select(renamed);else this.selected=null;}
    }
    else if(c.type==='child') {
      const target=this.findSelected();if(!target||!this.selected||!target.matches('button,a,[role="button"],[role="link"]'))throw new Error('Select a button to define its click.');
      let source=this.selected.locator.owned||this.renderer.triggerFor(target),workflow=this.workflow;
      if(!source){source=uid();workflow=addOperation(workflow,this.stateId,{id:uid(),kind:'trigger',target:this.selected.locator,source});}
      const child=addChild(workflow,this.stateId,source,c.text);child.workflow.states.find(s=>s.id===child.stateId)!.design=captureDesign(target);this.commit(child.workflow,child.stateId);this.visits=[];
      this.select(this.renderer.owned.get(`view:${child.stateId}`)!);this.renderer.owned.get(`view:${child.stateId}`)?.scrollIntoView?.({behavior:'smooth',block:'center'});
    }
    else if(c.type==='link') {
      const target=this.findSelected();if(!target||!this.selected||!target.matches('button,a,[role="button"],[role="link"]'))throw new Error('Select a button first.');
      let source=this.selected.locator.owned||this.renderer.triggerFor(target),workflow=this.workflow;
      if(!source){source=uid();workflow=addOperation(workflow,this.stateId,{id:uid(),kind:'trigger',target:this.selected.locator,source});}
      const next=clone(workflow);next.edges=next.edges.filter(e=>e.from!==this.stateId||e.source!==source);next.edges.push({id:uid(),from:this.stateId,source,to:c.id});this.commit(next);
    }
    else if(c.type==='state') {
      if(!this.workflow.states.some(s=>s.id===c.id))throw new Error('State not found.');this.projectionActive=true;if(c.id===this.stateId){this.render();return this.snapshot();}
      const prior=this.visits.lastIndexOf(c.id),visits=prior>=0?this.visits.slice(0,prior):[...this.visits,this.stateId].slice(-60);
      if(await this.navigateState(c.id,visits))return this.snapshot();
      if(prior>=0){this.replayData=this.replayHistory[prior]||this.defaults();this.replayHistory=this.replayHistory.slice(0,prior);}else this.replayHistory.push(clone(this.replayData));
      this.stateId=c.id;this.selected=null;this.visits=visits;this.render(true);if(this.liveSession)await this.checkpoint();
    }
    else if(c.type==='rename') {const next=clone(this.workflow);next.name=c.text.trim();this.commit(next,this.stateId,undefined,false);}
    else if(c.type==='designEvidence'){const evidence=collectEvidence(this.workflow,this.root,this.renderer.owned,id=>this.renderer.applied.get(id)?.target);this.emit();return {...this.snapshot(),designEvidence:evidence};}
    else if(c.type==='undo'||c.type==='redo') {const next=this.history[c.type](this.workflow,this.stateId);if(next){
      // A change made on another page is undone in the workflow while this page stays open.
      const elsewhere=!samePage(stateURL(next.workflow,next.stateId),this.url.href),here=next.workflow.states.find(s=>s.id===this.stateId);
      this.workflow=next.workflow;if(!elsewhere||!here)this.stateId=next.stateId;this.selected=null;this.dirty=true;this.visits=[];this.render(true);this.persistHistory();this.scheduleDraft();
      if(elsewhere&&here)this.pageEditor.notify(`${c.type==='undo'?'Undid':'Redid'} a change on “${next.workflow.states.find(s=>s.id===next.stateId)?.title||'another page'}”.`);
    }}
    else if(c.type==='replay'){if(await this.navigateState(this.workflow.entry,[],'replay'))return this.snapshot();this.replayData=this.defaults();this.replayHistory=[];this.interacting=false;this.projectionActive=true;this.cancelDrag();this.dragging=false;this.replay=true;this.picking=false;this.outline.style.display='none';this.selected=null;this.stateId=this.workflow.entry;this.visits=[];this.render(true);}
    else if(c.type==='edit'){this.panelMinimized=false;const wasReplay=this.replay;this.replayData={};this.replayHistory=[];this.interacting=false;this.authoring=true;this.projectionActive=true;this.replay=false;this.picking=true;this.render(wasReplay);if(this.liveSession)await this.checkpoint();}
    else if(c.type==='back'){const previous=this.visits.at(-1);if(previous){if(await this.navigateState(previous,this.visits.slice(0,-1)))return this.snapshot();this.visits.pop();this.replayData=this.replayHistory.pop()||this.defaults();this.stateId=previous;this.selected=null;this.render(true);if(this.liveSession)await this.checkpoint();}}
    else if(c.type==='save'&&this.options.requestSave){this.options.requestSave();}
    else if(c.type==='save'||c.type==='saveTemporary'){this.record=await this.repository.save(this.workflow,this.enabled);this.workflow=clone(this.record.draft);await this.repository.setActive(this.workflow);this.dirty=false;this.library=await this.repository.list(this.url.origin,routeOf(this.url));await this.rememberLivePosition();}
    else if(c.type==='enabled'){this.enabled=c.value;this.cancelDrag();this.dragging=false;this.selected=null;this.picking=c.value&&this.authoring;this.outline.style.display='none';if(this.record){this.record.enabled=c.value;await this.repository.put(this.record);}this.render(true);}
    else if(c.type==='loadRecord'){
      const record=RecordSchema.parse(c.record);validateWorkflow(record.draft);record.versions.forEach(v=>validateWorkflow(v.workflow));
      if(record.draft.origin!==this.url.origin||![record.draft.origin+record.draft.route,...record.draft.states.flatMap(s=>s.liveURL?[s.liveURL]:[])].includes(this.url.href))throw new Error('Open the matching application page before loading this flow.');
      await this.repository.put(record);await this.options.liveNavigation?.clear();this.liveSession=false;await this.repository.setActive(record.draft);this.projectionActive=true;await this.loadRoute();
    }
    else if(c.type==='acknowledgeSave'){
      const record=RecordSchema.parse(c.record);if(record.draft.id!==this.workflow.id)throw new Error('Workflow changed during save.');
      validateWorkflow(record.draft);record.versions.forEach(v=>validateWorkflow(v.workflow));
      await this.repository.put(record);this.record=record;if(JSON.stringify(this.workflow)===JSON.stringify(c.expected))this.dirty=false;this.library=await this.repository.list(this.url.origin,routeOf(this.url));
    }
    else if(c.type==='restore'){this.record=await this.repository.restore(this.workflow.id,c.version);this.library=await this.repository.list(this.url.origin,routeOf(this.url));this.workflow=clone(this.record.draft);this.stateId=this.workflow.entry;this.history=new History();this.selected=null;this.dirty=false;this.visits=[];if(await this.navigateState(this.stateId,[]))return this.snapshot();this.render(true);}
    else if(c.type==='load'){const draft=this.routeDrafts.get(c.id);if(draft&&draft.workflow.origin===this.url.origin&&draft.workflow.route===routeOf(this.url)){this.workflow=clone(draft.workflow);this.record=draft.record;this.dirty=draft.dirty;this.enabled=draft.enabled;this.stateId=this.workflow.entry;this.selected=null;this.history=await this.historyFor(this.workflow.id);this.projectionActive=true;this.render(true);this.emit();return this.snapshot();}const record=await this.repository.get(c.id);if(!record || record.draft.origin!==this.url.origin || ![record.draft.origin+record.draft.route,...record.draft.states.flatMap(s=>s.liveURL?[s.liveURL]:[])].includes(this.url.href))throw new Error('Workflow does not match this page.');await this.options.liveNavigation?.clear();this.liveSession=false;await this.repository.setActive(record.draft);this.projectionActive=true;await this.loadRoute();}
    else if(c.type==='duplicate'){const next=clone(this.workflow);next.id=uid();next.name+=' — copy';next.createdAt=new Date().toISOString();this.workflow=next;this.record=null;this.dirty=true;this.history=new History();this.render(true);}
    else if(c.type==='delete'){await this.repository.delete(this.workflow.id);this.record=null;this.workflow=createWorkflow(this.url);this.stateId=this.workflow.entry;this.dirty=false;this.selected=null;this.history=new History();this.library=await this.repository.list(this.url.origin,routeOf(this.url));this.render(true);}
    else if(c.type==='new'){
      // Discard (from the panel's Start new): a never-saved draft is deleted; saved versions stay in the library. Either way this page stops reopening it.
      if(c.discard){await this.repository.clearActive(this.workflow);if(!this.record?.versions.length)await this.repository.delete(this.workflow.id);this.routeDrafts.delete(this.workflow.id);}
      this.library=await this.repository.list(this.url.origin,routeOf(this.url));this.workflow=createWorkflow(this.url);this.record=null;this.stateId=this.workflow.entry;this.selected=null;this.history=new History();this.visits=[];this.replay=false;this.enabled=true;this.dirty=false;this.render(true);}
    if(this.dirty&&editing.includes(c.type))this.scheduleDraft();
    if(editing.includes(c.type)&&!['copyPrompt','duplicateElement'].includes(c.type)&&this.assistant){const selected=this.findSelected();this.assistant.recordExternal('Manual '+c.type+' applied',selected?[selected]:[]);}
    this.emit();return this.snapshot();
  }
  destroy(){if(this.destroyed)return;void this.walk?.stop();this.destroyed=true;clearTimeout(this.copyTimer);this.staleBanner?.remove();for(const type of behindModal)window.removeEventListener(type,this.modalGuard,true);for(const type of pressEvents)window.removeEventListener(type,this.pressGuard,true);document.removeEventListener('visibilitychange',this.checkStale);window.removeEventListener('focus',this.checkStale);this.stopWatch?.();this.assistant?.reset();this.closeComparison?.();this.closeLayouts?.();clearTimeout(this.draftTimer);window.removeEventListener('change',this.connectionChange,true);window.removeEventListener('keydown',this.connectionEnter,true);window.removeEventListener('dx-progress-done',this.progressDone,true);window.removeEventListener('input',this.inputMirror,true);window.removeEventListener('change',this.inputMirror,true);if(this.selectionFrame!==undefined)window.cancelAnimationFrame(this.selectionFrame);this.selectionFrame=undefined;window.removeEventListener('scroll',this.paintSelection,true);window.removeEventListener('resize',this.paintSelection);this.selectionOutline.remove();this.pageEditor.destroy();this.cancelDrag();window.removeEventListener('dragstart',this.nativeDrag,true);window.removeEventListener('pointerdown',this.dragStart,true);window.removeEventListener('pointermove',this.dragMove,true);window.removeEventListener('pointerup',this.dragEnd,true);window.removeEventListener('pointercancel',this.cancelDrag,true);window.removeEventListener('blur',this.blur);this.observer.disconnect();clearTimeout(this.timer);window.removeEventListener('click',this.handleClick,true);window.removeEventListener('pointermove',this.hover,true);window.removeEventListener('keydown',this.escape,true);window.removeEventListener('keyup',this.keyup,true);this.renderer.reset();this.outline.remove();this.listeners.clear();}
}
/** A real press: pointer, mouse and click events at the element's centre, so the page's own handlers run as for a person's click. */
function firePress(target:HTMLElement){
  // A person's click lands on what is on top at that spot: apps often lay an invisible button over a whole tab or card.
  const el=pressTarget(target);
  const r=el.getBoundingClientRect(),at={bubbles:true,cancelable:true,composed:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0};
  const Pointer=typeof PointerEvent==='function'?PointerEvent:MouseEvent,pointer=(type:string,buttons:number)=>new Pointer(type,{...at,buttons,pointerId:1,isPrimary:true,pointerType:'mouse'} as PointerEventInit);
  el.dispatchEvent(pointer('pointerdown',1));el.dispatchEvent(new MouseEvent('mousedown',{...at,buttons:1}));if(el.isConnected&&typeof el.focus==='function')el.focus({preventScroll:true});
  el.dispatchEvent(pointer('pointerup',0));el.dispatchEvent(new MouseEvent('mouseup',{...at,buttons:0}));el.dispatchEvent(new MouseEvent('click',{...at,buttons:0}));
}
/** What a click in the middle of el reaches: the topmost element there when it is inside el, else el. Without layout (tests), an empty button laid over el. */
export function pressTarget(el:HTMLElement):HTMLElement{
  const r=el.getBoundingClientRect(),doc=el.ownerDocument;
  if(r.width&&r.height&&typeof doc.elementFromPoint==='function'){const top=doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(top instanceof HTMLElement&&top!==el&&el.contains(top))return top;if(top)return el;}
  const cover=[...el.querySelectorAll<HTMLElement>(':scope > button, :scope > [role=button]')].find(b=>!(b.textContent||'').trim()&&getComputedStyle(b).position==='absolute');
  return cover||el;
}
/** Resolves once the page stops changing for a moment (at most 1.5 s). */
function settle(){return new Promise<void>(resolve=>{let quiet:ReturnType<typeof setTimeout>;const done=()=>{watcher.disconnect();clearTimeout(quiet);clearTimeout(limit);resolve();};const watcher=new MutationObserver(()=>{clearTimeout(quiet);quiet=setTimeout(done,150);});watcher.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});quiet=setTimeout(done,150);const limit=setTimeout(done,1500);});}
