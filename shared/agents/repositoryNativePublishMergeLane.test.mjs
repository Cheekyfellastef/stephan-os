import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import {
  buildCompletionPacket,
  buildPullRequestBody,
  mergeApprovalToken,
  normalizeRepoPath,
  publishApprovalToken,
  validatePublishLaneRequest,
  validatePublishSourceScope,
} from './repositoryNativePublishMergeLane.mjs';

test('source scope blocks runtime tmp memory node_modules dist env and secrets by default', () => {
  const verdict = validatePublishSourceScope({
    files: [
      'runtime/state.json',
      'tmp/a.txt',
      'memory/records.json',
      'node_modules/pkg/index.js',
      'apps/stephanos/dist/index.html',
      '.env.local',
      'docs/api-token.md',
      'secrets/prod.pem',
    ],
  });
  assert.equal(verdict.finalVerdict, 'SOURCE_SCOPE_BLOCKED');
  assert.equal(verdict.blockers.length, 8);
});

test('source scope can explicitly allow dist while still blocking secrets and env files', () => {
  const verdict = validatePublishSourceScope({
    allowDist: true,
    files: ['apps/example/dist/proof.txt', '.env', 'docs/credentials.md'],
  });
  assert.equal(verdict.finalVerdict, 'SOURCE_SCOPE_BLOCKED');
  assert.ok(!verdict.blockers.some((blocker) => blocker.includes('dist/proof')));
  assert.ok(verdict.blockers.some((blocker) => blocker.includes('Environment files')));
  assert.ok(verdict.blockers.some((blocker) => blocker.includes('Secrets')));
});

test('publish request is gated but has no ready or merge authority', () => {
  const branch = 'publish/shared-workspace-v3';
  const verdict = validatePublishLaneRequest({
    branch,
    baseBranch: 'main',
    approvalToken: publishApprovalToken(branch),
    goal: 'Ship Shared Workspace V3',
    proofCommand: ['npm', 'test'],
    changedFiles: ['shared/workspace/model.mjs', 'shared/workspace/model.test.mjs'],
  });
  assert.equal(verdict.finalVerdict, 'PUBLISH_LANE_READY');
  assert.deepEqual(verdict.files, ['shared/workspace/model.mjs', 'shared/workspace/model.test.mjs']);
  assert.equal(verdict.mergeAuthority, false);
  assert.equal(verdict.mergeApprovalMechanism, 'github-protected-environment-only');
});

test('publish request rejects missing approval token and main branch', () => {
  const verdict = validatePublishLaneRequest({
    branch: 'main',
    baseBranch: 'main',
    approvalToken: 'APPROVE',
    goal: 'Unsafe',
    proofCommand: 'npm test',
    changedFiles: ['shared/example.mjs'],
  });
  assert.equal(verdict.finalVerdict, 'PUBLISH_LANE_BLOCKED');
  assert.ok(verdict.blockers.some((blocker) => blocker.includes('non-main')));
  assert.ok(verdict.blockers.some((blocker) => blocker.includes('approval')));
});

test('PR body includes goal proof files exact head and explicit protected merge boundary', () => {
  const headSha = 'a'.repeat(40);
  const body = buildPullRequestBody({
    goal: 'Publish lane V3',
    proofCommand: 'node --test shared/agents/repositoryNativePublishMergeLane.test.mjs',
    proofResult: 'PASS exitCode=0',
    filesChanged: ['shared/agents/repositoryNativePublishMergeLane.mjs'],
    headSha,
  });
  assert.match(body, /## Goal\nPublish lane V3/);
  assert.match(body, /## Proof/);
  assert.match(body, new RegExp(headSha));
  assert.match(body, /has no ready or merge authority/);
  assert.match(body, /protected-environment approval/);
});

test('deterministic merge approval tokens are disabled fail closed', () => {
  assert.throws(
    () => mergeApprovalToken(1313, 'b'.repeat(40)),
    /Deterministic merge approval tokens are disabled/,
  );
});

test('completion packet contains stable required fields', () => {
  const packet = buildCompletionPacket({
    branch: 'publish/lane-v3',
    prNumber: '1313',
    headSha: 'c'.repeat(40),
    mergeCommit: '',
    proofCommand: ['npm', 'test'],
    proofResult: 'PASS exitCode=0',
    finalStatus: 'AWAITING_PROTECTED_OPERATOR_APPROVAL',
  });
  assert.deepEqual(Object.keys(packet), [
    'schemaVersion',
    'branch',
    'prNumber',
    'headSha',
    'mergeCommit',
    'proofCommand',
    'proofResult',
    'finalStatus',
  ]);
  assert.equal(packet.prNumber, 1313);
  assert.equal(packet.finalStatus, 'AWAITING_PROTECTED_OPERATOR_APPROVAL');
});

test('native publisher pins one base and refuses staged or committed whitespace before publication', () => {
  const source=readFileSync(new URL('../../scripts/repository-native-publish-merge-lane.mjs', import.meta.url),'utf8');
  let removed=0;
  const inertSource=source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\n/gm,()=>{removed++;return '';});
  assert.equal(removed,4);
  const base='a'.repeat(40),head='b'.repeat(40),branch='publish/whitespace-fixture';
  const exitMarker=Object.freeze({});
  function exercise(mode) {
    const calls=[],packets=[];let committed=false,readHeads=0;
    const request={repositoryRoot:'/synthetic-publish-repo',branch,baseBranch:'main',approvalToken:publishApprovalToken(branch),
      goal:'Synthetic fixture',proofCommand:['fixture-proof'],changedFiles:['docs/fixture.md']};
    const ok=stdout=>({status:0,stdout:stdout||'',stderr:''});
    const bad=()=>({status:2,stdout:'docs/fixture.md:2: new blank line at EOF.',stderr:''});
    const spawnSync=(command,args)=>{
      calls.push([command,...args]);
      if(command==='fixture-proof')return ok();
      if(command==='gh')return ok(args[1]==='view'?JSON.stringify({number:1,headRefOid:head,isDraft:true,state:'OPEN'}):'');
      assert.equal(command,'git');const a=args.slice(2);
      if(a[0]==='rev-parse'&&a[1]==='HEAD'){
        readHeads++;
        if(mode==='base-drift'&&readHeads===2)return ok('c'.repeat(40)+'\n');
        return ok((committed?head:base)+'\n');
      }
      if(a[0]==='status')return ok('?? docs/fixture.md\n');
      if(a[0]==='rev-list'){
        assert.deepEqual([...a],['rev-list','--parents','-n','1',head]);
        return ok(head+' '+(mode==='parent-drift'?'c'.repeat(40):base)+'\n');
      }
      if(a[0]==='-c'){
        assert.equal(a[1],'core.whitespace=blank-at-eol,blank-at-eof,space-before-tab');
        const prefix=['diff','--no-ext-diff','--no-textconv'];
        if(a.includes('--cached')){
          assert.deepEqual([...a.slice(2)],[...prefix,'--cached','--check',base,'--']);
          return mode==='staged-whitespace'||mode==='staged-error'?bad():ok();
        }
        assert.deepEqual([...a.slice(2)],[...prefix,'--check',base,head,'--']);
        return mode==='committed-whitespace'||mode==='committed-error'?bad():ok();
      }
      if(a[0]==='commit')committed=true;
      if(['fetch','checkout','add','commit','push'].includes(a[0]))return ok();
      throw Error('Unexpected synthetic Git command: '+a[0]);
    };
    const process={argv:['node','fixture','request.json'],cwd:()=>'/synthetic-publish-repo',
      stdout:{write(s){packets.push(JSON.parse(s));}},exit(code){packets.push({exitCode:code});throw exitMarker;}};
    try{runInNewContext(inertSource,{readFileSync:()=>JSON.stringify(request),writeFileSync:()=>{throw Error('Unexpected write');},
      mkdirSync:()=>{throw Error('Unexpected mkdir');},dirname,resolve,spawnSync,process,
      buildCompletionPacket,buildPullRequestBody,normalizeRepoPath,validatePublishLaneRequest});}
    catch(e){if(e!==exitMarker)throw e;}
    const verbs=calls.filter(x=>x[0]==='git').map(x=>x[3]==='-c'?(x.includes('--cached')?'staged-check':'committed-check'):x[3]);
    return {verbs,packets,gh:calls.some(x=>x[0]==='gh')};
  }
  const good=exercise('clean');
  assert.deepEqual(good.verbs,['fetch','checkout','rev-parse','status','add','rev-parse','staged-check','commit','rev-parse','rev-list','committed-check','push']);
  assert.equal(good.packets[0].finalStatus,'AWAITING_PROTECTED_OPERATOR_APPROVAL');
  assert.equal(good.packets[0].mergeAuthority,false);
  assert.equal(good.gh,true);
  for(const mode of ['staged-whitespace','staged-error','base-drift','committed-whitespace','committed-error','parent-drift']){
    const r=exercise(mode);
    assert.equal(r.packets[0].finalStatus,'BLOCKED',mode);
    assert.equal(r.packets[1].exitCode,1,mode);
    assert.equal(r.verbs.includes('push'),false,mode);
    assert.equal(r.gh,false,mode);
    assert.doesNotMatch(JSON.stringify(r.packets),/new blank line at EOF/,mode);
    assert.equal(r.verbs.includes('commit'),mode==='committed-whitespace'||mode==='committed-error'||mode==='parent-drift',mode);
  }
});
