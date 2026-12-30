import {createGateExteriorBatch} from './gate-exterior-batch.mjs';
// Exact surface placement, consistent with the analytic co-rotating habitat origin.
const placement=Object.freeze({worldTranslation:Object.freeze([0,-11.2,0]),buildingEnvelope:Object.freeze([Object.freeze([-15.2,-8.65,-15.2]),Object.freeze([10.2,13.9,24.65])])});
export function createGateExteriorOwner(gl,{createBatch=createGateExteriorBatch}={}){
 let state='loading',resource=null;
 const current=()=>state==='loading'&&!gl.isContextLost();
 // Defer the one bounded local generator to settle after the first normal draw.
 // No fetch, data-URL, external geometry input, retry or per-eye regeneration.
 const settled=Promise.resolve().then(async()=>{
  try{
   if(!current())return;
   const candidate=await createBatch(gl,placement);
   if(!current()){candidate.dispose();return;}
   resource=candidate;state='ready';
  }catch{if(state==='loading')state='unavailable';}
 }).finally(()=>{if(state==='loading')state='unavailable';});
 return Object.freeze({
  getState:()=>state==='ready'&&gl.isContextLost()?'unavailable':state,
  settled,
  drawEye(...args){if(state!=='ready'||gl.isContextLost()||!resource)throw Error('Gate exterior unavailable');return resource.drawEye(...args);},
  dispose(){if(state==='disposed')return;state='disposed';const previous=resource;resource=null;try{previous?.dispose()}catch{}}
 });
}
