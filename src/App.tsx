import { useEffect, useState } from 'react';
import type { Operator, SubmitResult } from './types';
import { OPERATORS } from './data';
import { useCommandService, commandService } from './hooks/useCommandService';
import { RouteOverrideForm } from './components/RouteOverrideForm';
import { CommandQueuePanel } from './components/CommandQueuePanel';
import { QueueDepthIndicator } from './components/QueueDepthIndicator';
import { DuplicateNotice } from './components/DuplicateNotice';
import { ConflictBanner } from './components/ConflictBanner';
import { MetricsPanel } from './components/MetricsPanel';
import { AuditLogPanel } from './components/AuditLogPanel';
import { LoadBurstControl } from './components/LoadBurstControl';
import { RoleOperatorSwitcher } from './components/RoleOperatorSwitcher';

export default function App() {
  const snapshot = useCommandService();
  const [operator, setOperator] = useState<Operator>(OPERATORS[0]);
  const [lastResult, setLastResult] = useState<SubmitResult | null>(null);

  // Re-render once a second so relative timestamps stay fresh between events.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const duplicateCommand = lastResult?.deduplicated ? lastResult.command : null;
  const conflict = lastResult?.conflict ?? null;

  return (
    <div className="min-h-full bg-slate-100 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-6">
        {/* Header */}
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              FleetOps · Operator Command Console
            </h1>
            <p className="text-xs text-slate-500">
              Command queue visibility &amp; idempotency prototype
            </p>
          </div>
          <div className="flex items-center gap-3">
            <RoleOperatorSwitcher operator={operator} onChange={setOperator} />
            <button
              onClick={() => {
                commandService.reset();
                setLastResult(null);
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </header>

        {/* Prototype disclaimer */}
        <div className="mb-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-700">Prototype · all data is simulated.</span>{' '}
          No real robots are controlled. Conflict handling and supervisor priority routing are
          illustrative, and load/latency indicators use placeholder values.
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: form + notices + simulator */}
          <div className="flex flex-col gap-4 lg:col-span-4">
            <RouteOverrideForm operator={operator} onResult={setLastResult} />
            {duplicateCommand && (
              <DuplicateNotice command={duplicateCommand} onDismiss={() => setLastResult(null)} />
            )}
            {conflict && (
              <ConflictBanner
                conflict={conflict}
                actor={operator}
                onDismiss={() => setLastResult(null)}
              />
            )}
            <LoadBurstControl />
          </div>

          {/* Middle: queue */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <QueueDepthIndicator metrics={snapshot.metrics} />
            <CommandQueuePanel commands={snapshot.commands} actor={operator} />
          </div>

          {/* Right: metrics + audit */}
          <div className="flex flex-col gap-4 lg:col-span-3">
            <MetricsPanel metrics={snapshot.metrics} />
            <AuditLogPanel entries={snapshot.auditLog} />
          </div>
        </div>
      </div>
    </div>
  );
}
