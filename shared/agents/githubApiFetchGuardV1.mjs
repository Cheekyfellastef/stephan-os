// #1506 — Lightweight GitHub API fetch guard for agents not using githubObservationBrokerV1
// Protects REST/GraphQL fetch() calls with rate-limit coordination and caching.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, rmSync, closeSync, openSync, renameSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';

export const GITHUB_API_FETCH_GUARD_SCHEMA = 'stephanos.github-api-fetch-guard.v1';
const SAFE_REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/;

/** Resolve shared workspace root for cross-session coordination */
function resolveWorkspaceRoot({ workspaceRoot, env = process.env } = {}) {
  return resolve(
    workspaceRoot
      || env.STEPHANOS_SHARED_AGENT_WORKSPACE
      || join(env.USERPROFILE || env.HOME || homedir(), 'Documents', 'Stephanos-openclaw-workspace'),
  );
}

/** Get paths for rate-limit state files */
function rateLimitPaths(repository, { workspaceRoot, env } = {}) {
  const normalizedRepo = SAFE_REPOSITORY.test(String(repository || '')) ? String(repository).toLowerCase() : '';
  const root = resolveWorkspaceRoot({ workspaceRoot, env });
  const dir = join(root, '.stephanos-github-guard');
  return {
    directory: dir,
    state: join(dir, `${normalizedRepo}.rate-limit.json`),
    cacheDir: join(dir, 'cache', normalizedRepo),
  };
}

/** Read rate-limit hold state */
export function readGithubFetchRateLimitHold({ repository, workspaceRoot, env = process.env, nowMs = Date.now() } = {}) {
  const paths = rateLimitPaths(repository, { workspaceRoot, env });
  try {
    if (!statSync(paths.state)?.isFile()) return null;
    const raw = readFileSync(paths.state, 'utf8');
    const parsed = JSON.parse(raw);
    const untilMs = typeof parsed.untilMs === 'number' ? parsed.untilMs : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(untilMs) || untilMs - nowMs < 0) return null;
    return Object.freeze({ repository, untilMs, remainingWaitMs: Math.max(0, untilMs - nowMs), observedAtUtc: parsed.observedAtUtc });
  } catch { return null; }
}

/** Record rate-limit hold from HTTP 429 response */
export function recordGithubFetchRateLimitHold({ repository, retryAfterSeconds = 60 * 2, workspaceRoot, env = process.env, nowMs = Date.now() } = {}) {
  if (!SAFE_REPOSITORY.test(String(repository || ''))) return { ok: false, reason: 'INVALID_REPOSITORY' };
  const paths = rateLimitPaths(repository, { workspaceRoot, env });
  const delayMs = Math.min(65 * 60_000, Math.max(30_000, Number.isFinite(retryAfterSeconds) ? retryAfterSeconds * 1000 : 120_000));
  try {
    mkdirSync(paths.directory, { recursive: true });
    const state = JSON.stringify({ schemaVersion: GITHUB_API_FETCH_GUARD_SCHEMA, repository, untilMs: nowMs + delayMs, observedAtUtc: new Date(nowMs).toISOString(), retryAfterSeconds }, null, 2);
    const fd = openSync(paths.state, 'w');
    try { writeFileSync(fd, state, 'utf8'); } finally { closeSync(fd); }
    return Object.freeze({ ok: true, untilMs: nowMs + delayMs, waitMs: delayMs });
  } catch (error) {
    return Object.freeze({ ok: false, reason: 'STATE_WRITE_FAILED', error: String(error.message || error) });
  }
}

/** Get cache path for a given API endpoint */
function cachePath(repository, endpoint, args, { workspaceRoot, env } = {}) {
  const paths = rateLimitPaths(repository, { workspaceRoot, env });
  const fingerprint = createHash('sha256').update(String(endpoint)).update(JSON.stringify(args || [])).digest('hex').slice(0, 32);
  return join(paths.cacheDir, `${fingerprint}.json`);
}

/** Read cached API response */
export function readGithubFetchCache({ repository, endpoint, args, ttlMs = 75_000, maxStaleMs = 15 * 60 * 1000, workspaceRoot, env = process.env, nowMs = Date.now() } = {}) {
  const cacheFile = cachePath(repository, endpoint, args, { workspaceRoot, env });
  try {
    if (!statSync(cacheFile)?.isFile()) return null;
    const raw = readFileSync(cacheFile, 'utf8');
    const cached = JSON.parse(raw);
    const ageMs = nowMs - (typeof cached.cachedAtMs === 'number' ? cached.cachedAtMs : 0);
    if (!Number.isFinite(ageMs) || ageMs < 0) return null;
    const ttl = typeof ttlMs === 'number' && ttlMs > 0 ? ttlMs : 75_000;
    const maxStale = typeof maxStaleMs === 'number' && maxStaleMs > 0 ? maxStaleMs : 15 * 60 * 1000;
    if (ageMs <= ttl) return Object.freeze({ ok: true, source: 'CACHE_FRESH', payload: cached.payload, ageMs, cachedAtUtc: cached.cachedAtUtc });
    if (ageMs <= maxStale) return Object.freeze({ ok: true, source: 'CACHE_STALE', payload: cached.payload, ageMs, cachedAtUtc: cached.cachedAtUtc });
    return null;
  } catch { return null; }
}

/** Write to cache */
export function writeGithubFetchCache({ repository, endpoint, args, status, payload, workspaceRoot, env = process.env, nowMs = Date.now() } = {}) {
  const cacheFile = cachePath(repository, endpoint, args, { workspaceRoot, env });
  try {
    mkdirSync(dirname(cacheFile), { recursive: true });
    if (statSync(cacheFile)?.isFile()) rmSync(cacheFile);
    const entry = { schemaVersion: GITHUB_API_FETCH_GUARD_SCHEMA, repository, endpoint, args: args || [], cachedAtMs: nowMs, cachedAtUtc: new Date(nowMs).toISOString(), status, payload };
    const fd = openSync(cacheFile, 'w');
    try { writeFileSync(fd, JSON.stringify(entry, null, 2), 'utf8'); } finally { closeSync(fd); }
    return Object.freeze({ ok: true });
  } catch (error) {
    return Object.freeze({ ok: false, reason: 'CACHE_WRITE_FAILED', error: String(error.message || error) });
  }
}

/** Create a guarded fetch function */
export function createGithubFetchGuard({ repository, originalFetch = fetch, workspaceRoot, env = process.env } = {}) {
  if (!SAFE_REPOSITORY.test(String(repository || ''))) throw new TypeError('Invalid repository parameter');
  
  return async function guardedFetch(url, init) {
    const nowMs = Date.now();
    
    // Check rate-limit hold first
    const hold = readGithubFetchRateLimitHold({ repository, workspaceRoot, env, nowMs });
    if (hold && hold.remainingWaitMs > 0) {
      const waitSeconds = Math.ceil(hold.remainingWaitMs / 1000);
      return Promise.reject(new Error(`GITHUB_RATE_LIMIT_HELD: ${waitSeconds}s remaining since ${hold.observedAtUtc}`));
    }
    
    // Try cache first (for GET requests)
    const isGet = typeof init === 'undefined' || init?.method === undefined || init.method === 'GET';
    if (isGet) {
      const cached = readGithubFetchCache({ 
        repository, 
        endpoint: url, 
        args: init?.body ? JSON.parse(String(init.body)) : [],
        workspaceRoot, env, nowMs 
      });
      if (cached?.ok) {
        return Promise.resolve(new Response(JSON.stringify(cached.payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Cache-Status': cached.source },
        }));
      }
    }
    
    // Make the actual request
    let response;
    try {
      const abortController = new AbortController();
      const timeoutId = setTimeout(() => abortController.abort(), 15_000);
      
      const fetchInit = typeof init === 'object' ? init : {};
      const signal = fetchInit.signal || abortController.signal;
      
      response = await originalFetch(url, { ...fetchInit, signal });
      clearTimeout(timeoutId);
    } catch (error) {
      if (error.message?.includes('GITHUB_RATE_LIMIT_HELD')) throw error;
      throw new Error(`GITHUB_FETCH_FAILED: ${String(error.message || error)}`);
    }
    
    // Handle rate-limit responses (429, 403)
    if (response.status === 429 || response.status === 403) {
      const retryAfter = response.headers.get('Retry-After');
      const retryAfterSeconds = typeof retryAfter === 'string' ? Number(retryAfter) : null;
      
      recordGithubFetchRateLimitHold({ 
        repository, 
        retryAfterSeconds: Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : undefined,
        workspaceRoot, env, nowMs 
      });
      
      const waitMs = hold?.waitMs || (retryAfterSeconds ? retryAfterSeconds * 1000 : 120_000);
      const error = new Error(`GitHub API rate limited. Retry after ${Math.ceil(waitMs / 1000)}s`);
      error.status = response.status;
      error.retryAfterMs = waitMs;
      throw error;
    }
    
    // Cache successful GET responses
    if (isGet && response.status === 200) {
      try {
        const clonedBody = await response.clone().text();
        let payload;
        try { payload = JSON.parse(clonedBody); } catch { payload = clonedBody; }
        
        writeGithubFetchCache({ 
          repository, endpoint: url, args: init?.body ? JSON.parse(String(init.body)) : [], 
          status: 200, payload, workspaceRoot, env, nowMs 
        });
      } catch {
        // Cache write failures are non-fatal
      }
    }
    
    return response;
  };
}
