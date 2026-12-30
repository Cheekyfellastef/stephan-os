import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const worker=new URL('../service-worker.js',import.meta.url),base='https://fixture.invalid/apps/spatial-bridge/';
const modules=['living-deck-expanded-dome-preview.mjs','living-deck-geometry-prototype.mjs','living-deck-freight-shaft-prototype.mjs','living-deck-world-v1.mjs','living-deck-side-aperture-prototype.mjs','living-deck-support-prototype.mjs','living-deck-swept-body-prototype.mjs','spatial-virtual-printer-bay-shell.mjs','spatial-virtual-printer-placed-v1.mjs'];
const companionModules=['companion-static-geometry-v1.mjs', 'tools/companion-offline-preview/holodeck-companions-3d-v1.mjs', 'tools/companion-offline-preview/model-admission.mjs', 'tools/companion-offline-preview/glb-loader-v1.mjs', 'tools/companion-offline-preview/lobster-room-geometry.mjs', 'tools/companion-offline-preview/lobster-sample-adapter.mjs', 'tools/companion-offline-preview/lobster-clip-selector.mjs'];
const freightModules=['living-deck-closed-freight-demo-v1.mjs','tools/freight-lift-offline-preview/model.mjs'];
const script=fs.readFileSync(worker,'utf8');
const maps=new Map([['stephanos-spatial-workspace-v1-preview-camera-v30',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v31',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v32',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v33',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v34',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v35',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v36',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v37',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v38',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v39',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v40',new Map()],['unrelated-cache',new Map()]]), handlers={};
let offline=false,missing=null,forcePrivate=false,skip=0,claims=0;
const path=x=>new URL(x?.url??x,base).href;
const cacheFor=name=>{
 if(!maps.has(name))maps.set(name,new Map());
 const cache=maps.get(name);
 return {async addAll(items){const staged=items.map(url=>{if(url===missing)throw new Error('required module missing');return [path(url),new Response(path(url))];});for(const [k,v] of staged)cache.set(k,v);},
   async add(x){if(x===missing)throw new Error('optional asset missing');cache.set(path(x),new Response(path(x)));}, async put(x,r){cache.set(path(x),r);},async match(x){return cache.get(path(x))?.clone();}};
};
const sandbox={URL,Response,caches:{open:async n=>cacheFor(n),keys:async()=>[...maps.keys()],delete:async n=>maps.delete(n)},
 self:{location:new URL(base+'service-worker.js'),addEventListener:(n,h)=>handlers[n]=h,skipWaiting:()=>{skip++;},clients:{claim:()=>{claims++;}}},
 fetch:async req=>{if(offline)throw Error('offline');return new Response(forcePrivate?'SENSITIVE_NO_STORE':'WARM:'+path(req),{headers:forcePrivate?{'cache-control':'private, no-store'}:{}});}};
vm.runInNewContext(script,sandbox);
assert.match(script,/preview-camera-v41/);
const lifecycle=async name=>{let p;handlers[name]({waitUntil(x){p=x;}});await p;};
for(const key of [...[...modules,...companionModules,...freightModules].map(name=>'./'+name),'./holodeck-room-v1.mjs','./quest-entry.html','./holodeck-baseline-v0.mjs','./gate-exterior-owner.mjs','./gate-exterior-batch.mjs','./oneill-pass-plan.mjs','./procedural-oneill.mjs']){missing=key;await assert.rejects(lifecycle('install'),/required module missing/);}
assert.equal(skip,0);assert.ok(maps.has('stephanos-spatial-workspace-v1-preview-camera-v30')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v31')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v32')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v33')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v34')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v35')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v36')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v37')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v38')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v39')&&maps.has('stephanos-spatial-workspace-v1-preview-camera-v40'));
missing='./gate-local-sound-pilot.mjs';await lifecycle('install');assert.equal(skip,1);assert.equal(maps.get('stephanos-spatial-workspace-v1-preview-camera-v41').has(path(missing)),false);assert.ok(maps.get('stephanos-spatial-workspace-v1-preview-camera-v41').has(path('./holodeck-room-v1.mjs')));
missing=null;await lifecycle('install');assert.equal(skip,2);await lifecycle('activate');assert.equal(claims,1);
assert.ok(!maps.has('stephanos-spatial-workspace-v1-preview-camera-v30')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v31')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v32')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v33')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v34')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v35')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v36')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v37')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v38')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v39')&&!maps.has('stephanos-spatial-workspace-v1-preview-camera-v40')&&maps.has('unrelated-cache'));
const newName=[...maps.keys()].find(x=>x==='stephanos-spatial-workspace-v1-preview-camera-v41');
function intercepted(url,opts={}){
 let response;const pending=[];
 handlers.fetch({request:new Request(path(url),opts),respondWith(p){response=p;},waitUntil(p){pending.push(p);}});
 return {response,pending};
}
async function response(url){const {response,pending}=intercepted(url);assert.ok(response);const r=await response;await Promise.all(pending);return r.text();}
const source=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
for(const n of modules)assert.ok(source(n).length>100);
const refs=new Set(['living-dome-preview-entry.mjs','living-deck-world-v1.mjs','companion-static-geometry-v1.mjs','living-deck-closed-freight-demo-v1.mjs']),visited=new Set();
for(const n of refs){visited.add(n);for(const m of source(n).matchAll(/^import\s+.*?from\s+['"]\.\/([^'"]+)['"]/gm))refs.add(new URL(m[1],base+n).pathname.slice('/apps/spatial-bridge/'.length));}
for(const n of [...modules,...companionModules,...freightModules])assert.ok(visited.has(n));
offline=true;
for(const n of ['index.html','living-dome-preview.html','gate-local-sound-pilot.mjs',...refs])assert.equal(await response(n),path(n));
offline=false;
for(const n of ['index.html','living-dome-preview.html','living-dome-preview-entry.mjs','gate-local-sound-pilot.mjs',...modules,...companionModules,...freightModules])assert.equal(await response(n),'WARM:'+path(n));
forcePrivate=true;assert.equal(await response(modules[0]),'SENSITIVE_NO_STORE');forcePrivate=false;
offline=true;
for(const n of ['index.html','living-dome-preview.html','living-dome-preview-entry.mjs','gate-local-sound-pilot.mjs',...modules,...companionModules,...freightModules])assert.equal(await response(n),'WARM:'+path(n));
for(const [url,options] of [
 ['holodeck-room-v1.mjs?private=1',{}],['holodeck-room-v1.mjs',{headers:{authorization:'Bearer fixture'}}],
 ['holodeck-room-v1.mjs',{cache:'no-store'}],['holodeck-room-v1.mjs',{method:'POST'}],
 ['tools/companion-offline-preview/preview-entry.mjs',{}],['tools/freight-lift-offline-preview/preview.mjs',{}],['tools/companion-offline-preview/private.glb',{}],['private.glb',{}],['/api/session',{}],['http://localhost:4180/frame',{}],['https://other.invalid/apps/spatial-bridge/holodeck-room-v1.mjs',{}]])assert.equal(intercepted(url,options).response,undefined);
assert.ok(!Array.from(maps.get(newName).keys()).some(n=>(n.includes('/tools/')&&![...companionModules,...freightModules].some(m=>path(m)===n))||n.includes('/api/')||n.endsWith('.glb')));
console.log(JSON.stringify({entryAndStaticImports:visited.size+3,gateAudioOptionalAndWarmCachePreserved:true,addedModules:modules.length,oldCacheKeptOnMissingCore:true,normalWarmOffline:true,privateNoStoreNotCached:true,noPrivateCapture:true,scope:'VM worker lifecycle/request fixtures only; no actual installed browser Service Worker or live update'}));
