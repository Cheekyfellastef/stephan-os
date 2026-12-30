// Local producer library only. No CLI, key files, registry writer or network.
// A possession proof cannot establish OS isolation or approve a trust change.
import { createHash, createPublicKey, randomBytes, verify, webcrypto } from 'node:crypto';
import { SOVEREIGN_SPECIALIST_COMMENT_MARKER_V1 as marker, validateSovereignQualifiedSpecialistArtifactV1 as validate,
  sovereignSpecialistArtifactPayloadSha256V1 as payloadHash, checkSpecialistEnrollmentFieldsV1, prepareSpecialistReviewerInputV1,
  sovereignSpecialistCanonicalV1 as canonical, sovereignSpecialistDigestV1 as hashObject,
  sovereignSpecialistSignatureInputV1 as input } from './sovereignQualifiedSpecialistReviewV1.mjs';

const schema = 'stephanos.specialist-enrollment-possession.v1';
const roles = ['reviewer', 'auditor', 'witness'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const copy = value => JSON.parse(canonical(value));
const check = (ok, reason) => { if (!ok) throw Error(reason); };
const shaPattern = /^[a-f0-9]{64}$/;
const current = challenge => {
  const now = Date.now();
  check(challenge.schemaVersion === schema && shaPattern.test(challenge.nonce)
    && shaPattern.test(challenge.proposalSha256) && Number.isSafeInteger(challenge.created)
    && challenge.created <= now && now - challenge.created < 300000, 'CHALLENGE_NOT_CURRENT');
};

function pins(record, artifacts) {
  checkSpecialistEnrollmentFieldsV1(record);
  // Include an already independently commissioned fourth root in the original
  // proposal. Possession never substitutes for its policy review or approval.
  const root = record.outOfBandAuditor;
  if (root !== null) {
    check(root && Object.keys(root).sort().join(',') === 'commissioningProofSha256,key,principal,principalSha256'
      && typeof root.principal === 'string' && /^[a-z][a-z0-9._:-]{3,119}$/.test(root.principal)
      && shaPattern.test(root.principalSha256) && shaPattern.test(root.commissioningProofSha256)
      && roles.every(role => record[role+'Principal'] !== root.principal &&
        record[role+'PrincipalSha256'] !== root.principalSha256), 'INDEPENDENT_ROOT_REQUIRED');
  }
  const ids = new Set(), fingerprints = new Set(), keys = new Map();
  for (const role of (root === null ? roles : [...roles,'root'])) {
    const pin = role === 'root' ? root.key : record.keys[role];
    check(pin && Object.keys(pin).sort().join(',') === 'artifactSha256,keyId,spkiSha256'
      && typeof pin.keyId === 'string' && /^[a-z][a-z0-9._:-]{3,119}$/.test(pin.keyId)
      && !ids.has(pin.keyId) && !fingerprints.has(pin.spkiSha256)
      && Object.hasOwn(artifacts, pin.keyId), 'DISTINCT_ROLE_KEYS_REQUIRED');
    const pem = artifacts[pin.keyId];
    check(typeof pem === 'string' && pem.length <= 4096 && pem.startsWith('-----BEGIN PUBLIC KEY-----')
      && sha(pem) === pin.artifactSha256, 'PUBLIC_ARTIFACT_MISMATCH');
    const key = createPublicKey(pem);
    check(key.asymmetricKeyType === 'ed25519' && key.export({type:'spki',format:'pem'}) === pem
      && sha(key.export({type:'spki',format:'der'})) === pin.spkiSha256, 'PUBLIC_PIN_MISMATCH');
    ids.add(pin.keyId);
    fingerprints.add(pin.spkiSha256);
    keys.set(role, key);
  }
  check(Object.keys(artifacts).length === keys.size, 'UNEXPECTED_KEY');
  return keys;
}

async function signChecked(key, bytes, publicKey) {
  check(key instanceof CryptoKey && key.type === 'private' && !key.extractable
    && key.algorithm.name === 'Ed25519' && key.usages.length === 1 && key.usages[0] === 'sign',
  'NONEXPORTABLE_SIGNING_HANDLE_REQUIRED');
  const sig = Buffer.from(await webcrypto.subtle.sign('Ed25519', key, bytes));
  check(verify(null, bytes, publicKey, sig), 'ROLE_KEY_MISMATCH');
  return sig.toString('base64');
}
const message = (challenge, role) => input(schema, { challenge, role });

// The initiator retains this single-use verifier. Only the challenge travels.
// A process restart invalidates the ceremony. No external challenge is imported.
export function beginSpecialistEnrollmentV1(candidate, publicKeys) {
  const record = copy(candidate), artifacts = copy(publicKeys);
  const keys = pins(record, artifacts);
  const challenge = Object.freeze({schemaVersion:schema, created:Date.now(),
    nonce:randomBytes(32).toString('hex'), proposalSha256:hashObject({record, artifacts})});
  let spent = false;
  return Object.freeze({challenge, finish(responses) {
    check(!spent, 'CHALLENGE_SPENT');
    spent = true;
    current(challenge);
    checkSpecialistEnrollmentFieldsV1(record);
    check(Array.isArray(responses) && responses.length === keys.size, 'MISSING_PROOF');
    const proofs = copy(responses);
    for (const role of keys.keys()) {
      const proof = proofs.find(p => p.role === role);
      check(proof && Object.keys(proof).sort().join(',') === 'role,signatureBase64'
        && typeof proof.signatureBase64 === 'string' && proof.signatureBase64.length === 88, 'MISSING_PROOF');
      const bytes = Buffer.from(proof.signatureBase64, 'base64');
      check(bytes.toString('base64') === proof.signatureBase64 && verify(null, message(challenge, role),
        keys.get(role), bytes), 'INVALID_POSSESSION_PROOF');
    }
    return {state:'POSSESSION_VERIFIED_PENDING_INDEPENDENT_APPROVAL', record, artifacts,
      challenge, proofs, enrolled:false, qualified:false, reviewerEnrollmentAuthority:false};
  }});
}

// Each principal must supply its own independently checked public proposal.
export async function proveSpecialistPossessionV1(role, request, candidate, publicKeys, key) {
  const challenge = copy(request), record = copy(candidate), artifacts = copy(publicKeys);
  current(challenge);
  check(Object.keys(challenge).sort().join(',') === 'created,nonce,proposalSha256,schemaVersion'
    && (roles.includes(role) || (role === 'root' && record.outOfBandAuditor !== null))
    && challenge.proposalSha256 === hashObject({record, artifacts}), 'PROPOSAL_MISMATCH');
  const publicKey = pins(record, artifacts).get(role);
  return {role, signatureBase64:await signChecked(key, message(challenge, role), publicKey)};
}

// Only the reviewer's contribution. Never manufacture auditor consent, native
// execution evidence, the durable replay witness or out-of-band approval.
export async function signSpecialistReviewV1(unsignedCore, liveExpected, key) {
  const core = copy(unsignedCore), expected = copy(liveExpected);
  const prepared = prepareSpecialistReviewerInputV1(core, expected);
  // Leave space within the 60 KiB carrier for the three independent envelopes,
  // signatures, digest and Markdown. The final exact byte count is checked below.
  check(Buffer.byteLength(canonical(core)) <= 56 * 1024, 'SIGNATURE_CARRIER_BUDGET');
  const signature = await signChecked(key, prepared.bytes, prepared.reviewerPublicKey);
  // Reject expiry across the asynchronous signing boundary.
  const fresh = prepareSpecialistReviewerInputV1(core, expected);
  check(fresh.binding === prepared.binding && fresh.bytes.equals(prepared.bytes), 'REVIEW_CHANGED');
  return {reviewBindingSha256:fresh.binding, reviewerSignatureBase64:signature,
    qualified:false, mergeAuthority:false};
}

// The trusted collector must refresh the binding after all roles have finished.
// This function cannot publish a comment, approve a change or write a journal.
export async function assembleSpecialistReviewV1(parts, refreshExpected) {
  const artifact = copy(parts);
  check(!Object.hasOwn(artifact, 'payloadSha256') && typeof refreshExpected === 'function',
    'FRESH_SOURCE_REQUIRED');
  artifact.payloadSha256 = payloadHash(artifact);
  const expected = copy(await refreshExpected());
  check(Array.isArray(expected.paths) && expected.paths.length > 0 && expected.sovereignSourceBinding,
    'FRESH_SOURCE_REQUIRED');
  const result = validate(artifact, expected);
  check(result.valid && result.liveSourceBindingVerified, result.blockers[0] || 'REVIEW_UNPROVEN');
  const body = marker + '\n```json\n' + canonical(artifact) + '\n```';
  check(Buffer.byteLength(body) <= 60 * 1024, 'SIGNATURE_CARRIER_BUDGET');
  return Object.freeze({body, published:false, mergeAuthority:false});
}
