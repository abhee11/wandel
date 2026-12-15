// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
it('checkboxes reach turns in every section',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8').replace(/^<!--.*?-->\n/,'');
 localStorage.clear();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'checkbox per turn'})).assistant!.context!;
 const turn=c.elements.find(e=>e.tag==='div'&&e.text.startsWith('Educator Today'))!.ref;
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[{kind:'select',targets:[turn],text:'turns',element:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null}]}});
 expect([...root.querySelectorAll('.Turn-sc-44')].filter(t=>t.querySelector('input[data-dx-select]')).length).toBe(10);
 s.destroy();
});
it('hides look-alike section checkboxes during a mode, though they cannot be told apart by their own description',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8').replace(/^<!--.*?-->\n/,'');
 localStorage.clear();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'hide section boxes in the mode'})).assistant!.context!;
 const boxes=c.elements.filter(e=>e.tag==='input'&&e.name==='Select section').map(e=>e.ref);expect(boxes.length).toBe(4);
 const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null};
 const result=await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[{...blank,kind:'behavior',event:'load',targets:[boxes[0]],condition:{ref:null,text:null,key:'labelMode',is:'correcting',present:true},effects:[{action:'hide',targets:boxes,value:null,group:null,seconds:null}]}]}});
 expect(result.workflow.states.flatMap(state=>state.operations).some(op=>op.kind==='behavior')).toBe(true);
 s.destroy();
});
it('hiding a bar that now holds Wandel controls hides only its own parts, and brings them back',async()=>{
 const {Behaviors}=await import('../extension/content/behavior');
 document.body.innerHTML='<div id="bar"><span>0 of 4 selected</span><button>Generate</button><label data-dx-owned="x">Change to Educator</label><button data-dx-owned="y">Save</button></div>';
 const b=new Behaviors(),bar=document.getElementById('bar')!;let on=false;b.follow([{action:'hide',el:bar}],'k',()=>on);
 on=true;b.syncFollowing({});
 expect(bar.style.display).toBe('');expect(bar.querySelector('span')!.style.display).toBe('none');expect(bar.querySelector<HTMLElement>('[data-dx-owned="y"]')!.style.display).toBe('');
 on=false;b.syncFollowing({});expect(bar.querySelector('span')!.style.display).toBe('');expect(bar.querySelector('button')!.style.display).toBe('');
});
it('counts ticked rows',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8').replace(/^<!--.*?-->\n/,'');
 localStorage.clear();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'count'})).assistant!.context!;
 const turn=c.elements.find(e=>e.tag==='div'&&e.text.startsWith('Educator Today'))!.ref,generate=c.elements.find(e=>e.name==='Generate')!.ref;
 const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null};
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[{...blank,kind:'select',targets:[turn],text:'turns'},{...blank,kind:'create',element:'text',targets:[generate],position:'after',text:'{{turns.count}} turns selected'}]}});
 await s.dispatch({type:'interact'});
 const boxes=[...root.querySelectorAll<HTMLInputElement>('input[data-dx-select="turns"]')];boxes[0].click();boxes[4].click();
 expect(root.textContent).toContain('2 turns selected');
 s.destroy();
});

it('a later step chatting in the card still sees the hidden Save and choices it built in the page-level bar',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');const {describe:locate}=await import('../extension/content/locator');
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8').replace(/^<!--.*?-->\n/,'');
 localStorage.clear();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 let c=(await s.dispatch({type:'assistantContext',instruction:'build'})).assistant!.context!;
 const generate=c.elements.find(e=>e.name==='Generate')!.ref;
 const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null};
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[
  {...blank,kind:'create',element:'button',targets:[generate],position:'after',text:'Save',resultRef:'new:save'},
  {...blank,kind:'behavior',event:'click',targets:[generate],effects:[{action:'set',targets:[],value:'mode=on',group:null,seconds:null}]},
  {...blank,kind:'behavior',event:'load',targets:['new:save'],condition:{ref:null,text:null,key:'mode',is:'on',present:false},effects:[{action:'hide',targets:['new:save'],value:null,group:null,seconds:null}]}]}});
 // The next step chats about the My Record card only, as a tester focused on it would.
 const card=root.querySelector<HTMLElement>('section')!;(s as any).assistant.collector.focusLocator=locate(card).locator;
 c=(await s.dispatch({type:'assistantContext',instruction:'wire Save'})).assistant!.context!;
 expect(c.elements.some(e=>e.name==='Save'),'the hidden Save outside the card is visible to the next step').toBe(true);
 s.destroy();
});
