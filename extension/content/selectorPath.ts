/**
 * A CSS path that finds one element again: its tag and classes, and its ancestors' until the path is unique,
 * with a position only where siblings look alike. Unlike a text match it survives the element's text changing,
 * which is what a code component does to the app elements it works with.
 */
const escape=(value:string)=>typeof CSS!=='undefined'&&CSS.escape?CSS.escape(value):value.replace(/([^a-zA-Z0-9_-])/g,'\\$1').replace(/^(\d)/,'\\3$1 ');
/** Classes Wandel or the browser adds for its own reasons are left out. */
const stable=(name:string)=>!!name&&!/^dx-|^wandel/i.test(name);
function step(el:Element,withPosition:boolean){
 const id=el.getAttribute('id');
 if(id&&!/\d{4,}|^:r|^radix-|^headlessui-/i.test(id))return '#'+escape(id);
 let part=el.tagName.toLowerCase()+[...el.classList].filter(stable).map(name=>'.'+escape(name)).join('');
 if(withPosition&&el.parentElement){const same=[...el.parentElement.children].filter(child=>child.tagName===el.tagName);if(same.length>1)part+=`:nth-of-type(${same.indexOf(el)+1})`;}
 return part;
}
const unique=(selector:string,el:Element,root:ParentNode)=>{try{const found=root.querySelectorAll(selector);return found.length===1&&found[0]===el;}catch{return false;}};
/** The shortest such path inside root, or null when the element is outside it. */
export function selectorPath(el:Element,root:ParentNode):string|null{
 if(!(root as Node).contains(el))return null;
 const parts:string[]=[];
 for(let node:Element|null=el;node&&node!==root;node=node.parentElement){
  parts.unshift(step(node,false));let selector=parts.join(' > ');if(unique(selector,el,root))return selector;
  parts[0]=step(node,true);selector=parts.join(' > ');if(unique(selector,el,root))return selector;
  if(parts[0].startsWith('#'))break;
 }
 const selector=parts.join(' > ');return unique(selector,el,root)?selector:null;
}
/** The element at a saved path, or null when the page no longer has exactly one. */
export function atSelector(selector:string,root:ParentNode):HTMLElement|null{try{const found=root.querySelectorAll<HTMLElement>(selector);return found.length===1?found[0]:null;}catch{return null;}}
