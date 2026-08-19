import type { Command } from '../types';
import { relativeTime } from '../lib/format';
import { StatusBadge } from './StatusBadge';

/**
 * Operator-facing "already submitted" message shown when a submission was
 * de-duplicated. It points back at the existing command so the operator knows
 * their action was received and there is nothing to resubmit.
 */
export function DuplicateNotice({
  command,
  onDismiss,
}: {
  command: Command;
  onDismiss: () => void;
}) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.515 2.625H3.72c-1.345 0-2.188-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
                clipRule="evenodd"
              />
            </svg>
            Already submitted — not resent
          </div>
          <p className="mt-1 text-xs text-amber-800">
            This override was received {relativeTime(command.createdAt)} and is currently{' '}
            <span className="font-medium">{command.state}</span>. We ignored the duplicate to
            protect the queue.
          </p>
          <div className="mt-2">
            <StatusBadge state={command.state} />
          </div>
        </div>
        <button
          onClick={onDismiss}
          className="text-xs font-medium text-amber-700 hover:text-amber-900"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
