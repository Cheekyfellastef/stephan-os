// #1574 independent source-side native plan evidence comparator.
// Structural equality only. Never authenticates custody, signs or grants approval,
// installation, enrollment or machine authority. Not imported by native entry.
import { createHash } from 'node:crypto';
import { types } from 'node:util';

const MODULES = Object.freeze([
  "service.exe",
  "scripts\\build-sovereign-reviewer-installation-v1.mjs",
  "scripts\\reviewer-release-service.mjs",
  "scripts\\sovereign-reviewer-first-commissioning.mjs",
  "scripts\\sovereign-reviewer-preflight.mjs",
  "shared\\agents\\battleBridgeExecutionBoundaryV1.mjs",
  "shared\\agents\\battleBridgeGitProbeContextV1.mjs",
  "shared\\agents\\battleBridgeWindowsHosts.mjs",
  "shared\\agents\\closedLoopLearningV1.mjs",
  "shared\\agents\\codexDispatchQueue.mjs",
  "shared\\agents\\engineeringIncidentMethodMemoryV1.mjs",
  "shared\\agents\\executionReceiptV1.mjs",
  "shared\\agents\\localReviewCapabilityExamV1.mjs",
  "shared\\agents\\mainMovementTolerantOperatorAuthorizationV1.mjs",
  "shared\\agents\\operatorMergeApprovalGate.mjs",
  "shared\\agents\\operatorMergeBaseBindingV1.mjs",
  "shared\\agents\\operatorMergeReviewArtifactV1.mjs",
  "shared\\agents\\providerNeutralReviewV1.mjs",
  "shared\\agents\\qualifiedSpecialistReviewV1.mjs",
  "shared\\agents\\sharedAgentWorkspace.mjs",
  "shared\\agents\\sharedAgentWorkspaceStore.mjs",
  "shared\\agents\\sharedWorkspaceRuntimeConfig.mjs",
  "shared\\agents\\sovereignCalibrationV1.mjs",
  "shared\\agents\\sovereignInstalledReviewerProfileV1.mjs",
  "shared\\agents\\sovereignQualifiedSpecialistEnrollmentV1.mjs",
  "shared\\agents\\sovereignSpecialistAuthorityClosureV1.json",
  "shared\\agents\\sovereignQualifiedSpecialistReviewV1.mjs",
  "shared\\agents\\sovereignReviewCoverageV1.mjs",
  "shared\\agents\\sovereignWindowsCalibrationV1.mjs"
]);
const INPUTS = Object.freeze([
  "mode.txt",
  "permit.json",
  "operator.sig",
  "snapshot.json",
  "qualification.bin",
  "package.ps1",
  "confirm-sovereign-reviewer-first-install.ps1",
  "authority.json",
  "authority.sig"
]);
const FIELDS = ['machine','head','expiry','now','git','moduleDigests','inputDigests'];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const hex = (value,size) => typeof value === 'string' &&
  value.length === size && !/[^a-f0-9]/.test(value);
const isData = d => d && Object.hasOwn(d,'value');

function observation(value) {
  if (!value || typeof value !== 'object' || types.isProxy(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const d = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(d).length !== FIELDS.length ||
      !FIELDS.every(k => isData(d[k]))) return null;
  return Object.fromEntries(FIELDS.map(k => [k,d[k].value]));
}
function digestArray(value,length) {
  if (!value || types.isProxy(value) || !Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Array.prototype ||
      Object.getOwnPropertyDescriptor(value,'length')?.value !== length) return null;
  const d = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(d).length !== length+1) return null;
  const out = [];
  for (let i=0;i<length;i++) {
    if (!isData(d[i]) || !hex(d[i].value,64)) return null;
    out.push(d[i].value);
  }
  return out;
}
function planBytes(value) {
  if (!value || types.isProxy(value) || !Buffer.isBuffer(value) ||
      Object.getPrototypeOf(value) !== Buffer.prototype) return null;
  const proto = Object.getPrototypeOf(Uint8Array.prototype);
  const backing = Object.getOwnPropertyDescriptor(proto,'buffer').get.call(value);
  const offset = Object.getOwnPropertyDescriptor(proto,'byteOffset').get.call(value);
  const length = Object.getOwnPropertyDescriptor(proto,'byteLength').get.call(value);
  if (length<1 || length>16384 || types.isSharedArrayBuffer(backing)) return null;
  return Buffer.from(new Uint8Array(backing,offset,length));
}

// Observations must be independently authenticated by the future protected
// owner. Even true here says only that the two supplied byte estates agree.
export function compareNativeReleasePlanEvidenceV1(raw,mode,observed) {
  try {
    if (mode !== 'PROVISION' && mode !== 'COUNTERSIGN') return false;
    const bytes = planBytes(raw), o = observation(observed);
    if (!bytes || !o || typeof o.machine !== 'string' || o.machine.length<1 ||
        o.machine.length>255 || /[\r\n\0]/.test(o.machine) || !o.machine.isWellFormed() ||
        !hex(o.head,40) || !hex(o.git,64) || typeof o.expiry !== 'string' ||
        !/^[1-9][0-9]{9}$/.test(o.expiry) || o.expiry.length!==10 ||
        !Number.isSafeInteger(o.now) || +o.expiry<=o.now || +o.expiry>o.now+3600) return false;
    const m=digestArray(o.moduleDigests,MODULES.length);
    const p=digestArray(o.inputDigests,mode==='PROVISION'?1:INPUTS.length);
    if (!m || !p || p[0]!==sha256(mode)) return false;
    const expected=Buffer.from(['Stephanos.FirstReleaseSigner.v1','Cheekyfellastef/stephan-os',
      o.machine,mode,o.head,o.expiry,'C:\\Program Files\\Git\\cmd\\git.exe '+o.git,
      ...MODULES.map((name,i)=>name+' '+m[i]),
      ...INPUTS.slice(0,p.length).map((name,i)=>name+' '+p[i]),''].join('\n'));
    return bytes.equals(expected);
  } catch { return false; }
}
