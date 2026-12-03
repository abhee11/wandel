// @vitest-environment jsdom
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {App,generationPrompt} from '../extension/sidepanel/App';
import {accountAPI,AccountError,signIn,previewPlan} from '../extension/sidepanel/accountClient';
import {createWorkflow} from '../extension/prototype/engine';
import type {Snapshot} from '../extension/shared/model';
vi.mock('../extension/sidepanel/accountClient',async original=>({...await original<typeof import('../extension/sidepanel/accountClient')>(),accountAPI:vi.fn(),signIn:vi.fn(),previewPlan:vi.fn()}));
let root:Root,el:HTMLDivElement,s:Snapshot,notify:(s:Snapshot|null)=>void;
const send=vi.fn();
beforeEach(()=>{vi.clearAllMocks();(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;el=document.createElement('div');document.body.append(el);root=createRoot(el);const workflow=createWorkflow(new URL('https://example.com'));s={workflow,stateId:workflow.entry,selected:null,picking:true,dragging:false,replay:false,enabled:true,dirty:false,canUndo:false,canRedo:false,canBack:false,unresolved:[],currentVersion:0,versions:[],library:[]};send.mockImplementation(async()=>s);vi.stubGlobal('chrome',{runtime:{onMessage:{addListener:vi.fn(),removeListener:vi.fn()}},storage:{local:{get:vi.fn().mockResolvedValue({})}}});vi.mocked(accountAPI).mockRejectedValue(new AccountError('AUTH_REQUIRED','Sign in'));});
afterEach(async()=>{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals();});
const button=(text:string)=>[...el.querySelectorAll('button')].find(b=>b.textContent===text)!;
async function mount(){await act(async()=>root.render(<App bridge={{send,subscribe:listener=>{notify=listener;listener(s);return()=>{};}}}/>));if(button('Imagine a feature'))await act(async()=>button('Imagine a feature').click());}



it('does not force a request to add an inline section into a connected workflow',()=>{
 const prompt='Add another section called Feedback length which has three options: Concise - toggle (like others), Normal, Elaborated';
 expect(generationPrompt(prompt,'feature')).toBe(prompt);
 expect(generationPrompt('In the Advanced dialog add a dropdown with Brief and Detailed options','feature')).toBe('In the Advanced dialog add a dropdown with Brief and Detailed options');
 expect(generationPrompt('Add onboarding across three screens','feature')).toBe('Create a connected workflow: Add onboarding across three screens');
});




it('shows workflow recovery instead of fresh editing when navigation cannot resume the flow',async()=>{s={...s,navigationError:'Wandel could not resume your workflow. Return to a connected screen.'};await mount();expect(el.textContent).toContain('Resume your workflow');expect(button('Retry workflow')).toBeTruthy();expect(button('Create feature')).toBeUndefined();expect(button('Onboarding')).toBeUndefined();await act(async()=>button('Retry workflow').click());expect(send).toHaveBeenCalledWith({type:'resumeWorkflow'});});


it('ignores host-style key events without a key in the panel shortcut listeners',async()=>{
 await mount();const errors:unknown[]=[];const capture=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',capture);
 try{send.mockClear();for(const ctrlKey of [false,true])for(const key of [undefined,null,42,'']){const event=new Event('keydown',{bubbles:true,cancelable:true});Object.defineProperties(event,{key:{value:key},ctrlKey:{value:ctrlKey}});await act(async()=>{window.dispatchEvent(event);});expect(event.defaultPrevented).toBe(false);}expect(errors).toEqual([]);expect(send).not.toHaveBeenCalled();
 }finally{window.removeEventListener('error',capture);}
});

it('offers Discard changes beside the unsaved mark, going back to the last saved version or the original page',async()=>{
 send.mockImplementation(async()=>s);
 s={...s,dirty:false};await mount();expect(button('Discard changes')).toBeUndefined();
 // With nothing unsaved, the ⋮ menu's Discard changes is a clean start: empty chat, page as it was.
 await act(async()=>button('⋮').click());await act(async()=>button('Discard changes').click());expect(el.textContent).toContain('Start fresh?');
 const remove=vi.fn(async()=>{});(globalThis as any).chrome.storage.local.remove=remove;
 await act(async()=>button('Start fresh').click());expect(send).toHaveBeenCalledWith({type:'new',discard:true});
 // A fresh start also empties Wandel's clipboard, so no card copied earlier is left waiting to be placed.
 expect(remove).toHaveBeenCalledWith('wandelCopiedElement');send.mockClear();
 // A flow saved as v2, with edits since: Discard goes back to v2.
 await act(async()=>notify({...s,dirty:true,currentVersion:2,versions:[{number:1,savedAt:'',name:'v1'},{number:2,savedAt:'',name:'v2'}]} as Snapshot));
 await act(async()=>button('Discard changes').click());expect(el.textContent).toContain('last saved version');
 await act(async()=>button('Keep working').click());expect(send).not.toHaveBeenCalledWith(expect.objectContaining({type:'restore'}));
 await act(async()=>button('Discard changes').click());await act(async()=>[...el.querySelectorAll('[role=alertdialog] button')].find(b=>b.textContent==='Discard changes')!.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 expect(send).toHaveBeenCalledWith({type:'restore',version:2});
 // Never saved: every change on the page is removed, and Undo can bring them back.
 await act(async()=>notify({...s,dirty:true,currentVersion:0,versions:[]} as Snapshot));
 await act(async()=>button('Discard changes').click());expect(el.textContent).toContain('Undo brings the changes back');
 await act(async()=>[...el.querySelectorAll('[role=alertdialog] button')].find(b=>b.textContent==='Discard changes')!.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 expect(send).toHaveBeenCalledWith({type:'reset'});
});
