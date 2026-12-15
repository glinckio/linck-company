import {
  type Command,
  type CommandError,
  type DeepReadonly,
  type Employee,
  HAIR_COLORS,
  HAIR_STYLES,
  type HairStyle,
  INITIAL_LAYOUT,
  SKIN_TONE_COUNT,
} from '@empresa/core';
import { useState } from 'react';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { HAIR_STYLE_LABEL } from '../theme/labels.ts';

const action = 'rounded-full border border-line px-2.5 py-1 text-xs hover:bg-paper-2';
const SKIN_SWATCH = ['#f0d2b6', '#d9ad89', '#9a6a4a', '#6a4532'];
const DESTINATIONS = INITIAL_LAYOUT.rooms.filter((r) => r.kind !== 'CORRIDOR');

export function describeError(error: CommandError): string {
  switch (error.code) {
    case 'NO_FREE_SLOT':
      return 'Não há lugar livre nessa sala.';
    case 'SLOT_UNAVAILABLE':
      return 'Esse lugar está ocupado ou reservado.';
    case 'NO_CHANGE':
      return 'Já está lá.';
    case 'NO_WORKSTATION':
      return 'Sem estação de trabalho atribuída.';
    case 'INVALID_STATUS_TRANSITION':
      return 'Não pode se mover agora.';
    default:
      return `Não foi possível (${error.code}).`;
  }
}

/** Dispatches and returns a user-facing error message (or null). */
export function run(command: Command): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

export function EmployeeActions({ employee }: { employee: DeepReadonly<Employee> }) {
  const [message, setMessage] = useState<string | null>(null);
  const move = (destination: Extract<Command, { type: 'MoveEmployee' }>['destination']) =>
    setMessage(run({ type: 'MoveEmployee', employeeId: employee.id, destination }));
  const look = employee.appearance;
  const setLook = (
    appearance: Extract<Command, { type: 'UpdateEmployeeAppearance' }>['appearance'],
  ) => setMessage(run({ type: 'UpdateEmployeeAppearance', employeeId: employee.id, appearance }));

  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <select
          data-testid="inspector-send"
          aria-label="Enviar para sala"
          className="rounded-full border border-line bg-paper px-2 py-1"
          value=""
          onChange={(ev) => {
            if (ev.target.value) move({ kind: 'ROOM', roomId: ev.target.value });
          }}
        >
          <option value="">Enviar para…</option>
          {DESTINATIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {employee.workstationId && (
          <button
            type="button"
            data-testid="inspector-back"
            className={action}
            onClick={() => move({ kind: 'WORKSTATION' })}
          >
            Voltar à mesa
          </button>
        )}
      </div>
      {message && (
        <p data-testid="inspector-message" className="text-accent">
          {message}
        </p>
      )}

      <details data-testid="inspector-look">
        <summary className="cursor-pointer text-ink-soft">Aparência</summary>
        <div className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
          <span className="text-ink-soft">Corpo</span>
          <div className="flex gap-1">
            {(['BODY_A', 'BODY_B'] as const).map((b, i) => (
              <button
                key={b}
                type="button"
                aria-pressed={look.body === b}
                className={look.body === b ? `${action} bg-ink text-paper` : action}
                onClick={() => setLook({ body: b })}
              >
                {i === 0 ? 'A' : 'B'}
              </button>
            ))}
          </div>
          <span className="text-ink-soft">Pele</span>
          <div className="flex gap-1">
            {Array.from({ length: SKIN_TONE_COUNT }, (_, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed palette index is the identity
                key={i}
                type="button"
                aria-label={`Tom de pele ${i + 1}`}
                aria-pressed={look.skinTone === i}
                className={`h-5 w-5 rounded-full border-2 ${look.skinTone === i ? 'border-ink' : 'border-line'}`}
                style={{ background: SKIN_SWATCH[i] }}
                onClick={() => setLook({ skinTone: i })}
              />
            ))}
          </div>
          <span className="text-ink-soft">Cabelo</span>
          <select
            aria-label="Estilo de cabelo"
            className="rounded-full border border-line bg-paper px-2 py-1"
            value={look.hairStyle}
            onChange={(ev) => setLook({ hairStyle: ev.target.value as HairStyle })}
          >
            {HAIR_STYLES.map((h) => (
              <option key={h} value={h}>
                {HAIR_STYLE_LABEL[h]}
              </option>
            ))}
          </select>
          <span className="text-ink-soft">Cor</span>
          <div className="flex flex-wrap gap-1">
            {HAIR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor de cabelo ${c}`}
                aria-pressed={look.hairColor === c}
                className={`h-5 w-5 rounded-full border-2 ${look.hairColor === c ? 'border-ink' : 'border-line'}`}
                style={{ background: c }}
                onClick={() => setLook({ hairColor: c })}
              />
            ))}
          </div>
        </div>
      </details>
    </div>
  );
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
