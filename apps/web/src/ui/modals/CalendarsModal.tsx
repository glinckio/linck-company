import type { ExternalAgendaSource } from '@empresa/core';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  type Connection,
  connectCalendar,
  disconnectCalendar,
  PROVIDERS,
  syncCalendar,
  useCalendarStore,
} from '../../calendar/calendar-store.ts';
import { Modal } from '../shared/Modal.tsx';
import { btn, btnPrimary } from '../shared/ui.tsx';

const SETUP: Record<ExternalAgendaSource, { env: string; steps: string }> = {
  GOOGLE: {
    env: 'VITE_GOOGLE_CLIENT_ID',
    steps:
      'Google Cloud Console → crie um OAuth Client ID (Aplicativo da Web), origem http://localhost:5173, ative a Google Calendar API.',
  },
  MICROSOFT: {
    env: 'VITE_MS_CLIENT_ID',
    steps:
      'Entra admin center → Registros de aplicativo → SPA com redirect http://localhost:5173/redirect.html e permissão Calendars.Read.',
  },
};

const STATUS: Record<Connection['status'], string> = {
  disconnected: 'Desconectado',
  connecting: 'Conectando…',
  connected: 'Conectado',
  syncing: 'Sincronizando…',
  error: 'Erro',
};

/** Real calendars (read-only) mirrored into the director's agenda. */
export function CalendarsModal() {
  const close = () => useUiStore.getState().openModal(null);
  return (
    <Modal title="Agendas conectadas" onClose={close} testId="calendars-modal">
      <p className="mb-3 text-xs text-ink-soft">
        Só leitura. Os eventos de hoje até 31 dias entram na sua agenda e a secretária avisa antes
        de cada um. Atualiza sozinho a cada 15 min.
      </p>
      <div className="space-y-2">
        <ProviderCard source="GOOGLE" />
        <ProviderCard source="MICROSOFT" />
      </div>
    </Modal>
  );
}

function ProviderCard({ source }: { source: ExternalAgendaSource }) {
  const conn = useCalendarStore((s) => s[source]);
  const provider = PROVIDERS[source];
  const busy = conn.status === 'connecting' || conn.status === 'syncing';
  const dot =
    conn.status === 'error'
      ? 'bg-danger'
      : conn.account
        ? 'bg-ok shadow-[0_0_8px] shadow-ok'
        : 'bg-ink-soft';
  return (
    <section data-testid={`calendar-${source}`} className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          <span className="text-sm font-semibold">{provider.label}</span>
        </div>
        <span data-testid={`calendar-${source}-status`} className="text-[11px] text-ink-soft">
          {provider.configured ? STATUS[conn.status] : 'Não configurado'}
        </span>
      </div>
      {conn.account && (
        <p className="mt-1 text-[11px] text-ink-soft">
          {conn.account}
          {conn.lastSync &&
            ` · última sincronização ${new Date(conn.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
        </p>
      )}
      {conn.error && <p className="mt-1 text-[11px] text-warn">{conn.error}</p>}
      {!provider.configured ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
          Falta <code className="text-accent">{SETUP[source].env}</code> em{' '}
          <code>apps/web/.env.local</code> (veja <code>.env.example</code>). {SETUP[source].steps}
        </p>
      ) : (
        <div className="mt-2 flex gap-2">
          {conn.account ? (
            <>
              <button
                type="button"
                className={btnPrimary}
                disabled={busy}
                onClick={() => void syncCalendar(source, true)}
              >
                Sincronizar agora
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => void disconnectCalendar(source)}
              >
                Desconectar
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid={`calendar-${source}-connect`}
              className={btnPrimary}
              disabled={busy}
              onClick={() => void connectCalendar(source)}
            >
              Conectar
            </button>
          )}
        </div>
      )}
    </section>
  );
}
