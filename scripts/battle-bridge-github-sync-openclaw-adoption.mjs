#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classifyDirt } from './battle-bridge-github-sync-policy.mjs';
import { createSharedWorkspaceStatusRecord, writeAtomicJson } from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  getPostSyncOpenClawAdoptionScope, projectPostSyncOpenClawAdoptionProof, projectPostSyncOpenClawGatewayIdentity,
  POST_SYNC_OPENCLAW_ADOPTION_SCHEMA, POST_SYNC_OPENCLAW_HOST_VERSION,
  POST_SYNC_OPENCLAW_PACKAGE_PATH, POST_SYNC_OPENCLAW_PLUGIN_ID,
} from '../shared/agents/postSyncPluginSourceAdoptionV1.mjs';

const SHA = /^[a-f0-9]{40}$/;
const HEX = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
const JOURNAL_SCHEMA = 'stephanos.post-sync-openclaw-adoption-attempt.v1';
const INSPECTOR_FILE = 'plugin-generation-source-inspection-CZIZeBte.mjs';
const INSPECTOR_SHA256 = 'a719805a664ca6e5713033462993e188a7748658159c0cb6c83e78bb55deffb4';
const LIFECYCLE_CLIENT_FILE = 'plugins-lifecycle-client-CS0-dLwy.mjs';
const LIFECYCLE_CLIENT_SHA256 = 'e983f3a3a065d6cf598dba9bf98f4db394caef094e57e0fd6ebe4bb33dae0c41';
const SCRIPT_PATH = 'scripts/battle-bridge-github-sync-openclaw-adoption.mjs';
const OBSERVER_PATH = 'scripts/windows/observe-post-sync-openclaw-gateway.ps1';
const BLOCKED = blocker => Object.freeze({ ok: false, blocker, exactHeadProofOk: false });
const fixedPlugin = POST_SYNC_OPENCLAW_PLUGIN_ID;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const equalData = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const activeOwnerCalls = new Set();

async function readAttempt(filename) {
  try {
    const metadata = await lstat(filename);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > 64 * 1024) return {};
    const row = JSON.parse(await readFile(filename, 'utf8'));
    return row.schemaVersion === 'shared-agent-workspace-record.v1' && row.kind === 'stephanos.shared_workspace.status'
      && row.statusId === 'post-sync-openclaw-adoption-current' ? row.adoptionAttempt || {} : {};
  } catch (error) { return error?.code === 'ENOENT' ? null : {}; }
}

async function writeAttempt(paths, record, timestampUtc) {
  const result = await writeAtomicJson(paths.workspaceRoot, ['status', 'post-sync-openclaw-adoption-current.json'], {
    ...createSharedWorkspaceStatusRecord({ statusId: 'post-sync-openclaw-adoption-current',
      participantId: 'mission-orchestrator', timestampUtc, status: record.phase,
      summary: 'Existing OpenClaw plugin source adoption transaction' }), adoptionAttempt: record,
  }, { repoRoot: paths.repoRoot, durable: true });
  if (result?.ok !== true) throw new Error('OpenClaw adoption publication failed');
  return result;
}

async function ownsPostSyncLock(paths, pid) {
  try {
    const filename = path.join(paths.workspaceRoot, 'locks', 'post-sync-runtime-refresh.lock');
    const metadata = await lstat(filename);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > 1024) return false;
    const owner = JSON.parse(await readFile(filename, 'utf8'));
    const acquired = typeof owner.acquiredAtUtc === 'string' ? Date.parse(owner.acquiredAtUtc) : NaN;
    return owner.pid === pid && Number.isFinite(acquired) && acquired <= Date.now() + 2_000;
  } catch { return false; }
}

function canonicalPaths(env = process.env) {
  const home = path.resolve(env.USERPROFILE || '');
  return { repoRoot: path.join(home, 'Documents', 'GitHub', 'stephan-os'),
    workspaceRoot: path.join(home, 'Documents', 'Stephanos-openclaw-workspace'),
    hostRoot: path.resolve(env.APPDATA || '', 'npm', 'node_modules', 'openclaw') };
}

function run(command, args, { spawnSyncFn = spawnSync, cwd, env = process.env, timeout = 15_000 } = {}) {
  const row = spawnSyncFn(command, args, { cwd, env, shell: false, windowsHide: true,
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout, maxBuffer: 2 * 1024 * 1024 });
  return { ok: !row?.error && row?.status === 0, stdout: String(row?.stdout || '') };
}

// Never salvage a success-looking line from warnings, a failed command or a
// timed-out mutation. The native RPC/observer must return one complete object.
function jsonResult(result) {
  if (!result?.ok || result.stdout.length > 2 * 1024 * 1024) return null;
  try {
    const payload = JSON.parse(result.stdout.trim());
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch { return null; }
}

function sourcePass(row, head) {
  return row?.ok === true && row.sourceHead === head && matches(SHA, row.sourceTree)
    && matches(HEX, row.packageSourceDigest) && matches(HEX, row.manifestSha256)
    && row.hostVersion === POST_SYNC_OPENCLAW_HOST_VERSION;
}

function retention(payload, { requireIdle = false } = {}) {
  const row = payload?.runtimeRetention;
  if (payload?.plugin?.id !== fixedPlugin || !row || row.pluginId !== fixedPlugin
    || !matches(UUID, row.instanceId) || !Number.isSafeInteger(row.generation) || row.generation < 0
    || row.acceptingCalls !== true || row.replacementPending !== false || row.disposing !== false
    || !Number.isSafeInteger(row.total) || row.total < 0 || !Number.isSafeInteger(row.omitted) || row.omitted < 0
    || !Array.isArray(row.references) || row.references.length + row.omitted !== row.total
    || (requireIdle && row.total !== 0)) return null;
  // Owner/session/reference contents never leave the native adapter.
  return { instanceId: row.instanceId, generation: row.generation };
}

function reloadReceipt(payload, expectedDigest, expectedEntry, before) {
  const row = payload?.runtime;
  if (payload?.ok !== true || payload.restartRequired !== false
    || (payload.warnings !== undefined && (!Array.isArray(payload.warnings) || payload.warnings.length))
    || !equalData(payload.pluginIds, [fixedPlugin]) || !row
    || Object.keys(row).sort().join(',') !== 'generation,operationId,pluginIds,selectedEntries,sourceDigests'
    || !equalData(row.pluginIds, [fixedPlugin])
    || !equalData(Object.keys(row.sourceDigests || {}), [fixedPlugin]) || row.sourceDigests[fixedPlugin] !== expectedDigest
    || !equalData(Object.keys(row.selectedEntries || {}), [fixedPlugin])
    || typeof row.selectedEntries[fixedPlugin] !== 'string'
    || path.resolve(row.selectedEntries[fixedPlugin]).toLowerCase() !== path.resolve(expectedEntry).toLowerCase()
    || !Number.isSafeInteger(row.generation) || row.generation <= before.generation
    || !matches(UUID, row.operationId)) return null;
  return { operationId: row.operationId, generation: row.generation };
}

function unsafeEnvironment(env) {
  // These would redirect the CLI away from the observed canonical local host.
  return ['OPENCLAW_CONFIG_PATH', 'OPENCLAW_STATE_DIR', 'OPENCLAW_PROFILE', 'OPENCLAW_GATEWAY_URL',
    'OPENCLAW_GATEWAY_PORT', 'OPENCLAW_HOME'].some(key => typeof env[key] === 'string' && env[key].trim() !== '');
}

export function createFixedOpenClawAdoptionAdapter({ spawnSyncFn = spawnSync, env = process.env,
  platform = process.platform } = {}) {
  const paths = canonicalPaths(env);
  const enabled = platform === 'win32' && !unsafeEnvironment(env);
  const child = (args, timeout) => !enabled ? null : jsonResult(run(process.execPath,
    [path.join(paths.repoRoot, SCRIPT_PATH), ...args], { cwd: paths.repoRoot, env, spawnSyncFn, timeout }));
  return Object.freeze({
    async observeSource(head) {
      if (!enabled || !matches(SHA, head)) return null;
      return child(['--observe-source', head], 30_000);
    },
    async observeGateway() {
      if (!enabled) return null;
      return jsonResult(run('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(paths.repoRoot, OBSERVER_PATH)], { cwd: paths.repoRoot, env, spawnSyncFn, timeout: 20_000 }));
    },
    async inspectPlugin() { return child(['--inspect-runtime'], 15_000); },
    async reloadPlugin(expectedDigest, binding) {
      if (!matches(HEX, expectedDigest) || !matches(SHA, binding?.sourceHead)
        || !matches(UUID, binding?.attemptId)) return null;
      // Original host owns its lease, capability consent, drains, commit and
      // captured-source check. No wait, force, arbitrary target or consent flag.
      return child(['--reload-runtime', binding.sourceHead, expectedDigest, binding.attemptId], 60_000);
    },
  });
}

// Source inspection is a separate bounded child and uses the installed host's
// exact capture implementation. It never evaluates the plugin or calls a model.
// Directory packages omit entryFile: specifying index.js would instead hash a
// selective standalone capture and would not match the real loader's receipt.
export async function observeCanonicalOpenClawPackageSource({ expectedHead, env = process.env,
  platform = process.platform, spawnSyncFn = spawnSync, importHost = specifier => import(specifier) } = {}) {
  if (platform !== 'win32' || !matches(SHA, expectedHead) || unsafeEnvironment(env)) return BLOCKED('OPENCLAW_SOURCE_OBSERVER_CONTEXT_UNPROVEN');
  const paths = canonicalPaths(env);
  const packageRoot = path.join(paths.repoRoot, POST_SYNC_OPENCLAW_PACKAGE_PATH);
  const inspector = path.join(paths.hostRoot, 'dist', INSPECTOR_FILE);
  for (const filename of [paths.repoRoot, packageRoot, paths.hostRoot, inspector]) {
    const metadata = await lstat(filename);
    if (metadata.isSymbolicLink() || path.resolve(await realpath(filename)).toLowerCase() !== path.resolve(filename).toLowerCase()) return BLOCKED('OPENCLAW_SOURCE_OBSERVER_PATH_UNPROVEN');
  }
  const hostVersion = JSON.parse(await readFile(path.join(paths.hostRoot, 'package.json'), 'utf8')).version;
  if (hostVersion !== POST_SYNC_OPENCLAW_HOST_VERSION) return BLOCKED('OPENCLAW_SOURCE_OBSERVER_VERSION_UNSUPPORTED');
  const gitExecutable = 'C:\\Program Files\\Git\\cmd\\git.exe';
  const git = args => run(gitExecutable, args, { cwd: paths.repoRoot, env, spawnSyncFn, timeout: 10_000 });
  const inspectCheckout = () => {
    const branch = git(['branch', '--show-current']), head = git(['rev-parse', 'HEAD']);
    const tree = git(['rev-parse', `${expectedHead}^{tree}`]);
    const status = git(['status', '--porcelain', '--untracked-files=all']);
    if (!branch.ok || branch.stdout.trim() !== 'main' || !head.ok || head.stdout.trim() !== expectedHead
      || !tree.ok || !SHA.test(tree.stdout.trim()) || !status.ok
      || classifyDirt(status.stdout.split(/\r?\n/)).blocksSync) return null;
    return tree.stdout.trim();
  };
  const sourceTree = inspectCheckout();
  if (!sourceTree) return BLOCKED('OPENCLAW_CANONICAL_SOURCE_UNPROVEN');
  const manifestPath = path.join(packageRoot, 'openclaw.plugin.json');
  const manifestBytes = await readFile(manifestPath);
  const manifestSha256 = digest(manifestBytes);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const packageJson = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
  if (manifest.id !== fixedPlugin || !equalData(packageJson.openclaw?.extensions, ['./index.js'])) return BLOCKED('OPENCLAW_FIXED_PACKAGE_IDENTITY_UNPROVEN');
  if (digest(await readFile(inspector)) !== INSPECTOR_SHA256) return BLOCKED('OPENCLAW_HOST_SOURCE_INSPECTOR_UNPROVEN');
  const capture = await importHost(pathToFileURL(inspector).href);
  if (typeof capture.t !== 'function') return BLOCKED('OPENCLAW_HOST_SOURCE_INSPECTOR_UNAVAILABLE');
  const observed = capture.t([{ pluginId: fixedPlugin, rootDir: packageRoot }]);
  const packageSourceDigest = observed?.sourceDigests?.[fixedPlugin];
  if (!matches(HEX, packageSourceDigest) || !equalData(Object.keys(observed?.sourceDigests || {}), [fixedPlugin])
    || inspectCheckout() !== sourceTree || digest(await readFile(manifestPath)) !== manifestSha256) return BLOCKED('OPENCLAW_SOURCE_CAPTURE_UNPROVEN');
  return Object.freeze({ ok: true, sourceHead: expectedHead, sourceTree, packageSourceDigest, manifestSha256, hostVersion });
}

export async function adoptPostSyncOpenClawSource(options = {}) {
  const paths = options.paths;
  if (!paths || typeof paths.workspaceRoot !== 'string' || activeOwnerCalls.has(paths.workspaceRoot)
    || !await ownsPostSyncLock(paths, process.pid)) return BLOCKED('OPENCLAW_POST_SYNC_OWNER_UNPROVEN');
  // The existing durable post-sync lock excludes other processes. This bounded
  // in-process guard also excludes duplicate calls by its one current owner.
  if (activeOwnerCalls.has(paths.workspaceRoot)) return BLOCKED('OPENCLAW_POST_SYNC_OWNER_UNPROVEN');
  activeOwnerCalls.add(paths.workspaceRoot);
  try { return await adoptWithinPostSyncOwner(options); }
  finally { activeOwnerCalls.delete(paths.workspaceRoot); }
}

async function adoptWithinPostSyncOwner({ afterHead, changedPaths, paths,
  expectedPaths = canonicalPaths(), adapter = createFixedOpenClawAdoptionAdapter(), now = () => new Date(),
  readJournal = readAttempt, writeJournal,
} = {}) {
  const scope = getPostSyncOpenClawAdoptionScope(changedPaths);
  if (!matches(SHA, afterHead) || !scope) return BLOCKED('OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  if (!paths || ['repoRoot', 'workspaceRoot'].some(key => path.resolve(paths[key] || '') !== path.resolve(expectedPaths[key] || ''))) return BLOCKED('OPENCLAW_ADOPTION_CANONICAL_PATH_UNPROVEN');
  const journalPath = path.join(paths.workspaceRoot, 'status', 'post-sync-openclaw-adoption-current.json');
  const persist = async record => {
    const result = writeJournal ? await writeJournal(journalPath, record) : await writeAttempt(paths, record, now().toISOString());
    if (result?.ok !== true) throw new Error('OpenClaw adoption publication failed');
  };
  const stored = await readJournal(journalPath);
  if (stored !== null && (stored.schemaVersion !== JOURNAL_SCHEMA || stored.phase !== 'complete')) {
    // An earlier call may have committed before its connection died. Do not
    // replay it, expire its hold, or replace it merely because HEAD advanced.
    return BLOCKED('OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN');
  }
  const storedProof = stored === null ? null : projectPostSyncOpenClawAdoptionProof(stored.proof, stored.sourceHead,
    { pathCount: stored.pathCount, pathSetSha256: stored.pathSetSha256 });
  if (stored !== null && !storedProof) return BLOCKED('OPENCLAW_ADOPTION_JOURNAL_UNPROVEN');
  let firstSource, firstGateway, before;
  try {
    firstSource = await adapter.observeSource(afterHead);
    if (!sourcePass(firstSource, afterHead)) return BLOCKED('OPENCLAW_CANONICAL_SOURCE_UNPROVEN');
    firstGateway = await adapter.observeGateway();
    if (firstGateway?.ok !== true || !projectPostSyncOpenClawGatewayIdentity(firstGateway.gateway)) return BLOCKED('OPENCLAW_GATEWAY_IDENTITY_UNPROVEN');
    before = retention(await adapter.inspectPlugin());
    if (!before) return BLOCKED('OPENCLAW_LIVE_PLUGIN_INSTANCE_UNPROVEN');
  } catch { return BLOCKED('OPENCLAW_ADOPTION_PREFLIGHT_UNPROVEN'); }
  if (stored?.sourceHead === afterHead) {
    const proof = storedProof;
    if (equalData(proof.gateway, firstGateway.gateway) && proof.runtime.instanceIdAfter === before.instanceId
      && before.generation >= proof.runtime.generationAfter && proof.sourceTree === firstSource.sourceTree
      && proof.expectedPackageSourceDigest === firstSource.packageSourceDigest && proof.manifestSha256 === firstSource.manifestSha256) {
      // The transaction captured the entire fixed package. A wider retained
      // diff at this same head can be covered without rerunning that reload.
      const refreshed = projectPostSyncOpenClawAdoptionProof({ ...proof, coveredPathIds: scope.coveredPathIds,
        verifiedAtUtc: now().toISOString() }, afterHead,
        { ...scope, nowMs: now().getTime(), requireFresh: true });
      if (!refreshed) return BLOCKED('OPENCLAW_ADOPTION_REOBSERVATION_UNPROVEN');
      return Object.freeze({ ok: true, blocker: '', exactHeadProofOk: true, sourceHead: afterHead, openClawAdoptionProof: refreshed });
    }
  }
  // Read-only reuse above is safe with active work. A new replacement requires
  // idle admission, and the host rechecks it under its original lifecycle lease.
  let idle;
  try { idle = retention(await adapter.inspectPlugin(), { requireIdle: true }); }
  catch { idle = null; }
  if (!idle || !equalData(before, idle)) return BLOCKED('OPENCLAW_PLUGIN_ACTIVE_WORK_OR_REPLACEMENT');
  const startedAtUtc = now().toISOString();
  const attempt = { schemaVersion: JOURNAL_SCHEMA, phase: 'dispatching', sourceHead: afterHead,
    attemptId: randomUUID(), ownerPid: process.pid, startedAtUtc, pathSetSha256: scope.pathSetSha256,
    expectedPackageSourceDigest: firstSource.packageSourceDigest, gateway: firstGateway.gateway,
    instanceIdBefore: before.instanceId, generationBefore: before.generation };
  try { await persist(attempt); }
  catch { return BLOCKED('OPENCLAW_ADOPTION_ATTEMPT_PUBLICATION_FAILED'); }
  try {
    const payload = await adapter.reloadPlugin(firstSource.packageSourceDigest, { sourceHead: afterHead, attemptId: attempt.attemptId });
    const receipt = reloadReceipt(payload, firstSource.packageSourceDigest,
      path.join(paths.repoRoot, POST_SYNC_OPENCLAW_PACKAGE_PATH, 'index.js'), before);
    if (!receipt) return BLOCKED('OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN');
    const after = retention(await adapter.inspectPlugin());
    const lastGateway = await adapter.observeGateway();
    const lastSource = await adapter.observeSource(afterHead);
    if (!after || after.generation !== receipt.generation || after.instanceId === before.instanceId
      || lastGateway?.ok !== true || !equalData(firstGateway.gateway, lastGateway.gateway)
      || !sourcePass(lastSource, afterHead) || !equalData(firstSource, lastSource)) return BLOCKED('OPENCLAW_ADOPTION_POSTCONDITION_UNPROVEN');
    const completedAtUtc = now().toISOString();
    const proof = projectPostSyncOpenClawAdoptionProof({
      schemaVersion: POST_SYNC_OPENCLAW_ADOPTION_SCHEMA, sourceHead: afterHead, sourceTree: firstSource.sourceTree,
      pluginId: fixedPlugin, coveredPathIds: scope.coveredPathIds,
      expectedPackageSourceDigest: firstSource.packageSourceDigest, loadedPackageSourceDigest: payload.runtime.sourceDigests[fixedPlugin],
      manifestSha256: firstSource.manifestSha256, gateway: firstGateway.gateway,
      runtime: { operationId: receipt.operationId, generationBefore: before.generation, generationAfter: receipt.generation,
        instanceIdBefore: before.instanceId, instanceIdAfter: after.instanceId, selectedEntry: 'index.js' },
      startedAtUtc, completedAtUtc, verifiedAtUtc: completedAtUtc,
    }, afterHead, { ...scope, nowMs: now().getTime(), requireFresh: true });
    if (!proof) return BLOCKED('OPENCLAW_NATIVE_ADOPTION_PROOF_UNPROVEN');
    await persist({ schemaVersion: JOURNAL_SCHEMA, phase: 'complete', sourceHead: afterHead,
      attemptId: attempt.attemptId, pathCount: scope.pathCount, pathSetSha256: scope.pathSetSha256, proof });
    return Object.freeze({ ok: true, blocker: '', exactHeadProofOk: true, sourceHead: afterHead, openClawAdoptionProof: proof });
  } catch { return BLOCKED('OPENCLAW_ADOPTION_OUTCOME_UNCERTAIN'); }
}

// This child reuses the original installed lifecycle client's inspected local
// Gateway identity. Generic gateway.call may honor a remote/env URL; it is not
// the transport for this mutation. The client's only retry is a typed refusal
// with mutationAccepted:false. No capability-consent callback is supplied.
export async function invokeLocalOpenClawLifecycle({ mode, expectedHead, expectedDigest, attemptId,
  env = process.env, platform = process.platform, importHost = specifier => import(specifier),
  spawnSyncFn = spawnSync } = {}) {
  if (platform !== 'win32' || unsafeEnvironment(env) || !['inspect', 'reload'].includes(mode)) return BLOCKED('OPENCLAW_LOCAL_LIFECYCLE_CONTEXT_UNPROVEN');
  const paths = canonicalPaths(env);
  const clientFile = path.join(paths.hostRoot, 'dist', LIFECYCLE_CLIENT_FILE);
  const metadata = await lstat(clientFile);
  if (!metadata.isFile() || metadata.isSymbolicLink() || path.resolve(await realpath(clientFile)).toLowerCase() !== path.resolve(clientFile).toLowerCase()
    || JSON.parse(await readFile(path.join(paths.hostRoot, 'package.json'), 'utf8')).version !== POST_SYNC_OPENCLAW_HOST_VERSION
    || digest(await readFile(clientFile)) !== LIFECYCLE_CLIENT_SHA256) return BLOCKED('OPENCLAW_LOCAL_LIFECYCLE_HOST_UNPROVEN');
  if (mode === 'reload') {
    if (!matches(SHA, expectedHead) || !matches(HEX, expectedDigest) || !matches(UUID, attemptId)
      || !await ownsPostSyncLock(paths, process.ppid)) return BLOCKED('OPENCLAW_POST_SYNC_OWNER_UNPROVEN');
    const attempt = await readAttempt(path.join(paths.workspaceRoot, 'status', 'post-sync-openclaw-adoption-current.json'));
    if (!attempt || attempt.schemaVersion !== JOURNAL_SCHEMA || attempt.phase !== 'dispatching'
      || attempt.ownerPid !== process.ppid || attempt.sourceHead !== expectedHead || attempt.attemptId !== attemptId
      || attempt.expectedPackageSourceDigest !== expectedDigest || !projectPostSyncOpenClawGatewayIdentity(attempt.gateway)
      || !Number.isFinite(Date.parse(attempt.startedAtUtc)) || Date.parse(attempt.startedAtUtc) > Date.now() + 2_000
      || Date.parse(attempt.startedAtUtc) < Date.now() - 180_000) return BLOCKED('OPENCLAW_ADOPTION_ATTEMPT_BINDING_UNPROVEN');
    const source = await observeCanonicalOpenClawPackageSource({ expectedHead, env, platform, spawnSyncFn, importHost });
    const gateway = await createFixedOpenClawAdoptionAdapter({ env, platform, spawnSyncFn }).observeGateway();
    if (!sourcePass(source, expectedHead) || source.packageSourceDigest !== expectedDigest
      || gateway?.ok !== true || !equalData(gateway.gateway, attempt.gateway)) return BLOCKED('OPENCLAW_ADOPTION_DISPATCH_SOURCE_CHANGED');
    // Consuming this one request is durable before the native mutation. An
    // interrupted child cannot be invoked again with its earlier arguments.
    await writeAttempt(paths, { ...attempt, phase: 'in-flight' }, new Date().toISOString());
  }
  const host = await importHost(pathToFileURL(clientFile).href);
  if (typeof host.n !== 'function') return BLOCKED('OPENCLAW_LOCAL_LIFECYCLE_UNAVAILABLE');
  const call = await host.n();
  if (typeof call !== 'function') return BLOCKED('OPENCLAW_LOCAL_GATEWAY_UNAVAILABLE');
  return mode === 'inspect' ? await call('plugins.inspect', { pluginId: fixedPlugin })
    : await call('plugins.reload', { plugins: [{ pluginId: fixedPlugin, sourceDigests: { [fixedPlugin]: expectedDigest } }] });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result;
  try {
    if (process.argv.length === 4 && process.argv[2] === '--observe-source') result = await observeCanonicalOpenClawPackageSource({ expectedHead: process.argv[3] });
    else if (process.argv.length === 3 && process.argv[2] === '--inspect-runtime') result = await invokeLocalOpenClawLifecycle({ mode: 'inspect' });
    else if (process.argv.length === 6 && process.argv[2] === '--reload-runtime') result = await invokeLocalOpenClawLifecycle({ mode: 'reload', expectedHead: process.argv[3], expectedDigest: process.argv[4], attemptId: process.argv[5] });
    else result = BLOCKED('OPENCLAW_SOURCE_OBSERVER_ARGUMENTS_INVALID');
  } catch { result = BLOCKED('OPENCLAW_SOURCE_OBSERVER_FAILED'); }
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.ok === true || (process.argv[2] === '--inspect-runtime' && result.runtimeRetention) ? 0 : 1;
}
