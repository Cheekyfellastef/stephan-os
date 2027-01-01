// #1717 source-only bridge from the fixed standing reference geometry into
// the existing five-array renderer contract. No scene insertion or GPU call.
import { createHash } from 'node:crypto';
import { generateStandingReferenceGeometryV1 } from './spatialWorldFoundryStandingReferenceMeshV1.mjs';

const digest=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
const fields=Object.freeze([['solidPositions',3],['solidColors',3],['normals',3],['emissions',1],['texCoords',2]]);
const displayColor=Object.freeze([.62,.62,.62]);
const authority=Object.freeze({qualifiedOwnerProven:false,storedContentProven:false,
 registryMutationAllowed:false,previewAdmissionAllowed:false,placementAllowed:false,
 collisionProven:false,physicalBuildProven:false,liveWorldMutationAllowed:false,rendererActivationAllowed:false});
function floatBytes(values){
 const bytes=Buffer.alloc(values.length*4);
 for(let i=0;i<values.length;i++)bytes.writeFloatLE(values[i],4*i);
 return bytes;
}
export function createStandingReferenceRendererBatchDraftV1(profileId){
 const model=generateStandingReferenceGeometryV1(profileId);
 if(digest(model.contentBytes)!==model.meshHash)throw Error('STANDING_REFERENCE_CONTENT_MISMATCH');
 const solidPositions=model.solidPositions,normals=model.solidNormals,n=solidPositions.length/3;
 const solidColors=new Float32Array(n*3);
 for(let i=0;i<n;i++)solidColors.set(displayColor,i*3);
 const arrays={solidPositions,solidColors,normals,emissions:new Float32Array(n),texCoords:new Float32Array(n*2)};
 // Preserve the renderer's existing static geometry field/stride constraints.
 // This only checks data shape: no static companion batch is replaced or drawn.
 if(!Number.isInteger(n)||n<3||n%3||n>180000||
    fields.some(([key,stride])=>!(arrays[key] instanceof Float32Array)||arrays[key].length!==n*stride||!arrays[key].every(Number.isFinite)))
  throw Error('STANDING_REFERENCE_RENDERER_BATCH_INVALID');
 const identity=Object.freeze({schemaVersion:'stephanos.standing-reference-renderer-batch-draft.v1',
  descriptorId:model.descriptor.descriptorId,sourceMeshHash:model.meshHash,sourceDescriptorHash:model.descriptorHash,
  profileId:model.descriptor.profileId,lengthUnit:'metre',nominalHeightMetres:model.descriptor.nominalHeightMetres,
  coordinateSpace:'UNPLACED_MODEL_LOCAL_METRES',materialHint:'neutral display RGB only; no measured PBR or skin',
  vertexCount:n,fields:Object.freeze(fields.map(([key,stride])=>Object.freeze({key,stride})))});
 const hash=digest(Buffer.concat([Buffer.from(JSON.stringify(identity)+'\n','utf8'),
    ...fields.map(([key])=>floatBytes(arrays[key]))]));
 // No translation, world placement, pose, collider or promotion request.
 // A caller receives fresh arrays; the private digest input cannot be mutated.
 const result={status:'DRAFT_RENDERER_BATCH_ONLY',identity,batchHash:hash,authority};
 const getters={};
 for(const [key] of fields)Object.defineProperty(getters,key,{enumerable:true,get:()=>new Float32Array(arrays[key])});
 return Object.freeze({...result,batch:Object.freeze(getters)});
}
