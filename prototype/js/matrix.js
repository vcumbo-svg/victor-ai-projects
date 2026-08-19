// matrix.js
// Pure logic for the authority matrix: reading/toggling grants, deriving which
// roles hold a capability, and validating a configuration. No DOM or storage
// access, so this file is unit-tested directly by the Node test runner.

import { CAPABILITY_IDS, matrixFromPreset } from './seed.js';

/** Return true if `roleId` is granted `capId` in the matrix. */
export function hasCapability(matrix, roleId, capId) {
  return Boolean(matrix?.[roleId]?.[capId]);
}

/** Return the list of role ids that hold `capId`. */
export function rolesWithCapability(matrix, capId, roles) {
  return roles.filter((r) => hasCapability(matrix, r.id, capId)).map((r) => r.id);
}

/**
 * Return a NEW matrix with the (roleId, capId) grant flipped. Immutable so the
 * store can diff/re-render predictably.
 */
export function toggleCapability(matrix, roleId, capId) {
  const next = cloneMatrix(matrix);
  next[roleId] = next[roleId] || {};
  next[roleId][capId] = !next[roleId][capId];
  return next;
}

/** Deep-ish clone of a matrix (two levels: role -> cap -> bool). */
export function cloneMatrix(matrix) {
  const out = {};
  for (const roleId of Object.keys(matrix || {})) {
    out[roleId] = { ...matrix[roleId] };
  }
  return out;
}

/**
 * Ensure every role has an entry for every capability. Used after roles are
 * added/renamed so the grid never has holes. Returns a new matrix.
 */
export function normalizeMatrix(matrix, roles) {
  const out = {};
  for (const role of roles) {
    out[role.id] = {};
    for (const capId of CAPABILITY_IDS) {
      out[role.id][capId] = Boolean(matrix?.[role.id]?.[capId]);
    }
  }
  return out;
}

/** Convenience: build a normalized matrix from a preset key. */
export function presetMatrix(presetKey, roles) {
  return normalizeMatrix(matrixFromPreset(presetKey, roles), roles);
}

/**
 * Validate a matrix and return an array of { level, message } findings.
 * level is 'error' | 'warning' | 'info'. This drives the inline guidance shown
 * in the editor so admins don't ship a broken authority model.
 */
export function validateMatrix(matrix, roles) {
  const findings = [];
  const canAuthorize = rolesWithCapability(matrix, 'authorize', roles);
  const canOverride = rolesWithCapability(matrix, 'override', roles);
  const canSuggest = rolesWithCapability(matrix, 'suggest', roles);
  const canView = rolesWithCapability(matrix, 'view_audit', roles);

  if (canSuggest.length === 0) {
    findings.push({ level: 'warning', message: 'No role can suggest an override. The suggest → authorize flow cannot start.' });
  }
  if (canAuthorize.length === 0) {
    findings.push({ level: 'error', message: 'No role can authorize. Suggested overrides would stay pending forever.' });
  }
  if (canOverride.length === 0) {
    findings.push({ level: 'warning', message: 'No role can perform a direct override. There is no break-glass path for urgent hazards.' });
  }
  if (canView.length === 0) {
    findings.push({ level: 'warning', message: 'No role can view the audit log. Compliance reviewers will be locked out.' });
  }

  // A role that can authorize its own suggestions with no other authorizer
  // means there is no separation of duties.
  if (canAuthorize.length === 1 && canSuggest.length === 1 && canAuthorize[0] === canSuggest[0]) {
    findings.push({
      level: 'info',
      message: 'Only one role can both suggest and authorize. Consider separating these duties for stronger governance.',
    });
  }

  if (findings.length === 0) {
    findings.push({ level: 'info', message: 'Looks good — suggest, authorize, override, and audit access are all covered.' });
  }
  return findings;
}
