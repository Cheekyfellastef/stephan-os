import { runStarfield2VrAttendedFirstRun } from './starfield2vr-attended-first-run.mjs';

// Fixed child of the protected Windows host, not a launcher or approval issuer.
const MAX_FRAME = 131072;
const MAX_PORTS = 1024;
const MAX_TRACE = 16 * 1024 * 1024;
const portNames = Object.freeze([
  'readReviewedTrial','takeNativeButtonPress','consumeReviewedTrial','readExactEstate',
  'applyVerifiedSlot','launchForOperator','readPostExitRestoreAuthority','restoreVerifiedSlot',
  'readRestoredSlot','nextTraceChunk',
]);
const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key));
const incoming = process.stdin[Symbol.asyncIterator]();
const decode = new TextDecoder('utf-8',{fatal:true});
let leftover = Buffer.alloc(0);

async function bytes(count) {
  const result = Buffer.allocUnsafe(count);
  let offset = 0;
  while (offset < count) {
    if (!leftover.length) {
      const item = await incoming.next();
      if (item.done) throw Error('transport-eof');
      leftover = item.value;
    }
    const take = Math.min(count - offset, leftover.length);
    leftover.copy(result, offset, 0, take);
    leftover = leftover.subarray(take);
    offset += take;
  }
  return result;
}
async function read() {
  const size = (await bytes(4)).readUInt32LE();
  if (size < 2 || size > MAX_FRAME) throw Error('transport-frame-size');
  return JSON.parse(decode.decode(await bytes(size)));
}
async function send(frame) {
  const body = Buffer.from(JSON.stringify(frame));
  if (body.length < 2 || body.length > MAX_FRAME) throw Error('transport-frame-size');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  await new Promise((resolve,reject) => process.stdout.write(Buffer.concat([header,body]), e=>e?reject(e):resolve()));
}

try {
  const start = await read();
  if (!exact(start, ['type','version','id']) || start.type !== 'start' || start.version !== 1 ||
      typeof start.id !== 'string' || !/^[0-9a-f]{32}$/.test(start.id)) throw Error('transport-start');
  let seq = 0;
  let fault = false;
  const call = async (port,args) => {
    if (fault || ++seq > MAX_PORTS) throw Error('transport-port-limit');
    try {
      await send({type:'call',id:start.id,seq,port,args});
      const f = await read();
      if (!exact(f,['type','id','seq','value']) || f.type !== 'answer' || f.id !== start.id || f.seq !== seq)
        throw Error('transport-answer');
      return f.value;
    } catch (e) { fault = true; throw e; }
  };
  const host = Object.create(null);
  for (const name of portNames) if (name !== 'nextTraceChunk') host[name] = (...args) => call(name,args);
  host.launchForOperator = async (...args) => {
    const data = await call('launchForOperator',args);
    if (!data || typeof data !== 'object') return data;
    if (Object.hasOwn(data,'trace') || Object.hasOwn(data,'traceStream')) throw Error('transport-raw-trace-refused');
    if (data.nativeTraceAvailable !== true) return data;
    async function* traceStream() {
      let used = 0;
      for (let index = 0; index < 512; index++) {
        const row = await call('nextTraceChunk',[index]);
        if (row === null) return;
        if (typeof row !== 'string' || row.length > 65536) { fault=true; throw Error('transport-trace-frame'); }
        const raw = Buffer.from(row,'base64');
        if (!raw.length || raw.toString('base64') !== row) {
          fault=true; throw Error('transport-trace-bound');
        }
        // A local recording limit leaves the framed channel intact for independent exit proof.
        used += raw.length;
        if (used > MAX_TRACE) throw Error('trace-byte-limit');
        yield raw;
      }
      throw Error('trace-chunk-limit');
    }
    return {...data, traceStream:traceStream()};
  };
  const result = await runStarfield2VrAttendedFirstRun(host);
  if (fault) throw Error('transport-fault');
  await send({type:'done',id:start.id,seq,result});
  process.stdin.destroy();
} catch {
  // Protocol failure is an absent/uncertain terminal, not a hand-crafted denial.
  process.exitCode = 2;
  process.stdin.destroy();
}
