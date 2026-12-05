/** Copies of the app pages a flow spans, kept on this computer so a shared link can open each of them.
 * Only Wandel's own content script reaches them; the newest copies are kept and the oldest dropped. An index
 * lists them, so nothing reads every stored copy just to find one flow's pages. */
const PREFIX='wandel:page:',INDEX='wandel:pages',MAX_COPIES=30,MAX_COPY_CHARS=6*1024*1024;
const id=/^[\w-]{1,100}$/;
type Entry={key:string;workflowId:string;at:number};
async function index():Promise<Entry[]>{const value=(await chrome.storage.local.get(INDEX))[INDEX];return Array.isArray(value)?value:[];}
export function registerPageCopies(){
 chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m?.type!=='WANDEL_PAGE_COPY'||sender.id!==chrome.runtime.id)return;
  (async()=>{
   if(m.action==='read'){
    if(typeof m.workflowId!=='string'||!id.test(m.workflowId))throw new Error('Invalid flow.');
    const keys=(await index()).filter(entry=>entry.workflowId===m.workflowId).map(entry=>entry.key);if(!keys.length)return [];
    return Object.values(await chrome.storage.local.get(keys));
   }
   if(m.action!=='write')throw new Error('Invalid page copy action.');
   const copy=m.copy;
   if(!copy||!id.test(copy.workflowId)||!id.test(copy.page)||typeof copy.html!=='string'||copy.html.length>MAX_COPY_CHARS||typeof copy.url!=='string'||!/^https?:\/\//.test(copy.url)||typeof copy.title!=='string'||!copy.stamps||typeof copy.stamps!=='object'||typeof copy.at!=='number')throw new Error('Invalid page copy.');
   const key=PREFIX+copy.workflowId+':'+copy.page,entries=[{key,workflowId:copy.workflowId,at:copy.at},...(await index()).filter(entry=>entry.key!==key)];
   await chrome.storage.local.set({[key]:copy,[INDEX]:entries.slice(0,MAX_COPIES)});
   if(entries.length>MAX_COPIES)await chrome.storage.local.remove(entries.slice(MAX_COPIES).map(entry=>entry.key));
  })().then(value=>reply({value})).catch(error=>reply({error:error instanceof Error?error.message:'Page copy failed.'}));return true;
 });
}
