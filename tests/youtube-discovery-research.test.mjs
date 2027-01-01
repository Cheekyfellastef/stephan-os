import test from 'node:test';
import assert from 'node:assert/strict';
import { videoId, prepare, mountResearch } from '../apps/youtube-discovery/research.mjs';
import { preparePodcastTranscript } from '../apps/youtube-discovery/podcast-transcript.mjs';

const id='DemoVid0001', other='DemoVid0002',link='https://youtu.be/'+id+'?si=synthetic',url='https://www.youtube.com/watch?v='+id;
const otherLink='https://youtu.be/'+other;
const consent='PREPARE_LOCAL_MANUAL_DRAFT';
const ready=(format,text,video=link)=>preparePodcastTranscript(video,format,'en',text,'PREVIEW_SUPPLIED_TRANSCRIPT');
const prep=(preview,keywords='',recipient='Dot',video=link,question='Synthetic question?')=>prepare(
  video,question,recipient,keywords,preview,preview?.sourceDigest??null,preview?.provenanceDigest??null,consent);
const viewer=body=>'YouTube transcript\nVideo ID: '+id+'\nLanguage: en\nCaptions: auto-generated\n\n'+body;

test('strict existing public-link intent and distinct local draft IDs, no supplied evidence or delivery claim',()=>{
 for(const invalid of [
  'https://youtu.be.evil/'+id,'http://youtu.be/'+id,'https://youtube.com/watch',
  'https://youtube.com/a/../watch?v='+id,url+'&v='+other,
  'https://youtube.com/watch?%76='+id,'https://youtube.com/watch?v=%44'+id.slice(1),url+'#fragment',
 ])assert.throws(()=>videoId(invalid));
 assert.equal(videoId(link),id);
 const a=prep(null,'','Dot'),b=prep(null,'','ChatGPT');
 assert.notEqual(a.requestId,b.requestId);assert.equal(a.url,url);
 assert.equal(a.delivered,false);assert.equal(a.transmitted,false);
 assert.equal(a.requestProvenance,'LOCAL_MANUAL_DRAFT_NOT_AUTHENTICATED');
 assert.equal(b.coverage.sourceScope,'NO_SUPPLIED_TRANSCRIPT');assert.deepEqual(b.excerpts,[]);
 assert.throws(()=>prep(null,'','Dot',link,' '));
 assert.throws(()=>prepare(link,'Synthetic?','Dot','',null,null,null,''));
 assert.throws(()=>prep(null,Array.from({length:13},(_,i)=>'word'+i).join(' ')));
});

test('validated supplied cues retain exact timing, bounded partial keyword hints and source binding, no full coverage',async()=>{
 const body=Array.from({length:25},(_,i)=>{
  const a=String(i).padStart(2,'0'),b=String(i+1).padStart(2,'0');
  return '00:'+a+'.900 --> 00:'+b+'.100\nSynthetic term '+i+' < literal >.';
 }).join('\n\n');
 const p=await ready('VTT','WEBVTT\n\n'+body);
 assert.equal(p.status,'LOCAL_PREVIEW_READY');
 const a=prep(p,'term');
 assert.equal(a.coverage.parsedCueCount,25);assert.equal(a.coverage.matchingCueCount,25);assert.equal(a.coverage.shownCueCount,20);
 assert.equal(a.coverage.selectionLimited,true);assert.equal(a.coverage.wholeRecordingCoverageVerified,false);
 assert.equal(a.coverage.absentFromHintsDoesNotProveAbsentFromRecording,true);
 assert.equal(a.coverage.firstSuppliedStartMs,900);assert.equal(a.coverage.latestSuppliedEndMs,25100);
 assert.equal(a.excerpts[0].startMs,900);assert.equal(a.excerpts[0].endMs,1100);
 assert.equal(a.excerpts[0].link,url+'&t=0s');assert.equal(a.excerpts[0].seekRoundedDown,true);
 assert.match(a.excerpts[0].text,/< literal >/);
 assert.equal(a.transcriptProvenance.sourceDigest,p.sourceDigest);assert.equal(a.transcriptProvenance.provenanceDigest,p.provenanceDigest);
 assert.equal(a.transcriptProvenance.sourceIdentityAuthenticated,false);
 assert.throws(()=>prep(p,'term')); // one local draft per exact consent-bound preview
 const absent=await ready('PLAIN_TEXT','Fictional transcript without the selected keyword.');
 const b=prep(absent,'missing-word');
 assert.deepEqual(b.excerpts,[]);assert.equal(b.coverage.parsedCueCount,1);assert.equal(b.coverage.matchingCueCount,0);
 assert.equal(b.coverage.selectionLimited,true);assert.equal(b.coverage.absentFromHintsDoesNotProveAbsentFromRecording,true);
});
test('official export uses declared matched identity, reports duplicate supplied cues; untimed evidence never invents link',async()=>{
 const p=await ready('YOUTUBE_VIEWER_EXPORT',viewer('[0:00] Fictional first.\n[0:01] Fictional second.\n[0:01] Fictional second.'));
 assert.equal(p.status,'LOCAL_PREVIEW_READY');
 assert.throws(()=>prep({...p}));assert.throws(()=>prep(p,'','Dot',otherLink));
 assert.throws(()=>prepare(link,'Question?','Dot','',p,'0'.repeat(64),p.provenanceDigest,consent));
 const a=prep(p,'fictional');
 assert.equal(a.transcriptProvenance.suppliedExportMetadata.duplicateCueCount,1);
 assert.equal(a.coverage.matchingCueCount,3);assert.equal(a.coverage.distinctMatchingCueCount,2);
 assert.equal(a.coverage.duplicateMatchingCueCount,1);assert.equal(a.excerpts.length,2);
 assert.equal(a.transcriptProvenance.captionMethod,'DECLARED_AUTO_GENERATED');
 assert.equal(a.coverage.latestSuppliedEndMs,null);assert.equal(a.excerpts[0].endMs,null);assert.equal(a.excerpts[0].link,url+'&t=0s');
 const blank=await ready('PLAIN_TEXT','Unrelated synthetic opening. '+'x'.repeat(500)+' Target keyword near the end.');
 const b=prep(blank,'keyword');
 assert.equal(b.excerpts[0].startMs,null);assert.equal(b.excerpts[0].endMs,null);assert.equal(b.excerpts[0].link,null);
 assert.equal(b.excerpts[0].excerptTruncated,true);assert.match(b.excerpts[0].text,/keyword/);
 assert.equal(b.coverage.selectionLimited,true);
 for(const malformed of [
  '1\n00:00:05,000 --> 00:00:01,000\nBad range.',
  '1\n00:00:05,000 --> bogus\nBad end.',
  '1\n00:00:05,000 --> 00:00:06,000\nLater.\n\n2\n00:00:01,000 --> 00:00:02,000\nEarlier.',
 ])assert.equal((await ready('SRT',malformed)).status,'HELD');
});

const ids=['video-url','question','recipient','draft','research-status','keywords','matches','captions',
  'caption-source','caption-format','caption-language','caption-paste','caption-paste-label','caption-file-label',
  'preview-consent','preview-button','preview-meta','preview-excerpt','draft-consent','draft-button','research-clear'];
class Element {
 constructor(){this.handlers=new Map();this._value='';this.checked=false;this.disabled=false;this.hidden=false;this.textContent='';this.files=[];this.children=[];this.focused=false;}
 get value(){return this._value;}set value(v){this._value=v;if(v==='')this.files=[];}
 set innerHTML(_){throw Error('Unexpected markup interpretation');}
 addEventListener(type,fn){if(!this.handlers.has(type))this.handlers.set(type,[]);this.handlers.get(type).push(fn);}
 async emit(type,extra={}){for(const fn of this.handlers.get(type)||[])await fn({isTrusted:true,preventDefault(){},...extra});}
 replaceChildren(){this.children=[];}append(x){this.children.push(x);}focus(){this.focused=true;}
}
function fixture(){
 const fields=Object.fromEntries(ids.map(id=>[id,new Element()]));
 const root=new Element(),win=new Element();
 root.querySelector=key=>fields[key.slice(1)];root.ownerDocument={createElement:()=>new Element()};
 root.reset=()=>{
  for(const f of Object.values(fields)){f.value='';f.checked=false;}
  fields.recipient.value='ChatGPT';fields['caption-source'].value='NONE';
  fields['caption-format'].value='YOUTUBE_VIEWER_EXPORT';fields['caption-language'].value='en';
 };
 root.reset();const ask=mountResearch(root,win);
 const set=async(id,value)=>{fields[id].value=value;await fields[id].emit('input');};
 return{fields,root,win,ask,set,get:id=>fields[id]};
}
async function basic(f,recipient='Dot'){
 await f.set('video-url',link);await f.set('question','Synthetic question?');await f.set('recipient',recipient);
}
async function source(f,kind){f.get('caption-source').value=kind;await f.get('caption-source').emit('change');}
async function consentClick(f){f.get('preview-consent').checked=true;await f.get('preview-consent').emit('change');}
async function draftConsent(f){f.get('draft-consent').checked=true;await f.get('draft-consent').emit('change');}
test('card action and no-caption manual intent still work for both destinations; separate trusted local consent and no delivery',async()=>{
 const f=fixture();
 for(const recipient of ['Dot','ChatGPT']){
  f.ask(link);assert.equal(f.get('video-url').value,link);assert.equal(f.get('question').focused,true);
  await f.set('question','Fictitious question?');await f.set('recipient',recipient);
  await f.get('preview-button').emit('click');assert.equal(f.get('draft-button').disabled,true);
  await consentClick(f);await f.get('preview-button').emit('click',{isTrusted:false});assert.equal(f.get('draft-button').disabled,true);
  await f.get('preview-button').emit('click');
  assert.match(f.get('preview-meta').textContent,/No supplied transcript/);
  await f.root.emit('submit');assert.equal(f.get('draft').value,'');
  await draftConsent(f);await f.root.emit('submit',{isTrusted:false});assert.equal(f.get('draft').value,'');
  await f.root.emit('submit');const draft=JSON.parse(f.get('draft').value);
  assert.equal(draft.recipient,recipient);assert.equal(draft.delivered,false);
  assert.match(f.get('research-status').textContent,/Nothing sent/);
 }
});
test('supplied export preview then explicit local draft displays only literal safe hints and exact timestamp links',async()=>{
 const f=fixture();await basic(f);await source(f,'PASTE');
 await f.set('caption-paste',viewer('[0:02] <img src="https://invalid.example/"> Fictitious cue.'));
 await consentClick(f);await f.get('preview-button').emit('click');
 assert.match(f.get('preview-excerpt').textContent,/<img src=/);assert.equal(f.get('draft').value,'');
 await draftConsent(f);await f.root.emit('submit');const draft=JSON.parse(f.get('draft').value);
 assert.equal(draft.excerpts[0].link,url+'&t=2s');assert.equal(draft.excerpts[0].startMs,2000);
 assert.equal(draft.excerpts[0].endMs,null);assert.equal(draft.transcriptProvenance.sourceIdentityAuthenticated,false);
 assert.equal(f.get('matches').children[0].children[0].href,url+'&t=2s');
 assert.match(f.get('matches').children[0].children[0].textContent,/<img src=/);
 assert.equal(f.get('caption-paste').value,'');assert.equal(f.get('preview-excerpt').textContent,'');
 assert.equal(f.get('draft-button').disabled,true);
});
test('file read occurs only after validated video/question and trusted consent; late read cannot revive replaced local draft',async()=>{
 const f=fixture();await basic(f);await source(f,'FILE');
 let reads=0,finish;
 const text=viewer('[0:00] Old fictional cue.'),bytes=new TextEncoder().encode(text);
 f.get('captions').files=[{size:bytes.byteLength,arrayBuffer:()=>{reads++;return new Promise(r=>{finish=r});}}];
 await f.get('captions').emit('change');
 await f.get('preview-button').emit('click');assert.equal(reads,0);
 await f.set('video-url','https://invalid.example/');await consentClick(f);await f.get('preview-button').emit('click');assert.equal(reads,0);
 await f.set('video-url',link);await consentClick(f);const pending=f.get('preview-button').emit('click');
 assert.equal(reads,1);
 await f.get('research-clear').emit('click');
 await basic(f);await source(f,'PASTE');await f.set('caption-paste',viewer('[0:05] New fictional cue.'));
 await consentClick(f);await f.get('preview-button').emit('click');assert.match(f.get('preview-excerpt').textContent,/New fictional/);
 finish(bytes.buffer);await pending;assert.match(f.get('preview-excerpt').textContent,/New fictional/);
 assert.doesNotMatch(f.get('preview-excerpt').textContent,/Old fictional/);
 await draftConsent(f);await f.root.emit('submit');assert.match(f.get('draft').value,/New fictional/);assert.doesNotMatch(f.get('draft').value,/Old fictional/);
});
test('silent input edit, pagehide and persisted restore clear private draft and prevent stale preparation',async()=>{
 const f=fixture();await basic(f);await source(f,'PASTE');await f.set('caption-paste',viewer('[0:01] Synthetic cue.'));
 await consentClick(f);await f.get('preview-button').emit('click');await draftConsent(f);
 f.get('video-url').value=otherLink;await f.root.emit('submit');assert.equal(f.get('draft').value,'');
 assert.match(f.get('research-status').textContent,/Input changed/);
 await basic(f);await consentClick(f);await f.get('preview-button').emit('click');await draftConsent(f);await f.root.emit('submit');
 assert.ok(f.get('draft').value);await f.win.emit('pagehide');
 assert.equal(f.get('draft').value,'');assert.equal(f.get('question').value,'');assert.equal(f.get('video-url').value,'');
 f.get('draft').value='Restored synthetic draft';await f.win.emit('pageshow',{persisted:true});assert.equal(f.get('draft').value,'');
});

test('strict supplied viewer file decoding preserves raw UTF-8 BOM/CRLF digest and declared metadata without fetching',async()=>{
 const f=fixture();await basic(f);await source(f,'FILE');
 const raw='\ufeff'+viewer('[0:00] Fictitious text with café.\n[0:02] Synthetic second line.\n').replace(/\n/g,'\r\n');
 const bytes=new TextEncoder().encode(raw);let reads=0;
 f.get('captions').files=[{size:bytes.byteLength,arrayBuffer:async()=>{reads++;return bytes.buffer;}}];
 await f.get('captions').emit('change');
 await consentClick(f);
 await f.get('preview-button').emit('click',{isTrusted:false});assert.equal(reads,0);
 await f.get('preview-button').emit('click');assert.equal(reads,1);
 assert.match(f.get('preview-meta').textContent,/2 supplied cue\(s\)/);
 await draftConsent(f);await f.root.emit('submit');
 const draft=JSON.parse(f.get('draft').value);
 const {createHash}=await import('node:crypto');
 assert.equal(draft.transcriptProvenance.sourceDigest,createHash('sha256').update(bytes).digest('hex'));
 assert.equal(draft.transcriptProvenance.sourceByteLength,bytes.byteLength);
 assert.equal(draft.transcriptProvenance.captionMethod,'DECLARED_AUTO_GENERATED');
 assert.equal(draft.transcriptProvenance.suppliedExportMetadata.declaredVideoId,id);
 assert.equal(draft.excerpts[0].text,'Fictitious text with café.');
 assert.equal(draft.excerpts[0].endMs,null);
 assert.equal(draft.transmitted,false);assert.equal(draft.persisted,false);
});

test('recipient change and silent selected-file replacement abort pending reads; no stale draft or replay',async()=>{
 const f=fixture();await basic(f);await source(f,'FILE');
 const bytes=new TextEncoder().encode(viewer('[0:01] Old fictional cue.'));
 let finish;
 f.get('captions').files=[{size:bytes.length,arrayBuffer:()=>new Promise(r=>{finish=r;})}];
 await f.get('captions').emit('change');await consentClick(f);
 const pending=f.get('preview-button').emit('click');
 await f.set('recipient','ChatGPT'); // invalidates original intended Dot preview
 finish(bytes.buffer);await pending;
 assert.equal(f.get('preview-meta').textContent,'');assert.equal(f.get('draft').value,'');
 assert.equal(f.get('draft-button').disabled,true);assert.equal(f.get('preview-consent').checked,false);
 let late;
 const selected={size:bytes.length,arrayBuffer:()=>new Promise(r=>{late=r;})};
 f.get('captions').files=[selected];await f.get('captions').emit('change');await consentClick(f);
 const second=f.get('preview-button').emit('click');
 // No input/change event: exact File instance snapshot still must be checked.
 f.get('captions').files=[{size:bytes.length,arrayBuffer:async()=>bytes.buffer}];
 late(bytes.buffer);await second;
 assert.equal(f.get('preview-meta').textContent,'');assert.equal(f.get('draft').value,'');
 assert.equal(f.get('draft-button').disabled,true);
 await consentClick(f);await f.get('preview-button').emit('click');await draftConsent(f);await f.root.emit('submit');
 const current=JSON.parse(f.get('draft').value);assert.equal(current.recipient,'ChatGPT');
 assert.equal(current.delivered,false);
});

test('file invalid UTF-8, byte-count mismatch or invalid declared format/language fails closed',async()=>{
 const f=fixture();await basic(f);await source(f,'FILE');let reads=0;
 const valid=new TextEncoder().encode(viewer('[0:01] Synthetic cue.'));
 const cases=[
  {file:{size:2,arrayBuffer:async()=>{reads++;return new Uint8Array([0xc0,0xaf]).buffer}},expectedReads:1},
  {file:{size:1,arrayBuffer:async()=>{reads++;return valid.buffer}},expectedReads:1},
  {file:{size:valid.length,arrayBuffer:async()=>{reads++;return valid.buffer}},language:'invalid_language',expectedReads:0},
  {file:{size:valid.length,arrayBuffer:async()=>{reads++;return valid.buffer}},format:'HTML',expectedReads:0},
 ];
 for(const c of cases){
  await f.set('caption-language',c.language??'en');await f.set('caption-format',c.format??'YOUTUBE_VIEWER_EXPORT');
  f.get('captions').files=[c.file];await f.get('captions').emit('change');await consentClick(f);
  const before=reads;await f.get('preview-button').emit('click');assert.equal(reads-before,c.expectedReads);
  assert.equal(f.get('preview-meta').textContent,'');assert.equal(f.get('draft').value,'');assert.equal(f.get('draft-button').disabled,true);
 }
});
