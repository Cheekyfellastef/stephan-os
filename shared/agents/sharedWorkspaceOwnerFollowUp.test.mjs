import { mkdtemp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEngineeringContinuationV1, engineeringJournal, fingerprint,
} from './sharedWorkspaceEngineeringContinuationV1.mjs';

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(),'engineering-owner-followup-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  await Promise.all(['events','receipts'].map(name => mkdir(join(root,name))));
  const x = {goalId:'#2573',correlationId:'owner-test',source:{
    key:'existing-source',id:'source-incarnation',participant:'source-owner',
  },requestId:'original-request',runId:'original-run',inputId:'input-1',messageId:'reply-1',
  owner:'incumbent-attempt-owner',depth:0,outcome:'FAILED'};
  const fp = fingerprint('current-decision');
  let sends=0, qualifications=0;
  const run = (change = {}, extra = {}) => createEngineeringContinuationV1({
    journal: engineeringJournal(root), authenticate: async value => value,
    evaluate: async (attempt,eventId) => ({
      eventId, fingerprint:fp, current:true, action:'BUILD', instruction:'scoped test', ancestors:[], ...change,
    }),
    qualify: async () => {qualifications++; return null;},
    dispatch: async () => {sends++;},
    observe: async () => null,
    ...extra,
  });
  return {root,x,run,counts:()=>[qualifications,sends]};
}
test('missing owner persists a non-executable linked obligation', async t => {
  const {root,x,run,counts}=await setup(t);
  const out=await run()(x);
  assert.equal(out.status,'WAIT_OWNER');
  const f=out.ownerFollowUp;
  assert.equal(f.retainedAttemptOwner,x.owner);
  assert.equal(f.nextAction,'RECONCILE_EXISTING_OWNER');
  assert.equal(f.executionAuthority,false);
  assert.equal(f.transferState,'NOT_ACCEPTED');
  assert.equal(f.requiresQualifiedAcceptance,true);
  const j=engineeringJournal(root);
  const saved=await j.read(f.receiptId);
  assert.equal(saved.participantId,x.owner);
  assert.equal(saved.relatedIssue,x.goalId);
  assert.deepEqual((await j.read(f.holdReceiptId)).facts,
    {reason:'WAIT_OWNER',fingerprint:fingerprint('current-decision'),stage:'GOAL'});
  assert.deepEqual(counts(),[0,0]);
});
test('repeated or concurrent reads retain one original hold and one linked obligation', async t => {
  const {root,x,run}=await setup(t);
  const first=await run()(x);
  const repeats=await Promise.all([run()(x),run()(x)]);
  assert.deepEqual(repeats,[first,first]);
  assert.equal((await readdir(join(root,'receipts'))).length,2);
});
test('owner mismatch never transfers ownership or sends a message', async t => {
  const {x,run,counts}=await setup(t);
  const o=await run({owner:'other',target:x.source,instruction:'test'})(x);
  assert.equal(o.ownerFollowUp.retainedAttemptOwner,x.owner);
  assert.deepEqual(counts(),[0,0]);
});
test('expired scope is reconciled without inventing an obligation', async t => {
  const {root,x,run}=await setup(t);
  assert.equal((await run({},{current:()=>false})(x)).status,'RECONCILE');
  assert.equal((await readdir(join(root,'receipts'))).length,0);
});
test('known owner without valid grant remains grant-blocked, not ownerless', async t => {
  const {root,x,run,counts}=await setup(t);
  const o=await run({owner:x.source.participant,target:x.source,instruction:'scoped test'})(x);
  assert.deepEqual(o,{status:'NO_LOCAL_GRANT'});
  assert.equal((await readdir(join(root,'receipts'))).length,1);
  assert.deepEqual(counts(),[1,0]);
});
test('public release custody wait stays separate and makes no dispatch', async t => {
  const {x,run,counts}=await setup(t);
  assert.deepEqual(await run({action:'WAIT_PUBLICATION_CUSTODY'})(x),{status:'WAIT_PUBLICATION_CUSTODY'});
  assert.deepEqual(counts(),[0,0]);
});
test('malformed known-owner decisions never create an ownership follow-up', async t => {
  const {root,x,run,counts}=await setup(t);
  for (const change of [
    {action:'INVALID_ACTION'}, {instruction:''}, {instruction:'   '},
    {instruction:'x'.repeat(3501)}, {target:null},
    {target:{...x.source,key:'not a channel'}}, {owner:'bad owner'},
  ]) {
    const out=await run({owner:x.source.participant,target:x.source,...change})(x);
    assert.deepEqual(out,{status:'WAIT_OWNER'});
  }
  assert.equal((await readdir(join(root,'receipts'))).length,1);
  assert.deepEqual(counts(),[0,0]);
});
test('expiry during write keeps the receipt but returns reconciliation only', async t => {
  const {root,x,run,counts}=await setup(t);
  const journal=engineeringJournal(root);
  let live=true, receiptId;
  const out=await run({},{
    current:()=>live,
    journal:{...journal,put:async entry=>{
      if (entry.facts?.nextAction==='RECONCILE_EXISTING_OWNER') {
        receiptId=entry.receiptId;
        live=false;
      }
      return journal.put(entry);
    }},
  })(x);
  assert.deepEqual(out,{status:'RECONCILE'});
  assert.equal((await journal.read(receiptId)).facts.executionAuthority,false);
  assert.deepEqual(counts(),[0,0]);
  assert.equal((await run()(x)).ownerFollowUp.receiptId,receiptId);
  assert.equal((await readdir(join(root,'receipts'))).length,2);
});
test('reconnect does not return an earlier follow-up after ownership is resolved', async t => {
  const {root,x,run,counts}=await setup(t);
  const first=await run()(x);
  assert.ok(first.ownerFollowUp);
  assert.deepEqual(await run({owner:x.source.participant,target:x.source})(x),{status:'NO_LOCAL_GRANT'});
  assert.equal((await engineeringJournal(root).read(first.ownerFollowUp.receiptId)).facts.executionAuthority,false);
  assert.deepEqual(counts(),[1,0]);
});
