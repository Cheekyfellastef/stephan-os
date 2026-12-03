import { createHash } from 'node:crypto';
import { types } from 'node:util';

export const POST_SYNC_OPENCLAW_ADOPTION_SCHEMA = 'stephanos.post-sync-openclaw-source-adoption.v1';
export const POST_SYNC_OPENCLAW_PLUGIN_ID = 'stephanos-builder-provider';
export const POST_SYNC_OPENCLAW_HOST_VERSION = '2026.11.6';
export const POST_SYNC_OPENCLAW_PACKAGE_PATH = 'integrations/openclaw/stephanos-builder-provider';
const ADOPTION_INPUTS = Object.freeze({
  entry: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/index.js`,
  'oc1-provider': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc1-gateway-provider.mjs`,
  'oc1-scout': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc1-repository-scout.mjs`,
  'oc2-provider': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc2-gateway-provider.mjs`,
  'oc2-runner': `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/lib/oc2-deterministic-test-build.mjs`,
  manifest: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/openclaw.plugin.json`,
  package: `${POST_SYNC_OPENCLAW_PACKAGE_PATH}/package.json`,
  // OC2 imports the canonical sync policy, which imports this projector.
  // These shared inputs require the same fresh native module owner under the
  // stable canonical tree. They are not included in the package digest claim.
  'sync-policy': 'scripts/battle-bridge-github-sync-policy.mjs',
  'adoption-contract': 'shared/agents/postSyncPluginSourceAdoptionV1.mjs',
});
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);

function own(value, keys) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) || types.isProxy(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Reflect.ownKeys(descriptors).some(key => typeof key !== 'string')
      || Object.keys(descriptors).sort().join(',') !== [...keys].sort().join(',')) return null;
    const result = Object.create(null);
    for (const key of keys) {
      if (!Object.hasOwn(descriptors[key], 'value')) return null;
      result[key] = descriptors[key].value;
    }
    return result;
  } catch { return null; }
}

function dataArray(value, max) {
  try {
    if (!Array.isArray(value) || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
    const fields = Object.getOwnPropertyDescriptors(value);
    const length = fields.length?.value;
    if (!Number.isSafeInteger(length) || length > max || Reflect.ownKeys(fields).length !== length + 1) return null;
    const rows = [];
    for (let i = 0; i < length; i++) {
      if (!Object.hasOwn(fields[i] || {}, 'value')) return null;
      rows.push(fields[i].value);
    }
    return rows;
  } catch { return null; }
}

function iso(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function postSyncOpenClawPathSetSha256(paths) {
  const entries = dataArray(paths, 4000);
  if (!entries || entries.some(value => typeof value !== 'string')) return '';
  return createHash('sha256').update(JSON.stringify([...new Set(entries)].sort())).digest('hex');
}

// This is one explicit package, not an OpenClaw-wide exception. The native
// adapter cannot turn a neighbouring plugin, wrapper or updater into a target.
export function getPostSyncOpenClawAdoptionScope(paths) {
  const entries = dataArray(paths, Object.keys(ADOPTION_INPUTS).length);
  if (!entries?.length || entries.some(value => typeof value !== 'string') || new Set(entries).size !== entries.length) return null;
  const ids = [];
  for (const filename of entries) {
    const found = Object.entries(ADOPTION_INPUTS).find(([, source]) => filename === source);
    if (!found) return null;
    ids.push(found[0]);
  }
  return Object.freeze({ coveredPathIds: Object.freeze(ids.sort()), pathCount: ids.length,
    pathSetSha256: postSyncOpenClawPathSetSha256(entries) });
}

export function projectPostSyncOpenClawGatewayIdentity(value) {
  const gateway = own(value, ['processId', 'startedAtUtc', 'ownerSidSha256',
    'executableSha256', 'entrySha256', 'configSha256', 'version']);
  if (!gateway || !Number.isSafeInteger(gateway.processId) || gateway.processId <= 0 || gateway.processId > 0xffffffff
    || gateway.version !== POST_SYNC_OPENCLAW_HOST_VERSION
    || !matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}Z$/, gateway.startedAtUtc)
    || !iso(gateway.startedAtUtc.slice(0, 23) + 'Z')
    || ['ownerSidSha256', 'executableSha256', 'entrySha256', 'configSha256'].some(key => !matches(DIGEST, gateway[key]))) return null;
  return Object.freeze({ ...gateway });
}

// Durable settlement validates the historical transaction and its exact scope.
// Only the real adapter performs a fresh authenticated observation/reload. This
// projector grants no native execution, capability consent or receipt authorship.
export function projectPostSyncOpenClawAdoptionProof(value, expectedHead, {
  pathCount, pathSetSha256, nowMs, requireFresh = false,
} = {}) {
  const p = own(value, ['schemaVersion', 'sourceHead', 'sourceTree', 'pluginId', 'coveredPathIds',
    'expectedPackageSourceDigest', 'loadedPackageSourceDigest', 'manifestSha256', 'gateway', 'runtime',
    'startedAtUtc', 'completedAtUtc', 'verifiedAtUtc']);
  if (!p || !matches(SHA, expectedHead) || p.schemaVersion !== POST_SYNC_OPENCLAW_ADOPTION_SCHEMA
    || p.sourceHead !== expectedHead || !matches(SHA, p.sourceTree) || p.pluginId !== POST_SYNC_OPENCLAW_PLUGIN_ID
    || !matches(DIGEST, p.expectedPackageSourceDigest) || p.loadedPackageSourceDigest !== p.expectedPackageSourceDigest
    || !matches(DIGEST, p.manifestSha256)) return null;
  const ids = dataArray(p.coveredPathIds, Object.keys(ADOPTION_INPUTS).length);
  if (!ids?.length || ids.length !== pathCount || new Set(ids).size !== ids.length
    || ids.some((id, i) => typeof id !== 'string' || !Object.hasOwn(ADOPTION_INPUTS, id) || (i && ids[i - 1] >= id))
    || postSyncOpenClawPathSetSha256(ids.map(id => ADOPTION_INPUTS[id])) !== pathSetSha256) return null;
  const gateway = projectPostSyncOpenClawGatewayIdentity(p.gateway);
  if (!gateway) return null;
  const runtime = own(p.runtime, ['operationId', 'generationBefore', 'generationAfter', 'instanceIdBefore', 'instanceIdAfter', 'selectedEntry']);
  if (!runtime || !matches(UUID, runtime.operationId) || !matches(UUID, runtime.instanceIdBefore)
    || !matches(UUID, runtime.instanceIdAfter) || runtime.instanceIdBefore === runtime.instanceIdAfter
    || !Number.isSafeInteger(runtime.generationBefore) || runtime.generationBefore < 0
    || !Number.isSafeInteger(runtime.generationAfter) || runtime.generationAfter <= runtime.generationBefore
    || runtime.selectedEntry !== 'index.js') return null;
  if (![p.startedAtUtc, p.completedAtUtc, p.verifiedAtUtc].every(iso)) return null;
  const start = Date.parse(p.startedAtUtc), complete = Date.parse(p.completedAtUtc), verified = Date.parse(p.verifiedAtUtc);
  if (Date.parse(gateway.startedAtUtc) > start || complete < start || complete - start > 180_000 || verified < complete
    || (requireFresh && (!Number.isFinite(nowMs) || verified > nowMs + 2_000 || verified < nowMs - 15_000))) return null;
  return Object.freeze({ ...p, coveredPathIds: Object.freeze(ids), gateway: Object.freeze({ ...gateway }),
    runtime: Object.freeze({ ...runtime }) });
}
