import test from 'node:test';
import assert from 'node:assert/strict';
import {checkEntries,entries} from './workspace-entry-smoke.mjs';
const response=(status,text,contentType='text/html')=>new Response(text,{status,headers:{'content-type':contentType}});
test('all reachable does not imply release or live data proof',async()=>{
  const seen=[];
  const report=await checkEntries(async(url,options)=>{seen.push(url);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');return response(200,'<html>ok</html>');});
  assert.equal(seen.length,entries.length);
  assert.ok(seen.every(url=>new URL(url).origin==='http://127.0.0.1:4173'));
  assert.equal(report.allEntriesReachable,true);assert.equal(report.releaseProof,false);
  assert.ok(report.results.every(row=>row.visual==='NOT_CHECKED'&&row.liveData==='NOT_CHECKED'));
});
test('normal launcher can be reachable while all seven dist workspaces fail',async()=>{
  const report=await checkEntries(async(url)=>url.includes('/apps/stephanos/dist/')?response(503,'Stephanos UI rebuild required: SERVED_BUILD_IDENTITY_UNPROVEN','text/plain'):response(200,'<html>ok</html>'));
  assert.equal(report.allEntriesReachable,false);
  assert.equal(report.results.filter(r=>r.state==='BUILD_BLOCKED').length,7);
  assert.equal(report.results.find(r=>r.name==='Launcher').state,'ENTRY_REACHABLE');
});
test('network error, not-html and unexpected status never become reachable',async()=>{
  const report=await checkEntries(async(url)=>{if(url.endsWith('index.html')&&!url.includes('/apps/'))throw new Error('offline');return response(200,'not html','application/json');});
  assert.ok(report.results.every(r=>r.state==='ENTRY_UNAVAILABLE'));
});
