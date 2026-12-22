import {it,expect,vi,afterEach} from 'vitest';
import {OpenAIAssistant} from '../platform/server/assistant';
import {CodeRequestSchema} from '../extension/assistant/codeSchema';
const origin='https://app.test';
const blankAnswer={status:'answer',message:'ok',question:'',criteria:[],explore:[],component:{title:'',replaces:'',anchor:'',position:'inside',html:'',css:'',js:'',refs:[]},checks:'',notes:''} as any;
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('team knowledge and exploring screenshots reach GPT and Claude, and the reviewer gets every step picture',async()=>{vi.spyOn(console,'info').mockImplementation(()=>{});
 const image=(n:string)=>'data:image/png;base64,'+n,sent:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(url:any,init:any)=>{const body=JSON.parse(typeof init?.body==='string'?init.body:await new Response(init?.body).text());sent.push(body);const review=JSON.stringify(body).includes('You review a prototype'),text=JSON.stringify(review?{pass:true,problems:[]}:blankAnswer);
  return new Response(JSON.stringify(String(url?.url||url).includes('anthropic')?{id:'m',type:'message',role:'assistant',model:'claude-sonnet-5-5',content:[{type:'text',text}],stop_reason:'end_turn',usage:{input_tokens:1,output_tokens:1}}:{status:'completed',output:[{content:[{type:'output_text',text}]}],usage:{input_tokens:1,output_tokens:1}}),{status:200,headers:{'content-type':'application/json'}});}));
 const provider=new OpenAIAssistant('sk-test','gpt-6.1-sol',undefined,{anthropic:'sk-ant-test'});
 const base=CodeRequestSchema.parse({instruction:'Add tabs',page:{url:origin,title:'x',viewport:{width:1,height:1},html:'<main></main>',css:'',components:[]},canShoot:true,exploreImages:[{label:'Exploring screenshot 1',image:image('EXPL')}],requestId:crypto.randomUUID()});
 for(const model of ['gpt-6.1-sol','claude-sonnet-5-5']){sent.length=0;
  await provider.code({...base,model,appKnowledge:'<app_knowledge>TEAM FACT</app_knowledge>'});
  const body=JSON.stringify(sent[0]);expect(body,model).toContain('TEAM FACT');expect(body,model).toContain('EXPL');expect(body,model).toContain('"screenshot"');
  await provider.code({...base,model,canShoot:undefined});expect(JSON.stringify(sent[1]),model).not.toMatch(/tool:\\"screenshot|"run","screenshot"/);
  await provider.codeReview({model,instruction:'Add tabs',criteria:[],before:image('BEFO'),after:image('AFTE'),steps:[{label:'After clicking “Coverage”',image:image('STP1')},{label:'After clicking “Talk”',image:image('STP2')}],requestId:crypto.randomUUID()});
  const review=JSON.stringify(sent[2]);for(const part of ['BEFO','AFTE','STP1','STP2','After clicking “Coverage”'])expect(review,model+' '+part).toContain(part);}
});
