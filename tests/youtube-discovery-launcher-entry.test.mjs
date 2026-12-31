import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps } from '../system/apps/app_discovery.js';
import { launchProject } from '../modules/command-deck/command-deck.js';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest=JSON.parse(read('../apps/youtube-discovery/app.json'));
const catalogue=JSON.parse(read('../apps/index.json'));
test('normal discovery and command deck open the new tile once',async t=>{
 const ids=catalogue.filter(id=>id==='youtube-discovery');
 assert.equal(ids.length,1);
 const origin='https://example.invalid/stephan-os/';
 const entry=new URL('apps/youtube-discovery/index.html',origin);
 const probed=[];
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
   if(input==='./apps/index.json')return Response.json(ids);
   if(input==='./apps/youtube-discovery/app.json')return Response.json(manifest);
   if(options.method==='HEAD'&& new URL(input,origin).href===entry.href){probed.push(input);return new Response(null,{status:200});}
   assert.fail('unexpected discovery request: '+input);
 });
 const {apps}=await discoverApps();
 const [app]=apps.filter(candidate=>candidate.id==='youtube-discovery');
 assert.equal(app.name,'YouTube Discovery');assert.equal(app.launchStrategy,'navigate');assert.equal(app.disabled,false);assert.ok(probed.length);
 const oldWindow=globalThis.window;
 t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow});
 const assigned=[];
 globalThis.window={location:{href:origin,origin:new URL(origin).origin,pathname:'/stephan-os/',assign:value=>assigned.push(value)},document:{querySelector:()=>null}};
 launchProject(app,{workspace:{open:()=>assert.fail('expected standalone navigation')}},{type:'user-click'});
 assert.equal(assigned.length,1);assert.equal(new URL(assigned[0]).pathname,entry.pathname);
});
