// Source-only neutral, standing mannequin reference descriptor; no world placement,
// registration, collision, rig, garment fit, physical playtest or runtime authority.
// Every part uses the incumbent Foundry primitive spec; the draft asset uses the existing mesh record contract.
// No new Foundry schema, registry route or authority is introduced.
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import { validateSpatialPrimitiveSpec, SPATIAL_PRIMITIVE_SPEC_SCHEMA_VERSION } from './spatialWorldFoundryPrimitivePreviewV1.mjs';
import {validateSpatialBuildOrder,validateSpatialAssetRecord,SPATIAL_ASSET_RECORD_SCHEMA_VERSION} from './spatialWorldFoundryContractsV1.mjs';
import {canonicalSpatialAssetContentAddress} from './spatialWorldFoundryAssetRegistryV1.mjs';
// Mirror the existing Foundry contract's closed passive descriptor traversal. The
// contract exports a verdict, not its captured snapshot; use one detached snapshot
// throughout this draft adapter. Reject active Proxy values before any traps.
const RESERVED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const INVALID_SNAPSHOT = Symbol('invalid-standing-build-order-snapshot');
const SNAPSHOT_LIMITS = Object.freeze({arrayLength:512,objectKeys:96,depth:14,nodes:4096,stringLength:16_384});
function compareCodePoints(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function captureStandingBuildOrderData(value, state = null, depth = 0) {
  const traversal = state || { seen: new Set(), nodes: 0 };
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length <= SNAPSHOT_LIMITS.stringLength ? value : INVALID_SNAPSHOT;
  if (typeof value === 'number') return Number.isFinite(value) ? value : INVALID_SNAPSHOT;
  if (!value || typeof value !== 'object' || types.isProxy(value) || depth > SNAPSHOT_LIMITS.depth) return INVALID_SNAPSHOT;

  traversal.nodes += 1;
  if (traversal.nodes > SNAPSHOT_LIMITS.nodes || traversal.seen.has(value)) return INVALID_SNAPSHOT;

  try {
    const isArray = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (isArray ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return INVALID_SNAPSHOT;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const descriptorKeys = Reflect.ownKeys(descriptors);
    if (descriptorKeys.some((key) => typeof key !== 'string')) return INVALID_SNAPSHOT;

    traversal.seen.add(value);
    try {
      if (isArray) {
        const lengthDescriptor = descriptors.length;
        const length = lengthDescriptor?.value;
        if (!lengthDescriptor
          || lengthDescriptor.get
          || lengthDescriptor.set
          || !Number.isSafeInteger(length)
          || length < 0
          || length > SNAPSHOT_LIMITS.arrayLength) return INVALID_SNAPSHOT;
        const expectedKeys = new Set(['length', ...Array.from({ length }, (_, index) => String(index))]);
        if (descriptorKeys.some((key) => !expectedKeys.has(key))) return INVALID_SNAPSHOT;
        const output = [];
        for (let index = 0; index < length; index += 1) {
          const descriptor = descriptors[String(index)];
          if (!descriptor
            || !descriptor.enumerable
            || !Object.hasOwn(descriptor, 'value')
            || descriptor.get
            || descriptor.set) return INVALID_SNAPSHOT;
          const normalized = captureStandingBuildOrderData(descriptor.value, traversal, depth + 1);
          if (normalized === INVALID_SNAPSHOT) return INVALID_SNAPSHOT;
          output.push(normalized);
        }
        return Object.freeze(output);
      }

      if (descriptorKeys.length > SNAPSHOT_LIMITS.objectKeys) return INVALID_SNAPSHOT;
      const output = Object.create(null);
      for (const key of descriptorKeys.sort(compareCodePoints)) {
        if (RESERVED_KEYS.has(key)) return INVALID_SNAPSHOT;
        const descriptor = descriptors[key];
        if (!descriptor.enumerable
          || !Object.hasOwn(descriptor, 'value')
          || descriptor.get
          || descriptor.set) return INVALID_SNAPSHOT;
        const normalized = captureStandingBuildOrderData(descriptor.value, traversal, depth + 1);
        if (normalized === INVALID_SNAPSHOT) return INVALID_SNAPSHOT;
        Object.defineProperty(output, key, {
          value: normalized,
          enumerable: true,
          configurable: false,
          writable: false,
        });
      }
      return Object.freeze(output);
    } finally {
      traversal.seen.delete(value);
    }
  } catch {
    return INVALID_SNAPSHOT;
  }
}

const freeze=v=>v&&typeof v==='object'?(Array.isArray(v)?Object.freeze(v.map(freeze)):Object.freeze(Object.fromEntries(Object.entries(v).map(([k,x])=>[k,freeze(x)])))):v;
const digest=v=>'sha256:'+createHash('sha256').update(v).digest('hex');
const profiles=freeze({
 male:{height:1.75,head:[0,1.64,0,.17,.22,.19],neck:[0,1.515,0,.105,.09,.10],
  chest:[0,1.30,0,.43,.45,.24],pelvis:[0,.98,0,.34,.23,.23],
  shoulderX:.255,upper:[1.30,.15,.34,.145],forearmX:.27,forearm:[1.00,.124,.30,.12],
  hand:[.81,.114,.14,.09],legX:.095,thigh:[.71,.18,.44,.18],calf:[.31,.135,.40,.13],foot:[.07,.13,.14,.24,.045]},
 female:{height:1.63,head:[0,1.53,0,.158,.20,.175],neck:[0,1.41,0,.092,.08,.092],
  chest:[0,1.22,0,.38,.41,.22],pelvis:[0,.91,0,.36,.24,.24],
  shoulderX:.225,upper:[1.21,.126,.30,.12],forearmX:.242,forearm:[.94,.108,.28,.105],
  hand:[.765,.10,.13,.082],legX:.095,thigh:[.65,.168,.42,.168],calf:[.28,.12,.36,.12],foot:[.06,.116,.12,.218,.04]}
});
const materialHint='matte neutral display mannequin shell; no measured material or skin';
function spec(primitiveType,position,dimensions) {return {
 schemaVersion:SPATIAL_PRIMITIVE_SPEC_SCHEMA_VERSION,primitiveType,dimensions:{x:dimensions[0],y:dimensions[1],z:dimensions[2]},
 materialHint,transform:{position,rotationEulerDegrees:[0,0,0],scale:[1,1,1]}
};}
export function createStandingReferenceDescriptorV1(profileId) {
 if(typeof profileId!=='string'||!Object.hasOwn(profiles,profileId))throw Error('UNKNOWN_REFERENCE_PROFILE');
 const p=profiles[profileId],id='standing-reference-'+profileId+'-v1',parts=[];
 const add=(partId,primitiveType,position,dimensions)=>{
  const primitive=spec(primitiveType,position,dimensions);
  if(!validateSpatialPrimitiveSpec(primitive).valid)throw Error('REFERENCE_PRIMITIVE_INVALID');
  parts.push({partId:id+'.'+partId,primitive});
 };
 for(const name of ['head','neck','chest','pelvis']) {
  const q=p[name];add(name,'SPHERE',q.slice(0,3),q.slice(3));
 }
 for(const side of ['left','right']){
  const sign=side==='left'?-1:1;
  const limb=(name,x,q)=>add(side+'.'+name,'SPHERE',[sign*x,q[0],0],q.slice(1,4));
  limb('upper-arm',p.shoulderX,p.upper);limb('forearm',p.forearmX,p.forearm);limb('hand',p.forearmX,p.hand);
  limb('thigh',p.legX,p.thigh);limb('calf',p.legX,p.calf);
  add(side+'.foot','BOX',[sign*p.legX,p.foot[0],p.foot[4]],p.foot.slice(1,4));
 }
 const descriptor=freeze({descriptorId:id,lengthUnit:'metre',profileId,nominalHeightMetres:p.height,pose:'NEUTRAL_STANDING',
   populationStatisticClaim:false,parts});
 return freeze({descriptor,descriptorHash:digest(JSON.stringify(descriptor)),status:'ISOLATED_SOURCE_PROTOTYPE',
  authority:{registryMutationAllowed:false,placementAllowed:false,physicsAllowed:false,liveWorldMutationAllowed:false}});
}
const sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
 dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function appendTriangle(positions,normals,centre,a,b,c) {
 let n=cross(sub(b,a),sub(c,a));
 const centroid=a.map((v,i)=>(v+b[i]+c[i])/3);
 if(dot(n,sub(centroid,centre))<0){[b,c]=[c,b];n=cross(sub(b,a),sub(c,a));}
 const length=Math.hypot(...n);if(!Number.isFinite(length)||length<1e-12)throw Error('REFERENCE_DEGENERATE_TRIANGLE');
 positions.push(...a,...b,...c);const normal=n.map(x=>x/length);normals.push(...normal,...normal,...normal);
}
function emit(part,positions,normals) {
 const p=part.primitive,centre=p.transform.position,[rx,ry,rz]=['x','y','z'].map(k=>p.dimensions[k]/2);
 const tri=(a,b,c)=>appendTriangle(positions,normals,centre,a,b,c);
 if(p.primitiveType==='BOX'){
  const vertices=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
   .map(q=>q.map((v,i)=>centre[i]+v*[rx,ry,rz][i]));
  for(const f of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[0,3,7,4],[1,2,6,5]]){tri(vertices[f[0]],vertices[f[1]],vertices[f[2]]);tri(vertices[f[0]],vertices[f[2]],vertices[f[3]])}
  return;
 }
 const steps=8,slices=12;
 const point=(i,j)=>{if(i===0)return [centre[0],centre[1]+ry,centre[2]];if(i===steps)return [centre[0],centre[1]-ry,centre[2]];
   const t=i*Math.PI/steps,u=(j%slices)*2*Math.PI/slices;
   return [centre[0]+rx*Math.sin(t)*Math.cos(u),centre[1]+ry*Math.cos(t),centre[2]+rz*Math.sin(t)*Math.sin(u)]};
 for(let i=0;i<steps;i++)for(let j=0;j<slices;j++){
  const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
  if(i!==steps-1)tri(a,b,c);if(i!==0)tri(a,c,d);
 }
}
function floatBytes(array){const b=Buffer.alloc(array.length*4);for(let i=0;i<array.length;i++)b.writeFloatLE(array[i],4*i);return b;}
export function generateStandingReferenceGeometryV1(profileId) {
 const model=createStandingReferenceDescriptorV1(profileId),positions=[],normals=[],ranges=[];
 for(const part of model.descriptor.parts){const first=positions.length/3;emit(part,positions,normals);
   ranges.push(Object.freeze({partId:part.partId,first,count:positions.length/3-first}));}
 const solidPositions=new Float32Array(positions),solidNormals=new Float32Array(normals);
 // Canonical payload is fixed descriptor JSON, LF, LE positions then LE normals.
 // Part counts/order determine the exact boundary between equal-sized arrays.
 const bytes=Buffer.concat([Buffer.from(JSON.stringify(model.descriptor)+'\n','utf8'),floatBytes(solidPositions),floatBytes(solidNormals)]);
 // Canonical arrays and payload stay private. A consumer gets fresh mutable
 // copies for rendering/serialization, never aliases to the fixed hash input.
 return Object.freeze({...model,meshHash:digest(bytes),ranges:Object.freeze(ranges),
   vertexCount:solidPositions.length/3,representation:'LOCAL_CPU_FLOAT32_TRIANGLES_NOT_REGISTERED',
   get contentBytes(){return Buffer.from(bytes);},
   get solidPositions(){return new Float32Array(solidPositions);},
   get solidNormals(){return new Float32Array(solidNormals);},
 });
}

// Shape-only draft; build order and creator must be supplied by existing owner.
// A schema-valid order is NOT an authenticated order or an actual resource lease.
export function createStandingReferenceFoundryAssetDraftV1(profileId,buildOrder,creatorAgentId) {
 if(typeof creatorAgentId!=='string')throw Error('STANDING_REFERENCE_ASSET_RECORD_INVALID');
 const capturedOrder=captureStandingBuildOrderData(buildOrder);
 if(capturedOrder===INVALID_SNAPSHOT||!validateSpatialBuildOrder(capturedOrder).valid)throw Error('STANDING_REFERENCE_BUILD_ORDER_INVALID');
 if(capturedOrder.status!=='DRAFT'||!capturedOrder.assetClasses.includes('mesh')||
    !['GENERATE_ASSET','WRITE_SANDBOX','RUN_VALIDATION'].every(x=>capturedOrder.allowedOperations.includes(x))||
    capturedOrder.previewRequirement==='NOT_APPLICABLE'||capturedOrder.approvalRequirement!=='OPERATOR_REQUIRED')
   throw Error('STANDING_REFERENCE_BUILD_ORDER_SCOPE_INVALID');
 const model=generateStandingReferenceGeometryV1(profileId),assetId=model.descriptor.descriptorId;
 const hash=model.meshHash.slice('sha256:'.length);
 const assetRecord=freeze({schemaVersion:SPATIAL_ASSET_RECORD_SCHEMA_VERSION,assetId,assetType:'mesh',version:'v1',
  contentHash:model.meshHash,sourceLocation:'cas://sha256/'+hash,largeAssetLocation:null,
  creatorAgentId,creatingBuildOrderId:capturedOrder.spatialBuildOrderId,planetId:capturedOrder.planetId,regionId:capturedOrder.regionId,
  parentVersion:null,sourceAndInfluenceRefs:[...capturedOrder.researchRefs],licenceAndRightsState:'GENERATED_WITH_PROVENANCE',
  dependencies:[],dependents:[],engineOrRuntimeCompatibility:['source-only-cpu-float32'],
  performanceClass:'source-only-unmeasured',validationState:'pending',integrationState:'DRAFT',liveState:'NOT_LIVE',
  rollbackRefs:[],createdAtUtc:capturedOrder.createdAtUtc});
 if(!validateSpatialAssetRecord(assetRecord).valid||canonicalSpatialAssetContentAddress(assetRecord)!==assetRecord.sourceLocation)
   throw Error('STANDING_REFERENCE_ASSET_RECORD_INVALID');
 return Object.freeze({status:'DRAFT_ASSET_RECORD_ONLY',assetRecord,model,
  qualifiedOwnerProven:false,storedContentProven:false,registryMutationAllowed:false,assetPlacementAllowed:false,
  validatorEvidenceProven:false,liveWorldMutationAllowed:false});
}
