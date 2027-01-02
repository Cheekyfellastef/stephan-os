// One adversarial descriptor set feeds all three fixed platform predicates.
// Actual C++ execution is performed by the existing native build fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('unmanaged ACL fixture uses the same complete adversarial descriptor vectors', () => {
  const data = JSON.parse(readFileSync(new URL('./fixtures/sovereign-owner-observation-acl-v1.json', import.meta.url), 'utf8'));
  assert.equal(data.schemaVersion, 'stephanos.owner-observer-acl-fixture.v1');
  assert.ok(Array.isArray(data.vectors) && data.vectors.length >= 36);
  const roles = { package: 'AclRole::ProtectedPackage', 'os-ancestor': 'AclRole::OsAncestor',
    'os-tool': 'AclRole::TrustedDependency', unknown: 'static_cast<AclRole>(99)' };
  const binaries = [];
  const rows = data.vectors.map((row, index) => {
    assert.equal(typeof row.name, 'string');
    assert.equal(typeof row.expected, 'boolean'); assert.ok(Object.hasOwn(roles, row.role));
    let descriptor;
    if (Object.hasOwn(row, 'sddl')) {
      assert.equal(typeof row.sddl, 'string'); assert.equal(Object.hasOwn(row, 'binaryBase64'), false);
      descriptor = 'L' + JSON.stringify(row.sddl) + ',nullptr,0';
    } else {
      assert.equal(typeof row.binaryBase64, 'string');
      const bytes = Buffer.from(row.binaryBase64, 'base64');
      assert.equal(bytes.toString('base64'), row.binaryBase64); assert.ok(bytes.length >= 20 && bytes.length <= 4096);
      const name = 'AclPolicyBinaryV1_' + index;
      binaries.push('static const unsigned char ' + name + '[]={' + [...bytes].map(value => '0x' + value.toString(16).padStart(2, '0')).join(',') + '};\n');
      descriptor = 'nullptr,' + name + ',sizeof(' + name + ')';
    }
    return ' {' + JSON.stringify(row.name) + ',' + descriptor + ',' + roles[row.role] + ',' + row.expected + '},';
  });
  const expected = binaries.join('') + 'static const AclPolicyCaseV1 AclPolicyCasesV1[]={\n' + rows.join('\n') + '\n};\n';
  const native = readFileSync(new URL('./windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const prefix = '// BEGIN SHARED ACL VECTORS V1\n', suffix = '// END SHARED ACL VECTORS V1';
  assert.equal(native.split(prefix).length, 2); assert.equal(native.split(suffix).length, 2);
  assert.equal(native.split(prefix)[1].split(suffix)[0], expected);
});
