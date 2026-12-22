import { RDR2_RECORDED_TARGET_HASH } from './registry.mjs';
const types = new Set(['existing-splash', 'launcher-workspace']);
const themes = new Set(['orbit', 'frontier', 'neutral']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o ?? {}, k);
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonempty = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 1024;
const sha = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const path = v => typeof v === 'string' && /^[A-Z]:\\[^"\r\n\x00]+$/i.test(v);
const samePath = (a,b) => path(a) && path(b) && a.toLowerCase() === b.toLowerCase();
const MAX_AGE = 5 * 60 * 1000;
export function validateRegistry(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 100) throw Error('Invalid registry size');
  const ids = new Set(), shortcuts = new Set();
  for (const g of entries) {
    const d = g?.daughter;
    if (!record(g) || !/^[a-z][a-z0-9-]{0,39}$/.test(g.id ?? '') || ids.has(g.id)
      || !nonempty(g.title) || !nonempty(g.shortTitle) || !themes.has(g.theme)
      || !record(d) || !types.has(d.type) || !nonempty(d.title) || !nonempty(d.description)
      || typeof d.shortcut !== 'string' || !/^[\w][\w .-]{0,100}\.lnk$/i.test(d.shortcut)
      || d.shortcut.includes('..') || shortcuts.has(d.shortcut.toLowerCase())
      || g.iconSource !== 'game-executable' || !record(g.evidence)
      || !nonempty(g.evidence.label) || !/^\d{4}-\d{2}-\d{2}$/.test(g.evidence.date)
      || !/^https:\/\/github\.com\/Cheekyfellastef\/stephan-os\//.test(g.evidence.url)
      || !Array.isArray(g.technology) || !g.technology.length ||
      g.technology.some(t => !Array.isArray(t) || t.length !== 2 || !t.every(nonempty)))
      throw Error('Invalid or duplicate registry entry: ' + String(g?.id ?? 'unknown'));
    ids.add(g.id); shortcuts.add(d.shortcut.toLowerCase());
  }
  return entries;
}
export function fresh(at, now = Date.now(), maxAge = MAX_AGE) {
  const t = typeof at === 'string' ? Date.parse(at) : NaN;
  return Number.isFinite(t) && t <= now && now - t <= maxAge;
}
export function governorStatus(snapshot, now = Date.now()) {
  const g = snapshot?.governor;
  if (!record(g) || g.schemaVersion !== 'stephanos.vr-resource-governor.v1' || g.governorVersion !== 3
      || typeof g.active !== 'boolean' || !nonempty(g.phase)) return { tone:'unknown', label:'Governor unknown' };
  if (!fresh(g.updatedAtUtc, now, 30_000)) return { tone:'warn', label:'Governor receipt stale' };
  return { tone:'info', label:'Governor recorded ' + g.phase + (g.active ? ' · active' : ' · inactive') };
}
// A fresh local observation is not runtime success or admission. Never infer observed gameplay.
export function readiness(game, snapshot, now = Date.now()) {
  const unknown = { state: 'UNKNOWN', tone:'unknown', label:'Current readiness unknown', delegate:false, missing:[] };
  if (snapshot?.schemaVersion !== 'stephanos.master-vr-local-observation.v1' || !record(snapshot.games))
    return unknown;
  if (!fresh(snapshot.observedAtUtc, now)) return { ...unknown, state:'STALE', tone:'warn', label:'Local observation stale' };
  const o = own(snapshot.games, game.id) ? snapshot.games[game.id] : null;
  if (!record(o)) return unknown;
  if (o.shortcutPresent === false) return { ...unknown, state:'MISSING', tone:'bad', label:'Shortcut missing', missing:[game.daughter.shortcut] };
  if (Array.isArray(o.missing) && o.missing.length) return { ...unknown, state:'MISSING', tone:'bad', label:'Required component missing', missing:o.missing.filter(nonempty) };
  const s = o.shortcut;
  if (o.shortcutPresent !== true || !record(s) || !path(s.path) ||
      s.path.split('\\').at(-1).toLowerCase() !== game.daughter.shortcut.toLowerCase() ||
      !path(s.target) || typeof s.arguments !== 'string' || s.arguments.length > 8192 ||
      /[\x00\r\n]/.test(s.arguments) || typeof s.workingDirectory !== 'string' ||
      (s.workingDirectory !== '' && !path(s.workingDirectory)) || o.targetPresent !== true)
    return { ...unknown, state:'UNVERIFIED', tone:'warn', label:'Shortcut contract unverified' };
  let valid = false;
  if (game.id === 'starfield' && game.daughter.type === 'existing-splash') {
    const r = o.installReceipt;
    valid = record(r) && r.schemaVersion === 'stephanos.starfield-vr-shortcut-install.v2' &&
      r.finalVerdict === 'STARFIELD_VR_SHORTCUT_INSTALLED' && r.created === true && r.sourceClean === true &&
      o.sourceMatchesReceipt === true && sha(r.splashLauncherSha256) &&
      /^[a-f0-9]{40}$/i.test(r.sourceHead ?? '') &&
      samePath(r.shortcutPath,s.path) && samePath(r.targetPath,s.target) &&
      samePath(r.workingDirectory,s.workingDirectory) && path(r.splashLauncherScript) &&
      path(r.profilePath) && r.arguments === s.arguments &&
      s.arguments === '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' +
        r.splashLauncherScript + '" -ProfilePath "' + r.profilePath + '"';
  } else if (game.id === 'rdr2' && game.daughter.type === 'launcher-workspace') {
    valid = sha(o.targetSha256) && o.targetSha256.toLowerCase() === RDR2_RECORDED_TARGET_HASH &&
      /\.exe$/i.test(s.target);
  }
  if (!valid) return { ...unknown, state:'UNVERIFIED', tone:'warn', label:'Entry identity unverified' };
  return { state:'ENTRY_VERIFIED', tone:'info', label:'Local entry checked', delegate:true, missing:[],
    // Distinct from actual game acknowledgement and governor custody.
    gameplay: 'Not verified by master splash' };
}
export function selectDaughter(entries, id) {
  validateRegistry(entries);
  const game = entries.find(g => g.id === id);
  if (!game) throw Error('Unknown game');
  return game;
}
export function makeHandoff(entries, id, snapshot, now = Date.now()) {
  const g = selectDaughter(entries,id);
  const status = readiness(g,snapshot,now);
  if (!status.delegate) return { allowed:false, reason:status.label };
  const s = snapshot.games[id].shortcut;
  return { allowed:true, gameId:id, daughterType:g.daughter.type, shortcutPath:s.path,
    targetPath:s.target, arguments:s.arguments, workingDirectory:s.workingDirectory,
    observationAt:snapshot.observedAtUtc, startsGameDirectly:g.daughter.type === 'launcher-workspace' };
}
// Owner-injected handoff seam. The prototype supplies only a recording callback.
// The incumbent native host must freshly revalidate the .lnk and enforce its existing admission before opening it.
export async function requestDaughter({ entries, id, snapshot, confirmed, host, now = Date.now() }) {
  const plan = makeHandoff(entries,id,snapshot,now);
  if (!plan.allowed) return plan;
  if (confirmed !== true || typeof host !== 'function') return { allowed:false, reason:'Explicit handoff confirmation required' };
  return { allowed:true, outcome:await host(Object.freeze(plan)), plan };
}
// Standard Gamepad mapping: edge-triggered, neutral before first use; no held-button repeats.
export function gamepadActions(previous, gamepad) {
  if (!gamepad || gamepad.mapping !== 'standard') return { next:[], actions:[] };
  const b = i => gamepad.buttons?.[i]?.pressed === true;
  const x = gamepad.axes?.[0] ?? 0, y = gamepad.axes?.[1] ?? 0;
  const next = [b(12)||y<-.65,b(13)||y>.65,b(14)||x<-.65,b(15)||x>.65,b(0),b(1)];
  const names = ['up','down','left','right','accept','back'];
  return { next, actions:previous.length === next.length ? names.filter((_,i)=>next[i]&&!previous[i]) : [] };
}
