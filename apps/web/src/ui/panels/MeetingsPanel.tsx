import { useEffect } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { loadMeetings, useMeetingsStore } from '../../meeting/meetings-store.ts';
import type { MeetingKind, MeetingStatus } from '../../runner/runner-api.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import { btnPrimary } from '../shared/ui.tsx';

export const MEETING_KIND_LABEL: Record<MeetingKind, string> = {
  PROJECT: 'Projeto',
  LEAD: 'Cliente novo',
};

export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  SCHEDULED: 'Marcada',
  LIVE: 'Ao vivo',
  ENDED: 'Encerrada',
  CANCELLED: 'Cancelada',
};

const openMeeting = (meetingId?: string) =>
  useUiStore.getState().openModal(meetingId ? { kind: 'meeting', meetingId } : { kind: 'meeting' });

/**
 * Meeting room of floor 1 (ADR-0019): meetings with clients that the system listens to.
 * The agents' insights and the plan come in later parts.
 */
export function MeetingsPanel() {
  const connected = useRunnerStore((s) => s.url !== null);
  const meetings = useMeetingsStore((s) => s.meetings);
  const live = useMeetingsStore((s) => s.live);
  const error = useMeetingsStore((s) => s.error);
  useEffect(() => {
    if (connected) void loadMeetings();
  }, [connected]);

  return (
    <section data-testid="meetings" className="mt-4 border-t border-line pt-3 text-xs">
      <div className="flex items-center justify-between">
        <h4 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Reuniões com clientes
        </h4>
        {connected && (
          <button
            type="button"
            data-testid="meeting-new"
            className={btnPrimary}
            onClick={() => openMeeting()}
          >
            + Reunião
          </button>
        )}
      </div>
      {!connected ? (
        <p data-testid="meetings-offline" className="mt-2 text-ink-soft">
          Conecte o runner na Contabilidade (Marcos) para o sistema escutar suas reuniões.
        </p>
      ) : meetings.length === 0 ? (
        <p className="mt-2 text-ink-soft">
          Nenhuma reunião. Crie uma, diga o objetivo e o sistema escuta a chamada para você.
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {meetings.slice(0, 12).map((m) => (
            <li key={m.id}>
              <button
                type="button"
                data-testid="meeting-item"
                className="w-full rounded-lg border border-line px-2 py-1.5 text-left hover:bg-paper-2"
                onClick={() => openMeeting(m.id)}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{m.title}</span>
                  <span
                    data-testid="meeting-status"
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${
                      m.status === 'LIVE' || live?.meetingId === m.id
                        ? 'bg-accent text-night'
                        : 'border border-line text-ink-soft'
                    }`}
                  >
                    {MEETING_STATUS_LABEL[m.status]}
                  </span>
                </span>
                <span className="block truncate text-[11px] text-ink-soft">
                  {new Date(m.scheduledAt).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {MEETING_KIND_LABEL[m.kind]} · {m.projectName ?? m.clientName}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-warn">{error}</p>}
    </section>
  );
}
