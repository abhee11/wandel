// @vitest-environment jsdom
import {it,expect,beforeEach} from 'vitest';
import {iconStyles,paintIcons} from '../extension/assistant/icons';

const button=`<nav id="nav"><a id="logo" href="/"><svg viewBox="0 0 10 10"><path style="fill:rgb(124, 58, 237)" d="M0 0h10v10z"/><path style="fill:none;stroke:rgb(37, 99, 235)" d="M1 1h8"/></svg></a>
<button id="new"><svg viewBox="0 0 10 10"><path style="fill:none;stroke:rgb(124, 58, 237);stroke-width:2px" d="M5 0v10M0 5h10"/></svg>New activity</button>
<span id="plain">No icon</span><button id="ours"><svg data-dx-ignore="true"><path style="fill:rgb(0, 0, 0)"/></svg>Wandel</button></nav>`;
beforeEach(()=>{document.body.innerHTML=button;});

it('reports each icon’s painted colours on the nearest element in the page description',()=>{
 const nav=document.getElementById('nav')!,logo=document.getElementById('logo')!,add=document.getElementById('new')!,plain=document.getElementById('plain')!;
 const styles=iconStyles(document,new Set([nav,logo,add,plain]));
 expect(styles.get(logo)).toEqual({'icon-color':'rgb(124, 58, 237), rgb(37, 99, 235)'});
 expect(styles.get(add)).toEqual({'icon-color':'rgb(124, 58, 237)'});
 // Reported once, on the nearest host; Wandel's own icons and elements without icons get nothing.
 expect(styles.has(nav)).toBe(false);expect(styles.has(plain)).toBe(false);expect(styles.has(document.getElementById('ours')!)).toBe(false);
});

it('repaints only the painted parts of an icon, and each part can be restored',()=>{
 const logo=document.getElementById('logo')!,[fill,line]=[...logo.querySelectorAll('path')];
 const changes=paintIcons(logo,'rgb(122, 31, 43)');
 expect(fill.style.fill).toBe('rgb(122, 31, 43)');expect(line.style.stroke).toBe('rgb(122, 31, 43)');
 // An unpainted fill (an outline icon) stays unpainted.
 expect(line.style.fill).toBe('none');
 for(const c of changes.reverse()){if(c.before)c.node.style.setProperty(c.key,c.before,c.priority);else c.node.style.removeProperty(c.key);}
 expect(fill.style.fill).toBe('rgb(124, 58, 237)');expect(line.style.stroke).toBe('rgb(37, 99, 235)');
 expect(paintIcons(document.getElementById('plain')!,'red')).toEqual([]);
});

it('sends icon colours to the AI and applies an icon-color edit that Undo reverses',async()=>{
 const {Session}=await import('../extension/content/session');const {Repository,BrowserStorage}=await import('../extension/storage/store');const {response,action}=await import('../extension/assistant/schema');
 const rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){return {x:0,y:0,top:0,left:0,right:120,bottom:40,width:120,height:40,toJSON(){}} as DOMRect;};
 localStorage.clear();document.body.innerHTML='<main><nav><a id="logo" href="/">M2<svg viewBox="0 0 10 10"><path style="fill:rgb(124, 58, 237)" d="M0 0h10v10z"/></svg></a></nav><h2>Activities</h2></main>';
 const session=new Session(document.querySelector('main')!,new Repository(new BrowserStorage()),new URL('https://app.example.test/home'),{assistantEnabled:true});
 try{
  await session.init();await session.dispatch({type:'edit'});
  const c=(await session.dispatch({type:'assistantContext'})).assistant!.context!;
  const logo=c.elements.find(e=>e.tag==='a');expect(logo?.style['icon-color']).toBe('rgb(124, 58, 237)');
  await session.dispatch({type:'assistantApply',token:c.token,plan:response('edit','Recoloured the logo.',[action('css',[logo!.ref],{css:'icon-color:rgb(122, 31, 43)'})])}).catch(e=>{if(!/^Preview kept/.test((e as Error).message))throw e;});
  const path=document.querySelector('path')!;expect(path.style.fill).toBe('rgb(122, 31, 43)');
  await session.dispatch({type:'undo'});expect(path.style.fill).toBe('rgb(124, 58, 237)');
 }finally{session.destroy();Element.prototype.getBoundingClientRect=rect;}
});
