import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { compareNativeReleasePlanEvidenceV1 as compare } from './reviewer-native-plan-evidence-v1.mjs';

// Test-only independent extraction of the incumbent fixed roster. No native
// plan, package, credentials or live service are read.
const source=readFileSync(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url),'utf8');
const modules=[...source.split('static readonly string[] Modules = {')[1].split('};')[0].matchAll(/@"([^"]+)"/g)].map(m=>m[1]);
const inputs=[...source.split('static readonly string[] Inputs = {')[1].split('};')[0].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
const h=x=>createHash('sha256').update(x).digest('hex');
const make=(mode='COUNTERSIGN')=>{
  const observation={machine:'FIXTURE-NOT-BATTLE-BRIDGE',head:'a'.repeat(40),
    expiry:'1900000300',now:1900000000,git:h('fixture git'),
    moduleDigests:modules.map(p=>h('fixture module '+p)),
    inputDigests:inputs.slice(0,mode==='PROVISION'?1:inputs.length).map((p,i)=>h(i?'fixture input '+p:mode))};
  const raw=Buffer.from(['Stephanos.FirstReleaseSigner.v1','Cheekyfellastef/stephan-os',
    observation.machine,mode,observation.head,observation.expiry,
    'C:\\Program Files\\Git\\cmd\\git.exe '+observation.git,
    ...modules.map((p,i)=>p+' '+observation.moduleDigests[i]),
    ...inputs.slice(0,observation.inputDigests.length).map((p,i)=>p+' '+observation.inputDigests[i]),''].join('\n'));
  return {raw,mode,observation};
};
const same=({raw,mode,observation})=>compare(raw,mode,observation);
const change=(f,a,b)=>{f.raw=Buffer.from(f.raw.toString().replace(a,b));};
const controls=[
  ['short',f=>{f.raw=Buffer.from(f.raw.toString().split('\n').slice(0,6).join('\n')+'\n');}],
  ['missing module',f=>change(f,modules[4]+' '+f.observation.moduleDigests[4]+'\n','')],
  ['duplicate module',f=>{const x=modules[0]+' '+f.observation.moduleDigests[0]+'\n';change(f,x,x+x);}],
  ['unknown suffix',f=>{f.raw=Buffer.concat([f.raw,Buffer.from('foreign '+h('bad')+'\n')]);}],
  ['module digest',f=>change(f,f.observation.moduleDigests[4],h('bad'))],
  ['input digest',f=>change(f,f.observation.inputDigests[8],h('bad'))],
  ['missing authority signature',f=>change(f,'authority.sig '+f.observation.inputDigests[8]+'\n','')],
  ['cross mode',f=>{f.mode='PROVISION';}],
  ['expired',f=>{f.observation.now=+f.observation.expiry;}],
  ['future beyond max window',f=>{f.observation.now=+f.observation.expiry-3601;}],
  ['wrong head',f=>{f.observation.head='b'.repeat(40);}],
  ['wrong machine',f=>{f.observation.machine='OTHER-FIXTURE';}],
  ['wrong Git exe digest',f=>{f.observation.git=h('other git');}],
  ['wrong Git executable path',f=>change(f,'C:\\Program Files\\Git\\cmd\\git.exe','C:\\elsewhere\\git.exe')],
  ['CRLF',f=>{f.raw=Buffer.from(f.raw.toString().replaceAll('\n','\r\n'));}],
  ['missing LF',f=>{f.raw=f.raw.subarray(0,-1);}],
  ['foreign mode',f=>{f.mode='INSTALL';}],
  ['extra provision inputs',f=>{f.mode='PROVISION';change(f,'\nCOUNTERSIGN\n','\nPROVISION\n');}],
  ['missing modules',f=>{f.observation.moduleDigests.pop();}],
  ['invalid digest',f=>{f.observation.moduleDigests[0]='G'.repeat(64);}],
  ['empty',f=>{f.raw=Buffer.alloc(0);}],
  ['digest LF paired',f=>{const x=f.observation.moduleDigests[0];f.observation.moduleDigests[0]=x.slice(0,-1)+'\n';change(f,x,f.observation.moduleDigests[0]);}],
  ['head LF paired',f=>{const x=f.observation.head;f.observation.head=x.slice(0,-1)+'\n';change(f,x,f.observation.head);}],
  ['expiry LF paired',f=>{const x=f.observation.expiry;f.observation.expiry=x.slice(0,-1)+'\n';change(f,x,f.observation.expiry);}],
  ['machine line injection paired',f=>{const x=f.observation.machine;f.observation.machine=x+'\nCOUNTERSIGN';change(f,x,f.observation.machine);}],
  ['mode hash counter uses provision',f=>{const x=f.observation.inputDigests[0];f.observation.inputDigests[0]=h('PROVISION');change(f,x,f.observation.inputDigests[0]);}],
  ['invalid UTF8 bytes',f=>{f.raw=Buffer.concat([Buffer.from([0xff]),f.raw]);}],
  ['oversize raw bytes',f=>{f.raw=Buffer.alloc(16385);}],
  ['extra observation field',f=>{f.observation.authority=true;}],
  ['bad now',f=>{f.observation.now=NaN;}],
  ['unpaired surrogate',f=>{f.observation.machine='\ud800';}],
  ['array extra key',f=>{f.observation.inputDigests.extra=true;}],
];
test('incumbent 29 fixed modules and nine exact inputs remain structural-only',()=>{
  assert.equal(modules.length,29);assert.equal(new Set(modules).size,29);
  assert.equal(inputs.length,9);assert.equal(new Set(inputs).size,9);
  assert.equal(modules[0],'service.exe');assert.equal(inputs[0],'mode.txt');
  assert.equal(inputs.at(-1),'authority.sig');
  assert.match(source,/static readonly string ReleaseProfileKind = "HUMAN_V1";/);
});
test('exact full PROVISION and COUNTERSIGN plans match independently observed fixed bytes',()=>{
  assert.equal(same(make('PROVISION')),true);assert.equal(same(make()),true);
  const f=make('PROVISION');const x=f.observation.inputDigests[0];
  f.observation.inputDigests[0]=h('COUNTERSIGN');
  change(f,x,f.observation.inputDigests[0]);assert.equal(same(f),false);
});
for(const [name,mutate] of controls)test('rejects '+name,()=>{const f=make();mutate(f);assert.equal(same(f),false);});
test('rejects non-buffer, proxy and shared backing without invoking caller hooks',()=>{
  let calls=0;const f=make();
  const trap={get(){calls++;throw Error('executed');},getPrototypeOf(){calls++;throw Error('executed');},ownKeys(){calls++;throw Error('executed');}};
  assert.equal(compare(f.raw.toString(),f.mode,f.observation),false);
  assert.equal(compare(new Proxy(f.raw,trap),f.mode,f.observation),false);
  assert.equal(compare(f.raw,f.mode,new Proxy(f.observation,trap)),false);
  assert.equal(compare(f.raw,f.mode,{...f.observation,moduleDigests:new Proxy(f.observation.moduleDigests,trap)}),false);
  const shared=Buffer.from(new SharedArrayBuffer(f.raw.length));f.raw.copy(shared);
  assert.equal(compare(shared,f.mode,f.observation),false);assert.equal(calls,0);
});
test('rejects accessor and sparse observation data without executing any getter',()=>{
  let calls=0;const f=make(),get=()=>{calls++;throw Error('executed');};
  Object.defineProperty(f.observation,'machine',{get});
  assert.equal(same(f),false);
  const g=make();Object.defineProperty(g.observation.moduleDigests,0,{get});
  assert.equal(same(g),false);
  const z=make();delete z.observation.inputDigests[0];assert.equal(same(z),false);
  assert.equal(calls,0);
});
