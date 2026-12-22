#!/usr/bin/env node
// Judges saved AI answers again with the current code, with no AI calls and no cost: did Wandel say it works, and did it really?
//   node scripts/replay-saved.mjs --case=feedback-metrics --from=replay-matrix/<time>[,replay-matrix/<time>] [--parallel=6] [--out=file.json]
import {spawn} from 'node:child_process';
import {mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const arg=(name,fallback)=>process.argv.find(a=>a.startsWith(`--${name}=`))?.slice(name.length+3)??fallback;
const name=arg('case','feedback-metrics'),dir=mkdtempSync(join(tmpdir(),'replay-'));
// Only first answers say where they go; a fix leaves that to the component it replaces.
const files=arg('from','').split(',').flatMap(from=>readdirSync(from).filter(f=>f.includes(`--${name}--`)&&/\.answer-\d+\.json$/.test(f)).map(f=>join(from,f))).filter(f=>JSON.parse(readFileSync(f,'utf8')).answer.status==='component');
const results=[];let next=0;
await Promise.all(Array.from({length:Math.min(Number(arg('parallel','6')),files.length)},async()=>{while(next<files.length){const index=next++,file=files[index],trace=join(dir,index+'.json');
 await new Promise(resolve=>{const child=spawn('npx',['vitest','run','tests/conversation-replay.acceptance.test.ts','--testTimeout=300000'],{env:{...process.env,WANDEL_RUN_DESIGNER_ACCEPTANCE:'1',REPLAY_CODE:'1',REPLAY_CANDIDATES:'1',REPLAY_CASE:name,REPLAY_MODEL:'gpt-6.1-sol',REPLAY_ANSWER:file,TRACE_OUT:trace},stdio:['ignore','pipe','pipe']});let text='';child.stdout.on('data',d=>text+=d);child.stderr.on('data',d=>text+=d);
  child.on('close',()=>{let log=[];try{log=JSON.parse(readFileSync(trace,'utf8'));}catch{/* it never started */}
   const reply=log.filter(e=>e.reply).at(-1)?.reply||'',works=/Tests\s+1 passed/.test(text),said=!!reply&&!/fully working yet/.test(reply);
   const report=log.filter(e=>e.report).at(-1)?.report?.at(-1)||'';results.push({file:file.split('/').slice(-2).join('/'),works,said,reply:reply.split('yet: ')[1]?.slice(0,400)||'',report});resolve();});});}}));
results.sort((a,b)=>a.file.localeCompare(b.file));
for(const r of results)console.log(`${r.works?'WORKS ':'BROKEN'} ${r.said?'said ok   ':'said broken'} ${r.file}${r.works===r.said?'':'  <-- WRONG VERDICT'}${r.reply?'\n    Wandel: '+r.reply.slice(0,230):''}${r.works?'':'\n    Really: '+r.report.slice(0,230)}`);
console.log(`\n${results.length} answers: ${results.filter(r=>r.works).length} work, ${results.filter(r=>r.works===r.said).length} judged correctly.`);
if(arg('out'))writeFileSync(arg('out'),JSON.stringify(results,null,1));
