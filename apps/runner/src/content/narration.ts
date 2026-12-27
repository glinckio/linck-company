import { createHash } from 'node:crypto';

/** Narration timing, in seconds. The studio's `Word`. */
export interface Word {
  text: string;
  start: number;
  end: number;
}

export const wordsOf = (narration: string) => narration.trim().split(/\s+/);

/** One clean line: what is sent to the voice is exactly what the captions show. */
export const cleanNarration = (raw: string) => raw.replace(/\s+/g, ' ').trim();

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Plausible timings before the voice exists, by length and punctuation (pt-BR, brisk). */
export function estimateWords(narration: string): Word[] {
  let t = 0;
  return wordsOf(narration).map((text) => {
    const letters = text.replace(/[^\p{L}\p{N}]/gu, '').length;
    const start = t;
    const end = start + 0.13 + letters * 0.052;
    t = end + (/[.?!:]$/.test(text) ? 0.38 : /[,;]$/.test(text) ? 0.18 : 0.03);
    return { text, start: round(start), end: round(end) };
  });
}

interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Character timings from ElevenLabs into words. Null when they do not match the text. */
export function alignWords(narration: string, a: Alignment | null | undefined): Word[] | null {
  if (!a || !Array.isArray(a.characters)) return null;
  const { characters: ch, character_start_times_seconds: s, character_end_times_seconds: e } = a;
  if (ch.length !== s?.length || ch.length !== e?.length) return null;
  if (cleanNarration(ch.join('')) !== cleanNarration(narration)) return null;
  const words: Word[] = [];
  let open: Word | null = null;
  ch.forEach((c, i) => {
    if (/^\s*$/.test(c)) {
      open = null;
      return;
    }
    if (!open) {
      open = { text: '', start: s[i] as number, end: 0 };
      words.push(open);
    }
    open.text += c;
    open.end = e[i] as number;
  });
  let last = 0;
  for (const w of words) {
    if (!Number.isFinite(w.start) || !Number.isFinite(w.end)) return null;
    // Rounding upstream may step back a hair; the studio requires words in order.
    w.start = round(Math.max(w.start, last));
    w.end = round(Math.max(w.end, w.start));
    last = w.start;
  }
  return words;
}

export interface Narration {
  words: Word[];
  /** MP3, or null for a silent draft. */
  audio: Buffer | null;
  /** Credits ElevenLabs charged (`character-cost`). */
  credits: number;
}

/** Turns the approved text into voice and timings. */
export interface Narrator {
  /** Null when ready; otherwise what is missing (pt-BR). */
  unavailable(): string | null;
  /** Characters that will be paid for. */
  cost(narration: string): number;
  /** Changes when the same text would sound different (part of the cache key). */
  readonly id: string;
  narrate(narration: string, signal: AbortSignal): Promise<Narration>;
}

export const narrationKey = (n: Narrator, text: string) =>
  createHash('sha256')
    .update(JSON.stringify([n.id, text]))
    .digest('hex')
    .slice(0, 16);

export class SilentNarrator implements Narrator {
  readonly id = 'silent';
  unavailable() {
    return null;
  }
  cost() {
    return 0;
  }
  async narrate(narration: string): Promise<Narration> {
    return { words: estimateWords(narration), audio: null, credits: 0 };
  }
}

/** The channel's voice (`ELEVENLABS_VOICE_CHANNEL`), with the real time of each word. */
export class ElevenLabsNarrator implements Narrator {
  private readonly opts: {
    apiKey: string | null;
    apiUrl: string;
    voiceId: string | null;
    model: string;
  };
  constructor(opts: ElevenLabsNarrator['opts']) {
    this.opts = opts;
  }

  get id() {
    return `${this.opts.voiceId}:${this.opts.model}`;
  }

  unavailable(): string | null {
    if (!this.opts.apiKey) return 'falta a chave do ElevenLabs no runner (ELEVENLABS_API_KEY)';
    if (!this.opts.voiceId) return 'falta escolher a voz do canal (ELEVENLABS_VOICE_CHANNEL)';
    return null;
  }

  cost(narration: string) {
    return narration.length;
  }

  async narrate(narration: string, signal: AbortSignal): Promise<Narration> {
    const { apiKey, apiUrl, voiceId, model } = this.opts;
    if (!apiKey || !voiceId) throw new Error(this.unavailable() ?? 'voz indisponível');
    const res = await fetch(
      `${apiUrl}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          text: narration,
          model_id: model,
          // Not supported by the multilingual_v2 models (ElevenLabs docs).
          ...(model.includes('multilingual_v2') ? {} : { language_code: 'pt' }),
        }),
        signal,
      },
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (/quota|credit/i.test(detail) || res.status === 402 || res.status === 429) {
        throw new Error('o ElevenLabs recusou: sem créditos ou limite atingido');
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error('o ElevenLabs recusou a chave ou a voz do canal');
      }
      if (res.status === 404) throw new Error('a voz do canal não existe no ElevenLabs');
      throw new Error(`o ElevenLabs respondeu ${res.status} na narração`);
    }
    const body = (await res.json()) as { audio_base64?: unknown; alignment?: Alignment | null };
    const words = alignWords(narration, body.alignment);
    if (typeof body.audio_base64 !== 'string' || !words) {
      throw new Error(
        `o modelo ${model} não devolveu o tempo das palavras; troque CONTENT_TTS_MODEL`,
      );
    }
    const charged = Number(res.headers.get('character-cost'));
    return {
      words,
      audio: Buffer.from(body.audio_base64, 'base64'),
      // Without the header, the website's rule: one credit per character.
      credits: charged > 0 ? charged : narration.length,
    };
  }
}
