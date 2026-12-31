import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as c from './spatialWorldFoundryContractsV1.mjs';
import * as v from './spatialVoiceToBuildSimulationV1.mjs';
import * as a from './spatialWorldFoundryAssetRegistryV1.mjs';
import {planSpatialStaticMeshDraft as plan} from '../../apps/spatial-bridge/tools/foundry-offline/spatial-static-mesh-draft-planner.mjs';
import {inspectStaticScultaDraft as inspect} from '../../apps/spatial-bridge/tools/foundry-offline/sculta-mesh-envelope-draft.mjs';

// Independently authored format fixture, NOT Sculta output and NOT a world asset.
// Extras emulate only the narrow parser profile. No private model/recipe is used.
function syntheticGlb(editDocument=()=>{},editBinary=()=>{}){
 const corners=[[-.3,0,-.2],[.3,0,-.2],[.3,.4,-.2],[-.3,.4,-.2],[-.3,0,.2],[.3,0,.2],[.3,.4,.2],[-.3,.4,.2]];
 const faces=[[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]],[[0,1,5,4],[0,-1,0]],[[3,7,6,2],[0,1,0]]];
 const positions=[],normals=[],indices=[];
 for(const [keys,normal] of faces){const first=positions.length/3;for(const k of keys){positions.push(...corners[k]);normals.push(...normal)}indices.push(first,first+1,first+2,first,first+2,first+3)}
 const pBytes=positions.length*4,nBytes=normals.length*4,iBytes=indices.length*2;
 const binary=new Uint8Array(pBytes+nBytes+iBytes),dv=new DataView(binary.buffer);
 positions.forEach((x,i)=>dv.setFloat32(i*4,x,true));normals.forEach((x,i)=>dv.setFloat32(pBytes+i*4,x,true));indices.forEach((x,i)=>dv.setUint16(pBytes+nBytes+i*2,x,true));
 editBinary(dv,{pBytes,nBytes});
 const document={
  asset:{version:'2.0',generator:'synthetic-format-contract-fixture-not-sculta-output',extras:{sculta_unit:'m',sculta_version:'0.4.7',sculta_yup:true}},
  scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'synthetic-cuboid'}],
  meshes:[{name:'synthetic-cuboid',primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0,mode:4}]}],
  materials:[{name:'synthetic-fixture-material',pbrMetallicRoughness:{baseColorFactor:[.4,.5,.6,1],metallicFactor:.2,roughnessFactor:.6}}],
  buffers:[{byteLength:binary.length}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:pBytes,target:34962},{buffer:0,byteOffset:pBytes,byteLength:nBytes,target:34962},{buffer:0,byteOffset:pBytes+nBytes,byteLength:iBytes,target:34963}],
  accessors:[{bufferView:0,componentType:5126,count:24,type:'VEC3',min:[-.3,0,-.2],max:[.3,.4,.2]},{bufferView:1,componentType:5126,count:24,type:'VEC3'},{bufferView:2,componentType:5123,count:36,type:'SCALAR'}]
 };
 editDocument(document);
 // Fixture document is ASCII; exact padded GLB bytes are deterministic.
 const json=JSON.stringify(document);if([...json].some(x=>x.charCodeAt(0)>127))throw Error('non-ASCII fixture string');
 const jsonBytes=(json.length+3)&~3,binBytes=(binary.length+3)&~3,out=new Uint8Array(12+8+jsonBytes+8+binBytes),header=new DataView(out.buffer);
 header.setUint32(0,0x46546c67,true);header.setUint32(4,2,true);header.setUint32(8,out.length,true);header.setUint32(12,jsonBytes,true);header.setUint32(16,0x4e4f534a,true);
 out.fill(32,20,20+jsonBytes);for(let i=0;i<json.length;i++)out[20+i]=json.charCodeAt(i);
 const at=20+jsonBytes;header.setUint32(at,binBytes,true);header.setUint32(at+4,0x004e4942,true);out.set(binary,at+8);return out;
}

const raw=Buffer.from(syntheticGlb());
const sha='sha256:'+createHash('sha256').update(raw).digest('hex');
function bytes(){return raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);}
assert.equal(raw.length,1684);
assert.equal(sha,'sha256:24aa25d3bf7326b68bd5be6db69fb07936b1412659536c5798a874dd7c9ccd0f');
assert.deepEqual(raw,Buffer.from(syntheticGlb()));
const f={transcript:'TEST ONLY: Validate the already-authored standalone cuboid envelope; no world placement.',spatialBuildOrderId:'test-only.synthetic-cuboid.order',intentId:'test-only.synthetic-cuboid.intent',context:{missionId:'test-only.mission',planetId:'test-only.planet',regionId:'test-only.region',objectIds:[],contextRefs:[]},proposedOwnedResourceScopes:['region:test-only.planet/test-only.region'],scopeConfirmed:false,interpretationSummary:'One original 0.6 by 0.4 by 0.4 metre synthetic cuboid, no floor anchor.',designGenomeVersion:'test-only.genome',researchRefs:[],requiredOutcome:'Non-placement local envelope shape and content identity only.',assetClasses:['mesh'],codeClasses:[],dependencies:[],requiredAgents:['test-only.mesh','test-only.validator'],performanceBudget:{maxTriangles:12},comfortBudget:{flashingAllowed:false},licenceAndProvenanceRequirements:'Original generated geometry only; retain exact recipe and source digest.',previewRequirement:'REQUIRED',verificationContract:'Test-only envelope; no semantic or physical preview admission.',approvalRequirement:'OPERATOR_REQUIRED',rollbackTarget:{scope:'REGION',targetId:'test-only.region',snapshotId:null},createdAtUtc:'2026-12-31T16:38:00.000Z'};
const p=v.createSpatialVoiceBuildOrderProposal(f);assert.equal(p.status,'SCOPE_CONFIRMATION_REQUIRED',JSON.stringify(p.errors));assert.equal(c.validateSpatialBuildOrder(p.buildOrder).valid,true);
assert(Object.values(p.authority).every(x=>x===false));assert.equal(p.buildOrder.status,'DRAFT');
const order=p.buildOrder;
const asset={schemaVersion:c.SPATIAL_ASSET_RECORD_SCHEMA_VERSION,assetId:'test-only.synthetic-cuboid.asset',assetType:'mesh',version:'v1',contentHash:sha,sourceLocation:null,largeAssetLocation:null,creatorAgentId:'test-only.mesh',creatingBuildOrderId:order.spatialBuildOrderId,planetId:order.planetId,regionId:order.regionId,parentVersion:null,sourceAndInfluenceRefs:[],licenceAndRightsState:'GENERATED_WITH_PROVENANCE',dependencies:[],dependents:[],engineOrRuntimeCompatibility:['isolated-gltf-format'],performanceClass:'unmeasured',validationState:'pending',integrationState:'DRAFT',liveState:'NOT_LIVE',rollbackRefs:[],createdAtUtc:order.createdAtUtc};
assert.equal(c.validateSpatialAssetRecord(asset).valid,true,JSON.stringify(c.validateSpatialAssetRecord(asset)));
assert.equal(c.validateSpatialAssetRecord({...asset,creatingBuildOrderId:null,planetId:null,regionId:null,creatorAgentId:null}).valid,false);

// The following identities are intentionally synthetic, never native owner evidence.
const head='a'.repeat(40);
const {registry,valid}=a.createSpatialAssetRegistry({registryId:'test-only.registry',planetId:order.planetId,sourceHead:head,entries:[],createdAtUtc:order.createdAtUtc});assert.equal(valid,true);
const source={baseSha:head,headSha:head,branch:'test-only/synthetic-cuboid'};
const ctx={buildOrder:order,registry,assetRecord:asset,source};

const verify=(label,input,expected,buf=bytes())=>{let r=plan(buf,input);assert.equal(r.status,expected,label+': '+JSON.stringify(r));for(const k of Object.keys(r.authority))assert.equal(r.authority[k],false,k);for(const k of ['assetRecord','registration','preview','lease'])assert.equal(r[k],null);for(const k of ['storedContentProven','qualifiedOwnerProven','mayBeginAgentWrites','leaseBoundSandboxWriteEligible'])assert.equal(r[k],false);return r};

test('synthetic GLB plus TEST_ONLY contract shape remains held',()=>{
const hold=verify('synthetic GLB + TEST_ONLY shape (no native owner)',ctx,'HOLD_MISSING_AUTHENTICATED_OWNER_AND_LEASE');
assert.equal(hold.geometry.triangleCount,12);assert.equal(hold.geometry.sourceContentHash,sha);assert.equal(hold.m3Status,'BLOCKED_CONSTRUCTION_INVENTORY');assert.equal(hold.m5Status,'BLOCKED_VALIDATION_NOT_READY');assert.equal(hold.previewEligible,false);assert.equal(hold.requiresIndependentPreview,true);assert.equal(hold.unverifiedDraftIdentity.derivedContentAddress,'cas://sha256/'+sha.slice(7));
assert.deepEqual(hold,plan(bytes(),ctx));
});
test("missing owner context",()=>{verify('actual missing owner context',undefined,'BLOCKED_INVALID_CONTEXT');});
test("missing build order",()=>{verify('actual missing build order',{...ctx,buildOrder:{}},'BLOCKED_INVALID_BUILD_ORDER');});
test("unbound test order IDs",()=>{verify('real unbound order IDs',{...ctx,buildOrder:{...order,regionId:null}},'BLOCKED_INVALID_BUILD_ORDER');});
test("non-mesh order",()=>{verify('non-mesh order',{...ctx,buildOrder:{...order,assetClasses:['primitive-mesh']}},'BLOCKED_BUILD_ORDER_SCOPE');});
test("no preview",()=>{verify('no preview',{...ctx,buildOrder:{...order,previewRequirement:'NOT_APPLICABLE'}},'BLOCKED_BUILD_ORDER_SCOPE');});
test("policy-only approval",()=>{verify('policy-only approval',{...ctx,buildOrder:{...order,approvalRequirement:'POLICY_GATED'}},'BLOCKED_BUILD_ORDER_SCOPE');});
test("wrong registry planet",()=>{verify('wrong registry planet',{...ctx,registry:{...registry,planetId:'test-only.other'}},'BLOCKED_PLANET_MISMATCH');});
test("wrong source head",()=>{verify('wrong source head',{...ctx,source:{...source,headSha:'9'.repeat(40)}},'BLOCKED_INVALID_SOURCE_IDENTITY');});
test("wrong region",()=>{verify('wrong region',{...ctx,assetRecord:{...asset,regionId:'test-only.other'}},'BLOCKED_ASSET_ORDER_BINDING');});
test("wrong creating order",()=>{verify('wrong creating order',{...ctx,assetRecord:{...asset,creatingBuildOrderId:'test-only.other'}},'BLOCKED_ASSET_ORDER_BINDING');});
test("CAS storage claim",()=>{verify('CAS storage claim',{...ctx,assetRecord:{...asset,sourceLocation:'cas://sha256/'+sha.slice(7)}},'BLOCKED_ASSET_DRAFT_SCOPE');});
test("live claim",()=>{verify('live claim',{...ctx,assetRecord:{...asset,liveState:'LIVE_PROVEN'}},'BLOCKED_ASSET_DRAFT_SCOPE');});
test("existing asset identity cannot be replaced",()=>{const existing=a.createSpatialAssetRegistry({registryId:'test-only.registry-existing',planetId:order.planetId,sourceHead:head,entries:[asset],createdAtUtc:order.createdAtUtc});assert.equal(existing.valid,true);verify('existing asset identity cannot be replaced',{...ctx,registry:existing.registry},'BLOCKED_EXISTING_ASSET_IDENTITY');});
test("foreign raw hash",()=>{verify('foreign raw hash',{...ctx,assetRecord:{...asset,contentHash:'sha256:'+'9'.repeat(64)}},'BLOCKED_MESH_FORMAT');});
test("changed GLB bytes",()=>{const corrupt=bytes();new Uint8Array(corrupt)[100]^=1;verify('changed GLB bytes',ctx,'BLOCKED_MESH_FORMAT',corrupt);});
test("triangle budget too small",()=>{verify('triangle budget too small',{...ctx,buildOrder:{...order,performanceBudget:{maxTriangles:11}}},'BLOCKED_MESH_BUDGET');});
test("missing triangle budget",()=>{verify('missing triangle budget',{...ctx,buildOrder:{...order,performanceBudget:{maxTextureMb:0}}},'BLOCKED_MESH_BUDGET');});
test("bad M3 branch",()=>{verify('bad M3 branch',{...ctx,source:{...source,branch:'../escape'}},'BLOCKED_M3_PRECONDITION');});
test("unknown lease key",()=>{verify('unknown lease key',{...ctx,lease:{}},'BLOCKED_INVALID_CONTEXT');});
test("unknown inventory key",()=>{verify('unknown inventory key',{...ctx,inventorySnapshot:{}},'BLOCKED_INVALID_CONTEXT');});
test('active context proxy is refused without traps',()=>{
 let traps=0;const pro=new Proxy(ctx,{get(){traps++;throw Error('trap')},getPrototypeOf(){traps++;throw Error('trap')}});
 verify('active context proxy',pro,'BLOCKED_INVALID_CONTEXT');assert.equal(traps,0);
});
test('active asset proxy is refused without traps',()=>{
 let traps=0;verify('active asset proxy',{...ctx,assetRecord:new Proxy(asset,{get(){traps++;throw Error('trap')},ownKeys(){traps++;throw Error('trap')}})},'BLOCKED_INVALID_CONTEXT');assert.equal(traps,0);
});
test('active descriptor accessor is refused without traps',()=>{
 let traps=0;const accessor={...ctx};Object.defineProperty(accessor,'source',{enumerable:true,get(){traps++;throw Error('trap')}});
 verify('active descriptor accessor',accessor,'BLOCKED_INVALID_CONTEXT');assert.equal(traps,0);
});
test('hidden fields',()=>{verify('hidden fields',Object.defineProperty({...ctx},'hidden',{value:1}),'BLOCKED_INVALID_CONTEXT');});
test('foreign bytes proxy refused without traps',()=>{
 let traps=0;verify('foreign bytes proxy',ctx,'BLOCKED_MESH_FORMAT',new Proxy(bytes(),{get(){traps++;throw Error('trap')}}));assert.equal(traps,0);
});
test('source mutation after inspection does not mutate proof',()=>{
 const hold=plan(bytes(),ctx),shared=bytes(),saved=plan(shared,ctx);new Uint8Array(shared)[0]=0;
 assert.deepEqual(saved,hold);assert.throws(()=>saved.geometry.bounds[0][0]=99);
});

// Independently generated synthetic format negatives. Recomputing a digest is
// integrity only, so unsupported raw geometry/material semantics still refuse.
function inspectSynthetic(data){const b=Buffer.from(data);const pin='sha256:'+createHash('sha256').update(b).digest('hex');return inspect(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),pin);}
test('synthetic local cuboid format only, real topology and no authority',()=>{const s=inspectSynthetic(syntheticGlb());assert.equal(s.status,'DRAFT_MESH_FORMAT_ONLY');assert.equal(s.triangleCount,12);assert.equal(s.weldedVertexCount,8);assert.equal(s.edgeCount,18);assert.equal(s.eulerCharacteristic,2);assert.equal(s.bounds[1][0],0);assert(Math.abs(s.positiveSignedVolumeM3-.096)<1e-6);assert.equal(s.assetRecord,null);assert.equal(s.region,null);assert.equal(s.order,null);assert.equal(s.lease,null);assert(Object.values(s.authority).every(v=>v===false));});
test('malformed synthetic GLB header refuses even recomputed digest',()=>{const b=syntheticGlb();b[0]=0;assert.equal(inspectSynthetic(b).status,'DRAFT_MESH_FORMAT_REJECTED');});
test('unsupported synthetic measurement unit refuses',()=>{const s=inspectSynthetic(syntheticGlb(doc=>{doc.asset.extras.sculta_unit='cm'}));assert.equal(s.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(s.error,'STATIC_SCULTA_PROFILE_REQUIRED');});
test('unsupported synthetic emissive material refuses',()=>{const s=inspectSynthetic(syntheticGlb(doc=>{doc.materials[0].emissiveFactor=[1,0,0]}));assert.equal(s.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(s.error,'UNSUPPORTED_STATIC_MATERIAL_OR_SCENE_DATA');});
test('unsupported synthetic alpha mode refuses',()=>{const s=inspectSynthetic(syntheticGlb(doc=>{doc.materials[0].alphaMode='BLEND'}));assert.equal(s.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(s.error,'UNSUPPORTED_STATIC_MATERIAL_OR_SCENE_DATA');});
test('synthetic degenerate face refuses',()=>{const s=inspectSynthetic(syntheticGlb(()=>{},(d,{pBytes,nBytes})=>{d.setUint16(pBytes+nBytes,d.getUint16(pBytes+nBytes+2,true),true)}));assert.equal(s.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(s.error,'DEGENERATE_TRIANGLE');});
test('synthetic nonunit normal refuses',()=>{const s=inspectSynthetic(syntheticGlb(()=>{},(d,{pBytes})=>d.setFloat32(pBytes,99,true)));assert.equal(s.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(s.error,'METRIC_OR_NORMAL_INVALID');});

// Strict source-only layout hold: duplicate raw fields and overlapping semantic
// byte ranges are rejected before the ordinary shared companion parser.
function strictParts(raw){const dv=new DataView(raw),jl=dv.getUint32(12,true),at=20+jl;return {doc:JSON.parse(new TextDecoder().decode(new Uint8Array(raw,20,jl))),bin:new Uint8Array(raw,at+8)};}
function strictPack(doc,bin,rawJson){const j=rawJson??JSON.stringify(doc),jb=new TextEncoder().encode(j),n=(jb.length+3)&~3,bn=(bin.length+3)&~3,out=new Uint8Array(28+n+bn),d=new DataView(out.buffer);d.setUint32(0,0x46546c67,true);d.setUint32(4,2,true);d.setUint32(8,out.length,true);d.setUint32(12,n,true);d.setUint32(16,0x4e4f534a,true);out.fill(32,20,20+n);out.set(jb,20);d.setUint32(20+n,bn,true);d.setUint32(24+n,0x004e4942,true);out.set(bin,28+n);return out;}
function strictEditRaw(fn){const p=strictParts(syntheticGlb().buffer);return strictPack(p.doc,p.bin,fn(JSON.stringify(p.doc)));}
function strictEditDoc(fn){const p=strictParts(syntheticGlb().buffer);fn(p.doc);return strictPack(p.doc,p.bin);}
function strictReject(data,reason){const result=inspectSynthetic(data);assert.equal(result.status,'DRAFT_MESH_FORMAT_REJECTED');assert.equal(result.error,reason);assert(Object.values(result.authority).every(v=>v===false));}
test('strict raw root duplicate JSON key refused before ordinary parser',()=>strictReject(strictEditRaw(j=>j.replace('"scene":0','"scene":1,"scene":0')),'duplicate-json-key'));
test('strict escaped equivalent duplicate key refused',()=>strictReject(strictEditRaw(j=>j.replace('"scene":0','"\\u0073cene":1,"scene":0')),'duplicate-json-key'));
test('strict nested duplicate key refused',()=>strictReject(strictEditRaw(j=>j.replace('"roughnessFactor":0.6','"roughnessFactor":0.7,"roughnessFactor":0.6')),'duplicate-json-key'));
test('strict nested escaped equivalent duplicate key refused',()=>strictReject(strictEditRaw(j=>j.replace('"roughnessFactor":0.6','"roughness\\u0046actor":0.7,"roughnessFactor":0.6')),'duplicate-json-key'));
test('strict nonduplicate equivalent escaped key accepted',()=>assert.equal(inspectSynthetic(strictEditRaw(j=>j.replace('"scene":0','"\\u0073cene":0'))).status,'DRAFT_MESH_FORMAT_ONLY'));
test('strict POSITION and NORMAL accessor alias refused',()=>strictReject(strictEditDoc(d=>{d.meshes[0].primitives[0].attributes.NORMAL=0}),'accessor-alias'));
test('strict distinct accessors with shared buffer view refused',()=>strictReject(strictEditDoc(d=>{d.accessors[1].bufferView=0}),'buffer-view-alias'));
test('strict distinct overlapping POSITION/NORMAL views refused',()=>strictReject(strictEditDoc(d=>{d.bufferViews[1].byteOffset=4}),'buffer-view-overlap'));
test('strict distinct overlapping NORMAL/index views refused',()=>strictReject(strictEditDoc(d=>{d.bufferViews[2].byteOffset=d.bufferViews[1].byteOffset+4}),'buffer-view-overlap'));
test('strict out-of-bounds used view refused',()=>strictReject(strictEditDoc(d=>{d.bufferViews[2].byteOffset=d.buffers[0].byteLength}),'binary-layout'));
test('strict extra unclaimed buffer view refused',()=>strictReject(strictEditDoc(d=>{d.bufferViews.push({...d.bufferViews[0]})}),'binary-layout'));
test('strict internal nonzero accessor offset refused',()=>strictReject(strictEditDoc(d=>{d.accessors[0].byteOffset=4}),'binary-layout'));
// Concrete 8-byte overlapping layout independently demonstrated valid-looking
// local normals. Translating position Y simultaneously changed original normal Z.
function strictAlias(y){
 const mesh=syntheticGlb(d=>{d.nodes[0].name='synthetic-alias';d.meshes[0].name='synthetic-alias';d.accessors[0].max[1]=.25;},(dv,{pBytes})=>{for(let k=4;k<pBytes;k+=12)dv.setFloat32(k,dv.getFloat32(k,true)===0?0:.25,true);});
 const {doc,bin}=strictParts(mesh.buffer),[p,n,i]=doc.bufferViews,pb=p.byteLength,nb=n.byteLength,ib=i.byteLength,po=nb-8,io=po+pb,b=new Uint8Array(io+ib);
 b.set(bin.subarray(n.byteOffset,n.byteOffset+nb),0);
 const source=new DataView(bin.buffer,bin.byteOffset,bin.byteLength),target=new DataView(b.buffer);
 for(let k=0;k<pb;k+=12){target.setFloat32(po+k,source.getFloat32(k,true)+1.300000011920929,true);target.setFloat32(po+k+4,source.getFloat32(k+4,true)+y,true);target.setFloat32(po+k+8,source.getFloat32(k+8,true),true);}
 b.set(bin.subarray(i.byteOffset,i.byteOffset+ib),io);p.byteOffset=po;n.byteOffset=0;i.byteOffset=io;doc.buffers[0].byteLength=b.length;doc.accessors[0].min=[1,y,-.2];doc.accessors[0].max=[1.600000023841858,y+.25,.2];return strictPack(doc,b);
}
test('strict concrete eight-byte alias refuses valid-looking local and elevated mesh',()=>{
 const local=strictAlias(0),elevated=strictAlias(.5),a=strictParts(local.buffer),b=strictParts(elevated.buffer);
 const lastNormal=p=>[0,1,2].map(k=>new DataView(p.bin.buffer,p.bin.byteOffset,p.bin.byteLength).getFloat32(p.doc.bufferViews[1].byteLength-12+k*4,true));
 assert.deepEqual(lastNormal(a),[0,1,0]);assert.deepEqual(lastNormal(b),[0,1,.5]);
 strictReject(local,'buffer-view-overlap');strictReject(elevated,'buffer-view-overlap');
});
