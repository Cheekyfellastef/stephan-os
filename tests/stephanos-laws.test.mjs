import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import {
  stephanosLaws,
  STEPHANOS_LAW_IDS,
  STEPHANOS_LAWS_VERSION,
  validateStephanosLawShape,
  getStephanosLawById,
  getStephanosZeroFaffPolicy,
} from '../shared/runtime/stephanosLaws.mjs';

const REQUIRED_LAWS = [
  STEPHANOS_LAW_IDS.UNIVERSAL_ENTRY,
  STEPHANOS_LAW_IDS.RUNTIME_TARGET_DISTINCT,
  STEPHANOS_LAW_IDS.ENTRY_SEPARATION,
  STEPHANOS_LAW_IDS.ENTRY_COMPATIBILITY_ONLY,
  STEPHANOS_LAW_IDS.BUILD_TRUTH_PARITY,
  STEPHANOS_LAW_IDS.PROCESS_REUSE_GATES,
  STEPHANOS_LAW_IDS.DIAGNOSTICS_BOUNDARY,
  STEPHANOS_LAW_IDS.ROOT_VS_TILE_ACTION,
  STEPHANOS_LAW_IDS.SHARED_STATE_LAYER,
  STEPHANOS_LAW_IDS.DEVICE_EMBODIMENT,
  STEPHANOS_LAW_IDS.REALITY_SYNC,
  STEPHANOS_LAW_IDS.CANONICAL_WORKSPACE_PRESENTATION,
  STEPHANOS_LAW_IDS.ZERO_FAFF_AUTOMATION,
];

test('Stephanos laws source loads and has active version marker', () => {
  assert.ok(Array.isArray(stephanosLaws));
  assert.ok(stephanosLaws.length >= REQUIRED_LAWS.length);
  assert.match(STEPHANOS_LAWS_VERSION, /^\d{4}-\d{2}-\d{2}\./);
});

test('required Stephanos law IDs exist', () => {
  REQUIRED_LAWS.forEach((lawId) => {
    const law = getStephanosLawById(lawId);
    assert.ok(law, `Expected required law ${lawId} to exist.`);
  });
});

test('each law has required runtime-render fields', () => {
  stephanosLaws.forEach((law) => {
    const validation = validateStephanosLawShape(law);
    assert.equal(validation.valid, true, `Law ${law?.id || 'unknown'} missing: ${validation.missingFields.join(', ')}`);
  });
});

test('project-wide no-faff policy carries canonical behavior and preserves consequential approval boundaries', () => {
  const law = getStephanosLawById(STEPHANOS_LAW_IDS.ZERO_FAFF_AUTOMATION);
  const policy = getStephanosZeroFaffPolicy();
  assert.equal(policy.lawId, 'law-best-click-is-no-click-project-wide');
  assert.equal(policy.lawsVersion, STEPHANOS_LAWS_VERSION);
  assert.equal(policy.invariantType, 'hard');
  assert.equal(policy.severity, 'critical');
  assert.equal(policy.status, 'active');
  for (const field of ['title', 'shortStatement', 'fullDescription', 'operatorImplication', 'engineeringImplication']) {
    assert.equal(policy[field], law[field], field);
  }
  assert.match(policy.fullDescription, /retry bounded recoverable failures/);
  assert.match(policy.fullDescription, /Manual configuration is a break-glass fallback/);
  assert.match(policy.fullDescription, /preserve explicit approval boundaries for consequential actions/);
  assert.match(policy.operatorImplication, /only when automatic recovery is impossible/);
  assert.equal(Object.isFrozen(policy), true);
});

test('repository-wide and documentation instructions bind the same canonical no-faff law', () => {
  for (const path of ['AGENTS.md', 'docs/AGENTS.md']) {
    const instructions = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(instructions, /Every Stephanos agent, chat and controller must load `shared\/runtime\/stephanosLaws\.mjs`/);
    assert.ok(instructions.includes(STEPHANOS_LAW_IDS.ZERO_FAFF_AUTOMATION));
    assert.match(instructions, /Preserve every existing safety, custody and protected execution boundary/);
  }
});

test('law related file mappings remain valid enough to catch drift', () => {
  stephanosLaws.forEach((law) => {
    law.relatedFiles.forEach((filePath) => {
      assert.equal(existsSync(filePath), true, `Law ${law.id} references missing path: ${filePath}`);
    });
  });
});

test('Zero Friction propagates through the existing project-wide guardrail', () => {
  const policy = getStephanosZeroFaffPolicy();
  assert.match(policy.title, /Zero Friction/);
  assert.match(policy.shortStatement, /zero operator steps/);
  assert.match(policy.fullDescription, /verified standing consent within scope/);
  assert.match(policy.fullDescription, /preserve explicit approval boundaries/);
  assert.match(policy.engineeringImplication, /automation debt/);
  assert.match(policy.engineeringImplication, /Continue independent work in parallel/);
  for (const path of ['docs/stephanos-laws.md', 'docs/stephanos-guardrails-v2.md']) {
    assert.match(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), /Zero Friction guardrail/);
  }
});


test('Action first, reporting after is projected without granting new authority', () => {
  const p = getStephanosZeroFaffPolicy();
  assert.match(p.engineeringImplication, /Action first, reporting after: take the next authorized step with the existing owner, then verify and report the result\./);
  assert.match(p.engineeringImplication, /retain the owner and resume condition, fix or escalate the blocker/);
  assert.match(p.engineeringImplication, /continue independent work/);
  assert.match(p.fullDescription, /preserve explicit approval boundaries for consequential actions/);
  for (const path of ['AGENTS.md', 'docs/AGENTS.md', 'docs/stephanos-laws.md', 'docs/stephanos-guardrails-v2.md']) {
    const text = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(text, /Action first, reporting after/);
    assert.match(text, /Ask first when a real decision or approval is required/);
  }
});
