import { generateKeyPairSync, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposePin } from './prepare-reviewer-policy-pin.mjs';

function fixture(bits) {
  const {publicKey} = generateKeyPairSync('rsa',{modulusLength:bits});
  const der = publicKey.export({type:'spki',format:'der'});
  return [der.toString('base64'),createHash('sha256').update(der).digest('hex')];
}
const [data,fp] = fixture(3072);
test('rejects the operator fingerprint before reading source',()=>{
  assert.throws(()=>proposePin(data,'b5301b18840790c10acf7feb4fe860e18291af153466c075f5924cef28b56673'),/OPERATOR_KEY_FORBIDDEN/);
});
test('requires fingerprint and exact DER match',()=>{
  assert.throws(()=>proposePin(data,''),/FINGERPRINT_REQUIRED/);
  assert.throws(()=>proposePin(data,'0'.repeat(64)),/FINGERPRINT_MISMATCH/);
  assert.throws(()=>proposePin(data+'!',fp),/NONCANONICAL_BASE64/);
  assert.throws(()=>proposePin('x'.repeat(2049),fp),/PUBLIC_SPKI_REQUIRED/);
});
test('rejects small test key',()=>assert.throws(()=>proposePin(...fixture(2048)),/RSA_PROFILE_REQUIRED/));
test('rejects changed source',()=>assert.throws(()=>proposePin(data,fp,()=>Buffer.from('changed')),/SOURCE_CHANGED/));
test('only proposes matching pins on the exact independently reviewed unpinned source pair',()=>{
  const read = p=>readFileSync(new URL('../'+p,import.meta.url));
  const diff=proposePin(data,fp,read);
  const pins=[...diff.matchAll(/^\+.*Modulus = ['"]([A-Za-z0-9+/=]+)['"];$/gmi)];
  assert.equal(pins.length,2);
  assert.equal(pins[0][1],pins[1][1]);
  const added=diff.split('\n').filter(line=>line.startsWith('+')&&!line.startsWith('+++'));
  assert.equal(added.length,2);
  assert.match(added[0],/^\+const policyModulus = '[A-Za-z0-9+/=]+';$/);
  assert.match(added[1],/^\+    static readonly string PolicyModulus = "[A-Za-z0-9+/=]+";$/);
  assert.throws(()=>proposePin(data,fp,p=>p.endsWith('.mjs')?Buffer.from('changed'):read(p)),/SOURCE_CHANGED/);
  assert.throws(()=>proposePin(data,fp,p=>p.endsWith('.cs')?Buffer.from('changed'):read(p)),/SOURCE_CHANGED/);
});
