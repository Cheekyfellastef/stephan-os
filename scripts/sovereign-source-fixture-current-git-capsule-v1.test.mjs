import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {
  CURRENT_SOURCE_CAPSULE_LIMITS_V1 as limits,
  parseCurrentSourceListingV1,
  verifyCurrentSourceCapsuleV1,
  buildCurrentSourceLooseObjectsV1,
} from './sovereign-source-fixture-current-git-capsule-v1.mjs';
const sha=(type,bytes)=>createHash('sha1').update(type+' '+bytes.length+'\0').update(bytes).digest('hex');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const row=(path,bytes=Buffer.from('hello\n'),mode='100644')=>({path,bytes,mode});
function fixture(entries=[row('a.txt')],parent='1'.repeat(40)){
  const root={};
  const records=entries.map(r=>({...r,blob:sha('blob',r.bytes)})).sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
  for(const record of records){let node=root;const parts=record.path.split('/');for(const p of parts.slice(0,-1))node=node[p]??={};node[parts.at(-1)]={record};}
  function tree(node){
    const bytes=Buffer.concat(Object.entries(node).sort(([a,x],[b,y])=>Buffer.compare(Buffer.from(a+(x.record?'':'/')),Buffer.from(b+(y.record?'':'/')))).map(([name,x])=>Buffer.concat([Buffer.from((x.record?x.record.mode:'40000')+' '+name+'\0'),Buffer.from(x.record?x.record.blob:tree(x),'hex')])));
    return sha('tree',bytes);
  }
  const treeSha=tree(root);
  const commitBytes=Buffer.from('tree '+treeSha+'\nparent '+parent+'\nauthor Fixture <fixture@example.invalid> 1 +0000\ncommitter Fixture <fixture@example.invalid> 1 +0000\n\nsource fixture\n');
  return {expectedHead:sha('commit',commitBytes),commitBytes,lsTreeBytes:Buffer.from(records.map(r=>r.mode+' blob '+r.blob+'\t'+r.path+'\0').join('')),members:records.map(r=>({path:r.path,bytes:r.bytes}))};
}
const rejects=(fn,code)=>assert.throws(fn,error=>error?.code==='SOURCE_FIXTURE_CURRENT_GIT_'+code);
const listing=paths=>Buffer.from(paths.map(p=>'100644 blob '+('a'.repeat(40))+'\t'+p+'\0').join(''));

test('exact current commit/tree/blob capsule preserves empty files, executable modes and hidden ordinary source paths',()=>{
  assert.equal(sha('blob',Buffer.alloc(0)),'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(sha('blob',Buffer.from('hello\n')),'ce013625030ba8dba906f756967f9e9ca394464a');
  const input=fixture([row('.gitkeep',Buffer.alloc(0)),row('.github/workflow.yml'),row('lib/a.txt'),row('lib/b.sh',Buffer.from('#!/bin/sh\n'),'100755')]);
  const verified=verifyCurrentSourceCapsuleV1(input);
  assert.equal(verified.head,input.expectedHead);assert.equal(verified.files.length,4);
  assert.equal(verified.files.find(r=>r.path==='.gitkeep').bytes,0);assert.equal(verified.files.at(-1).mode,'100755');
  assert.equal(verified.sourceOnly,true);assert.equal(verified.runtimeQualificationGranted,false);assert.equal(verified.qualification,'UNQUALIFIED');
  const objects=buildCurrentSourceLooseObjectsV1(verified);
  assert.equal(objects.length,verified.objectCount);
  assert.equal(objects.filter(o=>o.type==='commit').length,1);
  assert.ok(!objects.some(o=>o.sha==='1'.repeat(40)));
  assert.equal(objects.filter(o=>o.type==='blob').length,3);
  for(const object of objects){
    assert.equal(createHash('sha1').update(object.rawBytes).digest('hex'),object.sha);
    assert.deepEqual(inflateSync(object.compressedBytes),object.rawBytes);
  }
  assert.equal(verified.rawObjectBytes,objects.reduce((n,o)=>n+o.rawBytes.length,0));
  assert.equal(verified.compressedObjectBytes,objects.reduce((n,o)=>n+o.compressedBytes.length,0));
  assert.equal(verified.sourceBytes,input.members.reduce((n,m)=>n+m.bytes.length,0));
});

test('member ordering cannot change the exact current capsule and file digests remain SHA256 bound',()=>{
  const input=fixture([row('a.txt'),row('folder/z.txt',Buffer.from('other'))]);
  const a=verifyCurrentSourceCapsuleV1(input);
  const b=verifyCurrentSourceCapsuleV1({...input,members:[...input.members].reverse()});
  assert.deepEqual(a,b);
  assert.deepEqual(buildCurrentSourceLooseObjectsV1(a),buildCurrentSourceLooseObjectsV1(b));
  assert.equal(a.files[0].sha256,digest(input.members[0].bytes));
});

test('verified tokens retain private copies and loose objects are fresh copies, never caller-authored grants',()=>{
  const input=fixture(),verified=verifyCurrentSourceCapsuleV1(input);
  assert.ok(Object.isFrozen(verified));assert.ok(Object.isFrozen(verified.files));assert.ok(Object.isFrozen(verified.files[0]));
  const first=buildCurrentSourceLooseObjectsV1(verified);
  input.commitBytes.fill(0);input.lsTreeBytes.fill(0);input.members[0].bytes.fill(0);
  first[0].rawBytes.fill(0);first[0].compressedBytes.fill(0);
  const again=buildCurrentSourceLooseObjectsV1(verified);
  assert.notDeepEqual(again[0].rawBytes,first[0].rawBytes);
  assert.equal(createHash('sha1').update(again[0].rawBytes).digest('hex'),again[0].sha);
  rejects(()=>buildCurrentSourceLooseObjectsV1({...verified}),'UNVERIFIED_INPUT');
  rejects(()=>buildCurrentSourceLooseObjectsV1(Object.freeze({sourceOnly:true})),'UNVERIFIED_INPUT');
  assert.throws(()=>{verified.head='f'.repeat(40);},TypeError);
});

for(const [name,change,code] of [
  ['unexpected input key',r=>({...r,command:'unadmitted'}),'INPUT_SHAPE'],
  ['head shape',r=>({...r,expectedHead:'main'}),'HEAD_SHAPE'],
  ['changed actual commit',r=>({...r,commitBytes:Buffer.concat([r.commitBytes,Buffer.from('x')])}),'COMMIT_SHA'],
  ['changed member bytes',r=>({...r,members:[{path:'a.txt',bytes:Buffer.from('changed')}]}),'BLOB_SHA'],
  ['missing member',r=>({...r,members:[]}),'MEMBER_COUNT'],
  ['foreign member path',r=>({...r,members:[{path:'other',bytes:r.members[0].bytes}]}),'MEMBER_IDENTITY'],
  ['source file bound',r=>({...r,members:[{path:'a.txt',bytes:Buffer.alloc(limits.sourceFileBytes+1)}]}),'SOURCE_FILE_BOUND'],
  ['nonbuffer member',r=>({...r,members:[{path:'a.txt',bytes:new Uint8Array(1)}]}),'SOURCE_FILE_BOUND'],
]){
  test(name+' refuses before any object materialization',()=>rejects(()=>verifyCurrentSourceCapsuleV1(change(fixture())),code));
}

test('actual tree and even a commit with a matching SHA cannot substitute another current listing',()=>{
  const input=fixture(),other=fixture([row('b.txt')]);
  rejects(()=>verifyCurrentSourceCapsuleV1({...input,lsTreeBytes:other.lsTreeBytes,members:other.members}),'TREE_SHA');
  const commit=Buffer.from('tree '+'a'.repeat(40)+'\ntree '+'b'.repeat(40)+'\n\nfixture\n');
  rejects(()=>verifyCurrentSourceCapsuleV1({...input,commitBytes:commit,expectedHead:sha('commit',commit)}),'COMMIT_SHAPE');
});

for(const name of ['../a','/a','a//b','a/../b','a/./b','a\\b','C:/a','a:stream','a.','a ',' a','CON','aux.txt','x/LPT1.txt','COM\u00b9.txt','CONIN$','NUL.tar','CON .txt','COM0.log','CLOCK$','.git','x/.Git/config','GIT~1','x\u0001y','x\ty','x\uFEFFy']){
  test('Windows alias/path refusal '+JSON.stringify(name),()=>assert.throws(()=>parseCurrentSourceListingV1(listing([name])),/^Error: SOURCE_FIXTURE_CURRENT_GIT_/));
}

test('case aliases, duplicate paths and both directions of file-directory collision refuse',()=>{
  for(const paths of [['A/a','a/b'],['a','a'],['a','a/b'],['a/b','a'],['caf\u00e9.txt','CAF\u00c9.txt']]){
    assert.throws(()=>parseCurrentSourceListingV1(listing(paths)),/^Error: SOURCE_FIXTURE_CURRENT_GIT_/);
  }
  assert.equal(parseCurrentSourceListingV1(listing(['caf\u00e9.txt'])).fileCount,1);
  assert.throws(()=>parseCurrentSourceListingV1(listing(['cafe\u0301.txt'])),/^Error: SOURCE_FIXTURE_CURRENT_GIT_/);
});

test('listing requires exact bounded NUL framing, UTF8, blob modes and canonical Git order',()=>{
  const ordinary=listing(['a']);
  rejects(()=>parseCurrentSourceListingV1(ordinary.subarray(0,-1)),'LISTING_SHAPE');
  rejects(()=>parseCurrentSourceListingV1(Buffer.alloc(0)),'LISTING_SHAPE');
  rejects(()=>parseCurrentSourceListingV1(Buffer.concat([Buffer.from([0xff]),ordinary])),'UTF8_UNPROVEN');
  rejects(()=>parseCurrentSourceListingV1(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),ordinary])),'LISTING_RECORD');
  rejects(()=>parseCurrentSourceListingV1(Buffer.alloc(limits.listingBytes+1)),'LISTING_BOUND');
  for(const prefix of ['120000 blob ','160000 commit ','040000 tree ','100644 tree ']){
    rejects(()=>parseCurrentSourceListingV1(Buffer.from(prefix+'a'.repeat(40)+'\tx\0')),'LISTING_RECORD');
  }
  rejects(()=>parseCurrentSourceListingV1(listing(['z','a'])),'LISTING_ORDER');
  rejects(()=>parseCurrentSourceListingV1(listing([Array(34).fill('a').join('/')])),'PATH_DEPTH');
  rejects(()=>parseCurrentSourceListingV1(listing(['a'.repeat(limits.pathBytes+1)])),'PATH_UNPROVEN');
});

test('listing count accepts the exact finite source bound and rejects one extra',()=>{
  const names=Array.from({length:limits.sourceFiles},(_,i)=>'p'+String(i).padStart(5,'0'));
  assert.equal(parseCurrentSourceListingV1(listing(names)).fileCount,limits.sourceFiles);
  rejects(()=>parseCurrentSourceListingV1(listing([...names,'z'])),'SOURCE_COUNT');
});

test('duplicate members cannot borrow a complete listing',()=>{
  const input=fixture([row('a'),row('b')]);
  rejects(()=>verifyCurrentSourceCapsuleV1({...input,members:[input.members[0],input.members[0]]}),'MEMBER_IDENTITY');
});

test('minimal reconstructed object inventory has its own finite bound despite a valid source-file count',()=>{
  const entries=Array.from({length:8192},(_,i)=>row('d'+String(i).padStart(5,'0')+'/x/f'+String(i).padStart(5,'0'),Buffer.alloc(0)));
  rejects(()=>verifyCurrentSourceCapsuleV1(fixture(entries)),'OBJECT_COUNT');
});

test('combined source plus raw-object budget refuses a real aggregate that individually fits source bounds',()=>{
  const entries=Array.from({length:33},(_,i)=>{const bytes=Buffer.alloc(limits.sourceFileBytes,i);return row('f'+String(i).padStart(2,'0'),bytes);});
  rejects(()=>verifyCurrentSourceCapsuleV1(fixture(entries)),'RAW_OBJECT_TOTAL_BOUND');
});

test('input records reject getters and symbol fields instead of evaluating admission-shaped payloads',()=>{
  const input=fixture();let getterRan=false;
  const accessor={...input};Object.defineProperty(accessor,'members',{enumerable:true,get(){getterRan=true;return input.members;}});
  rejects(()=>verifyCurrentSourceCapsuleV1(accessor),'INPUT_SHAPE');assert.equal(getterRan,false);
  rejects(()=>verifyCurrentSourceCapsuleV1({...input,[Symbol('extra')]:true}),'INPUT_SHAPE');
  assert.ok(Object.isFrozen(limits));
});

