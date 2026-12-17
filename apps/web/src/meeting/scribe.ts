/**
 * ElevenLabs realtime speech-to-text from the browser (ADR-0019). The runner gives a
 * single-use token; audio goes straight to ElevenLabs over a WebSocket, one per track.
 */

export interface SttTicket {
  token: string;
  url: string;
  modelId: string;
}

export type ScribeEvent =
  | { kind: 'partial'; text: string }
  | { kind: 'committed'; text: string }
  | { kind: 'error'; message: string; fatal: boolean }
  | { kind: 'other' };

const FATAL = new Set([
  'auth_error',
  'quota_exceeded',
  'unaccepted_terms',
  'invalid_request',
  'resource_exhausted',
]);

const ERROR_TEXT: Record<string, string> = {
  auth_error: 'o ElevenLabs recusou o token',
  quota_exceeded: 'acabou a cota do ElevenLabs',
  unaccepted_terms: 'aceite os termos de transcrição no site do ElevenLabs',
  invalid_request: 'o ElevenLabs recusou o pedido',
};

export function scribeUrl(ticket: SttTicket, opts: { diarize: boolean }): string {
  const params = new URLSearchParams({
    model_id: ticket.modelId,
    token: ticket.token,
    audio_format: 'pcm_16000',
    language_code: 'pt',
    commit_strategy: 'vad',
    vad_silence_threshold_secs: '0.6',
  });
  if (opts.diarize) params.set('diarize', 'true');
  return `${ticket.url}?${params}`;
}

export function parseScribe(raw: unknown): ScribeEvent {
  if (typeof raw !== 'string') return { kind: 'other' };
  let msg: { message_type?: unknown; text?: unknown; error?: unknown };
  try {
    msg = JSON.parse(raw) as typeof msg;
  } catch {
    return { kind: 'other' };
  }
  const type = typeof msg.message_type === 'string' ? msg.message_type : '';
  const text = typeof msg.text === 'string' ? msg.text : '';
  if (type === 'partial_transcript') return { kind: 'partial', text };
  if (type === 'committed_transcript' || type === 'committed_transcript_with_timestamps') {
    return { kind: 'committed', text };
  }
  if (FATAL.has(type) || type.endsWith('error') || msg.error) {
    return {
      kind: 'error',
      message: ERROR_TEXT[type] ?? (typeof msg.error === 'string' ? msg.error : type || 'erro'),
      fatal: FATAL.has(type),
    };
  }
  return { kind: 'other' };
}

/** PCM16 little-endian samples → base64, as ElevenLabs expects in `audio_base_64`. */
export function pcmToBase64(blocks: Int16Array[]): string {
  let total = 0;
  for (const b of blocks) total += b.length;
  const bytes = new Uint8Array(total * 2);
  let o = 0;
  for (const b of blocks) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < b.length; i++) {
      const s = view.getInt16(i * 2, true);
      bytes[o++] = s & 0xff;
      bytes[o++] = (s >> 8) & 0xff;
    }
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export interface ScribeCallbacks {
  onPartial: (text: string) => void;
  onCommitted: (text: string) => void;
  onError: (message: string, fatal: boolean) => void;
}

/** One track's connection. Batches ~250 ms of audio; forces a commit after long speech. */
export class ScribeStream {
  private ws: WebSocket | null = null;
  private pending: Int16Array[] = [];
  private pendingSamples = 0;
  private partialSince: number | null = null;
  private closed = false;
  private retries = 0;
  private readonly ticket: () => Promise<SttTicket>;
  private readonly diarize: boolean;
  private readonly cb: ScribeCallbacks;

  constructor(ticket: () => Promise<SttTicket>, diarize: boolean, cb: ScribeCallbacks) {
    this.ticket = ticket;
    this.diarize = diarize;
    this.cb = cb;
  }

  async open(): Promise<void> {
    const ticket = await this.ticket();
    if (this.closed) return;
    const ws = new WebSocket(scribeUrl(ticket, { diarize: this.diarize }));
    this.ws = ws;
    ws.onmessage = (ev) => {
      const e = parseScribe(ev.data);
      if (e.kind === 'partial') {
        this.partialSince ??= Date.now();
        if (!e.text) this.partialSince = null;
        this.cb.onPartial(e.text);
      } else if (e.kind === 'committed') {
        this.partialSince = null;
        this.retries = 0;
        if (e.text.trim()) this.cb.onCommitted(e.text);
        this.cb.onPartial('');
      } else if (e.kind === 'error') {
        this.cb.onError(e.message, e.fatal);
        if (e.fatal) this.close();
      }
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      // Tokens are single-use: reconnect with a fresh one, a few times.
      if (this.retries >= 3) {
        this.cb.onError('a transcrição caiu e não voltou', true);
        return;
      }
      this.retries++;
      setTimeout(() => void this.open().catch((err) => this.fail(err)), 1000 * this.retries);
    };
  }

  private fail(err: unknown) {
    this.cb.onError(err instanceof Error ? err.message : 'falha na transcrição', true);
  }

  /** ~100 ms of 16 kHz PCM from the worklet. */
  push(block: Int16Array): void {
    this.pending.push(block);
    this.pendingSamples += block.length;
    if (this.pendingSamples < 4000) return; // 250 ms
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      // Keep at most ~10 s while (re)connecting.
      while (this.pendingSamples > 160_000)
        this.pendingSamples -= this.pending.shift()?.length ?? 0;
      return;
    }
    // Long monologues still become lines every ~20 s.
    const commit = this.partialSince !== null && Date.now() - this.partialSince > 20_000;
    if (commit) this.partialSince = null;
    ws.send(
      JSON.stringify({
        message_type: 'input_audio_chunk',
        audio_base_64: pcmToBase64(this.pending),
        commit,
        sample_rate: 16000,
      }),
    );
    this.pending = [];
    this.pendingSamples = 0;
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
    this.ws = null;
  }
}
