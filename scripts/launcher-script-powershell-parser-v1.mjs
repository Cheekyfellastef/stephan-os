import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./windows/analyze-launcher-scripts-v1.ps1', import.meta.url));
const executable = process.platform === 'win32'
  ? 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' : 'pwsh';
const cwd = process.platform === 'win32' ? 'C:\\Windows\\System32' : '/';
const maxBatchBytes = 512 * 1024;
const whitespace = '\t\n\v\f\r \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
const word = char => typeof char === 'string' && /^[a-z0-9_]$/.test(char);

function fail(code, details = {}) {
  const error = new Error(code);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

// This is a conservative admission subset, not a PowerShell grammar. Literal
// lookalikes may be refused. The original source is never normalized for parsing.
export function requireAdmittedPowerShellSource(source) {
  if (typeof source !== 'string' || source.length > 1048576) fail('LAUNCHER_PARSER_SOURCE_BOUND');
  const normalized = source.replace(/`[uU]\{([0-9a-fA-F]{1,6})\}/g, (_, hex) => {
    const code = Number.parseInt(hex, 16);
    if (code > 0x10ffff || code >= 0xd800 && code <= 0xdfff) fail('LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT');
    return String.fromCodePoint(code);
  }).replace(/`(?:\r\n|\r|\n)/g, '').replaceAll('`', '').replace(/[A-Z]/g, char => char.toLowerCase());
  for (const keyword of ['using', 'import-dscresource']) {
    let next = 0;
    while (next < normalized.length) {
      const at = normalized.indexOf(keyword, next);
      if (at < 0) break;
      next = at + keyword.length;
      if (word(normalized[at - 1]) || word(normalized[next])) continue;
      if (keyword !== 'using') fail('LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT');
      let start = next;
      while (start < normalized.length) {
        if (whitespace.includes(normalized[start])) { start++; continue; }
        if (normalized.startsWith('<#', start)) {
          const end = normalized.indexOf('#>', start + 2);
          if (end < 0) fail('LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT');
          start = end + 2;
          continue;
        }
        if (normalized[start] === '#') {
          while (start < normalized.length && !'\r\n\u0085\u2028\u2029'.includes(normalized[start])) start++;
          continue;
        }
        break;
      }
      if (start === next) continue;
      for (const kind of ['module', 'assembly']) {
        if (normalized.startsWith(kind, start) && !word(normalized[start + kind.length])) fail('LAUNCHER_PARSER_UNSUPPORTED_RESOLUTION_INPUT');
      }
    }
  }
}

function parseBatch(sources) {
  sources.forEach(requireAdmittedPowerShellSource);
  const input = JSON.stringify({ schemaVersion: 'stephanos.launcher-parser-request.v1', sources: sources.map((source, id) => ({ id, source })) });
  if (Buffer.byteLength(input) > maxBatchBytes) fail('LAUNCHER_PARSER_INPUT_BOUND');
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:PSModulePath|DOTNET_STARTUP_HOOKS|DOTNET_ADDITIONAL_DEPS|DOTNET_SHARED_STORE|APPDOMAIN_MANAGER_ASM|APPDOMAIN_MANAGER_TYPE|COR_ENABLE_PROFILING|COR_PROFILER(?:_PATH(?:_32|_64)?)?|CORECLR_ENABLE_PROFILING|CORECLR_PROFILER(?:_PATH(?:_32|_64)?)?|COMPlus_DbgEnableMiniDump|DOTNET_DbgEnableMiniDump)$/i.test(key)) delete env[key];
  }
  const child = spawnSync(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', helper], {
    input, cwd, env, encoding: 'utf8', shell: false, windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024,
  });
  if (child.error) fail(child.error.code === 'ENOENT' ? 'LAUNCHER_PARSER_UNAVAILABLE' : 'LAUNCHER_PARSER_PROCESS_UNCERTAIN');
  if (child.signal || child.status !== 0) {
    const code = child.stderr.trim();
    let details = {};
    if (child.stdout.trim()) {
      let diagnostic;
      try { diagnostic = JSON.parse(child.stdout); } catch { fail('LAUNCHER_PARSER_RESULT_INVALID'); }
      if (diagnostic?.schemaVersion !== 'stephanos.launcher-parser-failure.v1'
          || JSON.stringify(Object.keys(diagnostic).sort()) !== JSON.stringify(['errorIds', 'schemaVersion', 'sourceId'])
          || !Number.isSafeInteger(diagnostic.sourceId) || diagnostic.sourceId < 0 || diagnostic.sourceId >= sources.length
          || !Array.isArray(diagnostic.errorIds) || diagnostic.errorIds.length > 64
          || diagnostic.errorIds.some(id => typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(id))) fail('LAUNCHER_PARSER_RESULT_INVALID');
      details = { sourceIndex: diagnostic.sourceId, parserErrorIds: diagnostic.errorIds };
    }
    fail(/^LAUNCHER_PARSER_[A-Z0-9_]+$/.test(code) ? code : 'LAUNCHER_PARSER_HOST_FAILED', details);
  }
  let result;
  try { result = JSON.parse(child.stdout); } catch { fail('LAUNCHER_PARSER_RESULT_INVALID'); }
  if (result?.schemaVersion !== 'stephanos.launcher-parser-result.v1'
      || typeof result.version !== 'string' || !/^\d+\.\d+(?:\.\d+){0,2}$/.test(result.version)
      || !(result.edition === 'Desktop' && result.version.startsWith('5.1.') || result.edition === 'Core' && result.version.startsWith('7.'))
      || !['None', 'Enforce'].includes(result.policy)
      || result.canaryProven !== true || result.defaultRunspaceRestored !== true || result.noQueueCanaryProven !== true
      || result.inputScriptEvaluated !== false || result.externalCompilerInvoked !== false
      || !/^[a-f0-9]{64}$/.test(result.interpreterSha256 ?? '') || !/^[a-f0-9]{64}$/.test(result.parserAssemblySha256 ?? '')
      || !Array.isArray(result.records) || result.records.length !== sources.length) fail('LAUNCHER_PARSER_RESULT_INVALID');
  const deep = result.deepProbe;
  if (deep?.characters !== 16393 || !Number.isSafeInteger(deep.retryAttempts) || deep.retryAttempts < 0 || deep.retryAttempts > 1
      || typeof deep.retryRefused !== 'boolean' || deep.sameScheduler !== true || deep.sameThread !== true || deep.defaultRunspaceRestored !== true
      || !['RETRY_REFUSED', 'PARSER_DEPTH_REFUSAL', 'PARSED_WITHOUT_RETRY'].includes(deep.outcome)
      || typeof deep.failureCode !== 'string' || !/^[A-Za-z0-9_]{0,100}$/.test(deep.failureCode)
      || typeof deep.detailId !== 'string' || !/^[A-Za-z0-9_]{0,100}$/.test(deep.detailId)
      || (deep.retryAttempts > 0 && (!deep.retryRefused || deep.outcome !== 'RETRY_REFUSED' || !deep.failureCode))
      || (deep.retryAttempts === 0 && (deep.retryRefused || deep.outcome === 'RETRY_REFUSED'))) fail('LAUNCHER_PARSER_RESULT_INVALID');
  result.records.forEach((row, id) => {
    if (row?.id !== id || row.retryAttempts !== 0 || !Array.isArray(row.variables) || !Array.isArray(row.driveErrors)
        || row.variables.length + row.driveErrors.length > 100000) fail('LAUNCHER_PARSER_RESULT_INVALID');
    for (const item of [...row.variables, ...row.driveErrors]) {
      if (typeof item?.text !== 'string' || !Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end)
          || item.start < 0 || item.end < item.start || item.end > sources[id].length
          || !Number.isSafeInteger(item.line) || item.line < 1 || sources[id].slice(item.start, item.end) !== item.text) fail('LAUNCHER_PARSER_RESULT_INVALID');
    }
    if (row.driveErrors.some(item => item.id !== 'InvalidVariableReferenceWithDrive')) fail('LAUNCHER_PARSER_RESULT_INVALID');
  });
  return result;
}

export function inspectPowerShellParserHost() {
  const result = parseBatch([]);
  const { records, ...evidence } = result;
  return { ...evidence, scope: 'source-inspection-only', interpreter: executable, helper, runtimeQualificationGranted: false };
}

function findings(source, row) {
  const found = new Map();
  for (const item of row.driveErrors) {
    const match = /^\$([A-Za-z_][\w]*):$/.exec(item.text);
    if (match) found.set(`colon:${item.start}`, { start: item.start, line: item.line, rule: 'ps-interpolation-colon',
      detail: `Unsafe PowerShell interpolation near "${item.text}". Use "\${${match[1]}}:" when punctuation follows a variable.` });
  }
  for (const item of row.variables) {
    const match = /^\$([A-Za-z_][\w]*)$/.exec(item.text);
    const punctuation = source[item.end];
    if (match && punctuation && ';,.!?'.includes(punctuation) && !/\w/.test(source[item.end + 1] ?? '')) {
      found.set(`punctuation:${item.start}`, { start: item.start, line: item.line, rule: 'ps-interpolation-punctuation',
        detail: `Risky PowerShell interpolation near "${item.text}${punctuation}". Prefer "\${${match[1]}}${punctuation}" to avoid parser ambiguity.` });
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start).map(({ start, ...item }) => item);
}

export function analyzePowerShellSources(sources) {
  if (!Array.isArray(sources) || sources.length > 4096) fail('LAUNCHER_PARSER_SOURCE_BOUND');
  sources.forEach((source, sourceIndex) => {
    try { requireAdmittedPowerShellSource(source); } catch (error) { error.sourceIndex = sourceIndex; throw error; }
  });
  const output = [];
  let batch = [];
  function flush() {
    if (!batch.length) return;
    let parsed;
    try { parsed = parseBatch(batch); } catch (error) {
      if (Number.isSafeInteger(error.sourceIndex)) error.sourceIndex += output.length;
      throw error;
    }
    batch.forEach((source, id) => output.push(findings(source, parsed.records[id])));
    batch = [];
  }
  for (const source of sources) {
    const proposed = [...batch, source];
    const size = Buffer.byteLength(JSON.stringify({ schemaVersion: 'stephanos.launcher-parser-request.v1', sources: proposed.map((text, id) => ({ id, source: text })) }));
    if (size > maxBatchBytes || proposed.length > 256) flush();
    batch.push(source);
    if (Buffer.byteLength(JSON.stringify({ schemaVersion: 'stephanos.launcher-parser-request.v1', sources: batch.map((text, id) => ({ id, source: text })) })) > maxBatchBytes) fail('LAUNCHER_PARSER_SOURCE_BOUND');
  }
  flush();
  return output;
}
