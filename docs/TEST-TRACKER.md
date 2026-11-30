# Wandel test tracker

Update this after every test. A test is only ticked when it was really run, and the result says how.

**Status:** ⬜ not tested · ✅ passed · ⚠️ works with a problem · ❌ failed · 🚧 fixed, needs a retest

**How:** Free = real clicks and drags, or stubbed plans · AI = real AI requests · Panel = needs the real Wandel panel (the owner, or a Chrome started with `--load-extension=dist`)

Test page unless stated: https://mirrortalk.ai/groups/102949?activityContainerId=254402

Record failures with their real cause. Keep testing cheap: free checks first, then at most 1–2 AI requests per fix.

## Stage 0 gate: before sending to a friend

Run these first, on the deployed hosted build, in the real panel, on a clean Chrome profile. The rest of this tracker can wait.

| ID | Test | Pass looks like | Status | Result |
|---|---|---|---|---|
| G1 | Rebuild the hosted zip | Friend's zip includes today's fixes, including the modal click block | ⚠️ | `releases/wandel-hosted-0.1.7.zip` built and its contents checked, with the same extension ID. Not yet installed or run; G2 covers that |
| G2 | Fresh install and sign in on a clean Chrome profile | Works from written steps with no help | ⬜ | Never tested this way |
| G3 | Five simple panel requests: change text, change a colour, hide something, add a card, undo | All five work first time, on two sites | ⬜ | Includes the second-site check (part of B18) |
| G4 | D13: new page from a dropdown, with reply and review | No false failure | ⬜ | |
| G5 | P7 and P8: follow-up on that page, save, reopen | The right page changes and comes back | ⬜ | |
| G6 | F6 and F7: a rejected request, and Cancel | Clear message, page stays consistent | ⬜ | |
| G7 | Two prototype data requests in the panel (B2, B9) | Work when clicked, review runs | ⬜ | |
| G8 | L4: watch a drag | Drop line and highlight make sense | ⬜ | |

## 1. Build requests

Each row is one request, typed as written. Pass means it works when clicked through, not just that it appears. Try each one in a single message; if that fails, note it, then try it in steps.

| ID | Request | Pass looks like | Stretches | How | Status | Result |
|---|---|---|---|---|---|---|
| B1 | Build an analytics dashboard page from the General dropdown: a KPI row, two charts, a table of students, and a date filter with mock data | Page opens from the dropdown, keeps the left panel, all parts visible, General returns | Many parts in one plan (12 action cap) | AI, Panel | ⚠️ | Retested with prototype data, 1 AI request each run. The date filter now really changes KPIs and the student table, and stays set across pages. Still open: charts stay on one period (a chart cannot use conditions yet); the KPI style differed between date groups; blank band when the plan removes the Activity row; false clipping warning |
| B2 | Clicking New Activity should open a 3-step wizard: name and date, pick a template, review. Include Next, Back, Cancel and a progress indicator | Steps go forward and back, Cancel closes, entered values show on the review step | Multi-screen modal, values carried across steps | AI, Panel | ✅ | Retested with prototype data. Real wizard, not static markup: Next stays disabled until filled, review shows the exact name, date and template, Back keeps entries, Cancel and X start fresh, and the real New Activity button was never reached (guard count 0). Note: no final Finish button yet; hooks only, no panel review |
| B3 | Add a search box above the transcript that filters the lines as I type, and shows a match count | Typing narrows lines live, count updates, clearing restores | Live behaviour tied to app content | AI, Panel | ⬜ | |
| B4 | Build a students page with a sortable, filterable table of 10 mock students. Clicking a row opens a details drawer with their scores and a chart | Sort and filter work, each row opens its own details, drawer closes | Tables with state, per-row data | AI, Panel | ⬜ | |
| B5 | Add a settings page from the left menu, with tabs General, Notifications and Privacy. Toggles should show or hide related options, and Save shows a confirmation | Tabs switch, toggles reveal options, Save confirms, left menu highlight moves | Tabs, toggles, nested reveal, new menu item | AI, Panel | ⬜ | |
| B6 | Make the bell open a notifications popover with 5 mock items and an unread badge. Clicking an item marks it read, and Mark all as read clears the badge | Badge count changes, items change state, popover closes | Popover, counts that change | AI, Panel | ⬜ | |
| B7 | Add a guided tour with 3 steps highlighting Takeaways, My Record and New Activity, with Next, Back and Skip | Spotlight follows each real element, Skip ends it, it survives a scroll | Overlays attached to real elements | AI, Panel | ⬜ | |
| B8 | Clicking Reflect should open a reflection flow: 3 questions, one per screen, then a summary screen, then back here with a new card showing my answers | Answers appear on the summary and on the final card | State carried across screens back to the page | AI, Panel | ⬜ | |
| B9 | Add a form to create a note. Submitting adds a new card to a list below, updates a count, and shows an empty state when there are none | Each submit adds a card with the typed text, count changes, delete works | Prototype data that grows | AI, Panel | ⬜ | |
| B10 | Add a Teacher / Student view switch at the top. Student view hides Reflect and New Activity and shows a simplified My Record | Switch changes many elements, and back restores them | One control changing many elements | AI, Panel | ⬜ | |
| B11 | Lock Participant Reflection behind a Pro badge. Clicking it opens an upgrade modal, and Upgrade unlocks the card | Locked, then modal, then unlocked with the badge gone | Conditional state | AI, Panel | ⬜ | |
| B12 | Build a kanban board page with To do, In progress and Done columns of activity cards I can drag between | Cards move between columns in preview mode | End-user drag, not Wandel's edit drag | AI, Panel | ⬜ | |
| B13 | Turn the left sidebar into a top navigation bar, and make the page content full width | Links still work, nothing overlaps, content reflows | Restructuring the app's own layout | AI, Panel | ⬜ | |
| B14 | Add a dark mode toggle that changes the whole page | Page, cards and text all readable, and it toggles back | Page-wide styling | AI, Panel | ⬜ | |
| B15 | Build a page comparing two activities side by side, with a chart for each and a table of differences | Two aligned columns, mock data labelled | Layout and data together | AI, Panel | ⬜ | |
| B16 | Add a chat drawer from the Chat with M2 button with a few canned questions that give canned answers | Drawer opens, each question gives its own answer | Replacing a real app control | AI, Panel | ⬜ | |
| B17 | Show the My Record card in its loading, empty and error states, with a switcher so I can review each | Each state renders, and the switcher moves between them | Design states of one component | AI, Panel | ⬜ | |
| B18 | On another site: run B1, B5 and B9 on a dashboard or form-heavy app that isn't MirrorTalk | Same pass rules | Whether the fixes are general | AI, Panel | ⬜ | |

## 2. Stacked edits

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| S1 | Drag a card, then in chat: "make that card wider" | The moved card changes | AI | ⬜ | |
| S2 | Rename, drag, delete, undo twice, redo once | Each step undoes alone | Free | ✅ | Each undo and redo moved exactly one step. Free run on MirrorTalk |
| S3 | Move a card into a panel, then add expand/collapse to that panel | The moved card hides and shows with it | AI | ⬜ | |
| S4 | Edit a card, then move the card before it | The older edit stays on the right card, also after a reload | Free | ✅ | Rename stayed attached through two moves and a reload |
| S5 | Build on a new page, go back, edit the original | The right edits appear on each page | AI | ⬜ | |

## 3. Multi-page flows

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| P1 | General → Test → new option on Test → third page | Every option returns to the right place | AI | ⬜ | |
| P2 | Pages from both the Activity and General dropdowns, then cross between them | Each switcher shows the right label | AI | ⬜ | |
| P3 | Add a button on the base page, then open each clone | Decide and record: inherited or not | AI | ⬜ | |
| P4 | Reload while on a new page | Decide and record: stay there or return to the original | Free | ✅ | Bug fixed: after a reload the page was Insights but the dropdown said Decimal Concepts Review, because the saved label was the menu’s open-state name. Now stays on the page with the right label |
| P5 | Build a page, navigate away, undo | The page and its option go, with a notice | Free | ✅ | Undo from the original page removes the page and its option; redo restores both. Same page, so no notice is needed |
| P6 | Try flow through a multi-page prototype | Runs start to end | Free | ✅ | Two bugs fixed: Wandel’s own fake Escape ended Try flow, and the menu stayed open after a copied option. Full round trip now stays in Try flow |
| P7 | Follow-up on a new page: "Add a graph with mock data to that page" | The right page changes, not the original | AI, Panel | ⬜ | |
| P8 | Save, reload, then open the saved page | Page and graph return | AI, Panel | ⬜ | |

## 4. The app changes underneath

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| C1 | Switch to Activity 2 and back | Edits survive the page rebuilding | Free | ✅ | Switched to Activity 2 and back with real clicks; edit returned |
| C2 | Make an edit, then open Activity 2 | Decide and record: applies there or not | Free | ✅ | Decision to confirm: each activity is its own workflow, so edits do not carry over |
| C3 | Page content regenerates after an edit | Edits stay attached, or fail with a clear message | Free | ✅ | MirrorTalk regenerated Takeaways during a test and edits stayed attached. One natural case only |
| C4 | Open the transcript with edits on the page | Inserted cards stay in place, nothing overlaps | Free | ✅ | Inserted card moved down with the page, no overlap |

## 5. Repeating content

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| R1 | "Each item" with several checklist items | Every item gets the edit | AI, Panel | ⬜ | Needs an activity with several items |
| R2 | Items added after the edit | New items also get it, or the limit is clear | AI | ⬜ | |
| R3 | "The second card" among identical cards | The right card changes | AI | ⬜ | |

## 6. Conversation and failure

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| F1 | A long request with several parts | All parts built, or says what was left out | AI, Panel | ⬜ | |
| F2 | "Make it look more like the other one", "undo the last two things", "put it back" | Understood, or asks one clear question | AI, Panel | ⬜ | |
| F3 | Hide something, then ask to move it | Sensible result or a clear explanation | AI, Panel | ⬜ | |
| F4 | A design reference image | The page follows the image | AI, Panel | ⬜ | |
| F5 | "Connect this to real data" | Honest refusal, nothing faked | AI, Panel | ⬜ | |
| F6 | A rejected plan | Rule shown in chat, replanning recovers | AI, Panel | ⬜ | |
| F7 | Cancel during a request | Stops cleanly, page consistent | AI, Panel | ⬜ | |
| F8 | A request fails partway | Reply never claims what wasn't built | AI, Panel | ⬜ | |

## 7. Layout and environment

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| L1 | Shrink the window after building | Inserted content adapts | Free | ⬜ | Not run: the automated window ignored resize requests, so it needs a manual resize |
| L2 | Drag within or into the scrolling transcript | Drops land where shown | Free | ✅ | Lines swapped in the scrolling transcript, scroll held, Undo restored |
| L3 | Drag a card to the sticky header or sidebar | Sensible drop, or snaps back | Free | ✅ | Bug fixed: large cards were crammed into the sidebar and sticky header. They now snap back; small controls still can move there |
| L4 | Watch the drop line and panel highlight during a drag | Clear, and matches where it lands | Panel | ⬜ | Nobody has seen this yet |
| L5 | Drop a wide card into a narrow panel | Fits without overflow | Free | ✅ | Takeaways (1,270px) fitted a 437px panel, readable, no overflow |
| L6 | Review near the panel | Review can see controls the panel would cover | AI, Panel | ⬜ | Review said "uncertain" in the owner's run |

## 8. Saving and sharing

| ID | Scenario | Pass looks like | How | Status | Result |
|---|---|---|---|---|---|
| V1 | Save, close Chrome, reopen | Prototype and history return | Panel | ⬜ | |
| V2 | Two tabs on one workflow | Edits don't collide | Free | ✅ | Fixed: a tab no longer overwrites newer work. It shows a banner with Reload this tab and blocks edits until reloaded. Tested with two real tabs and the free fixture |
| V3 | Share with someone else | They see the same prototype | Panel | ⚠️ | Partly. Local run in one Chrome profile: link created through the real API, recipient page and Open experience work, and the form’s logic is kept in the stored link. Not confirmed: the opened tab was outside the automated group, so nobody has used a shared prototype yet, and no second person or computer has tried it. Recipients need Wandel and their own app access |
| V4 | Reach the 30-screen limit and the AI limit | Clear messages | Free | ⚠️ | Screen limit stops at 30 with a clear message. AI limit not tested |

## Prototype data

Block parts can read and write named values with `logic` (bind, when, set, requires, repeat, add, remove). B3, B4, B8, B9, B10 and B11 should be retried with this in mind; none of them has run yet. Data lasts for the preview session and is lost on reload. Charts and `custom` parts cannot use it.

## Safety rule for testing

Prototypes run on the real application. Before clicking a real control that a prototype takes over (New Activity, Delete, Send), confirm it is wired, and add a guard listener on that button that stops the event, so a missed intercept can never change real data.

## Sharing and export

| ID | Feature | Status | Result |
|---|---|---|---|
| E1 | File export and import (`.wandel.json`) | ✅ | Export, wipe, import on MirrorTalk: the form worked after import. Ran through the session command, not the panel buttons |
| E2 | Coding-agent prompt and bundle | ✅ | Include changes, text and logic. Content not checked by a coding agent |
| E3 | Recorded walkthrough video | ⬜ | Needs tab capture, which automation cannot do. The only option for people without Wandel |
| E4 | Implement in GitHub | ⬜ | Not tested |

Anyone on the Nov 2 zip (0.1.1) cannot read prototypes that use `logic`, so testers need 0.1.2 or later (0.1.7 is current).

## Duplicating

| ID | Scenario | Status | Result |
|---|---|---|---|
| D15 | Toolbar Duplicate, then drag the copy into place | ✅ | Bug fixed: copies lost text clipping, so text ran over buttons. Copy, drag, reload and undo pass on MirrorTalk |
| D16 | Chat: duplicate a card twice beside it | ⚠️ | Exact placement, survives reload, one Undo removes all. But the plan wired the copies to the card's real click, and prototypes with those mirrored actions cannot be shared |

## Headers and footers

| ID | Scenario | Status | Result |
|---|---|---|---|
| D17 | Add a full-width header through chat | ✅ | Page moves down, nothing overlaps, survives reload, Undo removes it |
| D18 | Add a footer with links through chat | ✅ | Bug fixed: the AI stopped to ask for URLs and a copyright name, and now uses placeholders and says so. The Help link was wired to the real Help control, so that prototype cannot be shared |

## Link for anyone (no Wandel needed)

| ID | Test | Status | Result |
|---|---|---|---|
| N1 | Opens with no extension and no login | ✅ | Built-in browser, local server. Not yet tried on production or another computer |
| N2 | Prototype works there: form, required field, list, screen switch | ✅ | Real clicks and typing in that browser |
| N3 | Masking leaves no real text in the page or embedded data | ✅ | Search found real text in the data twice; both fixed, and a fixture now fails if it returns. One copied date fix is confirmed by reading the code and the fixture, not by a fresh MirrorTalk search |
| N4 | Sandbox: no origin, cookies, storage or network | ✅ | Measured from inside the page |
| N5 | Removed link stops working | ✅ | Row deleted directly; 404 afterwards. The panel's Remove button is untested |
| N6 | Review and publish in the real panel | ⬜ | Built, and never seen rendered. Automation cannot load the panel |
| N7 | Dropdowns inside the shared page | ❌ | The app's own dropdowns don't open in the copy, so copied options are unreachable. Use the screen bar |

## Image reference

| ID | Test | Status | Result |
|---|---|---|---|
| I1 | Attach an image: composer stays usable | ✅ | Bug fixed: Your flow covered the composer by up to 334px. 0 at all heights in a layout test page; not yet seen in the real panel |
| I2 | "Replicate this card" from an image builds without asking | ✅ | Both of the owner's wordings built with no question, using their real image, through the hooks. Very close match. The first run lost the card outline while its reply claimed the lavender surface; the run naming a place had it |

## Talk mode (hands-free conversation)

| ID | Test | Status | Result |
|---|---|---|---|
| T1 | Silence and short noise send nothing | ✅ | Real audio path with simulated sound; transcription and planning stubbed |
| T2 | Pause ends a turn; filler words are ignored | ✅ | Same |
| T3 | Talking over an edit queues the next turn | ✅ | Same |
| T4 | "Stop" cancels, "stop listening" turns it off | ✅ | Same |
| T5 | Real voice, in the real panel | ⬜ | Needs a person and a microphone. Not tried with room noise, or with a real spoken reply |
| T6 | Talk types your words as you speak, then replaces them with the exact transcript | ✅ | Free panel with stubbed dictation. Not tried with a real voice |
| T7 | Talk replies in a natural server voice, with this device's best voice as fallback | ⬜ | Panel flow and fallback passed in the free panel. Owner chose Marin from samples on 2026-11-05. Not heard in the real panel |
| T8 | Talk says one short friendly line and never repeats the request | ✅ | Fallback passed in the free panel. The planner's own short line is not yet heard with a real request |
| T9 | When a condition holds, a click shows a 3-second toast in the app's look; otherwise the real click runs | ✅ | Blocked path on MirrorTalk with a guard on Generate, both paths in the free check. Pass-through never tried on MirrorTalk, on purpose. A disabled control can't show it: Generate needs an item and Feedback selected |
| T10 | Talk never speaks over the user, can be interrupted, and keeps every command | ✅ | Free panel with simulated sound. Not tried with a real voice, or with speakers instead of headphones |
| T11 | Talk sounds like a colleague: greeting by name, quick acknowledgements, replies to the person, no "what next" | ⬜ | One real planner line checked and good. Not heard in a real conversation |

| T12 | Take back a look: highlight a gradient card, then "remove the highlight" | ✅ | Real plans on MirrorTalk: ring used, gradient kept, restore plan chosen. First version also dropped a sizing edit (1286px to 413px); restore now takes back paint only, re-run with a hand-written plan at 1286px |
| T13 | Unreadable text after a colour edit is flagged | ✅ | Free fixture: white text on a card painted white went to review. Not tried on a real page |
| T14 | Ctrl+V pastes an image into the panel | ✅ | Free fixture with a simulated paste event; text paste untouched. Not tried with a real clipboard in the installed panel |
| T15 | Breadcrumbs from a screenshot | ⚠️ | One real request with a simple mock-up: wording, order and slashes right, purple links came out dark. The friend's screenshot was not available, so their failure is not reproduced |

| T16 | Model switcher sends each model to its provider | ✅ | Real local requests: Claude Opus 5.5, Claude Sonnet 5.5, Grok 4.7, Grok 4.6 and GPT-6 Astra each planned and applied an edit in 6-8s. Sonnet and Grok 4.7 also worked from a reference image in about 20s. Not yet tried on the deployed server or from the panel's dropdown |
| T17 | Shared values across sites | ✅ | Two real Chrome tabs, example.org and example.com: a switch on one showed new text and hid an existing paragraph on the other, and undid both when turned off. One real plan chose a shared key. Both tabs had a flow running |
| T18 | Copy an element between tabs | ⚠️ | Pick tested with a real click on example.org (link did not fire), real AI placed it on example.com. The panel's tab list and tab switching were not tried: the browser tool can't use a page with the panel open |
| T19 | Older flow opens from Saved and keeps current work | ⬜ | Same reason. Owner to try |

| T20 | Connect GitHub locked with Coming soon | ✅ | Free panel fixture: button disabled, yellow badge, no repository controls |
| T21 | Implementation prompt carries exact styling and placement | ⚠️ | Free: measured styles, rendered markup and placement appear for added and restyled elements on the open screen. Not yet tried in a real coding agent. Screens not open at export fall back to the structured spec |
| T22 | Shared link refuses to start when elements are missing | ⚠️ | Free fixture running the real check: starts when present, warns after 12s when missing, Check again starts it once the element appears, known gaps at share time don't block. In real Chrome the link opened a tab outside what the browser tool can see, so the banner there was not seen. The sign-in redirect case was not tried |

| T23 | Shared link walks the viewer through sign-in | ⚠️ | Fixture: waits on a sign-in page, heads to the shared page, asks for the right account when sent back. Real background code tested for right page, wrong page and other site. Owner confirmed the link starts in a second Chrome profile. Real MirrorTalk signed-out path not confirmed |

| T24 | Closing and reopening the panel brings the prototype back after a page reload | ⚠️ | Reproduced in real Chrome with the panel's commands, then fixed. Fixture and a bridge test confirm reopening turns it back on and a running one is left alone. Not yet clicked through in the real panel |

| T25 | Production sign-in on wandel.studio447.ai | ✅ | Owner signed in with zip 0.2.2 after Clerk allowed subdomains, allowed_origins and the Clerk sync host were set. Not yet checked: old flows reconnecting, credits, a second tester |

## Warnings

| ID | Test | Status | Result |
|---|---|---|---|
| W1 | Message box never covered | ✅ | Up to 271px of overlap with a chat history and a notice, now 0 at all heights, even with details open. Test page, not yet seen in the real panel |
| W2 | One calm line, no page toast while the panel is open | ⬜ | Built; needs a look in the real panel |
| W3 | Why 11 edits were not found | ⬜ | Likely carousel edits, unconfirmed: the owner's draft isn't visible from a test tab |

## Already tested

Most ran through page hooks, not the real panel, so visual review and replanning were not exercised unless stated.

| ID | Scenario | Status | Result |
|---|---|---|---|
| D1 | Add left menu option X that reveals a card | ✅ | Label colour fixed; card and Undo pass (`293bdd6`) |
| D2 | My Record title toggles Quick Notes | ✅ | Show, hide, show and reload pass (`293bdd6`) |
| D3 | Target survives rotating content | ✅ | Reproduced and fixed (`293bdd6`) |
| D4 | Activity dropdown option opens a built page | ✅ | Page, navigation both ways (`792deea`) |
| D5 | General dropdown option opens a built page | ⚠️ | Works, but the plan removed the Activity row, leaving a blank band; false clipping warning |
| D6 | Expand/collapse on the My Record item | ⚠️ | Works in hooks and the panel, review passed; control looks rough; only one item tested |
| D7 | Manual rename and delete | ✅ | Survive reload, undo cleanly |
| D8 | Move a panel by chat | ✅ | Real reorder |
| D9 | Drag a panel beside another | ✅ | Reflows, survives reload (`691136f`) |
| D10 | Drag a panel into a panel | ✅ | Retested with real drags on the final build (S4, L5) |
| D11 | Drag a button into another panel | ✅ | Lands where dropped (`691136f`) |
| D12 | Open-then-replan for a closed dropdown | ✅ | Owner's panel run |
| D13 | New-page request finishes normally in the panel | 🚧 | Fixed in `b0563bd` with a stubbed plan; retest in the real panel with review |
| D14 | Moving Decimal Concepts Review and New Activity right | ⚠️ | Applied; review "uncertain" (see L6) |

## Removed out-of-date tests (2026-11-26)

These failed since 1–5 November because the product changed under them. Each was checked before removal; tests that show a real or unclear bug were kept (see "Known failing tests" below). The free visibility checks still cover the real pipeline in a browser.

| File | Removed | Why |
|---|---|---|
| `assistant-flow.test.ts` | 3: creates a native category, remembers style and choices, connects a detail view, undoes, shares and replays<br>re-identifies a rerendered target using its semantic locator and fails when it disappears<br>rejects stale plans after manual changes and rolls back a failed multi-operation edit | Same: the new button visibility and colour checks need real layout and styles. |
| `assistant-panel.test.tsx` | 25: answers a greeting as chat without cloud access or a page mutation<br>checks an unseen route and requires destination confirmation before saving its connection<br>clears on send, shows typing while pending, prevents duplicate submissions and preserves the next draft when the reply arrives<br>connects a named checkbox to a known route only when checked<br>continues the original edit after a clarification choice instead of resetting the conversation<br>converses about a card, highlights it, duplicates it with details, and connects its button to a known route<br>discusses layout without a selection, remembers advice, and never applies a discussion response<br>duplicates a whole card in chat, retains the exchange, and targets the copy for a follow-up<br>keeps a design conversation through native copy, alignment, theme and undo without use-AI prompts<br>keeps sharing consent after the assistant remounts during microphone setup<br>keeps the renamed target current and allows Undo even after the host removes it<br>marks failed voice instructions in the thread and leaves a fresh composer<br>recovers from an AI failure and retains local editing<br>recovers from unavailable voice transcription without blocking typed local editing<br>resolves a simple duplicate follow-up without a selection after reloading a saved copy<br>retains a confirmed native div card and applies the exact heading, subtext and button request<br>retries a failed message in place without duplicating it or losing an unsent draft<br>routes save requests to the existing save chooser without pretending to save<br>runs a voice transcript through the same local editing pipeline and leaves it visible<br>sends hi with whitespace as a delivered message and clears the composer without capturing page context<br>sends the reported another-card request as a real duplicate of the selected div-only container without cloud interpretation<br>shows interim spoken words and removes setup clutter while recording<br>uses AI directly for typed conversation and ignores a late reply after cancellation<br>uses a two-turn clarification to duplicate a selected card and add a heading without AI<br>uses local interpretation without cloud consent, and handles missing labels conversationally | Tested the old local interpreter (requests answered without the AI) and the old panel controls. The panel now sends every request to the AI; interpret.ts is no longer used. Replaced by three chat-panel tests at the end of `tests/assistant-panel.test.tsx` (edit then Undo, an answer that changes nothing, failure then Retry). |
| `assistant-scene.test.ts` | 1: turns a left navigation into a header with its contents and main area preserved, independently of selected text | Checked the unused local interpreter, and its reorder check needs real geometry. |
| `conversation-layout-regressions.test.ts` | 2: keeps a header spanning the grid when it shares the cards parent<br>uses a two-column grid for all four sibling cards without asking which category counts | Same: layout check needs real geometry. |
| `designer-pipeline.test.ts` | 2: duplicates, themes, reorders and connects the resulting button atomically, then undoes and restores<br>preserves the original/copy relationship for follow-up rearrangement and after reload | Same: layout checks need real geometry; the fixture also nests the move target inside its anchor, which is now rejected. |
| `dom.test.ts` | 9: Option+S-drag resizes with one undo step and persists dimensions on reload<br>Option-drag moves the hovered element without selecting or enabling drag first<br>commits a drag as one undoable operation<br>makes inline links transformable while dragging and restores display on undo<br>nudges a hovered element and resizes with keyboard modifiers, but ignores text fields and replay<br>previews five local layouts, preserves images, applies an isolated editable copy and restores cleanly<br>releases page interactions, checkpoints before collapsing, and reopens the editable draft<br>releasing S switches back to movement; Shift is no longer the resize modifier<br>undoes appearance, removal, and a full reset while keeping versions | Drag and resize expected a CSS translate offset; dragging is now a real layout move with drop targets (691136f). Escape and layout-preview behaviour changed with it. |
| `eight-readiness.test.ts` | 5: horizontal layout gives wide cards equal flexible columns and vertical layout resets that basis<br>preserves requested layout spacing and centering after applying structural defaults<br>seven-stage saved design flow | Sample pages fail the newer checks that measure real layout (arranged items must be visible, new items must match their neighbours); jsdom measures every element as 0×0, and the fixtures also fail in real Chrome. |
| `experience-audit.test.ts` | 1: layout: grid to horizontal clears forced full-width card sizing and preserves content | Same: layout check needs real geometry. |
| `feature-entry.test.tsx` | 14: adds the exact category prompt through the panel without sign-in or AI<br>checks the page target before spending an AI request and retains the prompt on failure<br>copies the selected card locally for Copy this and give it heading of Recently Deleted<br>copies the selected card locally for Duplicate the selected and name is Deleted card<br>exposes feature creation immediately and explains guest limits before sending a request<br>exposes prompt export and GitHub from a loaded saved workflow in interact mode<br>exposes voice in regular Wandel and retains the multi-step prompt when switching back<br>keeps playback and sharing visible in the footer without saving or creating a connection first<br>opens with continuing chat as the default and keeps feature generation available<br>places the minimize icon directly beside the status dot at the right of the header<br>routes the reported Advanced settings prompt without selection or sign-in<br>switches modes with E/I/V when focus is in the side panel rather than the website<br>updates the start label and offers creation after signing in without losing the draft | Tested the old feature-creation entry ("What should this app do next?", Imagine a feature, Native copy without AI) that the chat panel replaced. |
| `keyboard-events.test.ts` | 1: ignores malformed host key events without crashing or consuming them, then still handles real shortcuts | Expected E to return from Interact to Edit on the page; Interact now leaves the page its own keys (the side panel still handles E). |
| `manual-editor.test.ts` | 13: E enters Edit and I enters Interact, while V remains a toggle<br>Escape closes the add menu first without trapping the user in it<br>Escape restores host interaction and offers a visible way back to selection<br>completes the text journey: align, move, duplicate, rename, copy style, save and restore<br>double-clicking a copied pill in Interact resumes editing and selects its label<br>double-clicks host div text from Interact directly into editing<br>double-clicks host label text from Interact directly into editing<br>double-clicks host p text from Interact directly into editing<br>double-clicks host span text from Interact directly into editing<br>drags the dropdown control without moving its label or surrounding section<br>edits the supplied Talk Time chip in interact without replacing its icon<br>switches modes and duplicates a focused button inside a host application dialog<br>uses mode keys on a focused checkbox and duplicates a selected email field in Edit | Old mode labels ("Interact · page clicks work", "Edit (E)"); in Interact the page now keeps its own keys and clicks, so E and double-click no longer return to Edit; drag moved from a CSS offset to a real layout move (691136f). |
| `native-design.test.ts` | 1: inherits button and field styles, inserts above the footer, restores host DOM and roundtrips the artifact | Measures inherited padding, which jsdom does not compute (it passes in real Chrome). |
| `page-design.test.ts` | 3: clears full-width column sizing when a page returns to horizontal flow<br>rearranges page groups in both directions without replacing content<br>rejects unsafe destinations, unreadable palettes and misleading layout success atomically | Same as eight-readiness: layout checks need real geometry and the fixtures fail the newer neighbour and fit checks. |

## Known failing tests (kept on purpose)

| Test | What it shows |
|---|---|
| live-navigation: does not let a departed page overwrite the newer destination draft | **Real bug** since 58daac5: Session.pageLeaving() starts a save without waiting; the save checks storage, then writes, so a newer draft saved in between is overwritten and lost. |
| assistant-server: does not turn a critique question into executable edits | **Real gap** since 7d2028b: "What would you change…" contains "change", so chatOnly() sends it to the edit path and an AI edit goes through. The question guard (designDiscussion) is only in the unused interpret.ts. |
| assistant-server: rejects a generic generated replacement for an explicit duplication request | **Real gap** since 7d2028b: nothing raises INVALID_DUPLICATE. |
| screen-capture: 3 tests (undo after connecting a captured screen; checkbox to a large screen; failed connection save) | **Likely bug:** Undo after connecting to a captured screen leaves the new screen, and a failed connection save leaves 2 items behind. |
| eight-readiness: rolls back a geometrically invalid copy | **Unclear:** an overlapping copy is now accepted, either because the overlap already existed (fine) or because the check no longer runs after a copy (bug). |
| assistant-panel: does not apply an AI edit if the user changes selection before it returns | **Owner decision:** the panel now applies the edit to the element selected when you pressed Send. |
| (found while writing the new panel tests) | **Cost regression:** the panel's Undo button sends "Undo that last change" to the AI. The old local interpreter answered it for free; it is no longer used, so every Undo now spends an AI request and depends on the AI replying with status undo. |
