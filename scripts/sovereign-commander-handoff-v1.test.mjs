import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { connect } from 'node:net';
import { createSovereignCommanderHttpServer, startSovereignCommanderContinuousRepairGuardian } from './sovereign-commander-http.mjs';

test('freeze fences queued work and requires custody', () => {
  let held = false, cancelled = false;
  const owner = startSovereignCommanderContinuousRepairGuardian({
    custodyStore: { status: () => ({ held }) },
    setTimeoutImpl: () => ({}), clearTimeoutImpl: () => { cancelled = true; },
  });
  held = true;
  assert.equal(owner.freezeIdleOwner(), false);
  assert.equal(cancelled, false);
  held = false;
  assert.equal(owner.freezeIdleOwner(), true);
  assert.equal(cancelled, true);
  assert.equal(owner.runNow(), false);
  owner.stop();
  const missing = startSovereignCommanderContinuousRepairGuardian({ enabled: false });
  assert.equal(missing.freezeIdleOwner(), false);
  missing.stop();
});

test('loopback retirement requires MAC, current target and clean custody', async t => {
  const installed = 'a'.repeat(40), target = 'b'.repeat(40), token = 'x'.repeat(40);
  let source = installed, held = false;
  const { server } = await createSovereignCommanderHttpServer({
    token, host: '127.0.0.1', mobileInstallationExpectedMain: installed,
    readHandoffSource: () => source, custodyStore: { status: () => ({ held }) },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const { handoff } = await (await fetch(url + '/health')).json();
  const send = async (key = token, expires = Date.now() + 20000) => {
    const mac = createHmac('sha256', key).update(['commander-retire-v1', process.pid,
      handoff.instance, installed, target, expires].join('|')).digest('hex');
    const res = await fetch(url + '/watchdog/retire-idle', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mac, target, expires }) });
    await res.text();
    return res.status;
  };
  assert.equal(await send('wrong'), 403);
  assert.equal(await send(token, Date.now() - 10), 403);
  assert.equal(await send(), 409);
  source = target;
  held = true;
  assert.equal(await send(), 409);
  held = false;
  const partial = connect(server.address().port, '127.0.0.1');
  t.after(() => partial.destroy());
  await once(partial, 'connect');
  partial.write('GET /health HTTP/1.1\r\nHost: localhost\r\n');
  const drained = Promise.all([once(server, 'close'), new Promise((resolve, reject) => {
    partial.once('error', error => { if (error.code !== 'ECONNRESET') reject(error); });
    partial.once('close', resolve);
  })]);
  assert.equal(await send(), 200);
  assert.equal(server.listening, false);
  const { setTimeout: delay } = await import('node:timers/promises');
  await Promise.race([drained, delay(3000, null, { ref: false }).then(() => assert.fail('incomplete headers stranded retirement'))]);
});

test('active maintenance cannot be retired or killed', async () => {
  const { EventEmitter } = await import('node:events');
  const child = new EventEmitter();
  let killed = false;
  child.kill = () => { killed = true; };
  const owner = startSovereignCommanderContinuousRepairGuardian({
    spawnImpl: () => child,
    custodyStore: { status: () => ({ held: false }), reserve: () => ({ ok: true }), release: () => ({ ok: true }) },
  });
  assert.equal(owner.runNow(), true);
  assert.equal(owner.freezeIdleOwner(), false);
  assert.equal(killed, false);
  child.emit('close', 0);
  owner.stop();
});

test('deferred canonical handoff proof keeps health available and never retires on incomplete evidence', async t => {
  const installed = 'a'.repeat(40), target = 'b'.repeat(40), token = 'x'.repeat(40);
  let release, begun, held = false, proofCalls = 0;
  let nextProofStarted = new Promise(resolve => { begun = resolve; });
  const { server } = await createSovereignCommanderHttpServer({
    token, host: '127.0.0.1', mobileInstallationExpectedMain: installed,
    readHandoffSource: () => new Promise(resolve => {
      release = resolve;
      proofCalls++;
      begun();
    }),
    custodyStore: { status: () => ({ held }) },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { release?.(''); server.close(); server.closeAllConnections(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const health = async () => (await fetch(url + '/health', { signal: AbortSignal.timeout(2000), headers: { Connection: 'close' } })).json();
  const { handoff } = await health();
  const send = (expires = Date.now() + 20000, signal) => {
    const mac = createHmac('sha256', token).update(['commander-retire-v1', process.pid,
      handoff.instance, installed, target, expires].join('|')).digest('hex');
    return fetch(url + '/watchdog/retire-idle', { method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Connection: 'close' }, body: JSON.stringify({ mac, target, expires }) });
  };
  const expectProof = async request => {
    await Promise.race([nextProofStarted, request.then(() => assert.fail('refused before starting fresh proof'))]);
    nextProofStarted = new Promise(resolve => { begun = resolve; });
  };

  const expire = send(Date.now() + 1500);
  await expectProof(expire);
  assert.equal((await health()).ok, true);
  assert.equal((await expire).status, 409);
  assert.equal((await send()).status, 409);
  assert.equal(proofCalls, 1);
  release(target); // Late valid answer is never reused.
  await health();
  assert.equal(server.listening, true);

  const controller = new AbortController();
  const socketObservedClosed = new Promise(resolve => {
    server.once('request', (_req, res) => res.once('close', resolve));
  });
  const disconnected = send(Date.now() + 20000, controller.signal);
  await expectProof(disconnected);
  controller.abort();
  await assert.rejects(disconnected, { name: 'AbortError' });
  await socketObservedClosed;
  release(target);
  await health();
  assert.equal(server.listening, true);

  const foreign = send();
  await expectProof(foreign);
  release('c'.repeat(40));
  assert.equal((await foreign).status, 409);

  const busy = send();
  await expectProof(busy);
  held = true; // Changed while proof was pending, not before request.
  release(target);
  assert.equal((await busy).status, 409);
  assert.equal((await health()).ok, true);
  assert.equal(server.listening, true);
  held = false;

  const valid = send();
  await expectProof(valid);
  release(target);
  assert.equal((await valid).status, 200);
  assert.equal(server.listening, false);
  assert.equal(proofCalls, 5);
});
