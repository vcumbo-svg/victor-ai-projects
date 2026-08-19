// Tests for the authority-matrix logic. Run with `npm test` (Node's built-in
// test runner). No external dependencies.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  hasCapability,
  rolesWithCapability,
  toggleCapability,
  normalizeMatrix,
  presetMatrix,
  validateMatrix,
} from '../js/matrix.js';
import { DEFAULT_ROLES, CAPABILITY_IDS } from '../js/seed.js';

test('presetMatrix produces a full grid for every role and capability', () => {
  const m = presetMatrix('standard_safety', DEFAULT_ROLES);
  for (const role of DEFAULT_ROLES) {
    for (const cap of CAPABILITY_IDS) {
      assert.equal(typeof m[role.id][cap], 'boolean');
    }
  }
  // In the standard hierarchy an operator can suggest but not override.
  assert.equal(hasCapability(m, 'operator', 'suggest'), true);
  assert.equal(hasCapability(m, 'operator', 'override'), false);
  // Safety officer can override.
  assert.equal(hasCapability(m, 'safety_officer', 'override'), true);
});

test('toggleCapability is immutable and flips a single cell', () => {
  const m = presetMatrix('standard_safety', DEFAULT_ROLES);
  const before = hasCapability(m, 'operator', 'override');
  const m2 = toggleCapability(m, 'operator', 'override');
  assert.equal(hasCapability(m, 'operator', 'override'), before, 'original unchanged');
  assert.equal(hasCapability(m2, 'operator', 'override'), !before, 'copy flipped');
});

test('rolesWithCapability returns the right roles', () => {
  const m = presetMatrix('standard_safety', DEFAULT_ROLES);
  const authorizers = rolesWithCapability(m, 'authorize', DEFAULT_ROLES);
  assert.ok(authorizers.includes('supervisor'));
  assert.ok(authorizers.includes('safety_officer'));
  assert.ok(!authorizers.includes('operator'));
});

test('normalizeMatrix fills holes for newly added roles', () => {
  const partial = { operator: { suggest: true } };
  const roles = [...DEFAULT_ROLES, { id: 'contractor', name: 'Contractor', tier: 5 }];
  const m = normalizeMatrix(partial, roles);
  assert.equal(m.contractor.suggest, false);
  assert.equal(m.operator.suggest, true);
  assert.equal(m.operator.override, false);
});

test('validateMatrix flags an error when nobody can authorize', () => {
  const m = presetMatrix('standard_safety', DEFAULT_ROLES);
  // Strip authorize from everyone.
  let stripped = m;
  for (const role of DEFAULT_ROLES) {
    if (hasCapability(stripped, role.id, 'authorize')) {
      stripped = toggleCapability(stripped, role.id, 'authorize');
    }
  }
  const findings = validateMatrix(stripped, DEFAULT_ROLES);
  assert.ok(findings.some((f) => f.level === 'error' && /authorize/i.test(f.message)));
});

test('validateMatrix is happy with a complete preset', () => {
  const m = presetMatrix('standard_safety', DEFAULT_ROLES);
  const findings = validateMatrix(m, DEFAULT_ROLES);
  assert.ok(!findings.some((f) => f.level === 'error'));
});
