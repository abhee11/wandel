// @vitest-environment jsdom
// Wandel tries what it built with real clicks, through the app's own handlers, before saying it is done.
// The made-up My Record page acts the way the beta user's page did: the card folds when a press lands in its header
// outside the app's own controls, and Generate stays disabled until something is ticked.
import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {Behaviors} from '../extension/content/behavior';
import {journey} from '../extension/content/journey';

const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null};
const press=async(el:HTMLElement)=>{for(const type of ['pointerdown','mousedown','pointerup','mouseup','click'])el.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,composed:true}));};
const behavior=(id:string)=>({kind:'behavior',id,event:'click'}) as never;

it('finds a control that stays disabled when the journey reaches it',async()=>{
 document.body.innerHTML='<div id="root"><h2>My Record</h2><div data-dx-owned="a" id="open">Correct speaker labels</div><button data-dx-owned="b" id="save" disabled>Save</button><p id="note" hidden>Saved</p></div>';
 const b=new Behaviors(),root=document.getElementById('root')!;
 b.add(document.getElementById('open')!,'click',[{action:'set',el:root,value:'mode=on'}],'open');
 b.add(document.getElementById('save')!,'click',[{action:'show',el:document.getElementById('note')!}],'save');
 b.data=()=>({});b.onSet=()=>{};
 const found=await journey([behavior('open'),behavior('save')],b,root,{press:async el=>{await press(el);for(const entry of b.forClick(el)||[])b.run(entry.effects,entry.key);}});
 expect(found.join(' ')).toMatch(/“Save” stays disabled after clicking “Correct speaker labels”/);
});

it('finds a click the page also reacts to by closing the card it sits in',async()=>{
 document.body.innerHTML='<div id="root"><section id="card"><h2>My Record</h2><p>Educator: Today we read.</p><div data-dx-owned="a" id="open">Correct speaker labels</div></section></div>';
 const b=new Behaviors(),root=document.getElementById('root')!;b.data=()=>({});b.onSet=()=>{};
 b.add(document.getElementById('open')!,'click',[{action:'set',el:root,value:'mode=on'}],'open');
 document.getElementById('card')!.addEventListener('mousedown',()=>{document.querySelector('p')!.hidden=true;});
 const found=await journey([behavior('open')],b,root,{press});
 expect(found.join(' ')).toMatch(/Clicking “Correct speaker labels” also made .* disappear/);
});

it('walks a working journey without complaint',async()=>{
 document.body.innerHTML='<div id="root"><h2>My Record</h2><div data-dx-owned="a" id="open">Correct speaker labels</div><button data-dx-owned="b" id="save" style="display:none">Save</button></div>';
 const b=new Behaviors(),root=document.getElementById('root')!;b.data=()=>({});b.onSet=()=>{};
 const save=document.getElementById('save')!;
 b.add(document.getElementById('open')!,'click',[{action:'show',el:save}],'open');
 b.add(save,'click',[{action:'hide',el:save}],'save');
 const found=await journey([behavior('open'),behavior('save')],b,root,{press:async el=>{await press(el);for(const entry of b.forClick(el)||[])b.run(entry.effects,entry.key);}});
 expect(found).toEqual([]);
});

async function page(before?:(transcript:HTMLElement)=>void){
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8').replace(/^<!--.*?-->\n/,'');
 localStorage.clear();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
 // The app: Generate is disabled until a section is ticked; a press in the card header outside its own controls folds the card.
 const generate=[...root.querySelectorAll('button')].find(b=>b.textContent==='Generate')!;generate.disabled=true;
 const header=root.querySelector<HTMLElement>('.CardHeader-sc-14v2')!,transcript=root.querySelector<HTMLElement>('.Transcript-sc-40')!;
 for(const own of root.querySelectorAll('[role=menuitem],[aria-haspopup]'))own.addEventListener('mousedown',e=>e.stopPropagation());
 header.addEventListener('mousedown',()=>{transcript.style.display='none';});before?.(transcript);
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://replay.test/groups/1/record'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 let c=(await s.dispatch({type:'assistantContext',instruction:'Add Correct speaker labels to the menu beside Download transcript, and a Save beside Generate'})).assistant!.context!;
 const menu=c.elements.find(e=>e.tag==='div'&&e.text.startsWith('Download transcript'))!.ref;
 c=(await s.dispatch({type:'assistantContext',instruction:'Add Correct speaker labels to the menu beside Download transcript, and a Save beside Generate',inspect:[menu]})).assistant!.context!;
 const ref=(test:(e:typeof c.elements[number])=>boolean)=>c.elements.find(test)!.ref;
 return {s,c,root,transcript,item:ref(e=>e.text==='Download transcript'),generateRef:ref(e=>e.name==='Generate')};
}

it('a menu item Wandel adds takes the whole press, so the card it sits in stays open, and a Save copied from a disabled Generate can be clicked',async()=>{
 const {s,c,root,transcript,item,generateRef}=await page();
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[
  {...blank,kind:'duplicate',targets:[item],text:'Correct speaker labels',resultRef:'new:fix'},
  {...blank,kind:'behavior',event:'click',targets:['new:fix'],effects:[{action:'set',targets:[],value:'labelMode=on',group:null,seconds:null}]},
  {...blank,kind:'duplicate',targets:[generateRef],text:'Save',resultRef:'new:save'},
  {...blank,kind:'behavior',event:'click',targets:['new:save'],effects:[{action:'set',targets:[],value:'labelMode=',group:null,seconds:null}]}]}});
 const copy=[...root.querySelectorAll<HTMLElement>('[data-dx-owned]')].find(el=>el.textContent==='Correct speaker labels')!;
 const save=[...root.querySelectorAll<HTMLButtonElement>('button[data-dx-owned]')].find(el=>el.textContent==='Save')!;
 expect(transcript.style.display).not.toBe('none');
 await press(copy);
 expect(transcript.style.display).not.toBe('none');
 expect(save.disabled).toBe(false);
 s.destroy();
});

it('when the page still reacts to the press, Wandel says so instead of saying it is done',async()=>{
 // This page folds the card from a listener that runs before Wandel's.
 let fold:(e:Event)=>void=()=>{};
 const {s,c,root,item}=await page(transcript=>{fold=e=>{if((e.target as Element).closest?.('.CardHeader-sc-14v2 [data-dx-owned]'))transcript.style.display='none';};window.addEventListener('mousedown',fold,true);});
 try{
  const apply=s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[
   {...blank,kind:'duplicate',targets:[item],text:'Correct speaker labels',resultRef:'new:fix'},
   {...blank,kind:'behavior',event:'click',targets:['new:fix'],effects:[{action:'set',targets:[],value:'labelMode=on',group:null,seconds:null}]}]}});
  await expect(apply).rejects.toThrow(/Tried it and it doesn’t work yet: Clicking “Correct speaker labels” also made .* disappear/);
  void root;
 }finally{window.removeEventListener('mousedown',fold,true);s.destroy();}
});
