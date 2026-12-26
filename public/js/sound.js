// Procedural Web Audio API sound effects (zero external files)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  noiseBurst(duration, freqStart, freqEnd, gainVal, type = 'bandpass') {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  tone(freqStart, freqEnd, duration, wave = 'sine', gainVal = 0.2) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playWhoosh() {
    this.noiseBurst(0.11, 1400, 320, 0.14);
  }

  playHit(heavy = false) {
    this.tone(heavy ? 170 : 220, 42, heavy ? 0.19 : 0.12, 'triangle', heavy ? 0.34 : 0.24);
    this.noiseBurst(heavy ? 0.16 : 0.09, heavy ? 1800 : 1200, 200, heavy ? 0.28 : 0.18, 'lowpass');
  }

  playBlock() {
    this.tone(680, 280, 0.09, 'square', 0.14);
    this.noiseBurst(0.06, 2600, 900, 0.12);
  }

  playJump() {
    this.tone(180, 420, 0.12, 'sine', 0.1);
  }

  playSpecial(element = 'lightning') {
    if (element === 'lightning') {
      this.tone(820, 140, 0.34, 'sawtooth', 0.18);
      this.noiseBurst(0.32, 3200, 450, 0.24);
    } else if (element === 'fire') {
      this.tone(240, 70, 0.38, 'sawtooth', 0.22);
      this.noiseBurst(0.42, 950, 180, 0.3, 'lowpass');
    } else if (element === 'ice') {
      this.tone(1400, 520, 0.3, 'triangle', 0.2);
      this.noiseBurst(0.28, 4200, 1200, 0.18);
    } else {
      this.tone(520, 110, 0.35, 'sawtooth', 0.2);
      this.noiseBurst(0.3, 2000, 300, 0.22);
    }
  }

  playRoundStart() {
    this.tone(330, 440, 0.14, 'triangle', 0.18);
    setTimeout(() => this.tone(440, 660, 0.24, 'triangle', 0.22), 140);
  }

  playKO() {
    this.tone(150, 32, 0.65, 'sawtooth', 0.35);
    this.noiseBurst(0.55, 1600, 110, 0.34, 'lowpass');
  }
}

export const sound = new SoundEngine();
