import type { ConversationProfile } from './profiles.ts';
import { speakable } from './speakable.ts';

/**
 * The voice of the calls (ADR-0020): ElevenLabs text-to-speech, called by the runner so the
 * API key never reaches the browser. Nothing is stored: text in, MP3 out. Default model:
 * Eleven v4 Turbo (expressive, real time). If the account cannot use it, the call falls back to
 * Flash v2.5 once and stays there. The text is rewritten for the ear first (`speakable`).
 */
export const TTS_MODEL = 'eleven_v4_turbo';
export const FALLBACK_TTS_MODEL = 'eleven_flash_v2_5';
/** 32 kbps is plenty for a voice and halves what a slow link has to carry. */
export const TTS_FORMAT = 'mp3_44100_32';
export const MAX_SPEECH_TEXT = 1500;

export class SpeechError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export class ElevenLabsSpeech {
  private readonly apiKey: string | null;
  private readonly apiUrl: string;
  private readonly voices: Readonly<Record<string, string>>;
  private model: string;

  constructor(
    apiKey: string | null,
    apiUrl = 'https://api.elevenlabs.io',
    voices: Readonly<Record<string, string>> = {},
    model = TTS_MODEL,
  ) {
    this.apiKey = apiKey;
    this.apiUrl = apiUrl.replace(/\/+$/, '');
    this.voices = voices;
    this.model = model;
  }

  get modelId(): string {
    return this.model;
  }

  get configured(): boolean {
    return this.apiKey !== null;
  }

  voiceOf(profile: ConversationProfile): string {
    return this.voices[profile.id] ?? profile.voiceId;
  }

  async synthesize(
    profile: ConversationProfile,
    text: string,
    signal?: AbortSignal,
  ): Promise<Buffer> {
    const res = await this.open(profile, text, false, signal);
    return Buffer.from(await res.arrayBuffer());
  }

  /**
   * The same voice as it is generated (ElevenLabs `/stream`): the call starts playing after the
   * first chunk instead of waiting for the whole MP3. Errors are raised before any byte flows.
   */
  async stream(
    profile: ConversationProfile,
    text: string,
    signal?: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>> {
    const res = await this.open(profile, text, true, signal);
    if (!res.body) throw new SpeechError('o ElevenLabs não mandou áudio', 502);
    return res.body;
  }

  /** Asks ElevenLabs for the audio; returns an OK response or throws a `SpeechError`. */
  private async open(
    profile: ConversationProfile,
    text: string,
    streaming: boolean,
    signal?: AbortSignal,
  ): Promise<Response> {
    if (!this.apiKey) throw new SpeechError('ELEVENLABS_API_KEY não configurada no runner', 503);
    const url = `${this.apiUrl}/v1/text-to-speech/${encodeURIComponent(this.voiceOf(profile))}${streaming ? '/stream' : ''}?output_format=${TTS_FORMAT}`;
    const spoken = speakable(text);
    const post = (model: string) =>
      fetch(url, {
        method: 'POST',
        headers: { 'xi-api-key': this.apiKey as string, 'content-type': 'application/json' },
        body: JSON.stringify({ text: spoken, model_id: model, language_code: 'pt' }),
        ...(signal ? { signal } : {}),
      });
    let res: Response;
    try {
      res = await post(this.model);
      // The account or plan does not have this model: fall back to Flash and keep it.
      if ((res.status === 400 || res.status === 422) && this.model !== FALLBACK_TTS_MODEL) {
        const detail = await res.text().catch(() => '');
        if (/model/i.test(detail)) {
          console.warn(`[runner] voz: modelo ${this.model} recusado; usando ${FALLBACK_TTS_MODEL}`);
          this.model = FALLBACK_TTS_MODEL;
          res = await post(this.model);
        } else {
          res = new Response(detail, { status: res.status });
        }
      }
    } catch {
      if (signal?.aborted) throw new SpeechError('cancelado', 499);
      throw new SpeechError('não consegui falar com o ElevenLabs', 502);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (/quota|credit|limit/i.test(detail) || res.status === 402 || res.status === 429) {
        throw new SpeechError('o ElevenLabs recusou: sem créditos ou limite atingido', 402);
      }
      if (res.status === 401 || res.status === 403) {
        throw new SpeechError('o ElevenLabs recusou a chave (ELEVENLABS_API_KEY)', 502);
      }
      if (res.status === 404) throw new SpeechError('voz do ElevenLabs não encontrada', 502);
      throw new SpeechError(`o ElevenLabs respondeu ${res.status}`, 502);
    }
    return res;
  }
}
