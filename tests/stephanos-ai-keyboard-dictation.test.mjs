import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('../apps/stephanos-ai/index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../apps/stephanos-ai/workspace.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../apps/stephanos-ai/workspace.css', import.meta.url), 'utf8');

function keydownFixture() {
  const block = source.match(/prompt\.addEventListener\('keydown', \(event\) => \{[\s\S]*?\n\}\);/);
  assert.ok(block);
  let handler;
  const sent = [];
  const prompt = { value: 'Reviewed text', addEventListener: (_, callback) => { handler = callback; } };
  new Function('prompt', 'send', block[0])(prompt, value => sent.push(value));
  const fire = options => {
    let prevented = false;
    handler({ key: 'Enter', shiftKey: false, isComposing: false, keyCode: 13, ...options,
      preventDefault: () => { prevented = true; } });
    return prevented;
  };
  return { fire, sent, prompt };
}

test('keyboard dictation instructions describe the editable composer without app microphone access', () => {
  assert.match(html, /<textarea[^>]*aria-describedby="dictationHint"/);
  assert.match(html, /id="dictationHint"[^>]*>[^<]*iPad microphone or Windows \+ H/);
  assert.match(html, /Review the text before Send/);
  assert.match(html, /device controls dictation privacy/);
  assert.match(html, /id="sendButton"[^>]*type="submit"/);
  assert.doesNotMatch(source, /SpeechRecognition|getUserMedia|MediaRecorder|speechSynthesis/);
  assert.match(css, /\.dictation-note\{[^}]*overflow-wrap:anywhere/);
});

test('composition and legacy IME Enter leave editable dictated text alone; explicit Enter sends', () => {
  const { fire, sent, prompt } = keydownFixture();
  assert.equal(fire({ isComposing: true }), false);
  assert.equal(fire({ keyCode: 229 }), false);
  assert.equal(fire({ shiftKey: true }), false);
  assert.equal(fire({ key: 'a' }), false);
  assert.deepEqual(sent, []);
  assert.equal(prompt.value, 'Reviewed text');
  assert.equal(fire({}), true);
  assert.deepEqual(sent, ['Reviewed text']);
});

function sendFixture({ failMemory = false, failDraft = false, failAfterDraft = false, recover = true } = {}) {
  const block = source.match(/async function send\(text\) \{[\s\S]*?\n\}\n\nfunction autoGrow\(\)/);
  assert.ok(block);
  const definition = block[0].slice(0, block[0].lastIndexOf('\n\nfunction autoGrow()'));
  const ownership = source.match(/function composerSnapshot\(\) \{[\s\S]*?(?=function historyFor)/);
  const canonical = source.match(/async function loadCanonicalThread\(\) \{[\s\S]*?(?=\/\*\*\n \* Detect topics)/);
  assert.ok(ownership);
  assert.ok(canonical);
  const inputListener = source.match(/prompt\.addEventListener\('input', \(\) => \{[^}]+\}\);/);
  const selection = source.match(/function selectTarget\(item, \{ focus = false \} = \{\}\) \{[\s\S]*?(?=function escapeText)/);
  const releaseListener = source.match(/releaseDraft\?\.addEventListener\('click', \(\) => \{[\s\S]*?\n\}\);/);
  assert.ok(inputListener);
  assert.ok(selection);
  assert.ok(releaseListener);
  return new Function('failMemory', 'failDraft', 'failAfterDraft', 'recover', `
    let selected = { id: 'first', label: 'First', kind: 'agent' };
    let pendingDraft = null, pendingComposerOwner = null, composerRevision = 0;
    let busy = false, activeMemoryContext = null, currentSessionId = 'fixture';
    let releaseMemory, releaseCanonical, inputHandler, releaseHandler;
    let memoryReads = 0, requests = [], labels = [], loads = 0;
    const sendButton = { disabled: false }, memoryStatus = { dataset: {}, textContent: '' };
    const prompt = { value: 'Reviewed text', focus() {}, addEventListener: (_, handler) => { inputHandler = handler; } }, history = [], canonicalHistory = history;
    const releaseDraft = { addEventListener: (_, handler) => { releaseHandler = handler; } };
    const controls = new Map();
    const $ = id => { if (!controls.has(id)) controls.set(id, { textContent: '', classList: { add(){}, remove(){} } }); return controls.get(id); };
    const historyFor = () => history;
    const loadMemoryContextForMessage = () => {
      memoryReads++;
      return new Promise((resolve, reject) => { releaseMemory = () => failMemory ? reject(new Error('memory unavailable')) : resolve(); });
    };
    const createPendingDraft = async (text, addressLabel) => {
      if (failDraft) throw new Error('cannot create draft');
      labels.push(addressLabel); return { text, addressLabel, requestId: 'fixture-request', turnId: 'fixture-turn' };
    };
    const writePendingDraft = value => { pendingDraft = value; };
    const saveToMemory = () => { if (failAfterDraft) throw new Error('local memory save failed'); };
    const renderMessages = () => {}, autoGrow = () => {}, showPendingStatus = () => {};
    const queryStephanosAI = async request => { requests.push(request); return { success: true, output_text: 'Fixture reply' }; };
    const routingTruth = () => null, extractReply = result => result.output_text, projectControlReplyForSurfaceV1 = () => null;
    const lastRouteResults = new Map(), noteRouteTruth = () => {}, surfaceKind = () => 'fixture';
    const translateTurn = turn => ({ role: 'user', text: turn.text, turnId: turn.turnId });
    const requestStephanosBackend = () => {
      loads++;
      return new Promise((resolve, reject) => {
        releaseCanonical = () => recover
          ? resolve({ json: { success: true, data: { ok: true, turns: [{ turnId: 'fixture-turn', senderParticipantId: 'operator', text: 'Reviewed text' }] } } })
          : reject(new Error('recovery unavailable'));
      });
    };
    const window = { matchMedia: () => ({ matches: false }), confirm: () => true };
    const updateNavSelection = () => {};
    ${ownership[0]}
    ${canonical[0]}
    ${definition}
    ${selection[0]}
    ${inputListener[0]}
    ${releaseListener[0]}
    return { send, releaseMemory: () => releaseMemory(), releaseCanonical: () => releaseCanonical(),
      edit: text => { prompt.value = text; inputHandler(); },
      switchTarget: () => selectTarget({ id: 'second', label: 'Second', kind: 'agent' }),
      releaseDraft: () => releaseHandler(),
      state: () => ({ busy, disabled: sendButton.disabled, memoryReads, requests, labels, loads, prompt: prompt.value,
        status: memoryStatus.textContent, history, pendingDraft }) };
  `)(failMemory, failDraft, failAfterDraft, recover);
}

async function waitForCanonical(fixture) {
  for (let i = 0; i < 20 && fixture.state().loads === 0; i++) await Promise.resolve();
  assert.equal(fixture.state().loads, 1);
}

test('send reserves single-flight and displayed target before deferred memory preparation', async () => {
  const fixture = sendFixture();
  const first = fixture.send('Reviewed text');
  assert.equal(fixture.state().busy, true);
  assert.equal(fixture.state().disabled, true);
  fixture.switchTarget();
  await fixture.send('Second click');
  assert.equal(fixture.state().memoryReads, 1);
  assert.equal(fixture.state().requests.length, 0);
  fixture.releaseMemory();
  await waitForCanonical(fixture);
  fixture.releaseCanonical();
  await first;
  const state = fixture.state();
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].context.addressedTargetId, 'first');
  assert.deepEqual(state.labels, ['First']);
  assert.equal(state.busy, false);
  assert.equal(state.disabled, false);
  assert.equal(state.loads, 1);
  assert.equal(state.prompt, 'Reviewed text', 'target switch invalidates submitted composer ownership');
});

test('failed pre-send memory preparation releases the composer and leaves the message intact', async () => {
  const fixture = sendFixture({ failMemory: true });
  const first = fixture.send('Reviewed text');
  fixture.releaseMemory();
  await first;
  const state = fixture.state();
  assert.equal(state.requests.length, 0);
  assert.equal(state.history.length, 0);
  assert.equal(state.loads, 0);
  assert.equal(state.prompt, 'Reviewed text');
  assert.equal(state.status, 'Unable to prepare message · nothing sent');
  assert.equal(state.busy, false);
  assert.equal(state.disabled, false);
});

test('new dictated text survives delayed memory, target switch and canonical confirmation', async () => {
  const fixture = sendFixture();
  const first = fixture.send('Reviewed text');
  fixture.edit('Next unsent dictated text');
  fixture.switchTarget();
  fixture.releaseMemory();
  await waitForCanonical(fixture);
  assert.equal(fixture.state().prompt, 'Next unsent dictated text');
  fixture.releaseCanonical();
  await first;
  assert.equal(fixture.state().prompt, 'Next unsent dictated text');
  assert.equal(fixture.state().requests.length, 1);
  assert.equal(fixture.state().pendingDraft, null);
});

test('identical text after an intervening edit is not owned by the submitted draft', async () => {
  const fixture = sendFixture();
  const first = fixture.send('Reviewed text');
  fixture.edit('Different unsent edit');
  fixture.edit('Reviewed text');
  fixture.releaseMemory();
  await waitForCanonical(fixture);
  fixture.releaseCanonical();
  await first;
  assert.equal(fixture.state().prompt, 'Reviewed text');
  assert.equal(fixture.state().requests.length, 1);
});

test('new edit during deferred canonical confirmation or failure survives', async () => {
  for (const recover of [true, false]) {
    const fixture = sendFixture({ recover });
    const first = fixture.send('Reviewed text');
    fixture.releaseMemory();
    await waitForCanonical(fixture);
    assert.equal(fixture.state().prompt, '');
    fixture.edit('New independent draft');
    fixture.switchTarget();
    fixture.releaseCanonical();
    await first;
    assert.equal(fixture.state().prompt, 'New independent draft');
    assert.equal(fixture.state().requests.length, 1);
    assert.equal(!!fixture.state().pendingDraft, !recover);
  }
});

test('unchanged owned draft is cleared on confirmation and restored on failure', async () => {
  for (const recover of [true, false]) {
    const fixture = sendFixture({ recover });
    const first = fixture.send('Reviewed text');
    fixture.releaseMemory();
    await waitForCanonical(fixture);
    assert.equal(fixture.state().prompt, '');
    fixture.releaseCanonical();
    await first;
    assert.equal(fixture.state().prompt, recover ? '' : 'Reviewed text');
    assert.equal(!!fixture.state().pendingDraft, !recover);
  }
});

test('proven pre-query draft preparation failure preserves text and does not dispatch', async () => {
  for (const options of [{ failDraft: true }, { failAfterDraft: true }]) {
    const fixture = sendFixture(options);
    const first = fixture.send('Reviewed text');
    fixture.releaseMemory();
    await first;
    const state = fixture.state();
    assert.equal(state.prompt, 'Reviewed text');
    assert.equal(state.requests.length, 0);
    assert.equal(state.loads, 0);
    assert.equal(state.busy, false);
    assert.equal(!!state.pendingDraft, !!options.failAfterDraft);
    assert.match(state.status, /nothing sent|not dispatched/);
  }
});

test('confirmed release of an unresolved pending draft does not overwrite newer dictated input', async () => {
  const fixture = sendFixture({ recover: false });
  const first = fixture.send('Reviewed text');
  fixture.releaseMemory();
  await waitForCanonical(fixture);
  fixture.edit('New independently typed text');
  fixture.releaseCanonical();
  await first;
  assert.ok(fixture.state().pendingDraft);
  fixture.releaseDraft();
  assert.equal(fixture.state().prompt, 'New independently typed text');
  assert.equal(fixture.state().pendingDraft, null);
  assert.equal(fixture.state().requests.length, 1);
  assert.match(fixture.state().status, /newer composer text preserved/);
});
