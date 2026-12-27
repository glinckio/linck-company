import { useState } from 'react';
import {
  type ContentCycle,
  type CycleAction,
  type ReleaseWindow,
  readRelease,
} from '../../runner/content-api.ts';
import { actOnVideo, contentError, useContentStore } from '../../runner/content-store.ts';
import { runnerAuth } from '../../runner/runner-store.ts';
import { when } from '../panels/ContentPanel.tsx';
import { btn, btnPrimary, input, SectionTitle } from '../shared/ui.tsx';

const PRIVACY: Record<string, string> = {
  private: 'privado',
  public: 'público',
  unlisted: 'não listado',
};
const YES: Record<Way, string> = {
  scheduled: 'Sim, marcar',
  public: 'Sim, publicar agora',
  private: 'Sim, enviar privado',
};
const VIDEO_ID = /^[A-Za-z0-9_-]{1,40}$/;

type Way = 'scheduled' | 'public' | 'private';

/** The field speaks São Paulo time (UTC-3, no daylight saving), wherever the browser is. */
const toField = (iso: string) =>
  new Date(iso)
    .toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' })
    .slice(0, 16)
    .replace(' ', 'T');
const fromField = (local: string) => {
  const at = new Date(`${local}:00-03:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
};

/** From the approved version to YouTube: the director says who may watch, and confirms it. */
export function UploadBox({ cycle }: { cycle: ContentCycle }) {
  const yt = useContentStore((s) => s.view?.publishing);
  const [asking, setAsking] = useState<Way | null>(null);
  const [release, setRelease] = useState<ReleaseWindow | null>(null);
  const [at, setAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (cycle.demo || !['APPROVED', 'UPLOADING', 'UPLOADED'].includes(cycle.status)) return null;
  const { upload } = cycle;
  const act = async (action: CycleAction) => {
    setBusy(true);
    setError(await actOnVideo(cycle.id, action));
    setBusy(false);
    setAsking(null);
  };
  const ask = (way: Way) => {
    setAsking(way);
    setError(null);
    setRelease(null);
    const auth = runnerAuth();
    if (way === 'private' || !auth) return;
    readRelease(auth.url, auth.token)
      .then((r) => {
        setRelease(r);
        setAt(toField(r.suggestedAt));
      })
      .catch((e: unknown) => setError(contentError(e)));
  };
  const blocked = asking === 'public' && release?.now === false;
  const send = () => {
    const hash = cycle.approval?.hash;
    if (!hash || !asking) return;
    const publishAt = asking === 'scheduled' ? fromField(at) : null;
    void act({
      ...{ action: 'publish', hash, visibility: asking === 'public' ? 'public' : 'private' },
      ...(publishAt && { publishAt }),
    });
  };
  const problem = error ?? (upload?.error ? `Não terminou: ${upload.error}.` : null);
  const id = upload?.videoId && VIDEO_ID.test(upload.videoId) ? upload.videoId : null;

  return (
    <section
      data-testid="studio-upload"
      className="rounded-xl border border-line bg-paper-2/40 p-3 text-xs"
    >
      <SectionTitle>YouTube</SectionTitle>
      {problem && (
        <p data-testid="studio-upload-error" className="mb-2 text-warn">
          {problem}
        </p>
      )}
      {cycle.status === 'UPLOADING' && (
        <p className="animate-pulse text-accent">Enviando ao canal {upload?.channelTitle}…</p>
      )}
      {cycle.status === 'APPROVED' &&
        (!yt?.connected ? (
          <p data-testid="studio-upload-offline" className="text-ink-soft">
            O canal ainda não está conectado. Abra Conexões (ícone de tomada, no topo) no 3º andar.
          </p>
        ) : asking ? (
          <div className="space-y-2">
            <p data-testid="studio-upload-confirm">
              Enviar <b>“{cycle.video?.title}”</b> (versão {cycle.video?.version}) ao canal{' '}
              <b>{yt.channel?.title}</b>
              {asking === 'private' && (
                <>
                  , como <b>privado</b>? Só você vai ver.
                </>
              )}
              {asking === 'public' && (
                <>
                  , como <b>público</b>? Qualquer pessoa vai poder assistir assim que ele chegar.
                </>
              )}
              {asking === 'scheduled' && (
                <>
                  {' '}
                  e deixar o YouTube <b>publicar sozinho</b> nesta hora? Até lá só você vê.
                </>
              )}{' '}
              Ele será marcado como não feito para crianças.
            </p>
            {asking === 'scheduled' && (
              <label className="block max-w-60">
                <span className="text-ink-soft">Dia e hora (São Paulo)</span>
                <input
                  data-testid="studio-upload-at"
                  type="datetime-local"
                  className={input}
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                />
              </label>
            )}
            {asking !== 'private' && !release && !error && (
              <p className="text-ink-soft">Conferindo as publicações do canal…</p>
            )}
            {blocked && release?.blockedBy && (
              <p data-testid="studio-upload-too-close" className="text-warn">
                Ainda não: há outra publicação em {when(release.blockedBy)}, e o mínimo são 2 dias
                entre vídeos. Marque para {when(release.suggestedAt)} ou depois.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="studio-upload-yes"
                className={btnPrimary}
                disabled={
                  busy ||
                  !cycle.approval ||
                  (asking !== 'private' && !release) ||
                  blocked ||
                  (asking === 'scheduled' && !fromField(at))
                }
                onClick={send}
              >
                {YES[asking]}
              </button>
              <button type="button" className={btn} onClick={() => setAsking(null)}>
                Agora não
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="studio-upload-schedule"
              className={btnPrimary}
              onClick={() => ask('scheduled')}
            >
              Marcar publicação
            </button>
            <button
              type="button"
              data-testid="studio-upload-public"
              className={btn}
              onClick={() => ask('public')}
            >
              Publicar agora
            </button>
            <button
              type="button"
              data-testid="studio-upload-send"
              className={btn}
              onClick={() => ask('private')}
            >
              Enviar como privado
            </button>
          </div>
        ))}
      {cycle.status === 'UPLOADED' && upload && (
        <>
          <p data-testid="studio-uploaded">
            Está no canal {upload.channelTitle} como{' '}
            <b>{PRIVACY[upload.privacy ?? ''] ?? upload.privacy}</b>
            {upload.uploadedAt && `, desde ${when(upload.uploadedAt)}`}.
            {upload.publishAt && ` Publicação marcada para ${when(upload.publishAt)}.`}
          </p>
          <p className="mt-1 text-ink-soft">
            {upload.processing === 'succeeded'
              ? upload.thumbnail === 'DONE'
                ? 'Processado, com a thumbnail.'
                : upload.thumbnail === 'FAILED'
                  ? `Processado. A thumbnail não entrou: ${upload.thumbnailError}.`
                  : 'Processado. Colocando a thumbnail…'
              : 'O YouTube ainda está processando o vídeo.'}
          </p>
          <p className="mt-1 text-ink-soft">
            {upload.privacy === 'public'
              ? 'A empresa conclui o vídeo sozinha quando a thumbnail entrar.'
              : upload.publishAt
                ? 'Quando a thumbnail entrar, a vaga fica livre para o próximo vídeo.'
                : 'Para publicar, mude a visibilidade no YouTube Studio. A empresa percebe em até 10 min e conclui o vídeo.'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {id && (
              <a
                data-testid="studio-upload-link"
                href={`https://studio.youtube.com/video/${id}/edit`}
                target="_blank"
                rel="noreferrer"
                className={btnPrimary}
              >
                Abrir no YouTube Studio
              </a>
            )}
            <button
              type="button"
              data-testid="studio-upload-finish"
              className={btn}
              disabled={busy}
              title="Libera a vaga para o próximo vídeo. Não muda nada no YouTube."
              onClick={() => void act({ action: 'finish' })}
            >
              Encerrar e deixar como está
            </button>
          </div>
        </>
      )}
    </section>
  );
}
