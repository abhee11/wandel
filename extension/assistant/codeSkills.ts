/**
 * Skills for code mode: a tested playbook and example for each kind of request testers make often. The ones that
 * match a request go to the AI with it, so it starts from code that works instead of working each pattern out again.
 * Each example is run in tests/code-skills.test.ts on a page like the ones it was written for.
 */
export type CodeSkill={id:string;title:string;when:RegExp;guide:string;example:{html:string;css:string;js:string;checks:string}};

export const codeSkills:CodeSkill[]=[
 {id:'join-group',title:'Add items to a group the app already has (tabs, metrics, filters, segments)',
  when:/\b(tabs?|metrics?|filters?|segments?|chips?|pills?|toggle between|switch between|like (the )?\w+( \w+)? (tab|metric)|similar to|same as)\b/i,
  guide:`Place your items inside the app's group container (position "inside" or next to an app item), reusing the app items' own classes so they look the same. Name the app's items and the app's content area in refs.
On a click on yours: mark yours selected, copy the app's unselected look onto every app item (inline style, exactly as the app's unselected one computes), and show your content: either write it into the app's content area (save the app's text first) or show your own panel and hide the app's area.
On a click on an app item (wandel.onAppClick): unselect yours, restore the app's content area exactly (its text or its display), and let the app's own selection show. Keep the chosen key in wandel.state and redraw from it on start.
Check every item after every other item, yours and the app's: exactly one looks selected, and only its content is visible.
When the page shows wandel-draws on the app's items (for example "::after: background rgb(142, 71, 255), 4px tall"), the app draws its selection in ::before/::after and switches it by swapping a class (styled-components: the selected item has one generated class, the others another). Inline styles can't reach ::before/::after, so:
- Make yours look exactly like the app's: give your item the app items' shared class plus the selected item's generated class while yours is selected, and the unselected item's class otherwise (class names from the page you were given).
- Switch the app's mark off with CSS while yours is selected, keyed on an attribute of your own element, never on the app's items (the app rewrites their classes): .Row:has([data-wx-on]) > .AppItem::after{background-color:transparent!important} and ::before{background:none!important}, plus every other property that differs between the app's selected and unselected item (the label's colour). Set data-wx-on on your selected item; remove it when an app item is clicked.
- The app may lay an invisible button over each item: wandel.onAppClick on the item's selector still catches clicks on anything inside it, and your own item can listen for clicks on itself.`,
  example:{html:`<div class="Metric-sc-31 wx-tab" data-key="coverage"><span>55%</span><span>LESSON PLAN COVERAGE</span></div>`,
   css:`.wx-tab{cursor:pointer}`,
   js:`const content=wandel.el('content'),appTabs=[...document.querySelectorAll('.Metric-sc-31')].filter(t=>!wandel.root.contains(t));
const mine=[...wandel.root.querySelectorAll('[data-key]')],texts={coverage:'Coverage feedback'};
// The app's own selected look, read from whichever app tab has a visible underline now.
const lit=t=>{const c=getComputedStyle(t);return c.borderBottomStyle!=='none'&&parseFloat(c.borderBottomWidth)>0&&!/transparent|rgba\\(0, 0, 0, 0\\)/.test(c.borderBottomColor);};
const look=getComputedStyle(appTabs.find(lit)||appTabs[0]),on=look.borderBottomWidth+' solid '+look.borderBottomColor,off=look.borderBottomWidth+' solid rgba(0, 0, 0, 0)';
// What this script wrote on app tabs, to take back only where the app hasn't changed it since.
const prior=new Map();let showing='';
function show(key){showing=key;wandel.state.set('wx_tab',key);for(const t of mine)t.style.borderBottom=t.dataset.key===key?on:off;
 for(const t of appTabs){if(!prior.has(t))prior.set(t,t.style.borderBottom);t.style.borderBottom=off;}
 if(!content.dataset.wxSaved)content.dataset.wxSaved='1',wandel.state.set('wx_app_text',content.textContent);content.textContent=texts[key];}
function clear(){const was=showing;showing='';wandel.state.set('wx_tab','');for(const t of mine)t.style.borderBottom=off;
 for(const [t,value] of prior)if(t.style.borderBottom===off)t.style.borderBottom=value;prior.clear();
 // The app wrote its own content for the tab it selected; put the old text back only if ours is still there.
 if(was&&content.textContent===texts[was])content.textContent=wandel.state.get('wx_app_text')||'';delete content.dataset.wxSaved;}
for(const t of mine)t.addEventListener('click',()=>show(t.dataset.key));
wandel.onAppClick('.Metric-sc-31',el=>{if(!wandel.root.contains(el))clear();});
const saved=wandel.state.get('wx_tab');if(saved&&texts[saved])show(saved);`,
   checks:`const tabs=()=>[...document.querySelectorAll('.Metric-sc-31')];
const lit=t=>{const c=getComputedStyle(t);return c.borderBottomStyle!=='none'&&!/transparent|rgba\\(0, 0, 0, 0\\)/.test(c.borderBottomColor)&&parseFloat(c.borderBottomWidth)>0;};
for(const a of tabs())for(const b of tabs()){await check.click(a);await check.click(b);const on=tabs().filter(lit);check.expect(on.length===1&&on[0]===b,'After clicking '+check.text(b)+', '+on.length+' tabs look selected.');}`}},
 {id:'mode-from-menu',title:'A menu item that switches the screen into a mode (select rows, bulk change, floating bar)',
  when:/\b(menu|3 dots|three dots|kebab|option to|mode)\b.*\b(checkbox|select|bulk|bar|save|change)\b|\b(checkbox|select)\w*\b.*\b(menu|mode)\b/i,
  guide:`Add the menu item into the app's menu (append a new element to the menu container, styled with the menu items' classes). Its click closes the menu (hide it) and turns the mode on in wandel.state.
In the mode: add your controls next to each row (a checkbox you create inside each row, at its start), hide the app's controls the mode replaces (display none) and show your bar. Keep "select all" working: if the app has one, either drive your checkboxes from it with onAppClick or hide it and add your own.
Save applies the change to the app's elements (their text) and records it in wandel.state so it survives a redraw; Cancel or Done leaves the mode and restores everything the mode changed.
Rows may be redrawn by the app: write one idempotent decorate() that adds what's missing, call it on start and every 500 ms while the mode is on.
Check: open the menu the way a person does (click the app's menu button first), pick your item, tick rows, choose, save, and expect the rows' text to change; then leave the mode and expect the app's controls back.`,
  example:{html:`<div class="wx-bar" hidden><label><input type="radio" name="wx-to" value="Educator"> Change to Educator</label><label><input type="radio" name="wx-to" value="Participant"> Change to Participant</label><button class="wx-save" disabled>Save</button><button class="wx-cancel">Cancel</button></div>`,
   css:`.wx-bar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:16px;align-items:center;padding:12px 16px;border-radius:12px;background:#202030;color:#fff;z-index:20}.wx-bar[hidden]{display:none}.wx-check{margin-right:8px}`,
   js:`const menu=wandel.el('menu'),rows=()=>[...wandel.el('list').querySelectorAll('.Turn-sc-44')],appBar=wandel.el('appBar'),bar=wandel.root.querySelector('.wx-bar');
let item=menu.querySelector('.wx-item');if(!item){item=document.createElement('div');item.className=(menu.firstElementChild?.className||'')+' wx-item';item.textContent='Correct speaker labels';menu.appendChild(item);}
let on=wandel.state.get('wx_mode')==='1',to='';const labels=JSON.parse(wandel.state.get('wx_labels')||'{}');
function decorate(){rows().forEach((row,i)=>{let box=row.querySelector('.wx-check');if(!box&&on){box=document.createElement('input');box.type='checkbox';box.className='wx-check';box.onchange=draw;row.insertBefore(box,row.firstChild);}if(box)box.style.display=on?'':'none';const who=row.querySelector('.Speaker-sc-45');if(labels[i]&&who&&who.textContent!==labels[i])who.textContent=labels[i];});}
function draw(){decorate();bar.hidden=!on;appBar.style.display=on?'none':'';const any=rows().some(r=>r.querySelector('.wx-check')?.checked);wandel.root.querySelector('.wx-save').disabled=!(any&&to);}
item.addEventListener('click',()=>{on=true;wandel.state.set('wx_mode','1');menu.style.display='none';draw();});
wandel.onAppClick(wandel.el('menuButton'),()=>{menu.style.display='';});
for(const r of wandel.root.querySelectorAll('[name=wx-to]'))r.addEventListener('change',()=>{to=r.value;draw();});
wandel.root.querySelector('.wx-save').addEventListener('click',()=>{rows().forEach((row,i)=>{const box=row.querySelector('.wx-check');if(box?.checked){labels[i]=to;box.checked=false;}});wandel.state.set('wx_labels',JSON.stringify(labels));draw();});
wandel.root.querySelector('.wx-cancel').addEventListener('click',()=>{on=false;wandel.state.set('wx_mode','');draw();});
setInterval(()=>{if(on)decorate();},500);draw();`,
   checks:`await check.click(check.el('menuButton'));await check.click([...document.querySelectorAll('.wx-item')][0]);
const rows=[...document.querySelectorAll('.Turn-sc-44')];check.expect(rows.every(r=>check.shown(r.querySelector('.wx-check'))),'Every row should have a visible checkbox in the mode.');
await check.click(rows[1].querySelector('.wx-check'));await check.click(document.querySelector('[name=wx-to][value=Educator]'));await check.click(document.querySelector('.wx-save'));
check.expect(check.text(rows[1].querySelector('.Speaker-sc-45'))==='Educator','Save should change the ticked row to Educator.');`}},
 {id:'edit-in-place',title:'Make text editable in place (with the app’s Edit, or its own)',
  when:/\b(edit|editable|rename|change the text|in place|inline)\b/i,
  guide:`Edit the text where it is: make that same element editable (contenteditable="plaintext-only", focus it, put the caret at the end), with a subtle outline while editing. Never swap it for a separate textarea, input or box: people asked for this explicitly ("there shouldn't be a separate box").
App controls often open their own dialog (an Edit button that renames): that dialog takes the keyboard focus, which would end your editing at once. So start editing only once no dialog is open (check every 200 ms), never in the same moment as the app's click; and do not make the same control finish editing, since pressing it again opens the dialog again.
Decide from the user's words whether the app's own control keeps doing what it does: "as well", "also", "too" mean it does, so react with wandel.onAppClick (after the app; if the app opens a dialog, start editing when it closes or right away); "instead", "rather than" mean it doesn't, so use wandel.takeOverClick. If unsure, keep the app's behaviour and add your own way in too (clicking the text itself).
Finish on Enter or on blur (clicking away); Escape puts the old text back. Then remove contenteditable, keep the text in wandel.state under a key per item, and show saved text on start. Only the item whose control was used becomes editable.
Check: use the control (or click the text), expect the text itself to be editable (it has the contenteditable attribute) and no new input or textarea, change it, click away, and expect the new text and editing off.`,
  example:{html:`<p class="wx-summary">Students met most criteria.</p>`,css:`.wx-summary[contenteditable]{outline:2px solid #b9a6ff;outline-offset:2px;border-radius:4px}`,
   js:`const p=wandel.root.querySelector('.wx-summary');const saved=wandel.state.get('wx_summary');if(saved)p.textContent=saved;let before='';
function edit(){if(p.hasAttribute('contenteditable'))return;before=p.textContent;p.setAttribute('contenteditable','plaintext-only');p.focus();}
function done(keep){if(!p.hasAttribute('contenteditable'))return;if(!keep)p.textContent=before;p.removeAttribute('contenteditable');wandel.state.set('wx_summary',p.textContent);}
p.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();done(true);}if(e.key==='Escape')done(false);});
p.addEventListener('blur',()=>done(true));p.addEventListener('click',edit);
// The app's Edit may open its own dialog, which takes the focus: start editing once no dialog is open.
const dialogOpen=()=>!!document.querySelector('[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]');
let tries=0;function editWhenFree(){if(dialogOpen()&&tries++<300){setTimeout(editWhenFree,200);return;}tries=0;edit();}
wandel.onAppClick(wandel.el('editButton'),()=>setTimeout(editWhenFree,0));`,
   checks:`await check.click(check.el('editButton'));const dialogClose=document.querySelector('[role=dialog] .close');if(dialogClose){await check.click(dialogClose);}await check.wait(400);const p=document.querySelector('.wx-summary');check.expect(p.hasAttribute('contenteditable'),'Edit should make the summary itself editable.');
check.expect(!document.querySelector('[data-dx-code] textarea,[data-dx-code] input'),'There should be no separate editing box.');
p.textContent='New summary.';p.dispatchEvent(new Event('blur'));check.expect(!p.hasAttribute('contenteditable')&&check.text(p)==='New summary.','Clicking away should keep the new text and stop editing.');`}},
 {id:'add-content',title:'Add a card, summary, banner or section that matches the page',
  when:/\b(add|put|show|insert|place)\b.*\b(summary|card|banner|section|text|note|panel|message|header|title|label|badge)\b/i,
  guide:`Find the nearest app element of the same kind (a sibling card, the text below the bars the user points at) and copy its look: reuse its classes on your markup, and read its computed font, size, colour and spacing (explore with inspect when the CSS isn't enough). Place it exactly where the user said ("above the bars": before the bars' container, inside the same parent).
If the same thing must appear on each repeated item (every clip, every row), add it to each one from the script with an idempotent decorate() over all items, called on start and every 500 ms.
Content that must stay the same when the user clicks around (a summary that doesn't change with the selected rubric) lives in your own element, not in an app element the app rewrites.
Check: it shows where it should for every item, with the right text, and stays when the app's controls are clicked.`,
  example:{html:'',css:`.wx-note{margin:0 0 8px}`,
   js:`function decorate(){for(const item of document.querySelectorAll('.Clip-sc-50')){if(item.querySelector('.wx-note'))continue;const bars=item.querySelector('.Bars-sc-51');if(!bars)continue;const p=document.createElement('p');p.className=(item.querySelector('.Feedback-sc-52')?.className||'')+' wx-note';p.textContent='Summary for this clip.';bars.before(p);}}
decorate();setInterval(decorate,500);`,
   checks:`for(const item of document.querySelectorAll('.Clip-sc-50'))check.expect(check.shown(item.querySelector('.wx-note')),'Every clip should show its summary.');`}},
 {id:'overlay',title:'A dialog, drawer or popover the prototype opens',
  when:/\b(modal|dialog|popup|pop-up|popover|drawer|overlay|sheet|lightbox)\b/i,
  guide:`Build it inside your own markup with position:fixed, a backdrop, and a high z-index, hidden until opened. Open it from your control or from an app control (onAppClick, or takeOverClick when it replaces what the app does). Close on the close button, on the backdrop and on Escape, and return focus to what opened it. Match the app's own dialogs if it has one (explore it).
Check: open, see it, close each way, and see it gone.`,
  example:{html:`<div class="wx-backdrop" hidden><div class="wx-dialog" role="dialog" aria-modal="true"><p>Hello</p><button class="wx-close">Close</button></div></div>`,
   css:`.wx-backdrop{position:fixed;inset:0;background:#0006;display:flex;align-items:center;justify-content:center;z-index:1000}.wx-backdrop[hidden]{display:none}.wx-dialog{background:#fff;border-radius:12px;padding:24px;min-width:320px}`,
   js:`const back=wandel.root.querySelector('.wx-backdrop');const open=()=>{back.hidden=false;};const close=()=>{back.hidden=true;};
wandel.onAppClick(wandel.el('opener'),open);wandel.root.querySelector('.wx-close').addEventListener('click',close);back.addEventListener('click',e=>{if(e.target===back)close();});document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});`,
   checks:`await check.click(check.el('opener'));check.expect(check.shown(document.querySelector('.wx-dialog')),'The dialog should open.');await check.click(document.querySelector('.wx-close'));check.expect(!check.shown(document.querySelector('.wx-dialog')),'Close should close it.');`}},
];

/** The skills for a request, best first, at most two. */
export function skillsFor(instruction:string){return codeSkills.filter(skill=>skill.when.test(instruction)).slice(0,2);}
export function skillsBrief(instruction:string){
 const chosen=skillsFor(instruction);if(!chosen.length)return '';
 return '# Skills for this request\nPlaybooks that have worked for requests like this one. Follow the approach; adapt the names, selectors and content to this page (the examples use made-up class names).\n\n'+chosen.map(skill=>`## ${skill.title}\n${skill.guide}\n\nExample script:\n${skill.example.js}\n\nExample checks:\n${skill.example.checks}`).join('\n\n');
}
