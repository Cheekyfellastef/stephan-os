import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const stored = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  },
});

const { conversationMemory, getRecentSessions } = await import('./conversationMemory.mjs');

beforeEach(() => {
  stored.clear();
  conversationMemory.store.clear();
  conversationMemory.topicsIndex.clear();
});

after(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
});

function addSession(id, createdAt, updatedAt = createdAt) {
  conversationMemory.store.set(id, {
    id,
    createdAt,
    updatedAt,
    messages: [],
    topics: [],
    learnedFacts: [],
  });
}

test('recent sessions sort ISO timestamps numerically, newest first', () => {
  addSession('older', '2026-01-01T00:00:00.000Z');
  addSession('newer', '2026-12-02T00:00:00.000Z');

  assert.deepEqual(getRecentSessions(1).map(session => session.id), ['newer']);
});

test('recent activity wins over session creation time', () => {
  addSession('old-revisited', '2026-01-01T00:00:00.000Z', '2026-12-02T12:00:00.000Z');
  addSession('new-idle', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');

  assert.deepEqual(getRecentSessions().map(session => session.id), ['old-revisited', 'new-idle']);
});

test('legacy creation timestamps sort ahead of an undated session', () => {
  addSession('undated', 'invalid', 'invalid');
  addSession('legacy', '2026-01-01T00:00:00.000Z', null);
  addSession('current', '2026-12-02T00:00:00.000Z');

  assert.deepEqual(getRecentSessions().map(session => session.id), ['current', 'legacy', 'undated']);
});

test('recent-session limit does not reorder the persisted collection', () => {
  for (let day = 1; day <= 4; day += 1) {
    addSession(`session-${day}`, `2026-12-0${day}T00:00:00.000Z`);
  }

  assert.deepEqual(getRecentSessions().map(session => session.id), ['session-4', 'session-3', 'session-2']);
  assert.deepEqual([...conversationMemory.store.keys()], ['session-1', 'session-2', 'session-3', 'session-4']);
});
