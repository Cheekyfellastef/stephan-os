import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps } from '../system/apps/app_discovery.js';
import { launchProject } from '../modules/command-deck/command-deck.js';
import { orderLauncherProjects, persistLauncherTileOrder, readLauncherTileOrder } from '../shared/runtime/launcherTileLayout.mjs';
import { STEPHANOS_SESSION_MEMORY_STORAGE_KEY } from '../shared/runtime/stephanosSessionMemory.mjs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const catalogue=JSON.parse(read('../apps/index.json'));
const manifest=JSON.parse(read('../apps/google-home/app.json'));
const html=read('../apps/google-home/index.html');
const css=read('../apps/google-home/workspace.css');
const previous=['stephanos-ai','flywheel','agents','mission-console','control-tower','cockpit','goal-dashboard','openclaw','stephanos','world-workspace','project-dashboard','capability-radar','vr-capability-atlas','vr-research-lab','vr-youtube','starfield-vr-reference-lab','spatial-bridge','galaxians','ideas','wealthapp','wealth-simulation-scenarios','music-tile','experimental'];

test('Google Home is appended exactly once and preserves every previous canonical registration and order',()=>{
 assert.deepEqual(catalogue,[...previous,'google-home']);
 assert.equal(manifest.name,'Google Home');assert.equal(manifest.packaging,'classic-static');assert.equal(manifest.launchStrategy,'navigate');
 assert.deepEqual(manifest.launcherBadges,['Not connected','Inventory unknown']);
 assert.equal(manifest.entry,'index.html');
});

for(const origin of ['http://127.0.0.1:4173/','https://example.invalid/stephan-os/'])test('normal launcher discovery and navigation stay same-origin at '+origin,async t=>{
 const expected=new URL('apps/google-home/index.html',origin);
 const hits=[];
 t.mock.method(globalThis,'fetch',async (input,options={})=>{
  hits.push([input,options.method||'GET']);
  if(input==='./apps/index.json') return Response.json(['google-home']);
  if(input==='./apps/google-home/app.json') return Response.json(manifest);
  if(options.method==='HEAD' && new URL(input,origin).href===expected.href)return new Response(null,{status:200});
  assert.fail('Unexpected discovery request '+input);
 });
 const {apps}=await discoverApps();const discovered=apps.filter(app=>app.id==='google-home');assert.equal(discovered.length,1);
 const app=discovered[0];assert.equal(app.name,'Google Home');assert.equal(app.launchStrategy,'navigate');assert.equal(app.disabled,false);assert.equal(app.discoveryDisabled,false);
 assert.ok(hits.some(([,method])=>method==='HEAD'));
 assert.ok(hits.every(([url])=>new URL(url,origin).origin===new URL(origin).origin));
 const oldWindow=globalThis.window;t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;});
 const assigned=[];globalThis.window={location:{href:origin,origin:new URL(origin).origin,pathname:new URL(origin).pathname,assign:value=>assigned.push(value)},document:{querySelector:()=>null}};
 launchProject(app,{workspace:{open:()=>assert.fail('expected normal standalone navigation')}},{type:'user-click'});
 assert.equal(assigned.length,1);const target=new URL(assigned[0],origin);
 assert.equal(target.origin,expected.origin);assert.equal(target.pathname,expected.pathname);
 assert.equal(target.searchParams.get('stephanosLauncherShellUrl'),new URL(origin).href);
 assert.deepEqual([...target.searchParams.keys()],['stephanosLauncherShellUrl']);
 assert.equal(new URL('../../index.html',expected.href).href,new URL('index.html',origin).href);
});

test('existing arranged tiles persist unchanged; new tile can be moved through the same order model',()=>{
 const saved=[...previous].reverse();const all=catalogue.map(id=>({id}));
 const mem=new Map([[STEPHANOS_SESSION_MEMORY_STORAGE_KEY,JSON.stringify({session:{ui:{uiLayout:{runtimeDiagnosticsVisible:true}}}})]]);
 const storage={getItem:key=>mem.get(key)??null,setItem:(key,value)=>mem.set(key,value),removeItem:key=>mem.delete(key)};
 assert.equal(persistLauncherTileOrder(saved,previous,storage).saved,true);
 const next=readLauncherTileOrder(catalogue,storage);
 assert.deepEqual(next,[...saved,'google-home']);assert.deepEqual(orderLauncherProjects(all,next).map(p=>p.id),next);
 const moved=[...saved.slice(0,2),'google-home',...saved.slice(2)];assert.equal(persistLauncherTileOrder(moved,catalogue,storage).saved,true);
 assert.deepEqual(readLauncherTileOrder(catalogue,storage),moved);
 assert.equal(JSON.parse(mem.get(STEPHANOS_SESSION_MEMORY_STORAGE_KEY)).session.ui.uiLayout.runtimeDiagnosticsVisible,true);
 assert.deepEqual(all.map(p=>p.id),catalogue);
});

test('workspace reports honest unavailable state and only explicit official outbound navigation',()=>{
 assert.match(html,/Not connected/);assert.match(html,/Device inventory unknown/);assert.match(html,/This is not a report that your home has no devices/);
 assert.match(html,/Last verified update<\/dt><dd>Not available/);assert.match(html,/Device controls<\/dt><dd>Unavailable/);
 assert.match(html,/<button[^>]+disabled[^>]+aria-describedby="connection-requirement">Configure connection — unavailable<\/button>/);
 assert.match(html,/No credentials are requested here/);assert.match(html,/No connection or background automation is running/);
 assert.match(html,/Shared AI device visibility, playback, volume, announcements and display casting are unavailable/);
 const links=[...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)];
 assert.deepEqual(links.map(link=>link[1]),['../../index.html','https://home.google.com/automations','https://home.google.com/']);
 assert.match(links[1][0],/class="action primary-action"/);
 for(const link of links.slice(1))assert.match(link[0],/target="_blank" rel="noopener noreferrer"/);
 assert.match(html,/Open Google Home Automations ↗<\/a>/);
 assert.match(html,/choose Devices in its sidebar/);
 assert.match(html,/Stephanos is not connected to your home/);
 assert.match(html,/Any sign-in and management take place on Google's website/);
 assert.match(html,/<meta name="referrer" content="no-referrer">/);
 assert.doesNotMatch(html,/<(?:script|iframe|form|input|video|audio|object|embed)\b|\b(?:on\w+|action)\s*=|rel="(?:preconnect|prefetch)"/i);
 assert.doesNotMatch(css,/@import|url\s*\(/i);
});

test('responsive layout keeps mobile controls and keyboard navigation legible',()=>{
 assert.match(html,/<meta name="viewport" content="width=device-width, initial-scale=1">/);
 assert.match(html,/<nav aria-label="Workspace navigation">/);
 assert.match(css,/repeat\(auto-fit, minmax\(min\(100%, 23rem\), 1fr\)\)/);
 assert.match(css,/@media \(max-width: 30rem\)/);
 assert.match(css,/a:focus-visible/);assert.match(css,/min-height: 2\.75rem/);
 assert.match(css,/overflow-wrap: anywhere/);assert.match(css,/\.action \{ width: 100%; \}/);
});
