const free=process.argv.includes('--free');
// The former --assistant entry point now builds the same regular extension.
const out=process.argv.find(arg=>arg.startsWith('--out='))?.slice(6)||(free?'dist-free':'dist');
import {loadEnvFile} from 'node:process';
try{if(!free)loadEnvFile('.env');}catch(e){if(e.code!=='ENOENT')throw e;}
import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, cp } from 'node:fs/promises';
const publicConfig={CLERK_KEY:process.env.VITE_CLERK_PUBLISHABLE_KEY||process.env.CLERK_PUBLISHABLE_KEY||'',CLERK_SYNC_HOST:process.env.CLERK_SYNC_HOST||'http://127.0.0.1',APP_ORIGIN:process.env.WANDEL_APP_ORIGIN||'http://127.0.0.1:5174',API_ORIGIN:process.env.WANDEL_API_ORIGIN||'http://127.0.0.1:4320'};
const defines=Object.fromEntries(Object.entries(publicConfig).map(([key,value])=>['process.env.WANDEL_PUBLIC_'+key,JSON.stringify(value)]));
defines.WANDEL_FREE=JSON.stringify(free);
defines['process.env.WANDEL_LOCAL_DEV']=JSON.stringify(String(/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(publicConfig.API_ORIGIN||'')));
// A Chrome Web Store upload: the store assigns the extension ID, so the fixed ID key stays out.
const store=process.argv.includes('--store');
// Connecting GitHub is switched on per build, and never in a store build yet.
defines['process.env.WANDEL_GITHUB']=JSON.stringify(!store&&process.env.WANDEL_GITHUB==='true'?'true':'');
defines['process.env.NODE_ENV']='"production"';
// A tester build with code mode on by default (the AI writes one component and its checks). Never in a store build.
defines['process.env.WANDEL_CODE_DEFAULT']=JSON.stringify(!store&&process.env.WANDEL_CODE_DEFAULT==='true'?'true':'');
await mkdir(out,{recursive:true});
await Promise.all([
  build({entryPoints:[free?'extension/background/free.ts':'extension/background/index.ts'],outfile:out+'/background.js',bundle:true,format:'esm',target:'chrome116',minifySyntax:true,define:defines}),
  build({entryPoints:['extension/content/index.ts'],outfile:out+'/content.js',bundle:true,format:'iife',target:'chrome116',minifySyntax:true,define:defines}),
  // Injected into the page's own world, only on domains where app-map capture is on.
  build({entryPoints:['extension/appmap/inject.ts'],outfile:out+'/appmap.js',bundle:true,format:'iife',target:'chrome116',minify:true,define:defines}),
  build({entryPoints:[free?'extension/sidepanel/free.tsx':'extension/sidepanel/index.tsx'],outfile:out+'/sidepanel.js',bundle:true,format:'esm',target:'chrome116',minify:true,define:defines})
]);
await build({entryPoints:[free?'extension/recording/free.tsx':'extension/recording/index.tsx'],outfile:out+'/recorder.js',bundle:true,format:'esm',target:'chrome116',minify:true,define:defines});
if(!free){
 await build({entryPoints:['extension/assistant/microphone.ts'],outfile:out+'/microphone.js',bundle:true,format:'esm',target:'chrome116'});
 await writeFile(out+'/microphone.html','<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wandel microphone setup</title><link rel="stylesheet" href="sidepanel.css"></head><body><main class="dx-app dx-main"><h1>Enable your microphone</h1><p>Wandel needs microphone access for spoken instructions. Setup briefly opens the microphone, then releases it. Nothing is recorded or sent.</p><button id="allow" class="dx-primary">Allow microphone</button><p id="status" role="status"></p><button id="return" class="dx-primary" hidden>Return to Wandel</button><button id="settings" class="dx-secondary">Open Chrome permission settings</button><p>Your application stays connected while this setup window is open.</p></main><script type="module" src="microphone.js"></script></body></html>');
}
await cp('public/brand',out+'/brand',{recursive:true});
const {readFile}=await import('node:fs/promises');
const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'));
if(!free&&!manifest.permissions.includes('cookies'))manifest.permissions.push('cookies');
const origins=new Set([publicConfig.API_ORIGIN]);
// A build for the live server is useless without sign-in, so it fails here rather than reaching someone as a broken zip.
if(!free&&/^https:/.test(process.env.WANDEL_API_ORIGIN||'')&&!publicConfig.CLERK_KEY)throw new Error('This build targets a live server but has no Clerk publishable key. Set VITE_CLERK_PUBLISHABLE_KEY.');
if(!free&&publicConfig.CLERK_KEY){const host=Buffer.from(publicConfig.CLERK_KEY.split('_').slice(2).join('_'),'base64').toString().replace(/\$$/,'');if(!/^[a-z0-9.-]+$/.test(host))throw new Error('Invalid Clerk publishable key');origins.add('https://'+host);}
if(free){manifest.name='Wandel — Local Workflow Prototyper';manifest.version='0.2.1';delete manifest.content_scripts;delete manifest.host_permissions;manifest.content_security_policy.extension_pages="script-src 'self'; object-src 'none'; connect-src 'none'";}else{
 // A released build talks only to its own server, never to anything on the user's computer.
 if(!/^http:\/\/(127\.0\.0\.1|localhost)/.test(publicConfig.API_ORIGIN||''))manifest.content_security_policy.extension_pages=manifest.content_security_policy.extension_pages.replace(/ http:\/\/127\.0\.0\.1:\d+/g,'');
 manifest.content_security_policy.extension_pages+=' '+[...origins].join(' ');
}
if(!free)manifest.externally_connectable={matches:[new URL(publicConfig.APP_ORIGIN).origin+'/*']};
if(!free&&!store&&process.env.WANDEL_EXTENSION_KEY)manifest.key=process.env.WANDEL_EXTENSION_KEY;
await writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2));
await writeFile(out+'/sidepanel.html','<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wandel</title><link rel="stylesheet" href="sidepanel.css"></head><body><div id="root"></div><script type="module" src="sidepanel.js"></script></body></html>');
await writeFile(out+'/recorder.html','<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wandel walkthrough studio</title><link rel="stylesheet" href="recorder.css"></head><body><div id="root"></div><script type="module" src="recorder.js"></script></body></html>');
console.log(`Unpacked ${free?'local-only ':''}extension ready in ${out}/`);
