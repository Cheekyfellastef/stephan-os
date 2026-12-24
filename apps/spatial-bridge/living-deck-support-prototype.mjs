// #1717 private acceptance model; no runtime integration or device actions.
const epsilon=1e-6, maxStep=.18, maxAdvance=.30;
const finitePoint=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
export function createUpperDeckSupportResolver(geometry){
 const faces=[];
 if(geometry?.traversable===false&&geometry.normalCorridor){
  const c=geometry.normalCorridor;
  faces.push({kind:'ground-corridor',bounds:[c.minX,0,c.entranceZ,c.maxX,0,c.exitZ]});
  for(const layer of ['stairs','tiles','landings'])for(const f of geometry[layer]??[])if(f?.bounds?.length===6&&f.bounds.every(Number.isFinite))faces.push(f);
 }
 const covers=(f,x,z)=>{const [a,,c,b,,d]=f.bounds;return x>=a-epsilon&&x<=b+epsilon&&z>=c-epsilon&&z<=d+epsilon;};
 const belongs=(f,y)=>Math.abs(f.bounds[4]-y)<=epsilon;
 function walk(from,to){
  const denied=reason=>({ok:false,reason,position:from});
  if(!finitePoint(from)||!to||![to.x,to.z].every(Number.isFinite)||Object.hasOwn(to,'y'))return denied('INVALID_MOVE');
  if(!faces.some(f=>covers(f,from.x,from.z)&&belongs(f,from.y)))return denied('ORIGIN_UNSUPPORTED');
  const dist=Math.hypot(to.x-from.x,to.z-from.z);
  if(dist>maxAdvance+epsilon)return denied('UNBOUNDED_ADVANCE');
  let y=from.y, changes=0, support;
  // Every support membership change occurs at a rectangle boundary.
  // Test each open interval, then the endpoint: a narrow gap cannot sit between samples.
  const cuts=new Set([0,1]),dx=to.x-from.x,dz=to.z-from.z;
  for(const f of faces){
    const [left,,front,right,,back]=f.bounds;
    for(const [den,num] of [[dx,left-from.x],[dx,right-from.x],[dz,front-from.z],[dz,back-from.z]]){
      const at=num/den;if(at>0&&at<1)cuts.add(at);
    }
  }
  const sorted=[...cuts].sort((a,b)=>a-b);
  const checks=sorted.slice(1).map((value,i)=>(value+sorted[i])/2).concat(1);
  for(const at of checks){
   const x=from.x+dx*at,z=from.z+dz*at;
   const candidates=faces.filter(f=>covers(f,x,z)&&Math.abs(f.bounds[4]-y)<=maxStep+epsilon)
    .sort((a,b)=>Math.abs(a.bounds[4]-y)-Math.abs(b.bounds[4]-y));
   support=candidates[0];if(!support)return denied('NO_CONTIGUOUS_SUPPORT');
   if(!belongs(support,y)){y=support.bounds[4];if(++changes>1||Math.abs(y-from.y)>maxStep+epsilon)return denied('MULTIPLE_RISERS_IN_ONE_MOVE');}
  }
  return {ok:true,position:{x:to.x,y,z:to.z},support:support.kind};
 }
 return Object.freeze({walk});
}
