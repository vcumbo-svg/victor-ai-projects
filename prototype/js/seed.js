// seed.js
// Default data for the Route Override prototype: capabilities, role tiers,
// opinionated presets, and sample routes/actors used by the "Operate" flow.
//
// Everything here is pure data with no DOM or storage dependencies, so it can
// be imported both in the browser and by the Node test runner.

/**
 * The four capabilities that make up the authority matrix.
 * Order matters: it is the column order rendered in the matrix editor.
 */
export const CAPABILITIES = [
  {
    id: 'suggest',
    label: 'Suggest / Initiate',
    short: 'Suggest',
    description:
      'Propose a route override for review. This does not change the route on its own — it creates a pending request that an authorizer must approve.',
  },
  {
    id: 'authorize',
    label: 'Authorize',
    short: 'Authorize',
    description:
      'Approve a pending override that was suggested by another role. Authorizing applies the override.',
  },
  {
    id: 'override',
    label: 'Override',
    short: 'Override',
    description:
      'Directly apply a route override without waiting for separate authorization (e.g. a safety officer acting on an urgent hazard).',
  },
  {
    id: 'view_audit',
    label: 'View Audit Log',
    short: 'View audit',
    description:
      'Access the append-only audit trail of override actions. Used to gate who can read compliance evidence.',
  },
];

export const CAPABILITY_IDS = CAPABILITIES.map((c) => c.id);

/**
 * Default predefined role tiers. `tier` is an ascending seniority number used
 * only for display ordering. Admins can rename these or add custom tiers.
 */
export const DEFAULT_ROLES = [
  { id: 'operator', name: 'Operator', tier: 1, description: 'Front-line operator running routes on the floor.' },
  { id: 'supervisor', name: 'Supervisor', tier: 2, description: 'Shift supervisor overseeing a group of operators.' },
  { id: 'safety_officer', name: 'Safety Officer', tier: 3, description: 'Owns safety compliance; can always override in a hazard.' },
  { id: 'admin', name: 'Administrator', tier: 4, description: 'Workspace admin who configures permissions and reviews audits.' },
];

/**
 * Opinionated presets for common org shapes. Each maps role id -> capability ids.
 * These give admins a safe starting point instead of a blank grid.
 */
export const PRESETS = {
  standard_safety: {
    key: 'standard_safety',
    name: 'Standard safety hierarchy',
    description:
      'Operators suggest, supervisors authorize, safety officers can override, and admins review the audit log. Recommended for most safety-sensitive deployments.',
    matrix: {
      operator: ['suggest'],
      supervisor: ['suggest', 'authorize'],
      safety_officer: ['suggest', 'authorize', 'override', 'view_audit'],
      admin: ['authorize', 'view_audit'],
    },
  },
  flat_trusted: {
    key: 'flat_trusted',
    name: 'Flat trusted team',
    description:
      'A small, trusted team where operators and supervisors can both suggest and authorize. Only safety officers and admins can override or read the audit log.',
    matrix: {
      operator: ['suggest', 'authorize'],
      supervisor: ['suggest', 'authorize'],
      safety_officer: ['suggest', 'authorize', 'override', 'view_audit'],
      admin: ['override', 'view_audit'],
    },
  },
  centralized: {
    key: 'centralized',
    name: 'Centralized control',
    description:
      'Tightly controlled: only supervisors and above can suggest, and only safety officers can override. Best for highly regulated sites.',
    matrix: {
      operator: [],
      supervisor: ['suggest'],
      safety_officer: ['suggest', 'authorize', 'override', 'view_audit'],
      admin: ['authorize', 'view_audit'],
    },
  },
};

export const DEFAULT_PRESET_KEY = 'standard_safety';

/** Sample routes/assets that can be overridden in the Operate flow. */
export const SAMPLE_ROUTES = [
  { id: 'RT-1042', name: 'Warehouse Loop A', asset: 'AGV-07' },
  { id: 'RT-2210', name: 'Dock-to-Storage', asset: 'AGV-12' },
  { id: 'RT-3388', name: 'Cold Aisle Sweep', asset: 'AMR-03' },
  { id: 'RT-4501', name: 'Perimeter Patrol', asset: 'AMR-09' },
];

/** Sample people, one per default role, used to "act as" in the Operate flow. */
export const SAMPLE_ACTORS = [
  { id: 'u_alex', name: 'Alex Operator', roleId: 'operator' },
  { id: 'u_sam', name: 'Sam Supervisor', roleId: 'supervisor' },
  { id: 'u_riley', name: 'Riley Safety', roleId: 'safety_officer' },
  { id: 'u_dana', name: 'Dana Admin', roleId: 'admin' },
];

/** Build a fresh matrix ({roleId: {capId: bool}}) from a preset definition. */
export function matrixFromPreset(presetKey, roles = DEFAULT_ROLES) {
  const preset = PRESETS[presetKey] || PRESETS[DEFAULT_PRESET_KEY];
  const matrix = {};
  for (const role of roles) {
    matrix[role.id] = {};
    const granted = preset.matrix[role.id] || [];
    for (const capId of CAPABILITY_IDS) {
      matrix[role.id][capId] = granted.includes(capId);
    }
  }
  return matrix;
}
