// Compatibility exports for the pure contract owned by the existing sync policy.
// Keeping that implementation in its admitted owner preserves the fixed native
// source closures without introducing another loaded repository dependency.
export {
  POST_SYNC_OPENCLAW_ADOPTION_SCHEMA,
  POST_SYNC_OPENCLAW_PLUGIN_ID,
  POST_SYNC_OPENCLAW_HOST_VERSION,
  POST_SYNC_OPENCLAW_PACKAGE_PATH,
  postSyncOpenClawPathSetSha256,
  getPostSyncOpenClawAdoptionScope,
  projectPostSyncOpenClawGatewayIdentity,
  projectPostSyncOpenClawAdoptionProof,
} from '../../scripts/battle-bridge-github-sync-policy.mjs';
