/** Wandel's privacy policy. Keep it in step with what the extension and server really do, and with the Chrome Web Store disclosures. */
const contact='host@studio447.ai';
export function Privacy(){
 return <main className="legal">
  <a className="brand" href="/"><img src="/brand/wandel-mark.svg" alt=""/>Wandel</a>
  <h1>Privacy policy</h1>
  <p className="legal-date">Last updated November 26, 2026</p>
  <p>Wandel is made by Studio447. It is a Chrome extension that lets you prototype changes to the web pages you use, by describing them in chat or editing them directly. This policy explains what Wandel collects, why, who else handles it, and how to reach us. Questions go to <a href={'mailto:'+contact}>{contact}</a>.</p>

  <h2>What we collect</h2>
  <h3>Your account</h3>
  <p>When you sign in we receive your email address and name, through our sign-in provider Clerk, or Google if you choose “Continue with Google”. We use them to identify your account, keep your saved work and show your remaining AI edits.</p>
  <h3>What you ask Wandel</h3>
  <p>Your chat messages, images you attach or paste, and the AI’s replies. If you use voice, your recording is sent for transcription and is not kept by us. Spoken replies are generated from the reply text.</p>
  <h3>Project context you paste</h3>
  <p>If you paste background into a prototype’s Project context, such as a product spec, requirements, brand rules or sample data, it is saved with that prototype and sent with each request while it is switched on. It is never included in share links. Only paste what you are allowed to share with the AI providers below.</p>
  <h3>Codebase context you add</h3>
  <p>If you add codebase context for a site, such as a Markdown file your own coding AI wrote about your app’s routes, API, data model, components and rules, Wandel stores it in your browser for that site. Before it is saved, things that look like keys, tokens, passwords, connection strings, email addresses and card numbers are removed. When you send a request, only the sections related to it are sent to the AI provider, like the page description. It is not stored on our servers or included in share links. Only add what you are allowed to share with the AI providers below.</p>
  <h3>The page you are working on</h3>
  <p>Only when you send a request, Wandel sends a description of the page so the AI can understand it: visible element names, labels, text and styles, the page address, and a screenshot of the visible page. Before anything leaves your browser, form field contents, password fields, payment card fields and areas a site marks as private are left out or covered, and email addresses and things that look like keys or passwords are removed from text. Wandel does not read other tabs unless you choose an element to copy from one.</p>
  <h3>How an app’s data is shaped (optional, off by default)</h3>
  <p>If you switch on “Learn how this app works” for a site, Wandel notes the shape of the requests that site’s own pages make to its own servers, so prototypes can use the app’s real fields, statuses and rules. It runs only on sites you switch on, and only reads: it never changes, delays or blocks a request.</p>
  <ul>
   <li><strong>What is kept:</strong> the request address with ids replaced by placeholders, the names of query parameters, field names and their types (text, number, date, true or false, list), short status-style values such as “paid” or “overdue”, and error messages with any values removed.</li>
   <li><strong>What is never kept:</strong> the values in your app’s data, anything you type into forms, passwords, sign-in tokens, cookies, keys and other secrets, and requests to other companies’ services. Fields that look personal, such as names, email addresses, phone numbers, addresses and card numbers, are marked as personal and only their type is kept.</li>
   <li><strong>Where it goes:</strong> this happens inside the page, before anything leaves it. The result is stored in your browser, and the part related to a request is sent with that request to the AI provider, like the page description. It is not stored on our servers.</li>
  </ul>
  <h3>What you save and share</h3>
  <ul>
   <li><strong>Saved prototypes</strong> you choose to keep in your account: their names, the pages they run on, the changes you made and the text they contain.</li>
   <li><strong>Share links</strong> for the live app: a copy of the prototype that anyone with the link can open. Kept for 30 days, or until you revoke it.</li>
   <li><strong>Links anyone can view</strong>: a copy of the page with your prototype, with real text and images replaced by placeholders unless you turn that off. Kept for 30 days, or until you remove it.</li>
   <li><strong>Walkthrough videos</strong> you upload to share. Kept for 7 days.</li>
   <li><strong>Email addresses you share with</strong>: when you share a link by email, we send one message to each address you enter, from Wandel on your behalf, with your name and email so they can reply to you. We use the addresses only to send that message and don’t store them in our database; our email provider keeps a delivery record.</li>
  </ul>
  <h3>Code from GitHub</h3>
  <p>Only if you connect GitHub and ask Wandel to implement a prototype: we read files from the repository you choose and send them, with the prototype’s description, to OpenAI to propose changes. You review those changes before Wandel opens a draft pull request. Your GitHub access token is stored encrypted and expires after a few hours, and you can disconnect at any time.</p>
  <h3>Usage and safety records</h3>
  <p>A count of your AI edits for your monthly allowance, records of each AI request and its result so we can count usage and fix problems, short notes when an edit fails, and basic request logs. To limit abuse we keep short-lived counters, using a scrambled form of your IP address where you are not signed in.</p>
  <h3>Payments</h3>
  <p>If you upgrade, payment is handled by Stripe. We receive your plan and payment status, never your full card details.</p>

  <h3>Teams and App knowledge</h3>
  <p>If you create or join a team, we keep the team’s name, who is on it and their roles, and pending invites with the email address each was sent to. Invite emails are sent through Resend.</p>
  <p>If you are signed in and not on a team, App knowledge is on by default: Wandel makes you a private one-person team called “Just me” and learns each app you use it on, for you alone. Turn it off for an app by choosing None under App knowledge in Wandel; it then stays off for that app. On a shared team, App knowledge is off until a team owner switches it on for an app. While it is on for an app and you or your team use Wandel there, we keep for the team: each screen’s address pattern with identifiers removed (such as <code>/groups/:id</code>), the app’s design (colours, fonts, sizes, corners, shadows), the words of its controls and short headings, components a member chooses to save, and rules the team writes. When a request to the AI builds something that works, we also keep two things for the team: short notes the AI wrote about how the app behaves (for example, how it marks a selected tab), and the code of what it built, as a starting point for similar requests. Text from the page is removed from both in your browser and again on our server: quoted words, capitalised words we don’t recognise, email addresses, phone numbers and long numbers in notes, and the text inside components except short button labels. Because the notes are written by an AI, check them under App knowledge, where any member can remove them. Everything else on the page, such as names, numbers, messages and anything typed into it, is replaced with placeholder letters in your browser before anything is sent, and our server refuses anything that still looks like an email address, phone number or running text. Only members of that team can see or use it. It is added to the AI requests of team members working on that app.</p>

  <h2>What stays on your computer</h2>
  <p>Drafts of your prototypes, your chat history, your settings and chosen AI model, what Wandel has learned about how an app’s data is shaped, elements you copy between tabs and values shared between your tabs are kept in your browser’s storage for the extension. They are not sent to us unless you save, share or ask the AI about them, and they are removed when you remove Wandel.</p>

  <h2>Who else handles it</h2>
  <p>We do not sell your information or use it for advertising. We share it only with the services that run Wandel:</p>
  <ul>
   <li><strong>AI providers</strong>: OpenAI, Anthropic (Claude) and xAI (Grok) process your requests and the page details above, depending on the model you choose. OpenAI also handles voice transcription, spoken replies and checking an edit’s screenshot. Each processes this under its own API terms. Where a provider offers a setting not to store requests, we use it.</li>
   <li><strong>Clerk</strong> for sign-in, and <strong>Google</strong> if you sign in with Google.</li>
   <li><strong>GitHub</strong>, only if you connect it.</li>
   <li><strong>Railway</strong>, which hosts our server and database.</li>
   <li><strong>Resend</strong>, which delivers the emails you send when sharing a link.</li>
   <li><strong>Stripe</strong>, if you upgrade.</li>
  </ul>
  <p>We may disclose information if the law requires it, or to protect Wandel and its users from fraud or abuse.</p>

  <h2>Google user data</h2>
  <p>If you sign in with Google, we receive only your name, email address and profile picture, and use them only to sign you in. Wandel’s use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>

  <h2>How long we keep it</h2>
  <p>Account details, saved prototypes and usage records are kept while your account is open. App knowledge is kept while its team exists and the app is switched on; a removed member loses access at once. Links and videos expire as described above. When you ask us to delete your account, we delete it and the work saved in it, except where we must keep a record by law.</p>

  <h2>Your choices</h2>
  <ul>
   <li>Remove share links and videos from Wandel’s Share view at any time.</li>
   <li>Switch “Learn how this app works” off for any site, list paths it must never record, or delete everything it learned about a site, from the chat options in Wandel.</li>
   <li>Switch off or remove a prototype’s project context at any time.</li>
   <li>Leave a team, or as an owner remove members, cancel invites or delete the team, from Account in Wandel. Deleting a team deletes its App knowledge.</li>
   <li>As a team owner, use “Forget this app” in App knowledge to delete everything learned about an app at once; any member can remove saved components, rules, notes and earlier builds.</li>
   <li>Remove any codebase context file for a site at any time, from the chat options in Wandel.</li>
   <li>Ask us for a copy of your data, a correction, or deletion of your account by emailing <a href={'mailto:'+contact}>{contact}</a>.</li>
   <li>Remove the extension from Chrome to delete what it keeps on your computer.</li>
  </ul>

  <h2>Security</h2>
  <p>Information is sent over encrypted connections, sign-in is handled by Clerk, and access to stored data is limited to the people who run Wandel. No system is perfectly secure, so please don’t use Wandel on pages whose contents you are not allowed to share with the services above.</p>

  <h2>Children</h2>
  <p>Wandel is meant for people at work and is not directed at children under 16.</p>

  <h2>Changes</h2>
  <p>If we change this policy we will update the date above, and tell you in the extension when the change is significant.</p>

  <h2>Contact</h2>
  <p>Studio447 · <a href={'mailto:'+contact}>{contact}</a></p>
 </main>;
}
