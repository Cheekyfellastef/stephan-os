// #1574 offline preparation only. Never run with elevation. No network, writes,
// key generation, signing or installation. Requires Node 24. Read the public
// SPKI (canonical DER as base64) on stdin, never private material.
// node scripts/prepare-reviewer-policy-pin.mjs <authenticated-SPKI-SHA256> < public.b64
// The fingerprint must come from a separate authenticated custody record.
// The resulting diff is a proposal for protected review, never an approval.
import { createHash, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const operator = 'b5301b18840790c10acf7feb4fe860e18291af153466c075f5924cef28b56673';
const targets = [
  ['scripts/sovereign-reviewer-first-commissioning.mjs', 'd82ee824941650f46a61be4f594c1f0f0df07ecc', "const policyModulus = '';"],
  ['scripts/windows/ReviewerReleaseServiceV1.cs', '1c531749ec126cb3a49570fb274138c17bddde3e', '    static readonly string PolicyModulus = "";'],
];
function requireThat(ok, reason) {
  if (!ok) throw new Error(reason);
}
export function proposePin(publicText, fingerprint, read) {
  requireThat(typeof fingerprint === 'string' && /^[a-f0-9]{64}$/.test(fingerprint), 'FINGERPRINT_REQUIRED');
  requireThat(fingerprint !== operator, 'OPERATOR_KEY_FORBIDDEN');
  requireThat(typeof publicText === 'string' && publicText.length <= 2048, 'PUBLIC_SPKI_REQUIRED');
  const encoded = publicText.replace(/\r?\n$/, '');
  const der = Buffer.from(encoded, 'base64');
  requireThat(encoded && der.toString('base64') === encoded, 'NONCANONICAL_BASE64');
  requireThat(createHash('sha256').update(der).digest('hex') === fingerprint, 'FINGERPRINT_MISMATCH');
  const key = createPublicKey({key: der, format: 'der', type: 'spki'});
  requireThat(key.export({format:'der',type:'spki'}).equals(der), 'NONCANONICAL_SPKI');
  const { modulusLength, publicExponent } = key.asymmetricKeyDetails;
  requireThat(key.asymmetricKeyType === 'rsa' && publicExponent === 65537n &&
    modulusLength >= 3072 && modulusLength <= 8192 && modulusLength % 8 === 0, 'RSA_PROFILE_REQUIRED');
  const modulus = Buffer.from(key.export({format:'jwk'}).n,'base64url').toString('base64');
  return targets.map(([path, expected, line]) => {
    const bytes = read(path);
    requireThat(Buffer.isBuffer(bytes) && bytes.length <= 4194304, 'SOURCE_REQUIRED');
    const blob = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    requireThat(blob === expected, 'SOURCE_CHANGED_REVIEW_REQUIRED');
    const lines = bytes.toString('utf8').split('\n');
    const index = lines.indexOf(line);
    requireThat(index >= 3 && index === lines.lastIndexOf(line) && index+3 < lines.length, 'PIN_SLOT_CHANGED');
    const context = part => part.map(s=>' '+s);
    return ['diff --git a/'+path+' b/'+path,'--- a/'+path,'+++ b/'+path,
      '@@ -'+(index-2)+',7 +'+(index-2)+',7 @@',
      ...context(lines.slice(index-3,index)), '-'+line,
      '+'+line.slice(0,-2)+modulus+line.slice(-2), ...context(lines.slice(index+1,index+4))].join('\n')+'\n';
  }).join('');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    requireThat(process.argv.length === 3, 'EXPECTED_AUTHENTICATED_FINGERPRINT');
    let data = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      data += chunk;
      requireThat(data.length <= 2048, 'INPUT_TOO_LARGE');
    }
    const patch = proposePin(data,process.argv[2],p=>readFileSync(new URL('../'+p,import.meta.url)));
    process.stderr.write('PROPOSAL ONLY. Verify independent custody and current operator exclusion before protected review.\n');
    process.stdout.write(patch);
  } catch (e) {
    process.stderr.write('HOLD: '+(/^[A-Z_]+$/.test(e.message)?e.message:'INVALID_INPUT_OR_SOURCE')+'\n');
    process.exitCode=1;
  }
}
