import {accountAPI} from '../sidepanel/accountClient';
import type {ComponentCopy,Learned} from './schema';
/** The panel's side of App knowledge: which team an app learns for (per app, on this computer), the server calls, and a
 * copy of the team's component library that the page reads to paste from it. */
export type KnowledgeTeam={id:string;name:string;role:'owner'|'member';enabled:boolean};
export type LibraryComponent={id:string;name:string;pattern:string|null;copy:ComponentCopy};
export const teamKey=(origin:string)=>'knowledge:team:'+origin,libraryKey=(origin:string)=>'knowledge:library:'+origin;
const local=()=>{try{return typeof chrome!=='undefined'?chrome.storage?.local:undefined;}catch{return undefined;}};
export async function chosenTeam(origin:string):Promise<string|null>{const k=teamKey(origin);const saved=(await local()?.get(k).catch(()=>({})))as Record<string,unknown>|undefined;return typeof saved?.[k]==='string'?saved[k] as string:null;}
const offKey=(origin:string)=>'knowledge:off:'+origin,PERSONAL_KEY='knowledge:personal-team',PERSONAL_NAME='Just me';
/** Choosing None for an app is remembered, so App knowledge stays off there instead of switching itself back on. */
export async function chooseTeam(origin:string,team:string|null){const area=local();if(!area)return;if(team){await area.set({[teamKey(origin)]:team});await area.remove(offKey(origin));}else{await area.remove([teamKey(origin),libraryKey(origin)]);await area.set({[offKey(origin)]:true});}}
/** Someone who isn't on a team gets App knowledge by default: a private one-person team, learning each app they open.
 * People on a real team keep the team's choice; an owner switches it on there. Returns the team now learning, if any. */
export async function ensurePersonalKnowledge(origin:string):Promise<string|null>{
 const area=local();if(!area)return null;
 const saved=await area.get([offKey(origin),PERSONAL_KEY,teamKey(origin)]).catch(()=>({})) as Record<string,unknown>;
 if(saved[offKey(origin)])return null;
 const {teams}=await knowledgeStatus(origin);
 let personal=typeof saved[PERSONAL_KEY]==='string'?teams.find(t=>t.id===saved[PERSONAL_KEY]&&t.role==='owner'):undefined;
 if(!personal){
  if(teams.length)return null;
  const created=await accountAPI<{id:string;name:string;role:'owner'}>('/teams','POST',{name:PERSONAL_NAME});
  await area.set({[PERSONAL_KEY]:created.id});personal={id:created.id,name:created.name,role:'owner',enabled:false};
 }
 // An app already set to another team keeps it.
 const chosen=typeof saved[teamKey(origin)]==='string'?saved[teamKey(origin)] as string:null;
 if(chosen&&chosen!==personal.id)return null;
 if(!personal.enabled)await enableKnowledge(personal.id,origin);
 if(chosen!==personal.id)await area.set({[teamKey(origin)]:personal.id});
 return personal.id;
}
const q=(origin:string)=>'?origin='+encodeURIComponent(origin);
export const knowledgeStatus=(origin:string)=>accountAPI<{teams:KnowledgeTeam[]}>('/knowledge'+q(origin));
export const readKnowledge=(team:string,origin:string)=>accountAPI<{screens:{pattern:string;summary:{title:string;headings:string[]};updatedAt:string}[];design:Record<string,Record<string,string>>|null;components:LibraryComponent[];rules:{id:string;text:string}[];notes?:{id:string;text:string}[];builds?:{id:string;title:string;pattern:string}[]}>(`/knowledge/${team}${q(origin)}`);
export const enableKnowledge=(team:string,origin:string)=>accountAPI(`/knowledge/${team}/enable`,'POST',{origin});
export const forgetKnowledge=(team:string,origin:string)=>accountAPI(`/knowledge/${team}${q(origin)}`,'DELETE');
export const addRule=(team:string,origin:string,text:string)=>accountAPI(`/knowledge/${team}/rules`,'POST',{origin,rule:{text}});
export const removeRule=(team:string,origin:string,id:string)=>accountAPI(`/knowledge/${team}/rules/${id}${q(origin)}`,'DELETE');
export const addComponent=(team:string,origin:string,name:string,pattern:string|null,copy:ComponentCopy)=>accountAPI<{id:string}>(`/knowledge/${team}/components`,'POST',{origin,component:{name,pattern,copy}});
export const removeComponent=(team:string,origin:string,id:string)=>accountAPI(`/knowledge/${team}/components/${id}${q(origin)}`,'DELETE');
export const addLearned=(team:string,origin:string,learned:Learned)=>accountAPI<{notes:number;build:boolean}>(`/knowledge/${team}/learned`,'POST',{origin,learned});
export const removeNote=(team:string,origin:string,id:string)=>accountAPI(`/knowledge/${team}/notes/${id}${q(origin)}`,'DELETE');
export const removeBuild=(team:string,origin:string,id:string)=>accountAPI(`/knowledge/${team}/builds/${id}${q(origin)}`,'DELETE');
/** Keeps the page's copy of the library in step with the server. */
export async function storeLibrary(origin:string,components:LibraryComponent[]){await local()?.set({[libraryKey(origin)]:components}).catch(()=>{});}
