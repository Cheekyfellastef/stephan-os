import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupDeclaredPublicVideoMetadata as lookup} from '../stephanos-server/services/youtubePublicMetadataLookup.mjs';
const A='abcdefghijk',B='ABCDEFGHIJK',C='12345678901',channelId='UC'+'a'.repeat(22);
const snippet={title:'Original synthetic visual fixture',channelTitle:'Synthetic source',channelId,publishedAt:'2026-12-01T00:00:00Z',description:'Original test metadata only'};
const row=id=>({kind:'youtube#searchResult',id:{kind:'youtube#video',videoId:id},snippet});
const vid=(id,status='public')=>({kind:'youtube#video',id,snippet,status:{privacyStatus:status,uploadStatus:'processed'},contentDetails:{duration:'PT4S',caption:'false'}});
const search=(items,more=false)=>({kind:'youtube#searchListResponse',items,...(more?{nextPageToken:'next'}:{})});
const videos=items=>({kind:'youtube#videoListResponse',items});
const input=(description='original synthetic red blue motion')=>JSON.stringify({requestId:'fixture-1',publicDescription:description,consent:'LOOK_UP_DECLARED_PUBLIC_DESCRIPTION_ONLY'});
const options={providerOutcomeRef:'fixture-receipt-not-authenticated'};
function response(url,body,status=200){const r=new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;}
function fake(bodies){const calls=[];const port=async(url,init)=>{calls.push({url,init});const b=bodies.shift();return typeof b==='function'?b(url,init):response(url,b)};return {port,calls};}
test('bounded two-stage public lookup uses only description and exact returned IDs, no credential or delivery',async()=>{
 const f=fake([search([row(A),row(B)],true),videos([vid(B),vid(A)])]);
 const r=await lookup(input(),{...options,fetchPublicMetadata:f.port});
 assert.equal(r.outcome.state,'CANDIDATE_METADATA_AVAILABLE');assert.equal(r.outcome.searchPageAdditional,true);
 assert.deepEqual(r.outcome.candidates.map(x=>x.videoId),[A,B]);assert.equal(r.outcome.selectedCandidate,null);assert.equal(r.outcome.providerAuthenticated,false);assert.equal(r.outcome.mediaObserved,false);assert.equal(r.outcome.answerVerified,false);
 assert.equal(r.searchPortAttempted,true);assert.equal(r.enrichmentPortAttempted,true);assert.equal(r.publicDescriptionMayHaveReachedPort,true);assert.equal(r.resultDeliveryAttempted,false);
 assert.equal(f.calls.length,2);const [s,v]=f.calls.map(c=>new URL(c.url));assert.equal(s.origin,'https://youtube.googleapis.com');assert.equal(s.pathname,'/youtube/v3/search');
 assert.equal(s.searchParams.get('q'),'original synthetic red blue motion');assert.equal(s.searchParams.get('type'),'video');assert.equal(s.searchParams.get('maxResults'),'12');assert.equal(s.searchParams.has('key'),false);
 assert.equal(v.pathname,'/youtube/v3/videos');assert.equal(v.searchParams.get('id'),A+','+B);assert.equal(v.searchParams.has('q'),false);
 for(const {init} of f.calls){assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');assert.deepEqual(init.headers,{accept:'application/json'});assert.equal(init.body,undefined);}
});
test('missing port and invalid or extra private request fields never invoke global or injected fetch',async()=>{
 const r=await lookup(input(),options);assert.equal(r.outcome.state,'SEARCH_AUTH_REQUIRED');assert.equal(r.searchPortAttempted,false);
 let called=0;const fetchPublicMetadata=()=>{called++;throw Error('unexpected')};
 for(const x of ['{}',JSON.stringify({...JSON.parse(input()),question:'private'}),JSON.stringify({...JSON.parse(input()),consent:false}),input('x'.repeat(513)),input('bad\u0000text')]){
  assert.equal((await lookup(x,{...options,fetchPublicMetadata})).state,'INVALID_LOCAL_LOOKUP_REQUEST');
 }
 assert.equal(called,0);
});
test('zero candidates is only a successful empty page and additional page is incomplete',async()=>{
 for(const [more,state] of [[false,'NO_CANDIDATES_IN_SEARCH_PAGE'],[true,'SEARCH_PAGE_INCOMPLETE']]){
  const f=fake([search([],more)]);const r=await lookup(input(),{...options,fetchPublicMetadata:f.port});
  assert.equal(r.outcome.state,state);assert.equal(r.enrichmentPortAttempted,false);assert.equal(f.calls.length,1);assert.equal(r.outcome.completeProviderSearch,false);
 }
});
test('non-200 auth/quota/service and redirect/different origin are not read or called empty',async()=>{
 for(const [status,expected] of [[401,'SEARCH_AUTH_REQUIRED'],[403,'SEARCH_UNAVAILABLE'],[429,'SEARCH_UNAVAILABLE'],[500,'SEARCH_UNAVAILABLE'],[206,'SEARCH_UNAVAILABLE']]){
  let reads=0;const f=fake([url=>({url,redirected:false,status,get body(){reads++;throw Error('body');}})]);const r=await lookup(input(),{...options,fetchPublicMetadata:f.port});
  assert.equal(r.outcome.state,expected);assert.equal(reads,0);assert.equal(f.calls.length,1);
 }
 for(const [redirected,different] of [[true,false],[false,true]]){
  const f=fake([url=>({url:different?'https://example.invalid/':url,redirected,status:200,get body(){throw Error('body');}})]);
  assert.equal((await lookup(input(),{...options,fetchPublicMetadata:f.port})).outcome.state,'SEARCH_UNAVAILABLE');
 }
});
test('invalid search IDs, duplicates, too many and duplicate JSON keys do not enrich',async()=>{
 const fixtures=[search([row(A),row(A)]),search([row('x')]),search(Array.from({length:13},(_,i)=>row(String(i).padStart(11,'0')))),
 '{"kind":"youtube#searchListResponse","items":[],"it\\u0065ms":[]}'];
 for(const body of fixtures){const f=fake([body]);const r=await lookup(input(),{...options,fetchPublicMetadata:f.port});assert.equal(r.outcome.state,'PROVIDER_OUTCOME_MALFORMED');assert.equal(f.calls.length,1);}
});
test('enrichment private/unlisted, omitted, extra and mismatched rows preserve fail-closed distinctions',async()=>{
 for(const status of ['private','unlisted']){
  const f=fake([search([row(A)]),videos([vid(A,status)])]);const r=await lookup(input(),{...options,fetchPublicMetadata:f.port});
  assert.equal(r.outcome.state,'CANDIDATE_METADATA_INCOMPLETE');assert.equal(r.outcome.candidates[0].title,'');assert.equal(r.outcome.candidates[0].watchUrl,null);
 }
 for(const [rows,state] of [[[],'CANDIDATE_METADATA_INCOMPLETE'],[[vid(B)],'PROVIDER_OUTCOME_MALFORMED'],[[vid(A),vid(A)],'PROVIDER_OUTCOME_MALFORMED'],[[{...vid(A),snippet:{...snippet,title:'different'}}],'CANDIDATE_METADATA_INCOMPLETE']]){
  const f=fake([search([row(A)]),videos(rows)]);assert.equal((await lookup(input(),{...options,fetchPublicMetadata:f.port})).outcome.state,state);
 }
 const f=fake([search([row(A)]),url=>response(url,'{}',429)]);assert.equal((await lookup(input(),{...options,fetchPublicMetadata:f.port})).outcome.state,'ENRICHMENT_UNAVAILABLE');
});
test('oversize UTF-8 bytes, invalid encoding and deeply nested JSON hold',async()=>{
 for(const body of ['x'.repeat(120001),'{"kind":"youtube#searchListResponse","items":[],"x":'+ '['.repeat(41)+'0'+']'.repeat(41)+'}']){
  const f=fake([body]);assert.equal((await lookup(input(),{...options,fetchPublicMetadata:f.port})).outcome.state,'PROVIDER_OUTCOME_MALFORMED');
 }
 const f=fake([url=>{const r=new Response(Uint8Array.of(0xff),{headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;}]);
 assert.equal((await lookup(input(),{...options,fetchPublicMetadata:f.port})).outcome.state,'PROVIDER_OUTCOME_MALFORMED');
});
test('hung port and hung body are bounded and aborted without enrichment',async()=>{
 for(const hangBody of [false,true]){
  let signal,calls=0;
  const fetchPublicMetadata=(url,init)=>{signal=init.signal;calls++;if(!hangBody)return new Promise(()=>{});
   const r=new Response(new ReadableStream({pull(){return new Promise(()=>{});}}),{headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;};
  const r=await lookup(input(),{...options,fetchPublicMetadata,timeoutMs:10});
  assert.equal(r.outcome.state,'SEARCH_UNAVAILABLE');assert.equal(signal.aborted,true);assert.equal(calls,1);assert.equal(r.enrichmentPortAttempted,false);
 }
});
