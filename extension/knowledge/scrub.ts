import {parse,type Node} from 'acorn';
/**
 * Takes the page's words out of what code mode shares with a team: its notes, and the components it built. What stays is
 * how things work: structure, class names, styles, the script's logic. The extension runs this before sending and the
 * server runs it again on what arrives, so a buggy or older extension can't store content. Running it twice changes nothing.
 * No DOM here, because the server has none.
 */
const EMAIL=/[^\s@]+@[^\s@]+\.[^\s@]+/,PHONE=/\+?\d[\d\s().-]{7,}\d/,LONG_NUMBER=/(?<![\w-])\d{4,}(?![\w-])/,URLISH=/\b(?:https?:\/\/|www\.)\S+/i;
const HOLE=/^text \d+$/;
/** Each removed text gets a stable name, so the same text in the markup and the script still matches. */
function holes(){const names=new Map<string,string>();return (text:string)=>{const key=text.replace(/\s+/g,' ').trim();if(!key||HOLE.test(key))return key;let name=names.get(key);if(!name){name='text '+(names.size+1);names.set(key,name);}return name;};}
type Hole=ReturnType<typeof holes>;

/** Values that are plainly CSS: sizes, colours, functions and keywords. */
const cssWord=/^(?:[-+]?[\d.]+(?:px|em|rem|%|s|ms|vh|vw|deg|fr)?|#[0-9a-f]{3,8}|solid|dashed|dotted|none|transparent|auto|inherit|initial|unset|normal|bold|flex|inline-flex|grid|block|inline|inline-block|contents|absolute|relative|fixed|sticky|static|hidden|visible|pointer|default|center|left|right|top|bottom|start|end|flex-start|flex-end|space-between|stretch|row|column|wrap|nowrap|underline|uppercase|capitalize|ease|linear|currentcolor|!important|max-content|min-content|fit-content|scroll|pre-wrap|both|all|text|white|black)$/i;
const cssValue=(text:string)=>{const flat=text.replace(/\b(?:rgba?|hsla?|var|calc|translate[XYZ]?|scale|rotate|linear-gradient|min|max|clamp)\((?:[\d.,%\s/+*-]|px|em|rem|deg|to|top|left|right|bottom|--[\w-]+|rgba?|\(|\))*\)/g,'0');const words=flat.split(/[\s,]+/).filter(Boolean);return words.length>0&&words.length<16&&words.every(word=>cssWord.test(word));};
/** Attributes whose value says how something works, not what it says. */
const codeAttributes=new Set(['class','role','type','hidden','tabindex','contenteditable','aria-selected','aria-pressed','aria-expanded','aria-checked','aria-hidden','aria-modal','aria-current','aria-disabled','data-state','disabled','checked','open','for','id','name','dir']);
const token=(value:string)=>/^[\w:/.[\]()%#&>~+*=,-]+(?:\s+[\w:/.[\]()%#&>~+*=,-]+)*$/.test(value)&&!EMAIL.test(value)&&!LONG_NUMBER.test(value);
/** A selector, with what its attribute filters compare against taken out unless it is about state. */
function selector(text:string,hole:Hole){return text.replace(/\[\s*([\w-]+)\s*([~|^$*]?=)\s*("[^"]*"|'[^']*'|[^\]\s]+)\s*(i?)\s*\]/g,(_all,name:string,op:string,raw:string,flag:string)=>{const value=raw.replace(/^["']|["']$/g,'');return codeAttributes.has(name.toLowerCase())&&token(value)?`[${name}${op}"${value}"${flag?' '+flag:''}]`:`[${name}${op}"${hole(value)}"]`;});}
const looksSelector=(text:string)=>/^(?:[a-z][a-z0-9]*)?(?:[.#:[*>][\w\s.#:[\]()="'>~+*,-]*)$/.test(text.trim())&&/[.#[:]/.test(text)&&!EMAIL.test(text);
/** Names only code uses: kebab-case or snake_case, like lp_selected or data-key. */
const looksName=(text:string)=>/^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)+$/.test(text)&&!LONG_NUMBER.test(text);

const strip=(css:string)=>css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g,'');
export function scrubCss(css:string){
 return strip(css).replace(/@import[^;]*;?/gi,'').replace(/url\s*\([^)]*\)/gi,'none').replace(/(\bcontent\s*:\s*)("[^"]*"|'[^']*')/gi,'$1""').replace(/\[\s*([\w-]+)\s*([~|^$*]?=)\s*("[^"]*"|'[^']*'|[^\]\s]+)\s*\]/g,(all,name:string)=>codeAttributes.has(name.toLowerCase())?all:`[${name}]`).trim();
}
/** Controls whose few words are part of the app's design, as the component library already keeps them. */
const LABELS=new Set(['button','label']);
const isLabel=(text:string)=>text.length<=48&&text.split(' ').length<=4&&!EMAIL.test(text)&&!PHONE.test(text)&&!LONG_NUMBER.test(text);
const entity=(text:string)=>text.replace(/[<>"]/g,'');
function markup(html:string,hole:Hole){
 let out='';const open:string[]=[];
 const pattern=/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<(\/?)([a-z][\w-]*)((?:\s+|\/|[^\s=>"'/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)>|[^<]+|</gi;
 for(const match of html.matchAll(pattern)){
  const [all,skipped,closing,rawTag,rawAttributes]=match;
  if(all.startsWith('<!--')||skipped)continue;
  if(!rawTag){const text=all.replace(/\s+/g,' ').trim();if(text&&text!=='<')out+=LABELS.has(open.at(-1)||'')&&isLabel(text)?entity(text):hole(text);continue;}
  const tag=rawTag.toLowerCase();
  if(closing){const at=open.lastIndexOf(tag);if(at>=0)open.length=at;out+=`</${tag}>`;continue;}
  let attributes='';
  for(const [,name,quoted] of (rawAttributes||'').matchAll(/([^\s=>"'/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>"']+))?/g)){
   const key=name.toLowerCase();if(!/^[a-z][\w-]*$/.test(key)||/^on/.test(key)||['href','src','srcset','action','poster'].includes(key))continue;
   if(quoted===undefined){attributes+=' '+key;continue;}
   const value=quoted.replace(/^["']|["']$/g,'');
   if(key==='style')attributes+=` style="${scrubCss(value).replace(/"/g,"'")}"`;
   else if(value==='')attributes+=` ${key}=""`;
   else attributes+=` ${key}="${codeAttributes.has(key)&&token(value)||/^(?:true|false|[\d.]{1,3})$/.test(value)?value:hole(value)}"`;
  }
  out+=`<${tag}${attributes}>`;if(!/^(?:br|hr|img|input|wbr|path|circle|rect|line|polyline|polygon)$/.test(tag)&&!/\/\s*$/.test(rawAttributes||''))open.push(tag);
 }
 return out;
}

type AnyNode=Node&Record<string,any>;
/** Calls whose string arguments are code: what they find, listen for or name. A number is how many arguments, from the first. */
const selectorCalls=new Set(['querySelector','querySelectorAll','closest','matches','onAppClick','takeOverClick']);
const nameCalls:Record<string,number>={addEventListener:1,removeEventListener:1,createElement:1,getElementsByClassName:1,getElementById:1,getPropertyValue:1,setProperty:1,removeProperty:1,removeAttribute:1,hasAttribute:1,getAttribute:1,toggleAttribute:1,setAttribute:1,el:1,get:1,set:1,on:1,add:9,remove:9,toggle:1,contains:1,replace:0};
/** The script with every string that could be the page's words replaced, comments removed and literal numbers over 3 digits zeroed; null when it can't be read. */
function script(js:string,hole:Hole):string|null{
 const wrap=(text:string)=>JSON.stringify(text).replace(/<\//g,'<\\/');
 const visit=(node:AnyNode,parent?:AnyNode,key?:string,index=0):void=>{
  if(node.type==='Literal'&&typeof node.value==='string'){edits.push([node.start,node.end,wrap(string(node.value,parent,key,index))]);return;}
  if(node.type==='Literal'&&node.regex){const safe=looksSelector(node.regex.pattern)||cssValue(node.regex.pattern)||/^(?:\\.|[\W\d_]|transparent|none|px)*$/.test(node.regex.pattern);if(!safe)edits.push([node.start,node.end,'/text/']);return;}
  if(node.type==='Literal'&&typeof node.value==='number'&&/\d{4,}/.test(String(node.value))){edits.push([node.start,node.end,'0']);return;}
  if(node.type==='TemplateLiteral'){
   for(const quasi of node.quasis as AnyNode[]){const text=String(quasi.value.cooked??''),plain=text.replace(/\s+/g,' ').trim();if(plain){const kept=/<[a-z]/i.test(text)?markup(text,hole):keep(plain,hole)??hole(plain);edits.push([quasi.start,quasi.end,(/^\s/.test(text)?' ':'')+kept.replace(/[`\\]|\$\{/g,'')+(/\s$/.test(text)?' ':'')]);}}
   for(const [i,expression] of (node.expressions as AnyNode[]).entries())visit(expression,node,'expressions',i);return;}
  // A key written with a capital, or quoted, may be a person or a title.
  if(node.type==='Property'&&!node.computed&&node.key.type==='Identifier'&&/^[A-Z][a-z]/.test(node.key.name)&&!node.shorthand)edits.push([node.key.start,node.key.end,wrap(hole(node.key.name))]);
  for(const [name,child] of Object.entries(node)){
   if(name==='type'||name==='start'||name==='end')continue;
   if(Array.isArray(child))child.forEach((item,i)=>{if(item&&typeof item.type==='string')visit(item,node,name,i);});
   else if(child&&typeof child==='object'&&typeof child.type==='string')visit(child,node,name);
  }
 };
 const string=(value:string,parent?:AnyNode,key?:string,index=0):string=>{
  if(!value.trim()||value.length===1||value==='use strict'||HOLE.test(value))return value;
  if(parent?.type==='CallExpression'&&key==='arguments'){
   const callee=parent.callee as AnyNode,name=callee.type==='MemberExpression'&&!callee.computed?callee.property.name:callee.type==='Identifier'?callee.name:'';
   if(selectorCalls.has(name)&&index===0&&looksSelector(value))return selector(value,hole);
   if((selectorCalls.has(name)||name==='createElement')&&index===0&&/^[a-z][a-z0-9]*(?:[\s>,]+[a-z][a-z0-9]*)*$/.test(value))return value;
   if(index<(Object.hasOwn(nameCalls,name)?nameCalls[name]:0)&&/^[A-Za-z][\w:-]*$/.test(value)&&!/\d{4,}/.test(value))return value;
   if(name==='getComputedStyle'&&/^::?(?:before|after)$/.test(value))return value;
  }
  // className="…" and x.style.y="…".
  if(parent?.type==='AssignmentExpression'&&key==='right'&&parent.left.type==='MemberExpression'&&!parent.left.computed){
   if(parent.left.property.name==='className'&&token(value))return value;
   if(parent.left.property.name==='innerHTML')return markup(value,hole);}
  if(parent?.type==='UnaryExpression'||parent?.type==='BinaryExpression'&&/^(?:string|function|object|undefined|number|boolean)$/.test(value))return value;
  return keep(value,hole)??(/<[a-z][^>]*>/i.test(value)?markup(value,hole):hole(value));
 };
 const edits:[number,number,string][]=[];
 let tree:AnyNode;
 try{tree=parse(js,{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true,allowAwaitOutsideFunction:true,onComment:(_block,_text,start,end)=>{edits.push([start,end,'']);}}) as AnyNode;}catch{return null;}
 visit(tree);
 let out='',at=0;for(const [start,end,text] of edits.sort((a,b)=>a[0]-b[0])){if(start<at)continue;out+=js.slice(at,start)+text;at=end;}
 return (out+js.slice(at)).replace(/[ \t]+$/gm,'').replace(/\n{2,}/g,'\n').trim();
}
const keep=(text:string,hole:Hole):string|null=>/^(?:true|false|on|off|open|none|block|flex|all)$/.test(text)||cssValue(text)||looksName(text)?text:looksSelector(text)?selector(text,hole):null;

export type SharedBuild={title:string;html:string;css:string;js:string};
/** A component as a starting point for the next one: how it works, without what it says. Null when its script can't be read. */
export function scrubBuild(build:SharedBuild):SharedBuild|null{
 const hole=holes(),html=markup(build.html,hole),js=script(build.js,hole);if(js===null)return null;
 return {title:scrubTitle(build.title),html,css:scrubCss(build.css),js};
}
/** A component's name, with anything that may name a person or quote the page left out. */
export function scrubTitle(title:string){
 const plain=title.replace(/[<>“”"]/g,'').replace(/\S+[’']s\b/g,'').replace(/\s+/g,' ').trim();
 return (plain&&isLabel(plain)?plain:(scrubNote(plain.slice(0,80))||'').replace(/…/g,'').replace(/\s+/g,' ').replace(/[.“”\s]+$/,'').trim())||'Component';}

/** Capitalised words that are about building, not about anyone. */
const known=new Set(('Wandel React HTML CSS ARIA DOM SVG URL JSON JavaScript The A An Each Every All Any Both Only One Two Three Its It This That These Those When While After Before Then If On In At For From With Without To By As Is Are Do Does Not No Never Always Use Uses Using Set Sets Show Shows Showing Hide Hides Hidden Click Clicks Clicking Clicked Select Selects Selected Selecting Selection Unselected Pressing Press Opening Open Opens Opened Closing Close Closes Closed Text Label Labels Heading Headings Title Titles Tab Tabs Metric Metrics Card Cards Row Rows List Lists Table Tables Column Columns Menu Menus Button Buttons Icon Icons Dialog Dialogs Modal Modals Panel Panels Section Sections Page Pages Screen Screens Content Contents Container Containers Element Elements Component Components Item Items Class Classes Style Styles Inline State States Active Inactive Edit Edits Editing Save Saves Cancel Delete Add Added Remove Removed Feedback Summary Header Footer Sidebar Navigation Checkbox Checkboxes Input Inputs Field Fields Form Forms Filter Filters Chart Charts App Apps Colors Colours Color Colour Font Fonts Border Borders Background Backgrounds Width Height Spacing Layout Redraws Rerenders Clearing Changing Swaps Switching New Overall More Options Original Existing Exploring Explicit Outside Inside Speaker Speakers Floating Clip Clips Summaries Keep Restore Restoring Correction Generate Safer Our Your They There Several Some Other Another Between Below Above Only Unchecked Checked Toggle Toggles Toggling Rubric Rubrics Transcript Hover Focus Scroll Scrolling Popover Dropdown Tooltip Badge Avatar').split(' '));
/** One learned fact without the page's words: quotes and unknown capitalised words are left out, and a fact with an email, address or long number is dropped. */
export function scrubNote(note:string):string|null{
 let text=note.replace(/\s+/g,' ').trim();if(!text||EMAIL.test(text)||URLISH.test(text)||PHONE.test(text)||LONG_NUMBER.test(text))return null;
 text=text.replace(/“[^”]*”|"[^"]*"|(?<!\w)[‘'][^’']*[’'](?!\w)/g,'“…”');
 const code=(word:string)=>/^[.#:[]/.test(word)||/^(?=.*[a-z])[A-Za-z][\w]*[-_][\w-]*[a-z\d][\w-]*$/.test(word)&&!/^[A-Z][a-z]+(?:-[A-Z][a-z]+)+$/.test(word)||/^[a-z]+[A-Z]\w*$/.test(word);
 text=text.split(' ').map(word=>{
  const core=word.replace(/^[(`“]+|[)`”,.;:!?]+$/g,'');if(!core||core==='…'||code(core))return word;
  const bare=core.replace(/[’']s$/,'');
  return /[^\x00-\x7f…“”’–—→×·]/.test(bare)||/^[A-Z]/.test(bare)&&!known.has(bare)&&!/^(?:rgb|M\d)/.test(bare)?word.replace(core,'…'):word;
 }).join(' ').replace(/…(?: …)+/g,'…').replace(/“?“…””?/g,'“…”');
 return text.replace(/[…“”\W]/g,'').length<3?null:text.slice(0,240);
}
/** The facts in a note, one per sentence, each scrubbed. */
export const scrubNotes=(notes:string)=>[...new Set(notes.split(/(?<=[.!?])\s+(?=[A-Z“"`.])|\n+/).map(line=>line.trim()).filter(line=>line.length>8).flatMap(line=>scrubNote(line)??[]))].filter(line=>line.length>8).slice(0,12);
