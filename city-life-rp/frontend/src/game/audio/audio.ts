/**
 * Small WebAudio synthesiser for UI, footsteps, engine and ambience.
 *
 * Everything is generated at runtime: no audio files ship with the project, so
 * there are no licensing constraints and nothing to download. Replace the
 * `engine` implementation with an audio buffer loop when real sound design
 * assets are available (see docs/ASSETS.md).
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private started = false;
  private volumes = { master: 0.7, music: 0.35, sfx: 0.8 };

  init() {
    if (this.started) return;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volumes.master;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.volumes.sfx;
      this.sfxGain.connect(this.master);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.volumes.music;
      this.musicGain.connect(this.master);

      this.started = true;
      this.startAmbience();
    } catch {
      this.started = false;
    }
  }

  resume() {
    void this.ctx?.resume().catch(() => undefined);
  }

  setVolumes(volumes: { masterVolume: number; musicVolume: number; sfxVolume: number }) {
    this.volumes = { master: volumes.masterVolume, music: volumes.musicVolume, sfx: volumes.sfxVolume };
    if (this.master) this.master.gain.value = this.volumes.master;
    if (this.musicGain) this.musicGain.gain.value = this.volumes.music;
    if (this.sfxGain) this.sfxGain.gain.value = this.volumes.sfx;
  }

  private tone(frequency: number, duration: number, type: OscillatorType, gain = 0.08, destination?: AudioNode) {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, this.ctx.currentTime);
    env.gain.setValueAtTime(0, this.ctx.currentTime);
    env.gain.linearRampToValueAtTime(gain, this.ctx.currentTime + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
    osc.connect(env);
    env.connect(destination ?? this.sfxGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration + 0.02);
  }

  uiClick() {
    this.tone(620, 0.07, 'triangle', 0.05);
  }

  uiConfirm() {
    this.tone(520, 0.08, 'sine', 0.06);
    setTimeout(() => this.tone(780, 0.12, 'sine', 0.05), 70);
  }

  uiError() {
    this.tone(220, 0.16, 'sawtooth', 0.05);
  }

  footstep(running: boolean) {
    this.tone(running ? 120 : 90, 0.06, 'square', 0.035);
  }

  horn() {
    if (!this.ctx || !this.sfxGain) return;
    [392, 494].forEach((freq) => this.tone(freq, 0.35, 'sawtooth', 0.05));
  }

  startEngine() {
    if (!this.ctx || !this.sfxGain || this.engineOsc) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    this.engineOsc = osc;
    this.engineGain = gain;
    this.engineFilter = filter;
    gain.gain.linearRampToValueAtTime(0.06, this.ctx.currentTime + 0.4);
  }

  updateEngine(speedRatio: number) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.engineFilter) return;
    const target = 48 + speedRatio * 180;
    this.engineOsc.frequency.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1800, this.ctx.currentTime, 0.1);
    this.engineGain.gain.setTargetAtTime(0.03 + speedRatio * 0.06, this.ctx.currentTime, 0.2);
  }

  stopEngine() {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const gain = this.engineGain;
    const osc = this.engineOsc;
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
    setTimeout(() => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    }, 300);
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
  }

  setRain(active: boolean) {
    if (!this.ctx || !this.sfxGain) return;
    if (active && !this.rainSource) {
      const length = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.035;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 900;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      source.start();
      this.rainSource = source;
      this.rainGain = gain;
    } else if (!active && this.rainSource) {
      this.rainSource.stop();
      this.rainSource = null;
      this.rainGain = null;
    }
  }

  private startAmbience() {
    if (!this.ctx || !this.musicGain) return;
    // two detuned pads + a slow filter sweep = city ambience
    const pad = this.ctx.createGain();
    pad.gain.value = 0.035;
    pad.connect(this.musicGain);
    [110, 164.81, 220].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const lfo = this.ctx!.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.02;
      const lfoGain = this.ctx!.createGain();
      lfoGain.gain.value = 0.6;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(pad);
      lfo.start();
      osc.start();
    });
  }
}

export const audio = new AudioEngine();
