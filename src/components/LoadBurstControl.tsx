import { OPERATORS } from '../data';
import { commandService } from '../hooks/useCommandService';

/**
 * Fires a scripted multi-operator burst that mimics the shift-change spike
 * described in the PRD (several overrides within seconds, one duplicate, one
 * conflict). Great for showing the busy indicator, dedupe and conflicts at once.
 */
export function LoadBurstControl() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-800">Peak-load simulator</h2>
      <p className="mt-0.5 text-xs text-slate-500">
        Simulates a shift-change spike: multiple operators submit overrides at once — including a
        duplicate and a conflicting override.
      </p>
      <button
        onClick={() => commandService.simulateBurst(OPERATORS)}
        className="mt-3 w-full rounded-md bg-slate-800 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
      >
        Simulate shift-change burst
      </button>
    </div>
  );
}
