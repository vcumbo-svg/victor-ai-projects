import type { Command, Operator } from '../types';
import { formatTime, relativeTime } from '../lib/format';
import { StatusBadge } from './StatusBadge';
import { AckIndicator } from './AckIndicator';
import { commandService } from '../hooks/useCommandService';

export function CommandRow({ command, actor }: { command: Command; actor: Operator }) {
  const canEscalate =
    actor.role === 'supervisor' &&
    command.priority === 'normal' &&
    (command.state === 'Queued' || command.state === 'Processing');

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-slate-800">
            {command.robotId}
          </span>
          <span className="text-sm text-slate-600">
            {command.action}
            {command.target && command.target !== '—' ? ` → ${command.target}` : ''}
          </span>
          {command.priority === 'priority' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700 ring-1 ring-inset ring-purple-600/20">
              ★ priority
            </span>
          )}
          {command.conflictWith && (
            <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
              conflict
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>by {command.operatorName}</span>
          <span>·</span>
          <span>submitted {formatTime(command.createdAt)} ({relativeTime(command.createdAt)})</span>
          <AckIndicator acknowledgedAt={command.acknowledgedAt} />
        </div>
        {command.state === 'Failed' && command.failureReason && (
          <div className="mt-1 text-xs text-rose-600">{command.failureReason}</div>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-2">
        <StatusBadge state={command.state} />
        {canEscalate && (
          <button
            onClick={() => commandService.escalateToPriority(command.id, actor)}
            className="rounded-md border border-purple-300 bg-purple-50 px-2 py-1 text-[11px] font-medium text-purple-700 transition hover:bg-purple-100"
          >
            Escalate priority
          </button>
        )}
      </div>
    </div>
  );
}
