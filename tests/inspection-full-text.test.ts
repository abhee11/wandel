// @vitest-environment jsdom
// Nov 28 on M2: "make each feedback item expandable" asked to inspect the same two feedback slides five times and gave up.
// The slides' aria-labels and long text were cut short, and the "you have inspected it" note never reached the AI.
import {it,expect,vi,afterEach} from 'vitest';
vi.mock('../extension/sidepanel/accountClient',()=>({accountToken:vi.fn(async()=>'token'),tokenMissReport:vi.fn(()=>null)}));
import {contextName} from '../extension/assistant/privacy';
import {resolveInspections} from '../extension/assistant/inspection';
import {planConversation} from '../extension/assistant/client';
import {response} from '../extension/assistant/schema';

const long='You drew contributions from multiple students, but sustained discussion stayed with a few voices. '.repeat(4).trim();
afterEach(()=>{vi.unstubAllGlobals();document.body.innerHTML='';});

it('gives an element the AI asked to look at its visible words, up to 300 characters, not a short aria-label',()=>{
 document.body.innerHTML=`<div id="slide" aria-label="Engagement: Developing, item 1 of 2, You drew contributions"><p>${long}</p></div>`;
 const slide=document.getElementById('slide')!;
 expect(contextName(slide)).toBe('Engagement: Developing, item 1 of 2, You drew contributions');
 const full=contextName(slide,true);expect(full.length).toBe(300);expect(long.startsWith(full)).toBe(true);
});

it('decides at once when the AI asks again for elements it has already looked at',async()=>{
 const inspect=vi.fn(async()=>({elements:[],stateId:'s',workflowId:'w'} as any)),replan=vi.fn(async(_c:unknown,_note:string)=>response('inspect','Checking the full text.',[],['a','b']));
 const result=await resolveInspections(response('inspect','Checking.',[],['a','b']),{elements:[],stateId:'s',workflowId:'w'} as any,{inspect,replan,active:()=>true});
 expect(inspect).toHaveBeenCalledTimes(1);
 // One replan with what it found, one asking for a decision; then a plain answer instead of a loop.
 expect(replan).toHaveBeenCalledTimes(2);expect(replan.mock.calls[1][1]).toMatch(/Do not inspect again/);expect(result.exhausted).toBe(true);
});

it('always sends Wandel’s note to the AI, even for a fresh request whose chat is left out',async()=>{
 let sent:any;vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{sent=JSON.parse(String(init.body));return new Response(JSON.stringify({plan:response('answer','Done.')}),{status:200});}));
 const context={elements:[],recent:[],lastGroup:null,lastView:null,views:[],token:'t',workflowId:'w',stateId:'s'} as any;
 const chat=[{role:'user' as const,text:'Rename the heading to Weekly Review',status:'sent' as const}];
 await planConversation('Make each feedback item expandable',context,new AbortController().signal,chat,undefined,undefined,undefined,false,false,'The requested elements have now been inspected.').catch(()=>undefined);
 expect(sent.history).toEqual([{role:'assistant',text:'The requested elements have now been inspected.',status:'sent'}]);
});
