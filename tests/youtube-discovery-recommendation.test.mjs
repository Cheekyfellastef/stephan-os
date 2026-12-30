import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCatalog } from '../apps/youtube-discovery/catalog.mjs';
import { readFeedback, changeFeedback } from '../apps/youtube-discovery/feedback.mjs';
import { recommendNext } from '../apps/youtube-discovery/recommendation.mjs';
const cards=validateCatalog(JSON.parse(readFileSync(new URL('../apps/youtube-discovery/cards.json',import.meta.url),'utf8')));
const empty=readFeedback(null);
const id=i=>cards[i].videoId;
test('neutral catalogue order; one explicit useful signal changes next recommendation and explains why',()=>{
  assert.equal(recommendNext(cards,empty).videoId,id(0));
  const rated=changeFeedback(empty,id(0),'useful');
  const result=recommendNext(cards,rated);
  assert.equal(result.videoId,id(1));
  assert.match(result.reason,/marked 1 AI & agents video useful/);
  assert.deepEqual(recommendNext(cards,changeFeedback(rated,id(0),'useful')),recommendNext(cards,empty));
});
test('watched is not a positive vote, disliked is scoped to one video',()=>{
  assert.match(recommendNext(cards,changeFeedback(empty,id(0),'watched')).reason,/Next unreviewed/);
  const rated=changeFeedback(empty,id(0),'not-useful');
  assert.equal(recommendNext(cards,rated).videoId,id(1));
  assert.match(recommendNext(cards,rated).reason,/Next unreviewed/);
});
test('a topic-positive vote genuinely outranks a prior unrelated candidate',()=>{
  const reordered=[cards[2],cards[0],cards[1],cards[3]];
  assert.equal(recommendNext(reordered,empty).videoId,id(2));
  const rated=changeFeedback(empty,id(0),'useful');
  assert.equal(recommendNext(reordered,rated).videoId,id(1));
  assert.equal(recommendNext(reordered,changeFeedback(rated,id(0),'useful')).videoId,id(2));
});
test('unknown valid video id cannot influence ranking and no candidate is honest',()=>{
  const unknown=changeFeedback(empty,'AAAAAAAAAAA','useful');
  assert.deepEqual(recommendNext(cards,unknown),recommendNext(cards,empty));
  const all=cards.reduce((f,c)=>changeFeedback(f,c.videoId,'watched'),empty);
  assert.equal(recommendNext(cards,all),null);
});
test('invalid persisted data fails neutral and inputs are not changed',()=>{
  const feedback={schemaVersion:'wrong',entries:{[id(0)]:{watched:false,rating:'useful'}}};
  const before=JSON.stringify(feedback);
  assert.deepEqual(recommendNext(cards,feedback),recommendNext(cards,empty));
  assert.equal(JSON.stringify(feedback),before);
});

test('new world-generation card is eligible from explicit reversible local feedback',()=>{
  const earlier = cards.find(card=>card.videoId==='WumyfLEa6bU');
  const appended = cards.find(card=>card.videoId==='sCRzxEEcO2Y');
  assert.ok(earlier && appended);
  const before=JSON.stringify(empty);
  const rated=changeFeedback(empty,earlier.videoId,'useful');
  const result=recommendNext(cards,rated);
  assert.equal(result.videoId,appended.videoId);
  assert.match(result.reason,/marked 1 World generation video useful/);
  assert.deepEqual(recommendNext(cards,changeFeedback(rated,earlier.videoId,'useful')),recommendNext(cards,empty));
  assert.equal(JSON.stringify(empty),before);
});
