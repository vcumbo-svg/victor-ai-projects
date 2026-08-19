import type { QueueMetrics } from '../types';

function Stat({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  tone?: 'default' | 'good' | 'warn' | 'bad';
}) {
  const toneClass =
    tone === 'good'
      ? 'text-emerald-700'
      : tone === 'warn'
        ? 'text-amber-700'
        : tone === 'bad'
          ? 'text-rose-700'
          : 'text-slate-800';
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className={`text-lg font-semibold ${toneClass}`}>{value}</div>
    </div>
  );
}

/**
 * A compact scoreboard reflecting the PRD's success metrics (duplicate
 * reduction, time-to-ack vs. time-to-confirm). Latency figures are illustrative.
 */
export function MetricsPanel({ metrics }: { metrics: QueueMetrics }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800">Metrics</h2>
      <p className="mt-0.5 text-[11px] text-slate-400">Latency values are illustrative placeholders.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Submitted" value={metrics.totalSubmitted} />
        <Stat label="In flight" value={metrics.queueDepth} tone={metrics.queueDepth > 6 ? 'bad' : 'default'} />
        <Stat label="Duplicates prevented" value={metrics.duplicatesPrevented} tone="good" />
        <Stat label="Conflicts detected" value={metrics.conflictsDetected} tone={metrics.conflictsDetected > 0 ? 'warn' : 'default'} />
        <Stat label="Confirmed" value={metrics.confirmed} tone="good" />
        <Stat label="Failed" value={metrics.failed} tone={metrics.failed > 0 ? 'bad' : 'default'} />
        <Stat label="Avg ack" value={`${metrics.avgAckMs}ms`} />
        <Stat label="Avg time to confirm" value={`${metrics.avgConfirmMs}ms`} />
      </div>
    </div>
  );
}
