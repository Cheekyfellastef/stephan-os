
import {createGateExteriorBatch} from './gate-exterior-batch.mjs';
const asset=new URL('./oneill-grazing-lod-mesh.f32le',import.meta.url);
const SIZE=467136,SHA='f3d0b6598faba4211f04ecaac347948dab3a7dbab2d382453699acc752aeb665';
const placement=Object.freeze({worldTranslation:Object.freeze([0,-11.2,0]),buildingEnvelope:Object.freeze([Object.freeze([-15.2,-8.65,-15.2]),Object.freeze([10.2,13.9,24.65])])});
export function createGateExteriorOwner(gl,{fetchRef=globalThis.fetch,createBatch=createGateExteriorBatch}={}){
 const controller=new AbortController();let state='loading',resource=null;
 const current=()=>state==='loading'&&!controller.signal.aborted&&!gl.isContextLost();
 async function init(){
  let reader;
  try{
   if(!current())throw Error('Graphics context unavailable');
   const response=await fetchRef(asset.href,{signal:controller.signal,credentials:'same-origin',redirect:'error'});
   if(!current())return;
   if(!response.ok||response.status!==200||response.url!==asset.href||response.redirected||!response.body?.getReader)throw Error('Exact local asset unavailable');
   const length=response.headers?.get('content-length');
   if(length!==null&&length!==undefined&&Number(length)!==SIZE)throw Error('Wrong mesh length');
   reader=response.body.getReader();const bytes=new Uint8Array(SIZE);let offset=0;
   for(;;){
    if(!current())return;
    const {value,done}=await reader.read();if(!current())return;if(done)break;
    if(!(value instanceof Uint8Array)||offset+value.length>SIZE)throw Error('Wrong mesh length');
    bytes.set(value,offset);offset+=value.length;
   }
   if(offset!==SIZE)throw Error('Wrong mesh length');
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
   if(!current())return;
   if(hash!==SHA)throw Error('Wrong mesh identity');
   const candidate=await createBatch(gl,bytes,placement);
   if(!current()){candidate.dispose();return;}
   resource=candidate;state='ready';
  }catch {if(state==='loading')state='unavailable';}
  finally{if(reader){try{await reader.cancel()}catch{}try{reader.releaseLock()}catch{}}}
 }
 const settled=init().finally(()=>{if(state==='loading')state='unavailable';});
 return Object.freeze({
  getState:()=>state==='ready'&&gl.isContextLost()?'unavailable':state,
  settled,
  drawEye(...args){if(state!=='ready'||gl.isContextLost()||!resource)throw Error('Gate exterior unavailable');return resource.drawEye(...args);},
  dispose(){if(state==='disposed')return;state='disposed';controller.abort();const previous=resource;resource=null;try{previous?.dispose()}catch{}}
 });
}
