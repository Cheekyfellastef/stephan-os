import {open} from 'node:fs/promises';
import {evaluateTitleExit} from './starfield2vr-title-exit-correlation.mjs';

try {
  let input = '';
  for await (const part of process.stdin) {
    input += part.toString('utf8');
    if (input.length > 8192) throw new Error('title-exit-oversized-projection');
  }
  const {attempt, process: observed, tracePath} = JSON.parse(input);
  const file = await open(tracePath, 'r');
  let trace;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size < 1 || info.size > 2 * 1024 * 1024) throw new Error('title-exit-invalid-trace');
    const bounded = Buffer.alloc(info.size + 1);
    const {bytesRead} = await file.read(bounded, 0, bounded.length, 0);
    if (bytesRead !== info.size) throw new Error('title-exit-changing-trace');
    trace = bounded.subarray(0, bytesRead);
  } finally { await file.close(); }
  const verdict = evaluateTitleExit(attempt, observed, trace);
  console.log(JSON.stringify(verdict));
  if (verdict.state !== 'ELIGIBLE_EXACT_RESTORE_ONLY') process.exitCode = 2;
} catch {
  console.log(JSON.stringify({state:'HOLD_SLOT', reason:'title-exit-proof-unavailable'}));
  process.exitCode = 2;
}
