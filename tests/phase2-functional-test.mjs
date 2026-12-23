/**
 * Node behavior checks for conversation memory and Flywheel learning.
 * These checks use isolated browser-storage fixtures, not a live browser.
 * Run with: node --test tests/phase2-functional-test.mjs
 */
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const originalGlobals = new Map(
  ['localStorage', 'document', 'window', 'setInterval'].map(name => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]),
);
const stored = new Map();
const fixtures = {
  localStorage: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  },
  document: { title: 'Phase 2 behavior checks' },
  window: { location: { href: 'http://localhost/apps/stephanos-ai/' } },
  setInterval: () => Symbol('isolated-observation-timer'),
};
for (const [name, value] of Object.entries(fixtures)) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

const { ConversationMemory } = await import('../shared/runtime/conversationMemory.mjs');
const { FlywheelLearningEngine } = await import('../shared/runtime/flywheelLearningEngine.mjs');

beforeEach(() => stored.clear());
after(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

test('conversation memory persists messages, related topics, and confirmed preferences', () => {
  const memory = new ConversationMemory();
  const sessionId = memory.createSession();
  const message = 'I need help with refactoring and testing this module.';

  assert.equal(memory.addMessage(sessionId, 'user', message), true);
  assert.equal(memory.rememberFact(sessionId, 'Prefer small refactoring steps.', 'preference'), true);

  const reloaded = new ConversationMemory();
  const related = reloaded.getRelatedConversations('refactoring');
  const context = reloaded.getContextForConversation('refactoring');

  assert.deepEqual(related.map(session => session.id), [sessionId]);
  assert.ok(related[0].topics.includes('testing'));
  assert.equal(context.hasPreviousContext, true);
  assert.equal(context.messages[0].content, message);
  assert.deepEqual(context.userPreferences.preferences, ['Prefer small refactoring steps.']);
});

test('learning actions produce durable metrics, patterns, and tracked improvements', () => {
  const engine = new FlywheelLearningEngine();
  for (let edit = 0; edit < 3; edit += 1) engine.trackFileEdit('example.mjs');
  engine.trackTimeSpent('coding', 1_800_000);
  engine.analyzePatterns();

  const status = engine.getImprovementStatus();
  assert.equal(status.metrics.fileEditFrequency.total, 3);
  assert.equal(status.metrics.timeDistribution.coding.totalMs, 1_800_000);
  assert.deepEqual(engine.patterns.map(pattern => pattern.type), ['file_hotspot', 'time_sink']);
  assert.equal(status.patternsDetected, 2);
  assert.equal(status.suggestionsAvailable, 2);
  assert.equal(status.highPrioritySuggestions, 1);
  assert.equal(engine.markSuggestionImplemented(status.topSuggestion.id), true);

  const reloaded = new FlywheelLearningEngine();
  assert.equal(reloaded.getMetrics().fileEditFrequency.total, 3);
  assert.equal(reloaded.getMetrics().suggestionsImplemented, 1);
  assert.equal(reloaded.getSuggestionsByCategory().automation.length, 1);
});

test('live browser rendering and interaction verification', {
  skip: 'Not performed by this Node behavior suite; separate browser proof is required.',
}, () => {});
