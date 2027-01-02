import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCatalog, filterCards, watchUrl, SCHEMA } from '../apps/youtube-discovery/catalog.mjs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = JSON.parse(read('../apps/youtube-discovery/cards.json'));
const catalogue = JSON.parse(read('../apps/index.json'));
const manifest = JSON.parse(read('../apps/youtube-discovery/app.json'));
test('general discovery is distinct from the original VR and music tiles',()=>{
  for(const id of ['youtube-discovery','vr-youtube','music-tile']) assert.equal(catalogue.filter(x=>x===id).length,1);
  assert.equal(manifest.name,'YouTube Discovery');
  assert.equal(manifest.packaging,'classic-static');
  assert.equal(manifest.launchStrategy,'navigate');
});
test('public catalogue cards have unique validated video IDs; no arbitrary links',()=>{
  const cards=validateCatalog(source);
  assert.equal(cards.length,6);
  assert.ok(Object.isFrozen(cards));
  for(const card of cards) {
    assert.ok(Object.isFrozen(card));
    assert.equal(new URL(card.watchUrl).hostname,'www.youtube.com');
    assert.equal(new URL(card.watchUrl).searchParams.get('v'),card.videoId);
  }
  assert.throws(()=>watchUrl('http://x.invalid/'));
});
test('reject malformed, duplicate, unknown-author and extra-field records',()=>{
  for(const changes of [
    {videoId:'javascript:alert(1)'},{title:''},{selectedBy:'unknown'},{topic:'unknown'},
    {published:'2026-02-30'},{published:'2027-01-01'},{why:'x\ntext'},{url:'https://evil.invalid/'}
  ]) {
    const changed=structuredClone(source);
    Object.assign(changed.cards[0],changes);
    assert.throws(()=>validateCatalog(changed));
  }
  assert.throws(()=>validateCatalog({...source,cards:[source.cards[0],source.cards[0]]}));
  assert.throws(()=>validateCatalog({schemaVersion:SCHEMA,cards:new Array(201).fill(source.cards[0])}));
  assert.throws(()=>validateCatalog({...source,other:'x'}));
});
test('topic and search filters work together and preserve source',()=>{
  const cards=validateCatalog(source);
  assert.equal(filterCards(cards,'all','').length,6);
  assert.equal(filterCards(cards,'agent-systems','').length,2);
  assert.equal(filterCards(cards,'rendering','NVIDIA').length,2);
  assert.equal(filterCards(cards,'world-generation','NVIDIA').length,0);
  assert.equal(cards.length,6);
});
test('no external requests or playback occur on initial load',()=>{
  const html=read('../apps/youtube-discovery/index.html');
  const js=read('../apps/youtube-discovery/discovery.mjs');
  const inertLocalVideo='<video id="visual-video" preload="metadata" muted playsinline disablepictureinpicture disableremoteplayback hidden></video>';
  const assertInitialMediaAbsent=markup=>{
    const segments=markup.split(inertLocalVideo);
    assert.equal(segments.length,2,'exactly one inert local preview is allowed');
    assert.doesNotMatch(segments.join(''),/<(?:iframe|video|audio|img|source)\b|autoplay|rel="(?:preconnect|prefetch)"/i);
  };
  assertInitialMediaAbsent(html);
  for(const invalid of [
    inertLocalVideo.replace(' hidden',''),
    inertLocalVideo.replace(' muted',''),
    inertLocalVideo.replace('preload="metadata"','preload="auto"'),
    inertLocalVideo.replace('id="visual-video"','id="other"'),
    inertLocalVideo.replace(' hidden',' src="https://evil.invalid/movie.mp4" hidden'),
    inertLocalVideo.replace(' hidden',' autoplay hidden'),
    inertLocalVideo.replace('</video>','<source src="movie.mp4"></video>'),
    inertLocalVideo+inertLocalVideo,
    inertLocalVideo+'<audio src="movie.mp3"></audio>',
    inertLocalVideo+'<source src="movie.mp4">',
    inertLocalVideo+'<iframe src="https://evil.invalid"></iframe>',
    inertLocalVideo+'<img src="https://evil.invalid/pixel">',
    inertLocalVideo+'<link rel="preconnect" href="https://evil.invalid">',
    inertLocalVideo+'<link rel="prefetch" href="https://evil.invalid">',
    '',
  ]) assert.throws(()=>assertInitialMediaAbsent(html.replace(inertLocalVideo,invalid)));
  assert.match(html,/href="\.\.\/\.\.\/index\.html"/);
  assert.match(html,/href="\.\.\/vr-youtube\/index\.html"/);
  assert.match(js,/textContent/);
  assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML|https?:\/\//);
  assert.match(js,/credentials: 'same-origin', redirect: 'error'/);
});

import { feedbackSchema, readFeedback, changeFeedback } from '../apps/youtube-discovery/feedback.mjs';
test('feedback is explicit, reversible and separate from published catalog data',()=>{
 const initial=readFeedback(null);
 const watched=changeFeedback(initial,'TJaYByDkBWQ','watched');
 const rated=changeFeedback(watched,'TJaYByDkBWQ','useful');
 assert.deepEqual(initial,{schemaVersion:feedbackSchema,entries:{}});
 assert.deepEqual(rated.entries.TJaYByDkBWQ,{watched:true,rating:'useful'});
 const other=changeFeedback(rated,'TJaYByDkBWQ','not-useful');
 assert.deepEqual(other.entries.TJaYByDkBWQ,{watched:true,rating:'not-useful'});
 const undone=changeFeedback(changeFeedback(other,'TJaYByDkBWQ','not-useful'),'TJaYByDkBWQ','watched');
 assert.deepEqual(undone.entries,{});
 assert.throws(()=>changeFeedback(initial,'invalid','useful'));
 assert.deepEqual(readFeedback('{"schemaVersion":"stephanos.youtube-discovery.feedback.v1","entries":{"oops":{"watched":true,"rating":"useful"}}}').entries,{});
 assert.equal(source.cards.some(card=>Object.hasOwn(card,'watched')),false);
 const js=read('../apps/youtube-discovery/discovery.mjs');
 assert.equal([...js.matchAll(/\bfetch\(/g)].length,1);
 assert.match(js,/localStorage.setItem\(FEEDBACK_KEY/);
});
