import {scrubBuild,scrubNotes} from './scrub';
import {addLearned} from './store';
/**
 * After a request worked in code mode: its notes and its component go to the team that learns this app, with the page's
 * words taken out here, before they leave the browser. False when they weren't saved, so the caller keeps the notes in
 * this browser instead. Never fails a request.
 */
export async function shareLearned(target:{team:string;origin:string;pattern:string}|null,learned:{notes:string;component:{title:string;html:string;css:string;js:string}}):Promise<boolean>{
 if(!target)return false;
 try{
  const {title,html,css,js}=learned.component,build=scrubBuild({title,html,css,js}),fits=!!build&&build.html.length<=20000&&build.css.length<=12000&&build.js.length<=30000;
  const notes=scrubNotes(learned.notes).join('\n');if(!notes&&!fits)return true;
  await addLearned(target.team,target.origin,{notes,...(fits?{build:{...build,pattern:target.pattern}}:{})});return true;
 }catch{return false;}
}
