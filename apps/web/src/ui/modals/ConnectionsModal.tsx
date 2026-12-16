import type { ExternalAgendaSource, FloorId } from '@empresa/core';
import { useState } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  type Connection,
  connectCalendar,
  disconnectCalendar,
  PROVIDERS,
  syncCalendar,
  useCalendarStore,
} from '../../calendar/calendar-store.ts';
import {
  connectGitHub,
  disconnectGitHub,
  type GitHubStatus,
  syncGitHub,
  useGitHubStore,
} from '../../github/github-store.ts';
import { floorName } from '../../world3d/floors.ts';
import { Modal } from '../shared/Modal.tsx';
import { btn, btnPrimary, input } from '../shared/ui.tsx';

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

const STATUS: Record<Connection['status'] | GitHubStatus, string> = {
  disconnected: 'Desconectado',
  connecting: 'Conectando…',
  connected: 'Conectado',
  syncing: 'Sincronizando…',
  error: 'Erro',
};

const GITHUB_TITLE: Record<FloorId, string> = {
  'floor.1': 'GitHub pessoal · freelas e projetos pessoais',
  'floor.2': 'GitHub do trabalho',
};

/**
 * Connections of the floor being viewed. Each floor has its own credentials (ADR-0011):
 * nothing here shows or uses the other floor's accounts.
 */
export function ConnectionsModal({ floor: asked }: { floor?: FloorId | undefined }) {
  const close = () => useUiStore.getState().openModal(null);
  const viewed = useUiStore((s) => s.floor);
  const floor = asked ?? viewed;
  return (
    <Modal title={`Conexões · ${floorName(floor)}`} onClose={close} testId="connections-modal">
      {floor === 'floor.1' ? (
        <>
          <h3 className="mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
            Agendas da recepcionista
          </h3>
          <p className="mb-2 text-xs text-ink-soft">
            Só leitura. Os eventos de hoje até 31 dias entram na sua agenda e a Danielly organiza
            seu dia com eles. Atualiza sozinho a cada 15 min.
          </p>
          <div className="space-y-2">
            <ProviderCard source="GOOGLE" />
            <ProviderCard source="MICROSOFT" />
          </div>
        </>
      ) : (
        <p data-testid="floor2-agenda-note" className="mb-2 text-xs text-ink-soft">
          As reuniões do trabalho (Teams) ficam com a recepcionista, no 1º andar. Aqui ficam só os
          acessos da empresa onde você trabalha.
        </p>
      )}
      <h3 className="mt-4 mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
        {GITHUB_TITLE[floor]}
      </h3>
      <GitHubCard floorId={floor} />
    </Modal>
  );
}

function GitHubCard({ floorId }: { floorId: FloorId }) {
  const conn = useGitHubStore((s) => s[floorId]);
  const [token, setToken] = useState('');
  const busy = conn.status === 'connecting' || conn.status === 'syncing';
  const dot =
    conn.status === 'error'
      ? 'bg-danger'
      : conn.login
        ? 'bg-ok shadow-[0_0_8px] shadow-ok'
        : 'bg-ink-soft';
  return (
    <section data-testid={`github-${floorId}`} className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          <span className="text-sm font-semibold">GitHub</span>
        </div>
        <span data-testid={`github-${floorId}-status`} className="text-[11px] text-ink-soft">
          {STATUS[conn.status]}
        </span>
      </div>
      {conn.login && (
        <p className="mt-1 text-[11px] text-ink-soft">
          @{conn.login} · {conn.repos.length} repositório(s)
          {conn.lastSync &&
            ` · atualizado ${new Date(conn.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
        </p>
      )}
      {conn.error && (
        <p data-testid={`github-${floorId}-error`} className="mt-1 text-[11px] text-warn">
          {conn.error}
        </p>
      )}
      {conn.login ? (
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            className={btnPrimary}
            disabled={busy}
            onClick={() => void syncGitHub(floorId)}
          >
            Atualizar
          </button>
          <button
            type="button"
            data-testid={`github-${floorId}-disconnect`}
            className={btn}
            disabled={busy}
            onClick={() => disconnectGitHub(floorId)}
          >
            Desconectar
          </button>
        </div>
      ) : (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void connectGitHub(floorId, token).then((ok) => ok && setToken(''));
          }}
        >
          <input
            data-testid={`github-${floorId}-token`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className={input}
            placeholder="github_pat_…"
            aria-label="Token do GitHub"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <button
            type="submit"
            data-testid={`github-${floorId}-connect`}
            className={btnPrimary}
            disabled={busy || !token.trim()}
          >
            Conectar
          </button>
          <p className="text-[11px] leading-relaxed text-ink-soft">
            Crie um <b>fine-grained token</b> em GitHub → Settings → Developer settings → Personal
            access tokens, com acesso aos repositórios deste andar e permissão{' '}
            <b>Contents: Read-only</b> (Metadata entra sozinho). O token fica só neste navegador, no
            cofre deste andar.
          </p>
        </form>
      )}
    </section>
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
