import { describe, expect, it, vi } from 'vitest';
import { type AudioLike, ElevenLabsTextToSpeech, loudness, speechChunks } from './eleven-voice.ts';
import type { TextToSpeech, TtsHandlers } from './types.ts';

const voice = { language: 'pt-BR' };

class FakeAudio implements AudioLike {
  src = '';
  paused = false;
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play(): Promise<void> {
    queueMicrotask(() => this.onplaying?.());
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
}

function handlers(): TtsHandlers & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    onStart: () => log.push('start'),
    onBoundary: () => log.push('word'),
    onEnd: () => log.push('end'),
    onError: (m) => log.push(`error:${m}`),
    onNotice: (m) => log.push(`notice:${m}`),
  };
}

function fallback(): TextToSpeech & { spoken: string[] } {
  const spoken: string[] = [];
  return {
    spoken,
    available: () => true,
    speak: (text, _v, h) => {
      spoken.push(text);
      h.onStart();
      h.onEnd();
    },
    cancel: vi.fn(),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const httpError = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

describe('speechChunks', () => {
  it('first sentence alone, the rest grouped, numbers kept whole', () => {
    expect(speechChunks('Oi, Gabriel.')).toEqual(['Oi, Gabriel.']);
    expect(
      speechChunks('Oi. O saldo é R$ 1.500,00 hoje e tudo certo com as contas. Mais algo?'),
    ).toEqual(['Oi. O saldo é R$ 1.500,00 hoje e tudo certo com as contas.', 'Mais algo?']);
    const many = speechChunks(
      `Primeira frase com um tamanho razoável aqui. ${'Outra frase qualquer do meio. '.repeat(20)}`,
    );
    expect(many[0]).toBe('Primeira frase com um tamanho razoável aqui.');
    for (const c of many) expect(c.length).toBeLessThanOrEqual(220);
  });
});

describe('loudness', () => {
  it('is 0 for silence and grows with amplitude', () => {
    expect(loudness(new Uint8Array(64).fill(128))).toBe(0);
    const quiet = loudness(new Uint8Array(64).map((_, i) => (i % 2 ? 136 : 120)));
    const loud = loudness(new Uint8Array(64).map((_, i) => (i % 2 ? 230 : 26)));
    expect(quiet).toBeGreaterThan(0);
    expect(loud).toBeGreaterThan(quiet);
    expect(loud).toBeLessThanOrEqual(1);
  });
});

describe('ElevenLabsTextToSpeech', () => {
  it('plays the runner audio and releases it at the end', async () => {
    const audio = new FakeAudio();
    const revoked: string[] = [];
    const fb = fallback();
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio: async () => new Blob(['mp3']),
      fallback: fb,
      createAudio: () => audio,
      createUrl: () => 'blob:1',
      revokeUrl: (u) => revoked.push(u),
      audioContext: () => null,
    });
    const h = handlers();
    tts.speak('Olá, diretor.', voice, h);
    await flush();
    expect(audio.src).toBe('blob:1');
    expect(h.log).toEqual(['start']);
    audio.onended?.();
    expect(h.log).toEqual(['start', 'end']);
    expect(revoked).toEqual(['blob:1']);
    expect(fb.spoken).toEqual([]);
  });

  it('plays a long reply sentence by sentence, fetching the next while one plays', async () => {
    const audios: FakeAudio[] = [];
    const asked: string[] = [];
    const fb = fallback();
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio: async (text) => {
        asked.push(text);
        return new Blob([text]);
      },
      fallback: fb,
      createAudio: () => {
        const a = new FakeAudio();
        audios.push(a);
        return a;
      },
      createUrl: () => 'blob:x',
      revokeUrl: () => undefined,
      audioContext: () => null,
    });
    const h = handlers();
    const long = `Bom dia, Gabriel, tudo certo por aqui hoje. ${'Frase do meio bem comprida para ocupar espaço. '.repeat(6)}Fim.`;
    tts.speak(long, voice, h);
    await flush();
    expect(asked[0]).toBe('Bom dia, Gabriel, tudo certo por aqui hoje.');
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(h.log).toEqual(['start']);
    for (let i = 0; i < 10 && h.log.at(-1) !== 'end'; i++) {
      audios.at(-1)?.onended?.();
      await flush();
    }
    expect(h.log).toEqual(['start', 'end']);
    expect(asked.join(' ')).toBe(long);
    expect(fb.spoken).toEqual([]);
  });

  it('a piece that fails mid-reply finishes with the browser voice', async () => {
    const audios: FakeAudio[] = [];
    const fb = fallback();
    let n = 0;
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio: async () => {
        if (n++ > 0) throw httpError(0, 'rede');
        return new Blob(['a']);
      },
      fallback: fb,
      createAudio: () => {
        const a = new FakeAudio();
        audios.push(a);
        return a;
      },
      createUrl: () => 'blob:x',
      revokeUrl: () => undefined,
      audioContext: () => null,
    });
    const h = handlers();
    tts.speak('Primeira frase com um tamanho bom o bastante. Segunda frase.', voice, h);
    await flush();
    audios[0]?.onended?.();
    await flush();
    expect(fb.spoken).toEqual(['Segunda frase.']);
    expect(h.log.filter((l) => l === 'start')).toHaveLength(1);
    expect(h.log.at(-1)).toBe('end');
  });

  it('falls back to the browser voice once ElevenLabs has no credits', async () => {
    const fetchAudio = vi.fn(async () => {
      throw httpError(402, 'sem créditos');
    });
    const fb = fallback();
    const tts = new ElevenLabsTextToSpeech({ fetchAudio, fallback: fb, audioContext: () => null });
    const h = handlers();
    tts.speak('Primeira.', voice, h);
    await flush();
    expect(h.log[0]).toBe(
      'notice:Voz do ElevenLabs indisponível (sem créditos). Usando a voz do navegador.',
    );
    expect(fb.spoken).toEqual(['Primeira.']);
    // Disabled for the rest of the call: no second request.
    tts.speak('Segunda.', voice, handlers());
    expect(fetchAudio).toHaveBeenCalledTimes(1);
    expect(fb.spoken).toEqual(['Primeira.', 'Segunda.']);
  });

  it('keeps trying ElevenLabs after a passing failure', async () => {
    let calls = 0;
    const fetchAudio = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw httpError(500, 'instável');
      return new Blob(['mp3']);
    });
    const fb = fallback();
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio,
      fallback: fb,
      createAudio: () => new FakeAudio(),
      createUrl: () => 'blob:x',
      revokeUrl: () => undefined,
      audioContext: () => null,
    });
    tts.speak('Uma.', voice, handlers());
    await flush();
    tts.speak('Duas.', voice, handlers());
    await flush();
    expect(fetchAudio).toHaveBeenCalledTimes(2);
    expect(fb.spoken).toEqual(['Uma.']);
  });

  it('cancel aborts the request and ignores a late answer', async () => {
    let signal: AbortSignal | null = null;
    let resolve: (b: Blob) => void = () => undefined;
    const audio = new FakeAudio();
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio: (_t, s) => {
        signal = s;
        return new Promise<Blob>((r) => {
          resolve = r;
        });
      },
      fallback: fallback(),
      createAudio: () => audio,
      createUrl: () => 'blob:late',
      audioContext: () => null,
    });
    const h = handlers();
    tts.speak('Demora.', voice, h);
    tts.cancel();
    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    resolve(new Blob(['mp3']));
    await flush();
    expect(audio.src).toBe('');
    expect(h.log).toEqual([]);
  });

  it('reports a blocked autoplay clearly', async () => {
    const audio = new FakeAudio();
    audio.play = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    const tts = new ElevenLabsTextToSpeech({
      fetchAudio: async () => new Blob(['mp3']),
      fallback: fallback(),
      createAudio: () => audio,
      createUrl: () => 'blob:b',
      revokeUrl: () => undefined,
      audioContext: () => null,
    });
    const h = handlers();
    tts.speak('Oi.', voice, h);
    await flush();
    expect(h.log).toEqual([
      'error:O navegador bloqueou o som. Clique em qualquer botão da chamada e tente de novo.',
    ]);
  });
});
