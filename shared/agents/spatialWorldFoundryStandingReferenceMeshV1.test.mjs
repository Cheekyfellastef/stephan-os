import test from 'node:test';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStandingReferenceDescriptorV1,generateStandingReferenceGeometryV1,createStandingReferenceFoundryAssetDraftV1} from './spatialWorldFoundryStandingReferenceMeshV1.mjs';
import {validateSpatialPrimitiveSpec} from './spatialWorldFoundryPrimitivePreviewV1.mjs';
import {validateSpatialAssetRecord} from './spatialWorldFoundryContractsV1.mjs';
import {canonicalSpatialAssetContentAddress} from './spatialWorldFoundryAssetRegistryV1.mjs';
import {planSpatialFoundryValidation} from './spatialWorldFoundryValidatorFrameworkV1.mjs';
const testSub=(a,b)=>a.map((x,i)=>x-b[i]),testCross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],testDot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const bounds=(a,first=0,count=a.length/3)=>{let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=first*3;i<(first+count)*3;i++) {let k=i%3;lo[k]=Math.min(lo[k],a[i]);hi[k]=Math.max(hi[k],a[i])}return [lo,hi]};
const close=(a,b)=>assert.ok(Math.abs(a-b)<2e-6, a+' != '+b);
for(const [name,h] of [['male',1.75],['female',1.63]])test(name+' metric bounds, exact incumbent primitive schema and grounded box soles',()=>{
 const m=generateStandingReferenceGeometryV1(name),d=m.descriptor;
 assert.equal(d.nominalHeightMetres,h);assert.equal(d.lengthUnit,'metre');assert.equal(d.parts.length,16);
 assert.equal(new Set(d.parts.map(p=>p.partId)).size,16);
 for(const p of d.parts)assert.equal(validateSpatialPrimitiveSpec(p.primitive).valid,true);
 const [lo,hi]=bounds(m.solidPositions);close(lo[1],0);close(hi[1],h);
 for(const r of m.ranges.filter(r=>r.partId.endsWith('.foot'))){const [footLo,footHi]=bounds(m.solidPositions,r.first,r.count);close(footLo[1],0);assert.ok(footHi[0]-footLo[0]>.1);assert.ok(footHi[2]-footLo[2]>.2);}
 assert.equal(m.authority.registryMutationAllowed,false);assert.equal(m.authority.liveWorldMutationAllowed,false);assert.equal(d.populationStatisticClaim,false);
});
test('independent male/female dimensions rather than uniform body scaling',()=>{
 const a=createStandingReferenceDescriptorV1('male').descriptor,b=createStandingReferenceDescriptorV1('female').descriptor;
 const p=d=>Object.fromEntries(d.parts.map(x=>[x.partId.split('.').at(-1),x.primitive.dimensions]));
 assert.notEqual(p(a).chest.x/p(b).chest.x,a.nominalHeightMetres/b.nominalHeightMetres);
 assert.ok(p(b).pelvis.x>p(a).pelvis.x);
 assert.notEqual(a.descriptorId,b.descriptorId);
});
test('fresh deterministic geometry and descriptor/canonical hashes; no mutable cache alias',()=>{
 for(const p of ['male','female']) {const a=generateStandingReferenceGeometryV1(p),b=generateStandingReferenceGeometryV1(p);
 assert.equal(a.descriptorHash,b.descriptorHash);assert.equal(a.meshHash,b.meshHash);assert.deepEqual(a.solidPositions,b.solidPositions);assert.deepEqual(a.solidNormals,b.solidNormals);
 const escaped=a.solidPositions;escaped[0]=999;assert.notEqual(escaped[0],a.solidPositions[0]);assert.deepEqual(a.solidPositions,b.solidPositions);assert.throws(()=>a.descriptor.parts[0].primitive.dimensions.x=5,TypeError);
 assert.equal(generateStandingReferenceGeometryV1(p).meshHash,b.meshHash);}
});
test('finite triangles, stable part ranges, unit normals, no degenerate or inward triangle',()=>{
 for(const p of ['male','female']){const m=generateStandingReferenceGeometryV1(p);assert.equal(m.vertexCount,7128);
 const positions=m.solidPositions,normals=m.solidNormals;assert.ok(positions.every(Number.isFinite));assert.ok(normals.every(Number.isFinite));assert.equal(positions.length,normals.length);
 let first=0;for(let i=0;i<m.ranges.length;i++){const r=m.ranges[i],c=m.descriptor.parts[i].primitive.transform.position;assert.equal(r.first,first);first+=r.count;
 for(let k=r.first*3;k<(r.first+r.count)*3;k+=9){const a=Array.from(positions.slice(k,k+3)),b=Array.from(positions.slice(k+3,k+6)),d=Array.from(positions.slice(k+6,k+9));const n=testCross(testSub(b,a),testSub(d,a)),normal=Array.from(normals.slice(k,k+3));assert.ok(Math.hypot(...n)>1e-9);close(Math.hypot(...normal),1);assert.ok(testDot(n,normal)>0);assert.ok(testDot(n,testSub(a.map((v,j)=>(v+b[j]+d[j])/3),c))>0);}}
 assert.equal(first,m.vertexCount);}
});
test('adjacent body segment metric envelopes overlap by design, not a collision certificate',()=>{
 for(const p of ['male','female']){const m=generateStandingReferenceGeometryV1(p),r=Object.fromEntries(m.ranges.map(x=>[x.partId.split('v1.')[1],x]));const B=k=>bounds(m.solidPositions,r[k].first,r[k].count);
 const overlap=(x,y)=>{let a=B(x),b=B(y);assert.ok(a[0].every((v,i)=>v<b[1][i]&&b[0][i]<a[1][i]),x+' '+y)};
 overlap('head','neck');overlap('neck','chest');overlap('chest','pelvis');
 for(const side of ['left','right']){overlap('chest',side+'.upper-arm');overlap(side+'.upper-arm',side+'.forearm');overlap(side+'.forearm',side+'.hand');overlap('pelvis',side+'.thigh');overlap(side+'.thigh',side+'.calf');overlap(side+'.calf',side+'.foot');}}
});
test('unknown profile refused; caller cannot supply dimensions or placement',()=>{assert.throws(()=>createStandingReferenceDescriptorV1('custom'),/UNKNOWN_REFERENCE_PROFILE/);assert.throws(()=>createStandingReferenceDescriptorV1({profileId:'male',height:2}),/UNKNOWN_REFERENCE_PROFILE/);assert.throws(()=>createStandingReferenceDescriptorV1(['male']),/UNKNOWN_REFERENCE_PROFILE/)});

// Controlled, original M5 validator file fixture; no actual order or asset admission.
function buildOrder(overrides = {}) {
  return {
    schemaVersion: 'stephanos.spatial-build-order.v1',
    spatialBuildOrderId: 'build-order-a',
    intentId: 'intent-a',
    missionId: 'mission-a',
    planetId: 'planet-a',
    regionId: 'region-a',
    objectIds: [],
    operatorRequest: 'Create one bounded primitive candidate.',
    interpretationSummary: 'One previewable test asset only.',
    designGenomeVersion: 'genome-v1',
    researchRefs: ['research:primitive'],
    requiredOutcome: 'A validated preview candidate.',
    assetClasses: ['mesh'],
    codeClasses: [],
    dependencies: [],
    ownedResourceScopes: ['region:planet-a/region-a'],
    allowedOperations: ['GENERATE_ASSET', 'WRITE_SANDBOX', 'RUN_VALIDATION'],
    forbiddenOperations: ['MERGE', 'DEPLOY'],
    requiredAgents: ['mesh'],
    performanceBudget: { frameTimeMs: 11.1 },
    comfortBudget: { flashingAllowed: false },
    licenceAndProvenanceRequirements: 'Generated with complete provenance.',
    previewRequirement: 'REQUIRED',
    verificationContract: 'Source, asset, budget and preview proof.',
    approvalRequirement: 'OPERATOR_REQUIRED',
    rollbackTarget: { scope: 'REGION', snapshotId: null, targetId: 'region-a' },
    status: 'DRAFT',
    createdAtUtc: '2026-08-17T15:00:00.000Z',
    ...overrides,
  };
}


const validators = [
  { validatorId: 'source-validator', version: 'v1', classes: ['SOURCE_CONTRACT', 'ASSET_INTEGRITY', 'DEPENDENCY_INTEGRITY'], deterministic: true, engineNeutral: true },
  { validatorId: 'budget-validator', version: 'v1', classes: ['PERFORMANCE_BUDGET', 'COMFORT_BUDGET'], deterministic: true, engineNeutral: true },
  { validatorId: 'preview-validator', version: 'v1', classes: ['PREVIEW'], deterministic: false, engineNeutral: true },
];


test('existing exact Foundry asset record and planned CAS address, pending not registered',()=>{
 const order=buildOrder();
 for(const p of ['male','female']){const draft=createStandingReferenceFoundryAssetDraftV1(p,order,'mesh-agent');
 assert.equal(draft.status,'DRAFT_ASSET_RECORD_ONLY');assert.equal(validateSpatialAssetRecord(draft.assetRecord).valid,true);
 assert.equal(draft.assetRecord.schemaVersion,'stephanos.spatial-asset-registry-record.v1');assert.equal(draft.assetRecord.assetType,'mesh');
 assert.equal(draft.assetRecord.creatingBuildOrderId,order.spatialBuildOrderId);assert.equal(draft.assetRecord.regionId,order.regionId);
 assert.equal(draft.assetRecord.contentHash,'sha256:'+createHash('sha256').update(draft.model.contentBytes).digest('hex'));
 assert.equal(canonicalSpatialAssetContentAddress(draft.assetRecord),draft.assetRecord.sourceLocation);
 assert.equal(draft.assetRecord.validationState,'pending');assert.equal(draft.assetRecord.integrationState,'DRAFT');assert.equal(draft.assetRecord.liveState,'NOT_LIVE');
 assert.equal(draft.qualifiedOwnerProven,false);assert.equal(draft.storedContentProven,false);assert.equal(draft.registryMutationAllowed,false);
 assert.equal(draft.validatorEvidenceProven,false);assert.equal(draft.liveWorldMutationAllowed,false);assert.equal(draft.assetPlacementAllowed,false);
 assert.equal(Object.hasOwn(draft.model.descriptor,'schemaVersion'),false);}
});
test('original #1845 M5 validator refuses missing evidence and never promotes draft',()=>{
 const order=buildOrder(),draft=createStandingReferenceFoundryAssetDraftV1('male',order,'mesh-agent');
 const plan=planSpatialFoundryValidation(order,draft.assetRecord,{sourceHead:'a'.repeat(40),validators,evidence:[]});
 assert.equal(plan.status,'VALIDATION_REQUIRED');assert.ok(plan.missingEvidence.includes('PREVIEW'));
 assert.equal(plan.authority.promotionAllowed,false);assert.equal(plan.authority.validatorExecutionAllowed,false);
});
test('no caller-supplied order or creator fabrication accepted as valid shape; no production authority',()=>{
 for(const order of [null,{},buildOrder({status:'ADMITTED'}),buildOrder({assetClasses:['image']}),buildOrder({previewRequirement:'NOT_APPLICABLE'})])
 assert.throws(()=>createStandingReferenceFoundryAssetDraftV1('male',order,'mesh-agent'));
 assert.throws(()=>createStandingReferenceFoundryAssetDraftV1('male',buildOrder(),'../bad'));
});

test('private canonical payload and renderer array copies cannot be mutated behind a fixed hash',()=>{
 const hashes={male:'sha256:521751a610415f5d95efb9f4dba5d8e51131f8b2c9e138ad3717e47fc5e9ba3a',
 female:'sha256:df75338a8bf86ba47cf78ccd2cccf985f58197ee474a2cfff45c80e747a7396d'};
 for(const name of ['male','female']){
  const draft=createStandingReferenceFoundryAssetDraftV1(name,buildOrder(),'mesh-agent'),m=draft.model;
  const bytes=m.contentBytes,positions=m.solidPositions,normals=m.solidNormals;
  const initialByte=bytes[0],initialPosition=positions[0],initialNormal=normals[0];
  bytes[0]^=1;positions[0]=999;normals[0]=999;
  assert.equal(m.contentBytes[0],initialByte);assert.equal(m.solidPositions[0],initialPosition);assert.equal(m.solidNormals[0],initialNormal);
  assert.notEqual(bytes,m.contentBytes);assert.notEqual(positions,m.solidPositions);assert.notEqual(normals,m.solidNormals);
  assert.equal(m.meshHash,hashes[name]);assert.equal(draft.assetRecord.contentHash,hashes[name]);
  assert.equal('sha256:'+createHash('sha256').update(m.contentBytes).digest('hex'),hashes[name]);
  assert.equal(canonicalSpatialAssetContentAddress(draft.assetRecord),draft.assetRecord.sourceLocation);
  assert.equal(draft.storedContentProven,false);assert.equal(draft.registryMutationAllowed,false);
 }
});

test('active order accessors and proxies cannot substitute validated scope or execute traps',()=>{
 let reads=0;const raw=buildOrder();
 const proxy=new Proxy(raw,{get(t,k,r){reads++;return k==='regionId'?'forged-region':Reflect.get(t,k,r)},
   ownKeys(t){reads++;return Reflect.ownKeys(t)},getOwnPropertyDescriptor(t,k){reads++;return Reflect.getOwnPropertyDescriptor(t,k)}});
 const getter=Object.defineProperty(buildOrder(),'regionId',{enumerable:true,get(){reads++;return 'forged-region'}});
 const nested=buildOrder({researchRefs:new Proxy(['research:primitive'],{get(t,k,r){reads++;return Reflect.get(t,k,r)}})});
 const revoked=Proxy.revocable(raw,{});revoked.revoke();
 for(const value of [proxy,getter,nested,revoked.proxy]) assert.throws(()=>createStandingReferenceFoundryAssetDraftV1('male',value,'mesh-agent'),/STANDING_REFERENCE_BUILD_ORDER_INVALID/);
 assert.equal(reads,0);
 const valid=createStandingReferenceFoundryAssetDraftV1('male',raw,'mesh-agent');
 raw.regionId='forged-region';raw.researchRefs[0]='changed';
 assert.equal(valid.assetRecord.regionId,'region-a');assert.deepEqual(valid.assetRecord.sourceAndInfluenceRefs,['research:primitive']);
 assert.equal(valid.qualifiedOwnerProven,false);
});

test('order snapshot refuses noncanonical shape, cycles, sparse arrays, depth and nonfinite values',()=>{
 const cycle=buildOrder();cycle.performanceBudget.loop=cycle;
 const hidden=Object.defineProperty(buildOrder(),'hidden',{value:true});
 const symbol=buildOrder();symbol[Symbol('hidden')]=true;
 const reserved=buildOrder();Object.defineProperty(reserved.performanceBudget,'__proto__',{value:true,enumerable:true});
 const sparse=buildOrder({researchRefs:Array(2)});sparse.researchRefs[1]='research:primitive';
 const deep=buildOrder();let cursor=deep.performanceBudget;for(let i=0;i<16;i++)cursor=cursor.branch={};
 const overflow=buildOrder({researchRefs:Array.from({length:513},(_,i)=>'research:'+i)});
 for(const value of [cycle,hidden,symbol,reserved,sparse,deep,overflow,buildOrder({performanceBudget:{frameTimeMs:Infinity}}),Object.create(buildOrder())])
   assert.throws(()=>createStandingReferenceFoundryAssetDraftV1('male',value,'mesh-agent'),/STANDING_REFERENCE_BUILD_ORDER_INVALID/);
});
test('each authored shell has closed oriented edge incidence and Euler2; no union or collision claim',()=>{
 for(const p of ['male','female']){
  const m=generateStandingReferenceGeometryV1(p),positions=m.solidPositions;
  const key=i=>Array.from(positions.slice(i,i+3)).map(v=>v===0?0:v).join(',');
  for(const r of m.ranges){
   const vertices=new Set(),edges=new Map();
   for(let i=r.first*3;i<(r.first+r.count)*3;i+=9){
    const face=[key(i),key(i+3),key(i+6)];assert.equal(new Set(face).size,3);
    for(const v of face)vertices.add(v);
    for(let j=0;j<3;j++){
     const a=face[j],b=face[(j+1)%3],edge=[a,b].sort().join(';'),value=edges.get(edge)||[0,0];
     value[0]++;value[1]+=a<b?1:-1;edges.set(edge,value);
    }
   }
   assert.ok([...edges.values()].every(([count,winding])=>count===2&&winding===0),r.partId);
   assert.equal(vertices.size-edges.size+r.count/3,2,r.partId);
  }
  assert.equal(m.authority.physicsAllowed,false);
 }
});

test('creator identity must be literal canonical text; active inputs are denied without traversal',()=>{
 let traps=0;
 const active=new Proxy({},{
  ownKeys(t){traps++;return Reflect.ownKeys(t)},
  get(t,k,r){traps++;return Reflect.get(t,k,r)},
  getOwnPropertyDescriptor(t,k){traps++;return Reflect.getOwnPropertyDescriptor(t,k)},
  getPrototypeOf(t){traps++;return Reflect.getPrototypeOf(t)}
 });
 const accessor=Object.defineProperty({},'creator',{enumerable:true,get(){traps++;return 'mesh-agent'}});
 const revoked=Proxy.revocable({},{});revoked.revoke();
 const order=buildOrder();
 for(const creator of [active,accessor,revoked.proxy,{},[],['mesh-agent'],new String('mesh-agent'),0,null,undefined,true,Symbol('mesh-agent'),()=>{},'',' Mesh-agent','mesh-agent ','../bad','a'.repeat(129)])
  assert.throws(()=>createStandingReferenceFoundryAssetDraftV1('male',order,creator),/STANDING_REFERENCE_ASSET_RECORD_INVALID/);
 assert.equal(traps,0);
 const record=createStandingReferenceFoundryAssetDraftV1('male',order,'mesh-agent').assetRecord;
 assert.equal(record.creatorAgentId,'mesh-agent');assert.equal(record.liveState,'NOT_LIVE');
});
