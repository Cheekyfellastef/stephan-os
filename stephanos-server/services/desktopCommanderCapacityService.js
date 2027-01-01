import { spawnSync } from 'node:child_process';
import { types } from 'node:util';

import { resolveCriticalBacklogRuntimePaths } from './criticalBacklogConveyorServiceCore.js';

export const DESKTOP_COMMANDER_CAPACITY_SCHEMA = 'stephanos.desktop-commander-capacity.v1';
export const DESKTOP_COMMANDER_PROOF_SCHEMA = 'stephanos.desktop-commander-capacity-proof.v1';
export const DESKTOP_COMMANDER_WORKER_ID = 'desktop-commander-battle-bridge-01';
export const DESKTOP_COMMANDER_REPOSITORY = 'Cheekyfellastef/stephan-os';
export const DESKTOP_COMMANDER_TASK_CLASSES = Object.freeze(['FOCUSED_REPAIR']);
export const DESKTOP_COMMANDER_CONSERVATIVE_START_LATENCY_SECONDS = 30;

const SHA40 = /^[0-9a-f]{40}$/i;
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const HEALTH_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$processes=@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'desktop-commander' -and $_.CommandLine -match 'dist[\\\\/]index\\.js' -and $_.CommandLine -match '\\bremote\\b' })",
  "$task=Get-ScheduledTask -TaskName 'Stephanos Commander Watchdog' -ErrorAction Stop",
  "$taskInfo=Get-ScheduledTaskInfo -TaskName 'Stephanos Commander Watchdog' -ErrorAction Stop",
  "$recentSuccess=($taskInfo.LastTaskResult -eq 0 -and $taskInfo.LastRunTime -gt (Get-Date).AddMinutes(-5))",
  "$healthy=($processes.Count -ge 1 -and ([string]$task.State -eq 'Running' -or ([string]$task.State -eq 'Ready' -and $recentSuccess)))",
  "[ordered]@{ healthy=$healthy; commanderProcessCount=$processes.Count; watchdogTaskState=[string]$task.State } | ConvertTo-Json -Compress",
].join('; ');

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function unavailable(reason, extra = {}) {
  return Object.freeze({
    schemaVersion: DESKTOP_COMMANDER_CAPACITY_SCHEMA,
    ok: false,
    available: false,
    workerId: DESKTOP_COMMANDER_WORKER_ID,
    reason,
    mergeAuthority: false,
    runtimeMutationAuthority: false,
    leaseSeizureAllowed: false,
    arbitraryCommandAllowed: false,
    ...extra,
  });
}

function defaultReadSourceHead(repoRoot, options = {}) {
  const result = (options.spawnSyncFn || spawnSync)('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return '';
  const head = text(result.stdout).toLowerCase();
  return SHA40.test(head) ? head : '';
}

function defaultProbeDesktopCommander(options = {}) {
  if (process.platform !== 'win32' && options.allowNonWindowsForTest !== true) {
    return Object.freeze({ ok: false, reason: 'DESKTOP_COMMANDER_WINDOWS_REQUIRED' });
  }
  const result = (options.spawnSyncFn || spawnSync)(POWERSHELL, [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    HEALTH_SCRIPT,
  ], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 15_000,
    maxBuffer: 64 * 1024,
  });
  if (result.error || result.status !== 0) {
    return Object.freeze({ ok: false, reason: 'DESKTOP_COMMANDER_HEALTH_PROBE_FAILED' });
  }
  let payload;
  try { payload = JSON.parse(String(result.stdout || '').trim()); }
  catch { return Object.freeze({ ok: false, reason: 'DESKTOP_COMMANDER_HEALTH_PROBE_INVALID_JSON' }); }
  if (payload?.healthy !== true
    || !Number.isSafeInteger(payload?.commanderProcessCount)
    || payload.commanderProcessCount < 1
    || !['Running', 'Ready'].includes(payload.watchdogTaskState)) {
    return Object.freeze({ ok: false, reason: 'DESKTOP_COMMANDER_NOT_HEALTHY' });
  }
  if (payload.commanderProcessCount !== 1) {
    return Object.freeze({ ok: false, reason: 'DESKTOP_COMMANDER_LOCAL_PROCESS_MATCH_AMBIGUOUS',
      localProcessMatchObserved: true, remoteConnectionProven: false, remoteConnectionState: 'UNPROVEN' });
  }
  // The incumbent probe observes only a process name/command match and task.
  // No authenticated remote-device receipt producer is bound to this path.
  // Never promote either match to remote capacity or accept a caller flag
  // or extra native-output property as evidence of that authority.
  return Object.freeze({
    ok: false, reason: 'DESKTOP_COMMANDER_REMOTE_CONNECTION_UNPROVEN',
    localProcessMatchObserved: true, remoteConnectionProven: false, remoteConnectionState: 'UNPROVEN',
    watchdogTaskState: payload.watchdogTaskState,
  });
}

export async function refreshDesktopCommanderCapacity(options = {}) {
  // There is no authenticated remote-device proof producer bound here. This
  // normal production observer has no injected capacity publisher or test
  // bypass; a local match cannot admit a remote worker.
  if (!options || typeof options !== 'object' || Array.isArray(options) || types.isProxy(options)
      || 'probeDesktopCommander' in options) {
    return unavailable('DESKTOP_COMMANDER_PROBE_OVERRIDE_NOT_ALLOWED', {
      remoteConnectionProven: false, remoteConnectionState: 'UNPROVEN',
    });
  }
  const env = options.env || process.env;
  const paths = options.paths || resolveCriticalBacklogRuntimePaths({ env });
  const readSourceHead = options.readSourceHead || ((root) => defaultReadSourceHead(root, options));
  const sourceHead = text(await readSourceHead(paths.repoRoot)).toLowerCase();
  if (!SHA40.test(sourceHead)) return unavailable('DESKTOP_COMMANDER_SOURCE_HEAD_UNPROVEN');

  const observation = defaultProbeDesktopCommander(options);
  return unavailable(text(observation?.reason, 'DESKTOP_COMMANDER_HEALTH_PROBE_FAILED'), {
    sourceHead,
    localProcessMatchObserved: observation?.localProcessMatchObserved === true,
    remoteConnectionProven: false, remoteConnectionState: 'UNPROVEN',
  });
}
