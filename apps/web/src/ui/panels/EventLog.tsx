import { formatSimClock } from '@empresa/core';
import { useMemo } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { formatEvent } from '../theme/labels.ts';

const START = '2027-01-04T08:00:00.000Z';

export function EventLog() {
  const events = useSimStore((s) => s.recentEvents);
  const employees = useSimStore((s) => s.employees);
  const names = useMemo(() => new Map(employees.map((e) => [e.id, e.name])), [employees]);

  return (
    <section
      data-testid="event-log"
      className="pointer-events-auto flex max-h-full w-72 flex-col rounded-2xl border border-line bg-paper/90 p-3 shadow-sm backdrop-blur"
    >
      <h2 className="mb-2 text-xs font-semibold tracking-widest text-ink-soft uppercase">
        Eventos
      </h2>
      <ol className="space-y-1 overflow-y-auto text-xs">
        {events.map((e) => (
          <li key={e.id} data-testid="event-item" data-type={e.type} className="flex gap-2">
            <span className="shrink-0 font-mono text-ink-soft tabular-nums">
              {formatSimClock(START, e.simMinute).slice(-5)}
            </span>
            <span>{formatEvent(e, names)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
