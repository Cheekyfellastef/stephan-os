// #1506: fetch transport adapter for the existing GitHub observation broker.
// Only unavailability is shared. Responses, credentials and authority evidence
// are never cached, cloned or consumed here; each caller retains its own bounds.
import {
  readBrokeredGithubRateLimitHold,
  recordBrokeredGithubRateLimitHold,
} from './githubObservationBrokerV1.mjs';

export const GITHUB_API_FETCH_GUARD_SCHEMA = 'stephanos.github-api-fetch-guard.v1';

export class GithubFetchGuardError extends Error {
  constructor(code, { retryAfterUtc, requestDispatched } = {}) {
    super(code);
    this.name = 'GithubFetchGuardError';
    this.code = code;
    this.retryAfterUtc = retryAfterUtc;
    this.requestDispatched = requestDispatched;
  }
}

function retryAfterMs(response, nowMs) {
  const retry = response.headers?.get('retry-after');
  let delay;
  if (typeof retry === 'string' && /^\d+(?:\.\d+)?$/.test(retry.trim())) {
    delay = Number(retry) * 1000;
  } else if (typeof retry === 'string') {
    const until = Date.parse(retry);
    if (Number.isFinite(until)) delay = Math.max(0, until - nowMs);
  }
  // Primary exhaustion can publish reset time instead of Retry-After.
  if (response.headers?.get('x-ratelimit-remaining') === '0') {
    const reset = response.headers?.get('x-ratelimit-reset');
    if (typeof reset === 'string' && /^\d+$/.test(reset)) {
      const resetDelay = Math.max(0, Number(reset) * 1000 - nowMs);
      if (Number.isFinite(resetDelay)) delay = Math.max(delay ?? 0, resetDelay);
    }
  }
  return Number.isFinite(delay) ? delay : undefined;
}

/** Response/signal-preserving adapter. The canonical broker validates repository
 * identity and owns the only persisted cooldown. No retries or body inspection.
 * Host-owned workspace/env/clock options are dependencies, never task authority.
 */
export function guardGitHubFetch({
  repository, baseFetcher = globalThis.fetch, workspaceRoot, env = process.env,
  nowMs = Date.now,
} = {}) {
  if (typeof baseFetcher !== 'function' || typeof nowMs !== 'function')
    throw new TypeError('GITHUB_FETCH_ADAPTER_INVALID');
  const clock = () => {
    const at = nowMs();
    if (!Number.isFinite(at)) throw new TypeError('GITHUB_FETCH_CLOCK_INVALID');
    return at;
  };
  const readHold = at => readBrokeredGithubRateLimitHold({ repository, workspaceRoot, env, nowMs: at });
  // Validate the canonical repository/path contract before any request.
  readHold(clock());
  return async function guardedFetch(input, init) {
    const hold = readHold(clock());
    if (hold) throw new GithubFetchGuardError('GITHUB_RATE_LIMIT_BACKOFF', {
      retryAfterUtc: hold.retryAfterUtc, requestDispatched: false,
    });
    const response = await baseFetcher(input, init);
    const at = clock();
    const delay = retryAfterMs(response, at);
    const rateLimited = response.status === 429 || (response.status === 403
      && (response.headers?.get('x-ratelimit-remaining') === '0' || delay !== undefined));
    if (rateLimited) {
      let recorded;
      try {
        recorded = recordBrokeredGithubRateLimitHold({
          repository, workspaceRoot, env, nowMs: at, retryAfterMs: delay,
        });
      } catch { /* A filesystem failure is unavailable persistence, not quota proof. */ }
      // A competing writer's shorter hold cannot prove this response's deadline.
      if (!recorded?.ok) {
        throw new GithubFetchGuardError('GITHUB_RATE_LIMIT_HOLD_PERSISTENCE_FAILED', { requestDispatched: true });
      }
    }
    return response;
  };
}
