import type { AuditEntry, AuditKind } from '../types';
import { formatTime } from '../lib/format';

const KIND_DOT: Record<AuditKind, string> = {
  submit: 'bg-blue-500',
  dedupe: 'bg-amber-500',
  conflict: 'bg-rose-500',
  priority: 'bg-purple-500',
  state: 'bg-slate-400',
  system: 'bg-slate-300',
};

/**
 * Chronological activity log. Doubles as the audit trail required by the PRD
 * for supervisor priority actions.
 */
export function AuditLogPanel({ entries }: { entries: AuditEntry[] }) {
  const ordered = [...entries].reverse(); // newest first

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800">Activity &amp; audit log</h2>
      <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
        {ordered.length === 0 ? (
          <p className="text-xs text-slate-400">No activity yet.</p>
        ) : (
          ordered.map((e) => (
            <div key={e.id} className="flex items-start gap-2 text-xs">
              <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${KIND_DOT[e.kind]}`} />
              <div className="min-w-0">
                <span className="text-slate-400">{formatTime(e.at)}</span>{' '}
                <span className="text-slate-700">{e.message}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
