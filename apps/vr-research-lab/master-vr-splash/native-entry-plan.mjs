// Native WinForms adapter consumes the same registry/model; stdin is local, no HTTP.
import { registry } from './registry.mjs';
import { readiness, makeHandoff, governorStatus, validateRegistry } from './model.mjs';
const MAX_BYTES = 1024 * 1024;
const chunks = [];
let size = 0;
try {
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_BYTES) throw Error('Observation too large');
    chunks.push(chunk);
  }
  const snapshot = JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''));
  validateRegistry(registry);
  const args = process.argv.slice(2);
  if (args.length !== 1) throw Error('Expected one fixed action');
  const id = args[0];
  if (id === 'catalogue') {
    const games = registry.map(g=>({
      id:g.id,title:g.title,daughter:g.daughter,technology:g.technology,evidence:g.evidence,
      readiness:readiness(g,snapshot),
      // Bounded local PNGs only; never publish this observation to GitHub.
      iconPngBase64: (()=>{const i=snapshot?.games?.[g.id]?.iconPngBase64;return typeof i==='string'&&i.length<250000&&/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(i)?i:null;})()
    }));
    process.stdout.write(JSON.stringify({games,governor:governorStatus(snapshot)}));
  } else if (registry.some(g=>g.id===id)) {
    process.stdout.write(JSON.stringify(makeHandoff(registry,id,snapshot)));
  } else { throw Error('Unknown native action'); }
} catch (e) {
  process.stderr.write('MASTER_VR_PLAN_REFUSED: '+String(e.message).slice(0,180)+'\n');
  process.exitCode=1;
}
