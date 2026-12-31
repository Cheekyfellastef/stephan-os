import test from 'node:test';
import assert from 'node:assert/strict';
import { readExactHeadDiffBytesV1 } from './exact-head-review-patch-capture-v1.mjs';
const args = { repository: 'Cheekyfellastef/stephan-os', prNumber: 3621, token: 'fixture-only' };
const raw = Buffer.from('diff --git a/vectors.json b/vectors.json\n--- a/vectors.json\n+++ b/vectors.json\n@@ -1 +1 @@\n-old\u0085\n+new\u0085\x1b[31m\n','utf8');
const fixture = (data, init = {}) => new Response(data, { status: 200, ...init, headers: { 'Content-Type':'application/vnd.github.v3.diff', ...(init.headers || {}) } });
test('fixed API binary response retains C1 and ESC bytes without output', async () => {
  const calls=[];
  const index=raw.indexOf(0xc2);
  const stream=new ReadableStream({ start(controller){controller.enqueue(raw.subarray(0,index+1));controller.enqueue(raw.subarray(index+1));controller.close();} });
  const actual = await readExactHeadDiffBytesV1({ ...args, fetchFn: async (url, request)=>{calls.push([url,request]);return fixture(stream);} });
  assert.ok(actual.equals(raw));
  assert.equal(calls.length,1);
  assert.equal(calls[0][0], 'https://api.github.com/repos/Cheekyfellastef/stephan-os/pulls/3621');
  assert.equal(calls[0][1].method,'GET');
  assert.equal(calls[0][1].redirect,'error');
  assert.equal(calls[0][1].headers.Accept,'application/vnd.github.v3.diff');
  assert.equal(calls[0][1].headers['Accept-Encoding'],'identity');
  assert.ok(calls[0][1].signal instanceof AbortSignal);
});
for (const [name,payload,init] of [
  ['partial HTTP status',raw,{status:206}],
  ['range header',raw,{headers:{'Content-Range':'bytes 0-9/100'}}],
  ['remote failure',raw,{status:503}],
  ['empty',Buffer.alloc(0),{}],
  ['not diff',Buffer.from('{"error":"not a patch"}'),{}],
  ['malformed UTF8',Buffer.concat([raw,Buffer.from([0xff])]),{}],
  ['NUL',Buffer.concat([raw,Buffer.from([0])]),{}],
]){
 test(name, async () => {let calls=0;await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>{calls++;return fixture(payload,init);}}),/^Error: EXACT_HEAD_PATCH_CAPTURE_UNPROVEN$/);assert.equal(calls,1);});
}
test('wrong repository, PR or token never calls network', async()=>{let called=0;const fn=async()=>{called++;throw Error('fixture')};for(const change of [{repository:'other/repo'},{prNumber:'3621'},{prNumber:0},{token:'bad\n'}]) await assert.rejects(readExactHeadDiffBytesV1({...args,...change,fetchFn:fn}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);assert.equal(called,0);});
test('oversize cancels reader rather than retaining prefix',async()=>{let cancelled=false;const body=new ReadableStream({start(c){c.enqueue(Buffer.alloc(1_999_999,0x61));c.enqueue(Buffer.alloc(2,0x62));},cancel(){cancelled=true;}});await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(body)}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);assert.equal(cancelled,true);});
test('transport failure is one-shot and returns only fixed blocker',async()=>{let calls=0;await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>{calls++;throw Error('private mock text');}}),/^Error: EXACT_HEAD_PATCH_CAPTURE_UNPROVEN$/);assert.equal(calls,1);});
test('stream interruption never accepts prior prefix', async()=>{let i=0;const s=new ReadableStream({pull(c){if(i++===0)c.enqueue(raw);else c.error(Error('mock stream broken'));}});await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(s)}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);});
test('redirected response refused even if body looks valid', async()=>{await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>({status:200,headers:new Headers(),redirected:true,body:new Response(raw).body})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);});
test('many tiny chunks and zero chunks remain byte exact without retained object accumulation',async()=>{
 const small=Buffer.concat([raw,Buffer.alloc(16000,0x20)]);let i=0;
 const stream=new ReadableStream({pull(c){if(i===small.length*2){c.close();return;}const a=i++;c.enqueue(a%2?small.subarray(a>>1,(a>>1)+1):new Uint8Array(0));}});
 assert.ok((await readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(stream)})).equals(small));
});
test('excess zero-length chunks are refused without holding more bytes',async()=>{
 let seen=0,cancelled=false;
 const stream=new ReadableStream({pull(c){seen++;c.enqueue(new Uint8Array(0));},cancel(){cancelled=true;}});
 await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(stream)}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
 assert.ok(seen>=131073&&seen<=131075);assert.equal(cancelled,true);
});
test('invalid HTTP response cancels any unread stream',async()=>{let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}});await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(stream,{status:206})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);assert.equal(cancelled,true);});

test('both declared Git diff media types, identity and absent lengths preserve exact bytes', async()=>{
 for(const headers of [
  {'Content-Type':'application/vnd.github.diff'},
  {'Content-Type':'Application/Vnd.GitHub.V3.Diff; charset=utf-8','Content-Encoding':'Identity','Content-Length':String(raw.length)},
  {'Content-Type':'application/vnd.github.diff ; CHARSET = "UTF-8"'},
 ]) assert.ok((await readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(raw,{headers})})).equals(raw));
});
for(const [name,headers] of [
 ['wrong media type',{'Content-Type':'application/json'}],
 ['wrong media suffix',{'Content-Type':'application/vnd.github.v3.diff+json'}],
 ['combined ambiguous media',{'Content-Type':'application/vnd.github.diff; charset=utf-8, application/json'}],
 ['duplicate same media declaration',{'Content-Type':'application/vnd.github.diff, application/vnd.github.diff'}],
 ['empty media parameter',{'Content-Type':'application/vnd.github.diff;'}],
 ['nonUTF8 charset',{'Content-Type':'application/vnd.github.v3.diff; charset=latin1'}],
 ['duplicate media charset',{'Content-Type':'application/vnd.github.diff;charset=utf-8;charset=utf-8'}],
 ['unknown media parameter',{'Content-Type':'application/vnd.github.diff;q=1'}],
 ['quoted comma in media parameter',{'Content-Type':'application/vnd.github.diff; charset="utf-8, application/json"'}],
 ['nonidentity encoding',{'Content-Encoding':'gzip'}],
 ['multiple encodings',{'Content-Encoding':'identity, gzip'}],
 ['malformed declared length',{'Content-Length':'1e2'}],
 ['noncanonical declared length',{'Content-Length':'01'}],
 ['combined duplicate declared length',{'Content-Length':`${raw.length}, ${raw.length}`}],
 ['zero declared length for nonempty body',{'Content-Length':'0'}],
 ['negative declared length',{'Content-Length':'-1'}],
 ['unsafe integer length',{'Content-Length':'9007199254740992'}],
 ['declared oversize',{'Content-Length':'2000001'}],
 ['shorter declared length',{'Content-Length':String(raw.length-1)}],
 ['longer declared length',{'Content-Length':String(raw.length+1)}],
]) test(name,async()=>assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(raw,{headers})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/));
test('missing diff media type refused even for valid diff and body canceled',async()=>{
 let cancelled=false;const body=new ReadableStream({start(c){c.enqueue(raw)},cancel(){cancelled=true;}});
 await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>new Response(body,{status:200})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
 assert.equal(cancelled,true);
});
test('invalid transport metadata cancels unread stream without awaiting cancellation',async()=>{
 let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{});}});
 await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>fixture(stream,{headers:{'Content-Encoding':'br'}})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
 assert.equal(cancelled,true);
});
test('single 30s fetch deadline covers headers and body with abort-aware inert fetch',async()=>{
 const original=AbortSignal.timeout;let seen=[];
 try{
  AbortSignal.timeout=(ms)=>{seen.push(ms);return original.call(AbortSignal,10)};
  const keepalive=setTimeout(()=>{},1000);
  try {
   await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('header timeout')),{once:true}))}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
   await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async(_url,{signal})=>fixture(new ReadableStream({start(c){c.enqueue(raw);signal.addEventListener('abort',()=>c.error(Error('body timeout')),{once:true});}}))}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
  } finally {clearTimeout(keepalive)}
 } finally {AbortSignal.timeout=original;}
 assert.deepEqual(seen,[30000,30000]);
});
test('native duplicate Headers combine into an ambiguous content-type and fail closed',async()=>{
 const headers = new Headers();
 headers.append('Content-Type','application/vnd.github.diff; charset=utf-8');
 headers.append('Content-Type','application/json');
 assert.equal(headers.get('content-type'),'application/vnd.github.diff; charset=utf-8, application/json');
 await assert.rejects(readExactHeadDiffBytesV1({...args,fetchFn:async()=>new Response(raw,{status:200,headers})}),/EXACT_HEAD_PATCH_CAPTURE_UNPROVEN/);
});
