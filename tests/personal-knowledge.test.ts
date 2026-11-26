import {it,expect,vi,beforeEach,afterEach} from 'vitest';
// The panel's App knowledge calls, against a fake account server and Chrome storage.
const server=vi.hoisted(()=>({teams:[] as {id:string;name:string;role:'owner'|'member';enabled:boolean}[],calls:[] as string[]}));
vi.mock('../extension/sidepanel/accountClient',()=>({accountAPI:vi.fn(async(path:string,method='GET',body?:any)=>{
 server.calls.push(method+' '+path);
 if(path.startsWith('/knowledge?'))return {teams:server.teams};
 if(path==='/teams'&&method==='POST'){const team={id:'t'+(server.teams.length+1),name:body.name,role:'owner' as const,enabled:false};server.teams.push(team);return {id:team.id,name:team.name,role:'owner'};}
 const enable=/^\/knowledge\/([^/]+)\/enable$/.exec(path);if(enable){server.teams.find(t=>t.id===enable[1])!.enabled=true;return {enabled:true};}
 throw new Error('Unexpected call '+method+' '+path);
})}));
import {ensurePersonalKnowledge,chooseTeam,chosenTeam} from '../extension/knowledge/store';
const origin='https://mirrortalk.ai';
let stored:Record<string,unknown>;
beforeEach(()=>{server.teams=[];server.calls=[];stored={};
 vi.stubGlobal('chrome',{storage:{local:{get:vi.fn(async(keys:string|string[])=>Object.fromEntries([keys].flat().filter(k=>k in stored).map(k=>[k,stored[k]]))),set:vi.fn(async(values:Record<string,unknown>)=>{Object.assign(stored,values);}),remove:vi.fn(async(keys:string|string[])=>{for(const k of [keys].flat())delete stored[k];})}}});});
afterEach(()=>vi.unstubAllGlobals());

it('turns App knowledge on by default for someone who is not on a team',async()=>{
 const team=await ensurePersonalKnowledge(origin);
 expect(server.teams).toEqual([{id:'t1',name:'Just me',role:'owner',enabled:true}]);
 expect(team).toBe('t1');expect(await chosenTeam(origin)).toBe('t1');
 // The next app uses the same personal team; nothing is created twice.
 server.teams[0].enabled=false;expect(await ensurePersonalKnowledge('https://other.example')).toBe('t1');
 expect(server.calls.filter(c=>c==='POST /teams')).toHaveLength(1);
});

it('leaves people on a real team to their team owner',async()=>{
 server.teams=[{id:'org',name:'Studio447',role:'member',enabled:false}];
 expect(await ensurePersonalKnowledge(origin)).toBeNull();
 expect(server.calls).toEqual(['GET /knowledge?origin='+encodeURIComponent(origin)]);expect(await chosenTeam(origin)).toBeNull();
});

it('keeps App knowledge off for an app once the person chooses None',async()=>{
 await ensurePersonalKnowledge(origin);await chooseTeam(origin,null);server.calls=[];
 expect(await ensurePersonalKnowledge(origin)).toBeNull();expect(await chosenTeam(origin)).toBeNull();expect(server.calls).toEqual([]);
 // Choosing the team again switches it back on.
 await chooseTeam(origin,'t1');expect(await ensurePersonalKnowledge(origin)).toBe('t1');
});

it('keeps an app that was set to another team on that team',async()=>{
 await ensurePersonalKnowledge(origin);server.teams.push({id:'org',name:'Studio447',role:'owner',enabled:true});await chooseTeam(origin,'org');
 expect(await ensurePersonalKnowledge(origin)).toBeNull();expect(await chosenTeam(origin)).toBe('org');
});
