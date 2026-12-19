/**
 * Tiny procedural sound engine. Every effect is synthesized with Web Audio,
 * so the demo ships without a single audio download.
 */
export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = 0.58;
    this.muted = false;
    this.ambientReady = false;
  }

  init() {
    if (this.context) {
      this.resume();
      return;
    }
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.context.destination);

      const length = this.context.sampleRate * 2;
      this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.startAmbient();
    } catch (error) {
      console.warn('Audio is unavailable:', error);
    }
    this.resume();
  }

  resume() {
    if (this.context?.state === 'suspended') this.context.resume().catch(() => {});
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, 0.03);
  }

  screenshotMute(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.context.currentTime, 0.02);
  }

  get ready() {
    return Boolean(this.context && this.master);
  }

  tone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', volume = 0.1, delay = 0, attack = 0.003 }) {
    if (!this.ready) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  noise({ duration = 0.1, volume = 0.2, filter = 'bandpass', freq = 1800, endFreq = null, q = 0.8, delay = 0, attack = 0.002 }) {
    if (!this.ready) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filterNode = ctx.createBiquadFilter();
    filterNode.type = filter;
    filterNode.Q.value = q;
    filterNode.frequency.setValueAtTime(Math.max(30, freq), start);
    if (endFreq !== null) filterNode.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filterNode).connect(gain).connect(this.master);
    source.start(start, Math.random() * 1.2, duration + 0.04);
  }

  startAmbient() {
    if (!this.ready || this.ambientReady) return;
    this.ambientReady = true;
    const ctx = this.context;
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 380;
    windFilter.Q.value = 0.5;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.055;
    wind.connect(windFilter).connect(windGain).connect(this.master);
    wind.start();

    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 54;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.025;
    drone.connect(droneGain).connect(this.master);
    drone.start();

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain).connect(windFilter.frequency);
    lfo.start();
  }

  uiClick() {
    this.tone({ freq: 660, endFreq: 500, duration: 0.055, type: 'triangle', volume: 0.07 });
  }

  deploy() {
    this.noise({ duration: 1.1, volume: 0.2, filter: 'lowpass', freq: 280, endFreq: 1900, q: 0.6, attack: 0.5 });
    this.tone({ freq: 74, endFreq: 165, duration: 0.85, type: 'sine', volume: 0.16, attack: 0.25 });
    this.tone({ freq: 392, endFreq: 587, duration: 0.35, type: 'triangle', volume: 0.055, delay: 0.72 });
    this.tone({ freq: 784, duration: 0.45, type: 'sine', volume: 0.04, delay: 0.85 });
  }

  gunshot(kind = 'ar7') {
    if (kind === 'm24') {
      this.noise({ duration: 0.42, volume: 0.72, filter: 'lowpass', freq: 2600, endFreq: 360, q: 0.9 });
      this.noise({ duration: 0.045, volume: 0.32, filter: 'highpass', freq: 3800, q: 0.5 });
      this.tone({ freq: 128, endFreq: 34, duration: 0.34, type: 'triangle', volume: 0.48 });
      this.noise({ duration: 0.35, volume: 0.1, filter: 'bandpass', freq: 700, endFreq: 220, q: 0.6, delay: 0.16 });
      return;
    }
    if (kind === 'p1911') {
      this.noise({ duration: 0.105, volume: 0.5, filter: 'bandpass', freq: 1700, endFreq: 620, q: 0.7 });
      this.noise({ duration: 0.035, volume: 0.2, filter: 'highpass', freq: 4200, q: 0.6 });
      this.tone({ freq: 165, endFreq: 61, duration: 0.12, type: 'triangle', volume: 0.34 });
      return;
    }
    this.noise({ duration: 0.115, volume: 0.54, filter: 'lowpass', freq: 2900, endFreq: 520, q: 0.8 });
    this.noise({ duration: 0.034, volume: 0.26, filter: 'highpass', freq: 4600, q: 0.5 });
    this.tone({ freq: 143, endFreq: 48, duration: 0.115, type: 'triangle', volume: 0.36 });
  }

  enemyShot(distance = 20) {
    const proximity = Math.max(0.08, 1 - distance / 85);
    this.noise({ duration: 0.14, volume: 0.28 * proximity + 0.035, filter: 'bandpass', freq: 1250 - distance * 8, endFreq: 420, q: 0.65 });
    this.tone({ freq: 122, endFreq: 49, duration: 0.14, type: 'triangle', volume: 0.15 * proximity + 0.02 });
  }

  hitmarker(head = false) {
    this.tone({ freq: head ? 2400 : 1550, endFreq: head ? 1750 : 1250, duration: 0.055, type: 'triangle', volume: head ? 0.15 : 0.11 });
    this.noise({ duration: 0.026, volume: head ? 0.15 : 0.09, filter: 'highpass', freq: 3100, q: 0.7 });
  }

  killed() {
    [740, 988, 1318].forEach((freq, index) => {
      this.tone({ freq, duration: 0.16, type: 'triangle', volume: 0.085, delay: index * 0.065 });
    });
  }

  empty() {
    this.tone({ freq: 980, endFreq: 560, duration: 0.035, type: 'square', volume: 0.06 });
    this.noise({ duration: 0.03, volume: 0.09, filter: 'highpass', freq: 2500 });
  }

  reload(duration = 1.8, kind = 'ar7') {
    this.noise({ duration: 0.04, volume: 0.12, filter: 'bandpass', freq: 1900, q: 1.5, delay: 0.08 });
    this.tone({ freq: 210, endFreq: 135, duration: 0.08, type: 'square', volume: 0.045, delay: 0.1 });
    this.tone({ freq: 320, endFreq: 190, duration: 0.06, type: 'triangle', volume: 0.065, delay: duration * 0.58 });
    this.noise({ duration: 0.055, volume: 0.14, filter: 'bandpass', freq: 2350, q: 1.3, delay: duration * 0.62 });
    if (kind !== 'p1911') {
      this.tone({ freq: 420, endFreq: 280, duration: 0.06, type: 'triangle', volume: 0.08, delay: duration * 0.86 });
      this.noise({ duration: 0.06, volume: 0.17, filter: 'bandpass', freq: 1700, q: 1.2, delay: duration * 0.9 });
    }
  }

  switchWeapon() {
    this.noise({ duration: 0.06, volume: 0.11, filter: 'bandpass', freq: 1750, q: 1.4 });
    this.tone({ freq: 280, endFreq: 220, duration: 0.06, type: 'triangle', volume: 0.055, delay: 0.12 });
  }

  footstep(loud = 0.1) {
    this.noise({ duration: 0.075, volume: loud, filter: 'lowpass', freq: 250, endFreq: 150, q: 0.7 });
    this.noise({ duration: 0.04, volume: loud * 0.5, filter: 'bandpass', freq: 1250, q: 0.6 });
  }

  jump() {
    this.noise({ duration: 0.1, volume: 0.075, filter: 'lowpass', freq: 320, endFreq: 190 });
  }

  land(volume = 0.13) {
    this.noise({ duration: 0.11, volume, filter: 'lowpass', freq: 230, endFreq: 110 });
    this.tone({ freq: 75, endFreq: 45, duration: 0.1, type: 'sine', volume: volume * 0.6 });
  }

  hurt() {
    this.noise({ duration: 0.16, volume: 0.26, filter: 'lowpass', freq: 560, endFreq: 180 });
    this.tone({ freq: 93, endFreq: 48, duration: 0.18, type: 'sine', volume: 0.22 });
  }

  zoneHurt() {
    this.noise({ duration: 0.2, volume: 0.08, filter: 'bandpass', freq: 880, endFreq: 510, q: 0.8 });
  }

  pickup() {
    this.tone({ freq: 570, duration: 0.1, type: 'triangle', volume: 0.1 });
    this.tone({ freq: 860, duration: 0.15, type: 'triangle', volume: 0.1, delay: 0.075 });
    this.noise({ duration: 0.08, volume: 0.06, filter: 'highpass', freq: 3300, delay: 0.02 });
  }

  heal() {
    this.noise({ duration: 0.48, volume: 0.08, filter: 'bandpass', freq: 1350, endFreq: 2100, q: 0.8 });
    this.tone({ freq: 523, duration: 0.21, type: 'sine', volume: 0.1, delay: 0.44 });
    this.tone({ freq: 784, duration: 0.28, type: 'sine', volume: 0.09, delay: 0.54 });
  }

  deny() {
    this.tone({ freq: 190, endFreq: 145, duration: 0.12, type: 'square', volume: 0.06 });
  }

  victory() {
    [440, 554, 659, 880].forEach((freq, index) => {
      this.tone({ freq, duration: 0.65, type: 'triangle', volume: 0.105, delay: index * 0.12 });
      this.tone({ freq: freq / 2, duration: 0.7, type: 'sine', volume: 0.055, delay: index * 0.12 });
    });
  }

  defeat() {
    [392, 330, 262, 196].forEach((freq, index) => {
      this.tone({ freq, duration: 0.48, type: 'triangle', volume: 0.095, delay: index * 0.16 });
    });
    this.noise({ duration: 0.75, volume: 0.08, filter: 'lowpass', freq: 450, endFreq: 100, delay: 0.15 });
  }
}
