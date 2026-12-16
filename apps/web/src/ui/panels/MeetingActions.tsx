import type { Command } from '@empresa/core';
import { useState } from 'react';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { describeError } from '../shared/ui.tsx';

const action = 'rounded-full border border-line px-2.5 py-1 text-xs hover:bg-paper-2';

/** Dispatches and returns a user-facing error message (or null). */
export function run(command: Command): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

/** Meeting-room helpers: gather people who are at their desks / send everyone back. */
export function MeetingActions({ roomId }: { roomId: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const call = () => {
    const state = simulationHost.engine.getState();
    const candidates = Object.values(state.employees).filter(
      (e) => !e.movement && e.location.roomId !== roomId && e.status !== 'FOCUSED',
    );
    let sent = 0;
    let error: string | null = null;
    for (const e of candidates.slice(0, 4)) {
      error = run({
        type: 'MoveEmployee',
        employeeId: e.id,
        destination: { kind: 'ROOM', roomId },
        reason: 'reunião convocada',
      });
      if (!error) sent++;
    }
    setMessage(sent > 0 ? `${sent} pessoa(s) a caminho.` : (error ?? 'Ninguém disponível.'));
  };
  const end = () => {
    const state = simulationHost.engine.getState();
    let sent = 0;
    for (const e of Object.values(state.employees)) {
      const here = e.location.roomId === roomId || e.movement?.targetRoomId === roomId;
      if (here && e.workstationId) {
        if (
          !run({
            type: 'MoveEmployee',
            employeeId: e.id,
            destination: { kind: 'WORKSTATION' },
            reason: 'fim da reunião',
          })
        )
          sent++;
      }
    }
    setMessage(sent > 0 ? `${sent} pessoa(s) voltando às mesas.` : 'Sala vazia.');
  };
  return (
    <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
      <div className="flex gap-2">
        <button type="button" data-testid="meeting-call" className={action} onClick={call}>
          Convocar reunião
        </button>
        <button type="button" data-testid="meeting-end" className={action} onClick={end}>
          Encerrar
        </button>
      </div>
      {message && <p className="text-ink-soft">{message}</p>}
    </div>
  );
}
