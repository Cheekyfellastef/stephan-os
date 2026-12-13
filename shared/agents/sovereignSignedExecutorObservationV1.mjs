// Observation prerequisite only. The caller retains the original mission lock
// and source guard across this entire callback. No supplied JSON is authority.
import childProcess from 'node:child_process';
import { buildOwnerObservationClientBootstrapV1, ownerObservationClientBootstrapPayloadV1 } from './sovereignOwnerObservationClientBootstrapV1.mjs';
const HEAD = /^[a-f0-9]{40}$/;
const HEX = /^[a-f0-9]{64}$/;
const PREFIX = 'STEPHANOS_SIGNED_EXECUTOR_V1';
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
function denied(code) { return Object.assign(new Error(code), { code }); }

export async function withLiveSignedExecutorAbsenceV1(options) {
  if (!options || Object.keys(options).sort().join('|') !== 'expectedSourceHead|run'
    || !HEAD.test(options.expectedSourceHead) || typeof options.run !== 'function') throw denied('SIGNED_EXECUTOR_OBSERVATION_REQUEST_REFUSED');
  if (process.platform !== 'win32') throw denied('SIGNED_EXECUTOR_WINDOWS_OBSERVER_REQUIRED');
  const encoded = Buffer.from(buildOwnerObservationClientBootstrapV1(options.expectedSourceHead), 'utf16le').toString('base64');
  if (encoded.length > 32000) throw denied('SIGNED_EXECUTOR_BOOTSTRAP_COMMAND_BOUND');
  const child = childProcess.spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
    windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'],
    env: { SystemRoot: 'C:\\Windows', windir: 'C:\\Windows', PATH: 'C:\\Windows\\System32', USERPROFILE: 'C:\\Users\\Stephan Callear',
      TEMP: 'C:\\Users\\Stephan Callear\\AppData\\Local\\Temp', TMP: 'C:\\Users\\Stephan Callear\\AppData\\Local\\Temp' },
  });
  let failure, pending, sequence = 0, binding, buffer = '', finished = false, finishing = false, exited = false;
  const deadline = Date.now() + 28000;
  function fail(code) {
    failure ||= denied(code);
    if (pending) { const reject = pending.reject; clearTimeout(pending.timer); pending = undefined; reject(failure); }
  }
  child.on('error', () => fail('SIGNED_EXECUTOR_KEEPER_START_UNPROVEN'));
  child.on('exit', (code) => { exited = true; if ((!finished && !finishing) || code !== 0) fail('SIGNED_EXECUTOR_KEEPER_EXITED'); });
  child.stdin.on('error', () => fail('SIGNED_EXECUTOR_KEEPER_INPUT_CLOSED'));
  child.stderr.on('data', () => fail('SIGNED_EXECUTOR_KEEPER_UNEXPECTED_DIAGNOSTIC'));
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    if (buffer.length > 2048 || /[^\x20-\x7e\r\n]/.test(buffer)) return fail('SIGNED_EXECUTOR_KEEPER_FRAME_BOUND');
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, ''); buffer = buffer.slice(newline + 1);
      if (!pending) return fail('SIGNED_EXECUTOR_KEEPER_UNSOLICITED_FRAME');
      const waiter = pending; pending = undefined; clearTimeout(waiter.timer);
      if (failure) waiter.reject(failure); else waiter.resolve(line.split('|'));
    }
  });
  function live() {
    if (failure) throw failure;
    if (exited || child.exitCode !== null || child.signalCode !== null || child.killed || Date.now() >= deadline) throw denied('SIGNED_EXECUTOR_KEEPER_NOT_LIVE');
  }
  function receive() {
    live();
    if (pending) throw denied('SIGNED_EXECUTOR_KEEPER_CONCURRENT_REQUEST');
    return new Promise((resolve, reject) => {
      pending = { resolve, reject, timer: setTimeout(() => fail('SIGNED_EXECUTOR_KEEPER_RESPONSE_DEADLINE'), Math.min(6000, deadline - Date.now())) };
    });
  }
  function same(frame, kind, fields, next) {
    if (frame.length !== fields || frame[0] !== PREFIX || frame[1] !== kind || frame.slice(2, 7).join('|') !== binding || frame[7] !== String(next)) {
      throw denied(frame[1] === 'HOLD' ? 'SIGNED_EXECUTOR_NATIVE_OBSERVATION_HELD' : 'SIGNED_EXECUTOR_KEEPER_IDENTITY_MISMATCH');
    }
  }
  async function verify() {
    live(); const next = ++sequence, response = receive();
    child.stdin.write(`OBSERVE|${next}\n`);
    const frame = await response; live(); same(frame, 'ABSENT', 10, next);
    const timestamp = Date.parse(frame[8]);
    if (!Number.isFinite(timestamp) || timestamp > Date.now() || Date.now() - timestamp > 1500 || !HEX.test(frame[9])) throw denied('SIGNED_EXECUTOR_KEEPER_OBSERVATION_STALE');
    return Object.freeze({ complete: true, matchingExecutorCount: 0, sourceHead: options.expectedSourceHead, artifactSourceHead: binding.split('|')[1], censusSha256: frame[9], sessionRetained: true });
  }
  const lifetime = setTimeout(() => fail('SIGNED_EXECUTOR_KEEPER_SESSION_DEADLINE'), 28000);
  try {
    const startup=receive();child.stdin.write(ownerObservationClientBootstrapPayloadV1()+'\n');
    const ready = await startup; live();
    if (ready.length !== 7 || ready[0] !== PREFIX || ready[1] !== 'READY' || ready[2] !== options.expectedSourceHead || !HEAD.test(ready[3])
      || !new RegExp(`^keeper-${ready[3]}-[a-f0-9]{1,16}$`).test(ready[4]) || !HEX.test(ready[5]) || !/^[a-f0-9]{32}$/.test(ready[6])) throw denied('SIGNED_EXECUTOR_KEEPER_BINDING_UNPROVEN');
    binding = ready.slice(2, 7).join('|');
    await verify();
    // Do not race/release the caller's fences while its callback is still live.
    const result = await options.run(verify);
    await verify();
    const next = ++sequence, response = receive(); finishing = true; child.stdin.write(`FINISH|${next}\n`);
    const final = await response; if (failure) throw failure; same(final, 'FINISHED', 8, next);
    finished = true; child.stdin.end();
    await new Promise((resolve, reject) => {
      if (exited) return child.exitCode === 0 ? resolve() : reject(denied('SIGNED_EXECUTOR_KEEPER_FINISH_UNPROVEN'));
      const timer = setTimeout(() => reject(denied('SIGNED_EXECUTOR_KEEPER_EXIT_DEADLINE')), 2000);
      child.once('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(denied('SIGNED_EXECUTOR_KEEPER_FINISH_UNPROVEN')); });
    });
    if (failure) throw failure;
    return result;
  } finally {
    clearTimeout(lifetime); if (pending) { clearTimeout(pending.timer); pending = undefined; }
    child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy();
    if (!exited && !child.killed) child.kill();
  }
}
