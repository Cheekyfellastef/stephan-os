// #1717 private inert mesh/support fixture. No live room or lift wiring.
const EPS=1e-7;
const mk=(bounds,kind)=>({bounds,kind});
export const FREIGHT_SHAFT=Object.freeze([-4.80,10.97,-1.35,14.57]);
export const LEVELS=Object.freeze([0,4.2]);
const box=(x,y,z,X,Y,Z,kind)=>mk([x,y,z,X,Y,Z],kind);
function cut(solid,hole=FREIGHT_SHAFT){
 const [l,b,n,r,t,f]=solid.bounds,[hl,hn,hr,hf]=hole;
 const L=Math.max(l,hl),R=Math.min(r,hr),N=Math.max(n,hn),F=Math.min(f,hf);
 if(R-L<=EPS||F-N<=EPS)return [solid];
 return [[l,n,L,f],[R,n,r,f],[L,n,R,N],[L,F,R,f]].filter(([a,c,A,C])=>A-a>EPS&&C-c>EPS)
  .map(([a,c,A,C])=>box(a,b,c,A,t,C,solid.kind));
}
const inside=(b,x,z)=>x>b[0]+EPS&&x<b[2]-EPS&&z>b[1]+EPS&&z<b[3]-EPS;
const overlaps=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS;
const rect=({bounds:b})=>[b[0],b[2],b[3],b[5]];
export function buildFreightGeometry(upper,lower){
 const [L,N,R,F]=FREIGHT_SHAFT,C=(L+R)/2, door=3.1, gap=.25, thick=.08, head=2.4;
 const min=C-door/2,max=C+door/2,tops=LEVELS;
 if(upper.floorY!==4.2||lower.halfWidth!==8||Math.abs(lower.frontZ-6.45)>EPS||Math.abs(lower.backZ-24.45)>EPS)throw Error('UNEXPECTED_SOURCE_GEOMETRY');
 if([...upper.stairs,...upper.landings,...upper.guards].some(s=>overlaps(rect(s),FREIGHT_SHAFT)))throw Error('AUTHORED_ACCESS_CONFLICT');
 const upperSlabs=upper.tiles.flatMap(s=>cut(s));
 const bottom=box(-lower.halfWidth,-.11,lower.frontZ,lower.halfWidth,-.01,lower.backZ,'lower-floor');
 const ceiling=box(-lower.halfWidth,lower.height-.01,lower.frontZ,lower.halfWidth,lower.height+.09,lower.backZ,'gate-ceiling');
 const lowerSlabs=cut(bottom),ceilSlabs=cut(ceiling);
 const guards=tops.flatMap(y=>[
   box(L-thick,y,N,L,y+1.1,F,'west-guard'),box(R,y,N,R+thick,y+1.1,F,'east-guard'),
   box(L,y,F,R,y+1.1,F+thick,'rear-guard'),box(L,y,N,min,y+1.1,N+thick,'left-post'),
   box(max,y,N,R,y+1.1,N+thick,'right-post'),
   box(min,y+head,N,max,y+head+.16,N+thick,'portal-header')]);
 const closedGate=y=>box(min,y,N-thick,max,y+1.1,N,'closed-landing-guard');
 function levelState({level,carY,speed,present,portalOpen,thresholdCovered}={}){
  if(!tops.includes(level)||!Number.isFinite(carY)||!Number.isFinite(speed)||carY<0||carY>tops.at(-1))return {valid:false};
  const aligned=present===true&&Math.abs(carY-level)<=EPS&&Math.abs(speed)<=EPS;
  const admitted=aligned&&portalOpen===true&&thresholdCovered===true;
  const blockers=tops.filter(y=>y!==level||!admitted).map(closedGate);
  const car=present===true?box(min,carY-.14,N+gap,max,carY,F-gap,'static-car-platform'):null;
  const bridge=admitted?box(min,level-.10,N,max,level,N+gap,'flush-threshold-cover'):null;
  return {valid:true,admitted,blockers,car,bridge};
 }
 function board(state,{x,width,depth,height,fromZ,toZ}={}){
  if(!state?.valid||!state.admitted)return 'LANDING_GUARDED';
  if(![x,width,depth,height,fromZ,toZ].every(Number.isFinite)||Math.min(width,depth,height)<=0)return 'INVALID_LOAD';
  if(width>door||height>head||x-width/2<min-EPS||x+width/2>max+EPS)return 'JAMB_OR_HEADER';
  if(fromZ+depth/2>N||toZ-depth/2<N+gap-EPS||toZ+depth/2>F-gap+EPS||fromZ>=toZ)return 'NO_CONTINUOUS_FIT';
  return 'SUPPORTED_STATIC_CROSSING';
 }
 function meshParts(state){
   return [...lowerSlabs,...ceilSlabs,...upperSlabs,...upper.stairs,...upper.landings,...upper.guards,...guards,
    ...(state?.valid?state.blockers:tops.map(closedGate)),...(state?.valid&&state.car?[state.car]:[]),...(state?.valid&&state.bridge?[state.bridge]:[])];
 }
 return {upperSlabs,lowerSlabs,ceilSlabs,original:{upper:upper.tiles,lower:[bottom],ceil:[ceiling]},guards,levelState,board,meshParts,opening:FREIGHT_SHAFT,inside};
}
export function toTrianglePositions(parts){
 const bytes=[];
 for(const {bounds:[x,y,z,X,Y,Z]} of parts){
   const p=[[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]];
   for(const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]])
    bytes.push(...p[a],...p[b],...p[c],...p[a],...p[c],...p[d]);
 }
 return new Float32Array(bytes);
}
