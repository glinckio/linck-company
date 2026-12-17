// Meeting audio (ADR-0019): turns one track into mono PCM16 blocks of ~100 ms with a level
// for the meter. The AudioContext runs at 16 kHz, so the browser already resampled.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1600;
    this.block = new Int16Array(this.size);
    this.used = 0;
    this.energy = 0;
  }

  process(inputs) {
    const channels = inputs[0] ?? [];
    // A silent or paused source has no channels: still count the time as silence.
    const frames = channels.length > 0 ? channels[0].length : 128;
    for (let i = 0; i < frames; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i];
      if (channels.length > 0) v /= channels.length;
      v = Math.max(-1, Math.min(1, v));
      this.block[this.used++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      this.energy += v * v;
      if (this.used === this.size) {
        const level = Math.sqrt(this.energy / this.size);
        this.port.postMessage({ pcm: this.block, level }, [this.block.buffer]);
        this.block = new Int16Array(this.size);
        this.used = 0;
        this.energy = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture', PcmCapture);
