// Synthesized sound effects — WebAudio oscillators/noise, no samples.
// All sounds are original procedurals (wiki/09 catalogs 125 retail events;
// we cover the gameplay-critical subset — full mapping is M9 polish).

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume = 0.7;
  private lastPlay: Record<string, number> = {};

  /** Lazily create/resume the AudioContext (must be called from a gesture once). */
  private ensure(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  /** Rate-limit identical sfx to avoid machine-gun noise. */
  private gate(key: string, ms: number): boolean {
    const now = performance.now();
    if (now - (this.lastPlay[key] ?? 0) < ms) return false;
    this.lastPlay[key] = now;
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.08, slide = 0): void {
    const ctx = this.ensure(); if (!ctx || !this.master) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(ctx.currentTime + dur);
  }

  private noise(dur: number, vol = 0.12, lowpass = 1200): void {
    const ctx = this.ensure(); if (!ctx || !this.master) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
  }

  // ---- named events ----
  select() { if (this.gate('sel', 60)) this.tone(660, 0.05, 'square', 0.05); }
  move() { if (this.gate('mv', 120)) this.tone(440, 0.06, 'triangle', 0.05); }
  gather() { if (this.gate('ga', 200)) this.noise(0.08, 0.05, 3000); }
  build() { if (this.gate('bd', 300)) { this.tone(220, 0.1, 'square', 0.07); this.noise(0.12, 0.06, 800); } }
  research() { if (this.gate('rs', 500)) { this.tone(523, 0.12, 'sine', 0.07); setTimeout(() => this.tone(784, 0.15, 'sine', 0.07), 110); } }
  cast() { if (this.gate('cs', 200)) this.tone(330, 0.25, 'sawtooth', 0.05, 440); }
  hit() { if (this.gate('hit', 90)) this.noise(0.07, 0.09, 2000); }
  death() { if (this.gate('dd', 150)) this.tone(160, 0.3, 'sawtooth', 0.07, -110); }
  birth() { if (this.gate('br', 300)) { this.tone(523, 0.1, 'sine', 0.06); setTimeout(() => this.tone(659, 0.12, 'sine', 0.06), 100); } }
  error() { if (this.gate('er', 200)) this.tone(140, 0.15, 'square', 0.07); }
  fanfare(won: boolean): void {
    if (won) { this.tone(523, 0.2, 'triangle', 0.09); setTimeout(() => this.tone(659, 0.2, 'triangle', 0.09), 180); setTimeout(() => this.tone(784, 0.35, 'triangle', 0.1), 360); }
    else this.tone(220, 0.5, 'sawtooth', 0.08, -120);
  }

  /**
   * Dispatch a retail sound-event ID (see data/sound-events.json, wiki/09)
   * to a synthesized approximation. Inactive retail events still map — the
   * synth has no sample budget — but every ID resolves to *some* sound.
   */
  playEvent(id: string): void {
    const s = id.toLowerCase();
    if (s.includes('death') || s.includes('ouch')) return this.death();
    if (s.includes('explosion') || s.includes('impact') || s.includes('boom')
      || s.includes('collapse') || s.includes('earthquake')) {
      if (this.gate('ex', 120)) { this.noise(0.4, 0.13, 500); this.tone(70, 0.4, 'sine', 0.09, -40); }
      return;
    }
    if (s.includes('ritual_volcano') || s.includes('meteor')) return this.playEvent('SOUND_EXPLOSION');
    if (s.includes('zap') || s.includes('lightning')) {
      if (this.gate('zp', 150)) { this.tone(1400, 0.15, 'sawtooth', 0.05, -1200); this.noise(0.1, 0.05, 4000); }
      return;
    }
    if (s.includes('ritual_') || s.includes('spell_') || s.includes('magic') || s.includes('transformation')) return this.cast();
    if (s.includes('splash')) { if (this.gate('sp', 150)) this.noise(0.15, 0.06, 1600); return; }
    if (s.includes('glop')) { if (this.gate('gl', 200)) this.tone(220, 0.12, 'sine', 0.06, -120); return; }
    if (s.includes('flap') || s.includes('wing') || s.includes('whuf') || s.includes('beeswing')) {
      if (this.gate('fl', 150)) this.tone(280, 0.09, 'sawtooth', 0.035, 240); return;
    }
    if (s.includes('swing') || s.includes('javelin') || s.includes('whoosh')) {
      if (this.gate('wh', 120)) this.noise(0.1, 0.05, 2600); return;
    }
    if (s.includes('thump')) { if (this.gate('th', 150)) this.tone(95, 0.15, 'sine', 0.08, -25); return; }
    if (s.includes('signpost')) return this.build();
    if (s.includes('build_finish') || s.includes('magic_build')) return this.research();
    if (s.includes('hatch')) return this.birth();
    if (s.includes('select')) return this.select();
    if (s.includes('_yes') || s.includes('love')) return this.birth();
    if (s.includes('_no')) { if (this.gate('no', 200)) this.tone(180, 0.1, 'square', 0.05); return; }
    if (s.includes('button') || s.includes('tab_change')) return this.select();
    if (s.includes('squeaky')) { if (this.gate('sq', 300)) this.tone(900, 0.1, 'square', 0.035, -500); return; }
    if (s.includes('burning') || s.includes('catfire') || s.includes('torch')) {
      if (this.gate('bf', 200)) this.noise(0.2, 0.045, 900); return;
    }
    if (s.includes('treefall') || s.includes('woodcollapse') || s.includes('stonecollapse')) {
      if (this.gate('rm', 400)) this.noise(0.35, 0.08, 350); return;
    }
    if (s.includes('manadamage')) return this.error();
    if (s.includes('eating') || s.includes('rex') || s.includes('yak') || s.includes('tarpit') || s.includes('tarsuck')) {
      if (this.gate('an', 250)) this.tone(140 + Math.random() * 60, 0.14, 'triangle', 0.05, -60); return;
    }
    if (s.includes('chop') || s.includes('damage')) {
      if (this.gate('dm', 140)) this.hit(); return;
    }
    // fallback: quiet UI blip so every event ID still produces feedback
    this.select();
  }

  // ---- generative ambient music (original design) ----
  // Slow evolving pad: two detuned sines through a lowpass with a gentle
  // LFO on the filter cutoff. Starts on first user gesture.
  private musicNodes: { osc: OscillatorNode; gain: GainNode }[] = [];
  private musicOn = false;

  startMusic(): void {
    if (this.musicOn) return;
    const ctx = this.ensure(); if (!ctx || !this.master) return;
    this.musicOn = true;
    const notes = [110, 164.8, 220, 277.2]; // A2 E3 A3 C#4 — dark ambient
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 ? 'sine' : 'triangle';
      osc.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      const g = ctx.createGain();
      g.gain.value = 0.012;
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass'; flt.frequency.value = 500 + i * 120;
      // slow LFO on gain for breathing
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.017;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.006;
      lfo.connect(lfoG); lfoG.connect(g.gain);
      osc.connect(flt); flt.connect(g); g.connect(this.master!);
      osc.start(); lfo.start();
      this.musicNodes.push({ osc, gain: g });
    });
  }
}
