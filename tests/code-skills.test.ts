// @vitest-environment jsdom
// Every skill's example really works, on a page like the ones it was written for: its own checks pass and so do Wandel's.
import {it,expect,describe} from 'vitest';
import {readFileSync} from 'node:fs';
import {describe as describeElement} from '../extension/content/locator';
import {selectorPath} from '../extension/content/selectorPath';
import {Renderer} from '../extension/content/renderer';
import {createWorkflow,addOperation} from '../extension/prototype/engine';
import {runChecks,checkGroup,pageForAI} from '../extension/content/codeMode';
import {codeSkills} from '../extension/assistant/codeSkills';
import type {Operation} from '../extension/shared/model';
import {pressTarget} from '../extension/content/session';
const skill=(id:string)=>codeSkills.find(s=>s.id===id)!.example;
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
const press=async(el:HTMLElement)=>{pressTarget(el).click();await tick();};
async function run(id:string,anchor:string,refs:Record<string,string>){
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,example=skill(id),path=(sel:string)=>selectorPath(document.querySelector(sel)!,root)!;
 const op={id:'code-'+id,kind:'code',title:id,target:describeElement(document.querySelector<HTMLElement>(anchor)!).locator,anchor:path(anchor),position:'inside',html:example.html,css:example.css,js:example.js,
  refs:Object.fromEntries(Object.entries(refs).map(([name,sel])=>[name,path(sel)]))} as Operation;
 const r=new Renderer(root,()=>{});let w=createWorkflow(new URL('https://skills.test/'));w=addOperation(w,w.entry,op);
 expect(r.reconcile(w,w.entry)).toEqual([]);
 const host=document.querySelector<HTMLElement>('[data-dx-code]')!;
 const problems=[...await runChecks(example.checks,{root,press,element:name=>document.querySelector<HTMLElement>(refs[name]),clickable:()=>true}),...await checkGroup(host,press)];
 expect(r.codeReport()[0].errors).toEqual([]);
 return {problems,r};
}

it('join-group: new tabs join the app’s own, one selected at a time',{timeout:30000},async()=>{
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,texts:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'},tabs=new Map([...root.querySelectorAll<HTMLElement>('.Metric-sc-31')].map(tab=>[tab,tab.dataset.metric!]));
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');const metric=tab&&tabs.get(tab);if(!metric)return;for(const [el] of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');root.querySelector('.FeedbackText-sc-40')!.textContent=texts[metric];});
 const {problems}=await run('join-group','.Metrics-sc-30',{content:'.FeedbackText-sc-40'});
 expect(problems).toEqual([]);
});

it('mode-from-menu: the menu item turns on a mode with a checkbox per row, and Save relabels the ticked rows',{timeout:30000},async()=>{
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-record-transcript.html','utf8');
 const {problems}=await run('mode-from-menu','.Card-sc-14v1',{menu:'.Menu-sc-21b',list:'.Transcript-sc-40',appBar:'.FloatingBar-sc-50',menuButton:'.IconButton-sc-77'});
 expect(problems).toEqual([]);
});

it('edit-in-place: the app’s Edit makes the text itself editable, with no separate box',{timeout:30000},async()=>{
 document.body.innerHTML='<main data-site-root><section class="Clip"><button class="Edit">Edit name</button><div class="Bars">bars</div></section></main>';
 // As M2's Edit name does: a rename dialog that takes the focus.
 document.querySelector('.Edit')!.addEventListener('click',()=>{const d=document.createElement('div');d.setAttribute('role','dialog');d.innerHTML='<input value="Clip"><button class="close">Cancel</button>';document.body.append(d);d.querySelector('input')!.focus();d.querySelector('.close')!.addEventListener('click',()=>d.remove());});
 const {problems}=await run('edit-in-place','.Clip',{editButton:'.Edit'});
 expect(problems).toEqual([]);
});

it('add-content: a summary on every repeated item',{timeout:30000},async()=>{
 document.body.innerHTML='<main data-site-root><div class="Clips">'+[1,2].map(n=>`<article class="Clip-sc-50"><div class="Bars-sc-51">bars ${n}</div><p class="Feedback-sc-52">feedback ${n}</p></article>`).join('')+'</div></main>';
 const {problems}=await run('add-content','.Clips',{});
 expect(problems).toEqual([]);expect(document.querySelectorAll('.wx-note')).toHaveLength(2);
});

it('overlay: an app control opens a dialog that closes',{timeout:30000},async()=>{
 document.body.innerHTML='<main data-site-root><header class="Top"><button class="Open">Details</button></header></main>';
 const {problems}=await run('overlay','.Top',{opener:'.Open'});
 expect(problems).toEqual([]);
});

it('the checks have teeth: the tabs example without its app-click handling fails both its own checks and Wandel’s',{timeout:30000},async()=>{
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,tabs=[...root.querySelectorAll<HTMLElement>('.Metric-sc-31')];
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');if(!tab||!tabs.includes(tab))return;for(const el of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');});
 const example=codeSkills.find(s=>s.id==='join-group')!.example,saved=example.js;
 example.js=saved.replace(/wandel\.onAppClick\([^\n]*\n/,'');
 try{const {problems}=await run('join-group','.Metrics-sc-30',{content:'.FeedbackText-sc-40'});
  expect(problems.join('\n')).toMatch(/tabs look selected/);expect(problems.join('\n')).toMatch(/Wandel’s own test/);}
 finally{example.js=saved;}
});

it('Wandel’s own test catches feedback left over from the previously clicked tab',{timeout:30000},async()=>{
 document.body.innerHTML=readFileSync('tests/fixtures/made-up-my-feedback-metrics.html','utf8');
 const root=document.querySelector<HTMLElement>('[data-site-root]')!,texts:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'},tabs=new Map([...root.querySelectorAll<HTMLElement>('.Metric-sc-31')].map(tab=>[tab,tab.dataset.metric!]));
 root.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric-sc-31');const metric=tab&&tabs.get(tab);if(!metric)return;for(const [el] of tabs)el.style.borderBottom='4px solid '+(el===tab?'rgb(123, 41, 255)':'transparent');root.querySelector('.FeedbackText-sc-40')!.textContent=texts[metric];});
 // Two new tabs, each showing its own panel, but a tab never hides the other's panel: Claude's bug in the matrix.
 const example=codeSkills.find(s=>s.id==='join-group')!.example,saved={...example};
 example.html='<div class="Metric-sc-31 wx-tab" data-key="a">A</div><div class="Metric-sc-31 wx-tab" data-key="b">B</div><p class="wx-panel" data-for="a" style="display:none">Panel A</p><p class="wx-panel" data-for="b" style="display:none">Panel B</p>';
 example.js=`const appTabs=[...document.querySelectorAll('.Metric-sc-31')].filter(t=>!wandel.root.contains(t)),mine=[...wandel.root.querySelectorAll('[data-key]')];
 for(const t of mine)t.addEventListener('click',()=>{for(const m of mine)m.style.borderBottom='4px solid '+(m===t?'rgb(123, 41, 255)':'rgba(0, 0, 0, 0)');for(const a of appTabs)a.style.borderBottom='4px solid rgba(0, 0, 0, 0)';wandel.el('content').textContent='Mine';wandel.root.querySelector('[data-for='+t.dataset.key+']').style.display='block';});
 wandel.onAppClick('.Metric-sc-31',el=>{if(!wandel.root.contains(el))for(const m of mine)m.style.borderBottom='4px solid rgba(0, 0, 0, 0)';});`;
 example.checks='';
 try{const {problems}=await run('join-group','.Metrics-sc-30',{content:'.FeedbackText-sc-40'});expect(problems.join('\n')).toMatch(/depends on what was clicked before/);}
 finally{Object.assign(example,saved);}
});

it('Wandel’s own test sees a selection drawn with a shaded background and a separate underline bar',{timeout:30000},async()=>{
 document.body.innerHTML='<main data-site-root><div class="Metrics">'+['engagement','talk','coverage'].map((m,i)=>`<div class="Metric-sc-9 h${i}" data-metric="${m}" style="cursor:pointer"><span>${m.toUpperCase()}</span><div class="Bar-sc-10"></div></div>`).join('')+'</div><p class="FeedbackText">Engagement feedback</p></main>';
 const tabs=[...document.querySelectorAll<HTMLElement>('.Metric-sc-9')];
 const paint=(on:HTMLElement)=>{for(const t of tabs){t.style.backgroundImage=t===on?'linear-gradient(rgb(240, 240, 245), rgb(250, 250, 250))':'none';t.querySelector<HTMLElement>('.Bar-sc-10')!.style.backgroundColor=t===on?'rgb(168, 130, 255)':'rgba(0, 0, 0, 0)';}};
 paint(tabs[0]);document.querySelector('.Metrics')!.addEventListener('click',e=>{const t=(e.target as HTMLElement).closest<HTMLElement>('.Metric-sc-9');if(t){paint(t);document.querySelector('.FeedbackText')!.textContent=t.dataset.metric+' feedback';}});
 const example=codeSkills.find(s=>s.id==='join-group')!.example,saved={...example};
 // Lights its own tab but never clears the app's highlight: what the screenshot shows.
 example.html='<div class="wx" style="cursor:pointer"><span>COVERAGE+</span><div class="Bar-sc-10"></div></div>';
 example.css='';example.checks='';
 example.js=`const me=wandel.root.querySelector('.wx');me.addEventListener('click',()=>{me.querySelector('.Bar-sc-10').style.backgroundColor='rgb(123, 41, 255)';});
 wandel.onAppClick('.Metric-sc-9',el=>{if(!wandel.root.contains(el))me.querySelector('.Bar-sc-10').style.backgroundColor='rgba(0, 0, 0, 0)';});`;
try{const {problems}=await run('join-group','.Metrics',{});expect(problems.join('\n')).toMatch(/Wandel’s own test: after clicking “COVERAGE\+”, .* still look/);}
 finally{Object.assign(example,saved);}
});

describe('M2’s metrics as they really are: selection drawn in ::before/::after by a swapped class',()=>{
 const load=()=>{
  document.body.innerHTML=readFileSync('tests/fixtures/m2-feedback-metrics.html','utf8').replace(/^<!--.*?-->\n/,'');
  const root=document.querySelector<HTMLElement>('[data-site-root]')!,feedback:Record<string,string>={engagement:'Engagement feedback',talk:'Talk time feedback'};
  // As M2's React: the overlay button takes the click; the app rewrites each item's className.
  const items=[...root.querySelectorAll<HTMLElement>('.SlideItem-sc-14v1ufw-2')];
  for(const item of items)item.querySelector('.SlideItemButton-sc-14v1ufw-8')!.addEventListener('click',()=>{for(const other of items)other.className='SlideItem-sc-14v1ufw-2 '+(other===item?'iDFmbb':'dopxfo');root.querySelector('.FeedbackText-sc-40')!.textContent=feedback[item.dataset.metric!];});
 };
 const swap=(js:string,html:string)=>{const example=codeSkills.find(s=>s.id==='join-group')!.example,saved={...example};Object.assign(example,{html,js,css:'.SliderContent-sc-14v1ufw-1:has([data-wx-on]) > .SlideItem-sc-14v1ufw-2::after{background-color:transparent!important}\n.SliderContent-sc-14v1ufw-1:has([data-wx-on]) > .SlideItem-sc-14v1ufw-2::before{background:none!important}\n.SliderContent-sc-14v1ufw-1:has([data-wx-on]) > .SlideItem-sc-14v1ufw-2 .Label-sc-14v1ufw-5{color:rgb(110,108,127)!important}',checks:''});return ()=>Object.assign(example,saved);};
 const html='<div class="SlideItem-sc-14v1ufw-2 dopxfo wx-item"><div class="MeterWrapper-sc-14v1ufw-3"><span class="Score-sc-14v1ufw-6">55%</span></div><div class="Label-sc-14v1ufw-5"><span>Lesson plan coverage</span></div></div>';

 it('the page the AI reads says where the selection is drawn',()=>{
  load();const {html}=pageForAI(document.querySelector<HTMLElement>('[data-site-root]')!);
  expect(html).toMatch(/class="SlideItem-sc-14v1ufw-2 iDFmbb"[^>]*wandel-draws="::before: background gradient[^"]*; ::after: background rgb\(142, 71, 255\), 4px tall"/);
  expect(html).not.toMatch(/class="SlideItem-sc-14v1ufw-2 dopxfo"[^>]*wandel-draws/);
 });

 it('checks can read what ::after draws, as they would in Chrome',{timeout:30000},async()=>{
  load();const root=document.querySelector<HTMLElement>('[data-site-root]')!;
  const problems=await runChecks(`const [a,b]=document.querySelectorAll('.SlideItem-sc-14v1ufw-2');
check.expect(getComputedStyle(a,'::after').backgroundColor==='rgb(142, 71, 255)','selected bar: '+getComputedStyle(a,'::after').backgroundColor);
check.expect(getComputedStyle(b,'::after').backgroundColor==='rgba(0, 0, 0, 0)','unselected bar: '+getComputedStyle(b,'::after').backgroundColor);
await check.click(b.querySelector('button'));check.expect(getComputedStyle(b,'::after').getPropertyValue('background-color')==='rgb(142, 71, 255)','after clicking Talk Time');`,{root,press,element:()=>null,clickable:()=>true});
  expect(problems).toEqual([]);
 });

 it('a component that copies the app’s class and switches its bar off with CSS passes Wandel’s test',{timeout:30000},async()=>{
  load();const restore=swap(`const mine=wandel.root.querySelector('.wx-item'),content=wandel.el('content');let saved='';
function set(on){mine.classList.toggle('iDFmbb',on);mine.classList.toggle('dopxfo',!on);if(on)mine.setAttribute('data-wx-on','');else mine.removeAttribute('data-wx-on');}
mine.addEventListener('click',()=>{set(true);if(!saved)saved=content.textContent;content.textContent='Coverage feedback';});
wandel.onAppClick('.SlideItem-sc-14v1ufw-2',el=>{if(wandel.root.contains(el))return;set(false);saved='';});set(false);`,html);
  try{const {problems}=await run('join-group','.SliderContent-sc-14v1ufw-1',{content:'.FeedbackText-sc-40'});expect(problems).toEqual([]);}finally{restore();}
 });

 it('a component that only sets inline borders leaves two lit, and Wandel’s test says so',{timeout:30000},async()=>{
  load();const restore=swap(`const mine=wandel.root.querySelector('.wx-item'),content=wandel.el('content'),apps=[...document.querySelectorAll('.SlideItem-sc-14v1ufw-2')].filter(t=>!wandel.root.contains(t));
mine.addEventListener('click',()=>{mine.style.borderBottom='4px solid rgb(142, 71, 255)';for(const a of apps)a.style.borderBottom='4px solid transparent';content.textContent='Coverage feedback';});
wandel.onAppClick('.SlideItem-sc-14v1ufw-2',el=>{if(!wandel.root.contains(el))mine.style.borderBottom='';});`,html);
  try{const {problems}=await run('join-group','.SliderContent-sc-14v1ufw-1',{content:'.FeedbackText-sc-40'});expect(problems.join('\n')).toMatch(/Wandel’s own test: after clicking “55%.*still look/);}finally{restore();}
 });
});
