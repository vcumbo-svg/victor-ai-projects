import type { ConflictInfo, Operator } from '../types';
import { commandService } from '../hooks/useCommandService';

/**
 * Conflict warning shown when an override overlaps another operator's recent
 * override on the same robot. Supervisors get a one-click way to resolve the
 * ordering by escalating the conflicting command to the priority lane.
 *
 * NOTE: conflict handling here is *simulated prototype behaviour* — it
 * illustrates the UX contract, not production-safe conflict resolution.
 */
export function ConflictBanner({
  conflict,
  actor,
  onDismiss,
}: {
  conflict: ConflictInfo;
  actor: Operator;
  onDismiss: () => void;
}) {
  const isSupervisor = actor.role === 'supervisor';
  return (
    <div className="rounded-lg border border-rose-300 bg-rose-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-900">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22z"
                clipRule="evenodd"
              />
            </svg>
            Possible conflict on {conflict.robotId}
          </div>
          <p className="mt-1 text-xs text-rose-800">{conflict.recommendation}</p>
          <p className="mt-1 text-[11px] italic text-rose-500">
            Simulated prototype behaviour — no real robot is affected.
          </p>
        </div>
        <button
          onClick={onDismiss}
          className="text-xs font-medium text-rose-700 hover:text-rose-900"
        >
          Dismiss
        </button>
      </div>
      {isSupervisor && (
        <button
          onClick={() => {
            commandService.escalateToPriority(conflict.conflictingCommandId, actor);
            onDismiss();
          }}
          className="mt-2 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
        >
          Escalate the other operator's command to priority
        </button>
      )}
    </div>
  );
}
