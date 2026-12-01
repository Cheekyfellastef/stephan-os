import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROLE = 'STEPHANOS_BACKEND_STORE_TEST_CAPSULE';
const TEST_FILES = ['integration-hardening.test.js', 'near-term-intelligence.test.js',
  'memory-service.test.js', 'backend-data-root.test.js'];
const ENTRIES = [
  'assistantContextService', 'subsystemRegistry', 'simulationPresets', 'commandRouter',
  'responseBuilder', 'memoryService', 'knowledgeGraphService', 'simulationEngine',
  'proposalService', 'simulationHistoryService', 'activityLogService', 'roadmapService',
].map(name => 'stephanos-server/services/' + name + '.js');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const within = (root, target) => {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

function assertPlainPath(root, target) {
  assert.ok(within(root, target), 'capsule path must remain within its fixed root');
  let current = root;
  for (const part of ['', ...path.relative(root, target).split(path.sep).filter(Boolean)]) {
    current = part ? path.join(current, part) : current;
    const info = fs.lstatSync(current);
    assert.equal(info.isSymbolicLink(), false, 'capsule paths must not redirect');
    assert.equal(fs.realpathSync.native(current), current, 'capsule paths must keep exact identity');
  }
}

function childEnvironment(capsule, context) {
  const env = { [ROLE]: JSON.stringify(context), HOME: capsule.home, USERPROFILE: capsule.home,
    TEMP: capsule.temp, TMP: capsule.temp, TZ: 'UTC', NODE_DISABLE_COLORS: '1' };
  // No inherited NODE_OPTIONS, coverage hooks, provider credentials or trust flags.
  for (const key of ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

function prepareCapsuleBase(sourceRoot) {
  const temporaryParent = fs.realpathSync.native(os.tmpdir());
  const worktrees = spawnSync('git', ['-C', sourceRoot, 'worktree', 'list', '--porcelain'], {
    encoding: 'utf8', shell: false, windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024,
  });
  assert.equal(worktrees.status, 0, 'registered source roots must be observed before capsule creation');
  const roots = worktrees.stdout.split(/\r?\n/).filter(line => line.startsWith('worktree '))
    .map(line => path.resolve(line.slice(9)));
  assert.ok(roots.length > 0 && roots.length <= 1024);
  const home = os.homedir();
  roots.push(sourceRoot, path.join(home, 'Documents', 'GitHub', 'stephan-os'),
    path.join(home, 'Documents', 'Stephanos-openclaw-workspace'),
    path.join(home, 'Documents', 'OpenClaw-Standalone', 'mission-runner'),
    path.join(home, 'Documents', 'Stephanos', 'shared-agent-workspace'),
    path.join(home, 'Stephanos'));
  const base = path.join(temporaryParent, 'stephanos-backend-store-capsules');
  for (const root of roots) {
    for (const protectedRoot of [root, ...(fs.existsSync(root) ? [fs.realpathSync.native(root)] : [])]) {
      // An OS temporary directory may also contain historical worktrees. The
      // dedicated capsule container must be disjoint; its shared parent must
      // never itself be inside a protected source/runtime tree.
      assert.equal(within(protectedRoot, temporaryParent), false);
      assert.equal(within(protectedRoot, base) || within(base, protectedRoot), false,
        'capsule container must be disjoint from every source/runtime root');
    }
  }
  if (!fs.existsSync(base)) fs.mkdirSync(base);
  assertPlainPath(temporaryParent, base);
  assert.equal(fs.lstatSync(base).isDirectory(), true);
  return base;
}

// Parse source only. SourceTextModule is never linked or evaluated.
const PARSER = String.raw`
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
import { builtinModules } from 'node:module';
const [root, encoded] = process.argv.slice(1), seen = new Set(), result = [];
const builtins = new Set([...builtinModules, ...builtinModules.map(name => 'node:' + name)]);
function visit(relative) {
  const target = path.resolve(root, relative), key = path.relative(root, target);
  if (key.startsWith('..') || path.isAbsolute(key)) throw Error('CAPSULE_IMPORT_ESCAPE');
  if (seen.has(key)) return; seen.add(key);
  if (seen.size > 1024) throw Error('CAPSULE_MODULE_BOUND');
  const info = fs.lstatSync(target);
  if (!info.isFile() || info.isSymbolicLink()) throw Error('CAPSULE_SOURCE_NOT_REGULAR');
  const source = fs.readFileSync(target);
  if (source.length > 4 * 1024 * 1024) throw Error('CAPSULE_SOURCE_TOO_LARGE');
  result.push(key);
  if (!/\.(mjs|js)$/.test(key)) return;
  const parsed = new vm.SourceTextModule(source.toString('utf8'), { identifier: target });
  for (const specifier of parsed.dependencySpecifiers) {
    if (builtins.has(specifier)) continue;
    if (!specifier.startsWith('.')) throw Error('CAPSULE_BARE_DEPENDENCY_UNPROVEN');
    visit(path.relative(root, path.resolve(path.dirname(target), specifier)));
  }
}
JSON.parse(encoded).forEach(visit);
process.stdout.write(JSON.stringify(result.sort()));
`;

export function backendStoreCapsuleContext(metaUrl) {
  if (!Object.hasOwn(process.env, ROLE)) return null;
  const context = JSON.parse(process.env[ROLE]);
  const root = path.resolve(context.root);
  assert.equal(root, context.root);
  assert.equal(typeof context.token, 'string');
  assert.equal(fs.readFileSync(path.join(root, 'fixture-marker'), 'utf8'), context.token);
  assertPlainPath(root, fileURLToPath(metaUrl));
  assert.equal(path.dirname(fileURLToPath(metaUrl)), path.join(root, 'repo', 'stephanos-server', 'tests'));
  assert.ok(TEST_FILES.includes(path.basename(fileURLToPath(metaUrl))));
  assert.equal(process.permission?.has('fs.write', path.join(root, 'repo', 'data')), false);
  assert.equal(process.permission?.has('child'), false);
  assert.equal(process.permission?.has('net'), false);
  return Object.freeze({ ...context, dataRoot: path.join(root, 'repo', 'stephanos-server', 'data') });
}

export function removeCapsuleData(context, relative = '') {
  assert.ok(context && Object.hasOwn(process.env, ROLE));
  const dataRoot = path.resolve(context.dataRoot), target = path.resolve(dataRoot, relative);
  assert.equal(dataRoot, path.join(context.root, 'repo', 'stephanos-server', 'data'));
  assert.ok(within(dataRoot, target), 'test cleanup cannot escape temporary data');
  assertPlainPath(context.root, dataRoot);
  if (fs.existsSync(target)) {
    assertPlainPath(context.root, target);
    fs.rmSync(target, { recursive: true, force: true });
  }
  fs.mkdirSync(dataRoot, { recursive: true });
}

export function removeCapsuleTemporaryDirectory(context, target) {
  const temp = path.join(context.root, 'tmp');
  assert.ok(target !== temp && within(temp, target));
  assertPlainPath(context.root, target);
  fs.rmSync(target, { recursive: true, force: true });
}

function assertManifest(root, files) {
  for (const item of files) {
    const target = path.join(root, 'repo', item.path);
    assertPlainPath(root, target);
    assert.equal(hash(fs.readFileSync(target)), item.sha256, 'actual source bytes changed in capsule');
  }
}

export function runBackendStoreTestCapsule(metaUrl, t, { cwds = ['repo'] } = {}) {
  assert.equal(Object.hasOwn(process.env, ROLE), false, 'nested capsules are forbidden');
  const testPath = fileURLToPath(metaUrl), name = path.basename(testPath);
  assert.ok(TEST_FILES.includes(name));
  const sourceRoot = fs.realpathSync.native(path.resolve(path.dirname(testPath), '../..'));
  assert.equal(testPath, path.join(sourceRoot, 'stephanos-server', 'tests', name));
  const entries = [...ENTRIES, 'stephanos-server/tests/' + name,
    'stephanos-server/tests/helpers/backend-store-capsule.mjs', 'package.json', 'stephanos-server/package.json'];
  const parsed = spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module',
    '--eval', PARSER, sourceRoot, JSON.stringify(entries)], {
    encoding: 'utf8', shell: false, windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024,
    env: Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP'].includes(key))),
  });
  assert.equal(parsed.status, 0, 'actual module-closure source parsing failed: ' + parsed.stderr);
  const files = JSON.parse(parsed.stdout).map(relative => {
    assertPlainPath(sourceRoot, path.join(sourceRoot, relative));
    const raw = fs.readFileSync(path.join(sourceRoot, relative));
    assert.equal(Buffer.from(raw.toString('utf8'), 'utf8').equals(raw), true);
    // These text modules/package manifests use the repository's canonical LF
    // publication bytes, also consumed by the exact-head backend loader.
    const bytes = Buffer.from(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    const gitBlob = createHash('sha1').update(Buffer.concat([
      Buffer.from('blob ' + bytes.length + '\0'), bytes,
    ])).digest('hex');
    return { path: relative, bytes, sha256: hash(bytes), rawSha256: hash(raw), gitBlob };
  });
  const tempBase = prepareCapsuleBase(sourceRoot);
  const root = fs.mkdtempSync(path.join(tempBase, 'stephanos-backend-data-test-'));
  const capsule = { root, token: randomUUID(), home: path.join(root, 'home'), temp: path.join(root, 'tmp') };
  fs.writeFileSync(path.join(root, 'fixture-marker'), capsule.token, { flag: 'wx' });
  const dataRoot = path.join(root, 'repo', 'stephanos-server', 'data');
  for (const directory of [capsule.home, capsule.temp, dataRoot, path.join(root, 'unrelated')]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  for (const item of files) {
    const target = path.join(root, 'repo', item.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, item.bytes, { flag: 'wx' });
  }
  const manifest = files.map(({ path: filePath, sha256, rawSha256, gitBlob }) =>
    ({ path: filePath, sha256, rawSha256, gitBlob }));
  fs.writeFileSync(path.join(root, 'source-manifest.json'), JSON.stringify(manifest));
  const sentinel = path.join(root, 'protected-user-data.json');
  fs.writeFileSync(sentinel, '{"records":["must-survive"]}\n', { flag: 'wx' });
  const sentinelHash = hash(fs.readFileSync(sentinel));
  let settled = true;
  let datasetSha256;
  try {
    assertManifest(root, manifest);
    for (const cwd of cwds) {
      assert.ok(['repo', 'server', 'unrelated'].includes(cwd));
      const workingDirectory = cwd === 'server' ? path.join(root, 'repo', 'stephanos-server')
        : path.join(root, cwd);
      const context = { ...capsule, sourceRoot, cwd };
      const entry = path.join(root, 'repo', 'stephanos-server', 'tests', name);
      // Node's permission-constrained test discovery must start inside the
      // allowed capsule, rather than enumerate an absolute path's ancestors.
      const relativeEntry = path.relative(workingDirectory, entry).replaceAll('\\', '/');
      assert.equal(path.resolve(workingDirectory, relativeEntry), entry);
      assertPlainPath(root, entry);
      settled = false;
      const child = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + root,
        '--allow-fs-write=' + dataRoot, '--allow-fs-write=' + capsule.temp,
        '--allow-fs-write=' + capsule.home, '--test-isolation=none', '--test-concurrency=1',
        '--test-reporter=tap', '--test', relativeEntry], {
        cwd: workingDirectory, env: childEnvironment(capsule, context), encoding: 'utf8',
        shell: false, windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024,
      });
      settled = Number.isInteger(child.status) && child.signal === null;
      assertManifest(root, manifest);
      for (const item of manifest) {
        assert.equal(hash(fs.readFileSync(path.join(sourceRoot, item.path))), item.rawSha256);
      }
      assert.equal(hash(fs.readFileSync(sentinel)), sentinelHash);
      assert.equal(fs.existsSync(path.join(root, 'repo', 'data')), false);
      assert.equal(fs.existsSync(path.join(root, 'unrelated', 'data')), false);
      const expectedTests = { 'integration-hardening.test.js': 6, 'near-term-intelligence.test.js': 5,
        'memory-service.test.js': 4, 'backend-data-root.test.js': 8 }[name];
      t.diagnostic(JSON.stringify({ cwd, sourceFiles: manifest.length,
        manifestSha256: hash(Buffer.from(JSON.stringify(manifest))),
        originalTests: /# tests ([0-9]+)/.exec(child.stdout)?.[1] || 'UNPROVEN',
        originalPass: /# pass ([0-9]+)/.exec(child.stdout)?.[1] || 'UNPROVEN',
        originalFail: /# fail ([0-9]+)/.exec(child.stdout)?.[1] || 'UNPROVEN',
        sourceUnchanged: true, protectedDataUnchanged: true }));
      assert.equal(child.status, 0, 'restricted actual-module tests failed:\n' + child.stdout + child.stderr);
      assert.equal(child.error, undefined);
      assert.equal(child.signal, null);
      assert.equal(Number(/# tests ([0-9]+)/.exec(child.stdout)?.[1]), expectedTests);
      assert.equal(Number(/# skipped ([0-9]+)/.exec(child.stdout)?.[1]), 0);
      if (name === 'backend-data-root.test.js') {
        const proof = /# canonical-data-read-proof (\{[^\r\n]+\})/.exec(child.stdout);
        assert.ok(proof, 'actual context read evidence must be present');
        const observed = JSON.parse(proof[1]).datasetSha256;
        assert.match(observed, /^[a-f0-9]{64}$/);
        if (datasetSha256 !== undefined) assert.equal(observed, datasetSha256);
        datasetSha256 = observed;
      }
    }
  } finally {
    // A timed-out/unknown child leaves the capsule intact for diagnosis.
    if (settled) {
      assert.ok(root !== tempBase && within(tempBase, root));
      assert.equal(path.basename(root).startsWith('stephanos-backend-data-test-'), true);
      assertPlainPath(tempBase, root);
      assert.equal(fs.readFileSync(path.join(root, 'fixture-marker'), 'utf8'), capsule.token);
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
}

