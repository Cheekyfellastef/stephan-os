import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const worker=new URL('../service-worker.js',import.meta.url),base='https://fixture.invalid/apps/spatial-bridge/';
const modules=['manufacturing-deck-world-v1.mjs','living-deck-expanded-dome-preview.mjs','living-deck-geometry-prototype.mjs','living-deck-freight-shaft-prototype.mjs','living-deck-world-v1.mjs','living-deck-side-aperture-prototype.mjs','living-deck-support-prototype.mjs','living-deck-swept-body-prototype.mjs','spatial-virtual-printer-bay-shell.mjs','spatial-virtual-printer-placed-v1.mjs'];
const companionModules=['companion-static-geometry-v1.mjs', 'tools/companion-offline-preview/holodeck-companions-3d-v1.mjs', 'tools/companion-offline-preview/model-admission.mjs', 'tools/companion-offline-preview/glb-loader-v1.mjs', 'tools/companion-offline-preview/lobster-room-geometry.mjs', 'tools/companion-offline-preview/lobster-sample-adapter.mjs', 'tools/companion-offline-preview/lobster-clip-selector.mjs'];
const freightModules=['living-deck-closed-freight-demo-v1.mjs','tools/freight-lift-offline-preview/model.mjs'];
const script=fs.readFileSync(worker,'utf8');
const maps=new Map([['stephanos-spatial-workspace-v1-preview-camera-v30',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v31',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v32',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v33',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v34',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v35',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v36',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v37',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v38',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v39',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v40',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v41',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v42',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v43',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v44',new Map()],['stephanos-spatial-workspace-v1-preview-camera-v45',new Map()],['unrelated-cache',new Map()]]), handlers={};
let offline=false,missing=null,forcePrivate=false,forceHttpStatus=200,skip=0,claims=0;
const path=x=>new URL(x?.url??x,base).href;
const cacheFor=name=>{
 if(!maps.has(name))maps.set(name,new Map());
 const cache=maps.get(name);
 return {async addAll(items){const staged=items.map(url=>{if(url===missing)throw new Error('required module missing');return [path(url),new Response(path(url))];});for(const [k,v] of staged)cache.set(k,v);},
   async add(x){if(x===missing)throw new Error('optional asset missing');cache.set(path(x),new Response(path(x)));}, async put(x,r){cache.set(path(x),r);},async match(x){return cache.get(path(x))?.clone();}};
};
const sandbox={URL,Response,caches:{open:async n=>cacheFor(n),keys:async()=>[...maps.keys()],delete:async n=>maps.delete(n)},
 self:{location:new URL(base+'service-worker.js'),addEventListener:(n,h)=>handlers[n]=h,skipWaiting:()=>{skip++;},clients:{claim:()=>{claims++;}}},
 fetch:async req=>{if(offline)throw Error('offline');return new Response(forcePrivate?'SENSITIVE_NO_STORE':'WARM:'+path(req),{status:forceHttpStatus,headers:forcePrivate?{'cache-control':'private, no-store'}:{}});}};
vm.runInNewContext(script,sandbox);
assert.match(script,/preview-camera-v46/);
const lifecycle=async name=>{let p;handlers[name]({waitUntil(x){p=x;}});await p;};
const retainedEpochs=Array.from({length:16},(_,i)=>'stephanos-spatial-workspace-v1-preview-camera-v'+(i+30));
const v45=retainedEpochs.at(-1);
const previous=maps.get(v45);previous.set(path('./quest-entry.html'),new Response('PREVIOUS_COHERENT_SHELL'));
const predecessors=new Map(maps);maps.clear();
missing='./quest-entry.html';await assert.rejects(lifecycle('install'),/required module missing/);
assert.equal(skip,0);assert.equal(claims,0);assert.equal(maps.get('stephanos-spatial-workspace-v1-preview-camera-v46').size,0);
maps.clear();for(const [n,cache] of predecessors)maps.set(n,cache);
for(const key of [...[...modules,...companionModules,...freightModules].map(name=>'./'+name),'./holodeck-room-v1.mjs','./quest-entry.html','./holodeck-baseline-v0.mjs','./gate-exterior-owner.mjs','./gate-exterior-batch.mjs','./oneill-pass-plan.mjs','./procedural-oneill.mjs']){missing=key;await assert.rejects(lifecycle('install'),/required module missing/);assert.ok(retainedEpochs.every(name=>maps.has(name)));assert.equal(skip,0);assert.equal(claims,0);}
assert.equal(skip,0);assert.ok(retainedEpochs.every(name=>maps.has(name)));assert.equal(await previous.get(path('./quest-entry.html')).clone().text(),'PREVIOUS_COHERENT_SHELL');assert.equal(maps.get('stephanos-spatial-workspace-v1-preview-camera-v46').size,0);
missing='./gate-local-sound-pilot.mjs';await lifecycle('install');assert.equal(skip,1);assert.equal(maps.get('stephanos-spatial-workspace-v1-preview-camera-v46').has(path(missing)),false);assert.ok(maps.get('stephanos-spatial-workspace-v1-preview-camera-v46').has(path('./holodeck-room-v1.mjs')));
missing=null;await lifecycle('install');assert.equal(skip,2);await lifecycle('activate');assert.equal(claims,1);
assert.ok(retainedEpochs.every(name=>!maps.has(name))&&maps.has('unrelated-cache'));
const newName=[...maps.keys()].find(x=>x==='stephanos-spatial-workspace-v1-preview-camera-v46');
function intercepted(url,opts={},mode=null){
 let response;const pending=[];
 const request=new Request(path(url),opts);if(mode)Object.defineProperty(request,'mode',{value:mode});
 handlers.fetch({request,respondWith(p){response=p;},waitUntil(p){pending.push(p);}});
 return {response,pending};
}
async function response(url){const {response,pending}=intercepted(url);assert.ok(response);const r=await response;await Promise.all(pending);return r.text();}
const source=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
for(const n of modules)assert.ok(source(n).length>100);
const refs=new Set(['manufacturing-deck-world-v1.mjs','living-dome-preview-entry.mjs','living-deck-world-v1.mjs','companion-static-geometry-v1.mjs','living-deck-closed-freight-demo-v1.mjs']),visited=new Set();
for(const n of refs){visited.add(n);for(const m of source(n).matchAll(/^import\s+.*?from\s+['"]\.\/([^'"]+)['"]/gm))refs.add(new URL(m[1],base+n).pathname.slice('/apps/spatial-bridge/'.length));}
for(const n of [...modules,...companionModules,...freightModules])assert.ok(visited.has(n));
offline=true;
for(const n of ['index.html','living-dome-preview.html','gate-local-sound-pilot.mjs',...refs])assert.equal(await response(n),path(n));
offline=false;
for(const n of ['index.html','living-dome-preview.html','living-dome-preview-entry.mjs',...modules,...companionModules,...freightModules])assert.equal(await response(n),path(n));
assert.equal(await response('gate-local-sound-pilot.mjs'),'WARM:'+path('gate-local-sound-pilot.mjs'));
forcePrivate=true;assert.equal(await response(modules[0]),'SENSITIVE_NO_STORE');forcePrivate=false;
offline=true;
for(const n of ['index.html','living-dome-preview.html','living-dome-preview-entry.mjs',...modules,...companionModules,...freightModules])assert.equal(await response(n),path(n));
assert.equal(await response('gate-local-sound-pilot.mjs'),'WARM:'+path('gate-local-sound-pilot.mjs'));
for(const [url,options] of [
 ['holodeck-room-v1.mjs?private=1',{}],['holodeck-room-v1.mjs',{headers:{authorization:'Bearer fixture'}}],
 ['holodeck-room-v1.mjs',{cache:'no-store'}],['holodeck-room-v1.mjs',{method:'POST'}],['holodeck-room-v1.mjs',{method:'HEAD'}],
 ['tools/companion-offline-preview/preview-entry.mjs',{}],['tools/freight-lift-offline-preview/preview.mjs',{}],['tools/companion-offline-preview/private.glb',{}],['private.glb',{}],['/api/session',{}],['http://localhost:4180/frame',{}],['https://other.invalid/apps/spatial-bridge/holodeck-room-v1.mjs',{}]])assert.equal(intercepted(url,options).response,undefined);
offline=false;
const hint='?stephanosLauncherShellUrl='+encodeURIComponent(new URL('../../',base).href);
const normalEntry='quest-entry.html'+hint;
for(const [url,opts,mode] of [
 [normalEntry,{},null],[normalEntry,{cache:'no-store'},'navigate'],[normalEntry,{headers:{authorization:'Bearer fixture'}},'navigate'],
 [normalEntry,{method:'HEAD'},'navigate'],[normalEntry,{method:'POST'},'navigate'],
 [normalEntry+'&',{},'navigate'],[normalEntry.replace('stephanosLauncherShellUrl','%73tephanosLauncherShellUrl'),{},'navigate'],
 [normalEntry.replace('%3A','%3a'),{},'navigate'],[normalEntry+'&private=1',{},'navigate'],[normalEntry+'&stephanosLauncherShellUrl='+encodeURIComponent(new URL('../../',base).href),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent('https://other.invalid/'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent(new URL('../',base).href),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent(new URL('../../',base).href+'?private=1'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent(new URL('../../',base).href+'#private'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent('https://user:pass@fixture.invalid/'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent('https://fixture.invalid:444/'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent(encodeURIComponent(new URL('../../',base).href)),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent('https://fixture.invalid/%2f'),{},'navigate'],
 ['quest-entry.html?stephanosLauncherShellUrl='+encodeURIComponent('https://fixture.invalid/index.html/'),{},'navigate'],
 ['quest-entry.html?private=1',{},'navigate'],['holodeck-room-v1.mjs'+hint,{},'navigate'],['index.html'+hint,{},'navigate']])
 assert.equal(intercepted(url,opts,mode).response,undefined);
const publicEntry=intercepted(normalEntry,{},'navigate');
assert.equal(await (await publicEntry.response).text(),path('quest-entry.html'));assert.equal(publicEntry.pending.length,0);
forcePrivate=true;assert.equal(await (await intercepted(normalEntry,{},'navigate').response).text(),'SENSITIVE_NO_STORE');forcePrivate=false;
forceHttpStatus=404;assert.equal((await intercepted(normalEntry,{},'navigate').response).status,404);forceHttpStatus=200;
offline=true;assert.equal(await (await intercepted(normalEntry,{},'navigate').response).text(),path('quest-entry.html'));offline=false;
assert.equal(maps.get(newName).has(path(normalEntry)),false);
assert.ok([...maps.get(newName).keys()].every(key=>!new URL(key).search));
for(const n of [modules[0],'gate-local-sound-pilot.mjs']) { forceHttpStatus=404;const e=intercepted(n);assert.equal((await e.response).status,404);assert.equal(e.pending.length,0); } forceHttpStatus=200;
const active=maps.get(newName);active.delete(path(modules[0]));
const broken=intercepted(modules[0]);assert.equal((await broken.response).type,'error');assert.equal(broken.pending.length,0);assert.equal(active.has(path(modules[0])),false);
assert.ok(!Array.from(maps.get(newName).keys()).some(n=>(n.includes('/tools/')&&![...companionModules,...freightModules].some(m=>path(m)===n))||n.includes('/api/')||n.endsWith('.glb')));
console.log(JSON.stringify({entryAndStaticImports:visited.size+3,gateAudioOptionalAndWarmCachePreserved:true,addedModules:modules.length,oldCacheKeptOnMissingCore:true,normalWarmOffline:true,requiredGenerationImmutable:true,requiredMissingCacheFailsClosed:true,explicitHttpErrorsPreserved:true,publicLauncherNavigationCoherent:true,queryHintsNeverCached:true,privateNoStoreNotCached:true,noPrivateCapture:true,scope:'VM worker lifecycle/request fixtures only; no actual installed browser Service Worker or live update'}));
