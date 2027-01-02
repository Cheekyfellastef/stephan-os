import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reconcile } from '../sovereign-commander-reviewer-approval.mjs';

function fixture(mode='PROVISION') {
  const head='a'.repeat(40), expires='1900000100', repo='Cheekyfellastef/stephan-os';
  const bytes=Buffer.from(['Stephanos.FirstReleaseSigner.v1',repo,'LOCAL',mode,head,expires,'local-only-data',''].join('\n'));
  const digest=createHash('sha256').update(bytes).digest('hex');
  const title=route=>['Reviewer '+route,mode,digest,expires].join(' / ');
  const actor={id:267490109};
  const op={id:1,workflow_id:470864278,path:'.github/workflows/reviewer-deployment-approval.yml',
    repository:{id:1179385578,full_name:repo},event:'workflow_dispatch',head_branch:'main',
    head_sha:head,run_attempt:1,actor,triggering_actor:actor,display_title:title('OPERATOR_RECEIPT'),
    status:'completed',conclusion:'success'};
  const decision={...op,id:2,display_title:title('INDEPENDENT_APPROVAL')};
  const approval={user:{id:456,type:'User'},state:'approved',environments:[{name:'reviewer-first-release',id:77}],
    comment:['APPROVE',mode,head,digest,expires].join(' ')};
  const list={total_count:1,workflow_runs:[op]};
  const posts=[];
  const data={'git/ref/heads/main':{object:{sha:head}},'actions/runs/1':op,'actions/runs/2':decision,
    'actions/runs/2/approvals':[approval],
    ['actions/workflows/470864278/runs?event=workflow_dispatch&head_sha='+head+'&per_page=100']:list};
  for (const [run_id,name] of [[1,'operator'],[2,'approve']])
    data['actions/runs/'+run_id+'/attempts/1/jobs?per_page=100']={
      total_count:1,jobs:[{name,run_id,head_sha:head,conclusion:'success'}]};
  const api=(endpoint,body)=>{
    if (!body) { assert.ok(Object.hasOwn(data,endpoint)); return data[endpoint]; }
    assert.equal(endpoint,'actions/workflows/470864278/dispatches');
    posts.push(body);
    return {workflow_run_id:2,html_url:'https://github.com/'+repo+'/actions/runs/2'};
  };
  const probe=args=>{
    assert.deepEqual(args,['--expected-main',head]);
    return {state:'SOURCE_RECONSTRUCTED',sourceHead:head,installedByAction:false,approvalGranted:false};
  };
  const options={bytes,machine:'LOCAL',operatorRun:1,action:'request',probe,api,now:()=>1900000000};
  return {op,decision,approval,list,posts,data,options,digest,expires};
}
for (const mode of ['PROVISION','COUNTERSIGN']) test(mode+' binds both routes without granting installation',()=>{
  const f=fixture(mode);
  assert.equal(reconcile(f.options).state,'INDEPENDENT_DECISION_REQUESTED');
  assert.deepEqual(f.posts,[{ref:'main',inputs:{route:'INDEPENDENT_APPROVAL',mode,plan_sha256:f.digest,expires:f.expires}}]);
  const result=reconcile({...f.options,action:2});
  assert.equal(result.state,'PLAN_DECISION_OBSERVED_LOCAL_POLICY_REQUIRED');
  for (const k of ['policySignatureVerified','installationAuthority','installationPerformed','qualified','reviewPerformed'])
    assert.equal(result[k],false);
  assert.equal(f.posts.length,1);
});
for (const [name,mutate] of Object.entries({
  wrongHost:f=>f.options.machine='OTHER', changedPlan:f=>f.options.bytes[133]^=1,
  expired:f=>f.options.now=()=>1900000100, stale:f=>f.op.head_sha='b'.repeat(40),
  rerun:f=>f.op.run_attempt=2, wrongActor:f=>f.op.triggering_actor={id:1},
  wrongWorkflow:f=>f.op.workflow_id=1, failed:f=>f.op.conclusion='failure',
  pending:f=>f.op.status='queued', skipped:f=>f.data['actions/runs/1/attempts/1/jobs?per_page=100'].jobs[0].conclusion='skipped',
  truncated:f=>f.list.total_count=105, duplicate:f=>{f.list.workflow_runs.push(f.decision);f.list.total_count++},
  noPreflight:f=>f.options.probe=()=>({}), moved:f=>{const api=f.options.api;let reads=0;
    f.options.api=(p,b)=>p==='git/ref/heads/main' && ++reads===2?{object:{sha:'b'.repeat(40)}}:api(p,b)}
})) test('no dispatch on '+name,()=>{
  const f=fixture();mutate(f);assert.throws(()=>reconcile(f.options));assert.equal(f.posts.length,0);
});
for (const [name,mutate] of Object.entries({
  self:f=>f.approval.user.id=f.op.actor.id, bot:f=>f.approval.user.type='Bot',
  refused:f=>f.approval.state='rejected', changed:f=>f.approval.comment+=' ',
  missing:f=>f.approval.environments=[], replay:f=>f.decision.run_attempt=2,
  otherPlan:f=>f.decision.display_title=f.op.display_title
})) test('reject '+name,()=>{
  const f=fixture();mutate(f);assert.throws(()=>reconcile({...f.options,action:2}));assert.equal(f.posts.length,0);
});
test('pending decision remains pending',()=>{
  const f=fixture();f.decision.status='waiting';
  assert.equal(reconcile({...f.options,action:2}).state,'DECISION_PENDING');
  assert.equal(f.posts.length,0);
});
