import { useCallback, useEffect, useRef, useState } from 'react';
import { type ChannelReport, type Publishing, readChannel } from '../../runner/content-api.ts';
import { contentError } from '../../runner/content-store.ts';
import { runnerAuth } from '../../runner/runner-store.ts';
import { when } from '../panels/ContentPanel.tsx';
import { btn, SectionTitle } from '../shared/ui.tsx';

const n = (v: number) => v.toLocaleString('pt-BR');
const PRIVACY: Record<string, string> = {
  public: 'Público',
  private: 'Privado',
  unlisted: 'Não listado',
};

const VIDEO_ID = /^[A-Za-z0-9_-]{1,40}$/;

export interface Channel {
  report: ChannelReport | null;
  error: string | null;
  busy: boolean;
  load: (refresh: boolean) => Promise<void>;
}

/** Reads the channel once per opening, and again when a video of ours is missing from it. */
export function useChannel(connected: boolean, sentIds: readonly string[]): Channel {
  const [report, setReport] = useState<ChannelReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chased = useRef(new Set<string>());
  const load = useCallback(async (refresh: boolean) => {
    const auth = runnerAuth();
    if (!auth) return;
    setBusy(true);
    try {
      setReport(await readChannel(auth.url, auth.token, refresh));
      setError(null);
    } catch (e) {
      setError(contentError(e));
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    if (connected) void load(false);
    else setReport(null);
  }, [connected, load]);
  const missing = report
    ? sentIds.find((id) => !report.videos.some((v) => v.id === id) && !chased.current.has(id))
    : undefined;
  useEffect(() => {
    if (!missing) return;
    chased.current.add(missing);
    void load(true);
  }, [missing, load]);
  return { report, error, busy, load };
}

/** The channel at a glance, on top of every tab: no need to open YouTube. */
export function ChannelSummary({ channel, onOpen }: { channel: Channel; onOpen: () => void }) {
  const { report, error } = channel;
  if (!report) {
    return (
      <p className="mb-3 text-xs text-ink-soft">
        {error ? `Não li o canal: ${error}` : 'Lendo o canal…'}
      </p>
    );
  }
  const latest = report.videos[0];
  return (
    <section
      data-testid="channel-summary"
      className="mb-3 flex flex-wrap items-stretch gap-2 text-xs"
    >
      {(
        [
          ['Inscritos', report.subscribers],
          ['Vídeos', report.videoCount],
          ['Visualizações', report.views],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="rounded-xl border border-line bg-paper-2/40 px-4 py-2">
          <div className="text-lg leading-tight font-bold">{n(value)}</div>
          <div className="text-ink-soft">{label}</div>
        </div>
      ))}
      {latest && (
        <button
          type="button"
          data-testid="channel-latest"
          onClick={onOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border border-line bg-paper-2/40 px-3 py-1.5 text-left hover:border-accent"
        >
          <Thumb src={latest.thumbnail} className="h-14" />
          <span className="min-w-0">
            <span className="block text-ink-soft">Último vídeo no canal</span>
            <b className="line-clamp-2">{latest.title}</b>
            <span className="text-ink-soft">{n(latest.views)} visualizações</span>
          </span>
        </button>
      )}
    </section>
  );
}

/** YouTube serves a Short's picture inside a wide frame: the crop leaves only the Short. */
function Thumb({ src, className }: { src: string | null | undefined; className: string }) {
  const [broken, setBroken] = useState(false);
  const box = `aspect-[9/16] shrink-0 rounded-md border border-line ${className}`;
  if (!src || broken) return <span aria-hidden className={`${box} bg-paper-2`} />;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`${box} object-cover`}
    />
  );
}

/** Every video with its picture and numbers: the same ones the team reads to choose a subject. */
export function ChannelTab({ publishing, channel }: { publishing: Publishing; channel: Channel }) {
  const { report, error, busy, load } = channel;
  if (!publishing.connected) {
    return (
      <p data-testid="channel-offline" className="text-xs text-ink-soft">
        Conecte o YouTube em Conexões (ícone de tomada, no topo) para ver os vídeos e os números do
        canal aqui.
      </p>
    );
  }
  return (
    <section data-testid="channel-tab" className="text-xs">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="text-base font-bold">{publishing.channel?.title}</h3>
        {report && <span className="text-ink-soft">lido {when(report.checkedAt)}</span>}
        <button type="button" className={btn} disabled={busy} onClick={() => void load(true)}>
          {busy ? 'Lendo…' : 'Atualizar'}
        </button>
      </div>
      {error && <p className="mb-2 text-warn">{error}</p>}
      {report?.analyticsError && (
        <p className="mb-2 text-warn">Sem o tempo assistido: {report.analyticsError}.</p>
      )}
      {report?.lessons && report.lessons.length > 0 && (
        <div
          data-testid="channel-lessons"
          className="mb-3 rounded-xl border border-line bg-paper-2/40 p-3"
        >
          <SectionTitle>O que os números mostram</SectionTitle>
          <ul className="list-disc space-y-0.5 pl-4">
            {report.lessons.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {report?.videos.map((v) => (
          <li
            key={v.id}
            data-testid="channel-video"
            className="flex gap-3 rounded-xl border border-line bg-paper-2/40 p-2"
          >
            <Thumb src={v.thumbnail} className="h-32" />
            <div className="flex min-w-0 flex-col gap-1">
              <b className="line-clamp-3">{v.title}</b>
              <span className="text-ink-soft">
                {v.publishAt ? `Sai em ${when(v.publishAt)}` : (PRIVACY[v.privacy] ?? v.privacy)}
                {!v.publishAt && v.publishedAt && ` · ${when(v.publishedAt)}`}
              </span>
              <span>
                <b>{n(v.views)}</b> visualizações · {n(v.likes)} curtidas · {n(v.comments)}{' '}
                comentários
              </span>
              <span className="text-ink-soft">
                {v.watchedPercent === null
                  ? 'Tempo assistido: ainda sem dado'
                  : `${Math.round(v.watchedPercent)}% assistido`}
                {v.subscribers !== null && ` · +${v.subscribers} inscritos`}
              </span>
              {VIDEO_ID.test(v.id) && (
                <a
                  href={`https://www.youtube.com/watch?v=${v.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-auto text-accent hover:underline"
                >
                  Assistir
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {report?.videos.length === 0 && <p className="text-ink-soft">Nenhum vídeo no canal ainda.</p>}
      <p className="mt-3 text-ink-soft">
        A equipe usa estes números e conclusões, e os Shorts de programação mais vistos no Brasil no
        último mês, para escolher a pauta.
      </p>
    </section>
  );
}
