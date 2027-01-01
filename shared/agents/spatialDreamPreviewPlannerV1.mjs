// Bounded proof-of-concept compiler: typed recipes, no arbitrary commands or live world changes.
// Actual saved journal is passed read-only. The only eligible destination is the existing holodeck tabletop preview.
import { createHash } from 'node:crypto';
import { projectConstructionReservationInventory } from './boundedParallelConstructionLanesV1.mjs';
import { types } from 'node:util';
import { createSpatialIsolatedLaneCandidate, planSpatialIsolatedLaneAdmission, assertSpatialAgentWriteMayBegin } from './spatialWorldFoundryIsolatedLaneV1.mjs';
import { validateSpatialBuildOrder } from './spatialWorldFoundryContractsV1.mjs';
import { HOLODECK_TABLE_SURFACE } from '../../apps/spatial-bridge/holodeck-layout-v1.mjs';
import {SPEC as HABITAT_SPEC} from '../../apps/spatial-bridge/procedural-oneill.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const origin=[-.66,HOLODECK_TABLE_SURFACE.top,-2.2],target=[origin[0],origin[1]+.20,origin[2]];
const triggers=new Map([['Each time you study the greenhouse glass','gaze-at-greenhouse-frame']]);
const effects=new Map([['a colony of fireflies reveals the shape of ','firefly-outline'],['a cloud of pollen follows the path of ','pollen-path']]);
const targets=new Map([['a lake that remembers every crossing','memory-lake-model'],['the oldest tree in the valley','mature-tree-model']]);
const held=(reason)=>({status:'HELD',reason,previewOnly:true,liveMutationAllowed:false});
function compileTyped(record,binding){
 if(!record||typeof record!=='object'||record.status!=='concept'||record.source!=='local-trigram-v1'||typeof record.id!=='string'||!/^(DB-3790-)[0-9]+$/.test(record.id)||record.slot!==Number(record.id.slice(8))||typeof record.interaction!=='string'||record.interaction.length>512||!Number.isFinite(Date.parse(record.createdAt)))return held('RECORD_INVALID');
 const {sourceHead:SOURCE,rendererHead:RENDERER}=binding;
 if(record.head!==SOURCE || !Number.isSafeInteger(record.slot) || Math.floor(Date.parse(record.createdAt)/1800000)!==record.slot)return held('SOURCE_HEAD_OR_SLOT_UNBOUND');
 const parts=record.interaction.split(', ');if(parts.length!==2||!parts[1].endsWith('.'))return held('UNSUPPORTED_GRAMMAR');
 const trigger=triggers.get(parts[0]);if(!trigger)return held('UNSUPPORTED_TRIGGER');
 const clause=parts[1].slice(0,-1),effectEntry=[...effects].find(([prefix])=>clause.startsWith(prefix));if(!effectEntry)return held('UNSUPPORTED_EFFECT');
 const effect=effectEntry[1],subject=targets.get(clause.slice(effectEntry[0].length));if(!subject)return held('UNSUPPORTED_SUBJECT');
 if((effect==='firefly-outline'&&subject!=='memory-lake-model')||(effect==='pollen-path'&&subject!=='mature-tree-model'))return held('MECHANISM_SUBJECT_MISMATCH');
 const fingerprint=hash(JSON.stringify([record.id,record.head,record.createdAt,record.interaction,'recipe-v1']));
 const root='db-'+fingerprint.slice(0,20),buildOrder={
 schemaVersion:'stephanos.spatial-build-order.v1',spatialBuildOrderId:root,intentId:root+'-intent',missionId:'dream-bubble-3790',planetId:'oneill-cylinder',regionId:'holodeck-table-preview',objectIds:[],operatorRequest:'Build one isolated tabletop preview from a retained dream.',interpretationSummary:trigger+' '+effect+' '+subject,designGenomeVersion:'dream-recipe-v1',researchRefs:['goal:3790','goal:1717'],requiredOutcome:'One bounded mathematical tabletop prototype, no live mutation.',assetClasses:['mesh'],codeClasses:[],dependencies:[],ownedResourceScopes:['region:oneill-cylinder/holodeck-table-preview'],allowedOperations:['GENERATE_ASSET','WRITE_SANDBOX','RUN_VALIDATION'],forbiddenOperations:['MERGE','DEPLOY','RUNTIME_MUTATE'],requiredAgents:['mesh'],performanceBudget:{frameTimeMs:11.1},comfortBudget:{flashingAllowed:false},licenceAndProvenanceRequirements:'Generated mathematical geometry; explicit preview-only source provenance.',previewRequirement:'REQUIRED',verificationContract:'Validate persistent identities, before/after trigger, stereo preview.',approvalRequirement:'OPERATOR_REQUIRED',rollbackTarget:{scope:'REGION',snapshotId:null,targetId:'holodeck-table-preview'},status:'DRAFT',createdAtUtc:record.createdAt};
 const validated=validateSpatialBuildOrder(buildOrder);if(!validated.valid)return held('BUILD_ORDER_INVALID:'+validated.errors.join(';'));
 const objects=[],seed=parseInt(fingerprint.slice(0,8),16),s=(seed%997)/997;
 function add(name,p,size,color,emission=0,reveal=false){
  const position=p.map((v,i)=>v+origin[i]);
  if(!p.every(Number.isFinite)||!size.every(v=>Number.isFinite(v)&&v>0&&v<=.82)||Math.abs(p[0])+size[0]/2>.42||p[1]-size[1]/2<0||p[1]+size[1]/2>.40||Math.abs(p[2])+size[2]/2>.31)throw Error('OUTSIDE_TABLE_MODEL');
  objects.push({id:root+'-'+name,p:position,size,color,emission,reveal});
 }
 add('base',[0,.025,0],[.82,.05,.60],[.12,.20,.23]);
 for(const x of [-.36,.36])for(const z of [-.25,.25])add('column-'+x+'-'+z,[x,.19,z],[.022,.34,.022],[.26,.55,.57]);
 for(const z of [-.25,.25]){for(const x of [-.21,0,.21])add('glass-mullion-'+z+'-'+x,[x,.18,z],[.009,.23,.012],[.12,.38,.40]);add('header-'+z,[0,.35,z],[.75,.025,.025],[.60,.75,.72]);}
 for(const x of [-.36,.36])add('roof-'+x,[x,.35,0],[.025,.025,.52],[.60,.75,.72]);
 if(subject==='memory-lake-model'){
  add('memory-lake',[0,.062,0],[.46,.022,.33],[.04,.30,.46],.08);
  for(let i=0;i<32;i++){const a=i*Math.PI/16,r=1+.13*Math.sin(3*a+s);add('firefly-'+i,[.24*r*Math.cos(a),.161+.007*Math.sin(5*a),.14*r*Math.sin(a)],[.021,.021,.021],[1,.72,.14],1,true);}
 }else{
  add('soil',[0,.061,0],[.49,.022,.36],[.18,.22,.11]);add('trunk',[0,.14,0],[.065,.16,.06],[.34,.23,.09]);add('crown',[0,.235,0],[.24,.105,.19],[.17,.43,.18]);
  for(let i=0;i<32;i++){const a=i*Math.PI/16,r=.16+.05*i/32;add('pollen-'+i,[r*Math.cos(a+s),.10+.17*i/32,r*.75*Math.sin(a+s)],[.022,.022,.022],[1,.72,.14],1,true);}
 }
 if(new Set(objects.map(x=>x.id)).size!==objects.length||objects.length>64)return held('INVALID_OBJECT_IDENTITIES');
 buildOrder.objectIds=objects.map(o=>o.id);
 const bound=validateSpatialBuildOrder(buildOrder);if(!bound.valid)return held('OBJECT_BINDING_INVALID:'+bound.errors.join(';'));
 return {status:'PREVIEW_PLANNED',recipeVersion:'v1',dreamId:record.id,sourceHead:record.head,rendererHead:RENDERER,sourceRecordHash:fingerprint,anchor:'existing-holodeck-table',trigger,effect,subject,target,objects,buildOrder,previewOnly:true,liveMutationAllowed:false,physics:'tabletop-model-only',glass:'open-frame-proxy',siteBinding:'preview anchor only; original title not live world placement'};
}


const scope='region:oneill-cylinder/holodeck-table-preview';
const sha=/^[0-9a-f]{40}$/;
const exactSha=value=>typeof value==='string'&&sha.test(value);
const dateMs=value=>typeof value==='string'?Date.parse(value):NaN;
// The owner passes bounded plain JSON only. Accessors/prototypes/cycles are not evidence.
const INVALID_EVIDENCE=Symbol('invalid-preview-evidence');
function captureEvidence(value,depth=0,state={seen:new WeakSet(),nodes:0}){
 if(++state.nodes>16384)return INVALID_EVIDENCE;
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='string')return value.length<=16384?value:INVALID_EVIDENCE;
 if(typeof value==='number')return Number.isFinite(value)?value:INVALID_EVIDENCE;
 if(!value||typeof value!=='object'||types.isProxy(value)||depth>8||state.seen.has(value))return INVALID_EVIDENCE;
 const proto=Object.getPrototypeOf(value),isArray=Array.isArray(value);
 if(isArray?proto!==Array.prototype:proto!==Object.prototype&&proto!==null)return INVALID_EVIDENCE;
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
 if(keys.length>128||keys.some(key=>typeof key!=='string'||!Object.hasOwn(descriptors[key],'value')))return INVALID_EVIDENCE;
 const length=isArray?descriptors.length?.value:0;
 if(isArray&&(!Number.isSafeInteger(length)||length<0||length>127||keys.length!==length+1||!Array.from({length},(_,i)=>String(i)).every(k=>Object.hasOwn(descriptors,k))))return INVALID_EVIDENCE;
 const out=isArray?[]:Object.create(null);
 state.seen.add(value);
 try{
  for(const key of keys){
   if(isArray&&key==='length')continue;
   const d=descriptors[key];
   if(!d.enumerable||['__proto__','constructor','prototype'].includes(key))return INVALID_EVIDENCE;
   const item=captureEvidence(d.value,depth+1,state);
   if(item===INVALID_EVIDENCE)return INVALID_EVIDENCE;
   out[key]=item;
  }
  return Object.freeze(out);
 }finally{state.seen.delete(value)}
}
const expectedProducerBlobs=Object.freeze({
  "bootstrap": "7389cbd588f648b325f1aff75f4744ef11c919a1",
  "loader": "2db560951a3464f525f5acb20ffae69f9b049717",
  "publisher": "5872fd5f40c3d74b04675cae74ac1d490f78be5f",
  "dream": "11eb6af75541fb1c996d49fc58f8c84ba65a9bdb",
  "language": "ed376fef1c5de5c907de2eeede517ca417494c42"
});
const expectedRendererBlobs=Object.freeze(Object.fromEntries([
  [
    "apps/spatial-bridge/bridge-state.v0.json",
    "15ac4e1cc6272a8e6a9ce87d2aca34423d6eb8e5"
  ],
  [
    "apps/spatial-bridge/companion-static-geometry-v1.mjs",
    "881e55007930cb58546cd3180b3d2f38a73b81e4"
  ],
  [
    "apps/spatial-bridge/gate-exterior-batch.mjs",
    "42f12f0c5a1909d68824df8c481ea75799c2f750"
  ],
  [
    "apps/spatial-bridge/gate-exterior-owner.mjs",
    "a6fdca418f05d3e5937dfffc231814357bb8c420"
  ],
  [
    "apps/spatial-bridge/gate-local-sound-pilot.mjs",
    "6802c6961b91fdb58ac5a1f712a5beb96eec12fa"
  ],
  [
    "apps/spatial-bridge/gate-room-geometry-v1.mjs",
    "a727b1885daae26e6d317aa73a95d049c531be35"
  ],
  [
    "apps/spatial-bridge/holodeck-audio-v1.mjs",
    "398f170950022e7a87daaa354efd5aafedbcbd40"
  ],
  [
    "apps/spatial-bridge/holodeck-baseline-v0.mjs",
    "707eefb02d6521fc2ea04ebb47a331eaf5f8725b"
  ],
  [
    "apps/spatial-bridge/holodeck-collision-v1.mjs",
    "04d0320eb9c3ba9d86872291136188f5ca416bef"
  ],
  [
    "apps/spatial-bridge/holodeck-comfort-v1.mjs",
    "f97ff8c53da2e82b78146b607faa27c23e1be671"
  ],
  [
    "apps/spatial-bridge/holodeck-corridor-integration-v1.mjs",
    "d68eee02fc293f0b53bb1bfe6924b56e6dc0bd2b"
  ],
  [
    "apps/spatial-bridge/holodeck-cube-interaction-v1.mjs",
    "610e69e8e626503459505535e687953c80cd7dd0"
  ],
  [
    "apps/spatial-bridge/holodeck-cube-physics-v1.mjs",
    "10fef1a53cf9938adf501b4f1f95835fd0c041e3"
  ],
  [
    "apps/spatial-bridge/holodeck-cube-scene-v1.mjs",
    "78ff883d3c1b200cf3649662600fd0fb601c0441"
  ],
  [
    "apps/spatial-bridge/holodeck-cube-store-v1.mjs",
    "f14a28f417618f0cad72d6091611362fb4b609c0"
  ],
  [
    "apps/spatial-bridge/holodeck-display-renderer-v1.mjs",
    "f0747716f39de976a098479e53c13074ab2a3ef7"
  ],
  [
    "apps/spatial-bridge/holodeck-furniture-bounds-v1.mjs",
    "ced4b97d780d93cb5aa589826bbc10f5a5e048b9"
  ],
  [
    "apps/spatial-bridge/holodeck-furniture-v1.mjs",
    "2079853ed8d52426de5da5fce6440b973f9b5321"
  ],
  [
    "apps/spatial-bridge/holodeck-gate-room-v1.mjs",
    "82ca0776435471637148ddad37d6fcb76fd95034"
  ],
  [
    "apps/spatial-bridge/holodeck-keycaps-v1.mjs",
    "b4dcdc0038f160f7f7b75e2020676b8570f7cf9c"
  ],
  [
    "apps/spatial-bridge/holodeck-layout-v1.mjs",
    "474b80cca36684dc67253869150cb6d26461213c"
  ],
  [
    "apps/spatial-bridge/holodeck-locomotion-v1.mjs",
    "f1557bdde66cc882dc09aa1d084f2f0d4a942969"
  ],
  [
    "apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs",
    "e80d70bbcc51ffffd55e5d98e6441507a9157ab1"
  ],
  [
    "apps/spatial-bridge/holodeck-panels-v1.mjs",
    "90fb305bf2bc2da81d455a07b52ef3caeac3d849"
  ],
  [
    "apps/spatial-bridge/holodeck-room-v1.mjs",
    "ca17bd905b89b376ece9a47b416a415e111425b6"
  ],
  [
    "apps/spatial-bridge/holodeck-screen-input-v1.mjs",
    "4e94b5aed33ac35743d867fd3e0a75f616aef164"
  ],
  [
    "apps/spatial-bridge/holodeck-screen-v1.mjs",
    "c7263ad9a03ae5fc03437e1dc5f026d12f9f9be9"
  ],
  [
    "apps/spatial-bridge/holodeck-window-client-v1.mjs",
    "5af2ac292238901282003bb6b6802f8193bd73c5"
  ],
  [
    "apps/spatial-bridge/index.html",
    "185c6b86b4276c5de6a15f1e5a610bb378e4ee70"
  ],
  [
    "apps/spatial-bridge/living-deck-closed-freight-demo-v1.mjs",
    "351b8cd47caf56c47674f3ba725c5207ada47449"
  ],
  [
    "apps/spatial-bridge/living-deck-expanded-dome-preview.mjs",
    "7effb5e402981f0d72a8d662e1f78248e1e5ca41"
  ],
  [
    "apps/spatial-bridge/living-deck-freight-shaft-prototype.mjs",
    "f138515e83c879feeb7b83bad7b91f7607ffffd1"
  ],
  [
    "apps/spatial-bridge/living-deck-geometry-prototype.mjs",
    "a7934a481dad2b3dd4ee849b6b0328508d6408e8"
  ],
  [
    "apps/spatial-bridge/living-deck-side-aperture-prototype.mjs",
    "fde0a19efbf5b17672cb789e7e93c02d650a409b"
  ],
  [
    "apps/spatial-bridge/living-deck-support-prototype.mjs",
    "fd852b33eae135dead7284748f7f0ceb7f1d9033"
  ],
  [
    "apps/spatial-bridge/living-deck-swept-body-prototype.mjs",
    "7839f9f3804a728e866fdfc2e452ccb8be1849e3"
  ],
  [
    "apps/spatial-bridge/living-deck-world-v1.mjs",
    "76b64f99d7c270d5762dfe01b566a2425072b27e"
  ],
  [
    "apps/spatial-bridge/living-dome-preview-entry.mjs",
    "0320da271544c39d42372562cc075d3a77c77ccb"
  ],
  [
    "apps/spatial-bridge/living-dome-preview.html",
    "892b6c960f24d0efc9fbd45ecdf5421931db8c49"
  ],
  [
    "apps/spatial-bridge/manifest.webmanifest",
    "8148e3abf513d65e5dc350eae6a27dfb4391418c"
  ],
  [
    "apps/spatial-bridge/manufacturing-deck-world-v1.mjs",
    "e5165ff8ca1fef70bea14c6bb424a4482ea7d961"
  ],
  [
    "apps/spatial-bridge/offline.html",
    "7cec8aa6be74f82362dc132f65a5a954a715f842"
  ],
  [
    "apps/spatial-bridge/oneill-pass-plan.mjs",
    "1c3f1b2368508154d6d7b5ea0863d4cc7b30643f"
  ],
  [
    "apps/spatial-bridge/preview-camera-controls.mjs",
    "5c6e10c6c57e9fca1c55217f183dc368e65096a7"
  ],
  [
    "apps/spatial-bridge/procedural-oneill.mjs",
    "ec88bace561a5553d2430d5a03b1c99ba4b28a0b"
  ],
  [
    "apps/spatial-bridge/quest-entry.html",
    "f5779ede56004c8107c75c612bb5f7a344a7060b"
  ],
  [
    "apps/spatial-bridge/service-worker.js",
    "9d08ebeb3f867113ff62837f81f52b061570d79b"
  ],
  [
    "apps/spatial-bridge/spatial-telemetry-client.mjs",
    "80ce8313aaa272cb780918b4d7224fd8b65cc24c"
  ],
  [
    "apps/spatial-bridge/spatial-virtual-printer-bay-shell.mjs",
    "90f61bc53555060387afda04a86a8f3174b5eb7d"
  ],
  [
    "apps/spatial-bridge/spatial-virtual-printer-placed-v1.mjs",
    "d32050ba1b4fb936f195c92e500685cc644917e0"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/glb-loader-v1.mjs",
    "ff32922efae53841c99ead22ff973ce2efa16d1e"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/holodeck-companions-3d-v1.mjs",
    "9e8b86c2f398e9521e7117e29e89339177c7db72"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/lobster-clip-selector.mjs",
    "4467ff1e0ec4ccfb1df66c16c231e28925993bcc"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/lobster-room-geometry.mjs",
    "9afa9becba0c3c19e2ebedc566690c02905c0fcb"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/lobster-sample-adapter.mjs",
    "f5209555267b71b26caee8d6c88c2a12eeb3c61a"
  ],
  [
    "apps/spatial-bridge/tools/companion-offline-preview/model-admission.mjs",
    "3644c1852c391101e4bf36968faa17eaf46d4429"
  ],
  [
    "apps/spatial-bridge/tools/freight-lift-offline-preview/model.mjs",
    "30725526ea8c0167ae604508c054f945324ca745"
  ],
  [
    "shared/runtime/backendClient.mjs",
    "9619ee8460930b0a4fb0e59a0660bbe9a49a64ae"
  ],
  [
    "shared/runtime/commandDeckDestination.mjs",
    "59b0c544facbbc316f0f371f27360e99a162dcee"
  ],
  [
    "shared/runtime/commandDeckReturnButton.mjs",
    "40781067288ddcc27845131bf7acc1ac345c5596"
  ],
  [
    "shared/runtime/commandDeckReturnControls.mjs",
    "5ba6129a8763c2c2511c098fc12f895894d4f12c"
  ],
  [
    "shared/runtime/stephanosHomeNode.mjs",
    "4e28395f19114301257b698cbd6dab0247115130"
  ],
  [
    "shared/vr/spatialWorkspaceTelemetryContractV1.mjs",
    "0295ba34b3daf01eaba51b6ec04d5cf7b810cb72"
  ]
]));
const exactMap=(supplied,expected)=>!!supplied&&typeof supplied==='object'&&!Array.isArray(supplied)&&Object.keys(supplied).length===Object.keys(expected).length&&Object.keys(expected).every(k=>Object.hasOwn(supplied,k)&&supplied[k]===expected[k]);
// Input must be real evidence already authenticated by the incumbent owner.
// This checks tuple consistency, exact source compatibility, and a single saved
// record, not signatures, authority, or the authenticity of caller-provided JSON.
function checkCapturedDreamPreviewEvidence(record,producer,renderer){
 if(record===INVALID_EVIDENCE||!record||!exactSha(record.head)||typeof record.createdAt!=='string'||!Number.isFinite(dateMs(record.createdAt)))return held('RECORD_INVALID');
 if(producer===INVALID_EVIDENCE||renderer===INVALID_EVIDENCE)return held('EVIDENCE_NOT_PLAIN_DATA');
 const h=record.head, at=dateMs(record.createdAt), p=producer?.listener, r=producer?.dreamReport, b=producer?.beacon, i=producer?.runtimeIdentity;
 const start=dateMs(p?.startedUtc), observed=dateMs(producer?.observedUtc), commandObserved=dateMs(p?.canonicalCommandObservedUtc), beaconObserved=dateMs(b?.observedAtUtc);
 const reportWritten=dateMs(r?.fileLastWriteUtc);
 if(producer?.head!==h||producer?.healthSchema!=='stephanos.backend-health.v1'||
    i?.schemaVersion!=='stephanos.backend-runtime-identity.v1'||i?.runtimeId!=='stephanos-battle-bridge-backend'||i.sourceHead!==h||
    p?.canonicalExecutable!==true||p?.canonicalProcessBoundBootstrapCommand!==true||p.name!=='node'||!Number.isSafeInteger(p.id)||p.id<=0||
    ![start,observed,commandObserved,beaconObserved,reportWritten].every(Number.isFinite)||start>at||
    commandObserved<observed||commandObserved-observed>60_000||
    r?.head!==h||r?.state!=='SAVED'||r.latest!==at||!Number.isSafeInteger(r.at)||r.at<at||r.at!==reportWritten||r.at>observed||
    !Number.isSafeInteger(r.matching)||!Number.isSafeInteger(r.localMatching)||r.localMatching<=0||r.matching<r.localMatching||
    !Number.isSafeInteger(r.totalLocal)||!Number.isSafeInteger(r.total)||r.totalLocal<r.localMatching||r.total<r.totalLocal||
    b?.postSyncBackendExactHeadProof!==true||!Number.isSafeInteger(b.currentHeadLocalTrigram)||b.currentHeadLocalTrigram!==r.localMatching||
    dateMs(b.latestSavedUtc)!==at||beaconObserved<r.at||beaconObserved>observed||
    !exactMap(producer.code,expectedProducerBlobs))return held('PRODUCER_EVIDENCE_UNBOUND');
 if(!renderer||!exactSha(renderer.head)||!exactMap(renderer.blobs,expectedRendererBlobs))return held('RENDERER_SOURCE_UNBOUND');
 return {status:'EVIDENCE_COMPATIBLE_DRAFT_ONLY',sourceHead:h,rendererHead:renderer.head,sourceEvidenceAuthenticityChecked:false,staticRendererOnly:true,liveMutationAllowed:false};
}
export function checkDreamPreviewEvidence(record,producer,renderer){
 return checkCapturedDreamPreviewEvidence(captureEvidence(record),captureEvidence(producer),captureEvidence(renderer));
}
const planned=new WeakSet();
function freezeDeep(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freezeDeep(v);Object.freeze(x)}return x}
export function planDreamPreview(record,producerEvidence,rendererEvidence){
 const capturedRecord=captureEvidence(record);
 const binding=checkCapturedDreamPreviewEvidence(capturedRecord,captureEvidence(producerEvidence),captureEvidence(rendererEvidence));
 if(binding.status!=='EVIDENCE_COMPATIBLE_DRAFT_ONLY')return binding;
 const descriptor=compileTyped(capturedRecord,binding);
 if(descriptor.status==='PREVIEW_PLANNED'){
   descriptor.evidenceClass=binding.status;
   descriptor.sourceEvidenceAuthenticityChecked=false;
   descriptor.staticRendererOnly=true;
   freezeDeep(descriptor);
   planned.add(descriptor);
 }
 return descriptor;
}
// Desired state only: caller must independently resolve existing canonical lane
// reservation and renderer release and retire/release prior scope before replacement.
export function planDreamPreviewSelection(active,next){
 if(active!==null&&active!==undefined&&!planned.has(active))return {status:'HELD_ACTIVE_IDENTITY_UNPROVEN',active};
 if(!planned.has(next)||next.status!=='PREVIEW_PLANNED'||next.previewOnly!==true||next.liveMutationAllowed!==false||
 !next.buildOrder||next.buildOrder.ownedResourceScopes.length!==1||next.buildOrder.ownedResourceScopes[0]!==scope||
 !validateSpatialBuildOrder(next.buildOrder).valid||JSON.stringify(next.buildOrder.objectIds)!==JSON.stringify(next.objects.map(o=>o.id)))
 return {status:'HELD_UNCHANGED',active};
 if(active?.sourceRecordHash===next.sourceRecordHash&&active.rendererHead===next.rendererHead)return {status:'DUPLICATE_NOOP',active};
 if(active)return {status:'WAITING_RETIRE_AND_CANONICAL_LEASE',active,next};
 return {status:'WAITING_CANONICAL_LEASE',active:null,next};
}

// Pure adapter to the existing #1760 M3 lane planner. A compatible lease-shaped
// receipt is NOT an authenticated reservation or permission to execute.
const laneAuthority=Object.freeze({leaseIssueAllowed:false,leaseSeizureAllowed:false,
 reservationWriteAllowed:false,sandboxWriteAllowed:false,registryMutationAllowed:false,
 rendererActivationAllowed:false,liveMutationAllowed:false});
export function planDreamPreviewLaneAdmission(active,next,input,lease=null,nowMs=Date.now()){
 const selection=planDreamPreviewSelection(active,next);
 const result=(status,extra={})=>freezeDeep({status,...extra,previewOnly:true,
  ownerEvidenceAuthenticityChecked:false,canonicalReservationProven:false,
  mayBeginAgentWrites:false,authority:laneAuthority});
 if(selection.status!=='WAITING_CANONICAL_LEASE')return result(selection.status);
 const data=captureEvidence(input);
 if(data===INVALID_EVIDENCE||!data||Array.isArray(data)||
   Object.keys(data).some(k=>!['baseSha','headSha','branch','inventorySnapshot'].includes(k))||
   !exactSha(data.baseSha)||!exactSha(data.headSha)||data.headSha!==next.rendererHead||
   typeof data.branch!=='string')return result('HELD_INVALID_LANE_SOURCE');
 const order=next.buildOrder;
 const maxLanes=data.inventorySnapshot?.maxLanes;
 const planningContext=Number.isSafeInteger(maxLanes)&&maxLanes>0?{...data,maxLanes}:data;
 let prepared,plan;
 try{prepared=createSpatialIsolatedLaneCandidate(order,planningContext);plan=planSpatialIsolatedLaneAdmission(order,planningContext);}
 catch{return result('HELD_INVALID_LANE_INVENTORY')}
 const lineage={dreamId:next.dreamId,sourceRecordHash:next.sourceRecordHash,
  rendererHead:next.rendererHead,spatialBuildOrderId:order.spatialBuildOrderId,
  objectIds:[...order.objectIds],laneCandidate:prepared.candidate,lanePlan:plan};
 if(plan.status!=='ADMITTED_TO_CANONICAL_LEASE_AUTHORITY')return result(plan.status,lineage);
 let projection;
 try{projection=projectConstructionReservationInventory(prepared.candidate,data.inventorySnapshot);}
 catch{return result('HELD_CANONICAL_INVENTORY_CONTEXT',lineage)}
 if(!projection?.ok)return result('HELD_CANONICAL_INVENTORY_CONTEXT',lineage);
 if(lease===null)return result('WAITING_CANONICAL_LEASE',lineage);
 const receipt=captureEvidence(lease);
 if(receipt===INVALID_EVIDENCE||!receipt||!prepared.candidate||
    receipt.goalId!==prepared.candidate.goalId||receipt.state!==prepared.candidate.state||
    !Array.isArray(receipt.ownedPaths)||receipt.ownedPaths.length!==0||
    typeof receipt.inventoryFingerprint!=='string'||receipt.inventoryFingerprint!==projection.inventoryFingerprint||
    typeof receipt.reservationId!=='string'||! /^[a-z0-9][a-z0-9._:-]{0,79}$/i.test(receipt.reservationId)||
    !Number.isFinite(nowMs)||!Number.isFinite(dateMs(receipt.issuedAt))||
    !Number.isFinite(dateMs(receipt.expiresAt))||dateMs(receipt.issuedAt)>nowMs+60_000||
    dateMs(receipt.expiresAt)<=dateMs(receipt.issuedAt)||dateMs(receipt.expiresAt)-dateMs(receipt.issuedAt)>86_400_000)return result('HELD_LEASE_RECEIPT_MISMATCH',lineage);
 try{assertSpatialAgentWriteMayBegin(plan,receipt,{nowMs});}
 catch{return result('HELD_LEASE_RECEIPT_MISMATCH',lineage)}
 return result('LEASE_SHAPE_COMPATIBLE_DRAFT_ONLY',lineage);
}

// Advisory tabletop design proof only. No site selection, load rating,
// reservation, construction or runtime mutation authority.
export function assessCylinderSupportedEnvelopeV1(proposal) {
  const hold=reason=>Object.freeze({status:'GEOMETRY_INCONSISTENT',reason,siteBinding:'UNPROVEN',structuralCapacity:'UNPROVEN',buildability:'UNKNOWN',previewOnly:true});
  // Bind the tested analytic envelope to the existing procedural habitat specification.
  const {radiusM:R,halfLengthM:L}=HABITAT_SPEC;
  if(!Number.isFinite(R)||R<=0||!Number.isFinite(L)||L<=0)return hold('HABITAT_SPEC_UNPROVEN');
  // Reuse the existing planner's passive own-data snapshot. No accessors,
  // proxies, exotic prototypes or mutable caller fields enter the arithmetic.
  const value=captureEvidence(proposal);
  const keys=['angleRad','axialCenterM','widthM','depthM','heightM','floorInwardM','cornerSupports'];
  if(value===INVALID_EVIDENCE||!value||typeof value!=='object'||Array.isArray(value)||
     Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))return hold('PASSIVE_PROPOSAL_REQUIRED');
  if(keys.slice(0,-1).some(k=>typeof value[k]!=='number'||!Number.isFinite(value[k])))return hold('FINITE_GEOMETRY_REQUIRED');
  const {angleRad,axialCenterM,widthM,depthM,heightM,floorInwardM}=value;
  if(Math.abs(angleRad)>Math.PI||widthM<=0||widthM>=2*R||depthM<=0||heightM<=0||floorInwardM<0)return hold('ENVELOPE_RANGE');
  const halfWidth=widthM/2,halfDepth=depthM/2;
  const start=axialCenterM-halfDepth,end=axialCenterM+halfDepth,top=floorInwardM+heightM;
  if(!(halfWidth>0&&halfDepth>0&&start<axialCenterM&&axialCenterM<end&&top>floorInwardM)||
      R+halfWidth===R||L+halfDepth===L||R-floorInwardM===R-top||
      !Number.isFinite(top))return hold('NUMERICALLY_UNRESOLVED_GEOMETRY');
  if(start<=-L||end>=L)return hold('AXIAL_ENDCAP_CLEARANCE');
  const radialEdge=Math.sqrt(R*R-halfWidth*halfWidth);
  // Stable sagitta avoids subtracting nearly equal values for small footprints.
  const requiredFloorInwardM=halfWidth*halfWidth/(R+radialEdge);
  if(!Number.isFinite(radialEdge)||radialEdge>=R||!(requiredFloorInwardM>0))return hold('NUMERICALLY_UNRESOLVED_GEOMETRY');
  // Entire tangent rectangular section lies in the convex cylinder only when
  // all four x-y corners do, including the far upper edge.
  if(floorInwardM<requiredFloorInwardM||top>R+radialEdge)return hold('HULL_INTERSECTION');
  const supports=value.cornerSupports;
  if(!Array.isArray(supports)||supports.length!==4)return hold('FOUR_CORNER_SUPPORTS_REQUIRED');
  const expected=new Set(['--','-+','+-','++']),EPS=1e-6;
  for(let i=0;i<4;i++) {
    const support=supports[i];
    if(!support||typeof support!=='object'||Array.isArray(support)||Object.keys(support).length!==3||
      !['corner','footInwardM','headInwardM'].every(k=>Object.hasOwn(support,k)))return hold('PASSIVE_SUPPORT_REQUIRED');
    if(!expected.delete(support.corner))return hold('DUPLICATE_OR_UNKNOWN_CORNER');
    const {footInwardM,headInwardM}=support;
    if(typeof footInwardM!=='number'||typeof headInwardM!=='number'||!Number.isFinite(footInwardM)||!Number.isFinite(headInwardM))return hold('FINITE_SUPPORT_REQUIRED');
    // Check contact with the analytic inner shell and with the floor. The
    // supporting segment runs inward, never extends through the hull.
    if(footInwardM<requiredFloorInwardM||footInwardM>requiredFloorInwardM+EPS||
       headInwardM<footInwardM||Math.abs(headInwardM-floorInwardM)>EPS)return hold('SUPPORT_CONTACT_UNPROVEN');
  }
  if(expected.size!==0)return hold('FOUR_CORNER_SUPPORTS_REQUIRED');
  return Object.freeze({status:'ANALYTIC_ENVELOPE_COMPATIBLE',requiredFloorInwardM,
    footHeightM:floorInwardM-requiredFloorInwardM,siteBinding:'UNPROVEN',
    structuralCapacity:'UNPROVEN',buildability:'UNKNOWN',previewOnly:true});
}