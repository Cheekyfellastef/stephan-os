import test from 'node:test';import assert from 'node:assert/strict';
import { normalizeOfficialVideoMetadata } from '../apps/youtube-discovery/official-video-metadata-response.mjs';
const a='I9hw9XcuO7I',b='BbBQmkohEBo',c='KTbdk0gGHvw',channel='UC'+'a'.repeat(22);
const snippet=(title='Synthetic title',extras={})=>({title,channelTitle:'Synthetic channel',channelId:channel,publishedAt:'2026-01-01T00:00:00Z',description:'Synthetic metadata only.\nNo transcript.',...extras});
const sr=(id,title)=>({kind:'youtube#searchResult',id:{kind:'youtube#video',videoId:id},snippet:snippet(title)});
const vr=(id,title,details={},status={})=>({kind:'youtube#video',id,snippet:snippet(title),status:{privacyStatus:'public',uploadStatus:'processed',...status},contentDetails:{duration:'PT1H16M',caption:'true',...details}});
const search=(items=[],extras={})=>({state:'SUCCESS',response:{kind:'youtube#searchListResponse',items,...extras}});
const enrichment=(items=[],extras={})=>({state:'SUCCESS',response:{kind:'youtube#videoListResponse',items,...extras}});
const stage=state=>({state,response:null});
const norm=(s,e=stage('NOT_REQUESTED'))=>normalizeOfficialVideoMetadata(JSON.stringify({search:s,enrichment:e}));
test('missing auth, unavailable, not requested and exact successful empty stay distinct',()=>{
 assert.equal(norm(stage('MISSING_AUTH')).state,'SEARCH_AUTH_REQUIRED');
 assert.equal(norm(stage('UNAVAILABLE')).state,'SEARCH_UNAVAILABLE');
 assert.equal(norm(stage('NOT_REQUESTED')).state,'SEARCH_NOT_REQUESTED');
 assert.equal(norm(search()).state,'NO_CANDIDATES_IN_SEARCH_PAGE');
 assert.equal(norm(search([],{nextPageToken:'next'})).state,'SEARCH_PAGE_INCOMPLETE');
 assert.equal(norm(stage('MISSING_AUTH'),enrichment()).state,'MALFORMED_RESPONSE');
});
test('enrichment failure retains exact search rows without fabricated metadata or selection',()=>{
 for(const state of ['MISSING_AUTH','UNAVAILABLE','NOT_REQUESTED']){
  const x=norm(search([sr(a,'Synthetic target')]),stage(state));
  assert.equal(x.state,'ENRICHMENT_'+(state==='MISSING_AUTH'?'AUTH_REQUIRED':state));
  assert.equal(x.candidates[0].videoId,a);assert.equal(x.candidates[0].durationSeconds,null);
  assert.equal(x.candidates[0].metadataState,'SEARCH_ONLY');assert.equal(x.requiresExplicitSelection,true);
 }
});
test('exact enrichment binds by ID not array order and retains three ambiguous alternatives',()=>{
 const x=norm(search([sr(b,'Synthetic alternate'),sr(c,'Synthetic clip'),sr(a,'Synthetic target')],{nextPageToken:'more'}),
 enrichment([vr(a,'Synthetic target'),vr(c,'Synthetic clip',{duration:'PT2M'}),vr(b,'Synthetic alternate',{duration:'PT1H19M36S'})]));
 assert.equal(x.state,'CANDIDATE_METADATA_AVAILABLE');assert.deepEqual(x.candidates.map(v=>v.videoId),[b,c,a]);
 assert.deepEqual(x.candidates.map(v=>v.durationSeconds),[4776,120,4560]);
 assert.equal(x.candidates[2].publishedAt,'2026-01-01T00:00:00.000Z');assert.equal(x.candidates[2].watchUrl,'https://www.youtube.com/watch?v='+a);
 assert.equal(x.searchPageAdditional,true);assert.equal(x.completeProviderSearch,false);assert.equal(x.requiresExplicitSelection,true);
 for(const k of ['providerAuthenticated','roleVerified','captionAccessVerified','transcriptInspected','answerVerified','authorityGranted','transmitted','persisted'])assert.equal(x[k],false);
});
test('target caption absence and missing enrichment never substitute another recording',()=>{
 const x=norm(search([sr(a,'Synthetic target'),sr(b,'Synthetic alternate')]),enrichment([vr(a,'Synthetic target',{caption:'false'}),vr(b,'Synthetic alternate')]));
 assert.equal(x.candidates[0].videoId,a);assert.equal(x.candidates[0].captionMetadata,'DECLARED_ABSENT');
 assert.equal(x.candidates[1].captionMetadata,'DECLARED_PRESENT');assert.equal(x.captionAccessVerified,false);assert.equal(x.answerVerified,false);
 const y=norm(search([sr(a,'Synthetic target'),sr(b,'Synthetic alternate')]),enrichment([vr(b,'Synthetic alternate')]));
 assert.equal(y.state,'CANDIDATE_METADATA_INCOMPLETE');assert.equal(y.candidates[0].videoId,a);assert.equal(y.candidates[0].metadataState,'ENRICHMENT_MISSING');
});
test('conflicting exact ID metadata stays visible but unqualified; public unavailable never claim playback',()=>{
 const x=norm(search([sr(a,'Synthetic target'),sr(b,'Synthetic alternate')]),enrichment([vr(a,'Conflicting title'),vr(b,'Synthetic alternate',{}, {privacyStatus:'private'})]));
 assert.equal(x.state,'CANDIDATE_METADATA_INCOMPLETE');assert.equal(x.candidates[0].metadataState,'SEARCH_ENRICHMENT_CONFLICT');
 assert.equal(x.candidates[0].durationSeconds,null);assert.equal(x.candidates[1].availability,'UNAVAILABLE_FOR_PUBLIC_DISCOVERY');
 assert.equal(x.candidates[1].playbackVerified,false);
});
test('malformed identity, duplicate IDs, foreign enrichment and invalid official fields hold',()=>{
 for(const bad of [
  norm(search([sr(a,'A'),sr(a,'A')])),norm(search([{...sr(a,'A'),id:{kind:'youtube#channel',videoId:a}}])),
  norm(search([sr(a,'A')]),enrichment([vr(b,'B')])),norm(search([sr(a,'A')]),enrichment([vr(a,'A'),vr(a,'A')])),
  norm(search([sr(a,'A')]),enrichment([vr(a,'A',{duration:'PT-1S'})])),
  norm(search([sr(a,'A')]),enrichment([vr(a,'A',{caption:true})])),
  norm(search([{...sr(a,'A'),snippet:snippet('A',{publishedAt:'2026-02-31T00:00:00Z'})}])),
  norm(search(Array.from({length:13},(_,i)=>sr('v'+String(i).padStart(10,'0'),'A'))))
 ])assert.equal(bad.state,'MALFORMED_RESPONSE');
});
test('valid day duration, unknown caption and unknown processing remain diagnostic',()=>{
 const v=vr(a,'A',{duration:'P1DT2H3M4S'});delete v.contentDetails.caption;delete v.status.uploadStatus;
 const x=norm(search([sr(a,'A')]),enrichment([v]));assert.equal(x.candidates[0].durationSeconds,93784);
 assert.equal(x.candidates[0].captionMetadata,'UNKNOWN');assert.equal(x.candidates[0].availability,'UNKNOWN');
 assert.equal(x.candidates[0].playbackVerified,false);
});
test('hostile object, duplicate JSON member, extra question and raw error detail do not cross boundary',()=>{
 let calls=0;assert.equal(normalizeOfficialVideoMetadata({toString(){calls++;return '{}'}}).state,'MALFORMED_RESPONSE');assert.equal(calls,0);
 const wire=JSON.stringify({search:search([sr(a,'A')]),enrichment:stage('NOT_REQUESTED')});
 assert.equal(normalizeOfficialVideoMetadata(wire.replace('"state":"SUCCESS"','"state":"MISSING_AUTH","state":"SUCCESS"')).state,'MALFORMED_RESPONSE');
 assert.equal(normalizeOfficialVideoMetadata(JSON.stringify({search:search(),enrichment:stage('NOT_REQUESTED'),question:'private'})).state,'MALFORMED_RESPONSE');
 assert.equal(normalizeOfficialVideoMetadata(JSON.stringify({search:{state:'UNAVAILABLE',response:{message:'private error'}},enrichment:stage('NOT_REQUESTED')})).state,'MALFORMED_RESPONSE');
 assert.equal(JSON.stringify(norm(stage('UNAVAILABLE'))).includes('private'),false);
});

test('well-formed Unicode metadata and bounded excerpt never cut or accept a lone surrogate',()=>{
 const invalid='bad'+String.fromCharCode(0xd800);
 assert.equal(norm(search([{...sr(a,'A'),snippet:snippet(invalid)}])).state,'MALFORMED_RESPONSE');
 assert.equal(norm(search([{...sr(a,'A'),snippet:snippet('A',{description:invalid})}])).state,'MALFORMED_RESPONSE');
 const x=norm(search([{...sr(a,'A'),snippet:snippet('A',{description:'x'.repeat(999)+'😀tail'})}]));
 assert.equal(x.candidates[0].description.length,999);assert.doesNotThrow(()=>encodeURIComponent(x.candidates[0].description));
});

test('contradictory success and official error envelopes never certify results or empty search',()=>{
 for(const error of [{code:403,message:'private synthetic credential issue'},null,{}]){
  for(const x of [
    norm(search([sr(a,'A')],{error})),
    norm(search([],{error})),
    norm(search([sr(a,'A')]),enrichment([vr(a,'A')],{error})),
    norm(search([sr(a,'A')]),enrichment([],{error})),
  ]){
   assert.equal(x.state,'MALFORMED_RESPONSE');assert.deepEqual(x.candidates,[]);
   assert.equal(JSON.stringify(x).includes('private'),false);assert.equal(x.providerAuthenticated,false);
  }
 }
});

test('public-only enrichment never exposes nonpublic, unavailable or unproven metadata',()=>{
 for(const privacy of ['private','unlisted',undefined,'public']){
  const upload=privacy==='public'?'failed':'processed';
  const v=vr(a,'Synthetic original',{duration:'PT2M',caption:'true'},
   {privacyStatus:privacy,uploadStatus:upload});
  if(privacy===undefined)delete v.status.privacyStatus;
  v.snippet.description='SYNTHETIC_NONPUBLIC_ENRICHMENT';
  const searchRow=sr(a,'Synthetic original');
  searchRow.snippet.description='SYNTHETIC_PRIOR_SEARCH_DESCRIPTION';
  for(const other of [[],[sr(b,'Synthetic valid other')]]){
   const x=norm(search([searchRow,...other]),enrichment([v,...(other.length?[vr(b,'Synthetic valid other')]:[])]));
   assert.equal(x.state,'CANDIDATE_METADATA_INCOMPLETE');
   const held=x.candidates[0];
   assert.equal(held.videoId,a);
   assert.equal(held.watchUrl,null);
   assert.equal(held.metadataState,privacy===undefined?'ENRICHMENT_PUBLIC_STATUS_UNKNOWN':'ENRICHMENT_UNAVAILABLE_FOR_PUBLIC_DISCOVERY');
   assert.equal(held.availability,privacy===undefined?'UNKNOWN':'UNAVAILABLE_FOR_PUBLIC_DISCOVERY');
   assert.equal(held.title,'');assert.equal(held.channel,'');assert.equal(held.channelId,'');
   assert.equal(held.publishedAt,null);assert.equal(held.description,'');
   assert.equal(held.durationSeconds,null);assert.equal(held.captionMetadata,'UNKNOWN');
   assert.equal(JSON.stringify(x).includes('SYNTHETIC_NONPUBLIC_ENRICHMENT'),false);
   assert.equal(JSON.stringify(x).includes('SYNTHETIC_PRIOR_SEARCH_DESCRIPTION'),false);
   for(const key of ['providerAuthenticated','captionAccessVerified','transcriptInspected','answerVerified','authorityGranted','transmitted','persisted'])assert.equal(x[key],false);
   if(other.length)assert.equal(x.candidates[1].metadataState,'SEARCH_ENRICHMENT_MATCH');
  }
 }
 const publicMatch=norm(search([sr(a,'Synthetic public')]),enrichment([vr(a,'Synthetic public')]));
 assert.equal(publicMatch.state,'CANDIDATE_METADATA_AVAILABLE');
 assert.equal(publicMatch.candidates[0].watchUrl,'https://www.youtube.com/watch?v='+a);
 assert.equal(publicMatch.candidates[0].captionMetadata,'DECLARED_PRESENT');
 assert.equal(publicMatch.captionAccessVerified,false);
});
