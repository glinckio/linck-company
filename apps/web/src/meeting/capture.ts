import type { Speaker } from '../runner/runner-api.ts';

/**
 * Captures the meeting (ADR-0019): the director's microphone ("Você") and the audio of the
 * Meet/Teams tab ("Cliente"), each as 16 kHz mono PCM blocks. Chrome/Edge only.
 */
export class CaptureError extends Error {}

export interface TrackSink {
  onBlock: (speaker: Speaker, pcm: Int16Array, level: number) => void;
  onEnded: (speaker: Speaker) => void;
}

export class MeetingCapture {
  private ctx: AudioContext | null = null;
  private streams: MediaStream[] = [];

  async start(sink: TrackSink): Promise<void> {
    if (!navigator.mediaDevices?.getDisplayMedia || typeof AudioWorkletNode === 'undefined') {
      throw new CaptureError('Use o Chrome ou o Edge no computador para escutar a reunião.');
    }
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      throw new CaptureError('Sem acesso ao microfone. Libere no cadeado da barra de endereço.');
    }
    this.streams.push(mic);
    let tab: MediaStream;
    try {
      tab = await navigator.mediaDevices.getDisplayMedia({
        video: true, // Chrome only offers the tab picker with video; we use the audio.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        // @ts-expect-error Chrome-only capture hints.
        selfBrowserSurface: 'exclude',
        systemAudio: 'include',
        suppressLocalAudioPlayback: false,
      });
    } catch {
      this.stop();
      throw new CaptureError('Escolha a aba da reunião (Meet ou Teams) para eu escutar o cliente.');
    }
    this.streams.push(tab);
    if (tab.getAudioTracks().length === 0) {
      this.stop();
      throw new CaptureError(
        'A aba foi compartilhada sem áudio. Escolha de novo e marque "Compartilhar áudio da aba".',
      );
    }
    for (const v of tab.getVideoTracks()) v.stop();

    const ctx = new AudioContext({ sampleRate: 16000 });
    this.ctx = ctx;
    await ctx.audioWorklet.addModule('/worklets/pcm-capture.js');
    const wire = (stream: MediaStream, speaker: Speaker) => {
      const node = new AudioWorkletNode(ctx, 'pcm-capture');
      node.port.onmessage = (ev: MessageEvent<{ pcm: Int16Array; level: number }>) =>
        sink.onBlock(speaker, ev.data.pcm, ev.data.level);
      ctx.createMediaStreamSource(stream).connect(node);
      for (const t of stream.getAudioTracks()) {
        t.addEventListener('ended', () => sink.onEnded(speaker));
      }
    };
    wire(mic, 'ME');
    wire(new MediaStream(tab.getAudioTracks()), 'CLIENT');
    if (ctx.state === 'suspended') await ctx.resume();
  }

  stop(): void {
    for (const s of this.streams) for (const t of s.getTracks()) t.stop();
    this.streams = [];
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
