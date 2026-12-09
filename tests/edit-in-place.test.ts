// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {plainReason} from '../extension/assistant/recovery';

const blank={element:null,text:null,labels:[],position:null,styleRef:null,style:null,destination:null,newViewTitle:null,effects:null,event:null,condition:null,resultRef:null,radioGroup:null,inputType:null};
const settle=()=>new Promise(resolve=>setTimeout(resolve,300));

it('a clip summary becomes editable in place while that clip is in the app’s own Edit mode, and keeps what was typed',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');
 document.body.innerHTML=`<main>${['Student explains eight groups','Partners compare answers'].map((title,i)=>`<article class="clip"><div class="head"><h3>${title}</h3><button class="edit">Edit</button></div>
  <p class="sum">Summary ${i}: purposeful questioning supported reasoning.</p><div class="bars"><span>Questioning</span></div><p class="note">Feedback ${i}</p></article>`).join('')}</main>`;
 // The app's own Edit: shows Cancel inside that clip; Cancel leaves edit mode.
 for(const clip of document.querySelectorAll('article')){const head=clip.querySelector('.head')!;
  clip.querySelector('.edit')!.addEventListener('click',()=>{const cancel=document.createElement('button');cancel.className='cancel';cancel.textContent='Cancel';cancel.addEventListener('click',()=>cancel.remove());head.append(cancel);});}
 localStorage.clear();const root=document.querySelector('main')!;
 const s=new Session(root,new Repository(new BrowserStorage()),new URL('https://example.test/'),{assistantEnabled:true});await s.init();await s.dispatch({type:'edit'});
 const c=(await s.dispatch({type:'assistantContext',instruction:'Clicking Edit should let me edit the summary in the same text'})).assistant!.context!;
 const summary=c.elements.find(e=>e.tag==='p'&&e.text.startsWith('Summary 0'))!.ref;
 await s.dispatch({type:'assistantApply',token:c.token,plan:{status:'edit',message:'Summary editable in Edit mode.',question:null,candidates:[],actions:[
  {...blank,kind:'behavior',event:'load',everyMatch:true,targets:[summary],condition:{ref:null,text:'Cancel',key:null,is:null,present:true},effects:[{action:'edit',targets:[summary],value:'clipSummary',group:null,seconds:null}]}]}});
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
 root.querySelector<HTMLElement>('.cancel')!.click();await settle();
 expect(one.getAttribute('contenteditable')).toBeNull();
 expect(one.textContent).toBe('Edited overview of all rubrics.');expect(two.textContent).toBe('Summary 1: purposeful questioning supported reasoning.');

 // The second clip's own Edit keeps its own text.
 root.querySelectorAll<HTMLElement>('.edit')[1].click();await settle();
 expect(two.getAttribute('contenteditable')).toBeTruthy();expect(one.getAttribute('contenteditable')).toBeNull();
 two.textContent='Second clip text.';two.dispatchEvent(new Event('input'));
 root.querySelectorAll<HTMLElement>('.cancel')[0].click();await settle();
 expect(one.textContent).toBe('Edited overview of all rubrics.');expect(two.textContent).toBe('Second clip text.');
 s.destroy();
});

it('says in plain words which element it lost',()=>{
 expect(plainReason('css “Summarize all rubrics in up to three sentences.”: target missing or ambiguous')).toBe('I couldn’t find “Summarize all rubrics in up to three sentences.” on the page when applying it, often because it’s something I had just added or changed. Retry and I’ll look for it again');
});
