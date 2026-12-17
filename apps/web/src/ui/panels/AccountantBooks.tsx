import { useEffect, useState } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import type { Ledger, SpendLine } from '../../runner/runner-api.ts';
import {
  connectRunner,
  DEFAULT_RUNNER_URL,
  disconnectRunner,
  LEDGER_PERIODS,
  refreshLedger,
  useRunnerStore,
} from '../../runner/runner-store.ts';
import { floorName } from '../../world3d/floors.ts';
import { btn, btnPrimary, input } from '../shared/ui.tsx';

const card = 'mt-3 rounded-xl border border-line bg-paper-2/40 p-3';
const title = 'text-[10px] font-semibold tracking-widest text-ink-soft uppercase';

const tokensFmt = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const usdFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const tokens = (n: number) => tokensFmt.format(n);
export const usd = (n: number) => usdFmt.format(n);
/** Everything the model read or wrote, cache included. */
export const allTokens = (l: SpendLine) =>
  l.inputTokens + l.outputTokens + l.cacheReadTokens + l.cacheCreationTokens;

/**
 * The accountant's books (ADR-0015), inside Marcos's inspector: what the AI agents of both
 * floors spent, read from the runner. Dollars are Claude Code's API-price estimate.
 */
export function AccountantBooks() {
  const conn = useRunnerStore();
  const connected = conn.status === 'connected' || conn.status === 'syncing';
  // A saved connection reads the books the first time the card opens.
  useEffect(() => {
    if (useRunnerStore.getState().status === 'connected' && !useRunnerStore.getState().ledger) {
      void refreshLedger();
    }
  }, []);

  return (
    <section data-testid="books" className={card}>
      <div className="flex items-center justify-between">
        <h4 className={title}>Gastos dos agentes</h4>
        {connected && (
          <span className="flex gap-1">
            {LEDGER_PERIODS.map((d) => (
              <button
                key={d}
                type="button"
                data-testid={`books-period-${d}`}
                className={d === conn.days ? `${btn} bg-accent text-night` : btn}
                onClick={() => void refreshLedger(d)}
              >
                {d} d
              </button>
            ))}
          </span>
        )}
      </div>
      {connected && (
        <button
          type="button"
          data-testid="finance-open"
          className={`${btnPrimary} mt-2 w-full`}
          onClick={() => useUiStore.getState().openModal({ kind: 'finance' })}
        >
          Abrir Financeiro
        </button>
      )}
      {!connected && <ConnectForm busy={conn.status === 'connecting'} />}
      {conn.error && (
        <p data-testid="books-error" className="mt-2 text-[11px] text-warn">
          {conn.error}
        </p>
      )}
      {connected && conn.ledger && <Books ledger={conn.ledger} />}
      {connected && !conn.ledger && <p className="mt-2 text-xs text-ink-soft">Lendo os livros…</p>}
      {(connected || conn.status === 'error') && conn.url && (
        <div className="mt-3 flex items-center justify-between gap-2 text-[10px] text-ink-soft">
          <span className="truncate font-mono">{conn.url}</span>
          <span className="flex shrink-0 gap-1">
            <button
              type="button"
              data-testid="books-refresh"
              className={btn}
              onClick={() => void refreshLedger()}
            >
              Atualizar
            </button>
            <button
              type="button"
              data-testid="books-disconnect"
              className={btn}
              onClick={disconnectRunner}
            >
              Desconectar
            </button>
          </span>
        </div>
      )}
    </section>
  );
}

function ConnectForm({ busy }: { busy: boolean }) {
  const [url, setUrl] = useState(DEFAULT_RUNNER_URL);
  const [token, setToken] = useState('');
  return (
    <form
      data-testid="books-connect"
      className="mt-2 space-y-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        void connectRunner(url, token).then((ok) => ok && setToken(''));
      }}
    >
      <p className="text-[11px] leading-relaxed text-ink-soft">
        Conecte o runner dos agentes para o Marcos ler o que eles gastaram nos dois andares.
      </p>
      <input
        data-testid="books-url"
        className={input}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Endereço do runner"
        aria-label="Endereço do runner"
      />
      <input
        data-testid="books-token"
        className={input}
        type="password"
        autoComplete="off"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="RUNNER_API_TOKEN"
        aria-label="Token do runner"
      />
      <button
        type="submit"
        data-testid="books-connect-submit"
        className={btnPrimary}
        disabled={busy}
      >
        {busy ? 'Conectando…' : 'Conectar'}
      </button>
      <p className="text-[10px] leading-relaxed text-ink-soft">
        O token fica só neste navegador (cofre do 1º andar). O runner guarda os tokens do Claude e
        do GitHub; eles nunca vêm para cá.
      </p>
    </form>
  );
}

export function Books({ ledger }: { ledger: Ledger }) {
  const t = ledger.totals;
  const maxDay = Math.max(...ledger.byDay.map((d) => allTokens(d)), 1);
  return (
    <div data-testid="books-ledger" className="mt-2 space-y-3 text-xs">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Execuções" value={String(t.runs)} testId="books-runs" />
        <Stat label="Tokens" value={tokens(allTokens(t))} testId="books-tokens" />
        <Stat label="US$ estimado" value={usd(t.costUsd)} testId="books-cost" />
      </div>
      <p className="text-[10px] leading-relaxed text-ink-soft">
        Entrada {tokens(t.inputTokens)} · saída {tokens(t.outputTokens)} · cache lido{' '}
        {tokens(t.cacheReadTokens)} · cache gravado {tokens(t.cacheCreationTokens)}
        {t.runsWithoutUsage > 0 && ` · ${t.runsWithoutUsage} execução(ões) sem dados`}
      </p>

      <div>
        <h5 className={title}>Por andar</h5>
        <ul className="mt-1 space-y-1">
          {(['floor.1', 'floor.2'] as const).map((f) => {
            const line = ledger.byFloor.find((l) => l.floorId === f);
            return (
              <li key={f} data-testid={`books-floor-${f}`} className="flex justify-between gap-2">
                <span>{floorName(f)}</span>
                <span className="font-mono">
                  {line ? `${tokens(allTokens(line))} · ${usd(line.costUsd)}` : '—'}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h5 className={title}>Por agente</h5>
        {ledger.byAgent.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nenhum agente trabalhou nesse período.</p>
        ) : (
          <ul data-testid="books-agents" className="mt-1 space-y-1">
            {ledger.byAgent.slice(0, 8).map((a) => (
              <li key={a.employeeId} className="flex justify-between gap-2">
                <span className="truncate">
                  {a.agentName}{' '}
                  <span className="text-ink-soft">
                    · {a.runs}× · {floorName(a.floorId).split(' · ')[0]}
                  </span>
                </span>
                <span className="shrink-0 font-mono">{usd(a.costUsd)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {ledger.byDay.length > 0 && (
        <div>
          <h5 className={title}>Por dia (tokens)</h5>
          <div data-testid="books-days" className="mt-1 flex h-14 items-end gap-0.5">
            {ledger.byDay.map((d) => (
              <span
                key={d.day}
                title={`${d.day}: ${tokens(allTokens(d))} tokens · ${usd(d.costUsd)}`}
                className="min-w-1 flex-1 rounded-t bg-accent/70"
                style={{ height: `${Math.max(6, (allTokens(d) / maxDay) * 100)}%` }}
              />
            ))}
          </div>
        </div>
      )}

      {ledger.byModel.length > 0 && (
        <div>
          <h5 className={title}>Por modelo</h5>
          <ul className="mt-1 space-y-1">
            {ledger.byModel.map((m) => (
              <li key={m.model} className="flex justify-between gap-2">
                <span className="truncate font-mono">{m.model}</span>
                <span className="shrink-0 font-mono">
                  {tokens(allTokens(m))} · {usd(m.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-ink-soft">
        US$ estimado a preço de API, calculado pelo Claude Code. A assinatura não cobra por token: o
        limite dela é por janela de uso.
      </p>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-lg border border-line px-2 py-1.5">
      <div className="text-[10px] text-ink-soft">{label}</div>
      <div data-testid={testId} className="font-mono text-sm font-semibold">
        {value}
      </div>
    </div>
  );
}
