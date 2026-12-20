import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { buildReviewerInstallationSourceV1 } from './build-sovereign-reviewer-installation-v1.mjs';

// Works before host.exe exists. No package bytes, paths or identity cross the boundary.
export function preflight(args, build = buildReviewerInstallationSourceV1) {
  const head = args[1];
  if (args.length !== 2 || args[0] !== '--expected-main' ||
      typeof head !== 'string' || !/^[a-f0-9]{40}$/.test(head)) throw Error('INVALID_SCOPE');
  const r = build({ expectedMain: head });
  if (r.sourceHead !== head || typeof r.sourceTree !== 'string' ||
      !/^[a-f0-9]{40}$/.test(r.sourceTree) || r.sourceFileCount !== 26 ||
      r.installationPerformed !== false || r.qualified !== false ||
      typeof r.script !== 'string' || !r.script ||
      createHash('sha256').update(r.script).digest('hex') !== r.artifactSha256)
    throw Error('UNVERIFIED_PACKAGE');
  return { state: 'SOURCE_RECONSTRUCTED', sourceHead: head, sourceTree: r.sourceTree,
    artifactSha256: r.artifactSha256, bytes: Buffer.byteLength(r.script),
    installedByAction: false, approvalGranted: false, enrolledByAction: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log(JSON.stringify(preflight(process.argv.slice(2)))); }
  catch { console.log('REVIEWER_PREFLIGHT_UNPROVEN'); process.exitCode = 2; }
}
