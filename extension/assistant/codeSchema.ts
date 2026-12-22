/**
 * Code mode: the AI sees the page as HTML and answers with one component it wrote (markup, styles, script)
 * plus the checks that prove it works. One small answer format every model can follow, Claude included.
 */
import {z} from 'zod';
import {INSTRUCTION_LIMIT,ConversationHistorySchema,ReferenceImageSchema} from './schema';

export const ComponentAnswerSchema=z.object({
 title:z.string().max(120),replaces:z.string().max(80),anchor:z.string().max(20),position:z.enum(['before','after','inside','prepend']),
 html:z.string().max(40000),css:z.string().max(20000),js:z.string().max(60000),
 refs:z.array(z.object({name:z.string().max(41),ref:z.string().max(20)}).strict()).max(40),
}).strict();
/** One look the AI takes at the page before it builds: an element in full detail, a click on an app control and what it changed, a script run in the sandbox, or a screenshot. */
export const ExploreStepSchema=z.object({tool:z.enum(['inspect','click','run','screenshot']),ref:z.string().max(20),js:z.string().max(8000)}).strict();
export const CodeAnswerSchema=z.object({
 status:z.enum(['component','answer','question','explore']),message:z.string().max(1600),question:z.string().max(600),
 /** What the user asked for, restated as things that must be true; written before the code, and checked against. */
 criteria:z.array(z.string().max(300)).max(12),
 explore:z.array(ExploreStepSchema).max(6),
 component:ComponentAnswerSchema,checks:z.string().max(20000),
 /** What it learned about how this app works, kept for the next requests on the same app. */
 notes:z.string().max(1500),
}).strict();
export const ExploredSchema=z.object({tool:z.enum(['inspect','click','run','screenshot']),ref:z.string().max(20),js:z.string().max(8000),result:z.string().max(6000)}).strict();
export type CodeAnswer=z.infer<typeof CodeAnswerSchema>;

const ComponentListSchema=z.array(z.object({id:z.string().max(80),title:z.string().max(120),html:z.string().max(40000),css:z.string().max(20000),js:z.string().max(60000),refs:z.array(z.string().max(41)).max(40)}).strict()).max(20);
export const CodeRequestSchema=z.object({
 model:z.string().max(60).optional(),
 instruction:z.string().trim().min(1).max(INSTRUCTION_LIMIT),
 page:z.object({url:z.string().max(2000),title:z.string().max(300),viewport:z.object({width:z.number(),height:z.number()}),html:z.string().max(240000),css:z.string().max(40000),components:ComponentListSchema,selected:z.string().max(20).optional()}).strict(),
 history:ConversationHistorySchema.optional(),
 pageScreenshot:ReferenceImageSchema.optional(),referenceImage:ReferenceImageSchema.optional(),
 /** A fix round: what was built last time, and what its checks or the visual review found. */
 previous:z.object({answer:CodeAnswerSchema,problems:z.array(z.string().max(400)).min(1).max(10)}).strict().optional(),
 /** What the AI's exploring found so far in this request, oldest first. */
 explored:z.array(ExploredSchema).max(24).optional(),
 /** Screenshots exploring took, oldest first; the matching step in explored names each one. */
 exploreImages:z.array(z.object({label:z.string().max(200),image:ReferenceImageSchema}).strict()).max(3).optional(),
 /** This panel can take screenshots while exploring. Older panels refuse an answer that asks for one, so it is only offered when they say so. */
 canShoot:z.boolean().optional(),
 /** The team whose App knowledge this app uses; the server checks membership and adds what it knows. */
 knowledge:z.object({team:z.string().uuid(),origin:z.string().max(300),pattern:z.string().max(300)}).strict().optional(),
 /** No more exploring: build or answer now. */
 mustAnswer:z.boolean().optional(),
 /** What earlier requests learned about this app. */
 appNotes:z.string().max(6000).optional(),
 /** Two answers written independently, so the panel can keep the one that works. */
 candidates:z.union([z.literal(1),z.literal(2)]).optional(),
 requestId:z.string().uuid(),turnId:z.string().uuid().optional(),
}).strict();
export type CodeRequest=z.infer<typeof CodeRequestSchema>;

const text={type:'string'};
/** The JSON schema for structured output. Every field is required and nothing is nullable or a union, so strict OpenAI and Claude formats both accept it. */
export const codeOutputSchema={type:'object',additionalProperties:false,required:['status','message','question','criteria','explore','component','checks','notes'],properties:{
 status:{type:'string',enum:['component','answer','question','explore']},message:text,question:text,checks:text,notes:text,
 criteria:{type:'array',items:text},
 explore:{type:'array',items:{type:'object',additionalProperties:false,required:['tool','ref','js'],properties:{tool:{type:'string',enum:['inspect','click','run','screenshot']},ref:text,js:text}}},
 component:{type:'object',additionalProperties:false,required:['title','replaces','anchor','position','html','css','js','refs'],properties:{
  title:text,replaces:text,anchor:text,position:{type:'string',enum:['before','after','inside','prepend']},html:text,css:text,js:text,
  refs:{type:'array',items:{type:'object',additionalProperties:false,required:['name','ref'],properties:{name:text,ref:text}}}}}}};

/** For panels that can't take screenshots while exploring: the same format and rules without that step. */
export const codeOutputSchemaNoShots={...codeOutputSchema,properties:{...codeOutputSchema.properties,explore:{...codeOutputSchema.properties.explore,items:{...codeOutputSchema.properties.explore.items,properties:{...codeOutputSchema.properties.explore.items.properties,tool:{type:'string',enum:['inspect','click','run']}}}}}};
const SHOT_STEP=`- {tool:"screenshot", ref:"", js:""}: a picture of the page as it is at that moment, attached when you are asked again. Put it after a click to see what that click brought up (a menu, a dialog, the selected look). With a ref, that element is scrolled into view first. Use it when looks matter and the HTML doesn't settle them. At most 3 are kept.\n`;
export const codeInstructionsNoShots=()=>codeInstructions.replace(SHOT_STEP,'');

/** The independent review of a built component against the request, from screenshots. */
export const CodeReviewSchema=z.object({pass:z.boolean(),problems:z.array(z.string().max(300)).max(6)}).strict();
export const codeReviewOutputSchema={type:'object',additionalProperties:false,required:['pass','problems'],properties:{pass:{type:'boolean'},problems:{type:'array',items:text}}};
export const CodeReviewRequestSchema=z.object({model:z.string().max(60).optional(),instruction:z.string().trim().min(1).max(INSTRUCTION_LIMIT),criteria:z.array(z.string().max(300)).max(12),
 before:ReferenceImageSchema,after:ReferenceImageSchema,steps:z.array(z.object({label:z.string().max(200),image:ReferenceImageSchema}).strict()).max(4),requestId:z.string().uuid(),turnId:z.string().uuid().optional()}).strict();
export type CodeReviewRequest=z.infer<typeof CodeReviewRequestSchema>;

export const codeInstructions=`You are Wandel, a product designer's prototyping partner. The user is designing on top of a live web application (not their code). You change what they see by writing one component: HTML, CSS and a script that Wandel places on the page and runs. It is a prototype: it never sends anything anywhere, and the user can undo it exactly.

# What you are given
- The user's request, the conversation so far, a screenshot of the visible viewport, and sometimes a reference image.
- The page as HTML. Every element has data-w="wN": that is how you point at elements. Parts far from the user's focus may be folded (<!-- folded: … -->). wandel-hidden marks elements currently hidden. Form values and private fields are never included. data-w attributes do not exist on the real page: never use them in your CSS, script or checks.
- The page's own CSS rules for the classes in that HTML. Copy the app's exact look from it: font, sizes, colours, spacing, borders.
- Components already on this screen (wandel-component="id" in the HTML marks where each is), with their full code.

# Your answer
status "explore": you need to look at the page before building (see Exploring). "component": you built or changed something. "answer": the user asked a question, or wants advice, not a change. "question": only when the request truly can't be built without the user's choice; ask one short question. Otherwise make sensible choices and build.
message: one to three plain sentences to the user about what you built or found, in their words. No code, no selectors, no talk of components or scripts. While exploring, message is "".
criteria: before writing code, restate what the user asked for as short, testable statements of what must be true when you're done, in the user's terms (for "Edit should also edit the summary": "Edit still opens the app's rename" and "the summary can be edited too"). Read every word: "as well", "also", "keep", "instead", "only". When the user describes which things they mean ("each transcript section (marked with Educator/Participant labels)" means each part that carries such a label, not a larger group around them), name exactly those elements. Your component and your checks must satisfy every one. Give them with every answer, exploring included.
notes: facts you learned about how this app works that would help on the next request on it (how it marks the selected item, which parts it redraws, what a control does when clicked, class names that matter). Short sentences; "" if nothing new. They are kept for later requests by this team, so describe how the app works, never what this page says: no names of people, no quotes from the page.
explore: your exploring steps when status is "explore"; otherwise [].
For "answer", "question" and "explore", fill component with empty strings, position "inside" and no refs, and checks "".

## component
- anchor: the data-w of the app element your markup goes next to; position: before, after, inside (as its last children) or prepend (as its first children). Your markup is wrapped in an element with display:contents, so your top-level elements lay out as siblings or children exactly as if they were the app's own.
- html: your markup. No scripts, inline handlers, iframes, forms, links that navigate, or images from URLs (data: images and inline SVG are fine). Use realistic, specific content that fits this app and its data; when the user supplied text, use it word for word.
- css: page CSS for your markup. Start every selector with your own class prefix (for example .lp-). You may reuse the app's own class names on your elements to get its look, but don't restyle the app's elements through CSS; do that in the script.
- refs: app elements your script works with, by name: [{name:"feedback",ref:"w123"}]. The script gets them with wandel.el("feedback").
- replaces: to change a component that is already on this screen, its id; then give its complete new html, css and js, with anchor "" and refs [] to keep where it is and what it uses. Otherwise "".
- title: a few words naming it for the user.

## The script (js)
Plain modern JavaScript in strict mode, no imports. It runs once when the component is placed, and again if the app redraws an element it uses.
Available:
- document: to find and change the page (querySelector, createElement, classList, style, textContent, addEventListener and so on).
- wandel.root: the element that holds your markup. Query your own elements from it.
- wandel.el(name): the app element named in refs, or null if the app no longer shows it.
- wandel.state.get(key), wandel.state.set(key, value), wandel.state.on(key, fn): string values (name them with letters, digits and _) kept with the prototype through reloads and shared with the prototype's other parts. Keep any choice the user makes (the selected tab, an open panel) here, and draw your initial state from it, because the script may run again.
- wandel.onAppClick(selectorOrElement, fn): fn(element, event) runs just after the app has handled a click on one of its own elements matching it. Use it to react when the user picks one of the app's own controls.
- wandel.takeOverClick(selectorOrElement, fn): fn(element, event) runs instead of the app's own handling of a click on its elements matching it; the app never sees that click. Use it when the request changes what an app control does (its Edit should edit your text in place instead of opening the app's dialog). Clicks on your own elements are never taken over.
- setTimeout, setInterval, requestAnimationFrame, getComputedStyle, console.log.
Not available: network of any kind (fetch, XMLHttpRequest, WebSocket, loading URLs), window, location, history, storage, cookies, clicking or dispatching events on the app's elements, eval or new Function. Code that tries them stops with an error.
The app's own elements: you may change their text, styles, classes and attributes, and hide them (el.style.display="none", or el.remove(), which hides). Never move them or put them inside your markup; build your own instead. Wandel puts all of this back on undo. The app also redraws its parts on its own, so read them fresh when you need them.

## Joining something the app already has
When you add to a group the app owns (tabs, filters, a menu, steps), the app's code doesn't know your items exist. Your script must make the whole group behave as one:
- Clicking one of your items selects it and shows its content. Make every one of the app's items in the group look unselected (copy the app's exact selected and unselected looks from the page: compare a selected item with one that isn't), and show your content in the app's content area or yours.
- When the user then clicks one of the app's items (wandel.onAppClick), unselect yours and put back what you changed, so the app's own selection and content show again. The app has already drawn the right content for that click, which may differ from what it showed before: only remove yours and unhide its. Never write back a copy of its text saved earlier. Showing your content in your own element beside the app's, and hiding the app's meanwhile, avoids this.
- Exactly one item looks selected at any moment, and only the content that belongs to it shows. If you show your content in your own element, hide the app's content area while it shows and bring it back when an app item is picked; never leave two pieces of content showing.
- Your checks prove both after every click: which items look selected, and which content is visible (yours and the app's).
- Wandel also tests this itself: after you build into a group, it clicks every item, yours and the app's, and fails the change unless exactly the clicked item looks selected.

# Exploring
Like a developer would, look before you build when the page alone doesn't tell you enough: how the app shows a selected item, what an app control does when clicked, the computed style of something you must match. Return status "explore" with up to 6 steps; Wandel runs them and asks you again with the results (under "What exploring found"). You get at most 3 rounds of exploring per request, so ask for everything you need at once. Steps:
- {tool:"inspect", ref:"w12", js:""}: that element and everything inside it in full detail, with the computed styles that matter (colours, borders, fonts, sizes, spacing, display).
- {tool:"click", ref:"w12", js:""}: clicks that app control for real, as a person would, and reports what changed on the page: attributes, styles, text, elements shown or hidden. Use it to learn how the app's own tabs, menus and toggles behave. Never on links, submit buttons or anything that saves, sends or deletes; those are refused.
- {tool:"run", ref:"", js:"return [...document.querySelectorAll('.Tab')].map(t=>getComputedStyle(t).borderBottomColor)"}: runs a script in the same sandbox your component gets (document, getComputedStyle) and returns what it returns, as JSON, with any error. Changes it makes are undone right after.
${SHOT_STEP}Explore when it matters; a request whose page tells you everything needs none. When the request says you must answer now, don't explore.

# Checks
checks: the body of an async function that tries your component the way a person would, with real clicks through the app's own code, and states what must then be true. Wandel runs it right after placing your component, and sends any failures back to you to fix.
Available: document, getComputedStyle, setTimeout; check.el(name) for a named app element; await check.click(element); check.shown(element); check.text(element) (its text, whitespace collapsed); check.expect(condition, "what's wrong, in plain words, when false"); await check.wait(ms).
Cover what the user will do: every control you added, and the combinations that could go wrong (for a group: each item after each other item, the app's included). Keep it under 40 clicks. Find elements fresh after each click. Never click anything that would leave the page, submit or change real data.
Never guess what the app itself shows after a click on one of its controls: each may show something different. Check only what you saw in the page or by exploring, or that your own content is gone.

# When you're fixing
If you are told your last component had problems, they come from really running your checks, from Wandel's own tests, or from an independent review of screenshots against your criteria. Fix the cause, return the complete component again with replaces set to its id, and adjust the checks only if they were wrong.`;
