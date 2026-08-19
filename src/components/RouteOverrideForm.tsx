import { useState } from 'react';
import type { CommandAction, Operator, Priority, SubmitResult } from '../types';
import { ACTIONS, ROBOTS, TARGET_SUGGESTIONS } from '../data';
import { commandService } from '../hooks/useCommandService';

interface Props {
  operator: Operator;
  onResult: (result: SubmitResult) => void;
}

/** The operator's route-override submission form. */
export function RouteOverrideForm({ operator, onResult }: Props) {
  const [robotId, setRobotId] = useState<string>(ROBOTS[0]);
  const [action, setAction] = useState<CommandAction>('Reroute');
  const [target, setTarget] = useState<string>(TARGET_SUGGESTIONS['Reroute'][0]);
  const [priority, setPriority] = useState<Priority>('normal');

  const isSupervisor = operator.role === 'supervisor';
  const targets = TARGET_SUGGESTIONS[action];

  function onActionChange(next: CommandAction) {
    setAction(next);
    setTarget(TARGET_SUGGESTIONS[next][0]);
  }

  function submit() {
    const result = commandService.submitOverride(
      { robotId, action, target, priority: isSupervisor ? priority : 'normal' },
      operator,
    );
    onResult(result);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800">Submit route override</h2>
      <p className="mt-0.5 text-xs text-slate-500">
        Acting as <span className="font-medium text-slate-700">{operator.name}</span>
        {isSupervisor && ' (supervisor)'}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-xs font-medium text-slate-600">
          Robot
          <select
            className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            value={robotId}
            onChange={(e) => setRobotId(e.target.value)}
          >
            {ROBOTS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-medium text-slate-600">
          Action
          <select
            className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            value={action}
            onChange={(e) => onActionChange(e.target.value as CommandAction)}
          >
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>

        <label className="col-span-2 text-xs font-medium text-slate-600">
          Target
          <select
            className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {targets.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        {isSupervisor && (
          <label className="col-span-2 flex items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              checked={priority === 'priority'}
              onChange={(e) => setPriority(e.target.checked ? 'priority' : 'normal')}
            />
            Submit as priority (supervisor)
          </label>
        )}
      </div>

      <button
        onClick={submit}
        className="mt-4 w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1"
      >
        Submit override
      </button>
      <p className="mt-2 text-[11px] leading-tight text-slate-400">
        Tip: click <span className="font-medium">Submit</span> twice to see idempotent
        de-duplication, or switch operators and target the same robot to trigger a conflict.
      </p>
    </div>
  );
}
