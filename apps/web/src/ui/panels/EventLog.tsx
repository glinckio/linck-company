import { formatSimClock } from '@empresa/core';
import { useMemo } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { formatEvent } from '../theme/labels.ts';

export function EventLog() {
  const events = useSimStore((s) => s.recentEvents);
  const employees = useSimStore((s) => s.employees);
  const startDate = useSimStore((s) => s.startDate);
  const names = useMemo(() => new Map(employees.map((e) => [e.id, e.name])), [employees]);

  return (
    <section
      data-testid="event-log"
      className="glass panel-in pointer-events-auto flex max-h-full w-72 flex-col rounded-2xl p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Eventos
        </h2>
        <button
          type="button"
          aria-label="Esconder eventos"
          className="rounded-full px-1.5 text-ink-soft hover:text-ink"
          onClick={() => useUiStore.getState().togglePanel('events')}
        >
          ✕
        </button>
      </div>
      <ol className="space-y-1 overflow-y-auto text-xs">
        {events.map((e) => (
          <li key={e.id} data-testid="event-item" data-type={e.type} className="flex gap-2">
            <span className="shrink-0 font-mono text-accent/70 tabular-nums">
              {formatSimClock(startDate, e.simMinute).slice(-5)}
            </span>
            <span>{formatEvent(e, names, startDate)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
