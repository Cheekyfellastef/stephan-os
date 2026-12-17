import {lstat, readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {
  sha256Canonical, validateStarfield2VrTitleScreenSlotAdmission,
} from '../../shared/agents/starfield2VrTitleScreenAdmissionV1.mjs';

const hex = (v,n) => typeof v === 'string' && v.length===n && /^[a-f0-9]+$/.test(v);
async function read(file) {
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 65536) throw new Error('fixed-file-untrusted');
  const raw = await readFile(file);
  return {value:JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')),sha256:createHash('sha256').update(raw).digest('hex')};
}
try {
  if (process.argv.length !== 2 || process.platform !== 'win32' || !path.isAbsolute(process.env.USERPROFILE || ''))
    throw new Error('fixed-host-required');
  const vr=path.join(process.env.USERPROFILE,'Documents','Stephanos-openclaw-workspace','vr');
  const [authorityFile,cacheFile,hostFile] = await Promise.all([
    read(path.join(vr,'starfield2vr-title-screen-admission.json')),
    read(path.join(vr,'starfield-vr-provider-cache.json')),
    read(path.join(vr,'starfield2vr-title-screen-host-binding.json')),
  ]);
  const admission=authorityFile.value,manifest=cacheFile.value,host=hostFile.value;
  const authority = validateStarfield2VrTitleScreenSlotAdmission({admission,manifest});
  if (!authority.ok || authority.launchAllowed!==true || admission?.bindings?.providerCacheSha256!==cacheFile.sha256 ||
      sha256Canonical(host)!==sha256Canonical(admission.hostBinding))
    throw new Error('genuine-native-title-host-admission-required');
  const code = await readFile(new URL('./starfield2vr-title-screen-adapter.ps1',import.meta.url));
  if (createHash('sha256').update(code).digest('hex') !== admission.adapter.sourceSha256)
    throw new Error('title-host-adapter-source-not-exact');
  const r=host.observerRelease;
  if (!r || !hex(r.releaseId,32) || !hex(r.sourceHead,40) ||
      !['receiptSha256','dllSha256','manifestSha256','sourceSha256'].every(k=>hex(r[k],64)))
    throw new Error('no-bounded-observer-release-in-signed-host-binding');
  console.log(JSON.stringify({
    releaseId:r.releaseId,sourceHead:r.sourceHead,receiptSha256:r.receiptSha256,
    dllSha256:r.dllSha256,manifestSha256:r.manifestSha256,sourceSha256:r.sourceSha256,
  }));
} catch(error) {
  console.log(JSON.stringify({blocked:String(error.message)}));
  process.exitCode=2;
}
