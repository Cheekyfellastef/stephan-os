import test from 'node:test';
import assert from 'node:assert/strict';
import { videoId, excerpts, prepare } from '../apps/youtube-discovery/research.mjs';

const link = 'https://youtu.be/I9hw9XcuO7I?si=private';
test('strict public links and distinct question identities', () => {
  for (const invalid of [link.replace('be/', 'be.evil/'), link.replace('https','http'), 'https://youtube.com/watch']) {
    assert.throws(() => videoId(invalid));
  }
  const a = prepare(link,'Evidence?', 'Dot',[]);
  const b = prepare(link,'Evidence?', 'ChatGPT',[]);
  assert.notEqual(a.requestId,b.requestId);
  assert.equal(a.url,'https://www.youtube.com/watch?v=I9hw9XcuO7I');
  assert.deepEqual(b.excerpts,[]);
  assert.throws(() => prepare(link,' ','Dot',[]));
});
test('timestamp evidence is partial, bounded and linked to the selected video', () => {
  const sample = 'WEBVTT\n\n01:02.000 --> 01:03.000\nhello\n\n3\n01:00:09,500 --> 01:00:12,000\nWorld\n\n';
  assert.equal(excerpts(sample.repeat(30),'').length,20);
  assert.equal(excerpts(sample,'hello')[0].seconds,62);
  assert.deepEqual(excerpts(sample,'none'),[]);
  assert.deepEqual(prepare(link,'Where?', 'Dot',excerpts(sample,'world')).excerpts,
    [{text:'World',link:'https://www.youtube.com/watch?v=I9hw9XcuO7I&t=3609s'}]);
});

test('manual transfer clears stale drafts and ignores a late caption read', async () => {
  const { mountResearch } = await import('../apps/youtube-discovery/research.mjs');
  const events = {};
  const fields = {
    '#video-url': {value:link}, '#question': {value:'Evidence?'},
    '#recipient': {value:'Dot'}, '#draft': {}, '#research-status': {},
    '#keywords': {value:''}, '#matches': {replaceChildren() {}}, '#captions': {files:[]}
  };
  mountResearch({
    querySelector: key => fields[key],
    addEventListener: (name,fn) => { events[name] = fn; }
  });
  const submit = () => events.submit({preventDefault() {}});
  for (const value of ['Dot','ChatGPT']) {
    fields['#recipient'].value = value;
    await submit();
    assert.equal(JSON.parse(fields['#draft'].value).recipient,value);
    assert.match(fields['#research-status'].textContent,/Nothing sent/);
  }
  let finish;
  fields['#captions'].files = [{size:1,text:() => new Promise(resolve => { finish = resolve; })}];
  const pending = submit();
  events.input();
  finish('x');
  await pending;
  assert.equal(fields['#draft'].value,'');
});
