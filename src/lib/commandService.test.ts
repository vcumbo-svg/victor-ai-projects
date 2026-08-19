import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CommandService,
  deriveKey,
  etaFromLoad,
  loadFromDepth,
} from './commandService';
import type { Operator, SubmitInput } from '../types';

const ALI: Operator = { id: 'op-ali', name: 'Ali Reyes', role: 'operator' };
const MEI: Operator = { id: 'op-mei', name: 'Mei Chen', role: 'operator' };
const JORDAN: Operator = { id: 'sup-jordan', name: 'Jordan Blake', role: 'supervisor' };

const reroute = (robotId: string, target = 'Dock B'): SubmitInput => ({
  robotId,
  action: 'Reroute',
  target,
});

describe('pure helpers', () => {
  it('buckets load level from queue depth', () => {
    expect(loadFromDepth(0)).toBe('low');
    expect(loadFromDepth(1)).toBe('low');
    expect(loadFromDepth(3)).toBe('medium');
    expect(loadFromDepth(6)).toBe('high');
    expect(loadFromDepth(7)).toBe('busy');
  });

  it('derives a stable idempotency key from intent + operator', () => {
    const a = deriveKey(reroute('R-14'), ALI);
    const b = deriveKey(reroute('R-14'), ALI);
    const c = deriveKey(reroute('R-14'), MEI);
    expect(a).toBe(b); // same operator + same intent -> same key
    expect(a).not.toBe(c); // different operator -> different key
  });

  it('labels ETA per load level', () => {
    expect(etaFromLoad('busy')).toMatch(/saturated/i);
    expect(etaFromLoad('low')).toMatch(/illustrative/i);
  });
});

describe('CommandService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('acknowledges a command shortly after submit, before execution', () => {
    const svc = new CommandService({ failureRate: 0 });
    const { command } = svc.submitOverride(reroute('R-14'), ALI);
    expect(command.state).toBe('Queued');
    expect(command.acknowledgedAt).toBeNull();

    vi.advanceTimersByTime(300); // past ackDelayMs (200)
    const acked = svc.getCommand(command.id)!;
    expect(acked.acknowledgedAt).not.toBeNull();
    // ack happens well before confirmation
    expect(acked.state).not.toBe('Confirmed');
  });

  it('drives Queued -> Processing -> Confirmed', () => {
    const svc = new CommandService({ failureRate: 0, random: () => 0 });
    const { command } = svc.submitOverride(reroute('R-14'), ALI);
    expect(command.state).toBe('Queued');

    vi.advanceTimersByTime(5_000);
    const done = svc.getCommand(command.id)!;
    expect(done.state).toBe('Confirmed');
    expect(done.confirmedAt).not.toBeNull();
  });

  it('reaches Failed when the simulated execution fails', () => {
    const svc = new CommandService({ failureRate: 1, random: () => 0 });
    const { command } = svc.submitOverride(reroute('R-14'), ALI);
    vi.advanceTimersByTime(5_000);
    const done = svc.getCommand(command.id)!;
    expect(done.state).toBe('Failed');
    expect(done.failureReason).toMatch(/simulated/i);
  });

  it('deduplicates an identical in-flight submission (idempotency)', () => {
    const svc = new CommandService({ failureRate: 0 });
    const first = svc.submitOverride(reroute('R-14'), ALI);
    const second = svc.submitOverride(reroute('R-14'), ALI);

    expect(second.deduplicated).toBe(true);
    expect(second.command.id).toBe(first.command.id);
    // only one real command exists
    expect(svc.getSnapshot().commands).toHaveLength(1);
    expect(svc.getSnapshot().metrics.duplicatesPrevented).toBe(1);
  });

  it('still dedupes within the dedupe window after completion', () => {
    const svc = new CommandService({ failureRate: 0, random: () => 0, dedupeWindowMs: 30_000 });
    const first = svc.submitOverride(reroute('R-14'), ALI);
    vi.advanceTimersByTime(5_000); // let it confirm
    expect(svc.getCommand(first.command.id)!.state).toBe('Confirmed');

    const replay = svc.submitOverride(reroute('R-14'), ALI);
    expect(replay.deduplicated).toBe(true);
    expect(replay.command.id).toBe(first.command.id);
  });

  it('creates distinct commands for genuinely different overrides', () => {
    const svc = new CommandService({ failureRate: 0 });
    svc.submitOverride(reroute('R-14', 'Dock B'), ALI);
    svc.submitOverride(reroute('R-22', 'Lane 3'), ALI);
    expect(svc.getSnapshot().commands).toHaveLength(2);
    expect(svc.getSnapshot().metrics.duplicatesPrevented).toBe(0);
  });

  it('flags a conflict when another operator overrides the same robot', () => {
    const svc = new CommandService({ failureRate: 0 });
    svc.submitOverride(reroute('R-14', 'Dock B'), ALI);
    const second = svc.submitOverride(reroute('R-14', 'Dock C'), MEI);

    expect(second.conflict).toBeDefined();
    expect(second.conflict!.conflictingOperatorName).toBe('Ali Reyes');
    expect(second.command.conflictWith).not.toBeNull();
    expect(svc.getSnapshot().metrics.conflictsDetected).toBe(1);
  });

  it('does not flag a conflict for the same operator (that is dedupe territory)', () => {
    const svc = new CommandService({ failureRate: 0 });
    svc.submitOverride(reroute('R-14', 'Dock B'), ALI);
    const again = svc.submitOverride(reroute('R-14', 'Dock B'), ALI);
    expect(again.deduplicated).toBe(true);
    expect(again.conflict).toBeUndefined();
  });

  it('builds queue depth and reports a busy load level under a burst', () => {
    const svc = new CommandService({ failureRate: 0, concurrency: 1 });
    // 8 distinct commands, only 1 can process at a time -> depth stays high
    for (let i = 0; i < 8; i++) {
      svc.submitOverride({ robotId: `R-${i}`, action: 'Reroute', target: `Lane ${i}` }, ALI);
    }
    const m = svc.getSnapshot().metrics;
    expect(m.queueDepth).toBeGreaterThanOrEqual(7);
    expect(m.loadLevel).toBe('busy');
  });

  it('lets a supervisor escalate a queued command ahead of normal work', () => {
    const svc = new CommandService({ failureRate: 0, random: () => 0, concurrency: 1 });
    // First command occupies the single worker.
    const a = svc.submitOverride({ robotId: 'R-1', action: 'Reroute', target: 'A' }, ALI);
    // Two more queue up behind it.
    const b = svc.submitOverride({ robotId: 'R-2', action: 'Reroute', target: 'B' }, ALI);
    const c = svc.submitOverride({ robotId: 'R-3', action: 'Reroute', target: 'C' }, ALI);

    // Operators cannot escalate.
    svc.escalateToPriority(c.command.id, ALI);
    expect(svc.getCommand(c.command.id)!.priority).toBe('normal');

    // Supervisor escalates C ahead of B.
    svc.escalateToPriority(c.command.id, JORDAN);
    expect(svc.getCommand(c.command.id)!.priority).toBe('priority');

    // Let the first (A) finish; the worker should then pick C (priority) before B.
    vi.advanceTimersByTime(3_000);
    const cState = svc.getCommand(c.command.id)!.state;
    const bState = svc.getCommand(b.command.id)!.state;
    // C has advanced past Queued while B is still waiting.
    expect(cState === 'Processing' || cState === 'Confirmed').toBe(true);
    expect(bState).toBe('Queued');
    expect(a.command.id).toBeDefined();

    const priorityAudits = svc
      .getSnapshot()
      .auditLog.filter((e) => e.kind === 'priority');
    expect(priorityAudits.length).toBe(1);
  });

  it('reset clears commands and cancels pending timers', () => {
    const svc = new CommandService({ failureRate: 0 });
    svc.submitOverride(reroute('R-14'), ALI);
    svc.reset();
    expect(svc.getSnapshot().commands).toHaveLength(0);
    expect(svc.getSnapshot().metrics.totalSubmitted).toBe(0);
  });
});
