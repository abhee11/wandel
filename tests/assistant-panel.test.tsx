// @vitest-environment jsdom
import {act,useEffect,useState} from 'react';import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {AssistantPanel} from '../extension/assistant/AssistantPanel';import {Session} from '../extension/content/session';import {Repository,BrowserStorage} from '../extension/storage/store';import type {Snapshot} from '../extension/shared/model';import type {Bridge} from '../extension/sidepanel/bridge';import {planConversation,transcribeInstruction} from '../extension/assistant/client';import {action,response,type AssistantPlan} from '../extension/assistant/schema';
vi.mock('../extension/assistant/client',()=>({codeMode:()=>false,codeConversation:vi.fn(),planConversation:vi.fn(),transcribeInstruction:vi.fn(),availableModels:vi.fn(async()=>({models:[],default:''})),chosenModel:vi.fn(),chooseModel:vi.fn(),setKnowledgeTarget:vi.fn(),speakReply:vi.fn(),reportFailure:vi.fn(),verifyConversation:vi.fn(async()=>null)}));
const microphone=vi.hoisted(()=>({denied:false}));
vi.mock('../extension/assistant/voice',()=>({PushToTalk:class{constructor(private active:(v:boolean)=>void,private completed:(blob:Blob)=>void,private failed:(message:string)=>void){}async start(){if(microphone.denied){this.active(false);this.failed('Microphone permission was denied.');return;}this.active(true);}stop(){this.active(false);this.completed(new Blob(['synthetic audio'],{type:'audio/wav'}));}cancel(){this.active(false);}}}));
let root:Root,session:Session,element:HTMLElement;const save=vi.fn();
beforeEach(async()=>{microphone.denied=false;sessionStorage.clear();vi.clearAllMocks();(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();localStorage.setItem('wandel:data-notice:v1','1');document.body.innerHTML='<main><h3 id="heading">Signals</h3><button style="border-radius:20px">Existing</button></main><aside></aside>';session=new Session(document.querySelector('main')!,new Repository(new BrowserStorage()),new URL('https://example.com'),{assistantEnabled:true});await session.init();await session.dispatch({type:'edit'});document.getElementById('heading')!.click();element=document.querySelector('aside')!;root=createRoot(element);const bridge:Bridge={send:command=>session.dispatch(command),subscribe:listener=>session.subscribe(listener)};function Harness(){const [snapshot,setSnapshot]=useState<Snapshot>(session.snapshot());useEffect(()=>session.subscribe(setSnapshot),[]);return <AssistantPanel bridge={bridge} snapshot={snapshot} onSave={save}/>;}await act(async()=>root.render(<Harness/>));});
afterEach(async()=>{await act(async()=>root.unmount());session.destroy();vi.restoreAllMocks();});
const button=(label:string)=>[...element.querySelectorAll('button')].find(b=>b.textContent===label)!;
async function type(value:string){const input=element.querySelector('textarea')!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});}




it('replaces opening status with a visible recovery step when capture is denied',async()=>{
 microphone.denied=true;await act(async()=>element.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());await act(async()=>button('🎙 Start speaking').click());
 expect(element.textContent).toContain('Microphone is off. Click Set up microphone');expect(element.textContent).not.toContain('Opening microphone');expect(button('🎙 Start speaking').disabled).toBe(false);
});

it('shows explicit consent on Start speaking before requesting context or recording',async()=>{
 await act(async()=>button('🎙 Start speaking').click());expect(element.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Allow voice sharing');expect(element.textContent).not.toContain('Microphone on');expect(transcribeInstruction).not.toHaveBeenCalled();
 await act(async()=>button('Keep typing instead').click());expect(element.querySelector('[role=dialog]')).toBeNull();expect(element.textContent).toContain('Voice is off');
 await act(async()=>button('🎙 Start speaking').click());await act(async()=>button('Allow voice & continue').click());expect(element.textContent).toContain('Microphone on');expect(element.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);
});






it('interprets typed requests immediately without microphone setup or permission interruptions',async()=>{
 vi.mocked(planConversation).mockImplementation(async(_text,c)=>response('edit','Updated the heading.',[action('text',[c.selected!],{text:'Improved'})]));
 await type('Please improve this interface.');await act(async()=>button('Send').click());expect(planConversation).toHaveBeenCalledOnce();expect(document.getElementById('heading')!.textContent).toBe('Improved');expect(element.querySelector('[aria-label="Allow AI interpretation"]')).toBeNull();expect(transcribeInstruction).not.toHaveBeenCalled();
});
it('does not apply an AI edit if the user changes selection before it returns',async()=>{
 let finish!:()=>void;vi.mocked(planConversation).mockImplementation((_text,c)=>new Promise(resolve=>{finish=()=>resolve(response('edit','Change',[action('text',[c.selected!],{text:'Unexpected'})]));}));
 await type('Please improve this interface.');await act(async()=>button('Send').click());await act(async()=>document.querySelector<HTMLElement>('main>button')!.click());await act(async()=>finish());expect(document.getElementById('heading')!.textContent).toBe('Signals');expect(element.textContent).toContain('selection changed');
});




it('shows the live selection instead of a stale AI context target and does not generate a replacement for an unparsed copy request',async()=>{
 await act(async()=>session.dispatch({type:'assistantContext'}));await act(async()=>document.querySelector<HTMLElement>('main button')!.click());expect(element.textContent).toContain('Selection: Existing');expect(element.textContent).not.toContain('Selection: Signals');
 vi.mocked(planConversation).mockResolvedValue(response('clarify','Which destination screen should the copy open?'));await type('Could you duplicate selected and connect it to /profile');await act(async()=>button('Send').click());expect(planConversation).toHaveBeenCalledOnce();expect(session.workflow.states[0].operations).toHaveLength(0);
});
it('keeps secondary controls tucked away and the composer available',async()=>{
 expect(element.querySelector('[aria-label="Chat options menu"]')!.hasAttribute('hidden')).toBe(true);expect(element.querySelector('[aria-label="Tell Wandel what to change"]')).not.toBeNull();await act(async()=>button('···').click());expect(element.querySelector('[aria-label="Chat options menu"]')!.hasAttribute('hidden')).toBe(false);
});



it('expands relevant DOM on demand without asking the user to refresh context',async()=>{
 vi.mocked(planConversation).mockImplementationOnce(async(_instruction,c)=>response('inspect','Inspect the containing layout.',[],[c.elements.find(e=>e.attributes.id==='heading')!.parent!])).mockResolvedValueOnce(response('answer','The heading and action have enough contrast; the spacing is the main opportunity.'));
 await type('How would you simplify this layout?');await act(async()=>button('Send').click());expect(planConversation).toHaveBeenCalledTimes(2);expect(element.textContent).toContain('spacing is the main opportunity');expect(element.querySelectorAll('.dx-chat-turn.user')).toHaveLength(1);expect(session.workflow.states[0].operations).toHaveLength(0);
});

it('repairs a rolled-back preview inside the same chat turn and clears the composer',async()=>{
 const dispatch=session.dispatch.bind(session);let attempts=0;vi.spyOn(session,'dispatch').mockImplementation(async command=>{if(command.type==='assistantApply'&&attempts++===0)throw new Error('Preview rolled back: Edited text overlaps the next content block.');return dispatch(command);});
 let size=26;vi.mocked(planConversation).mockImplementation(async(_text,c)=>response('edit','Adjusted the heading safely.',[action('style',[c.selected!],{style:{fontSize:size-=2}})]));await type('Make this heading more prominent');await act(async()=>button('Send').click());expect(attempts).toBe(2);expect(planConversation).toHaveBeenCalledTimes(2);expect(vi.mocked(planConversation).mock.calls[1][3]?.at(-1)?.text).toContain('rolled back');expect(element.querySelector('textarea')!.value).toBe('');expect(element.querySelector('[data-delivery=failed]')).toBeNull();expect(session.workflow.states[0].operations).toHaveLength(1);
});

// Today's chat panel: every request goes to the AI (mocked here), and the page change is a reversible preview.
it('applies an AI edit from chat, and Undo restores the page',async()=>{
 // The Undo button sends "Undo that last change" as a chat request; the AI answers with status undo.
 vi.mocked(planConversation).mockImplementation(async(text,c)=>/^Undo that last change/.test(text)?response('undo','Undid the last change.'):response('edit','Renamed the heading.',[action('text',[c.selected!],{text:'Weekly Review'})]));
 await type('Change this heading to Weekly Review');await act(async()=>button('Send').click());
 await vi.waitFor(()=>expect(element.textContent).toContain('Renamed the heading.'));expect(planConversation).toHaveBeenCalledOnce();expect(document.getElementById('heading')!.textContent).toBe('Weekly Review');expect(element.querySelector('textarea')!.value).toBe('');
 await act(async()=>button('Undo').click());await vi.waitFor(()=>expect(document.getElementById('heading')!.textContent).toBe('Signals'));expect(vi.mocked(planConversation).mock.calls.at(-1)![0]).toBe('Undo that last change');expect(session.workflow.states[0].operations).toHaveLength(0);
});
it('answers a question in chat without changing the page',async()=>{
 vi.mocked(planConversation).mockResolvedValue(response('answer','The heading is clear; give the button more room.'));
 await type('What do you think of this layout?');await act(async()=>button('Send').click());
 expect(element.textContent).toContain('The heading is clear; give the button more room.');expect(document.getElementById('heading')!.textContent).toBe('Signals');expect(session.workflow.states[0].operations).toHaveLength(0);
});
it('marks a failed request and Retry sends it again without repeating the message',async()=>{
 vi.mocked(planConversation).mockRejectedValueOnce(new Error('Temporary connection failure')).mockImplementation(async(_text,c)=>response('edit','Done.',[action('text',[c.selected!],{text:'Retried'})]));
 await type('Rename this heading to Retried');await act(async()=>button('Send').click());
 expect(element.querySelector('[data-delivery=failed]')).not.toBeNull();expect(document.getElementById('heading')!.textContent).toBe('Signals');
 await act(async()=>button('Retry').click());
 expect(planConversation).toHaveBeenCalledTimes(2);expect(document.getElementById('heading')!.textContent).toBe('Retried');expect(element.querySelector('[data-delivery=failed]')).toBeNull();
 expect(element.querySelectorAll('.dx-chat-turn.user')).toHaveLength(1);
});
