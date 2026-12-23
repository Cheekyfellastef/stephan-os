import {createLobsterPlayback} from './lobster-clip-selector.mjs';
const widths={translation:3,rotation:4,scale:3};
const arity={3:'VEC3',4:'VEC4'};
const base={translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]};
const fail=msg=>{throw new TypeError(msg)};
const finite=arr=>arr.every(Number.isFinite);
function vector(a,d,key){
 if(a===undefined)return d.slice();
 if(!Array.isArray(a)||a.length!==d.length||!finite(a))fail('invalid base '+key);
 return a.slice();
}
function unit(q){
 const n=Math.hypot(...q);
 if(!(n>1e-8)||!Number.isFinite(n))fail('invalid rotation');
 return q.map(x=>x/n);
}
function interp(a,b,t,k){
 if(k!=='rotation')return a.map((x,i)=>x+(b[i]-x)*t);
 let d=a.reduce((r,x,i)=>r+x*b[i],0);
 if(d<0){b=b.map(x=>-x);d=-d;}
 if(d>0.9995)return unit(a.map((x,i)=>x+(b[i]-x)*t));
 const s=Math.acos(Math.min(1,d)),den=Math.sin(s);
 return unit(a.map((x,i)=>(x*Math.sin((1-t)*s)+b[i]*Math.sin(t*s))/den));
}
function getFloat(glb, accessorData, i, width){
 if(!Number.isInteger(i)||i<0)fail('invalid accessor index');
 const a=glb.accessors?.[i], values=accessorData?.[i]?.data;
 if(a?.componentType!==5126||a?.type!==(width===1?'SCALAR':arity[width])||a.normalized===true||
    !Number.isInteger(a.count)||a.count<2||a.count>4096||
    !(values instanceof Float32Array || Array.isArray(values))||values.length!==a.count*width)fail('invalid accessor shape');
 const out=Array.from(values);
 if(!finite(out))fail('invalid accessor finite values');
 return out;
}
function slots(glb){
 if(!Array.isArray(glb?.nodes)||!glb.nodes.length||glb.nodes.length>128)fail('invalid nodes');
 const parents=new Array(glb.nodes.length).fill(null);
 const originals=glb.nodes.map((node,i)=>{
  if(node?.matrix!==undefined)fail('unqualified matrix node');
  for(const j of node?.children??[]){
   if(!Number.isInteger(j)||j<0||j>=parents.length||j===i||parents[j]!==null)fail('invalid parentage');
   parents[j]=i;
  }
  return Object.fromEntries(Object.entries(base).map(([key,d])=>{let x=vector(node?.[key],d,key);if(key==='rotation')x=unit(x);return [key,x]}));
 });
 for(let i=0;i<parents.length;i++){
  const seen=new Set([i]);for(let j=parents[i];j!==null;j=parents[j]){if(seen.has(j))fail('cyclic node parentage');seen.add(j)}
 }
 return {parents,originals};
}
function tracks(glb, accessorData, clip){
 if(!Array.isArray(clip.channels)||!clip.channels.length)fail('missing tracks');
 const used=new Set();
 return clip.channels.map(channel=>{
  const {node,path}=channel.target??{};
  if(!Number.isInteger(node)||!glb.nodes[node]||!Object.hasOwn(widths,path))fail('invalid channel target');
  const s=clip.samplers[channel.sampler],w=widths[path],key=node+':'+path;
  if(!Number.isInteger(channel.sampler)||!s||used.has(key)||(s.interpolation??'LINEAR')!=='LINEAR')fail('invalid/unsupported sampler');
  used.add(key);
  const times=getFloat(glb,accessorData,s.input,1), raw=getFloat(glb,accessorData,s.output,w);
  if(times[0]!==0||times.some((v,i)=>i>0&&v<=times[i-1])||raw.length!==times.length*w)fail('invalid time/value binding');
  if(Math.abs(times.at(-1)-glb.accessors[s.input].max[0])>0.000001)fail('duration metadata mismatch');
  const values=times.map((_,i)=>{const v=raw.slice(i*w,(i+1)*w);return path==='rotation'?unit(v):v});
  return {node,path,times,values};
 });
}
function sample(t, track){
 const {times,values,path}=track;
 if(t<=times[0])return values[0].slice();
 if(t>=times.at(-1))return values.at(-1).slice();
 const b=times.findIndex(v=>v>=t),a=b-1;
 return interp(values[a],values[b],(t-times[a])/(times[b]-times[a]),path);
}
/**
 * Lobster-only sampler for the incumbent decoded GLB accessorData shape.
 * It neither loads nor renders models, nor connects to or authorizes an agent.
 * Pass trusted existing lifecycle cues or keep idle; caller supplies one frame clock.
 */
export function createOpenClawLobsterSampleAdapter(glb,{accessorData=glb?.accessorData,reducedMotion=false}={}){
 const {parents,originals}=slots(glb);
 const playback=createLobsterPlayback(glb,{reducedMotion});
 const compiled=new Map(glb.animations.map(clip=>[clip,tracks(glb,accessorData,clip)]));
 let last=null;
 return Object.freeze({
  setCue(next,t){return playback.setState(next,t)},
  beginFrame({id,seconds}={}){
   if(!Number.isSafeInteger(id)||id<0||!Number.isFinite(seconds)||seconds<0)fail('invalid frame identity');
   if(last&&id===last.id){
    if(seconds!==last.seconds)fail('same frame requires same timestamp');
    return last;
   }
   if(last&&id<last.id)fail('frame reversed');
   const selected=playback.sample(seconds);
   const local=originals.map(n=>Object.fromEntries(Object.entries(n).map(([k,v])=>[k,v.slice()])));
   if(!reducedMotion)for(const t of compiled.get(selected.clip))local[t.node][t.path]=sample(selected.seconds,t);
   const nodes=local.map((n,index)=>Object.freeze({index,parent:parents[index],translation:Object.freeze(n.translation),rotation:Object.freeze(n.rotation),scale:Object.freeze(n.scale)}));
   last=Object.freeze({id,seconds,state:selected.state,clipName:selected.clip.name,clipSeconds:selected.seconds,nodes:Object.freeze(nodes)});
   return last;
  }
 });
}
