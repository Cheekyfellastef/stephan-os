import assert from 'node:assert/strict';
import test from 'node:test';
import {createVirtualPrinterBay,objectFitsPrinterBay,printerBayMesh,printerColliderOverlap,
  tracePrinterFrontExtraction, PRINTER_BAY_FIXTURES} from '../apps/spatial-bridge/spatial-virtual-printer-bay-shell.mjs';

const sizes={ normal:[.50,.50,.65],large:[1.20,1.15,1.35],xl:[3.20,1.55,1.65] };
const samples={normal:PRINTER_BAY_FIXTURES.lamp,large:PRINTER_BAY_FIXTURES.chair,xl:PRINTER_BAY_FIXTURES.sofa};
for(const [id,dims] of Object.entries(sizes)) {
  test(id+' model has exact unobstructed clear volume and open hatch',()=>{
    const bay=createVirtualPrinterBay(id);
    assert.deepEqual(Object.values(bay.dimensions),dims);
    assert.deepEqual(bay.interior.max.map((v,i)=>v-bay.interior.min[i]),dims);
    assert.deepEqual(printerColliderOverlap(bay,bay.interior),[]);
    assert.deepEqual(printerColliderOverlap(bay,bay.frontLane),[]);
    assert.equal(bay.hatchState,'open-stowed');
    assert.equal(bay.parts.filter(p=>p.id.startsWith('open-hatch')).length,2);
  });
  test(id+' mesh has finite outward-wound triangles and render materials',()=>{
    const bay=createVirtualPrinterBay(id), m=printerBayMesh(bay);
    assert.equal(m.groups.length,bay.parts.length);
    assert.equal(m.positions.length,24*3*m.groups.length);
    assert.equal(m.normals.length,m.positions.length);
    assert.equal(m.indices.length,36*m.groups.length);
    assert.ok(m.positions.every(Number.isFinite));
    assert.ok(new Set(m.groups.map(g=>g.material)).size>=5);
    for(let i=0;i<m.indices.length;i+=3){
      const points=Array.from(m.indices.slice(i,i+3),v=>Array.from(m.positions.slice(v*3,v*3+3)));
      const n=Array.from(m.normals.slice(m.indices[i]*3,m.indices[i]*3+3));
      const [a,b]=[points[1],points[2]].map(p=>p.map((v,k)=>v-points[0][k]));
      const cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
      assert.ok(cross.reduce((dot,v,k)=>dot+v*n[k],0)>0);
    }
  });
  test(id+' passes upright front extraction and catches a mock collision',()=>{
    const bay=createVirtualPrinterBay(id);
    const shape=samples[id];
    assert.equal(objectFitsPrinterBay(bay,shape),true);
    const clear=tracePrinterFrontExtraction(bay,shape);
    assert.equal(clear.clear,true);
    assert.ok(clear.sweep.min[2]<-shape.depth);
    const obstacle={id:'mock obstruction',min:[-.02,0,-.1],max:[.02,.10,-.05]};
    assert.deepEqual(tracePrinterFrontExtraction(bay,shape,[obstacle]).blockers,['mock obstruction']);
    const outOfLane={id:'out of lane',min:[shape.width/2+.02,0,-.1],max:[shape.width/2+.03,.12,-.05]};
    assert.equal(tracePrinterFrontExtraction(bay,shape,[outOfLane]).clear,true);
  });
  test(id+' shell has side, floor, roof and rear collision but no invisible front door',()=>{
    const bay=createVirtualPrinterBay(id);
    const [w,h,d]=dims;
    for(const [tag,min,max] of [
      ['left-wall',[-w/2-.04,.1,.12],[-w/2+.02,.15,.18]],
      ['right-wall',[w/2-.015,.1,.12],[w/2+.03,.15,.18]],
      ['roof',[-.1,h-.01,.12],[.1,h+.025,.18]],
      ['floor',[-.1,-.025,.12],[.1,.015,.18]],
      ['back',[-.1,.1,d-.02],[.1,.15,d+.03]],
    ]) assert.deepEqual(printerColliderOverlap(bay,{min,max}),[tag]);
    assert.deepEqual(printerColliderOverlap(bay,{min:[-.1,.1,-.05],max:[.1,.15,.05]}),[]);
  });
}
test('lamp/chair/sofa cross-fit matrix, explicit oversize, invalid input and clearance guard',()=>{
  const [n,l,x]=['normal','large','xl'].map(createVirtualPrinterBay);
  const [lamp,chair,sofa]=Object.values(PRINTER_BAY_FIXTURES);
  assert.deepEqual(sofa,{width:2.4,height:1,depth:.9});
  assert.deepEqual([n,l,x].map(b=>[lamp,chair,sofa].map(s=>objectFitsPrinterBay(b,s))),
    [[true,false,false],[true,true,false],[true,true,true]]);
  for(const b of [n,l,x]){
    for(const key of ['width','height','depth']){
      const bigger={width:.20,height:.20,depth:.20,[key]:b.dimensions[key]+.001};
      assert.equal(tracePrinterFrontExtraction(b,bigger).reason,'ITEM_OUTSIDE_CLEAR_BAY');
      assert.equal(objectFitsPrinterBay(b,{width:.20,height:.20,depth:.20,[key]:b.dimensions[key]}),false);
    }
  }
  assert.equal(tracePrinterFrontExtraction(x,sofa,[{min:[0,0,0],max:[1,0,1]}]).reason,'INVALID_MOCK_OBSTACLE');
  assert.equal(objectFitsPrinterBay(x,{width:Infinity,height:1,depth:1}),false);
  assert.equal(createVirtualPrinterBay('__proto__'),null);
});
