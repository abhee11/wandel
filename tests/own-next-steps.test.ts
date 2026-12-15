// Dec 15 beta chat: Wandel's own "Next step: …" plans showed as the user's messages and reached the AI as if the user had typed them.
import {it,expect} from 'vitest';
import {conversationHistory,conversationInstruction} from '../extension/assistant/conversation';
it('sends Wandel’s own next steps to the AI as its plan, not as the user’s words',()=>{
 const turns=[{role:'user' as const,text:'Add Correct speaker labels',status:'sent' as const},{role:'assistant' as const,text:'Added the menu item.'},{role:'user' as const,text:'Finish the bar and Save',status:'sent' as const,auto:true}];
 const history=conversationHistory(turns);
 expect(history[2].role).toBe('assistant');expect(history[2].text).toMatch(/^\(My own next step, not the user’s words\) Finish/);
 expect(conversationInstruction('x',turns)).toContain('assistant (own next step): Finish');
});
