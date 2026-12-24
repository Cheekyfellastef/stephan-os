import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialWorkspaceTelemetryRecorderV1 } from '../apps/spatial-bridge/spatial-telemetry-client.mjs';

const step = 1000 / 90;
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8);

async function measure(t, timestamps) {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('isolated: no backend'); });
  const recorder = await createSpatialWorkspaceTelemetryRecorderV1({
    now: () => 0,
    rendererSourceHead: '',
    cryptoRef: { randomUUID: () => 'pacing-fixture' },
  });
  for (const time of timestamps) recorder.recordFrame({ time, poseAvailable: true, viewCount: 2 });
  const frame = recorder.snapshot().frame;
  assert.equal(frame.count, timestamps.length);
  assert.equal(frame.poseFrames, timestamps.length);
  assert.equal(frame.maxViewCount, 2);
  return frame;
}

test('regular 90-Hz callback timestamps retain timing and stereo counts', async t => {
  const f = await measure(t, [100, 100 + step, 100 + 2 * step]);
  approx(f.averageFrameMs, step); approx(f.maxFrameMs, step); approx(f.estimatedFps, 90);
});

test('duplicate and backwards timestamps cannot invent a pacing spike', async t => {
  const f = await measure(t, [100, 100 + step, 100 + step, 100 + 2 * step, 100 + 0.3 * step, 100 + 3 * step]);
  approx(f.averageFrameMs, step); approx(f.maxFrameMs, step); approx(f.estimatedFps, 90);
});

test('malformed timestamps are inert but a genuine skipped callback stays visible', async t => {
  const f = await measure(t, [100, null, '0', 100 + step, 100 + 3 * step]);
  approx(f.averageFrameMs, 1.5 * step); approx(f.maxFrameMs, 2 * step); approx(f.estimatedFps, 60);
});
