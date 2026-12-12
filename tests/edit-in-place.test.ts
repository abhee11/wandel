// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {plainReason} from '../extension/assistant/recovery';

const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null,resultRef:null,radioGroup:null,inputType:null};
const settle=()=>new Promise(resolve=>setTimeout(resolve,300));

it('each clip’s own Edit makes its summary editable in place, the app’s Edit still runs, and what was typed is kept',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=`<main>${['Student explains eight groups','Partners compare answers'].map((title,i)=>`<article class="clip"><div class="head"><h3>${title}</h3><button class="edit">Edit</button></div>
  <p class="sum">Summary ${i}: purposeful questioning supported reasoning.</p><div class="bars"><span>Questioning</span></div><p class="note">Feedback ${i}</p></article>`).join('')}</main>`;
 // The app's own Edit: shows Cancel inside that clip; Cancel leaves edit mode.
 for(const clip of document.querySelectorAll('article')){const head=clip.querySelector('.head')!;
  clip.querySelector('.edit')!.addEventListener('click',()=>{const cancel=document.createElement('button');cancel.className='cancel';cancel.textContent='Cancel';cancel.addEventListener('click',()=>cancel.remove());head.append(cancel);});}
 localStorage.clear();const root=document.querySelector('main')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'Clicking Edit should let me edit the summary in the same text'})).assistant!.context!;
 const summary=c.elements.find(e=>e.tag==='p'&&e.text.startsWith('Summary 0'))!.ref,editButton=c.elements.find(e=>e.tag==='button'&&e.name==='Edit')!.ref;
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'Summary editable in Edit mode.',question:null,candidates:[],actions:[
  {...blank,kind:'behavior',event:'click',everyMatch:true,targets:[editButton],effects:[{action:'edit',targets:[summary],value:'clipSummary',group:null,seconds:null}]}]}});
 await s.dispatch({type:'interact'});await settle();
 const [one,two]=[...root.querySelectorAll<HTMLElement>('p.sum')];
 expect(one.isContentEditable||one.getAttribute('contenteditable')).toBeFalsy();
 expect(root.querySelectorAll('textarea,input').length).toBe(0);

 // Edit in the first clip only.
 root.querySelectorAll<HTMLElement>('.edit')[0].click();await settle();
 expect(one.getAttribute('contenteditable')).toBeTruthy();expect(two.getAttribute('contenteditable')).toBeNull();
 expect(root.querySelectorAll('textarea,input').length).toBe(0);

 // Type in the same text, then leave edit mode: the text stays, and the other clip is untouched.
 one.textContent='Edited overview of all rubrics.';one.dispatchEvent(new Event('input'));
 root.querySelectorAll<HTMLElement>('.edit')[0].click();await settle();expect(root.querySelectorAll('.cancel').length,'the app’s own Edit ran each time').toBe(2);
 expect(one.getAttribute('contenteditable')).toBeNull();
 expect(one.textContent).toBe('Edited overview of all rubrics.');expect(two.textContent).toBe('Summary 1: purposeful questioning supported reasoning.');

 // The second clip's own Edit keeps its own text.
 root.querySelectorAll<HTMLElement>('.edit')[1].click();await settle();
 expect(two.getAttribute('contenteditable')).toBeTruthy();expect(one.getAttribute('contenteditable')).toBeNull();
 two.textContent='Second clip text.';two.dispatchEvent(new Event('input'));
 root.querySelectorAll<HTMLElement>('.edit')[1].click();await settle();
 expect(one.textContent).toBe('Edited overview of all rubrics.');expect(two.textContent).toBe('Second clip text.');
 s.destroy();
});

it('says in plain words which element it lost',()=>{
 expect(plainReason('css “Summarize all rubrics in up to three sentences.”: target missing or ambiguous')).toBe('I couldn’t find “Summarize all rubrics in up to three sentences.” on the page when applying it, often because it’s something I had just added or changed. Retry and I’ll look for it again');
});

it('clicking the text edits it in place; clicking away ends editing and keeps what was typed',async()=>{
 const {Behaviors}=await import('../extension/content/behavior');
 document.body.innerHTML='<p id="s" style="color: gray;">Summary of all rubrics.</p><button id="other">Other</button>';
 const b=new Behaviors(),s=document.getElementById('s')!,data:Record<string,string>={};b.onSet=(k,v)=>{data[k]=v;};
 const click=(el:Element)=>{for(const entry of b.forClick(el)||[])b.run(entry.effects,entry.key);};
 b.add(s,'click',[{action:'edit',el:s,value:'clipSummary'}],'k');
 click(s);expect(s.getAttribute('contenteditable')).toBeTruthy();expect(document.activeElement).toBe(s);
 expect(b.forClick(s),'clicks inside the text place the cursor').toBeNull();
 s.textContent='Rewritten summary.';s.dispatchEvent(new Event('input'));
 s.blur();await Promise.resolve();
 expect(s.getAttribute('contenteditable')).toBeNull();expect(s.getAttribute('style')).toBe('color: gray; cursor: text;');expect(s.textContent).toBe('Rewritten summary.');expect(data.clipSummary).toBe('Rewritten summary.');
});

it('an app control that makes text editable still does its own thing, and toggles editing',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=`<main><div class="clip"><span class="name">Student explains eight groups</span><button aria-label="Edit name" class="rename">✎</button><p class="sum">Overall summary of the rubrics for this clip.</p></div></main>`;
 let dialogs=0;document.querySelector('.rename')!.addEventListener('click',()=>{dialogs++;});
 localStorage.clear();const root=document.querySelector('main')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'edit summary when edit clicked'})).assistant!.context!;
 const button=c.elements.find(e=>e.name==='Edit name')!.ref,summary=c.elements.find(e=>e.tag==='p')!.ref;
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[{...blank,kind:'behavior',event:'click',targets:[button],effects:[{action:'edit',targets:[summary],value:'clipSummary',group:null,seconds:null}]}]}});
 await s.dispatch({type:'interact'});
 const p=root.querySelector<HTMLElement>('p.sum')!,rename=root.querySelector<HTMLElement>('.rename')!;
 rename.click();expect(dialogs,'the app’s own click still runs').toBe(1);expect(p.getAttribute('contenteditable')).toBeTruthy();
 rename.click();expect(dialogs).toBe(2);expect(p.getAttribute('contenteditable')).toBeNull();
 s.destroy();
});

it('tries what it built before saying done: editing that waits for words that never appear is reported, not called applied',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=`<main><div class="clip"><span>Clip</span><button aria-label="Edit name">✎</button><p class="sum">Overall summary.</p></div></main>`;
 localStorage.clear();const root=document.querySelector('main')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'x'})).assistant!.context!;const summary=c.elements.find(e=>e.tag==='p')!.ref;
 const result=s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'x',question:null,candidates:[],actions:[{...blank,kind:'behavior',event:'load',targets:[summary],condition:{ref:null,text:'Cancel',key:null,is:null,present:true},effects:[{action:'edit',targets:[summary],value:'s',group:null,seconds:null}]}]}});
 await expect(result).rejects.toThrow(/Tried it and it doesn’t work yet: This only starts once “Cancel” appears/);
 s.destroy();
});
