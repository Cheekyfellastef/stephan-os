import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const originalGlobals = new Map(
  ['localStorage', 'document', 'window', 'setInterval'].map(name => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]),
);
const stored = new Map();
const globals = {
  localStorage: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  },
  document: { title: 'Learning behavior test' },
  window: { location: { href: 'http://localhost/apps/stephanos-ai/' } },
  setInterval: () => Symbol('isolated-observation-timer'),
};
for (const [name, value] of Object.entries(globals)) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

const { FlywheelLearningEngine } = await import('./flywheelLearningEngine.mjs');

beforeEach(() => stored.clear());
after(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

test('first recorded action creates an observation and records the requested file edit', () => {
  const engine = new FlywheelLearningEngine();

  assert.doesNotThrow(() => engine.trackFileEdit('example.mjs', 'modify'));
  const observations = [...engine.observations.values()].flat();
  assert.equal(observations.length, 1);
  assert.equal(observations[0].recentActions.length, 1);
  assert.deepEqual(observations[0].recentActions[0].context, { filePath: 'example.mjs', editType: 'modify' });
  assert.equal(observations[0].recentActions[0].type, 'file_edit');
  assert.equal(engine.getMetrics().fileEditFrequency.total, 1);
});

test('a stale observation rolls over and the action goes into the new window', () => {
  const engine = new FlywheelLearningEngine();
  const previous = { timestamp: '2000-01-01T00:00:00.000Z', recentActions: [] };
  engine.observations.set('previous-session', [previous]);

  engine.recordAction('open_workspace', { workspace: 'mission-cockpit' });

  assert.equal(engine.observations.size, 2);
  assert.deepEqual(previous.recentActions, []);
  const current = [...engine.observations.values()].at(-1).at(-1);
  assert.equal(current.recentActions.length, 1);
  assert.equal(current.recentActions[0].type, 'open_workspace');
});

test('subsequent actions reuse the latest active window instead of the oldest session', () => {
  const engine = new FlywheelLearningEngine();
  const previous = { timestamp: '2000-01-01T00:00:00.000Z', recentActions: [] };
  const current = { timestamp: new Date().toISOString(), recentActions: [] };
  engine.observations.set('previous-session', [previous]);
  engine.observations.set('current-session', [current]);

  engine.recordAction('open_file', { filePath: 'one.mjs' });
  engine.recordAction('close_file', { filePath: 'one.mjs' });

  assert.equal(engine.observations.size, 2);
  assert.deepEqual(previous.recentActions, []);
  assert.deepEqual(current.recentActions.map(action => action.type), ['open_file', 'close_file']);
});

test('empty metrics are numeric zero and an empty time distribution', () => {
  const metrics = new FlywheelLearningEngine().getMetrics();

  assert.deepEqual(metrics.fileEditFrequency, { total: 0, uniqueFiles: 0 });
  assert.deepEqual(metrics.timeDistribution, {});
});

test('Map-backed edit counts are summed as numbers', () => {
  const engine = new FlywheelLearningEngine();
  engine._fileEditCounts = new Map([['first.mjs', 3], ['second.mjs', 4]]);

  assert.deepEqual(engine.getMetrics().fileEditFrequency, { total: 7, uniqueFiles: 2 });
});

test('time distribution consumes an ordinary iterable without Iterator Helpers', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['coding', 3_600_000], ['review', 1_800_000]]);
  engine._timeByArea.entries = function* entries() {
    yield ['coding', 3_600_000];
    yield ['review', 1_800_000];
  };
  const entries = engine._timeByArea.entries();
  Object.defineProperty(entries, 'map', { value: undefined });
  engine._timeByArea.entries = () => entries;

  assert.deepEqual(engine.getMetrics().timeDistribution, {
    coding: { totalMs: 3_600_000, formatted: '1h 0m' },
    review: { totalMs: 1_800_000, formatted: '30m 0s' },
  });
});

test('time-sink percentages use the total across all tracked areas', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['coding', 3_600_000], ['review', 1_800_000], ['navigation', 600_000]]);

  const sinks = engine._detectTimeSinks();

  assert.deepEqual(sinks.map(({ area, percentage }) => ({ area, percentage })), [
    { area: 'coding', percentage: 60 },
    { area: 'review', percentage: 30 },
  ]);
  assert.ok(sinks.every(sink => Number.isFinite(sink.percentage)));
});

test('zero tracked duration does not produce a time-sink percentage', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['idle', 0]]);

  assert.deepEqual(engine._detectTimeSinks(), []);
});

test('denied browser storage does not abort learning initialization', t => {
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args[0]));
  t.mock.method(globals.localStorage, 'getItem', () => {
    throw new Error('Storage access denied');
  });

  const engine = new FlywheelLearningEngine();

  assert.ok(engine.observationInterval);
  assert.deepEqual(engine.getMetrics().fileEditFrequency, { total: 0, uniqueFiles: 0 });
  assert.ok(warnings.some(message => message.includes('Daily analysis marker unavailable')));
});

test('full browser storage does not abort learning initialization', t => {
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args[0]));
  t.mock.method(globals.localStorage, 'setItem', () => {
    throw new Error('Storage quota exceeded');
  });

  const engine = new FlywheelLearningEngine();

  assert.ok(engine.observationInterval);
  assert.deepEqual(engine.getMetrics().timeDistribution, {});
  assert.ok(warnings.some(message => message.includes('Daily analysis marker unavailable')));
});

test('an immediate reload preserves file edits, elapsed time, and action history', () => {
  const engine = new FlywheelLearningEngine();

  engine.trackFileEdit('example.mjs');
  engine.trackTimeSpent('coding', 1_800_000);
  const reloaded = new FlywheelLearningEngine();

  assert.deepEqual(reloaded.getMetrics().fileEditFrequency, { total: 1, uniqueFiles: 1 });
  assert.deepEqual(reloaded.getMetrics().timeDistribution, {
    coding: { totalMs: 1_800_000, formatted: '30m 0s' },
  });
  const actions = [...reloaded.observations.values()].flat().flatMap(observation => observation.recentActions);
  assert.deepEqual(actions.map(action => action.type), ['file_edit', 'time_spent']);
  assert.deepEqual(actions.map(action => action.context), [
    { filePath: 'example.mjs', editType: 'modify' },
    { area: 'coding', duration: 1_800_000 },
  ]);
});

test('each action persists its counter and history together in one snapshot', t => {
  const engine = new FlywheelLearningEngine();
  const snapshots = [];
  t.mock.method(globals.localStorage, 'setItem', (key, value) => {
    stored.set(key, String(value));
    if (key === 'stephanos_flywheel_observations') snapshots.push(JSON.parse(value));
  });

  engine.trackFileEdit('example.mjs');
  engine.trackTimeSpent('coding', 5_000);

  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0]._fileEditCounts['example.mjs'], 1);
  assert.equal(Object.values(snapshots[0].observations).flat()[0].recentActions[0].type, 'file_edit');
  assert.equal(snapshots[1]._timeByArea.coding, 5_000);
  assert.equal(Object.values(snapshots[1].observations).flat()[0].recentActions.at(-1).type, 'time_spent');
});

test('direct actions and automatic observation captures remain durable', () => {
  const engine = new FlywheelLearningEngine();
  engine.recordAction('open_workspace', { workspace: 'mission-cockpit' });
  engine.captureCurrentState();

  const reloaded = new FlywheelLearningEngine();
  const observations = [...reloaded.observations.values()].flat();

  assert.equal(observations.length, 2);
  assert.deepEqual(observations.flatMap(observation => observation.recentActions).map(action => action.type), ['open_workspace']);
});
