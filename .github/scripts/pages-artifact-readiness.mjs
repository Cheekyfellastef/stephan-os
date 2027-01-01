// Read-only public visibility witness for the exact Pages upload of this
// workflow run attempt. No token, artifact write, deployment or retry authority.
import { pathToFileURL } from 'node:url';

const positiveId = value => typeof value === 'string' && /^[1-9][0-9]*$/.test(value);
const repoPart = value => /^[A-Za-z0-9_.-]+$/.test(value) && value !== '.' && value !== '..';
const MAX_POLLS = 8;
const POLL_DELAY_MS = 2_000;
const REQUEST_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_BYTES = 512 * 1024;

export function pagesAttemptIdentity({ repository, runId, attempt, artifactName, artifactId } = {}) {
  const segments = typeof repository === 'string' ? repository.split('/') : [];
  if (segments.length !== 2 || !segments.every(repoPart)
      || !positiveId(runId) || !positiveId(attempt) || !positiveId(artifactId)
      || artifactName !== `github-pages-${runId}-${attempt}`) {
    throw Error('PAGES_ARTIFACT_EXPECTED_IDENTITY_INVALID');
  }
  const url = new URL(`https://api.github.com/repos/${segments.map(encodeURIComponent).join('/')}/actions/runs/${runId}/artifacts`);
  url.searchParams.set('name', artifactName);
  url.searchParams.set('per_page', '100');
  return { repository, runId, attempt, artifactName, artifactId, url: url.href };
}

export function inspectPagesAttemptArtifact(payload, identity) {
  if (!payload || !Number.isSafeInteger(payload.total_count) || payload.total_count < 0
      || !Array.isArray(payload.artifacts) || payload.artifacts.length !== payload.total_count
      || payload.total_count > 100) {
    throw Error('PAGES_ARTIFACT_LIST_INCOMPLETE');
  }
  const observedIds = new Set();
  for (const artifact of payload.artifacts) {
    if (!artifact || typeof artifact.name !== 'string' || !artifact.name
        || !Number.isSafeInteger(artifact.id) || artifact.id <= 0
        || !Number.isSafeInteger(artifact.workflow_run?.id)
        || String(artifact.workflow_run.id) !== identity.runId
        || observedIds.has(artifact.id)) {
      throw Error('PAGES_ARTIFACT_LIST_MALFORMED');
    }
    observedIds.add(artifact.id);
  }
  const matches = payload.artifacts.filter(artifact => artifact.name === identity.artifactName);
  if (matches.length === 0) return false;
  if (matches.length !== 1) throw Error('PAGES_ARTIFACT_NAME_DUPLICATE');
  const artifact = matches[0];
  const id = artifact.id;
  const runId = artifact.workflow_run?.id;
  if (!Number.isSafeInteger(id) || String(id) !== identity.artifactId
      || !Number.isSafeInteger(runId) || String(runId) !== identity.runId
      || artifact.expired !== false || !Number.isSafeInteger(artifact.size_in_bytes)
      || artifact.size_in_bytes <= 0) {
    throw Error('PAGES_ARTIFACT_OBSERVED_IDENTITY_MISMATCH');
  }
  return true;
}

async function readBoundedArtifactList(response) {
  const announced = response.headers?.get?.('content-length');
  if (announced != null && (!/^\d+$/.test(announced)
      || !Number.isSafeInteger(Number(announced))
      || Number(announced) > MAX_RESPONSE_BYTES)) {
    throw Error('PAGES_ARTIFACT_RESPONSE_TOO_LARGE');
  }
  const body = response.body;
  if (typeof body?.getReader !== 'function') {
    throw Error('PAGES_ARTIFACT_RESPONSE_BODY_UNAVAILABLE');
  }
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw Error('PAGES_ARTIFACT_RESPONSE_BODY_INVALID');
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw Error('PAGES_ARTIFACT_RESPONSE_TOO_LARGE');
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(''));
  } catch (error) {
    // Stop consuming an oversized or malformed response rather than buffering it.
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function waitForPagesAttemptArtifact(expected, {
  fetchImpl = globalThis.fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  const identity = pagesAttemptIdentity(expected);
  let consecutiveReady = 0;
  for (let poll = 1; poll <= MAX_POLLS; poll++) {
    let response;
    try {
      // Anonymous public API only. The current Pages workflow has no
      // actions:read permission. Do not pass or recover any token.
      response = await fetchImpl(identity.url, {
        method: 'GET',
        redirect: 'error',
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          'Cache-Control': 'no-cache',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'Stephanos-Pages-Artifact-Readiness',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      // A network failure is retryable only within this finite read budget.
      consecutiveReady = 0;
    }
    if (response) {
      if (response.status === 200 && response.ok === true) {
        const link = response.headers?.get?.('link') || '';
        if (/(?:^|;)\s*rel\s*=\s*(?:"[^"]*\bnext\b[^"]*"|next\b)/i.test(link)) {
          throw Error('PAGES_ARTIFACT_LIST_INCOMPLETE');
        }
        if (inspectPagesAttemptArtifact(await readBoundedArtifactList(response), identity)) {
          consecutiveReady++;
          // Require two observations separated by the existing bounded delay.
          // Public REST visibility is corroboration, not a promise that the
          // internal deployment service will never be unavailable.
          if (consecutiveReady === 2) return { artifactId: identity.artifactId, artifactName: identity.artifactName, polls: poll };
        } else consecutiveReady = 0;
      } else if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
        consecutiveReady = 0;
      } else {
        // A denied/private/rate-limited response cannot be cured by widening
        // permissions or reading credentials. Refuse the deployment attempt.
        throw Error(`PAGES_ARTIFACT_PUBLIC_READ_REFUSED:${response.status}`);
      }
    }
    if (poll < MAX_POLLS) await sleep(POLL_DELAY_MS);
  }
  throw Error('PAGES_ARTIFACT_VISIBILITY_TIMEOUT');
}

async function main() {
  const result = await waitForPagesAttemptArtifact({
    repository: process.env.GITHUB_REPOSITORY,
    runId: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT,
    artifactId: process.env.STEPHANOS_PAGES_ARTIFACT_ID,
    artifactName: process.env.STEPHANOS_PAGES_ARTIFACT_NAME,
  });
  console.log('Pages artifact visibility verified', JSON.stringify(result));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
