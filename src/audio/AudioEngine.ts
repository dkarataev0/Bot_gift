/**
 * Procedural audio: every sound is synthesised once into an AudioBuffer with
 * OfflineAudioContext (original sounds, zero asset weight) and then played
 * from buffers. Includes a voice limiter so dozens of coins never produce noise.
 */
type SfxName =
  | 'hit0' | 'hit1' | 'hit2' | 'hit3' | 'hit4'
  | 'clink' | 'bounce' | 'cash' | 'buy' | 'upgrade' | 'merge' | 'levelup'
  | 'reward' | 'click' | 'error' | 'gen' | 'crit' | 'event' | 'zap';

const SR = 32000;

type Synth = (ctx: OfflineAudioContext, out: AudioNode) => void;

function env(ctx: BaseAudioContext, g: GainNode, t0: number, a: number, peak: number, d: number) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone(ctx: BaseAudioContext, out: AudioNode, type: OscillatorType, f: number, t0: number, a: number, peak: number, d: number, fEnd?: number) {
  if (f >= ctx.sampleRate * 0.45) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t0 + a + d);
  env(ctx, g, t0, a, peak, d);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + a + d + 0.02);
}

function noise(ctx: BaseAudioContext, out: AudioNode, t0: number, dur: number, peak: number, filterType: BiquadFilterType, freq: number, q = 1) {
  const len = Math.ceil(dur * ctx.sampleRate);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(ctx, g, t0, 0.002, peak, dur);
  src.connect(f).connect(g).connect(out);
  src.start(t0);
}

/** Metallic coin "clink" = inharmonic partials (like a struck disc). */
function metal(ctx: BaseAudioContext, out: AudioNode, f: number, t0: number, peak: number, decay: number, partials = [1, 2.76, 5.4, 8.93]) {
  partials.forEach((p, i) => {
    if (f * p < ctx.sampleRate * 0.45) tone(ctx, out, 'sine', f * p, t0, 0.002, peak / (i + 1.2), decay / (1 + i * 0.6));
  });
}

const SYNTHS: Record<SfxName, [number, Synth]> = {
  hit0: [0.25, (c, o) => { metal(c, o, 1250, 0, 0.35, 0.18); noise(c, o, 0, 0.03, 0.15, 'highpass', 3000); }],
  hit1: [0.3, (c, o) => { metal(c, o, 1500, 0, 0.35, 0.24); noise(c, o, 0, 0.03, 0.12, 'highpass', 4000); }],
  hit2: [0.4, (c, o) => { metal(c, o, 1760, 0, 0.32, 0.3, [1, 2, 3.01, 4.2]); tone(c, o, 'triangle', 3520, 0.01, 0.002, 0.08, 0.25); }],
  hit3: [0.5, (c, o) => { metal(c, o, 2093, 0, 0.3, 0.38, [1, 2, 3, 4.5]); tone(c, o, 'sine', 4186, 0.02, 0.002, 0.12, 0.4); }],
  hit4: [0.7, (c, o) => {
    metal(c, o, 1568, 0, 0.28, 0.5, [1, 1.5, 2, 3]);
    tone(c, o, 'sine', 3136, 0.03, 0.005, 0.12, 0.5);
    tone(c, o, 'sine', 4699, 0.06, 0.005, 0.08, 0.5);
  }],
  clink: [0.12, (c, o) => metal(c, o, 2600, 0, 0.12, 0.08)],
  bounce: [0.2, (c, o) => { tone(c, o, 'square', 180, 0, 0.002, 0.15, 0.08, 90); noise(c, o, 0, 0.05, 0.1, 'bandpass', 900, 2); }],
  cash: [0.6, (c, o) => {
    noise(c, o, 0, 0.08, 0.25, 'bandpass', 2500, 1.5);
    metal(c, o, 2637, 0.08, 0.25, 0.4, [1, 2, 3]);
    metal(c, o, 3136, 0.16, 0.25, 0.4, [1, 2, 3]);
  }],
  buy: [0.35, (c, o) => { tone(c, o, 'square', 523, 0, 0.005, 0.12, 0.08); tone(c, o, 'square', 784, 0.07, 0.005, 0.12, 0.15); }],
  upgrade: [0.6, (c, o) => {
    [523, 659, 784, 1047].forEach((f, i) => tone(c, o, 'square', f, i * 0.06, 0.005, 0.1, 0.18));
    noise(c, o, 0.2, 0.3, 0.05, 'highpass', 6000);
  }],
  merge: [0.8, (c, o) => {
    tone(c, o, 'sawtooth', 220, 0, 0.25, 0.08, 0.05, 880);
    noise(c, o, 0, 0.3, 0.08, 'bandpass', 1200, 0.7);
    metal(c, o, 1568, 0.28, 0.35, 0.45, [1, 2, 3, 4]);
    tone(c, o, 'sine', 3136, 0.3, 0.005, 0.15, 0.4);
  }],
  levelup: [1.4, (c, o) => {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(c, o, 'square', f, i * 0.09, 0.005, 0.11, 0.22));
    tone(c, o, 'triangle', 262, 0, 0.02, 0.15, 1.2);
    noise(c, o, 0.6, 0.6, 0.05, 'highpass', 7000);
  }],
  reward: [0.7, (c, o) => { [1319, 1568, 2093, 2637].forEach((f, i) => metal(c, o, f, i * 0.07, 0.18, 0.3, [1, 2])); }],
  click: [0.08, (c, o) => { tone(c, o, 'square', 900, 0, 0.002, 0.08, 0.03, 600); }],
  error: [0.3, (c, o) => { tone(c, o, 'square', 150, 0, 0.005, 0.12, 0.12); tone(c, o, 'square', 110, 0.12, 0.005, 0.12, 0.15); }],
  gen: [0.18, (c, o) => { noise(c, o, 0, 0.08, 0.12, 'lowpass', 500); tone(c, o, 'square', 70, 0, 0.003, 0.08, 0.08, 40); }],
  crit: [0.6, (c, o) => {
    tone(c, o, 'square', 1047, 0, 0.003, 0.12, 0.1);
    tone(c, o, 'square', 1568, 0.05, 0.003, 0.12, 0.1);
    metal(c, o, 2093, 0.1, 0.3, 0.4, [1, 2, 3]);
  }],
  event: [1.2, (c, o) => {
    for (let i = 0; i < 4; i++) tone(c, o, 'square', i % 2 ? 880 : 660, i * 0.18, 0.01, 0.1, 0.16);
    tone(c, o, 'sawtooth', 110, 0, 0.05, 0.08, 1.0);
  }],
  zap: [0.3, (c, o) => { noise(c, o, 0, 0.2, 0.25, 'bandpass', 4000, 3); tone(c, o, 'sawtooth', 2000, 0, 0.002, 0.08, 0.15, 300); }],
};

/** Per-sound limits: [max simultaneous voices, min interval ms]. */
const LIMITS: Partial<Record<SfxName, [number, number]>> = {
  hit0: [4, 35], hit1: [4, 35], hit2: [3, 50], hit3: [3, 60], hit4: [2, 80],
  clink: [3, 60], bounce: [3, 50], gen: [1, 90], zap: [2, 80], crit: [2, 120], cash: [2, 120],
};
const MAX_VOICES = 14;

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private buffers = new Map<SfxName, AudioBuffer>();
  private voices = new Map<SfxName, number>();
  private lastPlay = new Map<SfxName, number>();
  private totalVoices = 0;
  private musicSrc: AudioBufferSourceNode | null = null;
  private musicBuffer: AudioBuffer | null = null;
  private paused = false;
  sfxOn = true;
  musicOn = true;
  sfxVol = 0.8;
  musicVol = 0.5;

  /** Creates the context. Browsers require a user gesture before audio plays; call unlock() on first input. */
  async init(): Promise<void> {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.sfxBus.connect(comp);
    this.musicBus.connect(comp);
    comp.connect(this.master).connect(this.ctx.destination);
    this.applyVolumes();
    await Promise.all((Object.keys(SYNTHS) as SfxName[]).map((k) => this.render(k)));
  }

  private async render(name: SfxName): Promise<void> {
    const [dur, fn] = SYNTHS[name];
    try {
      const off = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
      fn(off, off.destination);
      this.buffers.set(name, await off.startRendering());
    } catch (e) {
      console.warn('[audio] render failed', name, e);
    }
  }

  unlock(): void {
    if (this.ctx && this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume();
    if (this.musicOn && !this.musicSrc) void this.startMusic();
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    this.sfxBus.gain.value = this.sfxOn ? this.sfxVol * 0.9 : 0;
    this.musicBus.gain.value = this.musicOn ? this.musicVol * 0.45 : 0;
    if (this.musicOn && !this.musicSrc && this.ctx.state === 'running') void this.startMusic();
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  play(name: SfxName, opts: { rate?: number; vol?: number; pan?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn || this.paused || ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const [maxV, minGap] = LIMITS[name] ?? [4, 20];
    const now = performance.now();
    if ((this.voices.get(name) ?? 0) >= maxV || now - (this.lastPlay.get(name) ?? 0) < minGap || this.totalVoices >= MAX_VOICES) return;
    this.lastPlay.set(name, now);
    this.voices.set(name, (this.voices.get(name) ?? 0) + 1);
    this.totalVoices++;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = opts.vol ?? 1;
    let node: AudioNode = src.connect(g);
    if (opts.pan !== undefined && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      node = node.connect(p);
    }
    node.connect(this.sfxBus);
    src.onended = () => {
      this.voices.set(name, (this.voices.get(name) ?? 1) - 1);
      this.totalVoices--;
    };
    src.start();
  }

  /** Coin hit sound by tier: timbre group + pitch. */
  hit(tier: number, pan: number, crit: boolean): void {
    const group = Math.min(4, Math.floor(tier / 3));
    const rate = 1 + (tier % 3) * 0.06 + (Math.random() - 0.5) * 0.05;
    this.play(`hit${group}` as SfxName, { rate, vol: 0.55, pan });
    if (crit) this.play('crit', { vol: 0.6 });
  }

  // ------------------------------------------------------------- music
  private async startMusic(): Promise<void> {
    if (!this.ctx || this.musicSrc) return;
    if (!this.musicBuffer) this.musicBuffer = await renderMusic();
    if (!this.musicBuffer || this.musicSrc || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    src.connect(this.musicBus);
    src.start();
    this.musicSrc = src;
  }
}

/** Calm industrial electronic loop (8 bars, 96 BPM, A minor), rendered once. */
async function renderMusic(): Promise<AudioBuffer | null> {
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 8;
  const dur = bars * 4 * beat;
  const sr = 22050;
  try {
    const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    const out = ctx.createGain();
    out.gain.value = 0.8;
    // simple feedback delay for space
    const delay = ctx.createDelay(1);
    delay.delayTime.value = beat * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(ctx.destination);
    out.connect(ctx.destination);

    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    for (let bar = 0; bar < bars; bar++) {
      const t0 = bar * 4 * beat;
      const ch = chords[bar % 4];
      // pad
      for (const n of ch) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = midi(n);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.045, t0 + beat);
        g.gain.linearRampToValueAtTime(0.0001, t0 + 4 * beat);
        o.connect(g).connect(out);
        o.start(t0);
        o.stop(t0 + 4 * beat + 0.05);
      }
      for (let b = 0; b < 4; b++) {
        const tb = t0 + b * beat;
        // kick on 1 and 3
        if (b % 2 === 0) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.frequency.setValueAtTime(120, tb);
          o.frequency.exponentialRampToValueAtTime(40, tb + 0.15);
          g.gain.setValueAtTime(0.35, tb);
          g.gain.exponentialRampToValueAtTime(0.001, tb + 0.25);
          o.connect(g).connect(out);
          o.start(tb);
          o.stop(tb + 0.3);
        }
        // metallic hat on offbeats + clank on 4
        noise(ctx, out, tb + beat / 2, 0.05, 0.05, 'highpass', 7000);
        if (b === 3) noise(ctx, delay, tb, 0.12, 0.06, 'bandpass', 1800, 4);
        // bass: root 8ths
        for (let e = 0; e < 2; e++) {
          const te = tb + e * beat / 2;
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = midi(ch[0] - 24 + (e === 1 && b === 3 ? 7 : 0));
          const f = ctx.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.value = 420;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, te);
          g.gain.exponentialRampToValueAtTime(0.1, te + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, te + beat / 2 * 0.9);
          o.connect(f).connect(g).connect(out);
          o.start(te);
          o.stop(te + beat / 2);
        }
        // arpeggio pluck (into delay)
        if (bar >= 2) {
          const n = ch[(b + bar) % 3] + 12;
          const o = ctx.createOscillator();
          o.type = 'square';
          o.frequency.value = midi(n);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, tb + beat / 4);
          g.gain.exponentialRampToValueAtTime(0.03, tb + beat / 4 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, tb + beat / 4 + 0.2);
          o.connect(g);
          g.connect(out);
          g.connect(delay);
          o.start(tb + beat / 4);
          o.stop(tb + beat / 4 + 0.25);
        }
      }
    }
    return await ctx.startRendering();
  } catch (e) {
    console.warn('[audio] music render failed', e);
    return null;
  }
}
