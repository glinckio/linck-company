import { useEffect, useState } from 'react';
import {
  loadContent,
  startYouTube,
  stopYouTube,
  useContentStore,
} from '../../runner/content-store.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import { btn, btnPrimary } from '../shared/ui.tsx';

/** The channel's YouTube (ADR-0025, stage 4). The consent happens in Google's own page. */
export function YouTubeCard() {
  const online = useRunnerStore((s) => s.url !== null);
  const loadError = useContentStore((s) => s.error);
  const yt = useContentStore((s) => s.view?.publishing);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const connected = yt?.connected ?? false;

  // The answer arrives at the runner, not here: look for it while the Google tab is open.
  useEffect(() => {
    if (!online) return;
    void loadContent();
    if (!waiting) return;
    const every = setInterval(() => void loadContent(), 2000);
    const enough = setTimeout(() => setWaiting(false), 10 * 60_000);
    return () => {
      clearInterval(every);
      clearTimeout(enough);
    };
  }, [online, waiting]);
  useEffect(() => {
    if (connected || yt?.error) setWaiting(false);
  }, [connected, yt?.error]);

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const e = await work();
    setBusy(false);
    setError(e);
    return e === null;
  };
  const connect = () => {
    // Opened by the click itself, or the browser would block it.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    void run(() => startYouTube(tab)).then(setWaiting);
  };

  const problem = error ?? yt?.error ?? loadError;
  return (
    <section data-testid="youtube-card" className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              connected
                ? 'bg-ok shadow-[0_0_8px] shadow-ok'
                : yt?.error
                  ? 'bg-danger'
                  : 'bg-ink-soft'
            }`}
          />
          <span className="text-sm font-semibold">YouTube</span>
        </div>
        <span data-testid="youtube-status" className="text-[11px] text-ink-soft">
          {connected ? 'Conectado' : waiting ? 'Esperando o Google…' : 'Desconectado'}
        </span>
      </div>
      {problem && (
        <p data-testid="youtube-error" className="mt-1 text-[11px] text-warn">
          {problem}
        </p>
      )}
      {!online ? (
        <p className="mt-2 text-[11px] text-ink-soft">
          Conecte o runner primeiro (Marcos, 1º andar).
        </p>
      ) : yt && !yt.configured ? (
        <p data-testid="youtube-setup" className="mt-2 text-[11px] leading-relaxed text-ink-soft">
          Falta a credencial do Google no runner: <code>YOUTUBE_CLIENT_ID</code> e{' '}
          <code>YOUTUBE_CLIENT_SECRET</code> no <code>.env</code> dele. O passo a passo está em{' '}
          <code>docs/YOUTUBE.md</code>.
        </p>
      ) : connected ? (
        <>
          <p data-testid="youtube-channel" className="mt-1 text-[11px] text-ink-soft">
            Canal <b className="text-ink">{yt?.channel?.title}</b>
            {yt?.channel?.handle && ` · ${yt.channel.handle}`}
            {!yt?.analytics && ' · sem permissão de estatísticas'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {leaving ? (
              <>
                <span>Desligar o canal da empresa?</span>
                <button
                  type="button"
                  data-testid="youtube-disconnect-yes"
                  className={btn}
                  disabled={busy}
                  onClick={() => void run(stopYouTube).then(() => setLeaving(false))}
                >
                  Sim, desconectar
                </button>
                <button type="button" className={btn} onClick={() => setLeaving(false)}>
                  Não
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="youtube-disconnect"
                className={btn}
                onClick={() => setLeaving(true)}
              >
                Desconectar
              </button>
            )}
          </div>
        </>
      ) : (
        <button
          type="button"
          data-testid="youtube-connect"
          className={`${btnPrimary} mt-2`}
          disabled={busy || !yt}
          onClick={connect}
        >
          Conectar YouTube
        </button>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
        A empresa pode ver os vídeos e as estatísticas e enviar vídeos, privados ou públicos, só com
        a sua confirmação. Ela não pode apagar nem editar um vídeo. A chave fica criptografada no
        runner; os agentes não a recebem.
      </p>
    </section>
  );
}
