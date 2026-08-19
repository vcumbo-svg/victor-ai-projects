// app.js
// View layer: hash-based routing, the admin nav shell, and rendering for each
// screen (Home/onboarding, Route Override Permissions, Operate, Audit Log).
// All state lives in the Store; this file reads it and wires up DOM events.

import { Store } from './state.js';
import { CAPABILITIES, PRESETS } from './seed.js';
import { rolesWithCapability, validateMatrix, hasCapability } from './matrix.js';
import { filterEvents, verifyChain, toCSV, toJSON } from './audit.js';

const store = new Store();

// Transient UI state (not persisted).
const ui = {
  editingRoleId: null,
  navQuery: '',
  auditFilters: { from: '', to: '', actor: '', action: '', route: '', query: '' },
};

// ---------------------------------------------------------------------------
// Nav configuration. "placeholder" items are realistic admin destinations that
// exist only to show Route Override Permissions is a first-class, discoverable
// item — not buried under unrelated settings.
// ---------------------------------------------------------------------------
const NAV = [
  { section: 'Workspace' },
  { id: 'home', icon: '🏠', label: 'Home', kind: 'view', keywords: ['home', 'start', 'onboarding'] },
  { id: 'general', icon: '⚙️', label: 'General', kind: 'placeholder' },
  { id: 'members', icon: '👥', label: 'Members & Roles', kind: 'placeholder' },
  { section: 'Safety & Governance' },
  {
    id: 'permissions', icon: '🛡️', label: 'Route Override Permissions', kind: 'view', badge: 'New',
    keywords: ['override', 'authority', 'matrix', 'permission', 'permissions', 'route', 'role', 'authorize', 'governance', 'safety'],
  },
  { id: 'operate', icon: '🕹️', label: 'Operate (demo)', kind: 'view', keywords: ['override', 'suggest', 'authorize', 'operate', 'route'] },
  { id: 'audit', icon: '📜', label: 'Override Audit Log', kind: 'view', keywords: ['audit', 'log', 'compliance', 'export', 'csv', 'json', 'history'] },
  { section: 'Account' },
  { id: 'billing', icon: '💳', label: 'Billing', kind: 'placeholder' },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function el(id) { return document.getElementById(id); }

function toast(message, isError = false) {
  const t = el('toast');
  t.textContent = message;
  t.className = 'toast show' + (isError ? ' err' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = 'toast'; }, 2600);
}

function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  const id = hash || 'home';
  const item = NAV.find((n) => n.id === id);
  return item && item.kind ? id : 'home';
}

function navigate(id) {
  location.hash = '#/' + id;
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fmtTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function capLabel(id) {
  const c = CAPABILITIES.find((x) => x.id === id);
  return c ? c.short : id;
}

// ---------------------------------------------------------------------------
// Chrome: top bar actor picker + side nav
// ---------------------------------------------------------------------------
function renderActorPicker() {
  const sel = el('actorSelect');
  const s = store.state;
  sel.innerHTML = s.actors
    .map((a) => `<option value="${esc(a.id)}" ${a.id === s.currentActorId ? 'selected' : ''}>${esc(a.name)} — ${esc(store.roleName(a.roleId))}</option>`)
    .join('');
}

function renderNav() {
  const active = currentRoute();
  const q = ui.navQuery.trim().toLowerCase();
  const list = el('navList');
  list.innerHTML = NAV.map((item) => {
    if (item.section) return `<li class="nav-section-label">${esc(item.section)}</li>`;
    const hay = (item.label + ' ' + (item.keywords || []).join(' ')).toLowerCase();
    const isHit = q && hay.includes(q);
    const isDim = q && !isHit;
    let right = '';
    if (item.badge) right = `<span class="nav-badge">${esc(item.badge)}</span>`;
    if (item.id === 'audit') right = `<span class="nav-count">${store.state.auditLog.length}</span>`;
    if (item.id === 'operate') {
      const pending = store.state.requests.filter((r) => r.status === 'pending').length;
      if (pending) right = `<span class="nav-count">${pending}</span>`;
    }
    const cls = [
      'nav-item',
      item.id === active ? 'active' : '',
      isHit ? 'search-hit' : '',
      isDim ? 'dim' : '',
    ].filter(Boolean).join(' ');
    return `<li><button class="${cls}" data-nav="${esc(item.id)}">
      <span class="nav-icon">${item.icon}</span>
      <span class="nav-label">${esc(item.label)}</span>
      ${right}
    </button></li>`;
  }).join('');

  list.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });
}

// ---------------------------------------------------------------------------
// View: Home / onboarding
// ---------------------------------------------------------------------------
function viewHome() {
  const c = store.state.checklist;
  const steps = [
    { key: 'reviewRoles', title: 'Review your role tiers', desc: 'Check the predefined tiers (Operator, Supervisor, Safety Officer, Admin) or add your own.', to: 'permissions' },
    { key: 'configureMatrix', title: 'Configure the authority matrix', desc: 'Pick a preset or fine-tune who can suggest, authorize, override, and view audits.', to: 'permissions' },
    { key: 'tryOverride', title: 'Try an override', desc: 'Use the Operate demo to suggest, authorize, or perform a route override.', to: 'operate' },
    { key: 'viewAudit', title: 'Open the audit log', desc: 'Confirm actions are logged and export them as CSV or JSON.', to: 'audit' },
  ];
  const done = steps.filter((s) => c[s.key]).length;
  const pct = Math.round((done / steps.length) * 100);

  return `
    <div class="page-head">
      <div class="breadcrumb">Admin</div>
      <h1>Welcome to route override governance</h1>
      <p>This prototype shows how enterprise teams configure who can override robot routes, make those settings easy to find, and keep an immutable audit trail for compliance.</p>
    </div>

    <div class="grid-2">
      <div class="card">
        <h2>Onboarding checklist</h2>
        <p class="card-sub">${done} of ${steps.length} complete</p>
        <div class="progress"><span style="width:${pct}%"></span></div>
        <ul class="checklist">
          ${steps.map((s) => `
            <li>
              <span class="check-mark ${c[s.key] ? 'done' : ''}">✓</span>
              <div class="check-body">
                <div class="check-title">${esc(s.title)}</div>
                <div class="check-desc">${esc(s.desc)} <a href="#/${s.to}">Go →</a></div>
              </div>
            </li>`).join('')}
        </ul>
      </div>

      <div class="card">
        <h2>What you can do here</h2>
        <div class="callout info"><span class="callout-icon">🛡️</span><p><strong>Authority matrix.</strong> Map role tiers to override capabilities with opinionated presets and inline validation.</p></div>
        <div class="callout"><span class="callout-icon">🧭</span><p><strong>Discoverability.</strong> Override permissions live at the top level under <em>Safety &amp; Governance</em> — try the nav search for “override”.</p></div>
        <div class="callout"><span class="callout-icon">📜</span><p><strong>Immutable audit.</strong> Every override action is appended to a hash-chained log you can filter and export.</p></div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// View: Route Override Permissions (authority matrix editor)
// ---------------------------------------------------------------------------
function viewPermissions() {
  const s = store.state;
  const findings = validateMatrix(s.matrix, s.roles);
  const presetOptions = Object.values(PRESETS)
    .map((p) => `<option value="${esc(p.key)}" ${s.presetKey === p.key ? 'selected' : ''}>${esc(p.name)}</option>`)
    .join('') + `<option value="custom" ${s.presetKey === 'custom' ? 'selected' : ''}>Custom</option>`;
  const activePreset = PRESETS[s.presetKey];

  const capHeaders = CAPABILITIES.map((cap) => `
    <th>
      <span class="cap-head">${esc(cap.short)}
        <span class="info-dot">i<span class="tip"><strong>${esc(cap.label)}</strong><br>${esc(cap.description)}</span></span>
      </span>
    </th>`).join('');

  const rows = s.roles.map((role) => {
    const nameCell = ui.editingRoleId === role.id
      ? `<div class="inline-form">
           <input type="text" id="roleNameInput" value="${esc(role.name)}" />
           <button class="btn btn-sm btn-primary" data-save-role="${esc(role.id)}">Save</button>
           <button class="btn btn-sm" data-cancel-role="1">Cancel</button>
         </div>`
      : `<div class="spread">
           <div>
             <div class="role-name">${esc(role.name)}</div>
             <div class="role-desc">${esc(role.description || '')}</div>
           </div>
           <button class="btn btn-ghost btn-sm" data-edit-role="${esc(role.id)}" title="Rename role">✎</button>
         </div>`;
    const capCells = CAPABILITIES.map((cap) => {
      const on = hasCapability(s.matrix, role.id, cap.id);
      return `<td>
        <label class="switch">
          <input type="checkbox" ${on ? 'checked' : ''} data-toggle="${esc(role.id)}:${esc(cap.id)}" aria-label="${esc(role.name)} ${esc(cap.label)}" />
          <span class="slider"></span>
        </label>
      </td>`;
    }).join('');
    return `<tr><td class="role-col">${nameCell}</td>${capCells}</tr>`;
  }).join('');

  const findingClass = { error: 'err', warning: 'warn', info: 'info' };

  return `
    <div class="page-head">
      <div class="breadcrumb">Admin → Safety &amp; Governance → Route Override Permissions</div>
      <h1>Route Override Permissions</h1>
      <p>Define which role tiers can suggest, authorize, and perform route overrides — and who can read the audit log. Changes apply immediately in this prototype.</p>
    </div>

    <div class="card">
      <div class="spread">
        <div>
          <h2>Start from a preset</h2>
          <p class="card-sub">Opinionated defaults for common org shapes. You can fine-tune any cell afterward.</p>
        </div>
        <div class="field" style="margin:0;min-width:240px;">
          <label for="presetSelect">Preset</label>
          <select id="presetSelect">${presetOptions}</select>
        </div>
      </div>
      <div class="callout info">
        <span class="callout-icon">💡</span>
        <p>${activePreset ? `<strong>${esc(activePreset.name)}.</strong> ${esc(activePreset.description)}` : '<strong>Custom configuration.</strong> You have hand-tuned the matrix. Pick a preset to start over.'}</p>
      </div>
    </div>

    <div class="card">
      <h2>Authority matrix</h2>
      <p class="card-sub">Rows are role tiers; columns are capabilities. Toggle to grant. Hover the <span class="info-dot" style="vertical-align:middle;">i</span> icons for definitions.</p>
      <div class="matrix-wrap">
        <table class="matrix">
          <thead><tr><th class="role-col">Role tier</th>${capHeaders}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="inline-form" style="margin-top:14px;">
        <div class="field" style="margin:0;">
          <label for="newRoleName">Add a custom role tier</label>
          <input type="text" id="newRoleName" placeholder="e.g. Regional Safety Lead" />
        </div>
        <button class="btn" id="addRoleBtn">+ Add role</button>
      </div>
    </div>

    <div class="card">
      <h2>Configuration health</h2>
      <p class="card-sub">Inline checks so you don't ship a broken authority model.</p>
      ${findings.map((f) => `<div class="callout ${findingClass[f.level]}"><span class="callout-icon">${f.level === 'error' ? '⛔' : f.level === 'warning' ? '⚠️' : '✅'}</span><p>${esc(f.message)}</p></div>`).join('')}
    </div>`;
}

function wirePermissions() {
  const s = store.state;
  const preset = el('presetSelect');
  if (preset) preset.addEventListener('change', () => {
    if (preset.value !== 'custom') store.setPreset(preset.value);
  });

  document.querySelectorAll('[data-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const [roleId, capId] = cb.dataset.toggle.split(':');
      store.toggleCap(roleId, capId);
    });
  });

  document.querySelectorAll('[data-edit-role]').forEach((btn) => {
    btn.addEventListener('click', () => { ui.editingRoleId = btn.dataset.editRole; render(); });
  });
  const cancel = document.querySelector('[data-cancel-role]');
  if (cancel) cancel.addEventListener('click', () => { ui.editingRoleId = null; render(); });
  const save = document.querySelector('[data-save-role]');
  if (save) save.addEventListener('click', () => {
    const val = el('roleNameInput').value;
    store.renameRole(save.dataset.saveRole, val);
    ui.editingRoleId = null;
    render();
    toast('Role renamed');
  });

  const addBtn = el('addRoleBtn');
  if (addBtn) addBtn.addEventListener('click', () => {
    const name = el('newRoleName').value.trim();
    if (!name) { toast('Enter a role name', true); return; }
    store.addRole(name);
    toast('Role added');
  });
}

// ---------------------------------------------------------------------------
// View: Operate (override simulation)
// ---------------------------------------------------------------------------
function viewOperate() {
  const s = store.state;
  const actor = store.currentActor();
  const role = store.currentRole();
  const myCaps = CAPABILITIES.filter((c) => hasCapability(s.matrix, actor.roleId, c.id));
  const authorizers = rolesWithCapability(s.matrix, 'authorize', s.roles).map((rid) => store.roleName(rid));

  const routeOptions = s.routes.map((r) => `<option value="${esc(r.id)}">${esc(r.id)} — ${esc(r.name)} (${esc(r.asset)})</option>`).join('');

  const canSuggest = store.actorCan('suggest');
  const canOverride = store.actorCan('override');

  const pending = s.requests.filter((r) => r.status === 'pending');
  const resolved = s.requests.filter((r) => r.status !== 'pending').slice(-6).reverse();

  const pendingRows = pending.length ? pending.map((r) => {
    const isOwn = r.suggestedBy === actor.name;
    const canAuth = store.actorCan('authorize') && !isOwn;
    return `<div class="card" style="box-shadow:none;">
      <div class="spread">
        <div>
          <strong>${esc(r.routeId)}</strong> — ${esc(r.routeName)} <span class="tag">${esc(r.asset)}</span>
          <span class="pill pending">pending</span>
          <div class="small muted">Suggested by ${esc(r.suggestedBy)} (${esc(store.roleName(r.suggestedRole))}) · ${esc(r.reason)}</div>
          <div class="small muted">Allowed authorizers: ${authorizers.length ? esc(authorizers.join(', ')) : '<em>none configured</em>'}</div>
        </div>
      </div>
      <div class="inline-form" style="margin-top:10px;">
        <div class="field" style="margin:0;flex:1;min-width:220px;">
          <label>Note (optional)</label>
          <input type="text" data-auth-note="${esc(r.requestId)}" placeholder="Reason / context for the decision" />
        </div>
        <button class="btn btn-primary" data-authorize="${esc(r.requestId)}" ${canAuth ? '' : 'disabled'} title="${canAuth ? 'Authorize this override' : isOwn ? 'You cannot authorize your own suggestion' : 'Your role cannot authorize'}">Authorize</button>
        ${canOverride ? `<button class="btn" data-override-req="${esc(r.routeId)}" title="Break-glass override">Override now</button>` : ''}
      </div>
    </div>`;
  }).join('') : '<p class="empty">No pending overrides.</p>';

  const resolvedRows = resolved.length ? `<table class="data">
      <thead><tr><th>Request</th><th>Route</th><th>Status</th><th>Resolved by</th></tr></thead>
      <tbody>${resolved.map((r) => `<tr>
        <td class="mono">${esc(r.requestId)}</td>
        <td>${esc(r.routeId)} <span class="muted small">${esc(r.routeName)}</span></td>
        <td><span class="pill ${esc(r.status)}">${esc(r.status)}</span></td>
        <td>${esc(r.authorizedBy || r.overriddenBy || '—')}</td>
      </tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing resolved yet.</p>';

  return `
    <div class="page-head">
      <div class="breadcrumb">Admin → Safety &amp; Governance → Operate (demo)</div>
      <h1>Operate</h1>
      <p>Act as different people to see how the authority matrix drives who can suggest, authorize, or override. Every action is written to the audit log.</p>
    </div>

    <div class="card">
      <div class="spread">
        <div>
          <h2>You are acting as ${esc(actor.name)}</h2>
          <p class="card-sub">Role: <strong>${esc(role ? role.name : actor.roleId)}</strong> · switch person in the top-right.</p>
        </div>
        <div class="tag-list">
          ${myCaps.length ? myCaps.map((c) => `<span class="pill ${c.id}">${esc(c.short)}</span>`).join('') : '<span class="muted small">No override capabilities</span>'}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Suggest an override</h3>
        <p class="card-sub">Creates a pending request that an authorizer must approve.</p>
        <div class="field"><label for="suggestRoute">Route</label><select id="suggestRoute">${routeOptions}</select></div>
        <div class="field"><label for="suggestReason">Reason / context</label><textarea id="suggestReason" placeholder="e.g. Obstacle detected on the planned path"></textarea></div>
        <button class="btn btn-primary" id="suggestBtn" ${canSuggest ? '' : 'disabled'} title="${canSuggest ? '' : 'Your role cannot suggest overrides'}">Suggest override</button>
        ${canSuggest ? '' : '<p class="small muted" style="margin-top:8px;">Your current role can’t suggest. Switch to a role with the <em>Suggest</em> capability.</p>'}
      </div>

      <div class="card">
        <h3>Direct override <span class="pill override">break-glass</span></h3>
        <p class="card-sub">Applies an override immediately, without separate authorization.</p>
        <div class="field"><label for="overrideRoute">Route</label><select id="overrideRoute">${routeOptions}</select></div>
        <div class="field"><label for="overrideReason">Reason / context</label><textarea id="overrideReason" placeholder="e.g. Emergency stop — safety hazard"></textarea></div>
        <button class="btn btn-danger" id="overrideBtn" ${canOverride ? '' : 'disabled'} title="${canOverride ? '' : 'Your role cannot override'}">Override now</button>
        ${canOverride ? '' : '<p class="small muted" style="margin-top:8px;">Your current role can’t override. Only roles with the <em>Override</em> capability can break glass.</p>'}
      </div>
    </div>

    <div class="card">
      <h2>Pending authorizations</h2>
      <p class="card-sub">Suggested overrides waiting for an authorizer.</p>
      ${pendingRows}
    </div>

    <div class="card">
      <h2>Recently resolved</h2>
      ${resolvedRows}
    </div>`;
}

function wireOperate() {
  const suggestBtn = el('suggestBtn');
  if (suggestBtn) suggestBtn.addEventListener('click', async () => {
    const routeId = el('suggestRoute').value;
    const reason = el('suggestReason').value.trim();
    if (!reason) { toast('Add a reason', true); return; }
    try { await store.suggestOverride(routeId, reason); toast('Override suggested — pending authorization'); }
    catch (e) { toast(e.message, true); }
  });

  const overrideBtn = el('overrideBtn');
  if (overrideBtn) overrideBtn.addEventListener('click', async () => {
    const routeId = el('overrideRoute').value;
    const reason = el('overrideReason').value.trim();
    if (!reason) { toast('Add a reason', true); return; }
    try { await store.directOverride(routeId, reason); toast('Override applied and logged'); }
    catch (e) { toast(e.message, true); }
  });

  document.querySelectorAll('[data-authorize]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const requestId = btn.dataset.authorize;
      const note = document.querySelector(`[data-auth-note="${CSS.escape(requestId)}"]`);
      try { await store.authorizeRequest(requestId, note ? note.value.trim() : ''); toast('Override authorized and logged'); }
      catch (e) { toast(e.message, true); }
    });
  });

  document.querySelectorAll('[data-override-req]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try { await store.directOverride(btn.dataset.overrideReq, 'Break-glass override of pending request'); toast('Override applied and logged'); }
      catch (e) { toast(e.message, true); }
    });
  });
}

// ---------------------------------------------------------------------------
// View: Audit Log (gated by view_audit capability)
// ---------------------------------------------------------------------------
function viewAudit() {
  const s = store.state;
  const actor = store.currentActor();
  const canView = store.actorCan('view_audit');

  if (!canView) {
    const viewers = rolesWithCapability(s.matrix, 'view_audit', s.roles);
    const viewerActors = s.actors.filter((a) => viewers.includes(a.roleId));
    return `
      <div class="page-head">
        <div class="breadcrumb">Admin → Safety &amp; Governance → Override Audit Log</div>
        <h1>Override Audit Log</h1>
      </div>
      <div class="card">
        <div class="callout err"><span class="callout-icon">🔒</span><p><strong>Access restricted.</strong> ${esc(actor.name)}’s role (${esc(store.roleName(actor.roleId))}) does not have the <em>View Audit Log</em> capability. Audit access is permission-controlled.</p></div>
        <p class="muted">Roles that can view: ${viewers.length ? esc(viewers.map((r) => store.roleName(r)).join(', ')) : '<em>none — grant View Audit in the matrix</em>'}.</p>
        ${viewerActors.length ? `<div class="btn-row">${viewerActors.map((a) => `<button class="btn" data-become="${esc(a.id)}">Switch to ${esc(a.name)}</button>`).join('')}</div>` : ''}
      </div>`;
  }

  const filtered = filterEvents(s.auditLog, ui.auditFilters);
  const actionOptions = ['', 'suggest', 'authorize', 'override']
    .map((a) => `<option value="${a}" ${ui.auditFilters.action === a ? 'selected' : ''}>${a ? a[0].toUpperCase() + a.slice(1) : 'All actions'}</option>`).join('');

  return `
    <div class="page-head">
      <div class="breadcrumb">Admin → Safety &amp; Governance → Override Audit Log</div>
      <h1>Override Audit Log</h1>
      <p>Append-only, hash-chained record of every override action. Filter, verify integrity, and export for compliance.</p>
    </div>

    <div class="card">
      <div class="spread">
        <div>
          <h2>Events</h2>
          <p class="card-sub"><span id="auditCount">${filtered.length}</span> of ${s.auditLog.length} shown</p>
        </div>
        <div class="btn-row">
          <button class="btn" id="verifyBtn">Verify integrity</button>
          <button class="btn" id="tamperBtn" title="Non-destructive: edits a copy to show detection">Simulate tampering</button>
          <button class="btn" id="exportCsv">Export CSV</button>
          <button class="btn btn-primary" id="exportJson">Export JSON</button>
        </div>
      </div>
      <div id="verifyResult"></div>
      <div class="filter-row" style="margin-top:12px;">
        <div class="field" style="margin:0;"><label>From</label><input type="date" id="fFrom" value="${esc(ui.auditFilters.from)}" /></div>
        <div class="field" style="margin:0;"><label>To</label><input type="date" id="fTo" value="${esc(ui.auditFilters.to)}" /></div>
        <div class="field" style="margin:0;"><label>Actor</label><input type="text" id="fActor" value="${esc(ui.auditFilters.actor)}" placeholder="name" /></div>
        <div class="field" style="margin:0;"><label>Action</label><select id="fAction">${actionOptions}</select></div>
        <div class="field" style="margin:0;"><label>Route / asset</label><input type="text" id="fRoute" value="${esc(ui.auditFilters.route)}" placeholder="RT- / AGV-" /></div>
      </div>
      <div class="field" style="margin-top:10px;"><input type="search" id="fQuery" value="${esc(ui.auditFilters.query)}" placeholder="Search across all fields…" /></div>
    </div>

    <div class="card">
      <div class="matrix-wrap" id="auditTableWrap">${auditTableHTML(filtered)}</div>
    </div>`;
}

function auditTableHTML(events) {
  if (!events.length) return '<p class="empty">No events match your filters.</p>';
  return `<table class="data">
    <thead><tr>
      <th>#</th><th>Timestamp</th><th>Actor</th><th>Role</th><th>Action</th>
      <th>Route</th><th>Asset</th><th>Reason</th><th>Status</th><th>Hash</th>
    </tr></thead>
    <tbody>
      ${events.map((e) => `<tr>
        <td class="mono">${e.seq}</td>
        <td>${esc(fmtTime(e.timestamp))}</td>
        <td>${esc(e.actorName)}</td>
        <td>${esc(store.roleName(e.actorRole))}</td>
        <td><span class="pill ${esc(e.action)}">${esc(e.action)}</span></td>
        <td class="mono">${esc(e.routeId)}</td>
        <td class="mono">${esc(e.asset)}</td>
        <td>${esc(e.reason)}</td>
        <td><span class="pill ${esc(e.status)}">${esc(e.status)}</span></td>
        <td class="mono hash" title="prev: ${esc(e.prevHash)}">${esc(e.hash.slice(0, 10))}…</td>
      </tr>`).join('')}
    </tbody></table>`;
}

function wireAudit() {
  // "Switch to" buttons on the access-restricted screen.
  document.querySelectorAll('[data-become]').forEach((btn) => {
    btn.addEventListener('click', () => { store.setCurrentActor(btn.dataset.become); toast('Switched user'); });
  });

  if (!store.actorCan('view_audit')) return;

  // Mark checklist step complete on successful view.
  store.completeChecklist('viewAudit');

  const refreshRows = () => {
    const filtered = filterEvents(store.state.auditLog, ui.auditFilters);
    const wrap = el('auditTableWrap');
    if (wrap) wrap.innerHTML = auditTableHTML(filtered);
    const count = el('auditCount');
    if (count) count.textContent = String(filtered.length);
  };

  const bind = (id, key) => {
    const node = el(id);
    if (node) node.addEventListener('input', () => { ui.auditFilters[key] = node.value; refreshRows(); });
  };
  bind('fFrom', 'from'); bind('fTo', 'to'); bind('fActor', 'actor');
  bind('fRoute', 'route'); bind('fQuery', 'query');
  const act = el('fAction');
  if (act) act.addEventListener('change', () => { ui.auditFilters.action = act.value; refreshRows(); });

  el('exportCsv').addEventListener('click', () => {
    const filtered = filterEvents(store.state.auditLog, ui.auditFilters);
    download('override-audit.csv', toCSV(filtered), 'text/csv');
    toast(`Exported ${filtered.length} events as CSV`);
  });
  el('exportJson').addEventListener('click', () => {
    const filtered = filterEvents(store.state.auditLog, ui.auditFilters);
    download('override-audit.json', toJSON(filtered), 'application/json');
    toast(`Exported ${filtered.length} events as JSON`);
  });

  el('verifyBtn').addEventListener('click', async () => {
    const res = await verifyChain(store.state.auditLog);
    const box = el('verifyResult');
    box.innerHTML = res.valid
      ? `<div class="callout ok"><span class="callout-icon">✅</span><p><strong>Chain intact.</strong> All ${store.state.auditLog.length} events verify against the hash chain.</p></div>`
      : `<div class="callout err"><span class="callout-icon">⛔</span><p><strong>Integrity check failed</strong> at event #${res.brokenAt} (${esc(res.reason)}).</p></div>`;
  });

  el('tamperBtn').addEventListener('click', async () => {
    const log = store.state.auditLog;
    if (!log.length) { toast('No events to tamper with', true); return; }
    // Non-destructive: clone, mutate a copy, verify the copy.
    const copy = log.map((e) => ({ ...e }));
    const idx = Math.floor(copy.length / 2);
    copy[idx] = { ...copy[idx], reason: copy[idx].reason + ' [edited]' };
    const res = await verifyChain(copy);
    const box = el('verifyResult');
    box.innerHTML = `<div class="callout warn"><span class="callout-icon">🕵️</span><p><strong>Tamper simulation.</strong> Editing event #${copy[idx].seq} in a copy makes verification ${res.valid ? 'pass (unexpected!)' : `fail at #${res.brokenAt} (${esc(res.reason)})`}. Your real log is untouched.</p></div>`;
  });
}

// ---------------------------------------------------------------------------
// Placeholder admin destinations (to make IA realistic)
// ---------------------------------------------------------------------------
function viewPlaceholder(id) {
  const item = NAV.find((n) => n.id === id);
  return `
    <div class="page-head">
      <div class="breadcrumb">Admin</div>
      <h1>${esc(item ? item.label : 'Settings')}</h1>
      <p>This is a placeholder settings page included so the navigation feels realistic. The prototype focuses on <a href="#/permissions">Route Override Permissions</a>.</p>
    </div>
    <div class="card"><p class="muted">Nothing to configure here in the prototype.</p></div>`;
}

// ---------------------------------------------------------------------------
// Render dispatcher
// ---------------------------------------------------------------------------
function render() {
  renderActorPicker();
  renderNav();
  const route = currentRoute();
  const item = NAV.find((n) => n.id === route);
  const view = el('view');

  if (item && item.kind === 'placeholder') {
    view.innerHTML = viewPlaceholder(route);
    return;
  }

  switch (route) {
    case 'permissions': view.innerHTML = viewPermissions(); wirePermissions(); break;
    case 'operate': view.innerHTML = viewOperate(); wireOperate(); break;
    case 'audit': view.innerHTML = viewAudit(); wireAudit(); break;
    case 'home':
    default: view.innerHTML = viewHome(); break;
  }
  view.focus();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  el('actorSelect').addEventListener('change', (e) => store.setCurrentActor(e.target.value));
  el('navSearch').addEventListener('input', (e) => { ui.navQuery = e.target.value; renderNav(); });
  el('resetBtn').addEventListener('click', () => {
    if (confirm('Reset all prototype data (matrix, requests, audit log)?')) {
      store.resetAll();
      toast('Prototype data reset');
    }
  });

  window.addEventListener('hashchange', render);
  // Re-render whenever the store changes so views reflect the latest state.
  store.subscribe(() => render());

  if (!location.hash) location.hash = '#/home';
  render();
}

boot();
