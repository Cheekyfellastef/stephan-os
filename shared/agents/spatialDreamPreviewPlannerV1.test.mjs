import test from 'node:test';
import { projectConstructionReservationInventory } from './boundedParallelConstructionLanesV1.mjs';
import assert from 'node:assert/strict';
import {checkDreamPreviewEvidence,planDreamPreview,planDreamPreviewSelection,planDreamPreviewLaneAdmission} from './spatialDreamPreviewPlannerV1.mjs';
const sourceHead='1'.repeat(40),rendererHead='2'.repeat(40);
const producerBlobs={
  "bootstrap": "7389cbd588f648b325f1aff75f4744ef11c919a1",
  "loader": "2db560951a3464f525f5acb20ffae69f9b049717",
  "publisher": "5872fd5f40c3d74b04675cae74ac1d490f78be5f",
  "dream": "11eb6af75541fb1c996d49fc58f8c84ba65a9bdb",
  "language": "ed376fef1c5de5c907de2eeede517ca417494c42"
};
const rendererBlobs=Object.fromEntries([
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
]);
const mk=(slot,interaction,head=sourceHead)=>({id:'DB-3790-'+slot,slot,createdAt:new Date(slot*1800000).toISOString(),head,status:'concept',source:'local-trigram-v1',interaction});
// Fictitious slots from the public compiler grammar only; no journal access.
const trigger='Each time you study the greenhouse glass';
const effectA='a colony of fireflies reveals the shape of ';
const effectB='a cloud of pollen follows the path of ';
const targetA='a lake that remembers every crossing';
const targetB='the oldest tree in the valley';
const a=mk(11,[trigger,effectA+targetA+'.'].join(', '));
const b=mk(12,[trigger,effectB+targetB+'.'].join(', '));
const c=mk(13,'When you open a door, a ring of lamps shows a blue object.');
function evidence(record){
 const t=Date.parse(record.createdAt),h=record.head,iso=n=>new Date(n).toISOString();
 return {observedUtc:iso(t+5000),head:h,healthSchema:'stephanos.backend-health.v1',
 runtimeIdentity:{schemaVersion:'stephanos.backend-runtime-identity.v1',runtimeId:'stephanos-battle-bridge-backend',sourceHead:h},
 listener:{id:1,name:'node',startedUtc:iso(t-1000),canonicalExecutable:true,canonicalProcessBoundBootstrapCommand:true,canonicalCommandObservedUtc:iso(t+6000)},
 dreamReport:{head:h,state:'SAVED',at:t+100,matching:1,localMatching:1,latest:t,fileLastWriteUtc:iso(t+100),total:1,totalLocal:1},
 beacon:{observedAtUtc:iso(t+1000),postSyncBackendExactHeadProof:true,currentHeadLocalTrigram:1,latestSavedUtc:iso(t)},code:{...producerBlobs}};
}
const renderer={head:rendererHead,blobs:rendererBlobs};
const compile=(r)=>planDreamPreview(r,evidence(r),renderer);
test('synthetic exact evidence produces only DRAFT bounded geometry and complete object IDs',()=>{for(const [r,n] of [[a,48],[b,50]]){const x=compile(r);assert.equal(x.status,'PREVIEW_PLANNED');assert.equal(x.objects.length,n);assert.deepEqual(x.buildOrder.objectIds,x.objects.map(o=>o.id));assert.equal(x.sourceHead,r.head);assert.equal(x.rendererHead,rendererHead);assert.equal(x.buildOrder.status,'DRAFT');assert.equal(x.previewOnly,true);assert.equal(x.liveMutationAllowed,false);assert.equal(x.sourceEvidenceAuthenticityChecked,false);assert.equal(x.staticRendererOnly,true);assert.deepEqual(x.buildOrder.forbiddenOperations,['MERGE','DEPLOY','RUNTIME_MUTATE']);}});
test('no hard-coded head: different exact evidence tuple yields DRAFT, no authority',()=>{const r={...a,head:'3'.repeat(40)};const x=compile(r);assert.equal(x.sourceHead,r.head);assert.equal(x.status,'PREVIEW_PLANNED');assert.notEqual(x.sourceRecordHash,compile(a).sourceRecordHash)});
test('missing or different producer evidence held',()=>{assert.equal(planDreamPreview(a,null,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND');assert.equal(planDreamPreview(a,evidence(b),renderer).reason,'PRODUCER_EVIDENCE_UNBOUND')});
test('old diagnostic or synthetic green alone cannot bind exact record',()=>{const p=evidence(a);p.dreamReport.state='HISTORICAL';assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND');assert.equal(planDreamPreview(a,{qualified:true},renderer).reason,'PRODUCER_EVIDENCE_UNBOUND')});
test('loaded bootstrap missing or process start after save refused',()=>{let p=evidence(a);p.listener.canonicalProcessBoundBootstrapCommand=false;assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND');p=evidence(a);p.listener.startedUtc=new Date(Date.parse(a.createdAt)+1000).toISOString();assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND')});
test('producer report and beacon mismatches held',()=>{let p=evidence(a);p.dreamReport.latest+=1;assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND');p=evidence(a);p.beacon.postSyncBackendExactHeadProof=false;assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND')});
test('changed producer code rejected even with same claimed head',()=>{const p=evidence(a);p.code.loader='4'.repeat(40);assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND')});
test('renderer exact static source map mismatch rejected',()=>{assert.equal(planDreamPreview(a,evidence(a),{...renderer,blobs:{...renderer.blobs,'unknown-extra':'5'.repeat(40)}}).reason,'RENDERER_SOURCE_UNBOUND');let bad={...renderer.blobs};delete bad['apps/spatial-bridge/procedural-oneill.mjs'];assert.equal(planDreamPreview(a,evidence(a),{...renderer,blobs:bad}).reason,'RENDERER_SOURCE_UNBOUND')});
test('record slot timestamp must match',()=>{const r={...a,slot:99,id:'DB-3790-99'};assert.equal(compile(r).reason,'SOURCE_HEAD_OR_SLOT_UNBOUND')});
test('unsupported sample held and old preview unchanged',()=>{const A=compile(a),C=compile(c);assert.equal(C.reason,'UNSUPPORTED_TRIGGER');assert.equal(planDreamPreviewSelection(A,C).active,A)});
test('no active preview before existing canonical lease',()=>{const A=compile(a);assert.deepEqual(planDreamPreviewSelection(null,A),{status:'WAITING_CANONICAL_LEASE',active:null,next:A})});
test('duplicate deterministic no-op, different compatible renderer head needs retirement',()=>{const A=compile(a);assert.equal(planDreamPreviewSelection(A,compile(a)).status,'DUPLICATE_NOOP');const R=planDreamPreview(a,evidence(a),{...renderer,head:'6'.repeat(40)});assert.equal(planDreamPreviewSelection(A,R).status,'WAITING_RETIRE_AND_CANONICAL_LEASE')});
test('fixture A-B-A returns exact one slot plans, not granted leases',()=>{const A=compile(a),B=compile(b),replace=planDreamPreviewSelection(A,B);assert.equal(replace.status,'WAITING_RETIRE_AND_CANONICAL_LEASE');assert.equal(replace.active,A);const next=planDreamPreviewSelection(replace.next,compile(a));assert.deepEqual(next.next,A);assert.equal(next.active,B)});
test('reject foreign or tampered descriptor and deep freeze',()=>{const A=compile(a),B=compile(b);assert.equal(planDreamPreviewSelection(A,structuredClone(B)).status,'HELD_UNCHANGED');assert.equal(planDreamPreviewSelection(structuredClone(A),B).status,'HELD_ACTIVE_IDENTITY_UNPROVEN');assert.throws(()=>A.objects[0].p[0]=0,TypeError);assert(Object.isFrozen(A.buildOrder.objectIds))});
test('evidence check itself cannot confer authority',()=>{const v=checkDreamPreviewEvidence(a,evidence(a),renderer);assert.equal(v.status,'EVIDENCE_COMPATIBLE_DRAFT_ONLY');assert.equal(v.sourceEvidenceAuthenticityChecked,false);assert.equal(v.liveMutationAllowed,false);assert.equal(v.staticRendererOnly,true)});

test('accessors are not invoked or treated as evidence',()=>{let touched=false;const p=evidence(a);Object.defineProperty(p,'head',{get(){touched=true;return sourceHead}});assert.equal(planDreamPreview(a,p,renderer).reason,'EVIDENCE_NOT_PLAIN_DATA');assert.equal(touched,false)});

test('optional plain receipt notes accepted, sparse or accessor arrays refused',()=>{const p=evidence(a);p.qualifiers=['Synthetic evidence only'];assert.equal(planDreamPreview(a,p,renderer).status,'PREVIEW_PLANNED');p.qualifiers=new Array(2);assert.equal(planDreamPreview(a,p,renderer).reason,'EVIDENCE_NOT_PLAIN_DATA')});

// Exact source manifest captured from protected 3ef5cd051f12202b0d90993ac547028285a1ff5d.
// A synthetic compatibility result still grants no renderer activation or mission lease.
test('complete refreshed roster is draft-only; every omitted or modified member is refused',()=>{
 const p=evidence(a), assertion=blobs=>assert.equal(checkDreamPreviewEvidence(a,p,{...renderer,blobs}).reason,'RENDERER_SOURCE_UNBOUND');
 assert.equal(Object.keys(rendererBlobs).length,63);
 const accepted=checkDreamPreviewEvidence(a,p,renderer);
 assert.equal(accepted.status,'EVIDENCE_COMPATIBLE_DRAFT_ONLY');assert.equal(accepted.sourceEvidenceAuthenticityChecked,false);assert.equal(accepted.liveMutationAllowed,false);
 for(const key of Object.keys(rendererBlobs)){let missing={...rendererBlobs};delete missing[key];assertion(missing);assertion({...rendererBlobs,[key]:'9'.repeat(40)});}
 assertion({...rendererBlobs,'unexpected-renderer.mjs':'9'.repeat(40)});
 assert.equal(planDreamPreviewSelection(null,compile(a)).status,'WAITING_CANONICAL_LEASE');
});
test('old roster and mixed old/current roster remain refused, including factory omitted',()=>{
 const old={"apps/spatial-bridge/companion-static-geometry-v1.mjs":"881e55007930cb58546cd3180b3d2f38a73b81e4","apps/spatial-bridge/gate-exterior-batch.mjs":"42f12f0c5a1909d68824df8c481ea75799c2f750","apps/spatial-bridge/gate-exterior-owner.mjs":"a6fdca418f05d3e5937dfffc231814357bb8c420","apps/spatial-bridge/gate-local-sound-pilot.mjs":"6802c6961b91fdb58ac5a1f712a5beb96eec12fa","apps/spatial-bridge/gate-room-geometry-v1.mjs":"fdc7ab8f8432ad8c83e062496ae26313146c51fc","apps/spatial-bridge/holodeck-audio-v1.mjs":"398f170950022e7a87daaa354efd5aafedbcbd40","apps/spatial-bridge/holodeck-baseline-v0.mjs":"617676f221e41d7289e67ab8ff54a2754ce92e77","apps/spatial-bridge/holodeck-collision-v1.mjs":"04d0320eb9c3ba9d86872291136188f5ca416bef","apps/spatial-bridge/holodeck-comfort-v1.mjs":"f97ff8c53da2e82b78146b607faa27c23e1be671","apps/spatial-bridge/holodeck-corridor-integration-v1.mjs":"e1882c95b293289be50bf5e1c2b4932e6795ad79","apps/spatial-bridge/holodeck-cube-interaction-v1.mjs":"610e69e8e626503459505535e687953c80cd7dd0","apps/spatial-bridge/holodeck-cube-physics-v1.mjs":"10fef1a53cf9938adf501b4f1f95835fd0c041e3","apps/spatial-bridge/holodeck-cube-scene-v1.mjs":"78ff883d3c1b200cf3649662600fd0fb601c0441","apps/spatial-bridge/holodeck-cube-store-v1.mjs":"f14a28f417618f0cad72d6091611362fb4b609c0","apps/spatial-bridge/holodeck-display-renderer-v1.mjs":"f0747716f39de976a098479e53c13074ab2a3ef7","apps/spatial-bridge/holodeck-furniture-bounds-v1.mjs":"ced4b97d780d93cb5aa589826bbc10f5a5e048b9","apps/spatial-bridge/holodeck-furniture-v1.mjs":"2079853ed8d52426de5da5fce6440b973f9b5321","apps/spatial-bridge/holodeck-gate-room-v1.mjs":"82ca0776435471637148ddad37d6fcb76fd95034","apps/spatial-bridge/holodeck-keycaps-v1.mjs":"b4dcdc0038f160f7f7b75e2020676b8570f7cf9c","apps/spatial-bridge/holodeck-layout-v1.mjs":"474b80cca36684dc67253869150cb6d26461213c","apps/spatial-bridge/holodeck-locomotion-v1.mjs":"9a5e3e59723249680c269fbb52012e5a125fca5a","apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs":"a617b03ecefa50f1c3b6f586f16fce65d1e4d216","apps/spatial-bridge/holodeck-panels-v1.mjs":"90fb305bf2bc2da81d455a07b52ef3caeac3d849","apps/spatial-bridge/holodeck-room-v1.mjs":"d2194ad8a5aeb993d02cedcae0d6d45a00d85aee","apps/spatial-bridge/holodeck-screen-input-v1.mjs":"4e94b5aed33ac35743d867fd3e0a75f616aef164","apps/spatial-bridge/holodeck-screen-v1.mjs":"c7263ad9a03ae5fc03437e1dc5f026d12f9f9be9","apps/spatial-bridge/holodeck-window-client-v1.mjs":"95798b3bddd72bf067cd7bb64953be4243f52e1e","apps/spatial-bridge/living-deck-closed-freight-demo-v1.mjs":"351b8cd47caf56c47674f3ba725c5207ada47449","apps/spatial-bridge/living-deck-expanded-dome-preview.mjs":"7effb5e402981f0d72a8d662e1f78248e1e5ca41","apps/spatial-bridge/living-deck-freight-shaft-prototype.mjs":"f138515e83c879feeb7b83bad7b91f7607ffffd1","apps/spatial-bridge/living-deck-geometry-prototype.mjs":"a7934a481dad2b3dd4ee849b6b0328508d6408e8","apps/spatial-bridge/living-deck-side-aperture-prototype.mjs":"fde0a19efbf5b17672cb789e7e93c02d650a409b","apps/spatial-bridge/living-deck-support-prototype.mjs":"fd852b33eae135dead7284748f7f0ceb7f1d9033","apps/spatial-bridge/living-deck-swept-body-prototype.mjs":"7839f9f3804a728e866fdfc2e452ccb8be1849e3","apps/spatial-bridge/living-deck-world-v1.mjs":"85257f7258a33610545cf0204fe5afbdcc549593","apps/spatial-bridge/living-dome-preview-entry.mjs":"0320da271544c39d42372562cc075d3a77c77ccb","apps/spatial-bridge/oneill-pass-plan.mjs":"1c3f1b2368508154d6d7b5ea0863d4cc7b30643f","apps/spatial-bridge/preview-camera-controls.mjs":"5c6e10c6c57e9fca1c55217f183dc368e65096a7","apps/spatial-bridge/procedural-oneill.mjs":"ec88bace561a5553d2430d5a03b1c99ba4b28a0b","apps/spatial-bridge/quest-entry.html":"76cf85f694068eae1a65bb520d863f46f8c892b0","apps/spatial-bridge/service-worker.js":"91143ee3efa5c51e802366737e2fd3e0e28431bd","apps/spatial-bridge/spatial-telemetry-client.mjs":"80ce8313aaa272cb780918b4d7224fd8b65cc24c","apps/spatial-bridge/spatial-virtual-printer-bay-shell.mjs":"90f61bc53555060387afda04a86a8f3174b5eb7d","apps/spatial-bridge/spatial-virtual-printer-placed-v1.mjs":"ccc1dca0bcaeb4554b2ba428ab412bb6393ff60e","shared/runtime/backendClient.mjs":"9619ee8460930b0a4fb0e59a0660bbe9a49a64ae","shared/runtime/commandDeckDestination.mjs":"60c01977e0e789da9a3e75362bf320d3a265d0c5","shared/runtime/commandDeckReturnButton.mjs":"40781067288ddcc27845131bf7acc1ac345c5596","shared/runtime/commandDeckReturnControls.mjs":"5ba6129a8763c2c2511c098fc12f895894d4f12c","shared/runtime/stephanosHomeNode.mjs":"4e28395f19114301257b698cbd6dab0247115130","shared/vr/spatialWorkspaceTelemetryContractV1.mjs":"0295ba34b3daf01eaba51b6ec04d5cf7b810cb72"};const p=evidence(a),assertion=blobs=>assert.equal(checkDreamPreviewEvidence(a,p,{...renderer,blobs}).reason,'RENDERER_SOURCE_UNBOUND');
 assertion(old);assertion({...rendererBlobs,...old});
 const missingFactory={...rendererBlobs};delete missingFactory['apps/spatial-bridge/manufacturing-deck-world-v1.mjs'];assertion(missingFactory);
 const bad={...rendererBlobs};Object.defineProperty(bad,'apps/spatial-bridge/quest-entry.html',{get(){throw Error('must not invoke')}});assert.equal(checkDreamPreviewEvidence(a,p,{...renderer,blobs:bad}).reason,'EVIDENCE_NOT_PLAIN_DATA');
});

test('previous worker generation cannot be mixed with the protected v43 roster',()=>{
 const previous={...rendererBlobs,'apps/spatial-bridge/service-worker.js':'b8c3651d8933232b48713cd9313b896ed2009f2b'};
 assert.equal(checkDreamPreviewEvidence(a,evidence(a),{...renderer,blobs:previous}).reason,'RENDERER_SOURCE_UNBOUND');
 assert.equal(checkDreamPreviewEvidence(a,evidence(a),renderer).status,'EVIDENCE_COMPATIBLE_DRAFT_ONLY');
});

test('active evidence proxy cannot substitute an incompatible producer source',()=>{
 let traps=0;const p=evidence(a);p.code.dream='f'.repeat(40);
 const code=new Proxy(p.code,{get(t,k,r){traps++;return k==='dream'?producerBlobs.dream:Reflect.get(t,k,r)},ownKeys(t){traps++;return Reflect.ownKeys(t)}});
 assert.equal(planDreamPreview(a,{...p,code},renderer).reason,'EVIDENCE_NOT_PLAIN_DATA');assert.equal(traps,0);
 const raw={...a};const active=new Proxy(raw,{get(t,k,r){traps++;return Reflect.get(t,k,r)}});
 assert.equal(planDreamPreview(active,evidence(a),renderer).reason,'RECORD_INVALID');assert.equal(traps,0);
});
const laneNow=Date.parse('2026-08-14T11:30:00.000Z');
const laneInput={baseSha:'3'.repeat(40),headSha:rendererHead,branch:'agent/dream-table-preview',
 inventorySnapshot:{constructionLanes:[],integrationLane:null,completedGoalIds:[],maxLanes:15}};
function fixtureLease(hold,inventory=laneInput.inventorySnapshot){
 const p=hold.lanePlan,c=hold.laneCandidate;
 return {schema:'Stephanos Bounded Construction Lease V1',laneId:p.laneId,goalId:c.goalId,
 branch:p.branch,baseSha:p.baseSha,headSha:p.headSha,state:c.state,
 issuedAt:'2026-08-14T11:29:00.000Z',expiresAt:'2026-08-14T12:29:00.000Z',
 ownedPaths:[],ownedContracts:[...p.resourceScopes],mergeAuthority:false,deploymentAuthority:false,
 approvalAuthority:false,leaseSeizureAllowed:false,runtimeMutationAllowed:false,
 reservationId:'synthetic-reservation',inventoryFingerprint:projectConstructionReservationInventory(c,inventory).inventoryFingerprint};
}
function noAuthority(x){
 assert.equal(x.mayBeginAgentWrites,false);assert.equal(x.canonicalReservationProven,false);
 assert.equal(x.ownerEvidenceAuthenticityChecked,false);assert.ok(Object.values(x.authority).every(v=>v===false));
}
test('actual M3 accepts exact frozen Dream order and retains every object identity but no lease',()=>{
 const A=compile(a),x=planDreamPreviewLaneAdmission(null,A,laneInput);
 assert.equal(x.status,'WAITING_CANONICAL_LEASE');assert.equal(x.lanePlan.status,'ADMITTED_TO_CANONICAL_LEASE_AUTHORITY');
 assert.deepEqual(x.objectIds,A.objects.map(o=>o.id));assert.equal(x.objectIds.length,48);
 assert.equal(x.spatialBuildOrderId,A.buildOrder.spatialBuildOrderId);
 assert.equal(x.rendererHead,A.rendererHead);assert.equal(x.sourceRecordHash,A.sourceRecordHash);
 assert.deepEqual(x.laneCandidate.ownership.contracts,['spatial-resource:region:oneill-cylinder/holodeck-table-preview']);
 assert.deepEqual(x.laneCandidate.ownership.paths,[]);assert.ok(Object.isFrozen(x.objectIds));noAuthority(x);
});
test('foreign clone, active replacement, wrong renderer source or missing inventory never admit',()=>{
 const A=compile(a),B=compile(b);
 for(const [active,next,input,status] of [
  [null,structuredClone(A),laneInput,'HELD_UNCHANGED'],
  [A,B,laneInput,'WAITING_RETIRE_AND_CANONICAL_LEASE'],
  [A,compile(a),laneInput,'DUPLICATE_NOOP'],
  [null,A,{...laneInput,headSha:'4'.repeat(40)},'HELD_INVALID_LANE_SOURCE'],
  [null,A,{...laneInput,inventorySnapshot:null},'BLOCKED_CONSTRUCTION_INVENTORY']
 ]){const x=planDreamPreviewLaneAdmission(active,next,input);assert.equal(x.status,status);noAuthority(x);}
});
test('actual occupied region causes canonical serial hold, not another lease',()=>{
 const A=compile(a),B=compile(b),x=planDreamPreviewLaneAdmission(null,A,laneInput);
 const active={...x.laneCandidate,state:'BUILDING'};
 const y=planDreamPreviewLaneAdmission(null,B,{...laneInput,inventorySnapshot:{...laneInput.inventorySnapshot,constructionLanes:[active]}});
 assert.equal(y.status,'WAITING_FOR_RESOURCE_LEASE');assert.equal(y.lanePlan.canonicalAdmission.status,'SERIAL_QUEUE');
 noAuthority(y);
});
test('exact synthetic current receipt shape remains non-authoritative; stale/wrong region/order refused',()=>{
 const A=compile(a),B=compile(b),x=planDreamPreviewLaneAdmission(null,A,laneInput),lease=fixtureLease(x);
 for(const [changed,status] of [
  [lease,'LEASE_SHAPE_COMPATIBLE_DRAFT_ONLY'],
  [{...lease,expiresAt:'2026-08-14T11:29:59.000Z'},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,issuedAt:'2026-08-14T11:32:00.000Z'},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,expiresAt:'2026-08-16T12:29:00.000Z'},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,reservationId:'../foreign'},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,ownedContracts:['spatial-resource:region:oneill-cylinder/living-room']},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,goalId:planDreamPreviewLaneAdmission(null,B,laneInput).laneCandidate.goalId},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,ownedPaths:['apps/spatial-bridge/quest-entry.html']},'HELD_LEASE_RECEIPT_MISMATCH'],
  [{...lease,runtimeMutationAllowed:true},'HELD_LEASE_RECEIPT_MISMATCH']
 ]){const y=planDreamPreviewLaneAdmission(null,A,laneInput,changed,laneNow);assert.equal(y.status,status);noAuthority(y);}
});

test('malformed passive dates and active lane or lease input never execute caller data',()=>{
 const A=compile(a);let traps=0;
 const p=evidence(a);p.observedUtc={toString:'invalid'};
 assert.equal(planDreamPreview(a,p,renderer).reason,'PRODUCER_EVIDENCE_UNBOUND');
 const active=new Proxy(laneInput,{get(t,k,r){traps++;return Reflect.get(t,k,r)}});
 assert.equal(planDreamPreviewLaneAdmission(null,A,active).status,'HELD_INVALID_LANE_SOURCE');
 const x=planDreamPreviewLaneAdmission(null,A,laneInput),lease=fixtureLease(x);
 const activeLease=new Proxy(lease,{ownKeys(t){traps++;return Reflect.ownKeys(t)}});
 assert.equal(planDreamPreviewLaneAdmission(null,A,laneInput,activeLease,laneNow).status,'HELD_LEASE_RECEIPT_MISMATCH');assert.equal(traps,0);
});

test('passive malformed dream identifiers are refused before regex coercion or slicing',()=>{
 for(const id of [{},[a.id],11,null,'','DB-3790-no','../DB-3790-11']){
  const record={...a,id};
  assert.equal(planDreamPreview(record,evidence(record),renderer).reason,'RECORD_INVALID');
 }
 const valid=compile(a);
 assert.equal(valid.status,'PREVIEW_PLANNED');assert.equal(valid.objects.length,48);
 assert.equal(valid.dreamId,a.id);assert.equal(valid.liveMutationAllowed,false);
});

test('lease shape comparison requires exact existing canonical inventory fingerprint and capacity',()=>{
 const A=compile(a),x=planDreamPreviewLaneAdmission(null,A,laneInput),receipt=fixtureLease(x);
 assert.equal(typeof receipt.inventoryFingerprint,'string');assert.notEqual(receipt.inventoryFingerprint,'synthetic-inventory');
 for(const wrong of ['synthetic-inventory','',null,undefined]){
  const y=planDreamPreviewLaneAdmission(null,A,laneInput,{...receipt,inventoryFingerprint:wrong},laneNow);
  assert.equal(y.status,'HELD_LEASE_RECEIPT_MISMATCH');noAuthority(y);
 }
 const staleContext={...laneInput,inventorySnapshot:{...laneInput.inventorySnapshot,completedGoalIds:['new-completed'],maxLanes:16}};
 const y=planDreamPreviewLaneAdmission(null,A,staleContext,receipt,laneNow);
 assert.equal(y.status,'HELD_LEASE_RECEIPT_MISMATCH');noAuthority(y);
 const staleHold=planDreamPreviewLaneAdmission(null,A,staleContext);
 const current=planDreamPreviewLaneAdmission(null,A,staleContext,fixtureLease(staleHold,staleContext.inventorySnapshot),laneNow);
 assert.equal(current.status,'LEASE_SHAPE_COMPATIBLE_DRAFT_ONLY');noAuthority(current);
 const incomplete={...laneInput,inventorySnapshot:{constructionLanes:[],integrationLane:null,completedGoalIds:[]}};
 const blocked=planDreamPreviewLaneAdmission(null,A,incomplete,receipt,laneNow);
 assert.equal(blocked.status,'HELD_CANONICAL_INVENTORY_CONTEXT');noAuthority(blocked);
});

test('advisory analytic cylinder envelope, passive inputs and numeric resolution',async()=>{
 const {SPEC:spec}=await import('../../apps/spatial-bridge/procedural-oneill.mjs');
 const {assessCylinderSupportedEnvelopeV1:evaluate}=await import('./spatialDreamPreviewPlannerV1.mjs');
 const tol=1e-8,R=spec.radiusM,L=spec.halfLengthM;
const sag=w=>(w/2)**2/(R+Math.sqrt(R*R-(w/2)**2));
const corners=['--','-+','+-','++'];
const make=(widthM=60,angleRad=0,axialCenterM=0,floorInwardM=sag(widthM)+.4,heightM=8)=>({angleRad,axialCenterM,widthM,depthM:30,heightM,floorInwardM,cornerSupports:corners.map(corner=>({corner,footInwardM:sag(widthM),headInwardM:floorInwardM}))});
const pass=x=>x.status==='ANALYTIC_ENVELOPE_COMPATIBLE'&&x.siteBinding==='UNPROVEN'&&x.structuralCapacity==='UNPROVEN'&&x.buildability==='UNKNOWN'&&x.previewOnly===true;
const hold=(x,reason)=>x.status==='GEOMETRY_INCONSISTENT'&&x.reason===reason&&x.buildability==='UNKNOWN'&&x.siteBinding==='UNPROVEN'&&x.previewOnly===true;
const p=make(),before=JSON.stringify(p),checks=[];
const test=(name,result)=>{if(!result)throw Error(name);checks.push(name)};
test('exact current cylinder dimensions',R===3200&&L===13000);
test('60 by 30 m envelope with curved support passes geometry only',pass(evaluate(p)));
test('input unchanged',JSON.stringify(p)===before);
test('surface is curved; flat tangent floor at zero crosses hull',hold(evaluate(make(60,0,0,0)),'HULL_INTERSECTION'));
test('barely crossing hull refuses even with plausible supports',hold(evaluate(make(60,0,0,sag(60)-1e-7)),'HULL_INTERSECTION'));
test('exact tangent correction and zero support height at corners',pass(evaluate(make(60,0,0,sag(60)))));
test('physical inner envelope at 20m width',Math.abs(evaluate(make(20)).requiredFloorInwardM-.0156250381)<1e-8);
test('float without supports refused',hold(evaluate({...p,cornerSupports:[]}), 'FOUR_CORNER_SUPPORTS_REQUIRED'));
test('duplicate support refused',hold(evaluate({...p,cornerSupports:[p.cornerSupports[0],p.cornerSupports[0],...p.cornerSupports.slice(2)]}),'DUPLICATE_OR_UNKNOWN_CORNER'));
test('footing penetrates shell refused',hold(evaluate({...p,cornerSupports:p.cornerSupports.map((x,i)=>i?x:{...x,footInwardM:x.footInwardM-.001})}),'SUPPORT_CONTACT_UNPROVEN'));
test('floating footing refused',hold(evaluate({...p,cornerSupports:p.cornerSupports.map((x,i)=>i?x:{...x,footInwardM:x.footInwardM+.001})}),'SUPPORT_CONTACT_UNPROVEN'));
test('disconnected floor refused',hold(evaluate({...p,cornerSupports:p.cornerSupports.map((x,i)=>i?x:{...x,headInwardM:x.headInwardM-.01})}),'SUPPORT_CONTACT_UNPROVEN'));
test('axial cap crossing refused',hold(evaluate(make(60,0,L-10)),'AXIAL_ENDCAP_CLEARANCE'));
test('cap boundary refused as not lateral shell',hold(evaluate(make(60,0,L-15)),'AXIAL_ENDCAP_CLEARANCE'));
test('opposite axial end crossing refused',hold(evaluate(make(60,0,-L+10)),'AXIAL_ENDCAP_CLEARANCE'));
test('opposite shell crossing refused',hold(evaluate(make(60,0,0,sag(60)+.4,6401)),'HULL_INTERSECTION'));
test('nonfinite dimensions refused',hold(evaluate({...p,heightM:Infinity}),'PASSIVE_PROPOSAL_REQUIRED'));
test('wrong numeric type refused',hold(evaluate({...p,widthM:'60'}),'FINITE_GEOMETRY_REQUIRED'));
test('negative and zero sizes refused',hold(evaluate({...p,depthM:0}),'ENVELOPE_RANGE')&&hold(evaluate({...p,widthM:-1}),'ENVELOPE_RANGE'));
test('angle outside canonical normalised frame refused',hold(evaluate(make(60,Math.PI+.001)),'ENVELOPE_RANGE'));
test('all axial-rotation placements keep actual foothold on analytic radius',[-Math.PI,-1.1,0,1.3,Math.PI/2,Math.PI].every(a=>{const v=make(60,a);if(!pass(evaluate(v)))return false;return [-30,30].every(x=>{const fy=sag(60),rx=x*Math.cos(a)+(R-fy)*Math.sin(a),ry=(R-fy)*Math.cos(a)-x*Math.sin(a);return Math.abs(Math.hypot(rx,ry)-R)<tol;})}));
let getterCalls=0;
for(const key of ['heightM','depthM','widthM','floorInwardM']) {
 const getter={...p};let calls=0;
 Object.defineProperty(getter,key,{enumerable:true,get(){getterCalls++;return ++calls<=2?p[key]:NaN}});
 test('getter rejected without invoking '+key,hold(evaluate(getter),'PASSIVE_PROPOSAL_REQUIRED')&&calls===0);
}
test('all swapping getters stayed untouched',getterCalls===0);
const proxy=new Proxy(p,{ownKeys(){getterCalls++;throw Error('trap')},get(){getterCalls++;throw Error('trap')},getPrototypeOf(){getterCalls++;throw Error('trap')}});
test('proxy refused without trap',hold(evaluate(proxy),'PASSIVE_PROPOSAL_REQUIRED')&&getterCalls===0);
const arrayProxy=new Proxy(p.cornerSupports,{get(){getterCalls++;throw Error('trap')}});
test('nested proxy refused without trap',hold(evaluate({...p,cornerSupports:arrayProxy}),'PASSIVE_PROPOSAL_REQUIRED')&&getterCalls===0);
const getterArray=[...p.cornerSupports];
Object.defineProperty(getterArray,'0',{enumerable:true,get(){getterCalls++;return p.cornerSupports[0]}});
test('nested getter refused without read',hold(evaluate({...p,cornerSupports:getterArray}),'PASSIVE_PROPOSAL_REQUIRED')&&getterCalls===0);
const skipped=[...p.cornerSupports];
Object.defineProperty(skipped,Symbol.iterator,{value:function*(){getterCalls++;},enumerable:false});
test('array iterator bypass refused without invocation',hold(evaluate({...p,cornerSupports:skipped}),'PASSIVE_PROPOSAL_REQUIRED')&&getterCalls===0);
test('sparse four-entry array refused',hold(evaluate({...p,cornerSupports:Array(4)}),'PASSIVE_PROPOSAL_REQUIRED'));
test('array extra descriptor refused',hold(evaluate({...p,cornerSupports:Object.assign([...p.cornerSupports],{extra:1})}),'PASSIVE_PROPOSAL_REQUIRED'));
for(const k of ['widthM','depthM','heightM'])test('underflow dimension '+k,hold(evaluate({...p,[k]:Number.MIN_VALUE}),'NUMERICALLY_UNRESOLVED_GEOMETRY'));
test('height invisible at habitat scale refused',hold(evaluate({...p,heightM:1e-14}),'NUMERICALLY_UNRESOLVED_GEOMETRY'));
test('tiny tangent chord below radial resolution refused',hold(evaluate({...p,widthM:1e-8}),'NUMERICALLY_UNRESOLVED_GEOMETRY'));
test('passive root extra field refused',hold(evaluate({...p,extra:1}),'PASSIVE_PROPOSAL_REQUIRED'));
test('passive support extra field refused',hold(evaluate({...p,cornerSupports:p.cornerSupports.map((x,i)=>i?x:{...x,extra:1})}),'PASSIVE_SUPPORT_REQUIRED'));
test('cyclic values refused',(()=>{const q={...p};q.cornerSupports=q;return hold(evaluate(q),'PASSIVE_PROPOSAL_REQUIRED')})());
const result={passed:checks.length,checks,dimensions:{R,L,greenhouseWidth:60,depth:30,height:8,sagittaM:sag(60),twentyMeterSagittaM:sag(20),floorWith400mmStilts:p.floorInwardM,cornerSupportHeightM:evaluate(p).footHeightM},negativeCases:checks.filter(x=>/refused|crosses/.test(x)).length};
 assert.equal(result.passed,40);
});
