import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createPrivateCommanderFixtureAdapter as create, intent, initial, final} from './private-commander-fixture-adapter.mjs';
const req = {intent};
const digest = value => createHash('sha256').update(value).digest('hex');
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sc-canary-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const path = join(dir, 'canary.txt');
  await writeFile(path, initial);
  const calls = [], records = new Map();
  const origin = {};
  const grant = {authorized:true, surface:'dot-private', intent, principal:'user1', recipient:'dot1',
    requestId:'r1', fixtureId:'f1', sourceHeadDigest:digest('test-source')};
  const host = {
    admit: async ctx => ctx === origin ? grant : null,
    async runOnce(binding, callback) {
      const prior = records.get(binding.requestId);
      if (prior) {
        if (JSON.stringify(prior.binding) !== JSON.stringify(binding)) return {binding, result:{state:'BLOCKED',reason:'BINDING_CONFLICT'}};
        return {binding, result: prior.result ?? {state:'PENDING',reason:'ATTEMPT_IN_PROGRESS'}};
      }
      const record = {binding};
      records.set(binding.requestId, record);
      record.result = await callback();
      return record;
    },
    async withExclusiveFixture(_b, callback) {
      return callback({id:'f1', path, exclusive:true, synthetic:true});
    },
    async invoke(_b, tool, args) {
      calls.push(tool);
      assert.equal(args.path, path);
      let contentText, structuredContent;
      if (tool === 'read_file') {
        assert.deepEqual(args, {path,offset:0,length:2});
        contentText = await readFile(path,'utf8');
        structuredContent = {path,totalLines:contentText.split('\n').length};
      } else {
        assert.equal(tool,'edit_file');
        assert.deepEqual(args,{path,oldString:initial,newString:final});
        assert.equal(await readFile(path,'utf8'),args.oldString);
        await writeFile(path,args.newString);
        structuredContent = {path,replacements:1,bytesWritten:Buffer.byteLength(args.newString)};
      }
      return {isError:false,structuredContent:{ok:true,contentText,structuredContent,
        vendorMeterRequired:false,proofHash:digest(String(calls.length))}};
    },
    async verifyBytes() { const b = await readFile(path); return {sameIdentity:true,sha256:digest(b),length:b.length}; },
  };
  return {host, origin, grant, calls, path};
}
test('fixed read-edit-read verifies real disposable bytes and projects only receipts', async t => {
  const {host, origin, calls, path} = await setup(t);
  const result = await create(host)(req,origin);
  assert.deepEqual(calls,['read_file','edit_file','read_file']);
  assert.equal(await readFile(path,'utf8'),final);
  assert.deepEqual(Object.keys(result).sort(), ['finalDigest','proofs','reason','state']);
  assert.equal(result.state,'DONE');
});
test('extra path, free text, unknown intent and accessors are refused before grant', async t => {
  const {host, origin} = await setup(t);
  host.admit = () => assert.fail('admission should not be called');
  for (const value of [{intent,path:'x'},{intent:'shell'},{get intent(){assert.fail();}},'give me anything']) {
    assert.equal((await create(host)(value,origin)).reason,'UNRECOGNIZED_INTENT');
  }
});
test('untrusted context, public relay and malformed host grant refuse', async t => {
  const {host, origin, grant, calls} = await setup(t);
  assert.equal((await create(host)(req,{})).state,'BLOCKED');
  grant.surface='public';
  assert.equal((await create(host)(req,origin)).state,'BLOCKED');
  assert.deepEqual(calls,[]);
});
test('reject unrelated fixture and wrong preimage before writing', async t => {
  const {host, origin, calls, path} = await setup(t);
  await writeFile(path,'not the canary');
  assert.equal((await create(host)(req,origin)).reason,'FIXTURE_BEFORE_MISMATCH');
  assert.deepEqual(calls,['read_file']);
});
test('reconnect returns same terminal receipt and never repeats edit', async t => {
  const {host,origin,calls} = await setup(t);
  assert.deepEqual(await create(host)(req,origin),await create(host)(req,origin));
  assert.equal(calls.filter(x=>x==='edit_file').length,1);
});
test('concurrent invocation and recipient collision cannot trigger a second effect', async t => {
  const {host,origin,grant,calls} = await setup(t);
  const handle=create(host); const first=handle(req,origin);
  const second=await handle(req,origin);
  assert.equal(second.state,'PENDING');
  assert.equal((await first).state,'DONE');
  grant.recipient='other';
  assert.equal((await handle(req,origin)).reason,'BINDING_CONFLICT');
  assert.equal(calls.filter(x=>x==='edit_file').length,1);
});
test('lost edit acknowledgement after effect stays UNKNOWN after reconnect', async t => {
  const {host,origin,calls,path} = await setup(t);
  const invoke=host.invoke;
  host.invoke=async (...a) => { const r=await invoke(...a); if(a[1]==='edit_file') throw new Error('private'); return r; };
  const first=await create(host)(req,origin);
  assert.deepEqual(first,{state:'UNKNOWN',reason:'EDIT_EXECUTION_UNVERIFIED'});
  assert.deepEqual(await create(host)(req,origin),first);
  assert.equal(await readFile(path,'utf8'),final);
  assert.equal(calls.filter(x=>x==='edit_file').length,1);
});
test('successful tool response is not proof without independent readback', async t => {
  const {host,origin,calls} = await setup(t);
  const check=host.verifyBytes;
  host.verifyBytes=(...a)=>calls.length>1 ? {sameIdentity:false} : check(...a);
  assert.equal((await create(host)(req,origin)).reason,'INDEPENDENT_READBACK_UNVERIFIED');
});
test('wrong path or metered response is refused before edit', async t => {
  const {host,origin,calls} = await setup(t);
  const invoke=host.invoke;
  host.invoke=async (...a)=>{const r=await invoke(...a); r.structuredContent.structuredContent.path='wrong'; r.structuredContent.vendorMeterRequired=true; return r;};
  assert.equal((await create(host)(req,origin)).reason,'PRE_EDIT_VERIFICATION_FAILED');
  assert.deepEqual(calls,['read_file']);
});
test('mismatched custody binding never returns a receipt', async t => {
  const {host,origin} = await setup(t);
  const run=host.runOnce;
  host.runOnce=async (...a)=>{const r=await run(...a); return {...r,binding:{...r.binding,requestId:'wrong'}};};
  assert.equal((await create(host)(req,origin)).reason,'CUSTODY_RESULT_UNVERIFIED');
});
