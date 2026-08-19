# Route Override Authority Matrix — Prototype

A small, dependency-free prototype demonstrating enterprise **route override governance**:

1. **Authority matrix** — map role tiers (Operator, Supervisor, Safety Officer, Admin, + custom) to capabilities (**Suggest**, **Authorize**, **Override**, **View Audit**), starting from opinionated presets with inline validation.
2. **Discoverability** — override permissions are a first-class, top-level admin item under *Safety & Governance*, with an onboarding checklist, inline tooltips, and a nav search.
3. **Immutable audit log** — every override action is written to an **append-only, hash-chained** log with filtering, integrity verification, tamper detection, and **CSV/JSON export**. Audit access is permission-controlled.

> This is a UX/behaviour prototype. State is stored in the browser's `localStorage`; there is no backend. The hash chain demonstrates *tamper-evidence* — real immutability and access control would be enforced server-side in production.

## Run it

No build step and no dependencies. From this `prototype/` directory:

```bash
python3 -m http.server 8123
# then open http://localhost:8123/index.html
```

(Any static file server works; you can also open `index.html` directly, though a server is recommended so ES modules load cleanly.)

Use **Acting as** in the top-right to switch between people in different roles and see how the authority matrix changes what they can do. Use **Reset demo data** in the sidebar to clear everything.

## Try this flow

1. **Route Override Permissions** → pick a preset or toggle cells; watch *Configuration health* react.
2. **Operate (demo)** as *Alex Operator* → *Suggest* an override (creates a pending request).
3. Switch to *Sam Supervisor* → *Authorize* the pending request.
4. Switch to *Riley Safety* → *Override now* (break-glass) on another route.
5. **Override Audit Log** (as Safety Officer/Admin) → filter, **Verify integrity**, **Simulate tampering**, and **Export CSV/JSON**. As *Alex Operator* the log is access-restricted.

## Tests

Pure logic (authority matrix + audit chain/exports) is covered by Node's built-in test runner — no dependencies to install:

```bash
npm test
```

## Structure

```
prototype/
├── index.html          # app shell (top bar, side nav, content host)
├── styles.css          # styling
├── js/
│   ├── seed.js         # capabilities, default roles, presets, sample data
│   ├── matrix.js       # authority-matrix logic + validation (pure)
│   ├── audit.js        # append-only log, SHA-256 hash chain, filter, CSV/JSON (pure)
│   ├── state.js        # store: state + localStorage + orchestration
│   └── app.js          # routing, nav, and view rendering
└── tests/
    ├── matrix.test.js
    └── audit.test.js
```
