import type {
  EmployeeConversationProfile,
  SpeechToText,
  SttHandlers,
  SttMode,
  TextToSpeech,
  TtsHandlers,
} from './types.ts';

/**
 * Browser speech (ADR-0020): Web Speech API for listening, SpeechSynthesis for talking.
 * No paid API. Availability, quality and whether audio leaves the device depend on the
 * browser; the call window says so.
 */

// --- Text-to-speech ---------------------------------------------------------------------------

/** Splits a reply into sentences (Chrome cuts long utterances; short ones start sooner). */
export function splitSentences(text: string, max = 220): string[] {
  const parts = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…;:])\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (p.length <= max) {
      out.push(p);
      continue;
    }
    // A very long sentence: cut at commas, then at spaces.
    let rest = p;
    while (rest.length > max) {
      const cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf(' ', max));
      const at = cut > max / 3 ? cut + 1 : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

type VoiceLike = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>;

const FEMALE =
  /francisca|thalita|luciana|maria|fernanda|vit[oó]ria|camila|let[ií]cia|female|feminina/i;
const MALE = /daniel|ant[oô]nio|felipe|ricardo|male|masculina/i;

/** Best voice for a profile: preferred names, then pt-BR, then any pt; local first. */
export function pickVoice<V extends VoiceLike>(
  voices: readonly V[],
  pref: EmployeeConversationProfile['voice'],
): V | null {
  const lang = pref.language.toLowerCase();
  const base = lang.split('-')[0] ?? lang;
  const norm = (v: V) => v.lang.replace('_', '-').toLowerCase();
  const exact = voices.filter((v) => norm(v) === lang);
  const family = voices.filter((v) => norm(v).startsWith(`${base}-`) || norm(v) === base);
  const pool = exact.length ? exact : family;
  if (pool.length === 0) return null;
  for (const name of pref.preferredVoiceNames ?? []) {
    const hit = pool.find((v) => v.name.toLowerCase().includes(name.toLowerCase()));
    if (hit) return hit;
  }
  const score = (v: V) =>
    (v.localService ? 2 : 0) +
    (pref.gender === 'female' && FEMALE.test(v.name) ? 1 : 0) +
    (pref.gender === 'male' && MALE.test(v.name) ? 1 : 0) -
    (pref.gender === 'female' && MALE.test(v.name) ? 1 : 0);
  return [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export class BrowserTextToSpeech implements TextToSpeech {
  private readonly synth: SpeechSynthesis | null;
  private generation = 0;
  private watchdog: ReturnType<typeof setTimeout> | null = null;

  constructor(synth: SpeechSynthesis | null = globalThis.speechSynthesis ?? null) {
    this.synth = synth;
  }

  available(): boolean {
    return this.synth !== null && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  /** Voices load late in Chrome: wait a little for them. */
  private async voices(): Promise<SpeechSynthesisVoice[]> {
    const synth = this.synth;
    if (!synth) return [];
    const now = synth.getVoices();
    if (now.length) return now;
    return new Promise((resolve) => {
      const done = () => {
        synth.removeEventListener('voiceschanged', done);
        clearTimeout(t);
        resolve(synth.getVoices());
      };
      const t = setTimeout(done, 1500);
      synth.addEventListener('voiceschanged', done);
    });
  }

  speak(text: string, pref: EmployeeConversationProfile['voice'], h: TtsHandlers): void {
    this.cancel();
    const gen = ++this.generation;
    const synth = this.synth;
    if (!synth || !this.available()) {
      h.onError('Este navegador não tem síntese de voz.');
      return;
    }
    const fail = (e: unknown) => {
      if (gen !== this.generation) return;
      this.clearWatchdog();
      h.onError(
        e instanceof Error
          ? `A voz do navegador falhou: ${e.message}`
          : 'A voz do navegador falhou.',
      );
    };
    void this.voices().then((voices) => {
      if (gen !== this.generation) return;
      const voice = pickVoice(voices, pref);
      if (!voice) {
        h.onError('Nenhuma voz em português neste dispositivo.');
        return;
      }
      const parts = splitSentences(text);
      if (parts.length === 0) {
        h.onEnd();
        return;
      }
      let started = false;
      let index = 0;
      const next = () => {
        if (gen !== this.generation) return;
        this.clearWatchdog();
        if (index >= parts.length) {
          // Some environments (no audio, blocked autoplay) "finish" without ever speaking.
          if (started) h.onEnd();
          else h.onError('A voz do navegador não tocou (sem saída de áudio ou bloqueada).');
          return;
        }
        const part = parts[index++] as string;
        const u = new SpeechSynthesisUtterance(part);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = pref.rate ?? 1;
        u.pitch = pref.pitch ?? 1;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          next();
        };
        u.onstart = () => {
          if (gen !== this.generation) return;
          if (!started) {
            started = true;
            h.onStart();
          }
          h.onBoundary();
        };
        u.onboundary = (e) => {
          if (gen === this.generation && e.name !== 'sentence') h.onBoundary();
        };
        u.onend = () => {
          try {
            finish();
          } catch (e) {
            fail(e);
          }
        };
        u.onerror = (e) => {
          if (gen !== this.generation || e.error === 'interrupted' || e.error === 'canceled')
            return;
          finished = true;
          this.clearWatchdog();
          h.onError('A voz do navegador falhou.');
        };
        // Some engines never fire `end`: move on after a generous time.
        this.watchdog = setTimeout(finish, 3000 + part.length * 140);
        synth.speak(u);
      };
      try {
        next();
      } catch (e) {
        fail(e);
      }
    }, fail);
  }

  private clearWatchdog(): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  cancel(): void {
    this.generation += 1;
    this.clearWatchdog();
    this.synth?.cancel();
  }
}

// --- Speech-to-text ---------------------------------------------------------------------------

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface RecognitionCtor {
  new (): RecognitionLike;
}

function recognitionCtor(): RecognitionCtor | null {
  const w = globalThis as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Silence that ends the director's turn. The browser's own cut comes at the first short pause. */
export const DEFAULT_PAUSE_MS = 3000;
/** The runner takes 2000 characters per turn: send before anything is lost. */
const FULL_TEXT = 1800;
/** After `stop()`, how long to wait for the browser's last result. */
const LAST_RESULT_MS = 1500;
const RESTART_MS = 250;

const tidy = (...parts: string[]) => parts.join(' ').replace(/\s+/g, ' ').trim();
/** The final version of a phrase often only changes capitals and punctuation. */
const sameWords = (a: string, b: string) => {
  const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return words(a) === words(b);
};

export interface SttOptions {
  /** Silence (ms) that ends a turn, read at each new word; null = only `stop()` ends it. */
  pauseMs?: () => number | null;
}

/** One turn being heard. It may span several recognitions: the browser ends them on its own. */
interface Utterance {
  h: SttHandlers;
  recognition: RecognitionLike | null;
  /** From recognitions that already ended. */
  before: string;
  /** Everything heard so far, last guess included. */
  text: string;
  pause: ReturnType<typeof setTimeout> | null;
  other: ReturnType<typeof setTimeout> | null;
  finishing: boolean;
}

export class BrowserSpeechToText implements SpeechToText {
  private current: Utterance | null = null;
  private readonly pauseMs: () => number | null;

  constructor(options: SttOptions = {}) {
    this.pauseMs = options.pauseMs ?? (() => DEFAULT_PAUSE_MS);
  }

  /**
   * Always the browser's own service for now. On-device recognition (`processLocally`,
   * `SpeechRecognition.available()`) crashed the whole tab in Chromium during our tests
   * (ADR-0020), so it is not used until that is stable.
   */
  async mode(_language: string): Promise<SttMode> {
    return recognitionCtor() ? 'remote' : 'unavailable';
  }

  start(language: string, h: SttHandlers): void {
    this.abort();
    const u: Utterance = {
      h,
      recognition: null,
      before: '',
      text: '',
      pause: null,
      other: null,
      finishing: false,
    };
    this.current = u;
    this.recognize(u, language);
  }

  private recognize(u: Utterance, language: string): void {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      u.h.onError('other', 'Reconhecimento de voz indisponível neste navegador.');
      this.deliver(u);
      return;
    }
    const r = new Ctor();
    u.recognition = r;
    r.lang = language;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let fatal = false;
    r.onresult = (e) => {
      if (this.current !== u || u.recognition !== r) return;
      const heard = Array.from(e.results, (res) => res[0].transcript);
      const text = tidy(u.before, ...heard);
      const changed = !sameWords(text, u.text);
      u.text = text;
      u.h.onInterim(text);
      if (!u.finishing && changed) this.waitForPause(u);
    };
    r.onerror = (e) => {
      if (this.current !== u || u.recognition !== r) return;
      const kind =
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'denied'
          : e.error === 'no-speech'
            ? 'no-speech'
            : e.error === 'network'
              ? 'network'
              : e.error === 'audio-capture'
                ? 'no-mic'
                : e.error === 'aborted'
                  ? null
                  : 'other';
      if (!kind) return;
      // A silence in the middle of the turn is just a pause.
      if (kind === 'no-speech' && u.text) return;
      if (kind !== 'no-speech') fatal = true;
      u.h.onError(kind, e.message);
    };
    r.onend = () => {
      if (this.current !== u || u.recognition !== r) return;
      u.recognition = null;
      if (u.finishing || fatal || !u.text) {
        this.deliver(u);
        return;
      }
      // The browser gave up during a pause, but the turn is not over: keep listening.
      u.before = u.text;
      u.other = setTimeout(() => {
        if (this.current === u) this.recognize(u, language);
      }, RESTART_MS);
    };
    try {
      r.start();
    } catch (e) {
      u.recognition = null;
      u.h.onError('other', e instanceof Error ? e.message : undefined);
      this.deliver(u);
    }
  }

  private waitForPause(u: Utterance): void {
    if (u.pause) clearTimeout(u.pause);
    u.pause = null;
    if (u.text.length >= FULL_TEXT) {
      this.finish(u);
      return;
    }
    const ms = this.pauseMs();
    if (ms !== null) u.pause = setTimeout(() => this.finish(u), ms);
  }

  /** The turn is over: takes the browser's last result, if it comes, and hands the text over. */
  private finish(u: Utterance): void {
    if (this.current !== u || u.finishing) return;
    u.finishing = true;
    this.clearTimers(u);
    if (!u.recognition) {
      this.deliver(u);
      return;
    }
    u.other = setTimeout(() => this.deliver(u), LAST_RESULT_MS);
    u.recognition.stop();
  }

  private deliver(u: Utterance): void {
    if (this.current !== u) return;
    this.current = null;
    this.clearTimers(u);
    u.recognition?.abort();
    if (u.text) u.h.onFinal(u.text);
    u.h.onEnd();
  }

  private clearTimers(u: Utterance): void {
    if (u.pause) clearTimeout(u.pause);
    if (u.other) clearTimeout(u.other);
    u.pause = null;
    u.other = null;
  }

  stop(): void {
    if (this.current) this.finish(this.current);
  }

  abort(): void {
    const u = this.current;
    this.current = null;
    if (!u) return;
    this.clearTimers(u);
    u.recognition?.abort();
  }
}
