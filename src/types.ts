// Domain types for the FleetOps command-queue prototype.
//
// Everything here models a *simulated* command queue. No real robots are
// controlled; the service in `lib/commandService.ts` fakes backend
// acknowledgement and execution with timers.

/** The four operator-visible states a command can be in. */
export type CommandState = 'Queued' | 'Processing' | 'Confirmed' | 'Failed';

/** Priority lane. Supervisors may escalate a command to `priority`. */
export type Priority = 'normal' | 'priority';

/** Role determines whether priority routing controls are available. */
export type Role = 'operator' | 'supervisor';

/** A kind of override an operator can issue against a robot. */
export type CommandAction = 'Reroute' | 'Hold' | 'Resume' | 'Speed limit';

export interface Operator {
  id: string;
  name: string;
  role: Role;
}

/** A single override command as tracked by the (simulated) backend. */
export interface Command {
  id: string;
  /** Client-provided (or derived) idempotency key used for dedupe. */
  idempotencyKey: string;
  robotId: string;
  action: CommandAction;
  /** Free-text target for the action, e.g. a route or dock ("Dock B"). */
  target: string;
  operatorId: string;
  operatorName: string;
  priority: Priority;
  state: CommandState;
  /** ms epoch when the command was submitted. */
  createdAt: number;
  /** ms epoch when the backend acknowledged receipt (distinct from execution). */
  acknowledgedAt: number | null;
  /** ms epoch when the robot finished executing (terminal success). */
  confirmedAt: number | null;
  /** ms epoch when the command failed (terminal failure). */
  failedAt: number | null;
  failureReason?: string;
  /** id of an active/recent command this one conflicts with, if any. */
  conflictWith: string | null;
}

/** Details surfaced when a submission conflicts with another operator's override. */
export interface ConflictInfo {
  conflictingCommandId: string;
  conflictingOperatorName: string;
  robotId: string;
  target: string;
  recommendation: string;
}

/**
 * Result of `submitOverride`, shaped to mirror what a real idempotent HTTP
 * endpoint would return: the canonical command, whether this call was a
 * deduplicated replay, and any detected conflict.
 */
export interface SubmitResult {
  command: Command;
  /** true when an identical in-flight/recent command already existed. */
  deduplicated: boolean;
  conflict?: ConflictInfo;
}

/** Coarse, illustrative load buckets shown to the operator. */
export type LoadLevel = 'low' | 'medium' | 'high' | 'busy';

export interface QueueMetrics {
  /** In-flight commands (Queued + Processing). */
  queueDepth: number;
  loadLevel: LoadLevel;
  /** Coarse, illustrative ETA-to-confirmation label (placeholder). */
  etaLabel: string;
  totalSubmitted: number;
  duplicatesPrevented: number;
  conflictsDetected: number;
  confirmed: number;
  failed: number;
  /** Average backend-ack latency in ms (illustrative). */
  avgAckMs: number;
  /** Average time-to-confirmation in ms (illustrative; grows under load). */
  avgConfirmMs: number;
}

export type AuditKind = 'submit' | 'dedupe' | 'conflict' | 'priority' | 'state' | 'system';

export interface AuditEntry {
  id: string;
  at: number;
  kind: AuditKind;
  message: string;
}

/** Immutable snapshot handed to React via `useSyncExternalStore`. */
export interface QueueSnapshot {
  commands: Command[];
  auditLog: AuditEntry[];
  metrics: QueueMetrics;
}

/** Input accepted by `submitOverride`. */
export interface SubmitInput {
  robotId: string;
  action: CommandAction;
  target: string;
  priority?: Priority;
  /**
   * Optional explicit idempotency key. When omitted the service derives a
   * stable key from (robot, action, target, operator) so that a genuine
   * re-submit of the same intent is treated as a replay.
   */
  idempotencyKey?: string;
}
