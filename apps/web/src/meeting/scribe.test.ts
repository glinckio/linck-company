import { describe, expect, it } from 'vitest';
import { parseScribe, pcmToBase64, scribeUrl } from './scribe.ts';

describe('ElevenLabs realtime client (ADR-0019)', () => {
  it('opens with the single-use token, 16 kHz PCM, Portuguese and VAD commits', () => {
    const url = new URL(
      scribeUrl(
        {
          token: 'tok_1',
          url: 'wss://api.elevenlabs.io/v1/speech-to-text/realtime',
          modelId: 'scribe_v3_live',
        },
        { diarize: true },
      ),
    );
    expect(url.origin + url.pathname).toBe('wss://api.elevenlabs.io/v1/speech-to-text/realtime');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      model_id: 'scribe_v3_live',
      token: 'tok_1',
      audio_format: 'pcm_16000',
      language_code: 'pt',
      commit_strategy: 'vad',
      diarize: 'true',
    });
    expect(
      new URL(
        scribeUrl({ token: 't', url: 'wss://x/y', modelId: 'm' }, { diarize: false }),
      ).searchParams.has('diarize'),
    ).toBe(false);
  });

  it('reads partial, committed and error messages', () => {
    expect(parseScribe('{"message_type":"partial_transcript","text":"bom d"}')).toEqual({
      kind: 'partial',
      text: 'bom d',
    });
    expect(parseScribe('{"message_type":"committed_transcript","text":"Bom dia."}')).toEqual({
      kind: 'committed',
      text: 'Bom dia.',
    });
    expect(parseScribe('{"message_type":"quota_exceeded","error":"x"}')).toEqual({
      kind: 'error',
      message: 'acabou a cota do ElevenLabs',
      fatal: true,
    });
    expect(parseScribe('{"message_type":"session_started"}')).toEqual({ kind: 'other' });
    expect(parseScribe('not json')).toEqual({ kind: 'other' });
  });

  it('packs PCM16 little-endian samples into base64', () => {
    const b64 = pcmToBase64([Int16Array.from([1, -1]), Int16Array.from([0x1234])]);
    expect([...atob(b64)].map((c) => c.charCodeAt(0))).toEqual([1, 0, 0xff, 0xff, 0x34, 0x12]);
  });
});
