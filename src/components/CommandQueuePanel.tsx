import type { Command, Operator } from '../types';
import { CommandRow } from './CommandRow';

export function CommandQueuePanel({
  commands,
  actor,
}: {
  commands: Command[];
  actor: Operator;
}) {
  // Most recent first, so a new submission appears at the top.
  const ordered = [...commands].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">Command queue</h2>
        <span className="text-xs text-slate-500">{commands.length} total</span>
      </div>

      {ordered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-400">
          No commands yet. Submit a route override or simulate a shift-change burst.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {ordered.map((c) => (
            <CommandRow key={c.id} command={c} actor={actor} />
          ))}
        </div>
      )}
    </div>
  );
}
