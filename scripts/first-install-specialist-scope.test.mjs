import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstInstallRequest,adjudicateFirstInstall } from '../shared/agents/qualifiedSpecialistReviewV1.mjs';
const source=readFileSync(new URL('../shared/agents/qualifiedSpecialistReviewV1.mjs',import.meta.url),'utf8');
const targets=JSON.parse(source.split('const targets=')[1].split(';')[0]);
test('only the requested four revisions may opt into the existing specialist verifier',()=>{
  assert.deepEqual(targets.map(t=>[t.prNumber,t.sourceHead]),[[3779,"5d52c073e8b76a7c4d31ae111cf85b46b823f371"],[3780,"a33802581dd03cf5fc6491b723c97f3adf306f49"],[3781,"6cfbbd0f98760ca43a42e84512ca8d2d0b949496"],[3782,"202980db1e9dc3299841c53f7b4397ec8fac4c77"]]);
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
