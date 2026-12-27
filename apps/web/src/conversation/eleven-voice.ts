import type { EmployeeConversationProfile, TextToSpeech, TtsHandlers } from './types.ts';

/**
 * The call voice from ElevenLabs (ADR-0020): the runner turns the reply into MP3 with its own
 * key; here it is played and its loudness drives the mouth (Web Audio analyser). When the
 * runner has no key, no credits or is unreachable, the browser voice takes over and the
 * director is told once.
 */
export interface AudioLike {
  src: string;
  play(): Promise<void>;
  pause(): void;
  onplaying: (() => void) | null;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

export interface ElevenVoiceDeps {
  /** Asks the runner for the MP3 of `text`. */
  fetchAudio(text: string, signal: AbortSignal): Promise<Blob>;
  /** Used when ElevenLabs is not available. */
  fallback: TextToSpeech;
  /** Test seams; the browser ones by default. */
  createAudio?: () => AudioLike;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  audioContext?: () => AudioContext | null;
}

/** Root-mean-square loudness of 8-bit time-domain samples, scaled to about 0–1. */
export function loudness(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) {
    const v = (s - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 3);
}

/**
 * Splits a reply into pieces to synthesize one by one: the first sentence alone (so the voice
 * starts fast), the rest in pieces of up to about `max` characters, cut between sentences.
 */
export function speechChunks(text: string, max = 220): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+/);
  const out: string[] = [];
  let cur = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    // The first piece: one sentence, unless it is a tiny one ("Oi, Gabriel.").
    const limit = out.length === 0 ? 40 : max;
    if (cur && cur.length >= limit) {
      out.push(cur);
      cur = s;
    } else if (cur && out.length > 0 && cur.length + s.length + 1 > max) {
      out.push(cur);
      cur = s;
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) out.push(cur);
  return out.length > 0 ? out : [text];
}

export class ElevenLabsTextToSpeech implements TextToSpeech {
  private readonly deps: ElevenVoiceDeps;
  private ctx: AudioContext | null = null;
  private generation = 0;
  private controller: AbortController | null = null;
  private audio: AudioLike | null = null;
  private url: string | null = null;
  private frame: number | null = null;
  private source: AudioNode | null = null;
  /** Set when ElevenLabs cannot be used for the rest of the call (no key, no credits…). */
  private disabled: string | null = null;
  private usingFallback = false;

  constructor(deps: ElevenVoiceDeps) {
    this.deps = deps;
  }

  available(): boolean {
    return true;
  }

  prime(): void {
    if (this.ctx === null) {
      const make =
        this.deps.audioContext ??
        (() => (typeof AudioContext === 'undefined' ? null : new AudioContext()));
      try {
        this.ctx = make();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    this.deps.fallback.prime?.();
  }

  speak(text: string, voice: EmployeeConversationProfile['voice'], h: TtsHandlers): void {
    this.cancel();
    const gen = ++this.generation;
    if (this.disabled) {
      this.speakFallback(text, voice, h);
      return;
    }
    const controller = new AbortController();
    this.controller = controller;
    // Sentence by sentence: the first one plays while the next ones are still being made.
    const chunks = speechChunks(text);
    const audio: Array<Promise<Blob> | undefined> = [];
    const fetchChunk = (i: number) => {
      if (i < chunks.length && !audio[i]) {
        const p = this.deps.fetchAudio(chunks[i] as string, controller.signal);
        p.catch(() => undefined);
        audio[i] = p;
      }
      return audio[i] as Promise<Blob>;
    };
    let started = false;
    const once: TtsHandlers = {
      ...h,
      onStart: () => {
        if (started) return;
        started = true;
        h.onStart();
      },
    };
    const next = (i: number) => {
      fetchChunk(i).then(
        (blob) => {
          if (gen !== this.generation) return;
          fetchChunk(i + 1);
          this.play(gen, blob, {
            ...once,
            onEnd: () => (i + 1 < chunks.length ? next(i + 1) : h.onEnd()),
          });
        },
        (e: unknown) => {
          if (gen !== this.generation || controller.signal.aborted) return;
          // The runner's status (see `fetchSpeech`); 0 = network.
          const raw = (e as { status?: unknown } | null)?.status;
          const status = typeof raw === 'number' ? raw : 0;
          const why = e instanceof Error ? e.message : 'falha';
          // No key, no credits or a refused key: do not try again during this call.
          if ([401, 402, 404, 502, 503].includes(status)) {
            this.disabled = why;
          }
          h.onNotice?.(`Voz do ElevenLabs indisponível (${why}). Usando a voz do navegador.`);
          this.speakFallback(chunks.slice(i).join(' '), voice, once);
        },
      );
    };
    fetchChunk(0);
    fetchChunk(1);
    next(0);
  }

  private speakFallback(
    text: string,
    voice: EmployeeConversationProfile['voice'],
    h: TtsHandlers,
  ): void {
    this.usingFallback = true;
    this.deps.fallback.speak(text, voice, h);
  }

  private play(gen: number, blob: Blob, h: TtsHandlers): void {
    const audio = (this.deps.createAudio ?? (() => new Audio() as unknown as AudioLike))();
    const url = (this.deps.createUrl ?? URL.createObjectURL)(blob);
    this.audio = audio;
    this.url = url;
    audio.src = url;
    const ctx = this.ctx;
    let analyser: AnalyserNode | null = null;
    // Only analyze when the context runs: a suspended context would mute the audio.
    if (
      ctx &&
      ctx.state === 'running' &&
      typeof (ctx as AudioContext).createMediaElementSource === 'function'
    ) {
      try {
        const source = ctx.createMediaElementSource(audio as unknown as HTMLMediaElement);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        this.source = source;
      } catch {
        analyser = null;
      }
    }
    let started = false;
    audio.onplaying = () => {
      if (gen !== this.generation || started) return;
      started = true;
      h.onStart();
      if (analyser && h.onLevel) this.meter(gen, analyser, h.onLevel);
    };
    audio.onended = () => {
      if (gen !== this.generation) return;
      this.release();
      h.onEnd();
    };
    audio.onerror = () => {
      if (gen !== this.generation) return;
      this.release();
      h.onError('Não consegui tocar o áudio do ElevenLabs.');
    };
    audio.play().catch((e: unknown) => {
      if (gen !== this.generation) return;
      this.release();
      const blocked = e instanceof Error && e.name === 'NotAllowedError';
      h.onError(
        blocked
          ? 'O navegador bloqueou o som. Clique em qualquer botão da chamada e tente de novo.'
          : 'Não consegui tocar o áudio do ElevenLabs.',
      );
    });
  }

  private meter(gen: number, analyser: AnalyserNode, onLevel: (level: number) => void): void {
    const data = new Uint8Array(analyser.fftSize);
    const loop = () => {
      if (gen !== this.generation) return;
      analyser.getByteTimeDomainData(data);
      onLevel(loudness(data));
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private release(): void {
    if (this.frame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.frame);
    }
    this.frame = null;
    try {
      this.source?.disconnect();
    } catch {
      // already disconnected
    }
    this.source = null;
    if (this.audio) {
      this.audio.onplaying = null;
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
    }
    this.audio = null;
    if (this.url) (this.deps.revokeUrl ?? URL.revokeObjectURL)(this.url);
    this.url = null;
  }

  cancel(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
    this.release();
    if (this.usingFallback) this.deps.fallback.cancel();
    this.usingFallback = false;
  }

  /** Ends the call: also closes the audio context. */
  dispose(): void {
    this.cancel();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
