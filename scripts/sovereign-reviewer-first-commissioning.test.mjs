import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectFirstCommissioningV1 as inspect, observeCommissioningAuditV1 as observe,
  prepareFirstCommissioningV1 as prepare } from './sovereign-reviewer-first-commissioning.mjs';

test('advisory review does not replace protected receipts',()=>{
  for(const records of [[],null,[{prNumber:3779},{prNumber:3780}],
    [{prNumber:3779},{prNumber:3779},{prNumber:3780}], [{prNumber:3778}]]) {
    const result=inspect(records);
    assert.equal(result.state,'HOLD');
    assert.equal(result.installationAuthority,false);
    assert.equal(result.enrolled,false);
    assert.throws(()=>prepare(records,{}),/AUDITS_INCOMPLETE/);
  }
  assert.equal(observe({pr:{number:3778}}).reason,'REVISION_OR_SCOPE_CHANGED');
});
test('bare workflow success cannot supply evidence',()=>{
  const records=[3779,3780].map(prNumber=>({prNumber,run:{conclusion:'success'},artifact:{valid:true}}));
  assert.deepEqual(inspect(records).blockers,['3779_AUDIT_RUN_UNPROVEN','3780_AUDIT_RUN_UNPROVEN']);
});

// Isolate the state transitions. No synthetic signatures or real installation.
test('handoff expires, checks package again and consumes one local attempt',async()=>{
  const source=readFileSync(new URL('./sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('export function prepareFirstCommissioningV1'));
  const stub=`
    const { createHash } = await import('node:crypto');
    const inspectFirstCommissioningV1=()=>({state:'SOURCE_AUDITS_CHECKED',audits:[]});
    const check=(ok,c)=>{if(!ok)throw Error(c)};
    const digest=data=>createHash('sha256').update(data).digest('hex');
    const sha=v=>/^[a-f0-9]{64}$/.test(v);
    const noAuthority={installationAuthority:false}, repository='fixture';
    let changed=false;
    export const change=()=>{changed=true};
    const preflight=()=>({sourceTree:'a'.repeat(40),artifactSha256:'b'.repeat(64),bytes:changed?2:1});
  `;
  const mod=await import('data:text/javascript;base64,'+Buffer.from(stub+body).toString('base64'));
  const fixture={sourceHead:'c'.repeat(40),sourceTree:'a'.repeat(40),artifactSha256:'b'.repeat(64),bytes:1,
    qualificationSha256:'d'.repeat(64),expiresAtUtc:new Date(Date.now()+60000).toISOString(),
    operatorApprovalRef:'https://github.com/Cheekyfellastef/stephan-os/issues/1574#issuecomment-1'};
  const build=x=>mod.prepareFirstCommissioningV1([],{...fixture,...x});
  assert.throws(()=>build({bytes:2}),/REBUILD_MISMATCH/);
  assert.throws(()=>build({expiresAtUtc:new Date(0).toISOString()}),/EXPIRED/);
  assert.throws(()=>build({operatorApprovalRef:''}),/REFERENCES/);
  const attempt=build({});
  assert.equal(attempt.takeOnce().installationAuthority,false);
  assert.throws(()=>attempt.takeOnce(),/ALREADY_USED/);
  const second=build({});
  mod.change();
  assert.throws(()=>second.takeOnce(),/RELEASE_CHANGED/);
  assert.throws(()=>second.takeOnce(),/ALREADY_USED/);
});
