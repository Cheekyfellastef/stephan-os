import {parseGLB} from './glb-loader-v1.mjs';
import {createOpenClawLobsterSampleAdapter} from './lobster-sample-adapter.mjs';

const SHA='4b55d05e99ce9ab60f4cbf9d617247d7c54a1d052035afe9f3d5ea995217e9d2';
const URL0='openclaw-lobster.glb';
function rotate([x,y,z],[a,b,c,w]){
 const t0=2*(b*z-c*y), t1=2*(c*x-a*z), t2=2*(a*y-b*x);
 return [x+w*t0+b*t2-c*t1,y+w*t1+c*t0-a*t2,z+w*t2+a*t1-b*t0];
}
function panelApply(v,chain,normal){
 for(const node of chain){
  const {translation:t,rotation:q,scale:s}=node;
  if(s.some(x=>!Number.isFinite(x)||x<=0))throw new Error('unsupported non-positive transform');
  const r=rotate(v.map((x,i)=>normal?x/s[i]:x*s[i]),q);
  v=normal?r:r.map((x,i)=>x+t[i]);
 }
 if(!normal)return v;
 const len=Math.hypot(...v);
 if(!(len>0))throw new Error('invalid normal');
 return v.map(x=>x/len);
}
async function decode(bytes){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==21596)throw new Error('unexpected lobster byte length');
 if(!globalThis.crypto?.subtle)throw new Error('digest verifier unavailable');
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==SHA)throw new Error('lobster model digest mismatch');
 const d=new DataView(bytes),len=d.getUint32(12,true);
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==bytes.byteLength||d.getUint32(16,true)!==0x4e4f534a||
    len+28>bytes.byteLength||d.getUint32(len+24,true)!==0x004e4942||len+28+d.getUint32(len+20,true)!==bytes.byteLength)
  throw new Error('invalid original GLB envelope');
 const j=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)));
 return {...parseGLB(bytes),accessors:j.accessors};
}
export async function createLobsterRoomGeometry({assetBytes,loadBytes,reducedMotion=false}={}){
 if(assetBytes===undefined){
  assetBytes=await loadBytes(URL0);
 }
 const model=await decode(assetBytes);
 const sampler=createOpenClawLobsterSampleAdapter(model,{reducedMotion});
 const list=[],seen=new Set();
 const visit=i=>{
  if(seen.has(i)||!model.nodes[i])throw new Error('invalid scene nodes');seen.add(i);
  const node=model.nodes[i];
  for(const p of model.meshes[node.mesh]?.primitives??[]){
   const group=p.material??0, pos=model.accessorData[p.attributes.POSITION]?.data,
    normal=model.accessorData[p.attributes.NORMAL]?.data, indices=model.accessorData[p.indices]?.data;
   if(!(pos instanceof Float32Array)||!(normal instanceof Float32Array)||pos.length!==normal.length||pos.length%3||!(indices instanceof Uint16Array)||indices.length%3||indices.some(x=>x>=pos.length/3))throw new Error('invalid primitive');
   if(p.mode!==undefined&&p.mode!==4)throw new Error('unexpected topology');
   list.push({i,group,pos,normal,indices});
  }
  for(const child of node.children??[])visit(child);
 };
 for(const root of model.scenes[0]?.nodes??[])visit(root);
 if(list.length!==27)throw new Error('unexpected original instance count');
 let last=null;
 return Object.freeze({
  setCue:(cue,t)=>sampler.setCue(cue,t),
  beginFrame(frame){
   const pose=sampler.beginFrame(frame);
   if(last?.pose===pose)return last;
   const bins=new Map();
   for(const {i,group,pos,normal,indices} of list){
    let bin=bins.get(group);
    if(!bin){const color=model.materials[group]?.pbrMetallicRoughness?.baseColorFactor;
     if(!Array.isArray(color)||color.length!==4||!color.every(Number.isFinite))throw new Error('invalid original palette');
     bin={group,color:color.slice(0,3),positions:[],normals:[],indices:[]};bins.set(group,bin);
    }
    const chain=[];for(let n=pose.nodes[i];n;n=pose.nodes[n.parent])chain.push(n);
    const off=bin.positions.length/3;
    if(off+pos.length/3>65535)throw new Error('16-bit index limit');
    for(let a=0;a<pos.length;a+=3){bin.positions.push(...panelApply([pos[a],pos[a+1],pos[a+2]],chain,false));bin.normals.push(...panelApply([normal[a],normal[a+1],normal[a+2]],chain,true))}
    for(const index of indices)bin.indices.push(off+index);
   }
   const geometry=[...bins.values()].map(x=>Object.freeze({materialIndex:x.group,color:Object.freeze(x.color),positions:new Float32Array(x.positions),normals:new Float32Array(x.normals),indices:new Uint16Array(x.indices)}));
   last=Object.freeze({pose,geometry:Object.freeze(geometry)});
   return last;
  }
 });
}
