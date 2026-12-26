// Pure mathematical habitat model; no import, fetch, asset, DOM, renderer or filesystem dependency.
export const SPEC=Object.freeze({radiusM:3200,halfLengthM:13000,triangleCount:12976,positionsBytes:467136});
export const REGIONS=Object.freeze([
 Object.freeze({kind:'shell',startTriangle:0,count:11648}),
 Object.freeze({kind:'endcap',startTriangle:11648,count:448}),
 Object.freeze({kind:'near-bank',startTriangle:12096,count:256}),
 Object.freeze({kind:'transit-shoulder',startTriangle:12352,count:240}),
 Object.freeze({kind:'agricultural-arc',startTriangle:12592,count:384}),
]);
export function createProceduralOneillGeometry(){
 const {radiusM:R,halfLengthM:L,triangleCount}=SPEC;
 const coordinates=new Float32Array(triangleCount*9);
 let cursor=0;
 // Co-rotating habitat tangent origin at the inner ground surface. Owner applies room anchor once.
 const point=(angle,z,delta=0)=>[(R-delta)*Math.sin(angle),R-(R-delta)*Math.cos(angle),z];
 const triangle=(a,b,c)=>{for(const p of [a,b,c])for(const v of p){
   if(cursor>=coordinates.length||!Number.isFinite(v))throw new Error('Invalid procedural extent');
   coordinates[cursor++]=v;
 }};
 const strips=(n,m,a0,a1,z0,z1,inner=0)=>{
   for(let j=0;j<m;j++)for(let i=0;i<n;i++){
     const p=(k,l)=>point(a0+(a1-a0)*k/n,z0+(z1-z0)*l/m,inner);
     const a=p(i,j),b=p(i+1,j),c=p(i+1,j+1),d=p(i,j+1);
     triangle(a,d,b);triangle(b,d,c);
   }
 };
 strips(48,26,-Math.PI,-.32,-L,L);
 strips(128,26,-.32,.32,-L,L);
 strips(48,26,.32,Math.PI,-L,L);
 // Derive the cap rim from the same angular segmentation as the shell.
 const rim=[...Array.from({length:48},(_,i)=>-Math.PI+(Math.PI-.32)*i/48),
  ...Array.from({length:128},(_,i)=>-.32+.64*i/128),
  ...Array.from({length:49},(_,i)=>.32+(Math.PI-.32)*i/48)];
 for(const end of [-L,L])for(let i=0;i<rim.length-1;i++){
   triangle([0,R,end],point(rim[end>0?i+1:i],end),point(rim[end>0?i:i+1],end));
 }
 strips(8,16,-.018,.018,-160,160,2.0);
 strips(6,20,.028,.037,-600,600,1.8);
 strips(12,16,-.40,-.08,-6400,6400,2.0);
 if(cursor!==coordinates.length||coordinates.byteLength!==SPEC.positionsBytes)throw new Error('Incomplete geometry');
 return coordinates;
}
// One allocation per owner, no per-eye/per-frame generation contract. Owner retains exclusive typed buffer custody.
export function createProceduralOneillOwner(){
 let geometry=null,disposed=false;
 return Object.freeze({
  acquire(){if(disposed)throw new Error('Owner disposed');return geometry??=(createProceduralOneillGeometry());},
  dispose(){disposed=true;geometry=null;}
 });
}
