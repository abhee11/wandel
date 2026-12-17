#!/usr/bin/env node
// How consistently Wandel builds: every replay case, on every model, several times, with the pass rate and what it cost.
// Live: it calls the real AI with the keys in .env. Usage:
//   node scripts/replay-matrix.mjs --cases=feedback-metrics,speaker-labels,rubric-summary --models=gpt-6.1-sol,claude-sonnet-5-5 --runs=3 [--parallel=4] [--candidates=1] [--old]
// --old runs the step-by-step path instead of code mode. Results go to stdout and to replay-matrix/<time>/.
import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';

const arg=(name,fallback)=>{const hit=process.argv.find(a=>a.startsWith(`--${name}=`));return hit?hit.slice(name.length+3):fallback;};
const cases=arg('cases','feedback-metrics,speaker-labels,rubric-summary').split(','),models=arg('models','gpt-6.1-sol,claude-sonnet-5-5').split(',');
const runs=Number(arg('runs','3')),parallel=Number(arg('parallel','4')),old=process.argv.includes('--old'),candidates=arg('candidates','2');
const out=`replay-matrix/${new Date().toISOString().replace(/[:.]/g,'-')}`;mkdirSync(out,{recursive:true});
const jobs=cases.flatMap(c=>models.flatMap(m=>Array.from({length:runs},(_,i)=>({c,m,i}))));

function runOne({c,m,i}){
 const name=`${m}--${c}--${i+1}`,log=`${out}/${name}.log`;
 return new Promise(resolve=>{
  const child=spawn('npx',['vitest','run','tests/conversation-replay.acceptance.test.ts','--testTimeout=900000'],{env:{...process.env,WANDEL_RUN_DESIGNER_ACCEPTANCE:'1',REPLAY_CASE:c,REPLAY_MODEL:m,TRACE_OUT:`${out}/${name}.json`,...(old?{}:{REPLAY_CODE:'1'}),REPLAY_CANDIDATES:candidates},stdio:['ignore','pipe','pipe']});
  let text='';child.stdout.on('data',d=>{text+=d;});child.stderr.on('data',d=>{text+=d;});
  child.on('close',()=>{writeFileSync(log,text);
   const passed=/Tests\s+1 passed/.test(text),cost=[...text.matchAll(/"event":"ai_usage".*?"cost":([\d.]+)/g)].reduce((sum,m)=>sum+Number(m[1]),0),calls=[...text.matchAll(/"event":"ai_usage"/g)].length;
   const why=passed?'':(text.match(/problems: ([^\n]{0,300})/)?.[1]||text.match(/AssertionError: ([^\n]{0,200})/)?.[1]||text.match(/(CODE_ERROR|PLAN_ERROR)[^\n]{0,200}/)?.[0]||'see log').trim();
   process.stdout.write(`${passed?'PASS':'FAIL'} ${name} $${cost.toFixed(3)} ${calls} calls${why?' — '+why:''}\n`);resolve({c,m,passed,cost,calls,why});});
 });
}
const results=[];let next=0;
await Promise.all(Array.from({length:Math.min(parallel,jobs.length)},async()=>{while(next<jobs.length){const job=jobs[next++];results.push(await runOne(job));}}));

const rows=cases.map(c=>`| ${c} | ${models.map(m=>{const mine=results.filter(r=>r.c===c&&r.m===m);return `${mine.filter(r=>r.passed).length}/${mine.length}`;}).join(' | ')} |`);
const total=results.reduce((s,r)=>s+r.cost,0),passes=results.filter(r=>r.passed).length;
const summary=`# Replay matrix (${old?'step-by-step path':'code mode'}${old?'':`, ${candidates} candidate${candidates==='1'?'':'s'}`})\n\n| Case | ${models.join(' | ')} |\n|---|${models.map(()=>'---').join('|')}|\n${rows.join('\n')}\n\n${passes}/${results.length} passed. Total cost $${total.toFixed(2)}, $${(total/results.length).toFixed(3)} per run.\n\nFailures:\n${results.filter(r=>!r.passed).map(r=>`- ${r.m} ${r.c}: ${r.why}`).join('\n')||'- none'}\n`;
writeFileSync(`${out}/summary.md`,summary);console.log('\n'+summary);
if(existsSync('.env')&&!readFileSync('.env','utf8').includes('OPENAI_API_KEY'))console.warn('No OPENAI_API_KEY in .env.');
