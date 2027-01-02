import { readStrictSelectedIndependentReviewV1 } from '../../../scripts/selected-independent-review-evidence-v1.mjs';
import { types } from 'node:util';

const MAX_PAGES = 20;
const PAGE_SIZE = 100;
const KEYS = Object.freeze(['workflows', 'jobs', 'artifacts']);
const flags = Object.freeze({
  evidenceOnly: true, transportAuthenticationVerified: false,
  producerAuthenticated: false, archiveRead: false, archiveVerified: false,
  approvalGranted: false, signingAuthority: false, installationAuthority: false,
  mergeAuthority: false, executionAuthority: false,
});
const held = reason => Object.freeze({ state: 'PAGINATION_COMPLETENESS_HELD', reason, ...flags });
const plain = value => !!value && typeof value === 'object' &&
  !types.isProxy(value) && Object.getPrototypeOf(value) === Object.prototype;
const own = (value, field) => {
  if (!plain(value)) return undefined;
  const d = Object.getOwnPropertyDescriptor(value, field);
  return d?.enumerable === true && Object.hasOwn(d, 'value') ? d.value : undefined;
};
function denseArray(value, max) {
  if (!value || typeof value !== 'object' || types.isProxy(value) ||
      !Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
  const length = Object.getOwnPropertyDescriptor(value, 'length')?.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > max) return null;
  const items = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !d.enumerable || !Object.hasOwn(d, 'value')) return null;
    items.push(d.value);
  }
  return items;
}

// Pure, inert completeness fixture. Receives already captured raw page-shaped
// data; does not authenticate its producer, fetch, download, return item bytes,
// grant a signature, or become an incumbent production pagination adapter.
export function projectSelectedReviewPaginationCompletenessV1(collectionKey, rawPages) {
  if (!KEYS.includes(collectionKey)) return held('COLLECTION_KEY');
  const pages = denseArray(rawPages, MAX_PAGES);
  if (!pages || pages.length === 0) return held('PAGE_SHAPE_OR_BOUND');
  let declared = null, observed = 0;
  const seen = new Set();
  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    if (!plain(page)) return held('PAGE_SHAPE_OR_BOUND');
    const total = own(page, 'total_count');
    const items = denseArray(own(page, collectionKey), PAGE_SIZE);
    if (!Number.isSafeInteger(total) || total < 0 || total > MAX_PAGES * PAGE_SIZE)
      return held('DECLARED_TOTAL_UNPROVEN');
    if (declared === null) declared = total;
    else if (declared !== total) return held('DECLARED_TOTAL_CHANGED');
    if (!items) return held('ITEM_SHAPE_OR_BOUND');
    for (const item of items) {
      const id = own(item, 'id');
      if (!Number.isSafeInteger(id) || id <= 0) return held('ITEM_IDENTITY_UNPROVEN');
      if (seen.has(id)) return held('ITEM_IDENTITY_DUPLICATE');
      seen.add(id);
    }
    observed += items.length;
    if (observed > declared) return held('DECLARED_TOTAL_MISMATCH');
    const last = index === pages.length - 1;
    if (items.length < PAGE_SIZE) {
      if (!last) return held('TRAILING_PAGE_AFTER_TERMINAL');
      if (observed !== declared) return held('DECLARED_TOTAL_MISMATCH');
      return Object.freeze({
        state: 'PAGINATION_STRUCTURALLY_COMPLETE_WITHOUT_AUTHORITY',
        collectionKey, pageCount: pages.length, declaredTotalCount: declared,
        observedItemCount: observed, distinctItemCount: seen.size, ...flags,
      });
    }
    if (last) return held('TERMINAL_SHORT_PAGE_UNPROVEN');
  }
  return held('TERMINAL_SHORT_PAGE_UNPROVEN');
}

const REPO = 'Cheekyfellastef/stephan-os';
const PREFIX = '/repos/' + REPO;
const ARCHIVE_MAX = 256 * 1024;
const exactId = v => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const stop = () => { throw new Error('STRICT_FIXTURE_RAW_PAGINATION_HELD'); };

// This is a test-only producer binding prototype, not a production importer.
// The caller supplies the already existing decoded raw JSON and archive
// transport as code dependencies. No network client, auth or credentials here.
// Existing ordinary apiCollection remains untouched. No authority is inferred.
export async function readStrictSelectedReviewThroughBoundedFixtureProducerV1(identity, rawReader) {
  const repository = own(identity, 'repository');
  const run = own(identity, 'independentReviewWorkflowRunId');
  const attempt = own(identity, 'independentReviewWorkflowRunAttempt');
  const artifact = own(identity, 'independentReviewArtifactId');
  if (repository !== REPO || !exactId(run) || !exactId(attempt) || !exactId(artifact)) stop();
  const rawJson = own(rawReader, 'apiJson');
  const rawArchive = own(rawReader, 'apiArtifactArchive');
  if (typeof rawJson !== 'function' || types.isProxy(rawJson) ||
      typeof rawArchive !== 'function' || types.isProxy(rawArchive)) stop();

  const runPath = PREFIX + '/actions/runs/' + run;
  const steps = Object.freeze([
    [PREFIX + '/actions/workflows', 'workflows'],
    [runPath, null],
    [runPath + '/attempts/' + attempt + '/jobs?filter=all', 'jobs'],
    [runPath + '/artifacts', 'artifacts'],
    [PREFIX + '/actions/artifacts/' + artifact + '/zip', 'archive'],
  ]);
  let phase = 0;
  function take(path, key) {
    if (phase >= steps.length || path !== steps[phase][0] || key !== steps[phase][1]) stop();
    phase++;
  }
  const transport = Object.freeze({
    async apiCollection(path, key) {
      take(path, key);
      const sep = path.includes('?') ? '&' : '?', pages = [], items = [];
      let declared = null;
      const seen = new Set();
      for (let page = 1; page <= MAX_PAGES; page++) {
        const raw = await rawJson(path + sep + 'per_page=100&page=' + page);
        const total = own(raw, 'total_count'), pageItems = denseArray(own(raw, key), PAGE_SIZE);
        if (!Number.isSafeInteger(total) || total < 0 || total > MAX_PAGES * PAGE_SIZE || !pageItems) stop();
        if (declared === null) declared = total;
        else if (total !== declared) stop();
        for (const item of pageItems) {
          const id = own(item, 'id');
          if (!exactId(id) || seen.has(id)) stop();
          seen.add(id);
        }
        // Existing trusted producer decodes raw JSON; only the container is
        // snapshotted here. This is not authentication of nested object bytes.
        const pageSnapshot = Object.freeze({ total_count: total, [key]: Object.freeze(pageItems) });
        pages.push(pageSnapshot); items.push(...pageItems);
        if (items.length > declared) stop();
        if (pageItems.length < PAGE_SIZE) {
          const projected = projectSelectedReviewPaginationCompletenessV1(key, pages);
          if (projected.state !== 'PAGINATION_STRUCTURALLY_COMPLETE_WITHOUT_AUTHORITY') stop();
          return Object.freeze({ items: Object.freeze(items), totalCount: declared });
        }
      }
      stop();
    },
    async apiJson(path) {
      take(path, null);
      return rawJson(path);
    },
    async apiArtifactArchive(path, repo, maxBytes) {
      take(path, 'archive');
      if (repo !== REPO || maxBytes !== ARCHIVE_MAX) stop();
      // Current strict reader independently validates run/job/artifact metadata
      // before this callback; this wrapper establishes no signing or release right.
      return rawArchive(path, repo, maxBytes);
    },
  });
  return readStrictSelectedIndependentReviewV1(identity, transport);
}
