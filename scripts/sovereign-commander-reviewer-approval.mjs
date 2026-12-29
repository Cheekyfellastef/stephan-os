// #1574, attended, non-elevated local Commander only. Never a mailbox action.
// After reviewer-operator-receipt.ps1 -Dispatch, use the same inspected plan:
// node scripts/sovereign-commander-reviewer-approval.mjs PLAN_FILE OPERATOR_RUN request
// Replace "request" with the returned independent run ID for read-only reconciliation.
// A lost dispatch reply requires reconciliation in Actions. Never retry automatically.
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { hostname } from 'node:os';

const repo = 'Cheekyfellastef/stephan-os';
const workflow = 470864278;
const operator = 267490109;
const path = '.github/workflows/reviewer-deployment-approval.yml';
const requireThat = (ok, reason) => { if (!ok) throw Error(reason); };
const id = n => Number.isSafeInteger(n) && n > 0;
const url = n => 'https://github.com/' + repo + '/actions/runs/' + n;
const output = (state, run) => ({
  state, run: url(run), policySignatureVerified: false, installationAuthority: false,
  installationPerformed: false, qualified: false, reviewPerformed: false
});

export function reconcile({bytes, machine, operatorRun, action, api, probe, now}) {
  requireThat(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 16384, 'PLAN_SIZE');
  const lines = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(bytes).split('\n');
  const [schema, repository, host, mode, head, expires] = lines;
  requireThat(schema === 'Stephanos.FirstReleaseSigner.v1' && repository === repo &&
    host === machine && ['PROVISION','COUNTERSIGN'].includes(mode) &&
    /^[0-9a-f]{40}$/.test(head) && /^[0-9]{10}$/.test(expires) &&
    lines.at(-1) === '' && lines.length > 7 && !bytes.includes(13), 'PLAN_SCOPE');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const scope = route => ['Reviewer '+route,mode,digest,expires].join(' / ');
  const fresh = () => {
    requireThat(api('git/ref/heads/main').object?.sha === head, 'MAIN_CHANGED');
    const clock = now();
    requireThat(Number.isSafeInteger(clock) && +expires > clock && +expires <= clock+3600, 'PLAN_EXPIRED');
  };
  function checkRun(run, route, job) {
    requireThat(id(run), 'RUN_ID');
    const r = api('actions/runs/'+run);
    requireThat(r.id === run && r.workflow_id === workflow && r.path === path &&
      r.repository?.id === 1179385578 && r.repository.full_name === repo &&
      r.event === 'workflow_dispatch' && r.head_branch === 'main' && r.head_sha === head &&
      r.run_attempt === 1 && r.actor?.id === operator && r.triggering_actor?.id === operator &&
      r.display_title === scope(route), 'RUN_BINDING');
    if (r.status !== 'completed') return false;
    requireThat(r.conclusion === 'success', 'RUN_FAILED');
    const result = api('actions/runs/'+run+'/attempts/1/jobs?per_page=100');
    const jobs = result.jobs.filter(x => x.name === job);
    requireThat(result.total_count === result.jobs.length && jobs.length === 1 &&
      jobs[0].run_id === run && jobs[0].head_sha === head &&
      jobs[0].conclusion === 'success', 'JOB_UNPROVEN');
    return true;
  }
  fresh();
  requireThat(checkRun(operatorRun,'OPERATOR_RECEIPT','operator'), 'OPERATOR_PENDING');
  const local = probe(['--expected-main',head]);
  requireThat(local.state === 'SOURCE_RECONSTRUCTED' && local.sourceHead === head &&
    local.installedByAction === false && local.approvalGranted === false, 'LOCAL_SOURCE_UNPROVEN');
  if (action === 'request') {
    const list = api('actions/workflows/'+workflow+'/runs?event=workflow_dispatch&head_sha='+head+'&per_page=100');
    requireThat(list.total_count === list.workflow_runs.length &&
      list.workflow_runs.some(r => r.id === operatorRun) &&
      !list.workflow_runs.some(r => r.display_title === scope('INDEPENDENT_APPROVAL')), 'RECONCILE_EXISTING_RUN');
    fresh();
    const inputs = {route:'INDEPENDENT_APPROVAL',mode,plan_sha256:digest,expires};
    const sent = api('actions/workflows/'+workflow+'/dispatches',{ref:'main',inputs});
    requireThat(id(sent.workflow_run_id) && sent.html_url === url(sent.workflow_run_id), 'DISPATCH_UNCONFIRMED');
    return output('INDEPENDENT_DECISION_REQUESTED',sent.workflow_run_id);
  }
  requireThat(id(action) && action !== operatorRun, 'INDEPENDENT_RUN_ID');
  if (!checkRun(action,'INDEPENDENT_APPROVAL','approve')) return output('DECISION_PENDING',action);
  const rows = api('actions/runs/'+action+'/approvals');
  const row = rows[0];
  requireThat(Array.isArray(rows) && rows.length === 1 && row.state === 'approved' &&
    row.user?.type === 'User' && id(row.user.id) && row.user.id !== operator &&
    row.comment === ['APPROVE',mode,head,digest,expires].join(' ') &&
    row.environments?.length === 1 && row.environments[0].name === 'reviewer-first-release' &&
    id(row.environments[0].id), 'DECISION_UNPROVEN');
  fresh();
  return output('PLAN_DECISION_OBSERVED_LOCAL_POLICY_REQUIRED',action);
}

function github(endpoint, body) {
  const args = ['api','--hostname','github.com','-H','X-GitHub-Api-Version: 2026-03-10',
    'repos/'+repo+'/'+endpoint];
  if (body) args.push('--method','POST','--input','-');
  const r = spawnSync('C:\\Program Files\\GitHub CLI\\gh.exe',args,{
    input:body ? JSON.stringify(body) : undefined, encoding:'utf8', timeout:20000,
    maxBuffer:4194304, shell:false, env:{...process.env,GH_PROMPT_DISABLED:'1',GH_FORCE_TTY:''}
  });
  try { if (r.status === 0 && !r.error) return JSON.parse(r.stdout); } catch {}
  throw Error(body ? 'DISPATCH_UNCONFIRMED' : 'GITHUB_READ_UNPROVEN');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    requireThat(process.platform === 'win32' && process.stdin.isTTY && process.stdout.isTTY &&
      process.argv.length === 5, 'LOCAL_CONSOLE_REQUIRED');
    const [file,run,next] = process.argv.slice(2);
    const stat = lstatSync(file);
    requireThat(stat.isFile() && stat.nlink === 1 && stat.size <= 16384, 'PLAN_FILE');
    const {preflight} = await import('./sovereign-reviewer-preflight.mjs');
    console.log(JSON.stringify(reconcile({bytes:readFileSync(file),machine:hostname(),
      operatorRun:Number(run),action:next === 'request' ? next : Number(next),
      api:github,probe:preflight,now:()=>Math.floor(Date.now()/1000)})));
  } catch (e) {
    console.error(/^[A-Z_]{3,60}$/.test(e.message) ? e.message : 'APPROVAL_CHECK_UNPROVEN');
    process.exitCode = 2;
  }
}
