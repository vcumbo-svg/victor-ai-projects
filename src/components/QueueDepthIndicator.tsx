import type { LoadLevel, QueueMetrics } from '../types';

const LOAD_STYLES: Record<LoadLevel, { label: string; bar: string; text: string; fill: number }> = {
  low: { label: 'Low', bar: 'bg-emerald-500', text: 'text-emerald-700', fill: 25 },
  medium: { label: 'Medium', bar: 'bg-amber-500', text: 'text-amber-700', fill: 55 },
  high: { label: 'High', bar: 'bg-orange-500', text: 'text-orange-700', fill: 80 },
  busy: { label: 'Busy', bar: 'bg-rose-500', text: 'text-rose-700', fill: 100 },
};

/**
 * Coarse queue-load indicator. The PRD explicitly allows starting with a
 * conservative low/med/high/"busy" signal rather than a precise ETA, so the
 * numbers here are illustrative placeholders.
 */
export function QueueDepthIndicator({ metrics }: { metrics: QueueMetrics }) {
  const s = LOAD_STYLES[metrics.loadLevel];
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Queue load
          </div>
          <div className={`text-sm font-semibold ${s.text}`}>
            {s.label} · {metrics.queueDepth} in&nbsp;flight
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">Est. time to confirm</div>
          <div className="text-sm font-medium text-slate-700">{metrics.etaLabel}</div>
        </div>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-500 ${s.bar}`}
          style={{ width: `${s.fill}%` }}
        />
      </div>
    </div>
  );
}
