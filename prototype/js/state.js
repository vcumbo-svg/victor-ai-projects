// state.js
// Central store: holds all prototype state, persists it to localStorage, and
// notifies subscribers on change. Mutations that write audit events are async
// because hashing is async. Only the browser app imports this file.

import {
  DEFAULT_ROLES,
  SAMPLE_ROUTES,
  SAMPLE_ACTORS,
  DEFAULT_PRESET_KEY,
} from './seed.js';
import {
  presetMatrix,
  normalizeMatrix,
  toggleCapability,
  hasCapability,
} from './matrix.js';
import { appendEvent } from './audit.js';

const STORAGE_KEY = 'route-override-prototype/v1';

function defaultState() {
  const roles = DEFAULT_ROLES.map((r) => ({ ...r }));
  return {
    version: 1,
    roles,
    presetKey: DEFAULT_PRESET_KEY,
    matrix: presetMatrix(DEFAULT_PRESET_KEY, roles),
    routes: SAMPLE_ROUTES.map((r) => ({ ...r })),
    actors: SAMPLE_ACTORS.map((a) => ({ ...a })),
    currentActorId: 'u_alex',
    auditLog: [],
    requests: [],
    checklist: {
      reviewRoles: false,
      configureMatrix: false,
      tryOverride: false,
      viewAudit: false,
    },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 1) return parsed;
    return null;
  } catch {
    return null;
  }
}

function slugify(name, existingIds) {
  let base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (!base) base = 'role';
  let id = base;
  let n = 2;
  while (existingIds.includes(id)) {
    id = `${base}_${n++}`;
  }
  return id;
}

function newRequestId(log) {
  const n = log.filter((e) => e.action === 'suggest').length + 1;
  return `OVR-${String(n).padStart(4, '0')}`;
}

export class Store {
  constructor() {
    this.state = load() || defaultState();
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage may be unavailable; prototype still works in-memory */
    }
    for (const fn of this.listeners) fn(this.state);
  }

  // --- selectors -----------------------------------------------------------
  currentActor() {
    return this.state.actors.find((a) => a.id === this.state.currentActorId) || this.state.actors[0];
  }

  currentRole() {
    const actor = this.currentActor();
    return this.state.roles.find((r) => r.id === actor.roleId);
  }

  actorCan(capId) {
    const actor = this.currentActor();
    return hasCapability(this.state.matrix, actor.roleId, capId);
  }

  roleName(roleId) {
    const r = this.state.roles.find((x) => x.id === roleId);
    return r ? r.name : roleId;
  }

  // --- actor / onboarding --------------------------------------------------
  setCurrentActor(actorId) {
    this.state.currentActorId = actorId;
    this.emit();
  }

  completeChecklist(step) {
    if (step in this.state.checklist && !this.state.checklist[step]) {
      this.state.checklist[step] = true;
      this.emit();
    }
  }

  // --- authority matrix ----------------------------------------------------
  setPreset(presetKey) {
    this.state.presetKey = presetKey;
    this.state.matrix = presetMatrix(presetKey, this.state.roles);
    this.state.checklist.configureMatrix = true;
    this.emit();
  }

  toggleCap(roleId, capId) {
    this.state.matrix = toggleCapability(this.state.matrix, roleId, capId);
    this.state.presetKey = 'custom';
    this.state.checklist.configureMatrix = true;
    this.emit();
  }

  addRole(name, description = '') {
    const ids = this.state.roles.map((r) => r.id);
    const id = slugify(name, ids);
    const tier = this.state.roles.length + 1;
    this.state.roles.push({ id, name: name.trim() || id, tier, description });
    this.state.matrix = normalizeMatrix(this.state.matrix, this.state.roles);
    this.state.checklist.reviewRoles = true;
    this.emit();
    return id;
  }

  renameRole(roleId, name) {
    const role = this.state.roles.find((r) => r.id === roleId);
    if (role) {
      role.name = name.trim() || role.name;
      this.state.checklist.reviewRoles = true;
      this.emit();
    }
  }

  // --- override actions (write audit events) -------------------------------
  async suggestOverride(routeId, reason) {
    const actor = this.currentActor();
    const route = this.state.routes.find((r) => r.id === routeId);
    if (!route) throw new Error('Unknown route');
    if (!this.actorCan('suggest')) throw new Error('Your role cannot suggest overrides');

    const requestId = newRequestId(this.state.auditLog);
    this.state.requests.push({
      requestId,
      routeId: route.id,
      asset: route.asset,
      routeName: route.name,
      suggestedBy: actor.name,
      suggestedRole: actor.roleId,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    this.state.auditLog = await appendEvent(this.state.auditLog, {
      actorName: actor.name,
      actorRole: actor.roleId,
      action: 'suggest',
      routeId: route.id,
      asset: route.asset,
      reason,
      status: 'pending',
      requestId,
    });
    this.state.checklist.tryOverride = true;
    this.emit();
    return requestId;
  }

  async authorizeRequest(requestId, reason) {
    const actor = this.currentActor();
    const req = this.state.requests.find((r) => r.requestId === requestId);
    if (!req) throw new Error('Unknown request');
    if (req.status !== 'pending') throw new Error('Request is not pending');
    if (!this.actorCan('authorize')) throw new Error('Your role cannot authorize overrides');
    if (req.suggestedBy === actor.name) throw new Error('You cannot authorize your own suggestion (separation of duties)');

    req.status = 'authorized';
    req.authorizedBy = actor.name;
    this.state.auditLog = await appendEvent(this.state.auditLog, {
      actorName: actor.name,
      actorRole: actor.roleId,
      action: 'authorize',
      routeId: req.routeId,
      asset: req.asset,
      reason: reason || req.reason,
      status: 'authorized',
      requestId,
    });
    this.state.checklist.tryOverride = true;
    this.emit();
  }

  async directOverride(routeId, reason) {
    const actor = this.currentActor();
    const route = this.state.routes.find((r) => r.id === routeId);
    if (!route) throw new Error('Unknown route');
    if (!this.actorCan('override')) throw new Error('Your role cannot perform a direct override');

    // A direct override resolves any pending request on the same route.
    const pending = this.state.requests.find((r) => r.routeId === routeId && r.status === 'pending');
    const requestId = pending ? pending.requestId : newRequestId(this.state.auditLog);
    if (pending) {
      pending.status = 'overridden';
      pending.overriddenBy = actor.name;
    }
    this.state.auditLog = await appendEvent(this.state.auditLog, {
      actorName: actor.name,
      actorRole: actor.roleId,
      action: 'override',
      routeId: route.id,
      asset: route.asset,
      reason,
      status: 'overridden',
      requestId,
    });
    this.state.checklist.tryOverride = true;
    this.emit();
  }

  // --- danger zone ---------------------------------------------------------
  resetAll() {
    this.state = defaultState();
    this.emit();
  }
}
