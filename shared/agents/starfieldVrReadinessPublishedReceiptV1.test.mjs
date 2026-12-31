import assert from 'node:assert/strict';
import test from 'node:test';

import { STARFIELD_VR_READINESS_OPERATION } from './starfieldVrBattleBridgeMailboxV1.mjs';
import {
  createSanitizedMailboxReceiptProjection,
  serializeBoundedReceiptJson,
} from '../../scripts/battle-bridge-github-command-mailbox.mjs';

const HEAD = 'a7c77126d301c955e349817a7937ce83eb19764c';

test('published Starfield readiness receipt preserves bounded blocker truth without local paths', () => {
  const requestId = 'starfield-vr-readiness-published-receipt-0001';
  const receipt = {
    schemaVersion: 'stephanos.battle-bridge-github-command-receipt.v1',
    requestId,
    operation: STARFIELD_VR_READINESS_OPERATION,
    state: 'DONE',
    expectedHead: HEAD,
    result: {
      ok: true,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: STARFIELD_VR_READINESS_OPERATION,
      requestId,
      result: {
        ok: true,
        finalVerdict: 'STARFIELD_VR_LAUNCH_BLOCKED',
        expectedHead: HEAD,
        sourceHead: HEAD,
        launchReady: false,
        launchAllowed: false,
        selectedProvider: 'STEAMVR_OPENXR',
        blockers: ['STARFIELD_VR_PROFILE_MISSING'],
        warnings: ['META_LINK_NOT_OBSERVED'],
        receiptWritten: true,
        receiptPath: 'C:\\Users\\Stephan\\private\\starfield-readiness.json',
        providerReadiness: [
          { provider: 'starfield2vr', selectedProvider: 'starfield2vr', verdict: 'STARFIELD_VR_LAUNCH_READY', launchReady: true, launchAllowed: true, receiptWritten: true, blockers: [], warnings: ['INPUT_ACCEPTANCE_NOT_PROVEN'], profilePath: 'C:\\Users\\Stephan\\private\\fourth.json' },
          { provider: 'mutar-openxr', selectedProvider: 'mutar-openxr', verdict: 'STARFIELD_VR_LAUNCH_BLOCKED', launchReady: false, launchAllowed: false, receiptWritten: true, blockers: ['GAME_VERSION_MISMATCH', 'C:\\Users\\Stephan\\private\\game.exe'], stdout: 'private stdout' },
          { provider: 'untrusted-provider', launchReady: true, privateData: 'must not survive' },
        ],
      },
    },
  };

  const projected = createSanitizedMailboxReceiptProjection(receipt);
  const serialized = serializeBoundedReceiptJson(receipt);

  assert.equal(projected.operationResult.finalVerdict, 'STARFIELD_VR_LAUNCH_BLOCKED');
  assert.equal(projected.operationResult.launchReady, false);
  assert.equal(projected.operationResult.launchAllowed, false);
  assert.equal(projected.operationResult.selectedProvider, 'STEAMVR_OPENXR');
  assert.deepEqual(projected.operationResult.blockers, ['STARFIELD_VR_PROFILE_MISSING']);
  assert.deepEqual(projected.operationResult.warnings, ['META_LINK_NOT_OBSERVED']);
  assert.equal(projected.operationResult.receiptWritten, true);
  assert.deepEqual(projected.operationResult.providerReadiness, [
    { provider: 'mutar-openxr', launchReady: false, launchAllowed: false, blockers: ['GAME_VERSION_MISMATCH'], warnings: [], receiptWritten: true },
    { provider: 'starfield2vr', launchReady: true, launchAllowed: false, blockers: [], warnings: ['INPUT_ACCEPTANCE_NOT_PROVEN'], receiptWritten: true },
  ]);
  assert.match(serialized, /STARFIELD_VR_PROFILE_MISSING/);
  assert.match(serialized, /META_LINK_NOT_OBSERVED/);
  assert.doesNotMatch(`${JSON.stringify(projected)}${serialized}`, /C:\\Users\\Stephan/i);
  assert.match(serialized, /starfield2vr/);
  assert.doesNotMatch(`${JSON.stringify(projected)}${serialized}`, /private stdout|untrusted-provider|must not survive/);
});

test('ambiguous or relabelled provider proofs cannot become a green public readiness record', () => {
  const projected = createSanitizedMailboxReceiptProjection({
    operation: STARFIELD_VR_READINESS_OPERATION, expectedHead: HEAD,
    result: { ok: true, result: { providerReadiness: [
      { provider: 'starfield2vr', selectedProvider: 'mutar-openxr', verdict: 'STARFIELD_VR_LAUNCH_READY', launchReady: true },
      { provider: 'vorpx', selectedProvider: 'vorpx', verdict: 'STARFIELD_VR_LAUNCH_READY', launchReady: true },
      { provider: 'vorpx', selectedProvider: 'vorpx', verdict: 'STARFIELD_VR_LAUNCH_BLOCKED', launchReady: false },
    ] } },
  });
  assert.equal(projected.operationResult.providerReadiness.some((item) => item.provider === 'vorpx'), false);
  const fourth = projected.operationResult.providerReadiness.find((item) => item.provider === 'starfield2vr');
  assert.equal(fourth.launchReady, false);
  assert.equal(fourth.launchAllowed, false);
});
