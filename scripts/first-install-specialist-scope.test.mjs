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
