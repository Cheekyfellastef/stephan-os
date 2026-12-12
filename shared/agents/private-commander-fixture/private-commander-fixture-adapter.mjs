import {createHash} from 'node:crypto';

export const intent = 'commander-fixture.verify.v1';
export const initial = 'stephanos-commander-canary:before:v1';
export const final = 'stephanos-commander-canary:after:v1';
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = val => typeof val === 'string' && /^[a-f0-9]{64}$/.test(val);
const key = val => typeof val === 'string' && /^[A-Za-z0-9._:-]{1,120}$/.test(val);
const outcome = (state, reason) => Object.freeze({state, reason});

function exactEnvelope(request) {
  if (request === null || typeof request !== 'object' || Object.getPrototypeOf(request) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(request);
  return keys.length === 1 && keys[0] === 'intent'
    && Object.getOwnPropertyDescriptor(request, 'intent')?.value === intent;
}

// Effect boundaries are provided by the incumbent private host. No listener, credentials,
// paths from chat, free text, default tool routing, scheduler or new custody store.
export function createPrivateCommanderFixtureAdapter(host) {
  for (const name of ['admit', 'runOnce', 'withExclusiveFixture', 'invoke', 'verifyBytes']) {
    if (typeof host?.[name] !== 'function') throw new TypeError('Private host dependency missing: ' + name);
  }
  return async function handle(request, transportContext) {
    if (!exactEnvelope(request)) return outcome('BLOCKED', 'UNRECOGNIZED_INTENT');
    let grant;
    try { grant = await host.admit(transportContext, intent); }
    catch { return outcome('BLOCKED', 'PRIVATE_ADMISSION_UNVERIFIED'); }
    if (grant?.authorized !== true || grant.surface !== 'dot-private' || grant.intent !== intent
        || !key(grant.principal) || !key(grant.recipient) || !key(grant.requestId)
        || !key(grant.fixtureId) || !digest(grant.sourceHeadDigest)) {
      return outcome('BLOCKED', 'PRIVATE_ADMISSION_UNVERIFIED');
    }
    // Use the authenticated identity, never a client-provided request or fixture ID.
    const binding = Object.freeze({ intent, principal: grant.principal, recipient: grant.recipient,
      requestId: grant.requestId, fixtureId: grant.fixtureId, sourceHeadDigest: grant.sourceHeadDigest });
    let receipt;
    try {
      receipt = await host.runOnce(binding, async () => {
        let editStarted = false;
        try {
          return await host.withExclusiveFixture(binding, async (fixture) => {
            const path = fixture?.path;
            if (fixture?.id !== binding.fixtureId || typeof path !== 'string' || !path
                || fixture.exclusive !== true || fixture.synthetic !== true) {
              return outcome('BLOCKED', 'FIXTURE_NOT_QUALIFIED');
            }
            const call = async (tool, args) => {
              const res = await host.invoke(binding, tool, Object.freeze(args));
              const value = res?.structuredContent;
              if (res?.isError !== false || value?.ok !== true || !digest(value.proofHash)
                  || value.vendorMeterRequired !== false || value.structuredContent?.path !== path) {
                throw new Error('Tool proof did not match');
              }
              return value;
            };
            const read = () => call('read_file', {path, offset: 0, length: 2});
            const inspect = async expected => {
              const observation = await host.verifyBytes(binding, fixture);
              return observation?.sameIdentity === true && observation.sha256 === sha(expected)
                && observation.length === Buffer.byteLength(expected);
            };
            const before = await read();
            if (before.contentText !== initial || before.structuredContent.totalLines !== 1
                || !await inspect(initial)) return outcome('BLOCKED', 'FIXTURE_BEFORE_MISMATCH');
            // Any exception or ambiguous receipt after this point retains custody, with no retry.
            editStarted = true;
            const edit = await call('edit_file', {path, oldString: initial, newString: final});
            if (edit.structuredContent.replacements !== 1 || edit.structuredContent.bytesWritten !== Buffer.byteLength(final)) {
              return outcome('UNKNOWN', 'EDIT_RECEIPT_UNVERIFIED');
            }
            const after = await read();
            if (after.contentText !== final || after.structuredContent.totalLines !== 1
                || !await inspect(final)) return outcome('UNKNOWN', 'INDEPENDENT_READBACK_UNVERIFIED');
            return Object.freeze({state: 'DONE', reason: 'FIXTURE_READ_EDIT_VERIFIED',
              proofs: Object.freeze([before.proofHash, edit.proofHash, after.proofHash]), finalDigest: sha(final)});
          });
        } catch {
          return editStarted ? outcome('UNKNOWN', 'EDIT_EXECUTION_UNVERIFIED')
            : outcome('BLOCKED', 'PRE_EDIT_VERIFICATION_FAILED');
        }
      });
    } catch { return outcome('UNKNOWN', 'CUSTODY_RESULT_UNVERIFIED'); }
    if (!receipt?.binding || Object.entries(binding).some(([k, v]) => receipt.binding[k] !== v)) {
      return outcome('UNKNOWN', 'CUSTODY_RESULT_UNVERIFIED');
    }
    receipt = receipt.result;
    // Project only approved fields. Even a bad host response must not disclose arbitrary output.
    if (receipt?.state === 'DONE' && receipt.reason === 'FIXTURE_READ_EDIT_VERIFIED'
      && receipt.finalDigest === sha(final) && Array.isArray(receipt.proofs)
      && receipt.proofs.length === 3 && receipt.proofs.every(digest)
      && new Set(receipt.proofs).size === 3) {
      return {state: 'DONE', reason: receipt.reason, proofs: [...receipt.proofs], finalDigest: receipt.finalDigest};
    }
    const known = {
      PENDING: ['ATTEMPT_IN_PROGRESS'],
      BLOCKED: ['FIXTURE_NOT_QUALIFIED', 'FIXTURE_BEFORE_MISMATCH', 'PRE_EDIT_VERIFICATION_FAILED', 'BINDING_CONFLICT'],
      UNKNOWN: ['EDIT_RECEIPT_UNVERIFIED', 'INDEPENDENT_READBACK_UNVERIFIED', 'EDIT_EXECUTION_UNVERIFIED', 'CUSTODY_RESULT_UNVERIFIED'],
    };
    if (typeof receipt?.state === 'string' && Object.hasOwn(known, receipt.state)
      && known[receipt.state].includes(receipt.reason)) return outcome(receipt.state, receipt.reason);
    return outcome('UNKNOWN', 'CUSTODY_RESULT_UNVERIFIED');
  };
}
