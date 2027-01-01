import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  canonicalPodcastVideoId, preparePodcastTranscript, preparePodcastAnalysisInput,
  retirePodcastTranscriptPreview, MAX_PODCAST_TRANSCRIPT_BYTES, MAX_PODCAST_TRANSCRIPT_CUES,
} from '../apps/youtube-discovery/podcast-transcript.mjs';

const id='DemoVid0001', other='DemoVid0002', url='https://www.youtube.com/watch?v='+id;
const ready=(format,text,lang='en',link=url)=>preparePodcastTranscript(link,format,lang,text,'PREVIEW_SUPPLIED_TRANSCRIPT');
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const prepare=(preview,hash=preview.sourceDigest,videoId=preview.videoId)=>preparePodcastAnalysisInput(preview,videoId,hash,preview.provenanceDigest,'PREPARE_ONE_ANALYSIS_INPUT');

test('strict official video identity is canonical, never follows links or ambiguous query',()=>{
  for(const good of [url,'https://youtube.com/watch?v='+id,'https://m.youtube.com/watch?v='+id+'&t=90','https://youtu.be/'+id+'?si=synthetic']){
    assert.equal(canonicalPodcastVideoId(good),id);
  }
  for(const bad of [
    'http://www.youtube.com/watch?v='+id,'https://youtube.com.evil.example/watch?v='+id,
    'https://evil.example/?v='+id,'https://evil@www.youtube.com/watch?v='+id,
    'https://www.youtube.com@evil.example/watch?v='+id,'https://www.youtube.com:444/watch?v='+id,
    'https://www.youtube.com/watch?v='+id+'&v='+other,'https://youtu.be/'+id+'?v='+other,
    'https://youtu.be/'+id+'/extra','https://www.youtube.com/embed/'+id,
    'https://www.youtube.com/watch?v=short','https://www.youtube.com/watch?v='+id+'#seconds',
    'https://www.youtube.com/a/../watch?v='+id,'https://www.youtube.com/./watch?v='+id,
    'https://www.youtube.com/%2e/watch?v='+id,'https://www.youtube.com/%77atch?v='+id,
    'https://youtu.be/a/../'+id,'https://youtu.be/%2e/'+id,
    'https://www.youtube.com/watch?%76='+id,'https://www.youtube.com/watch?v=%44'+id.slice(1),
    'https://www.youtube.com/watch?v='+id+'&%76='+id,
    'https:\\www.youtube.com\\watch?v='+id,' '+url,undefined,
  ]) assert.equal(canonicalPodcastVideoId(bad),null,bad);
});

test('explicit local preview gives supplied unverified provenance and exact UTF-8 digest, no network or persistence',async()=>{
  const text='\ufeffWEBVTT\r\nKind: captions\r\nLanguage: en\r\n\r\n00:00:01.125 --> 00:00:04.500 align:start position:0%\r\n<v Synthetic speaker>Fictitious observation.\r\n\r\ncue-two\r\n00:03.500 --> 00:05.000\r\nSecond synthetic cue.';
  const held=await preparePodcastTranscript(url,'VTT','en',text,'');
  assert.equal(held.status,'HELD');assert.equal(Object.hasOwn(held,'cues'),false);
  const p=await ready('VTT',text);
  assert.equal(p.status,'LOCAL_PREVIEW_READY');
  assert.equal(p.videoId,id);assert.equal(p.watchUrl,url);
  assert.equal(p.sourceDigest,digest(text));assert.equal(p.sourceByteLength,Buffer.byteLength(text));
  assert.equal(p.provenanceDigest,digest(JSON.stringify(['stephanos.podcast-transcript-preview.v1',id,'VTT','en',digest(text)])));
  assert.equal(p.languageSource,'USER_DECLARED');assert.equal(p.captionMethod,'UNKNOWN');
  assert.equal(p.provenance,'USER_SUPPLIED_TRANSCRIPT_UNVERIFIED');
  assert.equal(p.sourceIdentityAuthenticated,false);assert.equal(p.captionAccuracyVerified,false);
  assert.equal(p.transcriptRetrieved,false);assert.equal(p.networkAccess,false);
  assert.equal(p.transmitted,false);assert.equal(p.persisted,false);
  assert.deepEqual(p.cues,[{startMs:1125,endMs:4500,text:'<v Synthetic speaker>Fictitious observation.'},
    {startMs:3500,endMs:5000,text:'Second synthetic cue.'}]);
  assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.cues)&&Object.isFrozen(p.cues[0]));
});

test('SRT, copied starts-only transcript and plain text never invent timestamps',async()=>{
  const srt=await ready('SRT','1\n00:00:03,000 --> 00:00:04,500\nSynthetic first.\n\n2\n00:00:05,000 --> 00:00:06,001\nSynthetic second.');
  assert.equal(srt.status,'LOCAL_PREVIEW_READY');assert.equal(srt.timestamps,'SUPPLIED_RANGES');
  assert.deepEqual(srt.cues.map(c=>[c.startMs,c.endMs]),[[3000,4500],[5000,6001]]);
  const copied=await ready('YOUTUBE_TIMESTAMPED_TEXT','0:03\nSynthetic speaker.\n1:02:07\nAnother fictional line.');
  assert.equal(copied.timestamps,'SUPPLIED_STARTS_ONLY');assert.deepEqual(copied.cues.map(c=>[c.startMs,c.endMs]),[[3000,null],[3727000,null]]);
  const plain=await ready('PLAIN_TEXT','Synthetic plain words.\nNo generated timing.');
  assert.equal(plain.timestamps,'UNTIMED');assert.deepEqual(plain.cues,[{startMs:null,endMs:null,text:'Synthetic plain words.\nNo generated timing.'}]);
});

test('invalid, unsupported, malformed, backwards or ambiguous timed captions fail closed',async()=>{
  for(const [format,text,language] of [
    ['SRT','1\n00:00:02,000 --> 00:00:01,000\nBad range.'],
    ['SRT','2\n00:00:02,000 --> 00:00:03,000\nBad numbering.'],
    ['SRT','1\n00:00:02,000 --> 00:00:03,000\nCue.\n2\n00:00:03,000 --> 00:00:04,000\nMissing separator.'],
    ['VTT','WEBVTT\n\n00:99.000 --> 00:59.000\nMalformed.'],
    ['VTT','WEBVTT\n\n00:05.000 --> 00:06.000\nLater.\n\n00:03.000 --> 00:04.000\nBackwards.'],
    ['VTT','WEBVTT\n\nSTYLE\nunsafe CSS'],
    ['VTT','WEBVTT\n\n00:01.000 --> 00:02.000 invented:setting\nBad.'],
    ['VTT','WEBVTT\nLanguage: fr\n\n00:01.000 --> 00:02.000\nMismatch.','en'],
    ['VTT','WEBVTT\n\n00:01.000 --> 00:02.000\n'],
    ['YOUTUBE_TIMESTAMPED_TEXT','0:01\nFirst.\n25:00:00\nOut of range.'],
    ['YOUTUBE_TIMESTAMPED_TEXT','0:03\nLater.\n0:02\nEarlier.'],
    ['YOUTUBE_TIMESTAMPED_TEXT','No supplied timestamp.'],
    ['PLAIN_TEXT','   '],
  ]) {
    const p=await ready(format,text,language);
    assert.equal(p.status,'HELD',format+':'+text);
    assert.equal(Object.hasOwn(p,'cues'),false);
  }
});

test('bounds reject oversize UTF-8, over-cap cues, invalid scalar, long cue and forbidden controls',async()=>{
  for(const [format,text] of [
    ['PLAIN_TEXT','x'.repeat(MAX_PODCAST_TRANSCRIPT_BYTES+1)],
    ['PLAIN_TEXT','é'.repeat(MAX_PODCAST_TRANSCRIPT_BYTES/2+1)],
    ['PLAIN_TEXT','data\u0000control'],
    ['PLAIN_TEXT','lone\ud800'],
    ['VTT','WEBVTT\n\n00:01.000 --> 00:02.000\n'+'x'.repeat(8193)],
    ['VTT','WEBVTT\n\n'+('00:01.000 --> 00:02.000\nx\n\n').repeat(MAX_PODCAST_TRANSCRIPT_CUES+1)],
  ]) assert.equal((await ready(format,text)).status,'HELD');
  const at=await ready('PLAIN_TEXT','x'.repeat(MAX_PODCAST_TRANSCRIPT_BYTES));
  assert.equal(at.status,'LOCAL_PREVIEW_READY');assert.equal(at.sourceByteLength,MAX_PODCAST_TRANSCRIPT_BYTES);
  assert.equal(at.cues.length,1);assert.equal(at.cues[0].startMs,null);assert.equal(at.cues[0].endMs,null);
  assert.equal((await ready('HTML','<script>synthetic</script>')).status,'HELD');
  assert.equal((await ready('PLAIN_TEXT','Synthetic','invalid_language')).status,'HELD');
});

test('one-shot preparation is bound to branded exact preview, selected identity, digest and explicit intent',async()=>{
  const p=await ready('PLAIN_TEXT','Synthetic test, not a real podcast.');
  assert.equal(preparePodcastAnalysisInput(p,id,p.sourceDigest,p.provenanceDigest,'').status,'HELD');
  assert.equal(prepare(p,'0'.repeat(64)).status,'HELD');
  assert.equal(preparePodcastAnalysisInput(p,id,p.sourceDigest,'0'.repeat(64),'PREPARE_ONE_ANALYSIS_INPUT').status,'HELD');
  assert.equal(prepare(p,p.sourceDigest,other).status,'HELD');
  assert.equal(prepare({...p}).status,'HELD');
  const a=prepare(p);
  assert.equal(a.status,'LOCAL_ANALYSIS_INPUT_PREPARED');assert.equal(a.prepared,true);
  assert.equal(a.transmitted,false);assert.equal(a.persisted,false);assert.equal(a.networkAccess,false);
  assert.equal(a.sourceIdentityAuthenticated,false);assert.equal(a.captionAccuracyVerified,false);
  assert.equal(a.sourceDigest,p.sourceDigest);assert.equal(a.provenanceDigest,p.provenanceDigest);assert.equal(a.cues,p.cues);
  assert.equal(a.sourceLicenceVerified,false);assert.equal(a.speakerIdentityVerified,false);
  assert.equal(prepare(p).status,'HELD');
  const q=await ready('PLAIN_TEXT','Another synthetic caption.');
  assert.equal(retirePodcastTranscriptPreview(q),true);assert.equal(prepare(q).status,'HELD');
  assert.equal(retirePodcastTranscriptPreview({...q}),false);
});

test('same raw bytes under another declared video/format/language produce a different metadata binding',async()=>{
 const a=await ready('PLAIN_TEXT','Synthetic same text.','en');
 const b=await ready('PLAIN_TEXT','Synthetic same text.','fr');
 const c=await ready('PLAIN_TEXT','Synthetic same text.','en','https://youtu.be/'+other);
 assert.equal(a.sourceDigest,b.sourceDigest);assert.equal(a.sourceDigest,c.sourceDigest);
 assert.notEqual(a.provenanceDigest,b.provenanceDigest);assert.notEqual(a.provenanceDigest,c.provenanceDigest);
 assert.equal(preparePodcastAnalysisInput(a,id,a.sourceDigest,b.provenanceDigest,'PREPARE_ONE_ANALYSIS_INPUT').status,'HELD');
 assert.equal(prepare(a).status,'LOCAL_ANALYSIS_INPUT_PREPARED');
});
test('arbitrary object/proxy inputs are held without invoking getters or coercion',async()=>{
 let touched=0;
 const proxy=new Proxy({}, {get(){touched++;throw Error('get')},getPrototypeOf(){touched++;throw Error('prototype')},ownKeys(){touched++;throw Error('keys')}});
 assert.equal(canonicalPodcastVideoId(proxy),null);
 assert.equal((await preparePodcastTranscript(url,proxy,'en','synthetic','PREVIEW_SUPPLIED_TRANSCRIPT')).status,'HELD');
 assert.equal((await preparePodcastTranscript(url,'PLAIN_TEXT',proxy,'synthetic','PREVIEW_SUPPLIED_TRANSCRIPT')).status,'HELD');
 assert.equal((await preparePodcastTranscript(url,'PLAIN_TEXT','en',proxy,'PREVIEW_SUPPLIED_TRANSCRIPT')).status,'HELD');
 assert.equal((await preparePodcastTranscript(url,'PLAIN_TEXT','en','synthetic',proxy)).status,'HELD');
 assert.equal(preparePodcastAnalysisInput(proxy,id,'0'.repeat(64),'0'.repeat(64),'PREPARE_ONE_ANALYSIS_INPUT').status,'HELD');
 assert.equal(retirePodcastTranscriptPreview(proxy),false);assert.equal(touched,0);
});

const viewerExport=(body,videoId=id,language='en',method='auto-generated')=>
  'YouTube transcript\nVideo ID: '+videoId+'\nLanguage: '+language+'\nCaptions: '+method+'\n\n'+body;
test('supplied viewer export binds declared header to selected exact video/language, preserves start-only cues and reports duplicates',async()=>{
 const body='[0:00] A fictional opening.\n[0:02] Fictitious overlap.\n[0:02] Different fictional cue.\n[0:02] Fictitious overlap.\n[1:02:07] Synthetic later words.\n';
 const raw='\ufeff'+viewerExport(body).replace(/\n/g,'\r\n');
 const p=await ready('YOUTUBE_VIEWER_EXPORT',raw);
 assert.equal(p.status,'LOCAL_PREVIEW_READY');
 assert.equal(p.sourceDigest,digest(raw));assert.equal(p.sourceByteLength,Buffer.byteLength(raw));
 assert.equal(p.timestamps,'SUPPLIED_STARTS_ONLY');
 assert.deepEqual(p.cues.map(c=>[c.startMs,c.endMs]),[[0,null],[2000,null],[2000,null],[2000,null],[3727000,null]]);
 assert.equal(p.cues[1].text,p.cues[3].text);
 assert.deepEqual(p.suppliedExportMetadata,{
  declaredVideoId:id,declaredLanguage:'en',selectedVideoIdMatchesDeclared:true,
  captionMethod:'DECLARED_AUTO_GENERATED',captionMethodSource:'SUPPLIED_EXPORT_HEADER_UNVERIFIED',
  repeatedStartCount:2,duplicateCueCount:1,
 });
 assert.equal(p.captionMethod,'DECLARED_AUTO_GENERATED');assert.equal(p.languageSource,'SUPPLIED_EXPORT_HEADER_UNVERIFIED');
 assert.equal(p.sourceIdentityAuthenticated,false);assert.equal(p.captionAccuracyVerified,false);
 assert.equal(p.sourceLicenceVerified,false);assert.equal(p.speakerIdentityVerified,false);assert.equal(p.transcriptRetrieved,false);
 assert.ok(Object.isFrozen(p.suppliedExportMetadata));const packet=prepare(p);
 assert.equal(packet.status,'LOCAL_ANALYSIS_INPUT_PREPARED');assert.deepEqual(packet.suppliedExportMetadata,p.suppliedExportMetadata);
 assert.equal(packet.transmitted,false);assert.equal(packet.persisted,false);
});
test('supplied viewer export refuses mismatch, deceptive header, missing or malformed cues and decreasing order',async()=>{
 for(const [raw,language,link] of [
  [viewerExport('[0:01] Synthetic.',other),'en',url],
  [viewerExport('[0:01] Synthetic.',id,'fr'),'en',url],
  [viewerExport('[0:01] Synthetic.').replace('Captions: auto-generated','Captions: verified official'),'en',url],
  [viewerExport('[0:01] Synthetic.').replace('Language: en','Language: en\nVideo ID: '+other),'en',url],
  [viewerExport('[0:01] Synthetic.').replace('\n\n','\n'),'en',url],
  [viewerExport('[0:01] Synthetic.').replace('YouTube transcript','Untrusted arbitrary header'),'en',url],
  [viewerExport('[0:03] Later.\n[0:02] Earlier.'),'en',url],
  [viewerExport('[0:99] Malformed.'),'en',url],
  [viewerExport('[25:00:00] Out of limit.'),'en',url],
  [viewerExport('[0:00]'),'en',url],
  [viewerExport('[0:00] Fixture.\n\n[0:01] Missing boundary.'),'en',url],
  [viewerExport('[0:00] Fixture.\nPlain text with no timestamp.'),'en',url],
  [viewerExport(''),'en',url],
  [viewerExport(('['+'0:00'+'] Synthetic.\n').repeat(MAX_PODCAST_TRANSCRIPT_CUES+1)),'en',url],
 ]) {
  const p=await ready('YOUTUBE_VIEWER_EXPORT',raw,language,link);
  assert.equal(p.status,'HELD');assert.equal(Object.hasOwn(p,'cues'),false);
 }
 const manual=await ready('YOUTUBE_VIEWER_EXPORT',viewerExport('[0:00] Synthetic.',id,'en','manual'));
 assert.equal(manual.captionMethod,'DECLARED_MANUAL');assert.equal(manual.sourceIdentityAuthenticated,false);
});
