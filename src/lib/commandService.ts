import type {
  AuditEntry,
  AuditKind,
  Command,
  ConflictInfo,
  LoadLevel,
  Operator,
  QueueMetrics,
  QueueSnapshot,
  SubmitInput,
  SubmitResult,
} from '../types';

/**
 * Tunable behaviour for the simulated queue.
 *
 * NOTE: every duration/threshold here is an ILLUSTRATIVE PLACEHOLDER chosen to
 * make the demo legible, not a real SLO. The PRD leaves real latency
 * baselines/targets and the dedupe-window semantics as open questions.
 */
export interface CommandServiceConfig {
  /** Simulated backend round-trip before a command is acknowledged. */
  ackDelayMs: number;
  /** Simulated worker poll delay before a Queued command starts executing. */
  pickupDelayMs: number;
  /** Base execution time once a command reaches the worker. */
  processBaseMs: number;
  /** Extra execution time per in-flight command (models backpressure). */
  processPerDepthMs: number;
  /** How many commands the simulated worker executes at once. */
  concurrency: number;
  /** A repeat submit within this window of a terminal command still dedupes. */
  dedupeWindowMs: number;
  /** Two overrides on the same robot within this window are a conflict. */
  conflictWindowMs: number;
  /** Probability [0,1] that an executing command fails instead of confirming. */
  failureRate: number;
  /** Injectable RNG so tests can be deterministic. */
  random: () => number;
}

export const DEFAULT_CONFIG: CommandServiceConfig = {
  ackDelayMs: 200,
  pickupDelayMs: 450,
  processBaseMs: 1600,
  processPerDepthMs: 220,
  concurrency: 1,
  dedupeWindowMs: 30_000,
  conflictWindowMs: 30_000,
  failureRate: 0.12,
  random: Math.random,
};

type Listener = () => void;

let counter = 0;
function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

/**
 * A small in-memory command service that mimics an idempotent backend.
 *
 * Design notes:
 * - `submitOverride` is synchronous and returns a {@link SubmitResult} shaped
 *   like an idempotent HTTP response ({ command, deduplicated, conflict }).
 * - A single (configurable) simulated worker executes Queued commands one at a
 *   time, so a burst visibly builds queue depth — which is what drives the
 *   busy indicator and makes priority reordering observable.
 * - Backend acknowledgement (`acknowledgedAt`) is fast and independent of the
 *   worker, matching the PRD's "ack distinct from robot execution" requirement.
 */
export class CommandService {
  private config: CommandServiceConfig;
  private commands: Command[] = [];
  private auditLog: AuditEntry[] = [];
  private keyIndex = new Map<string, string>(); // idempotencyKey -> commandId
  private listeners = new Set<Listener>();
  private timers = new Set<ReturnType<typeof setTimeout>>();

  // running tallies for metrics
  private totalSubmitted = 0;
  private duplicatesPrevented = 0;
  private conflictsDetected = 0;

  private snapshot: QueueSnapshot;

  constructor(config: Partial<CommandServiceConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.snapshot = this.buildSnapshot();
  }

  // ---- public store API -------------------------------------------------

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): QueueSnapshot => this.snapshot;

  getCommand(id: string): Command | undefined {
    return this.commands.find((c) => c.id === id);
  }

  // ---- core behaviour ---------------------------------------------------

  /**
   * Submit a route-override command on behalf of `operator`.
   *
   * Returns the canonical command. If an equivalent command is already
   * in-flight (or completed within the dedupe window) the existing command is
   * returned with `deduplicated: true` and NO new command is created.
   */
  submitOverride(input: SubmitInput, operator: Operator): SubmitResult {
    const now = Date.now();
    const key = input.idempotencyKey ?? deriveKey(input, operator);

    // 1) Idempotency: is there an equivalent command we should replay?
    const existing = this.findReplayable(key, now);
    if (existing) {
      this.duplicatesPrevented += 1;
      this.audit(
        'dedupe',
        `Duplicate ignored: ${operator.name}'s ${existing.action} on ${existing.robotId} is already ${existing.state} (idempotency key matched).`,
      );
      this.emit();
      return { command: existing, deduplicated: true };
    }

    // 2) Create the new command (acknowledgement is scheduled below).
    const command: Command = {
      id: uid('cmd'),
      idempotencyKey: key,
      robotId: input.robotId,
      action: input.action,
      target: input.target,
      operatorId: operator.id,
      operatorName: operator.name,
      priority: input.priority ?? 'normal',
      state: 'Queued',
      createdAt: now,
      acknowledgedAt: null,
      confirmedAt: null,
      failedAt: null,
      conflictWith: null,
    };
    this.commands.push(command);
    this.keyIndex.set(key, command.id);
    this.totalSubmitted += 1;
    this.audit('submit', `${operator.name} submitted ${command.action} on ${command.robotId}${targetSuffix(command.target)}.`);

    // 3) Conflict detection against other operators' recent overrides.
    const conflict = this.detectConflict(command, now);
    if (conflict) {
      command.conflictWith = conflict.conflictingCommandId;
      this.conflictsDetected += 1;
      this.audit(
        'conflict',
        `Conflict: ${operator.name}'s override on ${command.robotId} overlaps ${conflict.conflictingOperatorName}'s active override.`,
      );
    }

    // 4) Schedule the simulated backend ack, then pump the worker.
    this.scheduleAck(command.id);
    this.schedulePump();
    this.emit();

    return { command, deduplicated: false, conflict: conflict ?? undefined };
  }

  /**
   * Supervisor action: escalate a Queued command to the priority lane. The
   * worker always picks priority commands first, so this reorders it ahead of
   * normal-priority queued work. Recorded in the audit log.
   */
  escalateToPriority(commandId: string, actor: Operator): void {
    if (actor.role !== 'supervisor') return;
    const command = this.getCommand(commandId);
    if (!command || command.priority === 'priority') return;
    if (command.state !== 'Queued' && command.state !== 'Processing') return;
    command.priority = 'priority';
    this.audit(
      'priority',
      `${actor.name} (supervisor) escalated ${command.action} on ${command.robotId} to PRIORITY.`,
    );
    this.schedulePump();
    this.emit();
  }

  /**
   * Fire a scripted "shift-change burst": several operators submit overrides in
   * quick succession, including one genuine duplicate and one conflicting
   * override, so dedupe, conflict detection and the busy indicator are all
   * observable at once.
   */
  simulateBurst(roster: Operator[]): void {
    const by = (id: string) => roster.find((o) => o.id === id) ?? roster[0];
    const script: Array<{ op: Operator; input: SubmitInput }> = [
      { op: by('op-ali'), input: { robotId: 'R-14', action: 'Reroute', target: 'Dock B' } },
      // exact duplicate of Ali's command -> should dedupe
      { op: by('op-ali'), input: { robotId: 'R-14', action: 'Reroute', target: 'Dock B' } },
      // different operator, same robot -> should conflict
      { op: by('op-mei'), input: { robotId: 'R-14', action: 'Reroute', target: 'Dock C' } },
      { op: by('op-sam'), input: { robotId: 'R-07', action: 'Hold', target: '—' } },
      { op: by('op-mei'), input: { robotId: 'R-22', action: 'Reroute', target: 'Lane 3' } },
      { op: by('op-sam'), input: { robotId: 'R-09', action: 'Speed limit', target: '0.5 m/s' } },
    ];
    for (const step of script) {
      this.submitOverride(step.input, step.op);
    }
  }

  /** Clear all state and cancel timers. */
  reset(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.commands = [];
    this.auditLog = [];
    this.keyIndex.clear();
    this.totalSubmitted = 0;
    this.duplicatesPrevented = 0;
    this.conflictsDetected = 0;
    this.audit('system', 'Console reset — all simulated commands cleared.');
    this.emit();
  }

  // ---- internals --------------------------------------------------------

  private findReplayable(key: string, now: number): Command | undefined {
    const id = this.keyIndex.get(key);
    if (!id) return undefined;
    const cmd = this.commands.find((c) => c.id === id);
    if (!cmd) return undefined;
    if (cmd.state === 'Queued' || cmd.state === 'Processing') return cmd;
    const terminalAt = cmd.confirmedAt ?? cmd.failedAt ?? 0;
    if (now - terminalAt <= this.config.dedupeWindowMs) return cmd;
    return undefined;
  }

  private detectConflict(command: Command, now: number): ConflictInfo | null {
    // A conflict is a *different operator* with an active/recent override on the
    // same robot. Same-operator repeats are handled by idempotency, not here.
    const other = this.commands.find((c) => {
      if (c.id === command.id) return false;
      if (c.robotId !== command.robotId) return false;
      if (c.operatorId === command.operatorId) return false;
      const active = c.state === 'Queued' || c.state === 'Processing';
      const terminalAt = c.confirmedAt ?? c.failedAt ?? 0;
      const recent = now - terminalAt <= this.config.conflictWindowMs;
      return active || recent;
    });
    if (!other) return null;
    return {
      conflictingCommandId: other.id,
      conflictingOperatorName: other.operatorName,
      robotId: command.robotId,
      target: other.target,
      recommendation: `${other.operatorName} already has an active ${other.action} on ${command.robotId}. Coordinate before submitting, or ask a supervisor to set priority to resolve the order safely.`,
    };
  }

  private scheduleAck(commandId: string): void {
    this.after(this.config.ackDelayMs, () => {
      const cmd = this.getCommand(commandId);
      if (!cmd || cmd.acknowledgedAt !== null) return;
      cmd.acknowledgedAt = Date.now();
      this.audit('system', `Backend acknowledged ${cmd.action} on ${cmd.robotId} (received, awaiting execution).`);
      this.emit();
    });
  }

  /** Advance the simulated worker: start executing queued commands. */
  private pump(): void {
    const inProgress = this.commands.filter((c) => c.state === 'Processing').length;
    let free = this.config.concurrency - inProgress;
    while (free > 0) {
      const next = this.pickNext();
      if (!next) break;
      this.startProcessing(next);
      free -= 1;
    }
  }

  /** Pick the next Queued command: priority lane first, then FIFO. */
  private pickNext(): Command | undefined {
    const queued = this.commands.filter((c) => c.state === 'Queued');
    if (queued.length === 0) return undefined;
    queued.sort((a, b) => {
      const pa = a.priority === 'priority' ? 0 : 1;
      const pb = b.priority === 'priority' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return a.createdAt - b.createdAt;
    });
    return queued[0];
  }

  private startProcessing(command: Command): void {
    command.state = 'Processing';
    this.audit('state', `${command.action} on ${command.robotId} → Processing${command.priority === 'priority' ? ' (priority)' : ''}.`);

    const depth = this.commands.filter(
      (c) => c.state === 'Queued' || c.state === 'Processing',
    ).length;
    const jitter = Math.round(this.config.random() * 300);
    const processMs = this.config.processBaseMs + depth * this.config.processPerDepthMs + jitter;

    this.emit();
    this.after(processMs, () => {
      const failed = this.config.random() < this.config.failureRate;
      if (failed) {
        command.state = 'Failed';
        command.failedAt = Date.now();
        command.failureReason = 'Robot comms timeout (simulated)';
        this.audit('state', `${command.action} on ${command.robotId} → Failed: ${command.failureReason}.`);
      } else {
        command.state = 'Confirmed';
        command.confirmedAt = Date.now();
        this.audit('state', `${command.action} on ${command.robotId} → Confirmed (robot executed).`);
      }
      this.schedulePump();
      this.emit();
    });
  }

  /** Kick the worker after a short simulated poll delay. */
  private schedulePump(): void {
    this.after(this.config.pickupDelayMs, () => {
      this.pump();
      this.emit();
    });
  }

  private after(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private audit(kind: AuditKind, message: string): void {
    this.auditLog.push({ id: uid('log'), at: Date.now(), kind, message });
    if (this.auditLog.length > 200) this.auditLog = this.auditLog.slice(-200);
  }

  private computeMetrics(): QueueMetrics {
    const queueDepth = this.commands.filter(
      (c) => c.state === 'Queued' || c.state === 'Processing',
    ).length;
    const loadLevel = loadFromDepth(queueDepth);
    const confirmed = this.commands.filter((c) => c.state === 'Confirmed').length;
    const failed = this.commands.filter((c) => c.state === 'Failed').length;

    const ackDurations = this.commands
      .filter((c) => c.acknowledgedAt !== null)
      .map((c) => (c.acknowledgedAt as number) - c.createdAt);
    const confirmDurations = this.commands
      .filter((c) => c.confirmedAt !== null)
      .map((c) => (c.confirmedAt as number) - c.createdAt);

    return {
      queueDepth,
      loadLevel,
      etaLabel: etaFromLoad(loadLevel),
      totalSubmitted: this.totalSubmitted,
      duplicatesPrevented: this.duplicatesPrevented,
      conflictsDetected: this.conflictsDetected,
      confirmed,
      failed,
      avgAckMs: average(ackDurations),
      avgConfirmMs: average(confirmDurations),
    };
  }

  private buildSnapshot(): QueueSnapshot {
    return {
      commands: [...this.commands],
      auditLog: this.auditLog.slice(-60),
      metrics: this.computeMetrics(),
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of this.listeners) l();
  }
}

// ---- pure helpers (exported for unit testing) ---------------------------

export function deriveKey(input: SubmitInput, operator: Operator): string {
  return [operator.id, input.robotId, input.action, input.target].join('::');
}

export function loadFromDepth(depth: number): LoadLevel {
  if (depth <= 1) return 'low';
  if (depth <= 3) return 'medium';
  if (depth <= 6) return 'high';
  return 'busy';
}

export function etaFromLoad(level: LoadLevel): string {
  switch (level) {
    case 'low':
      return '~1s (illustrative)';
    case 'medium':
      return '~3s (illustrative)';
    case 'high':
      return '~6s (illustrative)';
    case 'busy':
      return '10s+ — queue saturated (illustrative)';
  }
}

function average(xs: number[]): number {
  if (xs.length === 0) return 0;
  return Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

function targetSuffix(target: string): string {
  return target && target !== '—' ? ` → ${target}` : '';
}
