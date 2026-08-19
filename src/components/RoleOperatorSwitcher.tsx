import type { Operator } from '../types';
import { OPERATORS } from '../data';

/**
 * Lets the reviewer act as different operators / a supervisor. Switching to a
 * supervisor unlocks the priority-routing controls.
 */
export function RoleOperatorSwitcher({
  operator,
  onChange,
}: {
  operator: Operator;
  onChange: (op: Operator) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-xs font-medium text-slate-500">Acting as</label>
      <select
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        value={operator.id}
        onChange={(e) => {
          const next = OPERATORS.find((o) => o.id === e.target.value);
          if (next) onChange(next);
        }}
      >
        {OPERATORS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} — {o.role}
          </option>
        ))}
      </select>
    </div>
  );
}
