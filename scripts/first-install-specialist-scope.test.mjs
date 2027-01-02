import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstInstallRequest,adjudicateFirstInstall,verifyFirstInstallIntegration } from '../shared/agents/qualifiedSpecialistReviewV1.mjs';
const source=readFileSync(new URL('../shared/agents/qualifiedSpecialistReviewV1.mjs',import.meta.url),'utf8');
const targets=JSON.parse(source.split('const targets=')[1].split(';')[0]);
test('only the original four first-install revisions may opt into the existing specialist verifier',()=>{
  assert.deepEqual(targets.map(t=>[t.prNumber,t.sourceHead]),[[3779,"5d52c073e8b76a7c4d31ae111cf85b46b823f371"],[3780,"a33802581dd03cf5fc6491b723c97f3adf306f49"],[3781,"59d32f5daa2e4ad5bd543a40d4805214b3819e28"],[3782,"202980db1e9dc3299841c53f7b4397ec8fac4c77"]]);
});
for(const target of targets)test('isolated provider fixture #'+target.prNumber,t=>{
  const {prNumber,sourceHead,branch,path}=target;
  const baseSha='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:1,P1:0,P2:0},proofRefs:[],
    findings:[{severity:'P0',code:'unsupported-high-risk-surface',path}]};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber,sourceHead,branch,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  const prior={"3779":"ba5e8ceb3fdcc660bbd3448f082246a5cc758fe1","3780":"768b7e33a6aafedf1fbd7b1f22915987a93c6196","3781":"0de41831a3a3b35bf37a70c1152a6b8c79bdc866","3782":"31813664603b0161412e51f2208aabbea258156f"};
  assert.equal(firstInstallRequest({...scope,sourceHead:prior[prNumber]}),null);
  if(prNumber===3781) {
    for(const stale of ['6cfbbd0f98760ca43a42e84512ca8d2d0b949496','ac562db8ce766794d4da78b3e83c3789bc31a3a8'])
      assert.equal(firstInstallRequest({...scope,sourceHead:stale}),null);
  }
  const created_at='2026-12-28T00:00:00Z',answered='2026-12-28T00:01:00Z';
  t.mock.method(Date,'now',()=>Date.parse(answered)+1000);
  const owner={id:1,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at,updated_at:created_at,body:firstInstallRequest(scope)};
  const reply={id:2,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},
    created_at:answered,updated_at:answered,resolved_commit_id:sourceHead,
    body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const run=(change={})=>adjudicateFirstInstall({...scope,comments:[owner,reply],...change});
  assert.equal(run().valid,true);
  for(const change of [{prNumber:3778},{prNumber:9999},{sourceHead:baseSha},{baseSha:sourceHead},
    {branch:'other'},{repository:'other/repo'},{files:scope.files.slice(1)},
    {files:[...scope.files,{filename:'extra'}]},{analysis:{...analysis,findings:[...analysis.findings,...analysis.findings]}},
    {comments:[]},{comments:[owner,owner,reply]},{comments:[{...owner,updated_at:answered},reply]},
    {comments:[{...owner,user:{...owner.user,id:2}},reply]},{comments:[owner,{...reply,resolved_commit_id:''}]},
    {comments:[owner,{...reply,performed_via_github_app:null}]},{comments:[owner,{...reply,body:'unreviewed'}]}]){
    assert.equal(run(change).valid,false,JSON.stringify(change));
  }
  t.mock.method(Date,'now',()=>Date.parse('2026-12-30T20:25:00Z'));
  assert.equal(run().valid,false);
});

const reboot={
  "prNumber": 3699,
  "branch": "patch-escrow/issue-2573-0dbce371554d",
  "sourceHead": "1b2abba1a1ec7b78a3e58d659bf2a95889021cfb",
  "qualificationBase": "a61fb194cbdd0412a00f57bc3d2d408f955930ce",
  "files": [
    "scripts/sovereign-commander-native-inspect.test.mjs",
    "scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.test.ps1",
    "shared/agents/sovereignCommanderRebootV1.mjs",
    "shared/agents/sovereignCommanderRebootV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.ps1",
    "scripts/windows/prepare-sovereign-prelogin-v1.test.ps1"
  ]
};
const listener={
  "prNumber": 3801,
  "branch": "codex/1574-listener-refusal-detail",
  "sourceHead": "0ac0c1433cb03f2196f131c312571860f886e86a",
  "qualificationBase": "d45df010a2678ee008f171caecf439111f492a6e",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignCommanderWindows.test.mjs",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const nativeDiagnosis={
  "prNumber": 3803,
  "branch": "codex/1574-tailnet-native-reasons",
  "sourceHead": "14d50faeabb8e72db1bb8b3034bb17c62b8df416",
  "qualificationBase": "20c8728411733a6bc62c16d5f87c26b39cc96701",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const tailQuery={
  "prNumber": 3805,
  "branch": "codex/1574-tailnet-query-only",
  "sourceHead": "5c1cc7e84bf4810aa43225b2253b968ea9dc9539",
  "qualificationBase": "6f2c8f334f3c95435386c2e3db634561f4f2bc2d",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const serviceCheck={
  "prNumber": 3807,
  "branch": "codex/1574-tailnet-service-observation",
  "sourceHead": "947a9669d2f8b78a66265502647fb644b1bf4d0e",
  "qualificationBase": "f8e45e255aa3dc4cdde71e3c9c4c0481cd53d84f",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const serviceRefusal={
  "prNumber": 3811,
  "branch": "fix/2573-service-binding-diagnostics-20261229",
  "sourceHead": "ebddb6642e5badd144aeb30ae6e8dd2682662b1d",
  "qualificationBase": "6efca373160d60cff5aff57b57fad06ad0576e28",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const parentPid={
  "prNumber": 3814,
  "branch": "codex/2573-tailnet-parent-observation",
  "sourceHead": "0e53e3869d4a85da51eec281f795edb56f18f465",
  "qualificationBase": "535d6a574b892b951278e0ef7ef6903d6e8eec9b",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ]
};
const coreObserver={
  "prNumber": 3864,
  "branch": "dot/2573-core-native-orphan-observation-v1-20261230",
  "sourceHead": "1bff59951538261910757469d6b5e6d1942aa5a9",
  "qualificationBase": "3fad6a9b605d22ae3ecde65044988dcf1ff1a5a8",
  "files": [
    "scripts/sovereign-fixed-runtime-parent-v1.test.mjs",
    "scripts/windows/SovereignFixedRuntimeIdentityV1.cs",
    "scripts/windows/SovereignFixedRuntimeJobV1.cs"
  ],
  "paths": [
    "scripts/windows/SovereignFixedRuntimeIdentityV1.cs",
    "scripts/windows/SovereignFixedRuntimeJobV1.cs"
  ]
};
const commanderPolling={
  "prNumber": 3865,
  "branch": "dot/2573-held-commander-transition-wait-20261230",
  "sourceHead": "b2721f1084b67a9b336f836d92030fdc924f25c3",
  "qualificationBase": "3fad6a9b605d22ae3ecde65044988dcf1ff1a5a8",
  "files": [
    "scripts/windows/run-sovereign-commander-hidden.ps1",
    "shared/agents/sovereignCommanderWindows.test.mjs"
  ],
  "paths": [
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ]
};
const selector={
  "prNumber": 3858,
  "branch": "dot/1574-native-profile-selector-disabled-20261230",
  "sourceHead": "98f18f9c50efba6bc5d603edfa72dd6917dab953",
  "qualificationBase": "76f867956dcbad962b9324feb69f9eb8735c6fca",
  "path": "scripts/windows/ReviewerReleaseServiceV1.cs",
  "files": [
    "scripts/reviewer-release-service.mjs",
    "scripts/sovereign-reviewer-first-commissioning.mjs",
    "scripts/tests/ReviewerNativeProfileSelectorV1.test.mjs",
    "scripts/windows/ReviewerReleaseServiceV1.cs",
    "shared/agents/sovereignCalibrationV1.test.mjs"
  ]
};
const witness={
  "prNumber": 3824,
  "branch": "codex/1574-session-zero-governor-witness",
  "sourceHead": "e015aa83cfe0685ef61eebc3e85f6d92aaa90569",
  "qualificationBase": "dfc64450d585c3e9561e3beb19e0a4543fbb1a6f",
  "files": [
    "scripts/governor-progress-repair.test.mjs",
    "scripts/windows/GovernorSessionZeroWitnessV1.cs",
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ],
  "paths": [
    "scripts/windows/GovernorSessionZeroWitnessV1.cs",
    "scripts/windows/run-sovereign-commander-hidden.ps1"
  ]
};
const governor={
  "prNumber": 3740,
  "branch": "fix/issue-2961-zero-byte-governor-custody-20261224",
  "sourceHead": "ea8b7e709828402f8811ba444ef4053de5d28747",
  "qualificationBase": "f1a8be43613a1ba35686e574920d20051bd79dec",
  "files": [
    "scripts/governor-progress-repair.test.mjs",
    "scripts/windows/run-vr-resource-governor.ps1"
  ],
  "paths": [
    "scripts/windows/run-vr-resource-governor.ps1"
  ]
};
const sharedRpc={
  "prNumber": 3819,
  "branch": "fix/1506-shared-rpc-20261229",
  "sourceHead": "d0c447ec1f4d38b51f769a2c1b23d457a89852ba",
  "qualificationBase": "a60ed8dd9a2de80f6eb309c4cd96d346e7bebd80",
  "files": [
    "integrations/openclaw/stephanos-builder-provider/index.js",
    "scripts/chatgpt-shared-workspace-github-relay-core.mjs",
    "shared/agents/chatGptParticipantBridgeV1.shared-conversation-relay.test.mjs"
  ],
  "paths": [
    "integrations/openclaw/stephanos-builder-provider/index.js"
  ]
};
for(const target of [...targets,reboot,listener,nativeDiagnosis,tailQuery,serviceCheck,serviceRefusal,parentPid,sharedRpc,governor,witness,selector,coreObserver,commanderPolling])test('only a complete unchanged merge of #'+target.prNumber+' with live main qualifies', async t=>{
  const prior=target.qualificationBase ?? '487e524322210174a5aeff3acb017baa6f7ff5b5';
  const pinned=target.sourceHead, baseSha='b'.repeat(40), sourceHead='c'.repeat(40);
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,
    sourceHead,baseSha,files:target.files.map(filename=>({filename})),
    analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',proofRefs:[],
      finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths?.length ?? 1,P1:0,P2:0},
      findings:(target.paths ?? [target.path]).map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))}};
  let next=0;
  const objects=new Map(), id=()=>(++next).toString(16).padStart(40,'0');
  const tree=(prefix,withChanges,current)=>{
    const seen=new Set(), entries=[];
    const sha=id();
    objects.set('trees/'+sha,{sha,truncated:false,tree:entries});
    for(const path of target.files.filter(x=>x.startsWith(prefix))){
      const name=path.slice(prefix.length).split('/')[0];
      if(seen.has(name))continue;
      seen.add(name);
      if(prefix+name===path) {
        if(withChanges)entries.push({path:name,type:'blob',mode:'100644',sha:'d'.repeat(40)});
      } else entries.push({path:name,type:'tree',mode:'040000',sha:tree(prefix+name+'/',withChanges,current)});
    }
    if(!prefix)entries.push({path:'unchanged',type:'blob',mode:'100644',sha:(current?'8':'9').repeat(40)});
    return sha;
  };
  for(const sha of [prior,pinned,baseSha,sourceHead])objects.set('commits/'+sha,{sha,
    parents:sha===sourceHead?[{sha:pinned},{sha:baseSha}]:[],
    tree:{sha:tree('',sha===pinned||sha===sourceHead,sha===baseSha||sha===sourceHead)}});
  const read=key=>objects.get(key);
  const run=()=>verifyFirstInstallIntegration(scope,read);
  const integration=await run();
  assert.ok(firstInstallRequest({...scope,integration})?.includes('Head '+sourceHead));
  assert.equal(firstInstallRequest({...scope,integration:{...integration}}),null);
  assert.equal(firstInstallRequest({...scope,integration,baseSha:prior}),null);
  if(target===reboot || target===listener || target===nativeDiagnosis || target===tailQuery || target===serviceCheck || target===serviceRefusal || target===parentPid || target===sharedRpc || target===governor || target===witness || target===selector || target===coreObserver || target===commanderPolling) {
    const {prNumber,branch,analysis}=scope;
    const bound={...scope,integration};
    const [created_at,answered]=target===commanderPolling?['2026-12-30T23:06:00Z','2026-12-30T23:07:00Z']:target===coreObserver?['2026-12-30T23:02:00Z','2026-12-30T23:03:00Z']:target===selector?['2026-12-30T22:00:00Z','2026-12-30T22:01:00Z']:['2026-12-28T00:00:00Z','2026-12-28T00:01:00Z'];
    t.mock.method(Date,'now',()=>Date.parse(answered)+1000);
    const owner={id:1,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
      created_at,updated_at:created_at,body:firstInstallRequest(bound)};
    const reply={id:2,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
      performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},
      created_at:answered,updated_at:answered,resolved_commit_id:sourceHead,
      body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
    const run=(change={})=>adjudicateFirstInstall({...bound,comments:[owner,reply],...change});
    assert.equal(run().valid,true);

    const [a,b,c]=analysis.findings;
    for(const findings of (target===commanderPolling || target===selector || target===sharedRpc || target===governor) ? [[],[a,a],[{...a,path:target.files.find(path=>path!==a.path)}],[{...a,severity:"P1"}],[{...a,code:"other"}]] : (target===listener || target===nativeDiagnosis || target===tailQuery || target===serviceCheck || target===serviceRefusal || target===parentPid || target===witness || target===coreObserver) ? [[a],[a,a],[a,b,b],[a,{...b,severity:'P1'}],[a,{...b,code:'other'}]] : [[a,b],[a,b,b],[a,b,c,c],[a,b,{...c,code:'other'}],[a,b,{...c,severity:'P1'}]]) {
      assert.equal(firstInstallRequest({...bound,analysis:{...analysis,findings}}),null);
    }
    for(const change of [{prNumber:3778},{branch:branch+'x'},{files:scope.files.slice(1)},
      {comments:[{...owner,updated_at:answered},reply]},
      {integration:null},{sourceHead:pinned,integration:null},{comments:[owner,owner,reply]},
      {comments:[{...owner,body:owner.body.replace(baseSha,prior)},owner,reply]},
      {comments:[owner,{...reply,performed_via_github_app:null}]}])assert.equal(run(change).valid,false);
    if(target===commanderPolling) {
      const original={...scope,sourceHead:pinned,baseSha:prior};
      const originalRequest=firstInstallRequest(original);
      assert.ok(originalRequest?.includes('Head '+pinned));
      assert.equal(firstInstallRequest({...original,baseSha}),null);
      assert.equal(adjudicateFirstInstall({...original,integration:null,comments:[{...owner,body:originalRequest},
        {...reply,resolved_commit_id:pinned,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+pinned}]}).valid,false);
      assert.equal(firstInstallRequest({...bound,files:[...scope.files,{filename:'extra'}]}),null);
      assert.equal(firstInstallRequest({...bound,files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}),null);
      assert.equal(firstInstallRequest({...bound,analysis:{...analysis,counts:{P0:2,P1:0,P2:0}}}),null);
      assert.equal(firstInstallRequest({...bound,analysis:{...analysis,findings:coreObserver.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path})),counts:{P0:2,P1:0,P2:0}}}),null);
      assert.equal(firstInstallRequest({...bound,prNumber:3864,branch:coreObserver.branch,files:coreObserver.files.map(filename=>({filename}))}),null);
      assert.equal(run({comments:[{...owner,author_association:'MEMBER'},reply]}).valid,false);
      assert.equal(run({comments:[owner,{...owner,id:3,body:owner.body.replace(baseSha,prior)},reply]}).valid,false);
      assert.equal(run({comments:[{...owner,created_at:'2026-12-30T23:05:52Z',updated_at:'2026-12-30T23:05:52Z'},reply]}).valid,false);
      assert.equal(run({comments:[{...owner,body:owner.body.replace('#3865.','#3864.')},reply]}).valid,false);
      t.mock.method(Date,'now',()=>Date.parse('2026-12-30T23:05:52Z'));
      assert.equal(run().valid,false);
    }
    if(target===coreObserver) {
      const original={...scope,sourceHead:pinned,baseSha:prior};
      const originalRequest=firstInstallRequest(original);
      assert.ok(originalRequest?.includes('Head '+pinned));
      assert.equal(firstInstallRequest({...original,baseSha}),null);
      assert.equal(adjudicateFirstInstall({...original,integration:null,comments:[{...owner,body:originalRequest},
        {...reply,resolved_commit_id:pinned,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+pinned}]}).valid,false);
      assert.equal(firstInstallRequest({...bound,files:[...scope.files,{filename:'extra'}]}),null);
      assert.equal(firstInstallRequest({...bound,files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}),null);
      assert.equal(run({comments:[{...owner,author_association:'MEMBER'},reply]}).valid,false);
      assert.equal(run({comments:[owner,{...owner,id:3,body:owner.body.replace(baseSha,prior)},reply]}).valid,false);
      assert.equal(firstInstallRequest({...bound,analysis:{...analysis,counts:{P0:1,P1:0,P2:0}}}),null);
      assert.equal(run({comments:[{...owner,created_at:'2026-12-30T23:01:12Z',updated_at:'2026-12-30T23:01:12Z'},reply]}).valid,false);
      assert.equal(run({comments:[owner,{...reply,resolved_commit_id:pinned}]}).valid,false);
      assert.equal(run({comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}).valid,false);
      t.mock.method(Date,'now',()=>Date.parse('2026-12-30T23:01:12Z'));
      assert.equal(run().valid,false);
    }
    t.mock.method(Date,'now',()=>Date.parse(target===commanderPolling?'2026-12-31T23:05:53Z':target===coreObserver?'2026-12-31T23:01:13Z':target===selector?'2026-12-31T21:35:00Z':'2026-12-30T20:25:00Z'));
    assert.equal(run().valid,false);
  }
  const head=read('commits/'+sourceHead), root=read('trees/'+head.tree.sha);
  head.parents.reverse();assert.equal(await run(),null);head.parents.reverse();
  root.truncated=true;assert.equal(await run(),null);root.truncated=false;
  root.tree.pop();assert.equal(await run(),null);
  root.tree.push({path:'unchanged',type:'blob',mode:'100644',sha:'8'.repeat(40)});
  let leaf=root;
  for(const name of (target.path ?? target.paths[0]).split('/')){
    leaf=leaf.tree.find(e=>e.path===name);
    if(leaf.type==='tree')leaf=read('trees/'+leaf.sha);
  }
  leaf.mode='100755';assert.equal(await run(),null);leaf.mode='100644';
  leaf.sha='1'.repeat(40);assert.equal(await run(),null);
  assert.equal(await verifyFirstInstallIntegration(scope,()=>{throw Error('offline')}),null);
});


// #3865 one successive integration only. All Git objects in this fixture are
// synthetic; the pinned public historical owner/App comment bytes reproduce
// the already independently sealed prior receipt, never a successor seal.
test('only a non-force #3865 successor of the sealed reviewed integration qualifies',async t=>{
  const priorHead='ad3895662ae77990b3ea010e5a9858aaf785e173';
  const priorBase='77bd7963af29422ab553c064ffcb48573dfd1c33';
  const prePolicyMain='18c5f3bb8958463f9c1196c0897c2a322550144d';
  const baseSha='a'.repeat(40), sourceHead='b'.repeat(40);
  const policyAt='2026-12-30T23:50:00Z', requestAt='2026-12-30T23:51:00Z', responseAt='2026-12-30T23:52:00Z';
  t.mock.method(Date,'now',()=>Date.parse(responseAt)+1000);
  const priorOwner={
  "id": 8237940952,
  "user": {
    "login": "Cheekyfellastef",
    "id": 267490109,
    "type": "User"
  },
  "author_association": "OWNER",
  "created_at": "2026-12-30T23:25:50Z",
  "updated_at": "2026-12-30T23:25:50Z",
  "body": "@codex review\n\n#2573 integrated bounded held Commander transition polling qualified Windows-authority specialist review for #3865.\nReview the complete exact-head diff including unchanged fixed executable provenance, existing held Commander transition ownership and refusal semantics, bounded polling intervals and deadline, unchanged native maintenance custody and actual Windows fixtures.\nHead ad3895662ae77990b3ea010e5a9858aaf785e173\nBase 77bd7963af29422ab553c064ffcb48573dfd1c33\n- scripts/windows/run-sovereign-commander-hidden.ps1\n- shared/agents/sovereignCommanderWindows.test.mjs\nSource review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge or deployment."
};
  const priorReply={
  "id": 8237960183,
  "user": {
    "login": "chatgpt-codex-connector[bot]",
    "id": 199175422,
    "type": "Bot"
  },
  "performed_via_github_app": {
    "slug": "chatgpt-codex-connector",
    "id": 1144995
  },
  "created_at": "2026-12-30T23:26:42Z",
  "updated_at": "2026-12-30T23:26:42Z",
  "body": "<!-- codex-review-receipt:v1 -->\n\nCodex Review: Didn't find any major issues. :+1:\n\n**Reviewed commit:** `ad3895662a`\n\n<details> <summary>ℹ️ About Codex in GitHub</summary>\n<br/>\n\n[Your team has set up Codex to review pull requests in this repo](https://chatgpt.com/codex/cloud/settings/general). Reviews are triggered when you\n- Open a pull request for review\n- Mark a draft as ready\n- Comment \"@codex review\".\n\nIf Codex has suggestions, it will comment; otherwise it will react with 👍.\n\n\n</details>",
  "resolved_commit_id": "ad3895662ae77990b3ea010e5a9858aaf785e173"
};
  const changed=commanderPolling.files;
  const preimages=['799e082af3e7dc4095cbe4645375915cc2e767a7','e331000e0d094771ee84760e67a8194e641181ce'];
  const postimages=['37b96657222e5cb2d6c98b15f94d634d5458c301','3a4902b7cc07cd311baa1cfd56852a80eca14274'];
  const policyPaths=['scripts/first-install-specialist-scope.test.mjs','shared/agents/qualifiedSpecialistReviewV1.mjs'];
  let next=0; const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), treeByEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path)) entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(treeByEntries.has(key))return treeByEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});treeByEntries.set(key,sha);return sha;
  }
  function estate({post=false,policy=false,later=false}={}){
    return {...Object.fromEntries(changed.map((p,i)=>[p,(post?postimages:preimages)[i]])),
      ...Object.fromEntries(policyPaths.map((p,i)=>[p,(policy?'4':'3').repeat(39)+(i+1)])),
      'docs/retained.md':later?'5'.repeat(40):'6'.repeat(40)};
  }
  function commit(sha,files,parents=[],committerDate=policyAt){
    const result={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha})),committer:{date:committerDate}};
    objects.set('commits/'+sha,result);return result;
  }
  commit(commanderPolling.qualificationBase,estate());
  commit(commanderPolling.sourceHead,estate({post:true}));
  commit(priorBase,estate({later:true}));
  const prior=commit(priorHead,estate({post:true,later:true}),[commanderPolling.sourceHead,priorBase]);
  commit(prePolicyMain,estate({later:true}),[priorBase]);
  const policy=commit(baseSha,estate({policy:true,later:true}),[prePolicyMain]);
  const head=commit(sourceHead,estate({post:true,policy:true,later:true}),[priorHead,baseSha]);
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:3865,branch:commanderPolling.branch,sourceHead,baseSha,
    files:changed.map(filename=>({filename})),analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
      proofRefs:[],finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:1,P1:0,P2:0},
      findings:[{severity:'P0',code:'unsupported-high-risk-surface',path:commanderPolling.paths[0]}]}};
  const read=key=>objects.get(key);
  const prove=(overrides={})=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove();
  assert.ok(integration);
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.match(body,/one-time non-force successor/);
  assert.ok(body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes(priorHead)&&!body.includes(priorBase));
  const successorOwner={id:8238000001,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requestAt,updated_at:requestAt,body};
  const successorReply={id:8238000002,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:responseAt,updated_at:responseAt,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const comments=[priorOwner,priorReply,successorOwner,successorReply];
  const ready=(overrides={})=>adjudicateFirstInstall({...bound,comments,...overrides});
  const sealed=ready();
  assert.equal(sealed.valid,true);
  assert.equal(sealed.artifact?.sourceHead,sourceHead);
  assert.equal(sealed.artifact?.baseSha,baseSha);
  assert.equal(sealed.artifact?.request?.id,successorOwner.id);
  assert.equal(sealed.artifact?.response?.id,successorReply.id);
  assert.deepEqual(sealed.analysis.findings,[]);
  assert.notEqual(sealed.artifact?.payloadSha256,'35e7264f2dc1321d12dcd6c1b2718c43e9242e24d6aa01c19439dc36ffe5cb79');
  for(const [label,overrides] of [
    ['forged proof',{integration:{...integration}}],
    ['missing historical owner',{comments:comments.slice(1)}],
    ['missing historical App result',{comments:[priorOwner,successorOwner,successorReply]}],
    ['historical owner altered',{comments:[{...priorOwner,updated_at:requestAt},...comments.slice(1)]}],
    ['prior receipt body altered',{comments:[priorOwner,{...priorReply,body:priorReply.body+'\nchanged'},successorOwner,successorReply]}],
    ['historical App impostor',{comments:[priorOwner,{...priorReply,performed_via_github_app:null},successorOwner,successorReply]}],
    ['duplicate original',{comments:[...comments,{...priorOwner,id:8238000003}]}],
    ['duplicate successor',{comments:[...comments,{...successorOwner,id:8238000004}]}],
    ['no fresh result',{comments:comments.slice(0,3)}],
    ['old result not successor',{comments:[priorOwner,priorReply,successorOwner,{...successorReply,resolved_commit_id:priorHead}]}],
    ['new App impostor',{comments:[...comments.slice(0,3),{...successorReply,performed_via_github_app:null}]}],
    ['new request before policy',{comments:[priorOwner,priorReply,{...successorOwner,created_at:'2026-12-30T23:49:00Z',updated_at:'2026-12-30T23:49:00Z'},successorReply]}],
    ['new request equal policy commit second',{comments:[priorOwner,priorReply,{...successorOwner,created_at:policyAt,updated_at:policyAt},successorReply]}],
    ['extra finding',{analysis:{...scope.analysis,findings:[...scope.analysis.findings,{severity:'P0',code:'other',path:changed[1]}],counts:{P0:2,P1:0,P2:0}}}],
    ['wrong branch',{branch:scope.branch+'-other'}],
    ['other PR',{prNumber:3864}],
  ]) assert.equal(ready(overrides).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:priorHead}];assert.equal(await prove(),null);head.parents=[{sha:priorHead},{sha:baseSha},{sha:prePolicyMain}];assert.equal(await prove(),null);head.parents=savedParents;
  const savedPrior=prior.parents;prior.parents=[{sha:priorBase},{sha:commanderPolling.sourceHead}];assert.equal(await prove(),null);prior.parents=savedPrior;
  const savedPolicy=policy.parents;policy.parents=[{sha:priorBase}];assert.equal(await prove(),null);policy.parents=savedPolicy;
  const savedPolicyAt=policy.committer.date;policy.committer.date='2026-12-31T23:05:53Z';assert.equal(await prove(),null);policy.committer.date=savedPolicyAt;
  const validPolicyTree=policy.tree,validHeadTree=head.tree;
  policy.tree={sha:tree({...estate({policy:true,later:true}),'docs/unrelated-policy-change.md':'7'.repeat(40)})};
  head.tree={sha:tree({...estate({post:true,policy:true,later:true}),'docs/unrelated-policy-change.md':'7'.repeat(40)})};
  assert.equal(await prove(),null,'unrelated change in would-be policy base');
  policy.tree=validPolicyTree;head.tree=validHeadTree;
  head.tree={sha:tree({...estate({post:true,policy:true,later:true}),[changed[0]]:'7'.repeat(40)})};assert.equal(await prove(),null,'changed target postimage');
  head.tree={sha:tree({...estate({post:true,policy:true,later:true}),'docs/retained.md':'6'.repeat(40)})};assert.equal(await prove(),null,'reverted protected path');
  head.tree=validHeadTree;assert.ok(await prove());
  t.mock.method(Date,'now',()=>Date.parse('2026-12-31T23:05:53Z'));assert.equal(ready().valid,false,'unchanged original expiry');
});


// Two separate exact source-review scopes. The fixture's Git object graph
// and provider comments are disposable synthetic evidence, not deployment,
// physical Windows, operator approval or production review receipts.
const newWindowsScopes=[
  {
    "prNumber": 3871,
    "branch": "dot/3709-desktop-watchdog-wmi-projection-20261231",
    "sourceHead": "ae4e7134d10daacd3194e57352c9f5faf0716d51",
    "qualificationBase": "c3850c6101c04a175848e671275d15d23f6ed2cd",
    "files": [
      "scripts/desktop-commander-watchdog.test.mjs",
      "scripts/windows-launcher-defaults.test.mjs",
      "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
    ],
    "paths": [
      "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
    ]
  },
  {
    "prNumber": 3870,
    "branch": "dot/2573-core-readonly-native-inspect-20261231",
    "sourceHead": "2f64f2564b0f26f3a494f88e5f76fb6b6f9cccc1",
    "qualificationBase": "7f4956f8e699f822270f35f2e335ef5f93b3193e",
    "files": [
      "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
      "scripts/sovereign-commander-native-inspect.mjs",
      "scripts/sovereign-commander-native-inspect.test.mjs",
      "scripts/sovereign-fixed-runtime-directory-package-v1.test.mjs",
      "scripts/sovereign-fixed-runtime-parent-v1.mjs",
      "scripts/sovereign-fixed-runtime-parent-v1.test.mjs",
      "scripts/windows/SovereignFixedRuntimeHostV1.cs",
      "shared/agents/sovereignControlSystemStatusV1.mjs",
      "shared/agents/sovereignControlSystemStatusV1.test.mjs"
    ],
    "paths": [
      "scripts/windows/SovereignFixedRuntimeHostV1.cs"
    ]
  }
];
const newWindowsBlobs=[
  [
    [
      "scripts/desktop-commander-watchdog.test.mjs",
      "ad4425dbd852cb4f2bad124e6a71bd12a5e614a9",
      "d0735fee99e896b5377cd06d6ad0bd85c6ee57e9"
    ],
    [
      "scripts/windows-launcher-defaults.test.mjs",
      "3a66ffa017393b02e33201227974fd32e477384b",
      "4d3d465bf847311b5bf04a40b082af7c535436a7"
    ],
    [
      "scripts/windows/run-desktop-commander-watchdog-hidden.ps1",
      "10182229a5a411797007a3d5322bfe492f806bb3",
      "389c574fafe343b3d09dd9732cb906586f3ea998"
    ]
  ],
  [
    [
      "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
      "fdbf73299fe38dbde54d37cebe4292128b3bc979",
      "ebb755f8962ad46f52d7cd9c71a0068daadbef20"
    ],
    [
      "scripts/sovereign-commander-native-inspect.mjs",
      "ef860e5c7453e26cbd8341634360e3bb95ee0df9",
      "4f41f82bcbc9bb2033990ee38a5e5d9df39c9313"
    ],
    [
      "scripts/sovereign-commander-native-inspect.test.mjs",
      "a9d55f3f440a564fcf02af019277789f374cc923",
      "0c481698464b406c60c07a45ca5deb7dd34f09c7"
    ],
    [
      "scripts/sovereign-fixed-runtime-directory-package-v1.test.mjs",
      "e383f474368c18128586e00bce36947e2883b48e",
      "b3e6e4323977e7ff3fd08aa619a102972821b9e8"
    ],
    [
      "scripts/sovereign-fixed-runtime-parent-v1.mjs",
      "8eb4ce2b42d6a3049443def99c122598229c4803",
      "5c9751769565c47a7b88bfd6c0f0a40e4a00d50f"
    ],
    [
      "scripts/sovereign-fixed-runtime-parent-v1.test.mjs",
      "c41b2e3c743275e5ef3ce3a5c6ac62cd053229b6",
      "a744bae34caf7ad38cbed75e712c1bff1272eac0"
    ],
    [
      "scripts/windows/SovereignFixedRuntimeHostV1.cs",
      "f007f370a839952dceaaa9cb26262a728075794e",
      "a968696ae91cfa6e286f5a28504cb5e7b6690226"
    ],
    [
      "shared/agents/sovereignControlSystemStatusV1.mjs",
      "2ab110389a6aed42d51c21f01b47a25a3d05bb8a",
      "6eb4cd27c49587136f72056dff24457c563751b8"
    ],
    [
      "shared/agents/sovereignControlSystemStatusV1.test.mjs",
      "fe270b178d9830ba27cc3fe53ec85016f1fcc819",
      "c9b900f1e0fbd57d5660991d4752aa9a92a0f610"
    ]
  ]
];
const newWindowsApprovalStart='2026-12-31T00:16:29Z';
const newWindowsApprovalEnd='2027-01-01T00:16:29Z';
for(const [index,target] of newWindowsScopes.entries()) test('only exact unchanged non-force #'+target.prNumber+' specialist source scope qualifies',async t=>{
  const other=newWindowsScopes[1-index];
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const startMs=Date.parse(newWindowsApprovalStart),endMs=Date.parse(newWindowsApprovalEnd);
  assert.ok(Number.isFinite(startMs)&&endMs-startMs===24*60*60*1000);
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const blobs=newWindowsBlobs[index];
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,
    files:target.files.map(filename=>({filename})),analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
      proofRefs:[],finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:1,P1:0,P2:0},
      findings:[{severity:'P0',code:'unsupported-high-risk-surface',path:target.paths[0]}]}};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  function estate(post=false,current=false){
    return {...Object.fromEntries(blobs.map(([p,a,b])=>[p,post?b:a])),
      'docs/retained.md':current?'5'.repeat(40):'6'.repeat(40)};
  }
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  commit(target.qualificationBase,estate());
  commit(target.sourceHead,estate(true));
  const base=commit(baseSha,estate(false,true));
  const head=commit(sourceHead,estate(true,true),[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=(overrides={})=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove();assert.ok(integration);
  const bound={...scope,integration};const body=firstInstallRequest(bound);
  assert.ok(body?.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(body.includes('#'+target.prNumber+'.')&&!body.includes('#'+other.prNumber+'.'));
  const owner={id:1,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:2,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=(overrides={})=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready().valid,true);
  assert.equal(ready().artifact?.sourceHead,sourceHead);
  assert.equal(ready().artifact?.baseSha,baseSha);
  assert.deepEqual(ready().analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  assert.ok(firstInstallRequest(original)?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:firstInstallRequest(original)},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false);
  for(const [label,overrides] of [
    ['forged integration',{integration:{...integration}}],
    ['foreign branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong exact path',{analysis:{...scope.analysis,findings:[{...scope.analysis.findings[0],path:other.paths[0]}]}}],
    ['extra P0',{analysis:{...scope.analysis,findings:[...scope.analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['wrong count',{analysis:{...scope.analysis,counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['old other target subject',{comments:[{...owner,body:owner.body.replace('#'+target.prNumber+'.','#'+other.prNumber+'.')},reply]}],
    ['duplicate invocations',{comments:[owner,{...owner,id:3},reply]}],
    ['new request before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['wrong reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['actual unresolved finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ]) assert.equal(ready(overrides).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove(),null);head.parents=[{sha:target.sourceHead},{sha:baseSha},{sha:other.sourceHead}];assert.equal(await prove(),null);head.parents=savedParents;
  const savedBase=base.tree, savedHead=head.tree;
  base.tree={sha:tree({...estate(false,true),[target.files[0]]:'7'.repeat(40)})};assert.equal(await prove(),null,'changed target preimage');base.tree=savedBase;
  head.tree={sha:tree({...estate(true,true),[target.files[0]]:'7'.repeat(40)})};assert.equal(await prove(),null,'changed target postimage');
  head.tree={sha:tree({...estate(true,true),'docs/retained.md':'6'.repeat(40)})};assert.equal(await prove(),null,'reverted protected path');
  head.tree={sha:tree({...estate(true,true),'docs/extra.md':'7'.repeat(40)})};assert.equal(await prove(),null,'extra change');
  head.tree=savedHead;assert.ok(await prove());
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready().valid,false,'exact scope expiry');
});


const dualScopedTargets=[
  {
    "prNumber": 3719,
    "branch": "fix/2573-openclaw-chat-tunnel-recovery",
    "sourceHead": "7aa49d993a6110619a712c05923111289360b82c",
    "qualificationBase": "29ba316e6ae9661d1d67bc7b383297441a2fdf9d",
    "files": [
      "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
      "scripts/sovereign-commander-http.mjs",
      "scripts/sovereign-commander-mcp.mjs",
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1",
      "shared/agents/sovereignCommanderRemoteMailboxV1.mjs",
      "shared/agents/sovereignCommanderRepairVerbs.test.mjs",
      "shared/agents/sovereignCommanderV1.mjs",
      "shared/agents/sovereignCommanderWindows.test.mjs"
    ],
    "paths": [
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1"
    ],
    "added": [
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1"
    ]
  },
  {
    "prNumber": 3874,
    "branch": "dot/3709-governor-refusal-diagnostic-20261231",
    "sourceHead": "606d267dc46aeaf9935fb03513e6ecd4526e9dc5",
    "qualificationBase": "29ba316e6ae9661d1d67bc7b383297441a2fdf9d",
    "files": [
      "scripts/battle-bridge-post-sync-refresh.mjs",
      "scripts/battle-bridge-post-sync-refresh.test.mjs",
      "scripts/governor-progress-repair.test.mjs",
      "scripts/windows/run-sovereign-commander-hidden.ps1",
      "scripts/windows/run-vr-resource-governor.ps1",
      "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
      "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs"
    ],
    "paths": [
      "scripts/windows/run-sovereign-commander-hidden.ps1",
      "scripts/windows/run-vr-resource-governor.ps1"
    ],
    "added": []
  }
];
const dualApprovalStart='2026-12-31T11:48:23Z';
const dualApprovalEnd='2027-01-01T11:48:23Z';
const dualPrePolicyMain='c8581daa5558edc259cd3e10a479a1a8ba79ff52';
const dualPrePolicyTree='5a701ee671f440c18b5a4293b938a75797322e26';
const dualPolicyFiles=['scripts/first-install-specialist-scope.test.mjs','shared/agents/qualifiedSpecialistReviewV1.mjs'];
for(const target of dualScopedTargets.filter(target=>target.prNumber===3874)) test('exact dual scoped policy-only successor for #'+target.prNumber+' rejects all scope and custody widening',async t=>{
  const other=dualScopedTargets.find(x=>x.prNumber!==target.prNumber);
  const startMs=Date.parse(dualApprovalStart),endMs=Date.parse(dualApprovalEnd);
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:2,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id()};
  const dreamBefore={'stephanos-server/services/dreamBubble.mjs':id(),'stephanos-server/services/dreamBubble.test.mjs':id()};
  const dreamAfter=Object.fromEntries(Object.keys(dreamBefore).map(p=>[p,id()]));
  const prior={...priorBlobs,...priorPolicy,...retained,...dreamBefore};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...dreamBefore};
  const current={...priorBlobs,...newPolicy,...retained,...dreamAfter};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...dreamAfter};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  commit(target.qualificationBase,prior);commit(target.sourceHead,sourceEstate);
  const prePolicy=commit(dualPrePolicyMain,{...priorBlobs,...priorPolicy,...retained,...dreamAfter},[target.qualificationBase]);
  const prePolicyTree=objects.get('trees/'+prePolicy.tree.sha);
  objects.set('trees/'+dualPrePolicyTree,{...prePolicyTree,sha:dualPrePolicyTree});
  prePolicy.tree={sha:dualPrePolicyTree};
  const base=commit(baseSha,current,[dualPrePolicyMain]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+'.')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:1,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:2,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:[analysis.findings[0],{...analysis.findings[1],path:other.paths[0]}]}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:1,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:3,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+'.','#'+other.prNumber+'.')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPrePolicyParents=prePolicy.parents;prePolicy.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong pinned Dream parent');prePolicy.parents=savedPrePolicyParents;
  const savedPrePolicyTree=prePolicy.tree;prePolicy.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned Dream tree');prePolicy.tree=savedPrePolicyTree;
  base.parents=[{sha:target.qualificationBase}];assert.equal(await prove({}),null,'old base no longer policy parent');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,...dreamBefore})};assert.equal(await prove({}),null,'reverted Dream successor');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


const renewedScopedTargets=[
  {
    "prNumber": 3719,
    "branch": "fix/2573-openclaw-chat-tunnel-recovery",
    "sourceHead": "26ab5815f44234eff46fa2f65f5c27e8c51703a2",
    "qualificationBase": "19ca0b32ca2fde227d737a57c2534fde333b8b1d",
    "files": [
      "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
      "scripts/sovereign-commander-http.mjs",
      "scripts/sovereign-commander-mcp.mjs",
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1",
      "shared/agents/sovereignCommanderRemoteMailboxV1.mjs",
      "shared/agents/sovereignCommanderRepairVerbs.test.mjs",
      "shared/agents/sovereignCommanderV1.mjs",
      "shared/agents/sovereignCommanderWindows.test.mjs"
    ],
    "paths": [
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1"
    ],
    "added": [
      "scripts/windows/repair-openclaw-chat-tunnel.ps1",
      "scripts/windows/test-openclaw-chat-recovery.ps1"
    ]
  },
  {
    "prNumber": 3835,
    "branch": "dot/lifeboat-backend-wake-coalescing-20261230",
    "sourceHead": "5a8bc3a188a0804200c7f3e21c2f601082750a97",
    "qualificationBase": "19ca0b32ca2fde227d737a57c2534fde333b8b1d",
    "files": [
      "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs",
      "scripts/windows-launcher-defaults.test.mjs",
      "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
      "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
    ],
    "paths": [
      "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
      "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
    ],
    "added": [
      "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs"
    ]
  }
];
const renewedApprovalStart='2026-12-31T13:29:53Z';
const renewedApprovalEnd='2027-01-01T13:29:53Z';
const renewedPinnedTree='7b59d83a5ed62570278d007f119db25a18e1d0c5';
const readerInstallScope={
  "prNumber": 3886,
  "branch": "codex/1506-guarded-reader-install",
  "sourceHead": "94111d917346432d9784aef8f577ad2a97d37e6a",
  "qualificationBase": "0f23cd52ca668de5e326bea6c3cd99e63b882419",
  "files": [
    "scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs",
    "scripts/sovereign-commander-http.mjs",
    "scripts/sovereign-commander-mcp.mjs",
    "scripts/windows/install-openclaw-history-reader.ps1",
    "shared/agents/sovereignCommanderRemoteMailboxV1.mjs",
    "shared/agents/sovereignCommanderV1.mjs",
    "shared/agents/sovereignCommanderWindows.test.mjs",
    "shared/agents/sovereignReaderInstall.test.mjs"
  ],
  "paths": [
    "scripts/windows/install-openclaw-history-reader.ps1"
  ],
  "added": [
    "scripts/windows/install-openclaw-history-reader.ps1",
    "shared/agents/sovereignReaderInstall.test.mjs"
  ]
};
for(const target of [...renewedScopedTargets.filter(x=>x.prNumber!==3835),readerInstallScope]) test('exact renewed source-only policy successor for #'+target.prNumber+' rejects all scope and custody widening',async t=>{
  const other=renewedScopedTargets.find(x=>x.prNumber!==target.prNumber);
  const reader=target===readerInstallScope;
  const startMs=Date.parse(reader?'2026-12-31T20:15:47Z':renewedApprovalStart);
  const endMs=Date.parse(reader?'2027-01-01T20:15:47Z':renewedApprovalEnd);
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  if(reader){
    const reviewedTree='ef69251779129799f982cd7006eb615d974c42bd';
    objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
    reviewed.tree={sha:reviewedTree};
  }
  const priorTree=reader?'e352572466dd4018c804723035983fd2af6e3776':renewedPinnedTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  if(reader){
    const parents=base.parents;
    base.parents=[{sha:'33be2713f2f9e897f9e4dfa1107961e525428f24'}];
    assert.equal(await prove({}),null,'retired historical pre-policy parent');base.parents=parents;
    base.parents=[...parents,{sha:id()}];assert.equal(await prove({}),null,'two-parent policy base');base.parents=parents;
  }
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+'.')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:reader?9000000000:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:reader?9000000001:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes(reader?'private reader installation route':target.prNumber===3719?'corrected existing-alias':'bounded automatic Lifeboat'));
  if(reader){
    assert.ok(body.includes('Source review only. No execution, release approval, deployment, restart or merge authority.'));
    const oldHead='0aeb69d8662571a68b8bd675b21757595c764e70',oldBase='53fc7efbda8481241c0a82753a6d1cfee9155760';
    assert.equal(firstInstallRequest({...scope,sourceHead:oldHead,baseSha:oldBase}),null,'retired old source');
    assert.equal(firstInstallRequest({...scope,sourceHead:target.sourceHead,baseSha:oldBase}),null,'retired base');
    const oldIntegrated='6a5d7f0545e2543d7587f42d6db0caa54b4f8a34',oldIntegratedBase='80e71d3ed6c1b51fcb00aaec9f4595f849888ad3';
    const oldBody=body.replace('#1506 one-time exact corrected private reader installation route qualified Windows-authority specialist review for #3886.','#1506 one-time private reader installation route qualified Windows-authority specialist review for #3886.').replace(sourceHead,oldIntegrated).replace(baseSha,oldIntegratedBase);
    const oldOwner={...owner,id:8257101415,body:oldBody,created_at:'2026-12-31T14:44:52Z',updated_at:'2026-12-31T14:44:52Z'};
    const oldReply={...reply,id:8257136217,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+oldIntegrated,resolved_commit_id:oldIntegrated,created_at:'2026-12-31T14:46:23Z',updated_at:'2026-12-31T14:46:23Z'};
    const laterOld={...reply,id:8257971398,body:"Codex Review: Didn't find any major issues. Reviewed commit: 0d47d8d0b746249c1ba0319d6af1107c32b54b0a",resolved_commit_id:'0d47d8d0b746249c1ba0319d6af1107c32b54b0a',created_at:'2026-12-31T15:22:22Z',updated_at:'2026-12-31T15:22:22Z'};
    assert.equal(ready({comments:[oldOwner,oldReply,laterOld]}).valid,false,'historical invocation not admission');
    assert.equal(ready({comments:[oldOwner,oldReply,laterOld,owner,reply]}).valid,true,'fresh exact response distinct from retained historical request');
    assert.equal(ready({comments:[{...owner,body:body.replace('#1506 one-time exact corrected private reader installation route qualified Windows-authority specialist review for #3886.','#1506 one-time private reader installation route qualified Windows-authority specialist review for #3886.')},reply]}).valid,false,'old subject cannot cover current source');
    assert.equal(ready({analysis:{...analysis,findings:[{...analysis.findings[0],code:'different-high-risk-finding'}]}}).valid,false,'only generic exact P0 may qualify');
    assert.equal(ready({analysis:{...analysis,counts:{P0:1,P1:0,P2:1},findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}]}}).valid,false,'extra P2 remains held');
    const originalTree=reviewed.tree;
    reviewed.tree={sha:id()};
    assert.equal(await prove({}),null,'different reviewed tree');
    reviewed.tree=originalTree;
    assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  } else if(target.prNumber===3719){
    const old=dualScopedTargets[0];
    assert.equal(firstInstallRequest({...scope,sourceHead:old.sourceHead,baseSha:old.qualificationBase}),null,'retired earlier source');
    assert.ok(body.includes('wrapper-only evidence')&&body.includes('distinct HTTP transport and internal handler identities'));
    const oldBody=body.replace('corrected existing-alias','existing-alias').replace(sourceHead,old.sourceHead).replace(baseSha,old.qualificationBase);
    const oldOwner={...owner,id:1,body:oldBody,created_at:at(startMs-3000),updated_at:at(startMs-3000)};
    const oldReply={...reply,id:2,body:'Codex Review: Found a P2 issue. Reviewed commit: '+old.sourceHead,resolved_commit_id:old.sourceHead,created_at:at(startMs-2000),updated_at:at(startMs-2000)};
    assert.equal(ready({comments:[oldOwner,oldReply]}).valid,false,'historical invocation not admission');
    assert.equal(ready({comments:[oldOwner,oldReply,owner,reply]}).valid,true,'fresh exact response distinct from retained prior finding');
    assert.equal(ready({comments:[{...owner,body:body.replace('corrected existing-alias','existing-alias')},reply]}).valid,false,'old subject cannot cover current source');
  } else assert.ok(body.includes('45-second')&&body.includes('unknown fallthrough')&&body.includes('historical eligibility'));
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:reader?2:1,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:3,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+'.','#'+other.prNumber+'.')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #3505 mobile source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3505,
  "branch": "fix/1814-caravan-protected-windows-installer-v1",
  "sourceHead": "51c0843f3d56c4d6c75a5aacb2ffa88a7b61a70d",
  "qualificationBase": "8791c2c4c3bd0a2fa31ca4b88c1c9103d2e0c3f7",
  "sourceTree": "ee5d9f45d91ed4cd035e834a776decec06936498",
  "qualificationTree": "b25549e975bc188505e26e185dbecb218924cdf9",
  "files": [
    "docs/architecture/caravan-mobile-installation-source-slice-v1.md",
    "scripts/battle-bridge-mobile-enrollment-authorization-v2.test.mjs",
    "scripts/battle-bridge-mobile-install-enrollment-bootstrap-v1.test.mjs",
    "scripts/battle-bridge-mobile-key-retirement-review-v1.mjs",
    "scripts/battle-bridge-mobile-key-retirement-v1.test.mjs",
    "scripts/fixtures/prepare-mobile-enrollment-windows-phase-v2.mjs",
    "scripts/sovereign-core-job-custody-native.test.mjs",
    "scripts/windows/SovereignMobileInstallAnchorV1.cs",
    "scripts/windows/SovereignMobileInstallAssertionV1.cs",
    "scripts/windows/SovereignMobileInstallEnrollmentV1.cs",
    "scripts/windows/SovereignMobileInstallEntryV1.cs",
    "scripts/windows/SovereignMobileInstallProvisioningV1.cs",
    "scripts/windows/install-battle-bridge-mobile-installer-v1.ps1",
    "scripts/windows/preserve-battle-bridge-mobile-partial-v1.ps1",
    "scripts/windows/retire-battle-bridge-mobile-key-v1.ps1",
    "scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1"
  ],
  "paths": [
    "scripts/windows/SovereignMobileInstallAnchorV1.cs",
    "scripts/windows/SovereignMobileInstallAssertionV1.cs",
    "scripts/windows/SovereignMobileInstallEnrollmentV1.cs",
    "scripts/windows/SovereignMobileInstallEntryV1.cs",
    "scripts/windows/SovereignMobileInstallProvisioningV1.cs",
    "scripts/windows/install-battle-bridge-mobile-installer-v1.ps1",
    "scripts/windows/preserve-battle-bridge-mobile-partial-v1.ps1",
    "scripts/windows/retire-battle-bridge-mobile-key-v1.ps1",
    "scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1"
  ],
  "added": [
    "scripts/battle-bridge-mobile-enrollment-authorization-v2.test.mjs",
    "scripts/battle-bridge-mobile-key-retirement-review-v1.mjs",
    "scripts/battle-bridge-mobile-key-retirement-v1.test.mjs",
    "scripts/fixtures/prepare-mobile-enrollment-windows-phase-v2.mjs",
    "scripts/windows/retire-battle-bridge-mobile-key-v1.ps1",
    "scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1"
  ]
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T15:39:56Z');
  const endMs=Date.parse('2027-01-01T15:39:56Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('mobile enrollment, preservation and key retirement'));
  assert.ok(body.includes('No administrator consent, credential or key access, enrollment, signing, key retirement, installation, execution, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:8,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:9,P1:1,P2:0}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],...analysis.findings.slice(0,-1)]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'9',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:10,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='SovereignMobileInstallAnchorV1.cs');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


test('exact #3835 corrected partial-failure aggregate Lifeboat source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3835,
  "branch": "dot/lifeboat-backend-wake-coalescing-20261230",
  "sourceHead": "3311dc1442681587c7e20c4786eba28e869fbf91",
  "sourceTree": "15139eb5df71547a9ade766d32bd9044fb9c5a4c",
  "qualificationBase": "5f40cd9dfb559a26e5ff1c94ac9232ce3b434042",
  "qualificationTree": "38eafd8adca5f2f0dbff372c5a8adecf36171e74",
  "files": [
    "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ],
  "paths": [
    "scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1",
    "scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1"
  ],
  "added": [
    "scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs"
  ]
};
  const other=renewedScopedTargets.find(x=>x.prNumber===3719);
  const historical=renewedScopedTargets.find(x=>x.prNumber===3835);
  const startMs=Date.parse('2026-12-31T17:07:40Z');
  const endMs=Date.parse('2027-01-01T17:07:40Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('corrected partial-failure aggregate Lifeboat backend wake coalescence'));
  assert.ok(body.includes('Do not infer live suppression, bank promotion or installation from inert tests.'));
  assert.ok(body.includes('5109938931')&&body.includes('5109938939')&&body.includes('5111088886'));
  assert.equal(firstInstallRequest({...scope,sourceHead:historical.sourceHead,baseSha:historical.qualificationBase}),null,'retired source/base cannot be selected');
  // Historical authenticated request/dirty summary, intentionally not current qualification.
  const oldOwner={"id":8256552108,"body":"@codex review\n\n#1814 bounded automatic Lifeboat backend wake coalescing qualified Windows-authority specialist review for #3835.\nReview the complete exact-head diff including existing fixed executable and task authority, bounded 45-second automatic backend wake coalescing, exact healthy owner and actual process/listener evidence, unknown fallthrough, unchanged manual and independent recovery paths, source pins, atomic custody and distinct A/B evidence. Do not infer actual native suppression from historical eligibility or inert tests.\nHead cfa9ca59c446b0412141fc15ddde8120d065dce6\nBase 53fc7efbda8481241c0a82753a6d1cfee9155760\n- scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs\n- scripts/windows-launcher-defaults.test.mjs\n- scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1\n- scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1\nSource review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge, deployment or private-reader activation.","created_at":"2026-12-31T14:23:45Z","updated_at":"2026-12-31T14:23:45Z","user":{"id":267490109,"login":"Cheekyfellastef","type":"User"},"author_association":"OWNER","performed_via_github_app":{"id":1144995,"slug":"chatgpt-codex-connector"}};
  const oldOwner2={"id":8260257333,"body":"@codex review\n\n#3835 one-time corrected automatic Lifeboat backend wake coalescence qualified Windows-authority specialist source review.\nPerform a qualified Windows-authority specialist review: Review the complete exact-head diff and explicitly adjudicate prior listener-identity P1 (5109938931) and durable bank outcome P2 (5109938939): fixed executable and task authority, bounded 45-second automatic backend wake coalescing, exact current listener-to-process PID, canonical command and process birth before and after fresh health observation, source/task/receipt rechecks, unknown fallthrough, unchanged manual and independent recovery paths, exact bank and manifest identity, typed backend-specific coalescence/start outcome consistent with the aggregate, and all four changed source/test files. Do not infer native suppression from historical eligibility or inert tests. No bank installation, promotion, restart, execution or runtime authority.\nHead b07c8e6383a56ba544a01e097d7dcaef1b20cfaf\nBase 5f40cd9dfb559a26e5ff1c94ac9232ce3b434042\n- scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs\n- scripts/windows-launcher-defaults.test.mjs\n- scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1\n- scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1\nSource review only. No live dispatch, lock retirement, process start or restart, installer, credential, trust change, merge, deployment or private-reader activation.","created_at":"2026-12-31T16:57:44Z","updated_at":"2026-12-31T16:57:44Z","user":{"id":267490109,"login":"Cheekyfellastef","type":"User"},"author_association":"OWNER","performed_via_github_app":{"id":1144995,"slug":"chatgpt-codex-connector"}};
  const oldReply={"id":8256558882,"body":"<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 {\"code_review\":{\"commit_sha\":\"b07c8e6383a56ba544a01e097d7dcaef1b20cfaf\",\"has_any_findings\":true,\"has_unresolved_findings\":true,\"status\":\"completed\"},\"security_review\":{\"commit_sha\":null,\"has_any_findings\":null,\"has_unresolved_findings\":null,\"status\":null}} -->\n\n<details>\n<summary><strong>Codex Review Summary</strong>: ✅ Completed</summary>\n\nThis comment shows the latest Codex review activity on this pull request.\n\n| Review | Status | Commit | Review trigger |\n| --- | --- | --- | --- |\n| 📝 **Code Review** | ✅ **Completed** <relative-time datetime=\"2026-12-31T16:59:07.499305Z\">2026-12-31T16:59:07.499305Z</relative-time> | `b07c8e6` | Manual request |\n\n\n\n<details> <summary>ℹ️ About Codex in GitHub</summary>\n<br/>\n\n[Your team has set up Codex to review pull requests in this repo](https://chatgpt.com/codex/cloud/settings/general). Reviews are triggered when you\n- Open a pull request for review\n- Mark a draft as ready\n- Comment \"@codex review\" or \"@codex security review\".\n\nCodex reacts with 👀 while any review is running, comments if it has suggestions, and reacts with 👍 once all reviews finish with no findings.\n\n</details>\n\n</details>","created_at":"2026-12-31T14:23:57Z","updated_at":"2026-12-31T16:59:08Z","user":{"id":199175422,"login":"chatgpt-codex-connector[bot]","type":"Bot"},"author_association":"NONE","performed_via_github_app":{"id":1144995,"slug":"chatgpt-codex-connector"}};
  const retiredCorrected={sourceHead:'9099e86171f951a1b0e41a7ace56db07b7c275f3',baseSha:'2e53022d721a6680fc02bad081865efd9e1b3de4'};
  const consumedIntegrated={sourceHead:'b07c8e6383a56ba544a01e097d7dcaef1b20cfaf',baseSha:'5f40cd9dfb559a26e5ff1c94ac9232ce3b434042'};
  for(const retired of [retiredCorrected,consumedIntegrated]){
    assert.equal(firstInstallRequest({...scope,...retired}),null,'retired corrected source/base cannot be selected');
    assert.equal(await prove(retired),null,'retired corrected integration no longer brands');
  }
  assert.equal(ready({comments:[oldOwner,oldOwner2,oldReply,owner,reply]}).valid,true,'both prior invocations and dirty record retained without authorizing new source');
  assert.equal(ready({comments:[oldOwner,oldOwner2,oldReply]}).valid,false,'old or dirty responses cannot qualify corrected source');
  assert.equal(ready({comments:[oldOwner2,reply]}).valid,false,'old subject cannot authorize new review');
  assert.equal(ready({comments:[owner,oldReply]}).valid,false,'dirty prior App cannot qualify current head');

  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:1,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:2,P1:1,P2:0}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],...analysis.findings.slice(0,-1)]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'2',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:1,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:3,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


test('exact #3894 closed Core diagnostic source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3894,
  "branch": "dot/2593-core-diagnostic-projection-20261231",
  "sourceHead": "b9b193a7809464ebecde5aaba33e5a69e0a73c72",
  "sourceTree": "dc4c0477b5a0d8da55f8eab0db15f2c768b0ccd5",
  "qualificationBase": "92a1aab03411587091ef9705d23ba19a856240d7",
  "qualificationTree": "d590ec7a214a09c5c254133fa4cbd7f3b37e1bb0",
  "files": [
    "scripts/windows/status-stephanos-core-daemon.ps1",
    "shared/agents/fixtures/stephanosCoreReviewedStatusV1.json",
    "shared/agents/stephanosCoreProcessObservationV1.test.mjs",
    "shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs"
  ],
  "paths": [
    "scripts/windows/status-stephanos-core-daemon.ps1"
  ],
  "added": [
    "shared/agents/fixtures/stephanosCoreReviewedStatusV1.json"
  ]
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T18:22:58Z');
  const endMs=Date.parse('2027-01-01T18:22:58Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('closed Core inventory diagnostic'));
  assert.ok(body.includes('No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, native installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['3d60e961b2585f79debe4c1d55bed5eaf4acf988','3d955852dd30d70930e7b2b7f38a7225c3491697']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='status-stephanos-core-daemon.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


test('exact #3905 WhatIf refusal source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3905,
  "branch": "dot/1814-lifeboat-whatif-refusal-20261231",
  "sourceHead": "5ef9d9e1f65a63ff8029cbaa8953718dfd762d5d",
  "qualificationBase": "6d24f6445d9603cf20cbd329e9621e65f762c23d",
  "files": [
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1",
    "shared/agents/battleBridgeRecoveryLifeboatInstallV1.test.mjs",
    "shared/agents/windowsAuthorityLifeboatPrincipalSidReviewV1.test.mjs",
    "tests/fixtures/windows-authority-lifeboat-principal-sid/historical-87f.json"
  ],
  "paths": [
    "scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1"
  ],
  "sourceTree": "2b832a6ad536ce94be481ff80c1ca1b764b6f0b4",
  "qualificationTree": "1962214edfc1ebc9ef3212a982cfa3411ff2e609",
  "added": [
    "tests/fixtures/windows-authority-lifeboat-principal-sid/historical-87f.json"
  ]
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T19:40:56Z');
  const endMs=Date.parse('2027-01-01T19:40:56Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const exactHistorical=prefix==='tests/fixtures/windows-authority-lifeboat-principal-sid/'&&entries.length===1&&entries[0].path==='historical-87f.json'&&entries[0].sha==='16f0abe4278621cf21baee252d60d682b85f696b';
    const sha=exactHistorical?'f2a249c59168dd2b855896e8e35b8d16af918eeb':id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,p===target.added[0]?'16f0abe4278621cf21baee252d60d682b85f696b':id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id(),'tests/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('Lifeboat WhatIf refusal'));
  assert.ok(body.includes('Source review only. No administrator consent, credentials or key access, bank staging or activation, task or process control, recovery execution, native installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['8f6fb09b7a5d9206415f450c37948f523d101c31','e77cb7e0e02968a9341930ff7949662c3a6beec6']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['frozen historical invalid cannot be waived',{analysis:{...analysis,findings:[{...analysis.findings[0],code:'windows-authority-source-evidence-invalid'}]}}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='install-battle-bridge-recovery-lifeboat-v1.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  const history=objects.get('trees/f2a249c59168dd2b855896e8e35b8d16af918eeb');
  const historyLeaf=history.tree[0], historySha=historyLeaf.sha;
  historyLeaf.sha=id();assert.equal(await prove({}),null,'historical leaf wrong content');historyLeaf.sha=historySha;
  historyLeaf.mode='100755';assert.equal(await prove({}),null,'historical leaf wrong mode');historyLeaf.mode='100644';
  history.tree.push({path:'extra.json',sha:id(),type:'blob',mode:'100644'});assert.equal(await prove({}),null,'historical extra leaf');history.tree.pop();
  history.truncated=true;assert.equal(await prove({}),null,'historical subtree truncated');history.truncated=false;
  const extraHistory={...headEstate,[target.added[0].replace('historical-87f.json','extra.json')]:id()};
  head.tree={sha:tree(extraHistory)};assert.equal(await prove({}),null,'changed new subtree');head.tree=savedHead;
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


test('exact #3877 saved-cube and hosted Windows fixture source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3877,
  "branch": "dot/1717-touch-cube-furniture-grab-arbitration-20261231",
  "sourceHead": "68f8fac69499652b1157bc48b27a06cc0b62ff1d",
  "qualificationBase": "be97d840600d5517a3991fb3c2750a52ae3205d5",
  "files": [
    "apps/spatial-bridge/holodeck-baseline-v0.mjs",
    "apps/spatial-bridge/holodeck-cube-interaction-v1.mjs",
    "apps/spatial-bridge/holodeck-furniture-v1.mjs",
    "scripts/windows/Test-StarfieldMonitorSplash.ps1",
    "shared/agents/spatialWorkspaceSavedCubesV1.test.mjs",
    "tests/spatial-workspace-saved-cubes-v1.test.mjs"
  ],
  "paths": [
    "scripts/windows/Test-StarfieldMonitorSplash.ps1"
  ],
  "sourceTree": "ba8a537c3b529195a965602b791596ce2d4c1878",
  "qualificationTree": "5fa2287aff6937188b682d1b132b71a82b191369",
  "added": [
    "shared/agents/spatialWorkspaceSavedCubesV1.test.mjs"
  ]
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T21:04:03Z');
  const endMs=Date.parse('2027-01-01T21:04:03Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id(),'tests/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('hosted Starfield monitor fixture and cube arbitration'));
  assert.ok(body.includes('Source review only. No native execution, administrator consent, process or task launch, game launch, headset or scene placement, installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['b76b81865c51b9eaf6f0989a510f5c213de1f46c','c3657966cd6bbc4cadc31cc86f03ef6093dd7b67']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['different unsupported finding cannot be waived',{analysis:{...analysis,findings:[{...analysis.findings[0],code:'windows-authority-source-evidence-invalid'}]}}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='Test-StarfieldMonitorSplash.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  base.parents=[...savedBaseParents,{sha:id()}];assert.equal(await prove({}),null,'two-parent policy base');base.parents=savedBaseParents;
  assert.equal(firstInstallRequest({...original,baseSha:'c'.repeat(40)}),null,'wrong original qualification base');
  assert.equal(ready({comments:[{...owner,body:body.replace('#3877 one-time exact hosted Starfield monitor fixture and cube arbitration qualified Windows-authority specialist source review.','#3877 old source review.')},reply]}).valid,false,'old subject');
  assert.equal(ready({comments:[owner,{...reply,created_at:at(startMs-1000),updated_at:at(startMs-1000)}]}).valid,false,'reply earlier than owner');
  assert.equal(ready({comments:[owner,{...reply,updated_at:at(startMs+2500)}]}).valid,false,'edited App reply');
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #3891 Mission Worker watchdog WMI projection source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3891,
  "branch": "dot/3709-mission-worker-cim-property-projection-20261231",
  "sourceHead": "a85c32d8e0c784dabc2763b72103cc4a3bc46314",
  "qualificationBase": "afff1c34e682291dee5bb4d90c777d02da82dff8",
  "files": [
    "scripts/battle-bridge-worker-watchdog-policy.test.mjs",
    "scripts/mission-worker-probe-legacy-heartbeat.test.mjs",
    "scripts/windows/probe-mission-orchestrator-worker-watchdog.ps1"
  ],
  "paths": [
    "scripts/windows/probe-mission-orchestrator-worker-watchdog.ps1"
  ],
  "sourceTree": "94ada3e1b963c2ab09023459cbbd250b1262c4d5",
  "qualificationTree": "773af7c7ee551edfb1327175cfae39ec2753e9fb",
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T21:46:38Z');
  const endMs=Date.parse('2027-01-01T21:46:38Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id(),'tests/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('Mission Worker watchdog WMI projection'));
  assert.ok(body.includes('Source review only. No native execution, administrator consent, process or task launch, installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['342061d5b074d71f78dae5f9eb0cba69bfcf3959','4f1a2cffa5bfc3f8192d5e4fccd104e59901bbf8']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['different unsupported finding cannot be waived',{analysis:{...analysis,findings:[{...analysis.findings[0],code:'windows-authority-source-evidence-invalid'}]}}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='probe-mission-orchestrator-worker-watchdog.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  base.parents=[...savedBaseParents,{sha:id()}];assert.equal(await prove({}),null,'two-parent policy base');base.parents=savedBaseParents;
  assert.equal(firstInstallRequest({...original,baseSha:'c'.repeat(40)}),null,'wrong original qualification base');
  assert.equal(ready({comments:[{...owner,body:body.replace('#3891 one-time exact Mission Worker watchdog WMI projection qualified Windows-authority specialist source review.','#3891 old source review.')},reply]}).valid,false,'old subject');
  assert.equal(ready({comments:[owner,{...reply,created_at:at(startMs-1000),updated_at:at(startMs-1000)}]}).valid,false,'reply earlier than owner');
  assert.equal(ready({comments:[owner,{...reply,updated_at:at(startMs+2500)}]}).valid,false,'edited App reply');
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #3621 Seed Canopy canonical inventory source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3621,
  "branch": "seed/3620-last-working-stephanos",
  "sourceHead": "3a64719730f6b6827a09c5709c2724578ff109d9",
  "qualificationBase": "90dd7c28274551a49f7d8f7d70cd08e4a6188dde",
  "files": [
    "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
    "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs",
    "shared/agents/starfieldVrOutcomeOwnershipSeedV1.test.mjs",
    "shared/project/fixtures/seedCanopyCanonicalInventoryV1.vectors.json",
    "shared/project/seedCanopyCanonicalInventoryV1.json",
    "shared/project/seedGardenProjectionV1.mjs",
    "shared/project/seedGardenProjectionV1.test.mjs",
    "shared/runtime/upliftWorkspaceProjectionV1.mjs",
    "shared/runtime/upliftWorkspaceProjectionV1.test.mjs",
    "src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs"
  ],
  "paths": [
    "src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs"
  ],
  "sourceTree": "256c360222896d5a1a02f4f2e37746dd566c9f1b",
  "qualificationTree": "d913085fa4beceba45f4d88d2a80dcd666aa09e1",
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2026-12-31T23:13:53Z');
  const endMs=Date.parse('2027-01-01T23:13:53Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id(),'tests/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('Seed Canopy canonical inventory'));
  assert.ok(body.includes('Source review only. No native execution, administrator consent, process or task launch, signing, installation, rollback, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['47e4cb0aaae94181880dfc8cc0baa6e031eaa210','ef95729dbbb9ea46d103aa0f431ba3c6064d8e38']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['different unsupported finding cannot be waived',{analysis:{...analysis,findings:[{...analysis.findings[0],code:'windows-authority-source-evidence-invalid'}]}}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const native=target.paths[0].split('/').reduce((node,name,index,parts)=>{const entry=node.tree.find(e=>e.path===name);return index===parts.length-1?entry:objects.get('trees/'+entry.sha)},headDirectory);
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  base.parents=[...savedBaseParents,{sha:id()}];assert.equal(await prove({}),null,'two-parent policy base');base.parents=savedBaseParents;
  assert.equal(firstInstallRequest({...original,baseSha:'c'.repeat(40)}),null,'wrong original qualification base');
  assert.equal(ready({comments:[{...owner,body:body.replace('#3621 one-time exact Seed Canopy canonical inventory qualified Windows-authority specialist source review.','#3621 old source review.')},reply]}).valid,false,'old subject');
  assert.equal(ready({comments:[owner,{...reply,created_at:at(startMs-1000),updated_at:at(startMs-1000)}]}).valid,false,'reply earlier than owner');
  assert.equal(ready({comments:[owner,{...reply,updated_at:at(startMs+2500)}]}).valid,false,'edited App reply');
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #3919 fourteen-path reviewer commissioning pin source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3919,
  "branch": "dot/1506-reader-refresh-evidence-preservation-20261231",
  "sourceHead": "c5924d5fa524ffd42fb86d7645714ff9b1daa156",
  "qualificationBase": "dfdfad773eb12645a37e3d47ea12fad9d4550dcb",
  "files": [
    "scripts/battle-bridge-github-sync-and-refresh.test.mjs",
    "scripts/battle-bridge-github-sync-executor.mjs",
    "scripts/battle-bridge-github-sync-executor.test.mjs",
    "scripts/battle-bridge-github-sync-policy.mjs",
    "scripts/battle-bridge-github-sync-policy.test.mjs",
    "scripts/battle-bridge-post-sync-refresh.test.mjs",
    "scripts/prepare-reviewer-policy-pin.mjs",
    "scripts/sovereign-commander-reviewer-install.mjs",
    "scripts/sovereign-reviewer-first-commissioning.mjs",
    "scripts/sovereign-reviewer-first-commissioning.test.mjs",
    "scripts/tests/reviewer-first-install.test.mjs",
    "scripts/windows/confirm-sovereign-reviewer-first-install.ps1",
    "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
    "shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs"
  ],
  "paths": [
    "scripts/windows/confirm-sovereign-reviewer-first-install.ps1"
  ],
  "sourceTree": "150c8cdc6293590b1da7b1b3bd5bda5b3cb23e6e",
  "qualificationTree": "42b92122b19aee47e99b83a1638d81e99cad4bda",
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-01T09:37:59Z');
  const endMs=Date.parse('2027-01-02T09:37:59Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id(),'tests/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('26-file source identities'));
  assert.ok(body.includes("Source review only. No runtime invocation, administrator consent, credential or key access, signer enrollment, release approval, reader package or lock publication, installation, restart, replay, merge or deployment authority."));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['74e939a45cc1e67511f037783a763f9f2b494233','b20b4f14f3e0589a691755cadf3984899fd89eec','892df6e5dd1d3e6a1e627b7dab0748ff99bb0fca','794f44d8c8c65942e0635d7d25f7c7b0f111ade0','425c76c249d934a17f1e94cee9339742361a8b1d','4045f67e4fe4f3de33dad565e074d8fc0286d89b']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  assert.equal(firstInstallRequest({...original,files:original.files.filter(f=>!['scripts/prepare-reviewer-policy-pin.mjs','scripts/sovereign-reviewer-first-commissioning.mjs','scripts/sovereign-reviewer-first-commissioning.test.mjs'].includes(f.filename))}),null,'old eleven-path scope refuses');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['different unsupported finding cannot be waived',{analysis:{...analysis,findings:[{...analysis.findings[0],code:'windows-authority-source-evidence-invalid'}]}}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const native=target.paths[0].split('/').reduce((node,name,index,parts)=>{const entry=node.tree.find(e=>e.path===name);return index===parts.length-1?entry:objects.get('trees/'+entry.sha)},headDirectory);
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  base.parents=[...savedBaseParents,{sha:id()}];assert.equal(await prove({}),null,'two-parent policy base');base.parents=savedBaseParents;
  assert.equal(firstInstallRequest({...original,baseSha:'c'.repeat(40)}),null,'wrong original qualification base');
  assert.equal(ready({comments:[{...owner,body:body.replace("#3919 one-time exact fourteen-path reviewer profile and commissioning pin successor qualified Windows-authority specialist review.",'#3919 one-time exact reviewer profile successor qualified Windows-authority specialist review.')},reply]}).valid,false,'old subject');
  assert.equal(ready({comments:[owner,{...reply,created_at:at(startMs-1000),updated_at:at(startMs-1000)}]}).valid,false,'reply earlier than owner');
  assert.equal(ready({comments:[owner,{...reply,updated_at:at(startMs+2500)}]}).valid,false,'edited App reply');
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});


test('exact #3950 Core status future-age source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3950,
  "branch": "agent/2593-core-status-future-age-evidence",
  "sourceHead": "f403d2063a239a05ea545d2bf876b97b2a90e560",
  "sourceTree": "9f53c498ff514d0cdf5043196170ae993b898446",
  "qualificationBase": "f9e71dd267633b368288bd8c195f8c54d53a9e21",
  "qualificationTree": "652044eb73db5fd0b08564942dd8129d1ff8fea4",
  "files": [
    "scripts/windows/status-stephanos-core-daemon.ps1",
    "shared/agents/stephanosCoreProcessObservationV1.test.mjs"
  ],
  "paths": ["scripts/windows/status-stephanos-core-daemon.ps1"],
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-01T16:21:08Z');
  const endMs=Date.parse('2027-01-02T16:21:08Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('Core status future-age proof'));
  assert.ok(body.includes('No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, native installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['0ff993c2a8615f2ea53af07961ff102d1a510516','b9b193a7809464ebecde5aaba33e5a69e0a73c72','2232e0922bd671f4ff16e890c50d378fe844a0b4']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='status-stephanos-core-daemon.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #3966 corrected Desktop Commander watchdog inventory source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3966,
  "branch": "dot/2573-desktop-watchdog-inventory-20270101",
  "sourceHead": "bb2990923d81d2e588172937591b7b0b3db1369c",
  "sourceTree": "123a7ac872b6f50b49ba89e2fa467c7e11798084",
  "qualificationBase": "7ca5c3b7f9471f646fc0f042281db50c16dc0b0b",
  "qualificationTree": "f605b1121db3e7cdc66a72ede79bf32fbf4c906c",
  "files": [
    "scripts/desktop-commander-watchdog.test.mjs",
    "scripts/windows-launcher-defaults.test.mjs",
    "scripts/windows/run-desktop-commander-watchdog-hidden.ps1"
  ],
  "paths": ["scripts/windows/run-desktop-commander-watchdog-hidden.ps1"],
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-01T22:12:58Z');
  const endMs=Date.parse('2027-01-02T22:12:58Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs=Object.fromEntries(target.files.map(p=>[p,id()]));
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('corrected Desktop Commander watchdog inventory hosted Windows proof'));
  assert.ok(body.includes('all 13 cases and complete-zero/coercion launch predicates'));
  const historicalOwner={...owner,id:1,created_at:'2027-01-01T20:07:19Z',updated_at:'2027-01-01T20:07:19Z',body:"@codex review\n\n#3966 one-time exact Desktop Commander watchdog inventory qualified Windows-authority specialist source review.\nPerform a qualified Windows-authority specialist review: Review the complete exact-head diff across all three paths, including unchanged fixed executable and task authority, existing S4U principal, exact Name/CommandLine-only CIM projection and original local match predicates, fail-closed query failure and opaque rows, typed incomplete/null count, complete numeric-zero prerequisite for the unchanged bounded local start, independent before/after observations and complete singleton local-match-only result. Explicitly assess the retained non-atomic observation/start race and limited matcher identity; no authenticated remote connection, process identity, duplicate prevention, actual native adoption or downstream capacity/restore proof is inferred. Verify preserved package version and cross-heal ownership, no added operation/authority, actual hosted PowerShell 5.1 pure fixture and existing Windows WMI matcher/test-host projection proof without raw command-line disclosure. Preserve all original owner, credential and runtime boundaries; historical #2520 wake-ignition scope remains unchanged.\nHead 2adaca9c5623dc938443df3f877a06a6c06488e5\nBase 808271cff6b522da92050f7f99fa7930f2812c89\n- scripts/desktop-commander-watchdog.test.mjs\n- scripts/windows-launcher-defaults.test.mjs\n- scripts/windows/run-desktop-commander-watchdog-hidden.ps1\nSource review only. No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, package installation, approval issuance, native activation, merge or deployment authority."};
  assert.equal(ready({comments:[historicalOwner,owner,reply]}).valid,true,'old owner request is historical, not replayed');
  assert.equal(ready({comments:[historicalOwner,reply]}).valid,false,'old request cannot qualify corrected material');
  assert.ok(body.includes('No live dispatch, process or task start/stop/restart, lock retirement, administrator consent, credential or key access, package installation, approval issuance, native activation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['84474fd1d4d66b345a228972b9cdfa6a32c6415c','bf147513d2c4f5dd27bcaed67694ea51aad0222d','ae4e7134d10daacd3194e57352c9f5faf0716d51','34dc59c8dfae7d9543611784b485f0bd5f2ec96b','2adaca9c5623dc938443df3f877a06a6c06488e5','493ca85af81c0f555a067999922d95aa030612a0','e227e45e6c12a0efb2783cf8741edf7f3bcf4dad','9ec8a79ebcf90951dcdd6ace71b3b7fb212e3189','267a1bd34bb4f656b4e1a2e35bf61ab945858fff']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  const modified=target.files.find(p=>!target.added.includes(p));
  base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage');base.tree=savedBase;
  head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage');head.tree=savedHead;
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='run-desktop-commander-watchdog-hidden.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});
test('exact #3981 managed-only owner-observer source-stage policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3981,
  "branch": "fix/2961-observer-managed-source-stage-v7",
  "sourceHead": "e1e5061fdbe31b94a2cc4048287ab2d13866c028",
  "qualificationBase": "2ca3d36080a38525269ff48516df26393d10152a",
  "files": [
    "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
    "scripts/windows/SovereignOwnerObservationNativeV1.cs",
    "scripts/windows/SovereignOwnerObservationPipeV1.cs",
    "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
    "scripts/windows/test-sovereign-owner-observation-v1.ps1"
  ],
  "paths": [
    "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
    "scripts/windows/SovereignOwnerObservationNativeV1.cs",
    "scripts/windows/SovereignOwnerObservationPipeV1.cs",
    "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
    "scripts/windows/test-sovereign-owner-observation-v1.ps1"
  ],
  "sourceTree": "c889e2928043e28ab90a89d4b8e5f6176deebf67",
  "qualificationTree": "a2b04ce6837c9e26bc63926c135fec382847a7d5",
  "added": [
    "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
    "scripts/windows/SovereignOwnerObservationNativeV1.cs",
    "scripts/windows/SovereignOwnerObservationPipeV1.cs",
    "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
    "scripts/windows/test-sovereign-owner-observation-v1.ps1"
  ]
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-01T22:55:11Z');
  const endMs=Date.parse('2027-01-02T22:55:11Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const exactFixture=prefix==='scripts/windows/fixtures/' && entries.length===1 && entries[0].path==='OwnerObservationNativeFixturesV1.cs' &&
      entries[0].type==='blob' && entries[0].mode==='100644' && entries[0].sha==='5dd6878ebe7218b45e0f9baaf24142e03695c868';
    const sha=exactFixture?'f907df1b8dc160d6284cf5a5861265dbbb53cf20':id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs=Object.fromEntries(target.files.filter(p=>!target.added.includes(p)).map(p=>[p,id()]));
  const sourceBlobs={
  "scripts/windows/SovereignOwnerObservationNativeV1.cs": "594eb378d181161de35f29048db8e69aebf8197a",
  "scripts/windows/SovereignOwnerObservationIdentityV1.cs": "6e8bda8375b7d68b3967da034442fed3ff28a17c",
  "scripts/windows/SovereignOwnerObservationPipeV1.cs": "f5c82758503ee1b2bfb6b3e7ef77c94ca0737925",
  "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs": "5dd6878ebe7218b45e0f9baaf24142e03695c868",
  "scripts/windows/test-sovereign-owner-observation-v1.ps1": "b2cd03477e9dcecffdfd49ea79c12861430b9cac"
};
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('managed-only owner-observer source-stage'));
  assert.ok(body.includes('isolated managed 15-case proof'));
  const historicalOwner={...owner,id:1,created_at:at(startMs-1000),updated_at:at(startMs-1000),
    body:body.replace(sourceHead,'a5438b3c504403057424bcc1cd9d55337cb53e23')};
  assert.equal(ready({comments:[historicalOwner,reply]}).valid,false,'historical owner cannot qualify current scope');
  assert.ok(body.includes('No actual native observation, process or task launch/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, trust change, native activation, installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['a5438b3c504403057424bcc1cd9d55337cb53e23','37daddd4'.padEnd(40,'0'),'327bdda1'.padEnd(40,'0')]) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  for(const modified of target.files){
    base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'preexisting target '+modified);base.tree=savedBase;
    head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage '+modified);head.tree=savedHead;
  }
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='SovereignOwnerObservationNativeV1.cs');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  const fixtureDir=windows.tree.find(e=>e.path==='fixtures');
  const fixtureTree=objects.get('trees/'+fixtureDir.sha), fixtureLeaf=fixtureTree.tree[0];
  assert.equal(fixtureDir.sha,'f907df1b8dc160d6284cf5a5861265dbbb53cf20');
  fixtureLeaf.mode='100755';assert.equal(await prove({}),null,'wrong fixture leaf mode');fixtureLeaf.mode='100644';
  fixtureTree.tree.push({path:'extra.cs',sha:id(),type:'blob',mode:'100644'});assert.equal(await prove({}),null,'extra fixture');fixtureTree.tree.pop();
  fixtureTree.truncated=true;assert.equal(await prove({}),null,'truncated fixture');fixtureTree.truncated=false;
  const savedLeafSha=fixtureLeaf.sha;fixtureLeaf.sha=id();assert.equal(await prove({}),null,'wrong fixture leaf');fixtureLeaf.sha=savedLeafSha;
  base.tree={sha:tree({...current,'scripts/windows/fixtures/other.cs':id()})};assert.equal(await prove({}),null,'preexisting fixture directory');base.tree=savedBase;
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});
test('exact #3992 confirmed denied owner SID and Core helper digest source-only policy successor'+' rejects all scope and custody widening',async t=>{
  const target={
  "prNumber": 3992,
  "branch": "fix/2573-tailnet-denied-sid-diagnostic-20270101",
  "sourceHead": "a7b6c80b30235c119fe69ac40612de7444e15135",
  "qualificationBase": "c24a3841b33e38c88c7c2d689555c7c74ccda4a1",
  "files": [
    "scripts/sovereign-maintenance-owner-observation-v2.mjs",
    "scripts/sovereign-maintenance-owner-observation-v2.test.mjs",
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1",
    "shared/agents/sovereignControlSystemStatusV1.mjs"
  ],
  "paths": [
    "scripts/windows/read-sovereign-maintenance-owner-v2.ps1",
    "scripts/windows/stephanos-core-process-observation.ps1"
  ],
  "sourceTree": "d107a240c3c2094ba8fc1747220b08cdf2b7dfe0",
  "qualificationTree": "739c85c322f825f128d92b2f91055d0d3cd92530",
  "added": []
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-02T10:21:49Z');
  const endMs=Date.parse('2027-01-03T10:21:49Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={schemaVersion:'stephanos.independent-security-analysis.v1',verdict:'findings',
    finalVerdict:'INDEPENDENT_SECURITY_REVIEW_FINDINGS',counts:{P0:target.paths.length,P1:0,P2:0},proofRefs:[],
    findings:target.paths.map(path=>({severity:'P0',code:'unsupported-high-risk-surface',path}))};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs={
  "scripts/windows/read-sovereign-maintenance-owner-v2.ps1": "7230aca36fa7b1b0b34024bda5c484b6866b48c9",
  "scripts/sovereign-maintenance-owner-observation-v2.mjs": "1bbbfe263d5f15c7bffbd539f865875338a2b6e6",
  "shared/agents/sovereignControlSystemStatusV1.mjs": "6eb4cd27c49587136f72056dff24457c563751b8",
  "scripts/sovereign-maintenance-owner-observation-v2.test.mjs": "0908c5d2050dac05a1ef8dadcd70033f9e9f2b7d",
  "scripts/windows/stephanos-core-process-observation.ps1": "98f6e8c71ddd48bb524353e739a44b1e6fe44539"
};
  const sourceBlobs={
  "scripts/windows/read-sovereign-maintenance-owner-v2.ps1": "6cdb1ceeb53426c213d3ba4f1d82730616a0c834",
  "scripts/sovereign-maintenance-owner-observation-v2.mjs": "697a0b5aad1759841d585a8cb5b5fc23d024ac8e",
  "shared/agents/sovereignControlSystemStatusV1.mjs": "44cc28780bd7095f4197a1d77cd75d873c9130b5",
  "scripts/sovereign-maintenance-owner-observation-v2.test.mjs": "e08e7dd98cd5af7dc62fdd24c63f840fbbd08dc5",
  "scripts/windows/stephanos-core-process-observation.ps1": "eeff192a660d4776e8c6c645ef2a76bf786c5b27"
};
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('denied owner SID diagnostic and Core helper coherence'));
  assert.ok(body.includes('canonical LF/CRLF SHA256'));
  const historicalOwner={...owner,id:1,created_at:at(startMs-1000),updated_at:at(startMs-1000),
    body:body.replace(sourceHead,'809cc969fc9cfbd91d486a3febdd3c9608194e56')};
  assert.equal(ready({comments:[historicalOwner,reply]}).valid,false,'historical owner cannot qualify current scope');
  assert.ok(body.includes('No new query, process or task launch/stop/restart, lock retirement, administrator consent, credential or key access, signer enrollment, approval issuance, trust change, native activation, installation, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of ['809cc969fc9cfbd91d486a3febdd3c9608194e56','9cda613408d9c22e5ebb961d1cdbd7e4186921be']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  for(const modified of target.files){
    base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage '+modified);base.tree=savedBase;
    head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage '+modified);head.tree=savedHead;
  }
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='read-sovereign-maintenance-owner-v2.ps1');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  const observer=windows.tree.find(e=>e.path==='stephanos-core-process-observation.ps1');observer.mode='100755';assert.equal(await prove({}),null,'wrong Core helper caller mode');observer.mode='100644';
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});

test('exact #4006 original ACL fixture source-only policy successor rejects scope and custody widening',async t=>{
  const target={
  "prNumber": 4006,
  "branch": "dot/2961-original-native-acl-fixture-source-20270102",
  "sourceHead": "c0dd1f6ff285f6efe843dc7dc9b4a050aa302990",
  "qualificationBase": "4a9aaff095f1143eee6bee220f16883a1ae274a6",
  "files": [
    "scripts/fixtures/sovereign-owner-observation-acl-v1.json",
    "scripts/sovereign-owner-observation-native-acl-v1.test.mjs",
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "paths": [
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "sourceTree": "58b9102a34a2784da9991a5abf459972909ee140",
  "qualificationTree": "df8c11ffef586f1a203a7b2946719774d382ee0f",
  "added": [
    "scripts/fixtures/sovereign-owner-observation-acl-v1.json",
    "scripts/sovereign-owner-observation-native-acl-v1.test.mjs",
    "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "originalSourceParent": "f5f4641f2a8fc431f447147577a8a256e5dc7e4d"
};
  const other=readerInstallScope;
  const startMs=Date.parse('2027-01-02T15:45:04Z');
  const endMs=Date.parse('2027-01-03T15:45:04Z');
  const at=ms=>new Date(ms).toISOString();
  const requested=at(startMs+1000),answered=at(startMs+2000);
  t.mock.method(Date,'now',()=>startMs+3000);
  const baseSha='a'.repeat(40),sourceHead='b'.repeat(40);
  const analysis={
  "schemaVersion": "stephanos.independent-security-analysis.v1",
  "findings": [
    {
      "severity": "P0",
      "code": "unsupported-high-risk-surface",
      "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
      "path": "scripts/windows/SovereignOwnerObservationNativeSupportV1.h"
    },
    {
      "severity": "P0",
      "code": "unsupported-high-risk-surface",
      "summary": "This high-risk surface requires a separate qualified specialist reviewer.",
      "path": "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
    }
  ],
  "counts": {
    "P0": 2,
    "P1": 0,
    "P2": 0
  },
  "verdict": "findings",
  "proofRefs": [
    "proofs/changed-file/scripts/fixtures/sovereign-owner-observation-acl-v1.json",
    "proofs/changed-file/scripts/sovereign-owner-observation-native-acl-v1.test.mjs",
    "proofs/changed-file/scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
    "proofs/changed-file/scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp"
  ],
  "finalVerdict": "INDEPENDENT_SECURITY_REVIEW_FINDINGS"
};
  const scope={repository:'Cheekyfellastef/stephan-os',prNumber:target.prNumber,branch:target.branch,sourceHead,baseSha,analysis,
    files:target.files.map(filename=>({filename,status:'added',sha:{"scripts/fixtures/sovereign-owner-observation-acl-v1.json":"8eb968164b783b89e686f5ee5694b6f5a3225198","scripts/sovereign-owner-observation-native-acl-v1.test.mjs":"f48a15ed8a219d85f4ec082ad8c07b7f28fdcb0d","scripts/windows/SovereignOwnerObservationNativeSupportV1.h":"79129bf3f53777bdb0fd2edd03381b63572b8266","scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp":"4cc5e8621e183d26234b5757d096ef59982b7dc3"}[filename]}))};
  let next=0;const id=()=>(++next).toString(16).padStart(40,'0');
  const objects=new Map(), byEntries=new Map();
  function tree(files,prefix=''){
    const names=new Set(Object.keys(files).filter(p=>p.startsWith(prefix)).map(p=>p.slice(prefix.length).split('/')[0]));
    const entries=[];
    for(const name of names){
      const path=prefix+name;
      if(Object.hasOwn(files,path))entries.push({path:name,type:'blob',mode:'100644',sha:files[path]});
      else entries.push({path:name,type:'tree',mode:'040000',sha:tree(files,path+'/')});
    }
    entries.sort((a,b)=>a.path.localeCompare(b.path));
    const key=JSON.stringify(entries);if(byEntries.has(key))return byEntries.get(key);
    const sha=id();objects.set('trees/'+sha,{sha,truncated:false,tree:entries});byEntries.set(key,sha);return sha;
  }
  const priorBlobs={};
  const sourceBlobs={
  "scripts/fixtures/sovereign-owner-observation-acl-v1.json": "8eb968164b783b89e686f5ee5694b6f5a3225198",
  "scripts/sovereign-owner-observation-native-acl-v1.test.mjs": "f48a15ed8a219d85f4ec082ad8c07b7f28fdcb0d",
  "scripts/windows/SovereignOwnerObservationNativeSupportV1.h": "79129bf3f53777bdb0fd2edd03381b63572b8266",
  "scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp": "4cc5e8621e183d26234b5757d096ef59982b7dc3"
};
  const priorPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const newPolicy=Object.fromEntries(dualPolicyFiles.map(p=>[p,id()]));
  const retained={'docs/retained.md':id(),'scripts/windows/existing.ps1':id(),'scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs':'5dd6878ebe7218b45e0f9baaf24142e03695c868','scripts/tests/existing.mjs':id(),'scripts/fixtures/existing.mjs':id(),'shared/agents/fixtures/existing.json':id()};
  const pinnedRetained={'main.js':id(),'shared/runtime/startupLaunchDiagnostics.mjs':id(),'tests/launcher-discovery-startup-parallel.test.mjs':id()};
  const prior={...priorBlobs,...priorPolicy,...retained,...pinnedRetained};
  const sourceEstate={...sourceBlobs,...priorPolicy,...retained,...pinnedRetained};
  const current={...priorBlobs,...newPolicy,...retained,...pinnedRetained};
  const headEstate={...sourceBlobs,...newPolicy,...retained,...pinnedRetained};
  function commit(sha,files,parents=[]){
    const obj={sha,tree:{sha:tree(files)},parents:parents.map(sha=>({sha}))};
    objects.set('commits/'+sha,obj);return obj;
  }
  const pinned=commit(target.qualificationBase,prior);
  const reviewed=commit(target.sourceHead,sourceEstate,[target.originalSourceParent,target.qualificationBase]);
  const reviewedTree=target.sourceTree;
  objects.set('trees/'+reviewedTree,{...objects.get('trees/'+reviewed.tree.sha),sha:reviewedTree});
  reviewed.tree={sha:reviewedTree};
  const priorTree=target.qualificationTree;
  const pinnedTree=objects.get('trees/'+pinned.tree.sha);
  objects.set('trees/'+priorTree,{...pinnedTree,sha:priorTree});
  pinned.tree={sha:priorTree};
  const base=commit(baseSha,current,[target.qualificationBase]);
  const head=commit(sourceHead,headEstate,[target.sourceHead,baseSha]);
  base.committer={date:at(startMs+100)};head.committer={date:at(startMs+200)};
  const read=key=>objects.get(key);
  const prove=overrides=>verifyFirstInstallIntegration({...scope,...overrides},read);
  const integration=await prove({});assert.ok(integration,'exact policy-only integration');
  const bound={...scope,integration};
  const body=firstInstallRequest(bound);
  assert.ok(body?.includes('#'+target.prNumber+' one-time')&&body.includes('Head '+sourceHead)&&body.includes('Base '+baseSha));
  assert.ok(!body.includes('#'+other.prNumber+'.'));
  const owner={id:3,user:{login:'Cheekyfellastef',id:267490109,type:'User'},author_association:'OWNER',
    created_at:requested,updated_at:requested,body};
  const reply={id:4,user:{login:'chatgpt-codex-connector[bot]',type:'Bot',id:199175422},
    performed_via_github_app:{id:1144995,slug:'chatgpt-codex-connector'},created_at:answered,updated_at:answered,
    resolved_commit_id:sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+sourceHead};
  const ready=overrides=>adjudicateFirstInstall({...bound,comments:[owner,reply],...overrides});
  assert.equal(ready({}).valid,true);
  assert.equal(ready({}).artifact?.sourceHead,sourceHead);
  assert.equal(ready({}).artifact?.baseSha,baseSha);
  assert.ok(body.includes('original ACL fixture source-stage'));
  assert.ok(body.includes('96469f3698dc3f9ea0c7fdffceb33c4bf7f96c95ea05ed9875be46a08e7acd69'));
  const historicalOwner={...owner,id:1,created_at:at(startMs-1000),updated_at:at(startMs-1000),
    body:body.replace(sourceHead,'809cc969fc9cfbd91d486a3febdd3c9608194e56')};
  assert.equal(ready({comments:[historicalOwner,reply]}).valid,false,'historical owner cannot qualify current scope');
  assert.ok(body.includes('No native compilation, fixture execution, ACL or permission change, signer or credential access, role enrollment, arbitrary process or task, activation, installation, lock retirement, repair, approval issuance, merge or deployment authority.'));
  const originalTree=reviewed.tree;
  reviewed.tree={sha:id()};
  assert.equal(await prove({}),null,'different reviewed tree');
  reviewed.tree=originalTree;
  assert.equal(ready({comments:[owner,reply,{...owner,id:5,body:body.replace(sourceHead,target.sourceHead)}]}).valid,false);
  assert.deepEqual(ready({}).analysis.findings,[]);
  const original={...scope,sourceHead:target.sourceHead,baseSha:target.qualificationBase};
  for(const oldHead of [target.originalSourceParent,'809cc969fc9cfbd91d486a3febdd3c9608194e56','9cda613408d9c22e5ebb961d1cdbd7e4186921be']) assert.equal(firstInstallRequest({...original,sourceHead:oldHead}),null,'earlier source is not authorized');
  const originalBody=firstInstallRequest(original);
  assert.ok(originalBody?.includes('Head '+target.sourceHead));
  assert.equal(firstInstallRequest({...original,baseSha}),null);
  assert.equal(adjudicateFirstInstall({...original,comments:[{...owner,body:originalBody},
    {...reply,resolved_commit_id:target.sourceHead,body:"Codex Review: Didn't find any major issues. Reviewed commit: "+target.sourceHead}]}).valid,false,'no pre-policy direct review');
  for(const [label,override] of [
    ['forged integration',{integration:{...integration}}],
    ['wrong branch',{branch:target.branch+'x'}],
    ['wrong target',{prNumber:other.prNumber,branch:other.branch,files:other.files.map(filename=>({filename}))}],
    ['wrong path',{analysis:{...analysis,findings:analysis.findings.map((f,i)=>i?f:{...f,path:other.paths[0]})}}],
    ['missing P0',{analysis:{...analysis,findings:analysis.findings.slice(1),counts:{P0:0,P1:0,P2:0}}}],
    ['extra P1',{analysis:{...analysis,counts:{P0:1,P1:1,P2:0}}}],
    ['separate P2 not admitted',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P2',code:'DYNAMIC_EXECUTION',path:null}],counts:{P0:1,P1:0,P2:1}}}],
    ['duplicate App',{comments:[owner,reply,{...reply,id:6}]}],
    ['duplicate P0',{analysis:{...analysis,findings:[analysis.findings[0],analysis.findings[0]]}}],
    ['malformed P0 count',{analysis:{...analysis,counts:{P0:'1',P1:0,P2:0}}}],
    ['wrong count',{analysis:{...analysis,counts:{P0:8,P1:0,P2:0}}}],
    ['extra P0',{analysis:{...analysis,findings:[...analysis.findings,{severity:'P0',code:'other',path:target.files[0]}],counts:{P0:2,P1:0,P2:0}}}],
    ['missing file',{files:scope.files.slice(1)}],
    ['extra file',{files:[...scope.files,{filename:'extra'}]}],
    ['rename',{files:[{...scope.files[0],previous_filename:'old'},...scope.files.slice(1)]}],
    ['wrong source hash',{files:[{...scope.files[0],sha:'f'.repeat(40)},...scope.files.slice(1)]}],
    ['not addition',{files:[{...scope.files[0],status:'modified'},...scope.files.slice(1)]}],
    ['changed historical finding summary',{analysis:{...analysis,findings:[{...analysis.findings[0],summary:'different'},analysis.findings[1]]}}],
    ['changed historical proof refs',{analysis:{...analysis,proofRefs:[...analysis.proofRefs,'proofs/extra']}}],
    ['artifact digest changed owner',{comments:[{...owner,body:body.replace('96469f3698dc3f9ea0c7fdffceb33c4bf7f96c95ea05ed9875be46a08e7acd69','f'.repeat(64))},reply]}],
    ['edited owner',{comments:[{...owner,updated_at:answered},reply]}],
    ['not OWNER',{comments:[{...owner,author_association:'MEMBER'},reply]}],
    ['wrong owner id',{comments:[{...owner,user:{...owner.user,id:3}},reply]}],
    ['wrong scope subject',{comments:[{...owner,body:body.replace('#'+target.prNumber+' one-time','#'+other.prNumber+' one-time')},reply]}],
    ['duplicate owner',{comments:[owner,{...owner,id:3},reply]}],
    ['before window',{comments:[{...owner,created_at:at(startMs-1000),updated_at:at(startMs-1000)},reply]}],
    ['wrong App',{comments:[owner,{...reply,performed_via_github_app:null}]}],
    ['old reviewed head',{comments:[owner,{...reply,resolved_commit_id:target.sourceHead}]}],
    ['unresolved reviewer finding',{comments:[owner,{...reply,body:reply.body.replace("Didn't find any major issues.","Found a P1 issue.")}]}],
  ])assert.equal(ready(override).valid,false,label);
  const savedParents=head.parents;head.parents=[{sha:baseSha},{sha:target.sourceHead}];assert.equal(await prove({}),null,'wrong parents');head.parents=savedParents;
  const savedBaseParents=base.parents;base.parents=[{sha:other.sourceHead}];assert.equal(await prove({}),null,'wrong policy base parent');base.parents=savedBaseParents;
  const savedPinnedTree=pinned.tree;pinned.tree={sha:id()};assert.equal(await prove({}),null,'wrong pinned actual protected tree');pinned.tree=savedPinnedTree;
  base.parents=[{sha:dualPrePolicyMain}];assert.equal(await prove({}),null,'old policy parent cannot admit new scopes');base.parents=savedBaseParents;
  const savedBase=base.tree,savedHead=head.tree;
  head.tree={sha:tree({...headEstate,'main.js':id()})};assert.equal(await prove({}),null,'reverted protected launcher timing path');head.tree=savedHead;
  base.tree={sha:tree({...current,'docs/extra.md':id()})};assert.equal(await prove({}),null,'unrelated policy base change');base.tree=savedBase;
  base.tree={sha:tree({...current,[dualPolicyFiles[0]]:priorPolicy[dualPolicyFiles[0]]})};assert.equal(await prove({}),null,'missing policy change');base.tree=savedBase;
  for(const modified of target.files){
    base.tree={sha:tree({...current,[modified]:id()})};assert.equal(await prove({}),null,'changed preimage '+modified);base.tree=savedBase;
    head.tree={sha:tree({...headEstate,[modified]:id()})};assert.equal(await prove({}),null,'changed postimage '+modified);head.tree=savedHead;
  }
  if(target.added.length){
    base.tree={sha:tree({...current,[target.added[0]]:id()})};assert.equal(await prove({}),null,'new file preexisting on base');base.tree=savedBase;
    const missing={...headEstate};delete missing[target.added[0]];head.tree={sha:tree(missing)};assert.equal(await prove({}),null,'missing new file');head.tree=savedHead;
  }
  head.tree={sha:tree({...headEstate,'docs/retained.md':id()})};assert.equal(await prove({}),null,'unrelated path reverted');head.tree=savedHead;
  head.tree={sha:tree({...headEstate,'docs/extra.md':id()})};assert.equal(await prove({}),null,'extra target change');head.tree=savedHead;
  const headDirectory=objects.get('trees/'+head.tree.sha);
  headDirectory.truncated=true;assert.equal(await prove({}),null,'truncated source tree');headDirectory.truncated=false;
  const windows=objects.get('trees/'+objects.get('trees/'+headDirectory.tree.find(e=>e.path==='scripts').sha).tree.find(e=>e.path==='windows').sha);
  const native=windows.tree.find(e=>e.path==='SovereignOwnerObservationNativeSupportV1.h');
  native.mode='100755';assert.equal(await prove({}),null,'wrong native file mode');native.mode='100644';
  const fixture=objects.get('trees/'+windows.tree.find(e=>e.path==='fixtures').sha).tree.find(e=>e.path==='OwnerObservationNativeLauncherFixturesV1.cpp');fixture.mode='100755';assert.equal(await prove({}),null,'wrong C++ fixture mode');fixture.mode='100644';
  const priorParents=reviewed.parents;reviewed.parents=[];assert.equal(await prove({}),null,'missing original source parents');
  reviewed.parents=[{sha:target.qualificationBase},{sha:target.originalSourceParent}];assert.equal(await prove({}),null,'reversed original source parents');
  reviewed.parents=[{sha:other.sourceHead},{sha:target.qualificationBase}];assert.equal(await prove({}),null,'wrong original material parent');reviewed.parents=priorParents;
  const pinnedDir=objects.get('trees/'+reviewed.tree.sha);pinnedDir.truncated=true;assert.equal(await prove({}),null,'truncated original source tree');pinnedDir.truncated=false;
  assert.ok(await prove({}));
  const oldPolicyDate=base.committer.date,oldSuccessorDate=head.committer.date;
  // Reproduce independently observed red: exact immutable owner and App
  // receipts can appear before the policy-only base and successor commits.
  base.committer.date=at(startMs+2500);head.committer.date=at(startMs+2750);
  const lateIntegration=await prove({});assert.ok(lateIntegration);
  assert.equal(ready({integration:lateIntegration}).valid,false,'owner/App predate policy and successor');
  const afterBoth={...owner,created_at:at(startMs+2800),updated_at:at(startMs+2800)};
  const afterReply={...reply,created_at:at(startMs+2900),updated_at:at(startMs+2900)};
  assert.equal(ready({integration:lateIntegration,comments:[afterBoth,afterReply]}).valid,true,'owner/App after both exact commits');
  const simultaneous={...owner,created_at:head.committer.date,updated_at:head.committer.date};
  assert.equal(ready({integration:lateIntegration,comments:[simultaneous,afterReply]}).valid,false,'owner at successor timestamp is not after');
  const between={...owner,created_at:at(startMs+2600),updated_at:at(startMs+2600)};
  assert.equal(ready({integration:lateIntegration,comments:[between,afterReply]}).valid,false,'owner after policy but before successor');
  assert.equal(ready({integration:lateIntegration,comments:[afterBoth,reply]}).valid,false,'App before owner/successor');
  for(const [policyTime,successorTime] of [
    [null,at(startMs+200)], [at(startMs+100),null],
    [at(startMs-100),at(startMs+200)], [at(startMs+200),at(startMs+100)],
    [at(startMs+100),at(endMs)], [at(startMs+100),at(startMs+4000)],
    ['2027-01-02T15:45:04+00:00',at(startMs+200)],
    ['2027-01-99T14:57:32.100Z',at(startMs+200)],
    [{toString:()=>at(startMs+100)},at(startMs+200)]
  ]) {
    base.committer.date=policyTime;head.committer.date=successorTime;
    assert.equal(await prove({}),null,'malformed, out-of-window or nonchronological Git time');
  }
  base.committer.date='2027-01-02T15:45:04Z';head.committer.date='2027-01-02T15:45:04Z';
  const sameSecond=await prove({});assert.ok(sameSecond,'canonical Git seconds can coincide');
  assert.equal(ready({integration:sameSecond}).valid,true,'owner after both same-second commits');
  base.committer.date=oldPolicyDate;head.committer.date=oldSuccessorDate;
  assert.ok(await prove({}));
  t.mock.method(Date,'now',()=>endMs);assert.equal(ready({}).valid,false,'exact scope expiry');
});
