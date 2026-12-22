// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import {act} from 'react';
import {createRoot} from 'react-dom/client';
const removed:string[]=[];
vi.mock('../extension/knowledge/store',async original=>({...await original<object>(),ensurePersonalKnowledge:async()=>null,chosenTeam:async()=>'t1',storeLibrary:async()=>{},
 knowledgeStatus:async()=>({teams:[{id:'t1',name:'Studio',role:'member',enabled:true}]}),
 readKnowledge:async()=>({screens:[],design:null,components:[],rules:[],notes:removed.includes('n1')?[]:[{id:'n1',text:'Tabs use a purple bar.'}],builds:removed.includes('b1')?[]:[{id:'b1',title:'Coverage metrics',pattern:'/groups/:id'}]}),
 removeNote:async(_t:string,_o:string,id:string)=>{removed.push(id);},removeBuild:async(_t:string,_o:string,id:string)=>{removed.push(id);}}));
import {KnowledgeSection} from '../extension/knowledge/KnowledgeSection';
it('App knowledge lists what was learned and built, and any member can remove each',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;const box=document.body.appendChild(document.createElement('div')),root=createRoot(box);
 await act(async()=>{root.render(<KnowledgeSection origin="https://app.test" pattern="/groups/:id"/>);});
 expect(box.textContent).toContain('Tabs use a purple bar.');expect(box.textContent).toContain('Coverage metrics');
 for(const label of ['Remove: Tabs use a purple bar.','Remove: Coverage metrics'])await act(async()=>{box.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();});
 expect(removed).toEqual(['n1','b1']);expect(box.textContent).not.toContain('Coverage metrics');expect(box.textContent).not.toContain('WHAT WANDEL LEARNED');
 await act(async()=>root.unmount());
});
