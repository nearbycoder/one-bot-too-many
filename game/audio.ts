// All sound is made here, from oscillators and noise. No samples.
const N = (n: number) => 440 * 2 ** ((n - 69) / 12);
// Four chords a line, one line per stretch of the story. Root, then voices.
const SONGS = [
  [
    [45, 57, 60, 64],
    [41, 57, 60, 65],
    [48, 55, 60, 64],
    [43, 55, 59, 62],
  ],
  [
    [45, 57, 60, 64, 67],
    [50, 57, 60, 65],
    [43, 55, 59, 62],
    [48, 55, 60, 64, 67],
  ],
  [
    [38, 57, 60, 65],
    [43, 58, 62, 65],
    [46, 58, 62, 65],
    [45, 57, 61, 64],
  ],
  [
    [41, 57, 60, 64, 67],
    [43, 59, 62, 67],
    [45, 60, 64, 67],
    [48, 60, 64, 67, 71],
  ],
];
export class Sound {
  c: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private fx!: GainNode;
  private verb!: ConvolverNode;
  private noise!: AudioBuffer;
  private hum!: GainNode;
  private wind!: GainNode;
  private humF!: BiquadFilterNode;
  private steps!: GainNode;
  levels = { master: 0.8, music: 0.6, effects: 0.8 };
  crowd = 0;
  era = 0;
  night = 0;
  high = 0;
  space = 0;
  private beat = 0;
  private at = 0;
  private last: Record<string, number> = {};
  muted = false;
  start() {
    if (this.c) {
      if (this.c.state === 'suspended') this.c.resume();
      return;
    }
    try {
      this.c = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.c,
      g = (v: number, to: AudioNode) => {
        const n = c.createGain();
        n.gain.value = v;
        n.connect(to);
        return n;
      };
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -14;
    lim.ratio.value = 5;
    lim.connect(c.destination);
    this.master = g(0, lim);
    this.music = g(0.6, this.master);
    this.fx = g(0.8, this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const q = ir.getChannelData(k);
      for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2;
    }
    this.verb = c.createConvolver();
    this.verb.buffer = ir;
    const wet = g(0.35, this.master);
    this.verb.connect(wet);
    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      const o = g(0, this.fx);
      s.connect(b).connect(o);
      s.start();
      return [o, b] as const;
    };
    [this.wind] = loop('bandpass', 340, 0.6);
    [this.hum, this.humF] = loop('lowpass', 150, 1.2);
    [this.steps] = loop('bandpass', 2300, 0.9);
    this.at = c.currentTime + 0.3;
    this.volume();
  }
  volume() {
    if (!this.c) return;
    const t = this.c.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.levels.master, t, 0.08);
    this.music.gain.setTargetAtTime(this.levels.music * 0.8, t, 0.2);
    this.fx.gain.setTargetAtTime(this.levels.effects, t, 0.08);
  }
  private tone(
    f: number,
    at: number,
    len: number,
    v: number,
    type: OscillatorType = 'sine',
    to: AudioNode = this.fx,
    o: { slide?: number; attack?: number; wet?: number; cut?: number } = {},
  ) {
    const c = this.c!,
      s = c.createOscillator(),
      g = c.createGain();
    s.type = type;
    s.frequency.setValueAtTime(f, at);
    if (o.slide) s.frequency.exponentialRampToValueAtTime(f * o.slide, at + len);
    const a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(v, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(len, a + 0.02));
    let n: AudioNode = s;
    if (o.cut) {
      const b = c.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = o.cut;
      s.connect(b);
      n = b;
    }
    n.connect(g);
    g.connect(to);
    if (o.wet) {
      const w = c.createGain();
      w.gain.value = o.wet;
      g.connect(w);
      w.connect(this.verb);
    }
    s.start(at);
    s.stop(at + len + 0.05);
  }
  private hiss(at: number, len: number, v: number, f: number, q = 1, type: BiquadFilterType = 'bandpass', slide = 1) {
    const c = this.c!,
      s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    b.type = type;
    b.frequency.setValueAtTime(f, at);
    if (slide !== 1) b.frequency.exponentialRampToValueAtTime(f * slide, at + len);
    b.Q.value = q;
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(b).connect(g).connect(this.fx);
    s.start(at, Math.random());
    s.stop(at + len + 0.02);
  }
  play(n: string, v = 1, k = 0) {
    if (!this.c || this.c.state !== 'running' || this.muted) return;
    const t = this.c.currentTime,
      gap = { step: 0.09, pick: 0.035, born: 0.05, hit: 0.05, click: 0.03, bark: 0.4 }[n] ?? 0.06;
    if (t - (this.last[n] ?? -9) < gap) return;
    this.last[n] = t;
    const r = 0.94 + Math.random() * 0.12;
    switch (n) {
      case 'step':
        this.hiss(t, 0.05, 0.1 * v, 900 * r, 1.4);
        this.tone(118 * r, t, 0.05, 0.07 * v, 'square', this.fx, { slide: 0.6, cut: 700 });
        break;
      case 'jump':
        this.tone(230 * r, t, 0.2, 0.13, 'triangle', this.fx, { slide: 2.3 });
        this.hiss(t, 0.1, 0.06, 1800);
        break;
      case 'land':
        this.hiss(t, 0.16, 0.2 * v, 260, 0.7, 'lowpass');
        this.tone(96, t, 0.14, 0.18 * v, 'sine', this.fx, { slide: 0.5 });
        break;
      case 'pick': {
        const s = [0, 2, 4, 7, 9, 12, 14, 16][k % 8];
        this.tone(N(76 + s), t, 0.11, 0.085, 'triangle', this.fx, { wet: 0.2 });
        this.tone(N(88 + s), t + 0.02, 0.07, 0.03);
        break;
      }
      case 'hit':
        this.tone(620 * r, t, 0.09, 0.09 * v, 'square', this.fx, { slide: 0.7, cut: 2400 });
        this.tone(1310 * r, t, 0.16, 0.05 * v, 'sine', this.fx, { wet: 0.2 });
        this.hiss(t, 0.05, 0.13 * v, 3200);
        break;
      case 'born': {
        const b = 60 + [0, 4, 7, 11, 14][k % 5];
        [0, 7, 12].forEach((s, i) =>
          this.tone(N(b + s), t + i * 0.055, 0.2, 0.1 * v, i === 2 ? 'square' : 'triangle', this.fx, { wet: 0.3, cut: 2600 }),
        );
        this.hiss(t, 0.1, 0.09 * v, 700, 1, 'lowpass');
        break;
      }
      case 'click':
        this.tone(880, t, 0.035, 0.05, 'square', this.fx, { slide: 0.75, cut: 2000 });
        break;
      case 'open':
        this.tone(330, t, 0.08, 0.06, 'triangle', this.fx, { slide: 1.5 });
        break;
      case 'shut':
        this.tone(480, t, 0.08, 0.05, 'triangle', this.fx, { slide: 0.6 });
        break;
      case 'no':
        this.tone(155, t, 0.12, 0.1, 'square', this.fx, { cut: 600 });
        this.tone(146, t + 0.09, 0.14, 0.1, 'square', this.fx, { cut: 600 });
        break;
      case 'place':
        this.hiss(t, 0.2, 0.22, 420, 0.8, 'lowpass');
        this.tone(140, t, 0.16, 0.16, 'sine', this.fx, { slide: 0.5 });
        this.tone(N(67), t + 0.06, 0.14, 0.07, 'triangle');
        break;
      case 'done':
        [64, 67, 72].forEach((s, i) => this.tone(N(s), t + i * 0.08, 0.3, 0.09 * v, 'triangle', this.fx, { wet: 0.4 }));
        break;
      case 'learn':
        [60, 64, 67, 71, 74].forEach((s, i) => this.tone(N(s), t + i * 0.06, 0.4, 0.075, 'sine', this.fx, { wet: 0.5 }));
        break;
      case 'big':
        [48, 55, 60, 64, 67, 72, 76].forEach((s, i) =>
          this.tone(N(s), t + i * 0.085, 1.6, 0.095, i % 2 ? 'triangle' : 'sawtooth', this.fx, { wet: 0.7, cut: 1900 }),
        );
        this.hiss(t, 1.2, 0.08, 5000, 0.5, 'highpass');
        break;
      case 'hook':
        this.hiss(t, 0.22, 0.16, 1500, 2, 'bandpass', 3);
        this.tone(900, t, 0.1, 0.05, 'sawtooth', this.fx, { slide: 0.4, cut: 3000 });
        break;
      case 'fly':
        this.hiss(t, 0.5, 0.14, 500, 0.8, 'bandpass', 2.4);
        break;
      case 'drop':
        [72, 67].forEach((s, i) => this.tone(N(s), t + i * 0.06, 0.13, 0.08, 'triangle'));
        this.hiss(t, 0.18, 0.11, 700, 0.8);
        break;
      case 'bark': {
        const b = 300 + (k % 9) * 46,
          m = 2 + (k % 3);
        for (let i = 0; i < m; i++)
          this.tone(b * (1 + Math.sin(k * 3.1 + i * 2) * 0.35), t + i * 0.085, 0.075, 0.055 * v, 'square', this.fx, {
            slide: 1.25 - (i % 2) * 0.5,
            cut: 1700,
          });
        break;
      }
      case 'bad':
        [57, 56, 53].forEach((s, i) => this.tone(N(s), t + i * 0.16, 0.3, 0.09, 'sawtooth', this.fx, { cut: 900, wet: 0.3 }));
        break;
      case 'good':
        [67, 72, 76, 79].forEach((s, i) => this.tone(N(s), t + i * 0.09, 0.35, 0.07, 'triangle', this.fx, { wet: 0.5 }));
        break;
      case 'launch':
        this.hiss(t, 5, 0.3, 130, 0.5, 'lowpass', 4);
        break;
      case 'shutter':
        this.hiss(t, 0.04, 0.2, 3500);
        this.hiss(t + 0.09, 0.05, 0.16, 2600);
        break;
      case 'collapse':
        for (let i = 0; i < 9; i++)
          this.tone(N(36 + i * 7), t + i * 0.12, 4.5 - i * 0.2, 0.08, 'sine', this.fx, { wet: 0.9, slide: 0.5 });
        this.hiss(t, 4, 0.2, 3000, 0.4, 'lowpass', 0.02);
        break;
    }
  }
  /** The band gets bigger as the settlement does. */
  frame() {
    const c = this.c;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime,
      k = 0.4;
    this.wind.gain.setTargetAtTime((0.035 + this.high * 0.11) * (1 - this.space), t, k);
    this.hum.gain.setTargetAtTime(Math.min(0.17, this.crowd * 0.03) * (1 - this.high * 0.6) * (1 - this.space), t, k);
    this.humF.frequency.setTargetAtTime(110 + this.crowd * 26, t, k);
    this.steps.gain.setTargetAtTime(
      Math.min(0.03, Math.max(0, this.crowd - 1) * 0.008) * (0.6 + 0.4 * Math.sin(t * 11)) * (1 - this.high) * (1 - this.space),
      t,
      0.05,
    );
    if (this.levels.music <= 0) {
      this.at = Math.max(this.at, t);
      return;
    }
    const tempo = 60 / (72 + Math.min(this.era, 6) * 5) / 2;
    if (this.at < t - 0.5) this.at = t + 0.05;
    while (this.at < t + 0.25) {
      this.bar(this.beat++, this.at, tempo);
      this.at += tempo;
    }
  }
  private bar(b: number, at: number, q: number) {
    const song = SONGS[Math.min(3, Math.floor(this.era / 2))],
      ch = song[(b >> 4) & 3],
      s = b & 15,
      sec = (b >> 6) & 3,
      to = this.music,
      size = this.crowd,
      quiet = this.night * 0.4;
    if (s === 0)
      for (const n of ch.slice(1)) {
        this.tone(N(n), at, q * 17, 0.036, 'sawtooth', to, { attack: q * 5, wet: 0.7, cut: 520 + size * 90 });
        this.tone(N(n) * 1.004, at, q * 17, 0.026, 'triangle', to, { attack: q * 4, wet: 0.6 });
      }
    // One finger on a toy piano, from the first minute.
    const pat = [0, -1, 2, -1, 1, -1, 3, 2, -1, 1, -1, 2, 0, -1, -1, 1][(s + sec * 5) & 15];
    if (pat >= 0 && !(quiet > 0.2 && s % 4)) {
      const v = ch.slice(1),
        n = v[pat % v.length] + 12 + (pat > 2 ? 12 : 0);
      this.tone(N(n), at, 0.55, 0.05, 'sine', to, { wet: 0.8 });
      this.tone(N(n) * 3, at, 0.12, 0.009, 'sine', to);
    }
    if (size > 0.9 && (s === 0 || s === 6 || s === 10)) this.tone(N(ch[0]), at, q * 3, 0.115, 'triangle', to, { cut: 420 });
    if (size > 1.6 && s % 4 === 2) this.tick(at, 0.02 + 0.01 * (s % 8 === 6 ? 1 : 0), 7200);
    if (size > 2.2 && (s === 0 || s === 8)) this.tone(105, at, 0.17, 0.2, 'sine', to, { slide: 0.42 });
    if (size > 2.8 && (s === 4 || s === 12)) this.tick(at, 0.05, 1900, 0.13);
    if (size > 3.6 && s % 2 === 0) {
      const v = ch.slice(1);
      this.tone(N(v[(s >> 1) % v.length] + (s % 8 > 3 ? 12 : 0)), at, 0.13, 0.021, 'square', to, { cut: 1500, wet: 0.4 });
    }
    if (size > 5 && s % 8 === 0) {
      const v = ch.slice(1);
      this.tone(N(v[(sec + (s >> 3)) % v.length] + 12), at, q * 7, 0.026, 'sawtooth', to, { attack: 0.12, cut: 1700, wet: 0.9 });
    }
  }
  private tick(at: number, v: number, f: number, len = 0.045) {
    const c = this.c!,
      s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = 0.8;
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(b).connect(g).connect(this.music);
    s.start(at, Math.random());
    s.stop(at + len + 0.02);
  }
}
