import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const wrapperUrl = new URL('./independent-merge-security-review-with-openclaw-specialist-v1.mjs', import.meta.url);

async function source() {
  return readFile(wrapperUrl, 'utf8');
}

test('OpenClaw specialist composes after the existing Windows specialist wrapper', async () => {
  const text = await source();
  assert.match(text, /const PRIOR_WRAPPER = 'scripts\/independent-merge-security-review-with-windows-specialist-v1\.mjs'/);
  assert.match(text, /spawnSync\(process\.execPath, \[PRIOR_WRAPPER\]/);
  assert.match(text, /shell: false/);
  assert.match(text, /if \(child\.status === 0\) return;/);
  assert.match(text, /if \(!fs\.existsSync\(artifactPath\)\) process\.exit\(child\.status \|\| 1\);/);
});

test('OpenClaw specialist can act only on an exact digest-bound findings artifact', async () => {
  const text = await source();
  assert.match(text, /stephanos\.independent-review-findings-artifact\.v1/);
  assert.match(text, /stephanos\.independent-review\.findings-artifact/);
  assert.match(text, /artifact\?\.payloadSha256 !== independentReviewFindingsArtifactPayloadSha256\(artifact\)/);
  assert.match(text, /analyzeOpenClawBuilderProviderSpecialistReviewV1/);
  assert.match(text, /if \(!probe\.eligible\) process\.exit\(child\.status \|\| 1\);/);
  assert.match(text, /if \(!specialist\.eligible\) process\.exit\(child\.status \|\| 1\);/);
});

test('OpenClaw specialist source reads are bounded exact-head GitHub reads', async () => {
  const text = await source();
  assert.match(text, /\/contents\/\$\{encodedPath\}\?ref=\$\{encodeURIComponent\(sourceHead\)\}/);
  assert.match(text, /payload\?\.type !== 'file'/);
  assert.match(text, /payload\?\.path !== path/);
  assert.match(text, /payload\?\.encoding !== 'base64'/);
  assert.match(text, /payload\.size > WINDOWS_AUTHORITY_SOURCE_MAX_BYTES/);
  assert.match(text, /redirect: 'error'/);
  assert.doesNotMatch(text, /method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
});

test('OpenClaw specialist re-proves current main and exact reconciliation lineage', async () => {
  const text = await source();
  assert.match(text, /exactReconciliationLineage\(artifact\.repository, artifact\.sourceHead, artifact\.baseSha\)/);
  assert.match(text, /\/git\/ref\/heads\/main/);
  assert.match(text, /\/git\/commits\/\$\{encodeURIComponent\(sourceHead\)\}/);
  assert.match(text, /\/compare\/\$\{encodeURIComponent\(baseSha\)\}\.\.\.\$\{encodeURIComponent\(sourceHead\)\}/);
  assert.match(text, /liveMainBeforeSha/);
  assert.match(text, /liveMainAfterSha/);
});

test('replacement artifact remains exact runner-temp exclusive and fail closed on findings', async () => {
  const text = await source();
  assert.match(text, /resolve\(runnerTemp, INDEPENDENT_REVIEW_ARTIFACT_FILE\)/);
  assert.match(text, /fs\.rmSync\(path, \{ force: false \}\)/);
  assert.match(text, /flag: 'wx'/);
  assert.match(text, /mode: 0o600/);
  assert.match(text, /if \(!specialist\.clean\)/);
  assert.match(text, /finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'/);
  assert.match(text, /process\.exitCode = 1/);
  assert.match(text, /finalVerdict: 'INDEPENDENT_SECURITY_REVIEW_CLEAN'/);
});

test('wrapper grants no repository, merge, deployment or host mutation authority', async () => {
  const text = await source();
  assert.doesNotMatch(text, /gh\s+pr\s+(?:merge|ready)|git\s+(?:push|reset|clean|rebase)|Stop-Process|Restart-Computer|shutdown\.exe|taskkill|Invoke-Expression|\beval\s*\(/i);
  assert.doesNotMatch(text, /contents:\s*write|pull-requests:\s*write|deployments:\s*write/i);
  assert.doesNotMatch(text, /spawnSync\([^\n]+shell:\s*true/i);
});


test('PR #3984 wrapper alone collects exact original, current tree and direct policy comparison from existing Git reads',async()=>{
 const text=await source();
 assert.match(text,/artifact\.prNumber === 3984/);
 assert.match(text,/artifact\.branch === 'fix\/1506-auto-reply-own-data-identity-20270101'/);
 assert.match(text,/exact3984\s*\? await exactReconciliationLineage\(artifact\.repository, artifact\.sourceHead, artifact\.baseSha, true\)/);
 assert.match(text,/exact3984 = false/);
 assert.match(text,/originalHead='c6b91a3b24078036d0ee0e1c67ff7b4bbd7aeb16'/);
 assert.match(text,/policyBaseParents\.length!==1/);
 assert.match(text,/sourceTreeSha:text\(sourceCommit\?\.tree\?\.sha\)/);
 assert.match(text,/policyBaseTreeSha:text\(policyBase\?\.tree\?\.sha\)/);
 assert.match(text,/policyComparison=await githubJson/);
 assert.match(text,/baseSources=await Promise\.all/);
 assert.match(text,/exactAutoReply3984Modes\(owner,repo,text\(sourceCommit\?\.tree\?\.sha\)\.toLowerCase\(\)\)/);
 assert.match(text,/exactAutoReply3984Modes\(owner,repo,text\(policyBase\?\.tree\?\.sha\)\.toLowerCase\(\)\)/);
 assert.match(text,/pick\(root,'shared','tree','040000'\)/);
 assert.match(text,/pick\(shared,'agents','tree','040000'\)/);
 assert.match(text,/pick\(agents,name,'blob','100644'\)/);
 assert.match(text,/tree\.truncated!==false/);
 assert.match(text,/exactHeadSource\(owner\+'\/'\+repo,path,baseSha\)/);
 assert.match(text,/sourceFiles:Object\.freeze\(filesOf\(comparison\)\)/);
 assert.match(text,/\.\.\.\(exact3984 \? \{ autoReply3984 \} : \{\}\)/);
 assert.doesNotMatch(text,/method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
});
