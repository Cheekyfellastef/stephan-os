import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderIntelligenceSummary, updateIntelligenceMetricText } from './intelligenceDashboardDisplay.mjs';

function tile() {
  let markup='', writes=0;
  return { get writes(){return writes;}, get innerHTML(){return markup;},
    set innerHTML(value){writes++;markup=value.replaceAll('&#x1F9E0;','🧠').replaceAll('&#8594;','→');},
    external(value){markup=value;} };
}
function metricNode() {
  let text='Not available', writes=0;
  return {get writes(){return writes;},get textContent(){return text;},set textContent(value){writes++;text=value;},external(value){text=value;}};
}
const known=(patterns=0,sessions=1)=>({learning:{patterns,available:2},memory:{sessions,topics:3}});

test('60 unchanged samples preserve the initial accessible tile children',()=>{
  const node=tile();
  assert.equal(renderIntelligenceSummary(node,known()),true);
  assert.match(node.innerHTML,/Browser learning patterns<\/span><strong>0<\/strong>/);
  assert.match(node.innerHTML,/Browser remembered sessions<\/span><strong>1<\/strong>/);
  assert.match(node.innerHTML,/Project knowledge sharing<\/span><strong>Awaiting data<\/strong>/);
  for(let i=0;i<60;i++)assert.equal(renderIntelligenceSummary(node,known()),false);
  assert.equal(node.writes,1);
  assert.match(node.innerHTML,/🧠/);
});

test('loading, unknown, zero, known and failure each change the real rendered state once',()=>{
  const node=tile();
  const states=[ [{loading:true,error:'old'},/Loading local metrics/], [{},/Browser learning patterns<\/span><strong>Not available/],
    [known(0,0),/Browser remembered sessions<\/span><strong>0/], [known(1,2),/Browser learning patterns<\/span><strong>1/],
    [{error:'failed'},/Metrics temporarily unavailable/], [known(-1,1.5),/Browser remembered sessions<\/span><strong>Not available/] ];
  for(const [state,expected] of states){assert.equal(renderIntelligenceSummary(node,state),true);assert.match(node.innerHTML,expected);assert.equal(renderIntelligenceSummary(node,state),false);}
  assert.equal(node.writes,states.length);
});

test('remount and external DOM damage restore the current summary without stale per-node state',()=>{
  const a=tile(),b=tile();
  renderIntelligenceSummary(a,known());const original=a.innerHTML;
  a.external('<div>unrelated replacement</div>');assert.equal(renderIntelligenceSummary(a,known()),true);
  assert.equal(a.innerHTML,original);
  assert.equal(renderIntelligenceSummary(b,known()),true);assert.equal(b.innerHTML,original);
  assert.equal(renderIntelligenceSummary(b,known()),false);assert.equal(a.writes,2);assert.equal(b.writes,1);
});

test('dialog counts do not rewrite identical text, but repair changed DOM and honest unknown',()=>{
  const n=metricNode();assert.equal(updateIntelligenceMetricText(n,undefined),false);
  assert.equal(updateIntelligenceMetricText(n,0),true);assert.equal(n.textContent,'0');
  for(let i=0;i<60;i++)assert.equal(updateIntelligenceMetricText(n,0),false);
  n.external('999');assert.equal(updateIntelligenceMetricText(n,0),true);assert.equal(n.textContent,'0');
  assert.equal(updateIntelligenceMetricText(n,NaN),true);assert.equal(n.textContent,'Not available');
  assert.equal(updateIntelligenceMetricText(n,-1),false);assert.equal(n.writes,3);
});

test('ordinary launcher still samples every 15 seconds and keeps the aria-live summary and workspace wiring',()=>{
  const source=readFileSync(new URL('./unifiedIntelligenceDashboard.mjs',import.meta.url),'utf8');
  assert.match(source,/const UPDATE_INTERVAL_MS = 15_000/);
  assert.match(source,/interval=setInterval\(tick, UPDATE_INTERVAL_MS\)/);
  assert.match(source,/const metrics = await collectUnifiedIntelligenceMetrics\(\)/);
  assert.match(source,/body\.setAttribute\('aria-live','polite'\)/);
  assert.match(source,/renderIntelligenceSummary\(dashboard,metrics\)/);
  assert.match(source,/if\(node\)updateIntelligenceMetricText\(node,val\)/);
});

test('unavailable local storage is not a known-zero browser metric',()=>{
  const node=tile();
  renderIntelligenceSummary(node,{learning:null,memory:null});
  assert.match(node.innerHTML,/Browser learning patterns<\/span><strong>Not available/);
  assert.match(node.innerHTML,/Browser remembered sessions<\/span><strong>Not available/);
  assert.match(node.innerHTML,/Project knowledge sharing<\/span><strong>Awaiting data/);
  renderIntelligenceSummary(node,known(0,0));
  assert.match(node.innerHTML,/Browser learning patterns<\/span><strong>0/);
  assert.match(node.innerHTML,/Browser remembered sessions<\/span><strong>0/);
  const source=readFileSync(new URL('./unifiedIntelligenceDashboard.mjs',import.meta.url),'utf8');
  assert.match(source,/flywheelLearningEngine\.storageLoadState === 'READABLE'/);
  assert.match(source,/conversationMemory\.storageLoadState === 'READABLE'/);
});
