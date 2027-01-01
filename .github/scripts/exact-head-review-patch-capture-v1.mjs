// Source-only proposed transport seam for existing protected exact-head review.
// This function returns bytes, never logs, prints or writes them. No dispatch/review/merge authority.
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const MAX_PATCH_BYTES = 2_000_000;
const fail = () => { throw Error('EXACT_HEAD_PATCH_CAPTURE_UNPROVEN'); };
const MAX_PATCH_CHUNKS = 131_072;
function cancelWithoutWaiting(target) {
  try { Promise.resolve(target?.cancel?.()).catch(() => {}); } catch {}
}
async function readFixedPatchStream(response) {
  if (typeof response?.body?.getReader !== 'function') return fail();
  // Fixed occupancy regardless of chunk granularity; never retain a chunk list.
  const accumulator = Buffer.alloc(MAX_PATCH_BYTES);
  const reader = response.body.getReader();
  let length = 0, chunks = 0, eof = false;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done === true) { eof = true; break; }
      if (result.done !== false || !(result.value instanceof Uint8Array)
          || ++chunks > MAX_PATCH_CHUNKS || result.value.byteLength > MAX_PATCH_BYTES - length) return fail();
      accumulator.set(result.value, length);
      length += result.value.byteLength;
    }
    return accumulator.subarray(0, length);
  } finally {
    if (!eof) cancelWithoutWaiting(reader);
    reader.releaseLock();
  }
}
export async function readExactHeadDiffBytesV1({ repository, prNumber, token, fetchFn = globalThis.fetch } = {}) {
  if (repository !== REPOSITORY || !Number.isSafeInteger(prNumber) || prNumber < 1
    || typeof token !== 'string' || token.length < 1 || token.length > 4096 || /[^\x21-\x7e]/.test(token)
    || typeof fetchFn !== 'function') return fail();
  try {
    const response = await fetchFn(`https://api.github.com/repos/${REPOSITORY}/pulls/${prNumber}`, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.v3.diff', 'Accept-Encoding': 'identity',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'stephanos-exact-head-review-v1' },
    });
    if (response?.status !== 200 || response.headers?.get('content-range') !== null
        || response.redirected !== false) { cancelWithoutWaiting(response?.body); return fail(); }
    // Match the incumbent protected READY transport contract without importing its owner admission.
    const mediaType = response.headers.get('content-type');
    // A native Headers object can combine duplicate declarations with commas.
    // Accept exactly one known diff type and, optionally, one UTF-8 charset.
    const singleDiffMedia = typeof mediaType === 'string'
      && /^application\/vnd\.github(?:\.v3)?\.diff(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:"utf-8"|utf-8))?$/i.test(mediaType.trim());
    const encoding = response.headers.get('content-encoding');
    const declaredLength = response.headers.get('content-length');
    if (!singleDiffMedia
        || (encoding !== null && encoding.trim().toLowerCase() !== 'identity')
        || (declaredLength !== null && (!/^(?:0|[1-9][0-9]*)$/.test(declaredLength)
          || !Number.isSafeInteger(Number(declaredLength)) || Number(declaredLength) > MAX_PATCH_BYTES))) {
      cancelWithoutWaiting(response.body);
      return fail();
    }
    const bytes = await readFixedPatchStream(response);
    if (declaredLength !== null && bytes.byteLength !== Number(declaredLength)) return fail();
    const patch = bytes.toString('utf8');
    if (!bytes.length || !Buffer.from(patch, 'utf8').equals(bytes)
        || !patch.startsWith('diff --git ') || patch.includes('\0')) return fail();
    // Return unchanged raw bytes; caller writes the fixed non-TTY review-proof artifact.
    // File estate/hunk/head/base checks remain separately mandatory.
    return Buffer.from(bytes);
  } catch { return fail(); }
}
