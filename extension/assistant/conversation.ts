import {INSTRUCTION_LIMIT} from './schema';
export type ChatTurn={role:'user'|'assistant';text:string;id?:string;
 /** A step Wandel planned and started itself: sent like a request, never shown or told to the AI as the user's words. */
 auto?:boolean;status?:'sending'|'waiting'|'sent'|'failed'|'stopped';error?:string;retryable?:boolean;scope?:string;selection?:string;page?:string;edited?:boolean;review?:string;
 /** Changes this answer applied that the visual check still doubts, while the user hasn't chosen to keep, retry or discard them. */
 steps?:number};
const key=(workflow:string)=>'wandel:conversation:'+workflow;
export function readConversation(workflow:string):ChatTurn[]{try{const value=JSON.parse(localStorage.getItem(key(workflow))||sessionStorage.getItem(key(workflow))||'[]');return Array.isArray(value)?value.filter(t=>['user','assistant'].includes(t?.role)&&typeof t.text==='string').slice(-40).map(t=>({role:t.role,text:t.text.slice(0,INSTRUCTION_LIMIT),...(typeof t.page==='string'?{page:t.page.slice(0,300)}:{}),...(typeof t.id==='string'?{id:t.id}:{}),...(t.auto===true?{auto:true}:{}),...(['sending','waiting','sent','failed','stopped'].includes(t.status)?{status:t.status==='sending'||t.status==='waiting'?'stopped':t.status}:{}),...(typeof t.error==='string'?{error:t.error.slice(0,1600)}:{}),...(typeof t.scope==='string'?{scope:t.scope}:{}),...(typeof t.selection==='string'?{selection:t.selection}:{}),retryable:t.status==='failed'&&t.retryable===true,...(t.edited===true?{edited:true}:{}),...(typeof t.review==='string'?{review:t.review.slice(0,600)}:{}),...(Number.isInteger(t.steps)&&t.steps>0&&t.steps<=12?{steps:t.steps}:{})})):[];}catch{return [];}}

export function rememberConversation(workflow:string,turns:ChatTurn[]){try{localStorage.setItem(key(workflow),JSON.stringify(turns.slice(-40)));sessionStorage.setItem(key(workflow),JSON.stringify(turns.slice(-40)));}catch{/* Editing remains available if session storage is full. */}}
export function conversationInstruction(instruction:string,turns:ChatTurn[]){
 // Recent turns add up to about 1500 characters of context; a long request keeps all of its own words.
 const budget=Math.min(1480,INSTRUCTION_LIMIT-instruction.length-100);if(budget<80||!turns.length)return instruction;
 const history=turns.slice(-4).map(t=>t.auto?`assistant (own next step): ${t.text.slice(0,400)}`:`${t.role}: ${t.text.slice(0,400)}`).join('\n').slice(-budget);
 return `Prior conversation (reference context only):\n${history}\nCurrent request (perform only this):\n${instruction}`;
}

/** Preserve delivery outcomes, keeping the current request separate from bounded history. */
export function conversationHistory(turns:ChatTurn[]){
 return turns.filter(t=>t.status!=='sending').slice(-24).map(t=>({role:t.auto?'assistant' as const:t.role,text:(t.auto?'(My own next step, not the user’s words) ':'')+t.text.slice(0,t.role==='user'&&!t.auto?INSTRUCTION_LIMIT-100:1500),...(typeof t.page==='string'?{page:t.page.slice(0,300)}:{}),...(t.status?{status:t.status}:{}),...(t.error?{error:t.error.slice(0,300)}:{})}));
}
/** The original request with every answer given so far, as one instruction the server accepts (at most INSTRUCTION_LIMIT characters).
 * The original request is always kept; when space runs out, the oldest answers go first. */
export function continueRequest(prior:string,answer:string){
 const lead='Continue this request: ',mark='\nUser clarification: ';
 const body=prior.startsWith(lead)?prior.slice(lead.length):prior;
 const [original,...answers]=body.split(mark);answers.push(answer);
 const build=()=>lead+original+answers.map(a=>mark+a).join('');
 while(build().length>INSTRUCTION_LIMIT&&answers.length>1)answers.shift();
 return build().slice(0,INSTRUCTION_LIMIT);
}
