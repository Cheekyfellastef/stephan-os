// Source-only static Sculta GLB format qualification. NOT a Foundry admission path.
// Keep M4 primitive and M3/lease, M5/validation/promotion, M6/physical semantics separate.
import {createHash} from 'node:crypto';
import {types} from 'node:util';
import {parseGLB,extractMeshGeometry,getNodeTransform} from '../companion-offline-preview/glb-loader-v1.mjs';
const MAX=1300000, ZERO_AUTHORITY=Object.freeze({registration:false,sandboxWrite:false,placement:false,leaseIssue:false,promotion:false,runtimeMutation:false});
const SHA=/^sha256:[a-f0-9]{64}$/;
const onlyKeys=(o,allowed)=>o&&Object.keys(o).every(k=>allowed.includes(k));
const getLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
const getResizable=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'resizable')?.get;
const fail=(error)=>Object.freeze({status:'DRAFT_MESH_FORMAT_REJECTED',error,assetRecord:null,authority:ZERO_AUTHORITY});
const freeze=o=>Array.isArray(o)?Object.freeze(o.map(freeze)):o&&typeof o==='object'?Object.freeze(Object.fromEntries(Object.entries(o).map(([k,v])=>[k,freeze(v)]))):o;
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
// Reject ambiguous raw JSON before the ordinary parser, including equivalent escaped keys.
function parseUniqueJson(text){
 let i=0,remaining=200000;
 const atom=/(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
 const ws=()=>{while(i<text.length&&/[ \t\r\n]/.test(text[i]))i++};
 function str(){
  if(text[i]!=='"')throw Error('json-syntax');
  const start=i++;
  while(i<text.length){const c=text[i++];if(c==='"')return JSON.parse(text.slice(start,i));
   if(c==='\\'){if(i>=text.length)throw Error('json-syntax');const e=text[i++];if(e==='u'){if(!/^[0-9a-fA-F]{4}$/.test(text.slice(i,i+4)))throw Error('json-syntax');i+=4;}else if(!'"\\/bfnrt'.includes(e))throw Error('json-syntax');}
   else if(c.charCodeAt(0)<32)throw Error('json-syntax');
  }throw Error('json-syntax');
 }
 function value(depth){
  if(--remaining<0||depth>48)throw Error('json-budget');ws();const c=text[i];
  if(c==='"'){str();return;}
  if(c==='{'){
   i++;ws();const keys=new Set();if(text[i]==='}'){i++;return;}
   for(;;){ws();const k=str();if(keys.has(k))throw Error('duplicate-json-key');keys.add(k);ws();if(text[i++]!==':')throw Error('json-syntax');value(depth+1);ws();const close=text[i++];if(close==='}')return;if(close!==',')throw Error('json-syntax');}
  }
  if(c==='['){i++;ws();if(text[i]===']'){i++;return;}for(;;){value(depth+1);ws();const close=text[i++];if(close===']')return;if(close!==',')throw Error('json-syntax');}}
  atom.lastIndex=i;const token=atom.exec(text);if(!token)throw Error('json-syntax');i=atom.lastIndex;
 }
 value(0);ws();if(i!==text.length)throw Error('json-syntax');return JSON.parse(text);
}
function staticBinaryLayout(doc,binLength){
 if(!Array.isArray(doc.buffers)||doc.buffers.length!==1||!Number.isSafeInteger(doc.buffers[0]?.byteLength)||doc.buffers[0].byteLength<1||doc.buffers[0].byteLength>binLength||binLength-doc.buffers[0].byteLength>3||
    !Array.isArray(doc.accessors)||doc.accessors.length!==3||!Array.isArray(doc.bufferViews)||doc.bufferViews.length!==3)throw Error('binary-layout');
 const primitive=doc.meshes?.[0]?.primitives?.[0],ids=[primitive?.attributes?.POSITION,primitive?.attributes?.NORMAL,primitive?.indices];
 if(ids.some(k=>!Number.isSafeInteger(k)||k<0||k>=3)||new Set(ids).size!==3)throw Error('accessor-alias');
 const ranges=[];const views=new Set();let n;
 for(let k=0;k<3;k++){
  const a=doc.accessors[ids[k]],viewId=a?.bufferView;
  if(!Number.isSafeInteger(viewId)||viewId<0||viewId>=3||views.has(viewId))throw Error('buffer-view-alias');views.add(viewId);
  const v=doc.bufferViews[viewId],off=v?.byteOffset??0,width=k<2?(a.componentType===5126&&a.type==='VEC3'?12:0):a.type==='SCALAR'?({5121:1,5123:2,5125:4}[a.componentType]??0):0;
  if(!width||a.sparse!==undefined||a.normalized!==undefined&&a.normalized!==false||a.byteOffset!==undefined&&a.byteOffset!==0||v.byteStride!==undefined||v.buffer!==0||!Number.isSafeInteger(a.count)||a.count<3||!Number.isSafeInteger(off)||off<0||off%Math.min(width,4)!==0||v.byteLength!==a.count*width||!Number.isSafeInteger(v.byteLength)||off+v.byteLength>doc.buffers[0].byteLength)throw Error('binary-layout');
  if(k===0)n=a.count;else if(k===1&&a.count!==n||k===2&&a.count%3!==0)throw Error('binary-layout');
  ranges.push([off,off+v.byteLength]);
 }
 ranges.sort((a,b)=>a[0]-b[0]);if(ranges.some((r,i)=>i>0&&r[0]<ranges[i-1][1]))throw Error('buffer-view-overlap');
 return {a:doc.accessors[ids[0]],off:doc.bufferViews[doc.accessors[ids[0]].bufferView].byteOffset??0,n};
}
// Narrow static-only reader; callers own fixed private bytes, no world authority.
export function parseUniqueStaticGlbLayout(b){
 if(types.isProxy(b)||!types.isArrayBuffer(b)||Object.getPrototypeOf(b)!==ArrayBuffer.prototype||Reflect.ownKeys(b).length||getResizable?.call(b)||getLength.call(b)<32||getLength.call(b)>MAX)throw Error('byte-buffer');
 const dv=new DataView(b),n=dv.getUint32(12,true);
 if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2||dv.getUint32(8,true)!==b.byteLength||n%4||dv.getUint32(16,true)!==0x4e4f534a||20+n+8>b.byteLength)throw Error('glb');
 const doc=parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(b,20,n))),at=20+n,binLength=dv.getUint32(at,true);
 if(dv.getUint32(at+4,true)!==0x004e4942||at+8+binLength!==b.byteLength||binLength%4)throw Error('glb');
 const layout=staticBinaryLayout(doc,binLength);
 return {doc,...layout,bin:new Uint8Array(b,at+8,binLength)};
}
const LAYOUT_ERRORS=new Set(['duplicate-json-key','json-budget','json-syntax','binary-layout','accessor-alias','buffer-view-alias','buffer-view-overlap','byte-buffer']);
export function inspectStaticScultaDraft(bytes, expectedContentHash) {
 if(typeof expectedContentHash!=='string'||!SHA.test(expectedContentHash))return fail('EXPECTED_CONTENT_DIGEST_REQUIRED');
 // Reject active/cross-realm objects, shared/resizable buffers, and non-byte input.
 if(types.isProxy(bytes)||!types.isArrayBuffer(bytes)||Object.getPrototypeOf(bytes)!==ArrayBuffer.prototype||Reflect.ownKeys(bytes).length)return fail('PLAIN_FIXED_ARRAYBUFFER_REQUIRED');
 let copy;
 try{const n=getLength.call(bytes);if(n<32||n>MAX||getResizable?.call(bytes))return fail('BYTE_SIZE_INVALID');copy=ArrayBuffer.prototype.slice.call(bytes,0);}catch{return fail('BYTE_COPY_FAILED')}
 const contentHash='sha256:'+createHash('sha256').update(new Uint8Array(copy)).digest('hex');
 if(contentHash!==expectedContentHash)return fail('CONTENT_DIGEST_MISMATCH');
 try{
  const {doc:raw}=parseUniqueStaticGlbLayout(copy),g=parseGLB(copy);
  // Narrow literal profile: original static metre Y-up GLB, no extension/texture/animation/transform.
  if(raw.asset.extras?.sculta_unit!=='m'||raw.asset.extras?.sculta_yup!==true||raw.asset.extras?.sculta_version!=='0.4.7'||
     raw.extensions||raw.extensionsUsed||raw.animations||g.nodes.length!==1||g.meshes.length!==1||g.materials.length!==1||
     raw.scenes[0].nodes.length!==1||raw.scenes[0].nodes[0]!==0||g.nodes[0].mesh!==0||g.nodes[0].children||
     g.meshes[0].primitives.length!==1)return fail('STATIC_SCULTA_PROFILE_REQUIRED');
  const t=getNodeTransform(0,g);if(JSON.stringify(t)!==JSON.stringify({translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}))return fail('MODEL_LOCAL_IDENTITY_TRANSFORM_REQUIRED');
  let p=g.meshes[0].primitives[0];if(p.material!==0||Object.keys(p.attributes).sort().join(',')!=='NORMAL,POSITION')return fail('STATIC_ATTRIBUTES_REQUIRED');
  const [m]=extractMeshGeometry(g,0), material=g.materials[0], mat=material.pbrMetallicRoughness, color=mat?.baseColorFactor;
  if(!onlyKeys(raw,['asset','scenes','scene','nodes','meshes','materials','buffers','bufferViews','accessors'])||
     !onlyKeys(g.nodes[0],['name','mesh','translation','rotation','scale'])||!onlyKeys(g.meshes[0],['name','primitives'])||
     !onlyKeys(p,['attributes','indices','material','mode'])||!onlyKeys(material,['name','pbrMetallicRoughness'])||
     !onlyKeys(mat,['baseColorFactor','metallicFactor','roughnessFactor']))return fail('UNSUPPORTED_STATIC_MATERIAL_OR_SCENE_DATA');
  if(!m.indices||!m.normals||m.texCoords||!Array.isArray(color)||color.length!==4||!color.every(x=>Number.isFinite(x)&&x>=0&&x<=1)||color[3]!==1||![mat.metallicFactor,mat.roughnessFactor].every(x=>Number.isFinite(x)&&x>=0&&x<=1))return fail('STATIC_MATERIAL_OR_MESH_INVALID');
  const pos=m.positions,norm=m.normals,ix=m.indices,n=m.vertexCount;
  if(!pos.every(Number.isFinite)||!norm.every(Number.isFinite)||ix.length<12||ix.length%3)return fail('NONFINITE_OR_EMPTY_GEOMETRY');
  const bounds=[0,1,2].map(k=>[Infinity,-Infinity]), weld=new Map(), vertices=[], map=[];
  for(let i=0;i<n;i++){let v=Array.from(pos.subarray(i*3,i*3+3));for(let k=0;k<3;k++){bounds[k][0]=Math.min(bounds[k][0],v[k]);bounds[k][1]=Math.max(bounds[k][1],v[k]);}
   if(!v.every(x=>Math.abs(x)<=10000)||Math.abs(Math.hypot(...norm.subarray(i*3,i*3+3))-1)>1e-6)return fail('METRIC_OR_NORMAL_INVALID');
   const key=JSON.stringify(v);if(!weld.has(key)){weld.set(key,vertices.length);vertices.push(v)}map.push(weld.get(key));}
  if(bounds[1][0]!==0||bounds.some(([a,b])=>b-a<=1e-6))return fail('GROUND_OR_EXTENT_INVALID');
  const edges=new Map(), adjacency=vertices.map(()=>new Set()), used=new Set(), triangles=new Set();let volume=0;
  for(let k=0;k<ix.length;k+=3){const raw=Array.from(ix.subarray(k,k+3)), ids=raw.map(i=>map[i]);raw.forEach(i=>used.add(i));
   if(new Set(ids).size!==3)return fail('DEGENERATE_TRIANGLE');const key=[...ids].sort((a,b)=>a-b).join(':');if(triangles.has(key))return fail('DUPLICATE_TRIANGLE');triangles.add(key);
   const [a,b,c]=ids.map(i=>vertices[i]),normal=cross(sub(b,a),sub(c,a)),area=Math.hypot(...normal);
   if(area<1e-10||!raw.every(i=>dot(Array.from(norm.subarray(i*3,i*3+3)),normal)/area>1-1e-6))return fail('DEGENERATE_OR_MISORIENTED_FACE');
   volume+=dot(a,cross(b,c))/6;
   for(let i=0;i<3;i++){let a=ids[i],b=ids[(i+1)%3];adjacency[a].add(b);adjacency[b].add(a);let k=Math.min(a,b)+':'+Math.max(a,b),e=edges.get(k)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(k,e);}
  }
  if(used.size!==n||Array.from(edges.values()).some(([count,dir])=>count!==2||dir!==0)||!(volume>1e-9))return fail('NOT_CLOSED_OUTWARD_MANIFOLD');
  // Each welded vertex requires exactly one connected cycle in its triangle
  // link; edge-only manifold tests otherwise miss point-touch shells.
  const links=vertices.map(()=>new Map());
  for(let k=0;k<ix.length;k+=3){const ids=Array.from(ix.subarray(k,k+3),i=>map[i]);for(let j=0;j<3;j++){const [center,a,b]=[ids[j],ids[(j+1)%3],ids[(j+2)%3]],l=links[center];if(!l.has(a))l.set(a,new Set());if(!l.has(b))l.set(b,new Set());l.get(a).add(b);l.get(b).add(a);}}
  for(const l of links){if(!l.size||[...l.values()].some(neighbors=>neighbors.size!==2))return fail('NONMANIFOLD_VERTEX_LINK');const start=l.keys().next().value,reached=new Set([start]),q=[start];while(q.length){for(const next of l.get(q.pop()))if(!reached.has(next)){reached.add(next);q.push(next)}}if(reached.size!==l.size)return fail('NONMANIFOLD_VERTEX_LINK');}
  const seen=new Set([0]),todo=[0];while(todo.length){for(const j of adjacency[todo.pop()])if(!seen.has(j)){seen.add(j);todo.push(j)}}if(seen.size!==vertices.length)return fail('SINGLE_COMPONENT_REQUIRED');
  return freeze({status:'DRAFT_MESH_FORMAT_ONLY',sourceContentHash:contentHash,byteLength:copy.byteLength,units:'metre',up:'Y',bounds,triangleCount:ix.length/3,indexedVertexCount:n,weldedVertexCount:vertices.length,edgeCount:edges.size,eulerCharacteristic:vertices.length-edges.size+ix.length/3,positiveSignedVolumeM3:volume,material:{baseColorFactor:color,metallicFactor:mat.metallicFactor,roughnessFactor:mat.roughnessFactor},assetRecord:null,region:null,order:null,lease:null,authority:ZERO_AUTHORITY});
 }catch(error){return fail(LAYOUT_ERRORS.has(error?.message)?error.message:'GLB_PARSER_OR_GEOMETRY_REFUSAL')}
}
