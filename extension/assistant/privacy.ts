import {parentOf} from './dom';
/** Deliberately excludes input values, URLs, credentials and private DOM subtrees. */
export function cleanText(value:string,max=180){return value.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/ig,'[email]').replace(/\b(?:sk-|pk_|eyJ)[a-zA-Z0-9_.-]{12,}\b/g,'[credential]').replace(/\b(?:bearer\s+|(?:password|token|secret|api.?key)\s*[:=]\s*)\S+/ig,'[credential]').replace(/\b(?:\d[ -]?){13,19}\b/g,'[number]').replace(/\s+/g,' ').trim().slice(0,max);}
export const sensitive=(el:Element)=>{for(let node:HTMLElement|null=el as HTMLElement;node;node=parentOf(node))if(node.matches('[data-private],[data-sensitive],[autocomplete^="cc-"],input[type=password],input[type=hidden],script,style,[data-dx-ignore]'))return true;return false;};

/** `full` is for an element the AI asked to look at closely: its visible words (not a shortened aria-label), as many as
 * a page description holds (300). Shorter text made the AI ask for the same element again and again. */
export function contextName(el:HTMLElement,full=false):string{
 const max=full?300:180;
 const aria=el.getAttribute('aria-label');if(aria&&!full)return cleanText(aria);
 if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement){const label=[...el.labels||[]].map(node=>contextName(node)).join(' ');return cleanText(label||el.getAttribute('placeholder')||el.getAttribute('name')||'');}
 // A part Wandel built that is hidden until its mode or menu opens keeps its words, so a later step can find its own Save and choices.
 const builtHidden=!!el.closest('[data-dx-owned]')&&!readable(el);
 const walker=el.ownerDocument.createTreeWalker(el,NodeFilter.SHOW_TEXT);let text='',node:Node|null;
 while((node=walker.nextNode())&&text.length<max+320){const parent=node.parentElement;if(parent&&!sensitive(parent)&&(builtHidden||readable(parent))&&!parent.closest('input,textarea,select,[contenteditable=true]'))text+=' '+node.textContent;}
 return cleanText(text,max)||(aria?cleanText(aria,max):'');
}

function readable(el:HTMLElement){for(let node:HTMLElement|null=el;node;node=parentOf(node)){const style=getComputedStyle(node);// aria-hidden text is still on screen (a slide's label announced elsewhere, say), so the AI sees it too.
  // A disabled control's label is still on screen (Generate before anything is ticked), so it is read like any other; flag d says it is disabled.
  if(node.hidden||style.display==='none'||style.visibility==='hidden')return false;}return true;}
