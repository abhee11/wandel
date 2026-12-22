// @vitest-environment jsdom
import {describe,it,expect,beforeEach,afterEach} from 'vitest';
import {createSandbox,type Sandbox} from '../extension/content/codeSandbox';

let box:Sandbox;
const page=()=>{document.body.innerHTML=`<div id="app"><div id="tabs" class="Metrics"><div class="Metric" data-m="a" style="border-bottom: 4px solid purple">A</div><div class="Metric" data-m="b" style="border-bottom: 4px solid transparent">B</div></div>
 <p id="fb">feedback A</p><button id="save">Save</button><a id="link" href="/home">Home</a></div>`;
 // The app's own code, like React: it only knows its own tabs.
 const tabs=[...document.querySelectorAll<HTMLElement>('.Metric')];
 document.getElementById('tabs')!.addEventListener('click',event=>{const tab=(event.target as HTMLElement).closest<HTMLElement>('.Metric');if(!tab||!tabs.includes(tab))return;for(const t of tabs)t.style.borderBottom='4px solid '+(t===tab?'purple':'transparent');document.getElementById('fb')!.textContent='feedback '+tab.dataset.m!.toUpperCase();});
};
const run=(js:string)=>box.run(js,{document:box.wrap(document),setTimeout:(f:unknown,ms:unknown)=>box.setTimer('timeout',f,ms),setInterval:(f:unknown,ms:unknown)=>box.setTimer('interval',f,ms),clearTimeout:box.clearTimer,clearInterval:box.clearTimer});
beforeEach(()=>{page();box=createSandbox('c1');});
afterEach(()=>box.dispose());

describe('a component can build real behaviour',()=>{
 it('adds a tab that selects alone and switches the feedback, alongside the app’s own tabs',()=>{
  run(`const tabs=document.getElementById('tabs'),fb=document.getElementById('fb');
   const mine=document.createElement('div');mine.className='Metric';mine.textContent='C 55%';tabs.append(mine);
   const look=(el,on)=>{el.style.borderBottom='4px solid '+(on?'purple':'transparent');};
   mine.addEventListener('click',()=>{for(const t of tabs.children)look(t,t===mine);fb.textContent='feedback C';});
   tabs.addEventListener('click',e=>{if(!mine.contains(e.target))look(mine,false);});`);
  const [a,,c]=[...document.querySelectorAll<HTMLElement>('.Metric')];
  c.click();expect([...document.querySelectorAll<HTMLElement>('.Metric')].map(t=>t.style.borderBottom)).toEqual(['4px solid transparent','4px solid transparent','4px solid purple']);expect(document.getElementById('fb')!.textContent).toBe('feedback C');
  a.click();expect(c.style.borderBottom).toBe('4px solid transparent');expect(a.style.borderBottom).toBe('4px solid purple');expect(document.getElementById('fb')!.textContent).toBe('feedback A');
  expect(c.dataset.dxOwned).toBe('c1');expect(box.errors).toEqual([]);
 });
 it('puts the page back exactly on dispose: its elements, the app’s styles and text, listeners and timers',()=>{
  const before=document.body.innerHTML;
  run(`const a=document.querySelector('[data-m="a"]');a.style.borderBottom='4px solid red';a.classList.add('x');a.setAttribute('title','t');
   document.getElementById('fb').textContent='changed';document.getElementById('save').remove();
   document.body.append(document.createElement('section'));document.getElementById('link').insertAdjacentHTML('afterend','<span data-k="1">new</span>');
   setInterval(()=>{document.title='tick';},20);document.addEventListener('click',()=>{document.title='clicked';});`);
  expect(document.getElementById('save')!.style.display).toBe('none');expect(document.querySelector('[data-k="1"]')).toBeTruthy();
  box.dispose();document.title='';document.body.click();
  expect(document.body.innerHTML).toBe(before);expect(document.title).toBe('');
 });
 it('keeps an app element’s text node in place when hiding its text, so the app can still update it',()=>{
  const fb=document.getElementById('fb')!,node=fb.firstChild;
  run(`document.getElementById('fb').textContent='mine';`);expect(fb.textContent).toBe('mine');box.dispose();
  expect(fb.firstChild).toBe(node);expect(fb.textContent).toBe('feedback A');
 });
});

describe('nothing reaches the network or the browser window',()=>{
 const blocked=[
  ['fetch','fetch("https://evil.test")'],['window','window.fetch("https://evil.test")'],['globalThis','globalThis.fetch("x")'],['self','self.fetch("x")'],
  ['this at the top','this.fetch("x")'],['this in a function','(function(){return this.fetch})()'],['XMLHttpRequest','new XMLHttpRequest()'],['WebSocket','new WebSocket("wss://x")'],
  ['navigator.sendBeacon','navigator.sendBeacon("https://x","d")'],['defaultView','document.defaultView.fetch("x")'],['ownerDocument.defaultView','document.body.ownerDocument.defaultView'],
  ['location','document.location.href="https://evil.test"'],['cookie','document.cookie'],['Image','new Image().src="https://x"'],['img src','document.createElement("img").src="https://evil.test/a.png"'],
  ['setAttribute src','document.createElement("img").setAttribute("src","https://evil.test/p")'],['link href','document.createElement("a").href="https://evil.test"'],
  ['style url','document.createElement("div").style.backgroundImage="url(https://evil.test/x)"'],['setProperty url','document.body.style.setProperty("background","url(https://evil.test)")'],
  ['style attribute url','document.createElement("div").setAttribute("style","background:url(https://evil.test)")'],['cssText url','document.createElement("div").style.cssText="background:url(//evil.test)"'],
  ['script element','document.createElement("script")'],['iframe','document.createElement("iframe")'],['link element','document.createElement("link")'],['form','document.createElement("form")'],
  ['function from text','(()=>1).constructor("return fetch")()'],['Function','Function("return fetch")()'],['eval','eval("fetch")'],['timer from text','setTimeout("fetch(1)",1)'],
  ['lookupGetter','document.__lookupGetter__("defaultView")'],['Reflect.get','Reflect.get(document,"defaultView")'],['contextual fragment','document.createRange().createContextualFragment("<img src=x>")'],
  ['style sheets','document.styleSheets'],['style sheet object','document.querySelector("style")?.sheet ?? document.styleSheets'],['handler as text','document.body.setAttribute("onclick","fetch(1)")'],
  ['clicking app controls','document.getElementById("save").click()'],['moving app elements','document.body.append(document.getElementById("save"))'],
  ['document.open','document.open()'],['storage','document.defaultView.localStorage'],
 ] as const;
 // Refused by name, or simply not there: never a mistake elsewhere in the test.
 for(const [name,code] of blocked)it(name,()=>{expect(()=>run(code)).toThrow(/Prototypes can’t|is not a function|is not a constructor|Cannot read properties of undefined|is not defined/);});
 it('event handlers can’t reach the window through the event',()=>{
  run(`document.getElementById('tabs').addEventListener('click',e=>{e.view.fetch('x');});`);
  (document.querySelector('.Metric') as HTMLElement).click();expect(box.errors.join()).toMatch(/can’t use view/);
 });
 it('later callbacks can’t make functions from text either',async()=>{
  run(`Promise.resolve().then(()=>{document.getElementById('fb').textContent=String((()=>1).constructor('return 1'));}).catch(e=>{document.getElementById('fb').textContent='refused: '+e.message;});`);
  await new Promise(resolve=>setTimeout(resolve,10));expect(document.getElementById('fb')!.textContent).toMatch(/^refused/);
 });
 it('HTML the code writes is cleaned: no scripts, handlers or remote images, but its own data attributes stay',()=>{
  run(`document.getElementById('app').insertAdjacentHTML('beforeend','<div data-key="c"><img src="https://evil.test/x.png" onerror="fetch(1)"><script>fetch(1)<\\/script>ok</div>');`);
  const added=document.querySelector('[data-key="c"]')!;expect(added.innerHTML.replace(/ data-dx-owned="c1"/g,'')).toBe('<img>ok');expect(added.getAttribute('data-dx-owned')).toBe('c1');
 });
 it('a <style> it makes keeps its rules but loses anything that loads',()=>{
  run(`const s=document.createElement('style');s.textContent='@import url(https://evil.test/a.css); .x{color:red;background:url(https://evil.test/b.png)}';document.body.append(s);`);
  const css=document.querySelector('style')!.textContent!;expect(css).toContain('color:red');expect(css).not.toMatch(/evil/);
 });
 it('embedded images are allowed',()=>{expect(()=>run('document.createElement("img").src="data:image/png;base64,iVBORw0KGgo="')).not.toThrow();});
 it('the page’s own globals and Wandel’s are hidden',()=>{run(`document.getElementById('fb').textContent=[typeof chrome,typeof process,typeof Sval,typeof setTimeout,typeof Math].join();`);expect(document.getElementById('fb')!.textContent).toBe('undefined,undefined,undefined,function,object');});
 it('functions from text work again for the rest of Wandel once the component is gone',()=>{box.dispose();expect((()=>1).constructor('return 2')()).toBe(2);});
});
it('replacing what an app element shows clears all of it, and the app’s saved content can be put back',()=>{
 document.body.innerHTML='<p id="app">App <b style="display: inline;">words</b> here</p><div data-dx-owned="c9"></div>';
 const p=document.getElementById('app')!,original=p.innerHTML,seen=()=>[...p.childNodes].map(n=>n.nodeType===3?(n as Text).data:(n as HTMLElement).style.display==='none'?'':n.textContent).join('');
 const box=createSandbox('c9');const run=(js:string)=>box.run(js,{document:box.wrap(document)});
 const fill=(word:string)=>`p.replaceChildren(...['a','b','c','d'].map(x=>{const n=document.createElement('i');n.textContent='${word}'+x+' ';return n;}));`;
 run(`const p=document.querySelector('#app'),saved=[...p.childNodes];${fill('one-')}${fill('two-')}`);expect(seen()).toBe('two-a two-b two-c two-d ');
 run(`document.querySelector('#app').textContent='three';`);expect(seen()).toBe('three');
 run(`{const p=document.querySelector('#app');${fill('four-')}p.innerHTML='<u>five</u>';}`);expect(seen()).toBe('five');
 // Saved children go back where they were, hidden style and all; what the app wrote meanwhile wins.
 run(`{const p=document.querySelector('#app'),saved=[...p.childNodes].filter(n=>n.nodeType===3||n.tagName==='B');p.replaceChildren(...saved);}`);expect(p.innerHTML).toBe(original);
 run(`{const p=document.querySelector('#app');p.textContent='six';}`);(p.firstChild as Text).data='App changed ';
 run(`{const p=document.querySelector('#app');p.replaceChildren(...[...p.childNodes].filter(n=>n.nodeType===3&&n.data!=='six'||n.tagName==='B'));}`);expect(seen()).toBe('App changed words here');
 box.dispose();
});
