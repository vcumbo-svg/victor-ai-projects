import { formatTime } from '../lib/format';

/**
 * Shows the backend acknowledgement — the moment the command was *received* by
 * the backend, which is deliberately distinct from robot execution (Confirmed).
 * This is the signal that tells an operator "no need to resubmit".
 */
export function AckIndicator({ acknowledgedAt }: { acknowledgedAt: number | null }) {
  if (acknowledgedAt === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-300 animate-pulse-soft" />
        sending…
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-xs text-slate-500"
      title="The backend has received this command. Execution by the robot is a separate step."
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-emerald-500" fill="currentColor">
        <path d="M13.485 3.929a.75.75 0 0 1 .086 1.058l-6 7a.75.75 0 0 1-1.116.028l-3-3a.75.75 0 1 1 1.06-1.06l2.43 2.43 5.482-6.4a.75.75 0 0 1 1.058-.086z" />
      </svg>
      received {formatTime(acknowledgedAt)}
    </span>
  );
}
