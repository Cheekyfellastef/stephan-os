// Source-only sibling of M4 primitive preview. A static mesh is never a fake
// primitive; this preflight cannot issue an owner assignment, lease, CAS write,
// registration, preview, promotion or world mutation. No production caller yet.
import {types} from 'node:util';
import {validateSpatialBuildOrder,validateSpatialAssetRecord} from '../../../../shared/agents/spatialWorldFoundryContractsV1.mjs';
import {validateSpatialAssetRegistry,canonicalSpatialAssetContentAddress} from '../../../../shared/agents/spatialWorldFoundryAssetRegistryV1.mjs';
import {planSpatialIsolatedLaneAdmission} from '../../../../shared/agents/spatialWorldFoundryIsolatedLaneV1.mjs';
import {planSpatialFoundryPromotion} from '../../../../shared/agents/spatialWorldFoundryPromotionStateV1.mjs';
import {inspectStaticScultaDraft} from './sculta-mesh-envelope-draft.mjs';
export const STATIC_MESH_DRAFT_PLAN_SCHEMA='stephanos.spatial-world-foundry.static-mesh-draft-plan.v1';
const AUTHORITY=Object.freeze({primitiveGenerationExecutionAllowed:false,sandboxWriteExecutionAllowed:false,storageWriteAllowed:false,registryMutationAllowed:false,sourceMutationAllowed:false,leaseIssueAllowed:false,mergeAllowed:false,deploymentAllowed:false,runtimeMutationAllowed:false,liveWorldMutationAllowed:false});
const INVALID=Symbol('invalid');
const SHA=/^[a-f0-9]{40}$/;
const reserved=new Set(['__proto__','constructor','prototype']);
function capture(root){
 let budget=20000;
 function visit(v,depth,stack){
  if(--budget<0||depth>16)throw Error('bound');
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=8192)return v;
  if(!v||typeof v!=='object'||types.isProxy(v)||stack.has(v))throw Error('active');
  const array=Array.isArray(v),proto=Object.getPrototypeOf(v);
  if(array?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)throw Error('prototype');
  const own=Object.getOwnPropertyDescriptors(v),keys=Reflect.ownKeys(own);
  if(keys.some(k=>typeof k!=='string'||reserved.has(k)))throw Error('key');
  stack.add(v);let out;
  if(array){
   const n=own.length?.value;if(!Number.isSafeInteger(n)||n<0||n>4096||keys.length!==n+1)throw Error('array');
   out=[];for(let i=0;i<n;i++){const d=own[String(i)];if(!d?.enumerable||!Object.hasOwn(d,'value'))throw Error('array descriptor');out.push(visit(d.value,depth+1,stack));}
  }else{
   if(keys.length>256)throw Error('keys');
   out={};for(const k of keys){const d=own[k];if(!d.enumerable||!Object.hasOwn(d,'value'))throw Error('descriptor');out[k]=visit(d.value,depth+1,stack);}
  }
  stack.delete(v);return Object.freeze(out);
 }
 try{return visit(root,0,new Set())}catch{return INVALID}
}
const exact=(o,k)=>{if(!o||typeof o!=='object'||Array.isArray(o))return false;const actual=Object.keys(o).sort(),expected=[...k].sort();return actual.length===expected.length&&actual.every((key,index)=>key===expected[index]);};
const reply=(status,errors,extra={})=>Object.freeze({schemaVersion:STATIC_MESH_DRAFT_PLAN_SCHEMA,status,errors:Object.freeze(errors),assetRecord:null,registration:null,preview:null,lease:null,storedContentProven:false,qualifiedOwnerProven:false,mayBeginAgentWrites:false,leaseBoundSandboxWriteEligible:false,authority:AUTHORITY,...extra});
export function planSpatialStaticMeshDraft(bytes,context){
 const snap=capture(context);
 if(snap===INVALID||!exact(snap,['buildOrder','registry','assetRecord','source']))return reply('BLOCKED_INVALID_CONTEXT',['passive-exact-draft-context-required']);
 const {buildOrder:order,registry,assetRecord:asset,source}=snap;
 const o=validateSpatialBuildOrder(order);if(!o.valid)return reply('BLOCKED_INVALID_BUILD_ORDER',o.errors);
 if(order.status!=='DRAFT'||!order.assetClasses.includes('mesh')||order.previewRequirement==='NOT_APPLICABLE'||order.approvalRequirement!=='OPERATOR_REQUIRED'||!['GENERATE_ASSET','WRITE_SANDBOX','RUN_VALIDATION'].every(op=>order.allowedOperations.includes(op)))return reply('BLOCKED_BUILD_ORDER_SCOPE',['draft-mesh-preview-operations-and-operator-review-required']);
 const r=validateSpatialAssetRegistry(registry);if(!r.valid)return reply('BLOCKED_INVALID_REGISTRY',r.errors);
 if(registry.planetId!==order.planetId)return reply('BLOCKED_PLANET_MISMATCH',['registry-build-order-planet-mismatch']);
 if(!exact(source,['baseSha','headSha','branch'])||typeof source.baseSha!=='string'||typeof source.headSha!=='string'||!SHA.test(source.baseSha)||!SHA.test(source.headSha)||typeof source.branch!=='string'||source.headSha!==registry.sourceHead)return reply('BLOCKED_INVALID_SOURCE_IDENTITY',['exact-source-and-registry-head-required']);
 const a=validateSpatialAssetRecord(asset);if(!a.valid)return reply('BLOCKED_INVALID_ASSET',a.errors);
 if(asset.creatingBuildOrderId!==order.spatialBuildOrderId||asset.planetId!==order.planetId||asset.regionId!==order.regionId)return reply('BLOCKED_ASSET_ORDER_BINDING',['asset-build-order-region-mismatch']);
 // The holder is only providing a shape to review. Neither a CAS address
 // calculation nor an existing owner-supplied asset id proves stored content.
 if(asset.assetType!=='mesh'||asset.integrationState!=='DRAFT'||asset.liveState!=='NOT_LIVE'||asset.validationState!=='pending'||asset.sourceLocation!==null||asset.largeAssetLocation!==null||asset.parentVersion!==null||asset.licenceAndRightsState!=='GENERATED_WITH_PROVENANCE'||asset.dependencies.length||asset.dependents.length||asset.rollbackRefs.length||asset.createdAtUtc!==order.createdAtUtc||JSON.stringify(asset.sourceAndInfluenceRefs)!==JSON.stringify(order.researchRefs))return reply('BLOCKED_ASSET_DRAFT_SCOPE',['unregistered-initial-static-mesh-metadata-required']);
 if(registry.entries.some(entry=>entry.assetId===asset.assetId))return reply('BLOCKED_EXISTING_ASSET_IDENTITY',['initial-draft-must-not-replace-existing-asset']);
 const geometry=inspectStaticScultaDraft(bytes,asset.contentHash);
 if(geometry.status!=='DRAFT_MESH_FORMAT_ONLY')return reply('BLOCKED_MESH_FORMAT',[geometry.error]);
 const limit=order.performanceBudget.maxTriangles;
 if(!Number.isSafeInteger(limit)||limit<1||geometry.triangleCount>limit)return reply('BLOCKED_MESH_BUDGET',['explicit-triangle-count-budget-required']);
 // Deliberately no inventory or lease supplied. Current existing M3
 // remains the sole gate; do not turn a synthetic inventory into custody.
 const lane=planSpatialIsolatedLaneAdmission(order,{baseSha:source.baseSha,headSha:source.headSha,branch:source.branch});
 if(lane.status!=='BLOCKED_CONSTRUCTION_INVENTORY')return reply('BLOCKED_M3_PRECONDITION',[lane.status]);
 // No validator catalogue or observations are synthesized.
 const promotion=planSpatialFoundryPromotion(order,asset,{sourceHead:source.headSha,validators:[],evidence:[],requireSemantic:true});
 if(promotion.status!=='BLOCKED_VALIDATION_NOT_READY')return reply('BLOCKED_M5_PRECONDITION',[promotion.status]);
 return reply('HOLD_MISSING_AUTHENTICATED_OWNER_AND_LEASE',['native-region-owner-canonical-inventory-active-reservation-and-independent-validation-required'],{
   geometry,unverifiedDraftIdentity:Object.freeze({spatialBuildOrderId:order.spatialBuildOrderId,assetIdentity:asset.assetId+'@'+asset.version,sourceHead:source.headSha,contentHash:geometry.sourceContentHash,derivedContentAddress:canonicalSpatialAssetContentAddress(asset)}),
   m3Status:lane.status,m5Status:promotion.status,previewEligible:false,requiresIndependentPreview:true,leaseIssueRequired:true
 });
}
