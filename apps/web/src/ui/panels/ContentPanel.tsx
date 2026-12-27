import { useEffect } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  CYCLE_STATUS_LABEL,
  cycleTitle,
  loadContent,
  openCycle,
  useContentStore,
  WORKING,
} from '../../runner/content-store.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import { btnPrimary, SectionTitle } from '../shared/ui.tsx';

/** Keeps the studio fresh while something on screen shows it. */
export function useContentPolling(): void {
  const connected = useRunnerStore((s) => s.url !== null);
  const working = useContentStore((s) => {
    const open = openCycle(s.view);
    return open !== null && (open.status === 'UPLOADING' || WORKING.includes(open.status));
  });
  useEffect(() => {
    if (!connected) return;
    void loadContent();
    const t = setInterval(() => void loadContent(), working ? 3000 : 15_000);
    return () => clearInterval(t);
  }, [connected, working]);
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** 3rd floor (ADR-0025): the channel's video at a glance; the studio window has the rest. */
export function ContentPanel() {
  const connected = useRunnerStore((s) => s.url !== null);
  const view = useContentStore((s) => s.view);
  const error = useContentStore((s) => s.error);
  useContentPolling();
  const open = openCycle(view);
  const done = open?.steps.filter((s) => s.status === 'DONE').length ?? 0;

  return (
    <section data-testid="content-panel" className="mt-4 border-t border-line pt-3 text-xs">
      <SectionTitle>Vídeo do canal</SectionTitle>
      {!connected ? (
        <p data-testid="content-offline" className="text-ink-soft">
          Conecte o runner na Contabilidade (Marcos, 1º andar) para o estúdio funcionar.
        </p>
      ) : (
        <>
          {error && <p className="mb-2 text-warn">{error}</p>}
          {open ? (
            <div className="rounded-xl border border-line px-3 py-2">
              <p className="font-semibold">{cycleTitle(open)}</p>
              <p className="text-ink-soft">
                {CYCLE_STATUS_LABEL[open.status]} · {done} de {open.steps.length} etapas
                {open.demo && ' · ensaio'}
              </p>
            </div>
          ) : (
            <p className="text-ink-soft">
              Nenhum vídeo em andamento.
              {view?.settings.nextAt && ` Próxima produção: ${when(view.settings.nextAt)}.`}
            </p>
          )}
          <button
            type="button"
            data-testid="content-open"
            className={`${btnPrimary} mt-3 w-full py-2`}
            onClick={() => useUiStore.getState().openModal({ kind: 'studio' })}
          >
            {open?.status === 'AWAITING_APPROVAL' ? 'Assistir e decidir' : 'Abrir Estúdio'}
          </button>
        </>
      )}
    </section>
  );
}
