import '../../tests/fixtures/spatial-standing-reference-normal-entry.mock.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { generateStandingReferenceGeometryV1 } from './spatialWorldFoundryStandingReferenceMeshV1.mjs';
import { createStandingReferenceRendererBatchDraftV1 } from './spatialStandingReferenceRendererBatchDraftV1.mjs';
const hashes={male:'sha256:521751a610415f5d95efb9f4dba5d8e51131f8b2c9e138ad3717e47fc5e9ba3a',
 female:'sha256:df75338a8bf86ba47cf78ccd2cccf985f58197ee474a2cfff45c80e747a7396d'};
const fieldStrides={solidPositions:3,solidColors:3,normals:3,emissions:1,texCoords:2};
test('original exact geometry maps to existing renderer five-array shape without translation or authority',()=>{
 for(const profile of ['male','female']){
  const m=generateStandingReferenceGeometryV1(profile),d=createStandingReferenceRendererBatchDraftV1(profile);
  assert.equal(d.status,'DRAFT_RENDERER_BATCH_ONLY');assert.equal(d.identity.sourceMeshHash,hashes[profile]);
  assert.equal(d.identity.sourceDescriptorHash,m.descriptorHash);assert.equal(d.identity.vertexCount,7128);
  assert.equal(d.identity.coordinateSpace,'UNPLACED_MODEL_LOCAL_METRES');
  const b=d.batch,positions=b.solidPositions,normals=b.normals;
  assert.deepEqual(positions,m.solidPositions);assert.deepEqual(normals,m.solidNormals);
  assert.deepEqual(Object.keys(b),Object.keys(fieldStrides));
  for(const [name,stride] of Object.entries(fieldStrides)){const x=b[name];assert.ok(x instanceof Float32Array);assert.equal(x.length,7128*stride);assert.ok(x.every(Number.isFinite));}
  assert.ok(b.emissions.every(v=>v===0));assert.ok(b.texCoords.every(v=>v===0));
  assert.ok(b.solidColors.every(v=>v===Math.fround(.62)));
  let low=Infinity,high=-Infinity;for(let i=1;i<positions.length;i+=3){low=Math.min(low,positions[i]);high=Math.max(high,positions[i]);}
  assert.equal(low,0);assert.ok(Math.abs(high-d.identity.nominalHeightMetres)<1e-6);
  assert.ok(Object.values(d.authority).every(v=>v===false));
 }
});
test('batch digest exact little-endian payload, defensive copies, deterministic identity',()=>{
 for(const profile of ['male','female']){
  const d=createStandingReferenceRendererBatchDraftV1(profile);
  const bytes=[Buffer.from(JSON.stringify(d.identity)+'\n','utf8')];
  for(const {key} of d.identity.fields){
   const arr=d.batch[key],b=Buffer.alloc(arr.length*4);
   for(let i=0;i<arr.length;i++)b.writeFloatLE(arr[i],i*4);
   bytes.push(b);const original=arr[0];arr[0]=999;assert.equal(d.batch[key][0],original);
  }
  const exact='sha256:'+createHash('sha256').update(Buffer.concat(bytes)).digest('hex');
  assert.equal(d.batchHash,exact);assert.equal(createStandingReferenceRendererBatchDraftV1(profile).batchHash,exact);
  assert.ok(Object.isFrozen(d.identity));assert.ok(Object.isFrozen(d.batch));
 }
});
test('no caller dimensions or arbitrary identity accepted, active profile trap never invoked',()=>{
 let traps=0;const proxy=new Proxy({},{get(){traps++;throw Error('must not invoke')},ownKeys(){traps++;return []}});
 for(const profile of [null,{},['male'],'unknown',proxy])assert.throws(()=>createStandingReferenceRendererBatchDraftV1(profile),/UNKNOWN_REFERENCE_PROFILE/);
 assert.equal(traps,0);
});
