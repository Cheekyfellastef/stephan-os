import test from 'node:test';
import assert from 'node:assert/strict';
import {rankClipEvidenceWindows as rank} from '../apps/youtube-discovery/clip-evidence-search.mjs';
const row=(id='AAAAAAAAAAA',changes={})=>({videoId:id,watchUrl:'https://www.youtube.com/watch?v='+id,title:'Mira and Tomas technical tour',channel:'North Publisher',sourceKind:'AUTHORIZED_PUBLIC_METADATA',durationMs:120000,evidenceId:'chapter-2',evidenceKind:'PUBLIC_CHAPTER_DECLARATION',startMs:12345,endMs:17000,label:'Working avatar animation loop',...changes});
const json=(...rows)=>JSON.stringify(rows);
test('exact candidate and declared clip interval, no media or answer proof',()=>{
 const x=rank('Mira working animation loop',json(row()));assert.equal(x.state,'UNIQUE_CANDIDATE_UNVERIFIED');
 assert.deepEqual([x.selected.videoId,x.selected.startMs,x.selected.endMs,x.selected.timestampUrl],['AAAAAAAAAAA',12345,17000,'https://www.youtube.com/watch?v=AAAAAAAAAAA&t=12s']);
 assert.equal(x.selected.evidenceState,'DECLARED_NOT_OBSERVED');assert.ok(Object.isFrozen(x.selected.evidenceTerms));
 for(const k of ['fullSearchCoverage','providerAuthenticated','mediaObserved','captionAccessVerified','answerProven','authorityGranted'])assert.equal(x[k],false);
});
test('same lexical score between videos or within same video is ambiguous in either order',()=>{
 const a=row(),b=row('BBBBBBBBBBB'),c=row('AAAAAAAAAAA',{evidenceId:'chapter-3',startMs:20000,endMs:22000});
 for(const pair of [[a,b],[a,c]])for(const rows of [pair,pair.slice().reverse()]){
  const x=rank('working animation',json(...rows));assert.equal(x.state,'AMBIGUOUS_HOLD');assert.equal(x.selected,null);assert.equal(x.ranked.length,2);
 }
});
test('headline alone and no evidence never locate a clip',()=>{
 assert.equal(rank('Mira Tomas',json(row())).state,'NO_MATCH_IN_SUPPLIED_EVIDENCE');
 assert.equal(rank('unknown animation',json(row())).state,'NO_MATCH_IN_SUPPLIED_EVIDENCE');
 assert.equal(rank('working animation',json()).state,'NO_MATCH_IN_SUPPLIED_EVIDENCE');
});
test('stronger actual label terms outrank title-only context without claiming coverage',()=>{
 const a=row(),b=row('BBBBBBBBBBB',{title:'Mira working tour',label:'avatar animation'});
 const x=rank('Mira working animation',json(b,a));assert.equal(x.state,'AMBIGUOUS_HOLD');assert.equal(x.selected,null);assert.equal(x.ranked[0].videoId,a.videoId);assert.equal(x.ranked.length,2);
});
test('exact duplicate rows collapse but conflicting evidence or video identity holds',()=>{
 const a=row();assert.equal(rank('working animation',json(a,a)).ranked.length,1);
 for(const b of [{...a,endMs:17001},{...a,label:'different'},{...a,evidenceId:'chapter-3',channel:'Other'}])assert.equal(rank('working animation',json(a,b,row('BBBBBBBBBBB'))).state,'IDENTITY_CONFLICT_HOLD');
});
test('canonical exact video URL and bounded complete interval required',()=>{
 const a=row();
 for(const b of [{...a,videoId:'AAAAAAAAAAA\n'},{...a,watchUrl:'https://evil.invalid/?v='+a.videoId},{...a,watchUrl:a.watchUrl+'&t=10s'},{...a,endMs:a.startMs},{...a,startMs:-1},{...a,endMs:120001},{...a,startMs:1.5},{...a,durationMs:0},{...a,durationMs:'120000'},{...a,endMs:null},{...a,durationMs:86400001}])assert.equal(rank('working animation',json(b)).state,'INVALID_INPUT');
});
test('only declared public chapter or creator-caption windows; never self-attested observation',()=>{
 const a=row();
 for(const b of [{...a,sourceKind:'PRIVATE'},{...a,evidenceKind:'OBSERVED_PLAYER_WINDOW'},{...a,observed:true},{...a,evidenceId:'x\n'}])assert.equal(rank('working animation',json(b)).state,'INVALID_INPUT');
 const c=rank('working animation',json({...a,evidenceKind:'CREATOR_CAPTION_DECLARATION'}));assert.equal(c.selected.evidenceState,'DECLARED_NOT_OBSERVED');assert.equal(c.captionAccessVerified,false);
});
test('primitive canonical packets, no getters/coercion, malformed UTF16 and bounds hold',()=>{
 let hits=0;const obj={toString(){hits++;return 'working animation'}};
 assert.equal(rank(obj,json(row())).state,'INVALID_INPUT');assert.equal(rank('working animation',obj).state,'INVALID_INPUT');assert.equal(hits,0);
 const a=row();for(const s of ['[',JSON.stringify([a],null,2),json(a).replace('"videoId":"AAAAAAAAAAA"','"videoId":"BBBBBBBBBBB","videoId":"AAAAAAAAAAA"'),json({...a,label:'bad'+String.fromCharCode(0xd800)}),json(...Array(101).fill(a))])assert.equal(rank('working animation',s).state,'INVALID_INPUT');
 assert.equal(rank('bad'+String.fromCharCode(0xdc00),json(a)).state,'INVALID_INPUT');
});
test('no substring match, normalization exact and finite deterministic candidate list',()=>{
 const a=row('AAAAAAAAAAA',{label:'Café animation'});assert.equal(rank('cafe\u0301 animation',json(a)).state,'UNIQUE_CANDIDATE_UNVERIFIED');assert.equal(rank('anim',json(a)).state,'NO_MATCH_IN_SUPPLIED_EVIDENCE');
 const rows=Array.from({length:20},(_,i)=>row('v'+String(i).padStart(10,'0')));
 const x=rank('working animation',json(...rows.reverse()));assert.equal(x.state,'AMBIGUOUS_HOLD');assert.equal(x.ranked.length,10);assert.equal(x.selected,null);
});
test('deeply nested bounded JSON is typed invalid before canonical serialization',()=>{
 const depth=10000, nested='['.repeat(depth)+'0'+']'.repeat(depth);
 const packet=json(row());
 const deepLabel=packet.replace('"Working avatar animation loop"',nested);
 const malformed=[nested,deepLabel,'[{"extra":'+nested+'}]'];
 for(const wire of malformed){
  assert.ok(wire.length<262144);
  const x=rank('working animation',wire);
  assert.equal(x.state,'INVALID_INPUT');assert.equal(x.selected,null);assert.deepEqual(x.ranked,[]);
 }
 assert.equal(rank('working animation',packet).state,'UNIQUE_CANDIDATE_UNVERIFIED');
 assert.equal(rank('working animation',packet.replace('"videoId":"AAAAAAAAAAA"','"videoId":"BBBBBBBBBBB","videoId":"AAAAAAAAAAA"')).state,'INVALID_INPUT');
});
