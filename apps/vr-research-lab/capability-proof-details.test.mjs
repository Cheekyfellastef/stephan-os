import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCapabilityProofDetails } from './capability-proof-details.mjs';

const record=JSON.parse(readFileSync(new URL('../../VR-Research-Lab/capability-readiness.json',import.meta.url),'utf8'));
const spatial=record.capabilities.find(item=>item.id==='spatial-bridge');
const keys=['design','implementation','automatedProof','runtimeProof','operatorAcceptance'];

test('actual canonical Spatial Bridge record retains every stage status, note and evidence reference',()=>{
  const before=JSON.stringify(record);
  const view=buildCapabilityProofDetails(spatial,record,Date.parse('2026-12-24T17:00:00Z'));
  assert.deepEqual(view.stages.map(row=>row.key),keys);
  assert.equal(view.updatedAt,record.updatedAt);
  assert.equal(view.sourceHead,record.sourceHead);
  assert.equal(view.freshness,'Stale — canonical limit 336h');
  for(const row of view.stages){const canonical=spatial.stages[row.key];assert.equal(row.status,canonical.status);assert.equal(row.note,canonical.note);assert.deepEqual(row.evidence,canonical.evidence);}
  assert.equal(view.stages.find(row=>row.key==='operatorAcceptance').status,'pending');
  assert.equal(JSON.stringify(record),before);
});

test('absent or unqualified stage metadata stays explicit unknown; no proof invented',()=>{
  const view=buildCapabilityProofDetails({stages:{design:{status:'',note:null,evidence:[null,1,'','  ']} }},null);
  assert.equal(view.updatedAt,'Not available in canonical record');
  assert.match(view.freshness,/Unknown/);
  for(const row of view.stages){assert.match(row.status,/Unknown/);assert.equal(row.note,'Not available in canonical record');assert.deepEqual(row.evidence,[]);}
});

test('freshness uses only explicit canonical timestamp and bounded declared age limit',()=>{
  const time='2026-12-24T12:00:00Z',stamp=Date.parse(time), data={updatedAt:time,staleAfterHours:2};
  assert.match(buildCapabilityProofDetails(null,data,stamp+3600000).freshness,/Within recorded age limit/);
  assert.match(buildCapabilityProofDetails(null,data,stamp+7200001).freshness,/Stale/);
  assert.match(buildCapabilityProofDetails(null,data,stamp-1).freshness,/future/);
  for(const invalid of [{updatedAt:'yesterday',staleAfterHours:2},{updatedAt:'2026-02-30T12:00:00Z',staleAfterHours:2},{updatedAt:time},{updatedAt:time,staleAfterHours:-1},{updatedAt:time,staleAfterHours:Infinity}])assert.match(buildCapabilityProofDetails(null,invalid,stamp).freshness,/Unknown/);
});

test('untrusted-looking reference is passed as plain text, never turned into a link or HTML',()=>{
  const ref='javascript:alert(1)',note='<img src=x onerror=alert(1)>';
  const view=buildCapabilityProofDetails({stages:{design:{status:'pending',evidence:[ref],note}}},{});
  assert.deepEqual(view.stages[0].evidence,[ref]);assert.equal(view.stages[0].note,note);
  const source=readFileSync(new URL('./visual-knowledge-cockpit.js',import.meta.url),'utf8');
  assert.match(source,/if \(text\) node\.textContent = text/);
  assert.match(source,/stage\.evidence\.forEach\(reference=>addMeta\(details,'Evidence',reference\)\)/);
  assert.match(source,/row\.append\(el\('span', '', label\), el\('div', '', String\(value\)\)\)/);
  assert.match(source,/proof\.stages/);
});
