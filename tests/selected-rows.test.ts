// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {Behaviors} from '../extension/content/behavior';

const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null,resultRef:null,radioGroup:null,inputType:null};
const act=(kind:string,targets:string[],extra:Record<string,unknown>={})=>({...blank,kind,targets,...extra});
const fx=(action:string,targets:string[],value:string|null=null,group:string|null=null)=>({action,targets,value,group,seconds:null});
const when=(key:string,is:string,present:boolean)=>({ref:null,text:null,key,is,present});
const visible=(el:Element|null)=>!!el&&(el as HTMLElement).style.display!=='none'&&!(el as HTMLElement).closest('[style*="display: none"]');

it('builds "Correct speaker labels": a mode, a checkbox per turn, select all, radio choice and Save on the ticked turns only',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=`<main><section class="record"><h2>My Record</h2><div class="menu"><button id="fix">Correct speaker labels</button></div>
  <label class="all"><input type="checkbox" id="all"> Select all</label>
  <div class="transcript">${['Educator','Participant','Educator','Participant'].map((who,i)=>`<div class="turn"><span class="who">${who}</span><span class="time">00:0${i}</span><p>Line ${i}</p></div>`).join('')}</div>
  <div class="bar" id="bar"><span>0 of 4 selected</span><button id="gen">Generate</button></div></section></main>`;
 localStorage.clear();const root=document.querySelector('main')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'Add Correct speaker labels mode with checkboxes, Change to Educator/Participant radios and Save'})).assistant!.context!;
 const ref=(test:(e:typeof c.elements[number])=>boolean)=>{const found=c.elements.find(test);if(!found)throw new Error("missing element in "+JSON.stringify(c.elements.map(e=>[e.ref,e.tag,e.name,e.text,e.attributes])));return found.ref;};
 const menu=ref(e=>e.name==='Correct speaker labels'),all=ref(e=>e.attributes.id==='all'),gen=ref(e=>e.name==='Generate');
 const who=ref(e=>e.tag==='span'&&e.text==='Educator'),turn=ref(e=>e.tag==='div'&&e.text==='Educator 00:00 Line 0');
 const mode='labelMode',on='correcting';
 const actions=[
  act('behavior',[menu],{event:'click',effects:[fx('set',[],`${mode}=${on}`)]}),
  act('select',[turn],{text:'turns',condition:when(mode,on,true)}),
  act('create',[gen],{element:'field',inputType:'radio',radioGroup:'speakerChoice',text:'Change to Educator',position:'after',resultRef:'new:edu'}),
  act('create',[gen],{element:'field',inputType:'radio',radioGroup:'speakerChoice',text:'Change to Participant',position:'after',resultRef:'new:par'}),
  act('create',[gen],{element:'button',text:'Save',position:'after',resultRef:'new:save'}),
  act('behavior',['new:edu'],{event:'click',effects:[fx('set',[],'speaker=Educator')]}),
  act('behavior',['new:par'],{event:'click',effects:[fx('set',[],'speaker=Participant')]}),
  act('behavior',['new:edu','new:par','new:save'],{event:'load',condition:when(mode,on,false),effects:[fx('hide',['new:edu','new:par','new:save'])]}),
  act('behavior',[gen],{event:'load',condition:when(mode,on,true),effects:[fx('hide',[gen])]}),
  act('behavior',[all],{event:'click',condition:null,effects:[fx('select',[],'toggle','turns')]}),
  act('behavior',['new:save'],{event:'click',effects:[fx('text',[who],'{{speaker}}','turns'),fx('select',[],'none','turns'),fx('set',[],`${mode}=`)]}),
 ];
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'Speaker label correction.',question:null,candidates:[],actions}});
 await s.dispatch({type:'replay'});
 const boxes=()=>[...root.querySelectorAll<HTMLInputElement>('input[data-dx-select="turns"]')];
 const labels=()=>[...root.querySelectorAll('.turn .who')].map(n=>n.textContent);
 const button=(text:string)=>[...root.querySelectorAll<HTMLElement>('button')].find(b=>b.textContent?.trim()===text);
 const radio=(text:string)=>[...root.querySelectorAll<HTMLLabelElement>('label')].find(l=>l.textContent?.includes(text))!.querySelector<HTMLInputElement>('input[type=radio]')!;

 // Outside the mode: no checkboxes, the normal bar.
 expect(boxes()).toHaveLength(4);expect(boxes().some(visible)).toBe(false);
 expect(visible(button('Generate')!)).toBe(true);expect(visible(button('Save')!)).toBe(false);

 // The menu item starts the mode.
 document.getElementById('fix')!.click();
 expect(boxes().every(visible)).toBe(true);expect(visible(button('Generate')!)).toBe(false);expect(visible(button('Save')!)).toBe(true);

 // Tick turns 1 and 2, choose Educator, Save: only those change.
 boxes()[1].click();boxes()[3].click();expect(boxes().map(b=>b.checked)).toEqual([false,true,false,true]);
 radio('Change to Educator').click();expect(radio('Change to Educator').checked).toBe(true);
 button('Save')!.click();
 expect(labels()).toEqual(['Educator','Educator','Educator','Educator']);
 expect(boxes().some(b=>b.checked)).toBe(false);expect(boxes().some(visible)).toBe(false);expect(visible(button('Generate')!)).toBe(true);

 // Again: select all, choose Participant, Save: every turn changes.
 document.getElementById('fix')!.click();document.getElementById('all')!.click();expect(boxes().every(b=>b.checked)).toBe(true);
 radio('Change to Participant').click();button('Save')!.click();
 expect(labels()).toEqual(['Participant','Participant','Participant','Participant']);
 s.destroy();
});

it('select all toggles, and effects for a group land only on ticked rows',()=>{
 document.body.innerHTML=`<ul>${[0,1,2].map(i=>`<li class="r"><span>Row ${i}</span></li>`).join('')}</ul><button id="a">All</button><button id="s">Save</button>`;
 const rows=[...document.querySelectorAll<HTMLElement>('li')];
 rows.forEach(row=>{const box=document.createElement('input');box.type='checkbox';box.dataset.dxSelect='g';row.prepend(box);row.dataset.dxSelectRow='g';});
 const b=new Behaviors(),data:Record<string,string>={tag:'Done'};b.data=()=>data;b.onSet=(key,value)=>{data[key]=value;};
 const run=(el:Element)=>{for(const entry of b.forClick(el)||[])b.run(entry.effects,entry.key);};
 b.add(document.getElementById('a')!,'click',[{action:'select',el:document.getElementById('a')!,group:'g',value:'toggle'}],'all');
 b.add(document.getElementById('s')!,'click',[{action:'text',el:rows[0].querySelector('span')!,group:'g',value:'{{tag}}'},{action:'set',el:document.getElementById('s')!,value:'tag=Again'}],'save');
 run(document.getElementById('a')!);expect(rows.map(r=>r.querySelector('input')!.checked)).toEqual([true,true,true]);
 run(document.getElementById('a')!);expect(rows.map(r=>r.querySelector('input')!.checked)).toEqual([false,false,false]);
 rows[2].querySelector('input')!.checked=true;run(document.getElementById('s')!);
 expect(rows.map(r=>r.querySelector('span')!.textContent)).toEqual(['Row 0','Row 1','Done']);expect(data.tag).toBe('Again');
 expect(Behaviors.keepsDefault(rows[0].querySelector('input'))).toBe(true);expect(Behaviors.keepsDefault(document.getElementById('s'))).toBe(false);
});
