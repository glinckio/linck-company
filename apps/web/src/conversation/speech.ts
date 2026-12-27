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

export class BrowserSpeechToText implements SpeechToText {
  private current: RecognitionLike | null = null;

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
    const Ctor = recognitionCtor();
    if (!Ctor) {
      h.onError('other', 'Reconhecimento de voz indisponível neste navegador.');
      h.onEnd();
      return;
    }
    const r = new Ctor();
    this.current = r;
    r.lang = language;
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = '';
    r.onresult = (e) => {
      if (this.current !== r) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (!res) continue;
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      h.onInterim((finalText + interim).trim());
    };
    r.onerror = (e) => {
      if (this.current !== r) return;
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
      if (kind) h.onError(kind, e.message);
    };
    r.onend = () => {
      if (this.current !== r) return;
      this.current = null;
      const text = finalText.trim();
      if (text) h.onFinal(text);
      h.onEnd();
    };
    try {
      r.start();
    } catch (e) {
      this.current = null;
      h.onError('other', e instanceof Error ? e.message : undefined);
      h.onEnd();
    }
  }

  stop(): void {
    this.current?.stop();
  }

  abort(): void {
    const r = this.current;
    this.current = null;
    r?.abort();
  }
}
