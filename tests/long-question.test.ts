import {it,expect} from 'vitest';
import {shortQuestion} from '../platform/server/assistant';
it('keeps the asking sentences of a long question within 300 characters',()=>{
 const q='I can add the three metrics beside Talk Time using the scores you gave, and keep Engagement as it is. The feedback you pasted has headings and bullet lists, and Talk Time shows plain text below the tabs, so formatting matters here. Should each new metric show its feedback below the tabs like Talk Time? And should the headings and bullets keep their formatting?';
 const s=shortQuestion(q);expect(q.length).toBeGreaterThan(300);expect(s.length).toBeLessThanOrEqual(300);expect(s).toMatch(/Should each new metric.*formatting\?$/);
 expect(shortQuestion('x'.repeat(400)).length).toBeLessThanOrEqual(300);
});
