/**
 * ElevenLabs realtime speech-to-text (ADR-0019). The API key stays here: the runner asks
 * ElevenLabs for a single-use token and the browser opens the WebSocket with it, so the audio
 * goes straight from the director's browser to ElevenLabs, never through the runner.
 */
export const STT_MODEL = 'scribe_v3_live';

export class SttError extends Error {}

export interface SttTicket {
  token: string;
  url: string;
  modelId: string;
}

export class ElevenLabsTokens {
  private readonly apiKey: string | null;
  private readonly apiUrl: string;
  private readonly wsUrl: string;

  constructor(apiKey: string | null, apiUrl = 'https://api.elevenlabs.io') {
    this.apiKey = apiKey;
    this.apiUrl = apiUrl.replace(/\/+$/, '');
    this.wsUrl = `${this.apiUrl.replace(/^http/, 'ws')}/v1/speech-to-text/realtime`;
  }

  get configured(): boolean {
    return this.apiKey !== null;
  }

  async ticket(): Promise<SttTicket> {
    if (!this.apiKey) throw new SttError('ELEVENLABS_API_KEY não configurada no runner');
    let res: Response;
    try {
      res = await fetch(`${this.apiUrl}/v1/single-use-token/realtime_scribe`, {
        method: 'POST',
        headers: { 'xi-api-key': this.apiKey },
      });
    } catch {
      throw new SttError('não consegui falar com o ElevenLabs');
    }
    if (res.status === 401 || res.status === 403) {
      throw new SttError('o ElevenLabs recusou a chave (ELEVENLABS_API_KEY)');
    }
    if (!res.ok) throw new SttError(`o ElevenLabs respondeu ${res.status}`);
    const body = (await res.json().catch(() => null)) as { token?: unknown } | null;
    if (typeof body?.token !== 'string' || body.token === '') {
      throw new SttError('o ElevenLabs não mandou o token');
    }
    return { token: body.token, url: this.wsUrl, modelId: STT_MODEL };
  }
}
