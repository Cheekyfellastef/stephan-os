// Existing fixture delegates to the separately reviewed source-only raw producer.
// This test seam never invokes the authenticated owner's network transport.
import { readStrictSelectedReviewThroughRawOwnerV1 } from '../../../scripts/selected-independent-review-evidence-v1.mjs';
export { projectSelectedReviewPaginationCompletenessV1 } from '../../../scripts/selected-independent-review-evidence-v1.mjs';
export async function readStrictSelectedReviewThroughBoundedFixtureProducerV1(identity, rawReader) {
  try { return await readStrictSelectedReviewThroughRawOwnerV1(identity, rawReader); }
  catch (error) {
    if (error?.message === 'STRICT_RAW_PAGINATION_HELD') throw new Error('STRICT_FIXTURE_RAW_PAGINATION_HELD');
    throw error;
  }
}
