import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {validatePreviewGlb,loadSelectedModels,expectedNames} from './model-admission.mjs';
import {createPreviewTransaction} from './preview-transaction.mjs';
const recipe=()=>({asset:{version:'2.0'},buffers:[{byteLength:80}],
  bufferViews:[{buffer:0,byteLength:36,byteStride:12},{buffer:0,byteOffset:36,byteLength:36},{buffer:0,byteOffset:72,byteLength:6}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5126,count:3,type:'VEC3'},{bufferView:2,componentType:5123,count:3,type:'SCALAR'}],
  scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{mode:4,attributes:{POSITION:0,NORMAL:1},indices:2}]}]});
function glb(json=recipe(),index=2){
  const enc=Buffer.from(JSON.stringify(json)),len=Math.ceil(enc.length/4)*4;
  const b=Buffer.alloc(28+len+80);b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(len,12);b.writeUInt32LE(0x4e4f534a,16);b.fill(32,20,20+len);enc.copy(b,20);
  b.writeUInt32LE(80,20+len);b.writeUInt32LE(0x004e4942,24+len);
  b.writeUInt16LE(0,28+len+72);b.writeUInt16LE(1,28+len+74);b.writeUInt16LE(index,28+len+76);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
}
test('strict bounded GLB accepts a genuine contiguous indexed triangle',()=>assert.equal(validatePreviewGlb(glb()),true));
test('rejects sparse, interleaved, out-of-range/misaligned, external, cyclic and unsupported topology before extraction',()=>{
  for(const alter of [
    g=>g.accessors[0].sparse={count:1},
    g=>g.bufferViews[0].byteStride=16,
    g=>g.bufferViews[2].byteOffset=73,
    g=>g.bufferViews[0].byteLength=34,
    g=>g.buffers[0].uri='file:///unapproved',
    g=>g.accessors[0].type='MAT3',
    g=>g.meshes[0].primitives[0].mode=5,
    g=>g.nodes[0].children=[0],
    g=>g.nodes.push({}),
    g=>g.nodes[0].scale=[0,1,1],
  ]){const g=recipe();alter(g);assert.throws(()=>validatePreviewGlb(glb(g)),/Unsupported/);}
  assert.throws(()=>validatePreviewGlb(glb(recipe(),3)),/Unsupported/);
  assert.throws(()=>validatePreviewGlb(glb().slice(0,-1)),/Unsupported/);
});
test('missing, duplicate, unknown-name and oversized selection opens zero files',async()=>{
  let reads=0;const f=(name,size)=>({name,size,arrayBuffer(){reads++;throw Error('must not read');}});
  const good=expectedNames.map((n,i)=>f(n,[484400,1286148,21596][i]));
  for(const files of [[good[0]], [good[0],good[0],good[2]],[...good.slice(0,2),f('unselected.glb',21596)],
      [...good.slice(0,2),f(expectedNames[2],21597)]])await assert.rejects(loadSelectedModels(files),/Select the three/);
  assert.equal(reads,0);
});
test('digest mismatch stops before the second selected file; superseded selection stops before hashing',async()=>{
  let reads=0,hashes=0,active=true;const f=(name,size)=>({name,size,async arrayBuffer(){reads++;return new ArrayBuffer(size);}});
  const selected=expectedNames.map((n,i)=>f(n,[484400,1286148,21596][i]));
  await assert.rejects(loadSelectedModels(selected,{digest:async()=>{hashes++;return new Uint8Array(32);}}),/digest/);assert.deepEqual([reads,hashes],[1,1]);
  selected[0].arrayBuffer=async()=>{active=false;return new ArrayBuffer(selected[0].size);};
  await assert.rejects(loadSelectedModels(selected,{current:()=>active,digest:async()=>{hashes++;return new Uint8Array(32);}}),/Selection changed/);assert.equal(hashes,1);
});
test('opt-in source has no global network/device/capture and uses an exact local resolver',()=>{
  const all=['preview-entry.mjs','model-admission.mjs','glb-loader-v1.mjs','holodeck-companions-3d-v1.mjs','lobster-room-geometry.mjs'].map(n=>readFileSync(new URL(n,import.meta.url),'utf8')).join('\n');
  assert.doesNotMatch(all,/\bfetch\s*\(|globalThis\.fetch|fetchRef|XMLHttpRequest|WebSocket|getUserMedia|mediaDevices|toDataURL|readPixels\s*\(/);
  const html=readFileSync(new URL('shell.html',import.meta.url),'utf8');
  assert.match(html,/connect-src 'none'/);assert.match(all,/event\.isTrusted/);assert.match(all,/loadSelectedModels\(Array\.from\(fileInput\.files\)/);
});
test('failed or stale candidate cannot replace last intact preview, releases resources once',async()=>{
  const seen=[],tx=createPreviewTransaction(p=>seen.push('present '+p.name));
  const item=name=>({name,dispose(){seen.push('dispose '+name);}});
  assert.equal(await tx.prepare(async()=>item('old')),true);
  await assert.rejects(tx.prepare(async()=>{throw Error('partial aborted');}),/partial/);
  let done;const waiting=tx.prepare(()=>new Promise(r=>{done=r;}));tx.invalidate();done(item('stale'));
  assert.equal(await waiting,false);assert.deepEqual(seen,['present old','dispose stale']);
  await tx.prepare(async()=>item('new'));tx.dispose();
  assert.deepEqual(seen,['present old','dispose stale','present new','dispose old','dispose new']);
});

import {createGeometryUploadTransaction,createHolodeck3DCompanionsScene} from './holodeck-companions-3d-v1.mjs';

function fakeGl(){
  let serial=0,uploadCount=0,fail=null,lastError=0,buffer;
  const alive=new Set(),deleted=[],drawn=[];
  const gl={ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,STATIC_DRAW:3,DYNAMIC_DRAW:4,NO_ERROR:0,
    createBuffer(){if(fail?.kind==='allocate'&&serial+1===fail.at)return null;const id=++serial;alive.add(id);return id;},
    bindBuffer(target,id){assert.ok(alive.has(id));buffer=id;},
    bufferData(){uploadCount++;assert.ok(alive.has(buffer));if(fail?.at===uploadCount){if(fail.kind==='error')lastError=1285;else if(fail.kind==='throw')throw Error('new upload failed');}},
    getError(){const out=lastError;lastError=0;return out;},
    deleteBuffer(id){assert.ok(alive.delete(id),'must dispose each exact GPU handle once');deleted.push(id);},
    enableVertexAttribArray(){},disableVertexAttribArray(){},vertexAttribPointer(){},vertexAttrib3f(){},vertexAttrib1f(){},
    drawElements(){drawn.push(buffer);},drawArrays(){drawn.push(buffer);}
  };
  return {gl,alive,deleted,drawn,fail(kind,after=2){fail={kind,at:(kind==='allocate'?serial:uploadCount)+after};},clear(){fail=null;}};
}
test('real retained-model renderer late upload preserves old handles, retries and disposes only once without extension',async()=>{
  const q=fakeGl(),scene=createHolodeck3DCompanionsScene({gl:q.gl,loadBytes:async()=>glb()});
  assert.equal(await scene.loadCompanion('stackyGold')!==null,true);
  assert.equal(scene.draw(null,null,0).companionStates[0].submitted,1);
  assert.deepEqual([...q.alive],[1,2,3]);
  q.fail('throw');assert.throws(()=>scene.draw(null,null,34,[.1,0,0]),/new upload failed/);
  assert.deepEqual([...q.alive],[1,2,3]);assert.deepEqual(q.deleted,[4,5]);
  q.clear();assert.equal(scene.draw(null,null,35).companionStates[0].submitted,1);
  assert.equal(q.drawn.at(-1),3);assert.deepEqual(q.deleted,[4,5]);
  assert.equal(scene.draw(null,null,36,[.1,0,0]).companionStates[0].submitted,1);
  assert.deepEqual([...q.alive],[6,7,8]);assert.deepEqual(q.deleted,[4,5,1,2,3]);
  scene.dispose();scene.dispose();assert.equal(q.alive.size,0);assert.equal(q.deleted.length,8);
  assert.equal(new Set(q.deleted).size,8);assert.equal(q.gl.getExtension,undefined);
});

test('full indexed material-bank rollback retains both old groups after late throw, GL error or null allocation',()=>{
  for(const kind of ['throw','error','allocate']){
    const q=fakeGl(),cache=new Map();
    const geo=()=>[new Float32Array(9),new Float32Array(9),new Uint16Array([0,1,2]),[.5,.5,.5],q.gl.DYNAMIC_DRAW];
    const base=createGeometryUploadTransaction(q.gl);
    for(const k of [0,1])base.replace(cache,k,base.upload(...geo()));
    base.commit();const old=[...cache.values()];
    const late=createGeometryUploadTransaction(q.gl);late.replace(cache,0,late.upload(...geo()));q.fail(kind,2);
    assert.throws(()=>late.replace(cache,1,late.upload(...geo())),/upload failed|allocation failed/);
    late.rollback();late.rollback();
    assert.deepEqual([...cache.values()],old);assert.deepEqual([...q.alive],[1,2,3,4,5,6]);
    q.clear();const retry=createGeometryUploadTransaction(q.gl);
    for(const k of [0,1])retry.replace(cache,k,retry.upload(...geo()));
    retry.commit();assert.equal(q.alive.size,6);
    assert.ok([1,2,3,4,5,6].every(id=>q.deleted.filter(v=>v===id).length===1));
    assert.equal(new Set(q.deleted).size,q.deleted.length);
  }
});
