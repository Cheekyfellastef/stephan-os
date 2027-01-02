const descriptors=Object.freeze({
  'pylon.optimized.glb': Object.freeze({ size:484400, sha256:'cf2c48a8c6fff176df53d2aa27ed8b29033fe35584732aa55abc90b3804df514' }),
  'stacky-gold.glb': Object.freeze({ size:1286148, sha256:'21fb22fab57a2a449d5c7158e8406c2d2e17af1e2372631433374613bd1be325' }),
  'openclaw-lobster.glb': Object.freeze({ size:21596, sha256:'4b55d05e99ce9ab60f4cbf9d617247d7c54a1d052035afe9f3d5ea995217e9d2' }),
});
export const expectedNames=Object.freeze(Object.keys(descriptors));
const fail=()=>{throw Error('Unsupported companion model format');};
const integer=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;
const table=(a,max)=>Array.isArray(a)&&a.length>0&&a.length<=max;
const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const component={5123:2,5126:4};
export function validatePreviewGlb(bytes){
  if(!(bytes instanceof ArrayBuffer)||!integer(bytes.byteLength,1300000)||bytes.byteLength<32)fail();
  const d=new DataView(bytes);
  const u=(at)=>d.getUint32(at,true);
  if(u(0)!==0x46546c67||u(4)!==2||u(8)!==bytes.byteLength||u(16)!==0x4e4f534a)fail();
  const js=u(12), chunk=20+js;
  if(js<4||js>100000||js%4||chunk+8>bytes.byteLength||u(chunk+4)!==0x004e4942||u(chunk)%4||chunk+8+u(chunk)!==bytes.byteLength)fail();
  let g;
  try{g=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes,20,js)));}catch{fail();}
  if(g?.asset?.version!=='2.0'||g.extensionsRequired?.length||g.images||g.skins||g.textures||g.cameras||g.scene!==undefined&&g.scene!==0)fail();
  if(!table(g.buffers,1)||g.buffers[0]?.uri!==undefined||!integer(g.buffers[0]?.byteLength,u(chunk))||u(chunk)-g.buffers[0].byteLength>3)fail();
  if(!table(g.bufferViews,300)||!table(g.accessors,300)||!table(g.nodes,100)||!table(g.meshes,100)||!table(g.scenes,1)||!table(g.scenes[0]?.nodes,100))fail();
  const limit=g.buffers[0].byteLength;
  for(const b of g.bufferViews){
    if(b?.buffer!==0||!integer(b.byteOffset??0,limit)||!integer(b.byteLength,limit)||(b.byteOffset??0)+b.byteLength>limit||
       b.byteStride!==undefined&&(!integer(b.byteStride,252)||b.byteStride<4||b.byteStride%4))fail();
  }
  for(const a of g.accessors){
    const k=Object.hasOwn(component,a?.componentType)?component[a.componentType]:0;
    const w=Object.hasOwn(width,a?.type)?width[a.type]:0;
    if(!a||!k||!w||a.sparse!==undefined||a.normalized===true||!integer(a.bufferView,g.bufferViews.length-1)||
       !integer(a.count,4096)||a.count<1||!integer(a.byteOffset??0,limit))fail();
    const view=g.bufferViews[a.bufferView],off=a.byteOffset??0, stride=view.byteStride??k*w;
    // The bounded decoder consumes contiguous typed vectors, not arbitrary interleaving.
    if(stride!==k*w||off%k||((view.byteOffset??0)+off)%k||off+(a.count-1)*stride+k*w>view.byteLength)fail();
  }
  let primitives=0;
  for(const mesh of g.meshes){
    if(!table(mesh?.primitives,8)||mesh.weights)fail();
    for(const p of mesh.primitives){
      if(++primitives>100||!p?.attributes||p.targets||p.extensions||(p.mode!==4&&p.mode!==undefined))fail();
      const pos=g.accessors[p.attributes.POSITION],normal=g.accessors[p.attributes.NORMAL];
      if(!pos||pos.type!=='VEC3'||pos.componentType!==5126||!normal||normal.type!=='VEC3'||normal.componentType!==5126||normal.count!==pos.count)fail();
      if(p.indices===undefined){if(pos.count%3)fail();continue;}
      const ix=g.accessors[p.indices];
      if(!ix||ix.type!=='SCALAR'||ix.componentType!==5123||ix.count%3)fail();
      const offset=chunk+8+(g.bufferViews[ix.bufferView].byteOffset??0)+(ix.byteOffset??0);
      for(let j=0;j<ix.count;j++)if(d.getUint16(offset+2*j,true)>=pos.count)fail();
    }
  }
  const nodes=new Set();
  function visit(n,depth=0){
    if(!integer(n,g.nodes.length-1)||nodes.has(n)||depth>24)fail();nodes.add(n);
    const x=g.nodes[n];if(!x||x.matrix||x.skin!==undefined||x.weights)fail();
    if(x.mesh!==undefined&&!integer(x.mesh,g.meshes.length-1))fail();
    if(x.translation&&!finite(x.translation,3)||x.rotation&&(!finite(x.rotation,4)||Math.abs(Math.hypot(...x.rotation)-1)>.001)||
       x.scale&&(!finite(x.scale,3)||x.scale.some(v=>v<=0||v>100)))fail();
    if(x.children!==undefined&&!Array.isArray(x.children))fail();
    for(const child of x.children??[])visit(child,depth+1);
  }
  for(const n of g.scenes[0].nodes)visit(n);
  if(nodes.size!==g.nodes.length)fail();
  if(g.animations!==undefined){
    if(!table(g.animations,4))fail();
    for(const a of g.animations){
      if(!table(a?.channels,64)||!table(a?.samplers,64))fail();
      const seen=new Set();
      for(const c of a.channels){
        const key=c?.target?.node+':'+c?.target?.path;
        if(!nodes.has(c?.target?.node)||!['translation','rotation','scale'].includes(c?.target?.path)||seen.has(key)||!integer(c?.sampler,a.samplers.length-1))fail(); seen.add(key);
        const s=a.samplers[c.sampler],x=g.accessors[s?.input],y=g.accessors[s?.output];
        if(!x||!y||x.type!=='SCALAR'||x.componentType!==5126||y.componentType!==5126||y.type!==(c.target.path==='rotation'?'VEC4':'VEC3')||
           !['LINEAR','STEP',undefined].includes(s.interpolation)||x.count!==y.count)fail();
      }
    }
  }
  return true;
}
export async function loadSelectedModels(files,{digest=bytes=>crypto.subtle.digest('SHA-256',bytes),current=()=>true}={}){
  // Reject wrong name/size/count before invoking any File.read method.
  if(files.length!==expectedNames.length||new Set(files.map(f=>f.name)).size!==expectedNames.length||
    files.some(f=>!Object.hasOwn(descriptors,f.name)||f.size!==descriptors[f.name].size))throw Error('Select the three original companion model files');
  const selected=new Map();
  for(const f of files){
    if(!current())throw Error('Selection changed');
    const b=await f.arrayBuffer();if(!current())throw Error('Selection changed');
    if(!(b instanceof ArrayBuffer)||b.byteLength!==descriptors[f.name].size)throw Error('Model size mismatch');
    const hash=Array.from(new Uint8Array(await digest(b)),x=>x.toString(16).padStart(2,'0')).join('');
    if(!current())throw Error('Selection changed');
    if(hash!==descriptors[f.name].sha256)throw Error('Model digest does not match the original');
    validatePreviewGlb(b);
    selected.set(f.name,b);
  }
  return async key=>{
    if(!selected.has(key))throw Error('Unknown local preview model');
    return selected.get(key).slice(0);
  };
}
