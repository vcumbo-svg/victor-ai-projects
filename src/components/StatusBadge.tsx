import type { CommandState } from '../types';

const STYLES: Record<CommandState, { label: string; className: string; dot: string }> = {
  Queued: {
    label: 'Queued',
    className: 'bg-amber-50 text-amber-800 ring-amber-600/20',
    dot: 'bg-amber-500',
  },
  Processing: {
    label: 'Processing',
    className: 'bg-blue-50 text-blue-800 ring-blue-600/20',
    dot: 'bg-blue-500 animate-pulse-soft',
  },
  Confirmed: {
    label: 'Confirmed',
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
    dot: 'bg-emerald-500',
  },
  Failed: {
    label: 'Failed',
    className: 'bg-rose-50 text-rose-800 ring-rose-600/20',
    dot: 'bg-rose-500',
  },
};

export function StatusBadge({ state }: { state: CommandState }) {
  const s = STYLES[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${s.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
