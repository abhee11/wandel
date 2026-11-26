vi.mock('../extension/background/liveNavigation',()=>({registerLiveNavigation:vi.fn()}));
vi.mock('../extension/background/screens',()=>({registerScreenCatalog:vi.fn()}));
vi.mock('../extension/background/account',()=>({registerAccountBridge:vi.fn()}));
vi.mock('../extension/background/sharedWorkflow',()=>({registerSharedWorkflow:vi.fn()}));
vi.mock('../extension/background/tabCopy',()=>({registerTabCopy:vi.fn()}));
vi.mock('../extension/background/openWorkflow',()=>({registerWorkflowOpener:vi.fn()}));
vi.mock('../extension/background/recording',()=>({registerRecordingLauncher:vi.fn()}));
vi.mock('../extension/background/appMap',()=>({registerAppMap:vi.fn()}));
import {it,expect,vi,afterEach} from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
// The extension icon opens Wandel inside the page it was clicked on; Chrome's side panel stays off everywhere.
const fakeChrome=(overrides:{runtime?:any;sidePanel?:any;action?:any;tabs?:any}={})=>{
 const session:Record<string,unknown>={};
 const chromeFake={runtime:{id:'wandel',onInstalled:{addListener:vi.fn()},onMessage:{addListener:vi.fn()},getURL:(path:string)=>'chrome-extension://wandel/'+path,...overrides.runtime},
  sidePanel:{setOptions:vi.fn(async()=>{}),open:vi.fn(async()=>{}),setPanelBehavior:vi.fn(async()=>{}),...overrides.sidePanel},
  action:{onClicked:{addListener:vi.fn()},...overrides.action},
  storage:{session:{get:vi.fn(async(key:string)=>({[key]:session[key]})),set:vi.fn(async(values:Record<string,unknown>)=>{Object.assign(session,values);}),remove:vi.fn(async()=>{})},local:{get:vi.fn(async()=>({})),set:vi.fn(async()=>{}),remove:vi.fn(async()=>{})}},
  tabs:{onRemoved:{addListener:vi.fn()},onCreated:{addListener:vi.fn()},get:vi.fn(async(id:number)=>({id,url:'https://app.example/home'})),sendMessage:vi.fn(async()=>({})),...overrides.tabs},
  scripting:{executeScript:vi.fn(async()=>[])},windows:{get:vi.fn(),remove:vi.fn()},
  webNavigation:{onHistoryStateUpdated:{addListener:vi.fn()},onReferenceFragmentUpdated:{addListener:vi.fn()}}};
 vi.stubGlobal('chrome',chromeFake);return {chromeFake,session};
};
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
it('keeps the side panel off and opens Wandel inside the clicked tab only',async()=>{
 let clicked=(_:{id:number})=>{},created=(_:{id:number})=>{};
 const {chromeFake,session}=fakeChrome({action:{onClicked:{addListener:(fn:typeof clicked)=>{clicked=fn;}}},tabs:{onCreated:{addListener:(fn:typeof created)=>{created=fn;}}}});
 await import('../extension/background/index');
 const {setOptions,setPanelBehavior,open}=chromeFake.sidePanel;
 expect(setPanelBehavior).toHaveBeenCalledWith({openPanelOnActionClick:false});expect(setOptions).toHaveBeenCalledWith({enabled:false});
 created({id:8});expect(setOptions).toHaveBeenLastCalledWith({tabId:8,enabled:false});
 clicked({id:8});await settle();
 expect(chromeFake.tabs.sendMessage).toHaveBeenCalledWith(8,{type:'WANDEL_INLINE_OPEN',tabId:8},{frameId:0});
 expect(session['wandel:inline:8']).toBe(true);expect(session['wandel:inline:9']).toBeUndefined();
 expect(open).not.toHaveBeenCalled();expect(setOptions).toHaveBeenLastCalledWith({tabId:8,enabled:false});
 created({id:9});expect(setOptions).toHaveBeenLastCalledWith({tabId:9,enabled:false});
});
it('does not open Wandel on browser pages',async()=>{
 let clicked=(_:{id:number})=>{};
 const {chromeFake}=fakeChrome({action:{onClicked:{addListener:(fn:typeof clicked)=>{clicked=fn;}}}});
 chromeFake.tabs.get.mockResolvedValue({id:8,url:'chrome://extensions'});
 const errors=vi.spyOn(console,'error').mockImplementation(()=>{});
 await import('../extension/background/index');clicked({id:8});await settle();
 expect(chromeFake.tabs.sendMessage).not.toHaveBeenCalledWith(8,expect.objectContaining({type:'WANDEL_INLINE_OPEN'}),expect.anything());
 expect(errors).toHaveBeenCalledWith(expect.objectContaining({message:'Open a regular application page first.'}));errors.mockRestore();
});

it('collapses only the requesting extension tab',async()=>{
 let receive:any;const setOptions=vi.fn(async()=>{});
 vi.stubGlobal('chrome',{runtime:{id:'wandel',onInstalled:{addListener:vi.fn()},onMessage:{addListener:(fn:any)=>{receive=fn;}}},sidePanel:{setOptions,setPanelBehavior:vi.fn(async()=>{})},action:{onClicked:{addListener:vi.fn()}},storage:{session:{get:vi.fn(async()=>({})),set:vi.fn(async()=>{}),remove:vi.fn(async()=>{})},local:{get:vi.fn(async()=>({})),set:vi.fn(async()=>{}),remove:vi.fn(async()=>{})}},tabs:{onRemoved:{addListener:vi.fn()},onCreated:{addListener:vi.fn()}},webNavigation:{onHistoryStateUpdated:{addListener:vi.fn()},onReferenceFragmentUpdated:{addListener:vi.fn()}}});
 await import('../extension/background/index');setOptions.mockClear();const reply=vi.fn();
 receive({type:'WANDEL_COLLAPSE'},{id:'other',tab:{id:8},frameId:0},reply);expect(setOptions).not.toHaveBeenCalled();
 receive({type:'WANDEL_COLLAPSE'},{id:'wandel',tab:{id:8},frameId:0},reply);await Promise.resolve();expect(setOptions).toHaveBeenCalledWith({tabId:8,enabled:false});expect(reply).toHaveBeenCalledWith({ok:true});
});

it('opens Connections only for the requesting extension tab and explains when it cannot',async()=>{
 let receive:any;
 const {chromeFake,session}=fakeChrome({runtime:{onMessage:{addListener:(fn:any)=>{if(!receive||String(fn).includes('WANDEL_OPEN_CONNECTIONS'))receive=fn;}}}});
 await import('../extension/background/index');const reply=vi.fn();
 const opened=()=>chromeFake.tabs.sendMessage.mock.calls.filter((c:any[])=>c[1]?.type==='WANDEL_INLINE_OPEN').length;
 receive({type:'WANDEL_OPEN_CONNECTIONS'},{id:'other',tab:{id:8},frameId:0},reply);
 receive({type:'WANDEL_OPEN_CONNECTIONS'},{id:'wandel',tab:{id:8},frameId:1},reply);await settle();expect(opened()).toBe(0);
 receive({type:'WANDEL_OPEN_CONNECTIONS'},{id:'wandel',tab:{id:8},frameId:0},reply);await settle();
 expect(opened()).toBe(1);expect(session['wandel:inline:8']).toBe(true);expect(reply).toHaveBeenLastCalledWith({ok:true});
 chromeFake.tabs.get.mockRejectedValueOnce(new Error('No tab with id: 8'));
 receive({type:'WANDEL_OPEN_CONNECTIONS'},{id:'wandel',tab:{id:8},frameId:0},reply);await settle();
 expect(reply).toHaveBeenLastCalledWith({error:'Click the Wandel extension icon to open Connections.'});
});
