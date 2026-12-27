import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserSpeechToText } from './speech.ts';

/** A recognizer driven by the test. */
class FakeRecognition {
  static all: FakeRecognition[] = [];
  continuous = false;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  stopped = 0;
  aborted = 0;
  constructor() {
    FakeRecognition.all.push(this);
  }
  start() {}
  stop() {
    this.stopped += 1;
  }
  abort() {
    this.aborted += 1;
  }
  hear(...parts: Array<[string, boolean]>) {
    const results = parts.map(([transcript, isFinal]) =>
      Object.assign([{ transcript }], { isFinal }),
    );
    this.onresult?.({ resultIndex: 0, results });
  }
}
const last = () => FakeRecognition.all.at(-1) as FakeRecognition;

function listen(pauseMs: number | null = 3000) {
  const stt = new BrowserSpeechToText({ pauseMs: () => pauseMs });
  const h = { onInterim: vi.fn(), onFinal: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
  stt.start('pt-BR', h);
  return { stt, h };
}

describe('listening with pauses (ADR-0020)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRecognition.all = [];
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('a two second pause does not cut the turn; three seconds send it whole, once', () => {
    const { h } = listen();
    expect(last().continuous).toBe(true);
    last().hear(['gastei oitenta', false]);
    vi.advanceTimersByTime(2000);
    // The final version of the same words does not restart the wait.
    last().hear(['Gastei oitenta.', true]);
    last().hear(['Gastei oitenta.', true], [' no mercado', false]);
    vi.advanceTimersByTime(2900);
    expect(last().stopped).toBe(0);
    vi.advanceTimersByTime(100);
    expect(last().stopped).toBe(1);
    last().hear(['Gastei oitenta.', true], [' No mercado.', true]);
    last().onend?.();
    expect(h.onFinal.mock.calls).toEqual([['Gastei oitenta. No mercado.']]);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(h.onFinal).toHaveBeenCalledTimes(1);
  });

  it('keeps the text when the browser stops listening by itself', () => {
    const { h } = listen(5000);
    last().hear(['entrou quinhentos', true]);
    last().onerror?.({ error: 'no-speech' });
    last().onend?.();
    vi.advanceTimersByTime(300);
    expect(FakeRecognition.all).toHaveLength(2);
    last().hear(['e gastei cem', true]);
    expect(h.onInterim).toHaveBeenLastCalledWith('entrou quinhentos e gastei cem');
    vi.advanceTimersByTime(5000);
    // The browser never answers the stop: what was heard goes anyway.
    vi.advanceTimersByTime(1500);
    expect(h.onFinal.mock.calls).toEqual([['entrou quinhentos e gastei cem']]);
    expect(h.onError).not.toHaveBeenCalled();
  });

  it('by button only: waits as long as it takes and sends on stop', () => {
    const { stt, h } = listen(null);
    last().hear(['deixa eu pensar', true]);
    vi.advanceTimersByTime(60_000);
    expect(h.onFinal).not.toHaveBeenCalled();
    stt.stop();
    last().onend?.();
    expect(h.onFinal).toHaveBeenCalledWith('deixa eu pensar');
  });

  it('silence without words ends quietly; abort drops everything', () => {
    const quiet = listen();
    last().onerror?.({ error: 'no-speech' });
    last().onend?.();
    expect(quiet.h.onFinal).not.toHaveBeenCalled();
    expect(quiet.h.onEnd).toHaveBeenCalledTimes(1);

    const dropped = listen();
    last().hear(['não envie isto', false]);
    dropped.stt.abort();
    vi.advanceTimersByTime(20_000);
    expect(last().aborted).toBe(1);
    expect(dropped.h.onFinal).not.toHaveBeenCalled();
  });

  it('a real error reports it, keeps what was heard and does not retry', () => {
    const { h } = listen();
    last().hear(['anota aí', true]);
    last().onerror?.({ error: 'network' });
    last().onend?.();
    vi.advanceTimersByTime(20_000);
    expect(h.onError).toHaveBeenCalledWith('network', undefined);
    expect(h.onFinal).toHaveBeenCalledWith('anota aí');
    expect(FakeRecognition.all).toHaveLength(1);
  });

  it('sends a very long speech before the runner limit', () => {
    listen(null);
    last().hear(['a'.repeat(1800), false]);
    expect(last().stopped).toBe(1);
  });
});
