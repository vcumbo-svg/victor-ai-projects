# FleetOps · Operator Command Console — Prototype

A lightweight, **fully simulated** prototype that demonstrates how operators could
see command-queue status and avoid duplicate route-override submissions during
peak shift-change windows.

It is the reviewable software artifact for the PRD *"Command queue visibility +
idempotency to prevent duplicate override submissions"* (Robotics Control).

> ⚠️ **Prototype only.** No real robots are controlled. Backend acknowledgement,
> execution, conflicts and priority routing are all simulated in-memory, and the
> load/latency indicators use illustrative placeholder values.

## What it demonstrates

The PRD frames a phased remedy; this prototype mirrors those phases:

- **Phase 1 — Visibility**
  - A live command queue with clear states: **Queued → Processing → Confirmed**,
    plus **Failed** as an alternate terminal state.
  - A **backend acknowledgement** ("received ✓") shown separately from robot
    execution — the signal that tells an operator there is no need to resubmit.
  - A coarse **queue-load / expected-wait** indicator (low / medium / high / busy).
- **Phase 2 — Idempotency**
  - Each submission carries a **client-provided (or derived) idempotency key**.
  - A repeat of an equivalent in-flight/recent command returns the *original*
    command instead of creating a duplicate, with an **"already submitted"** notice.
- **Phase 3 — Conflict & priority** *(simulated prototype behaviour)*
  - **Conflict detection** when two operators override the same robot within a
    window, with a recommended resolution.
  - **Supervisor priority routing**: a supervisor can escalate a command to the
    priority lane so it jumps ahead of normal-priority queued work, recorded in an
    **audit log**.

## Tech stack

Vite + React + TypeScript + Tailwind CSS. The queue is an in-memory service
(`src/lib/commandService.ts`) whose API mirrors an idempotent HTTP contract:
`submitOverride(input, operator)` returns `{ command, deduplicated, conflict? }`.

## Getting started

```bash
npm install
npm run dev        # start the dev server (http://localhost:5173)
```

Other scripts:

```bash
npm run typecheck  # tsc --noEmit
npm test           # Vitest unit tests for the queue/idempotency logic
npm run build      # typecheck + production build
npm run preview    # serve the production build
```

## Try it

1. **Submit an override** and watch it flow *Queued → Processing → Confirmed*,
   with a "received ✓" ack appearing almost immediately.
2. **Click Submit twice** (same operator, same override) to see the idempotent
   "already submitted — not resent" message; the queue count does not grow.
3. **Simulate a shift-change burst** to fill the queue — the load indicator turns
   *busy*, one duplicate is de-duplicated, and one cross-operator conflict is flagged.
4. **Switch operator to a supervisor** and submit against a robot another operator
   is already overriding to see the **conflict banner**, then use **Escalate
   priority** to reorder the queue (audited).

## Screenshots

| | |
| --- | --- |
| Initial console | ![initial](docs/screenshots/01-initial.png) |
| Shift-change burst (busy + conflict) | ![burst](docs/screenshots/02-burst-busy.png) |
| Idempotent duplicate ignored | ![duplicate](docs/screenshots/04-duplicate-notice.png) |
| Conflict + supervisor escalation | ![conflict](docs/screenshots/05-conflict-supervisor.png) |

## Project layout

```
src/
  types.ts                 # domain types (Command, CommandState, SubmitResult, …)
  data.ts                  # demo operators, robots, actions
  lib/
    commandService.ts      # core: idempotency, state machine, load, conflict, priority
    commandService.test.ts # Vitest unit tests
    format.ts              # time helpers
  hooks/useCommandService.ts
  components/              # UI (form, queue, badges, notices, panels)
  App.tsx                  # operator console layout
```
