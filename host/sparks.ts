// A small pool of particles. Kinds: 0 glow, 1 smoke, 2 chip, 3 rope, 4 ring.
const MAX = 2400;
export class Sparks {
  readonly data = new Float32Array(MAX * 12);
  private p: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    s: number;
    grow: number;
    g: number;
    drag: number;
    life: number;
    age: number;
    k: number;
    r: number;
    gr: number;
    b: number;
    a: number;
  }[] = [];
  extra: number[][] = [];
  count = 0;
  quality = 1;
  add(o: Partial<Sparks['p'][0]> & { x: number; y: number; z: number }) {
    if (this.p.length >= MAX - 40) this.p.shift();
    this.p.push({
      vx: 0,
      vy: 0,
      vz: 0,
      s: 0.1,
      grow: 0,
      g: 0,
      drag: 1,
      life: 1,
      age: 0,
      k: 0,
      r: 1,
      gr: 0.6,
      b: 0.2,
      a: 1,
      ...o,
    });
  }
  burst(
    x: number,
    y: number,
    z: number,
    n: number,
    c: number[],
    o: { speed?: number; up?: number; s?: number; life?: number; k?: number; g?: number } = {},
  ) {
    n = Math.ceil(n * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        q = Math.random() * (o.speed ?? 3);
      this.add({
        x,
        y,
        z,
        vx: Math.cos(a) * q,
        vz: Math.sin(a) * q,
        vy: (o.up ?? 3) * (0.4 + Math.random()),
        s: (o.s ?? 0.08) * (0.6 + Math.random() * 0.8),
        g: o.g ?? 9,
        life: (o.life ?? 0.7) * (0.6 + Math.random() * 0.7),
        k: o.k ?? 0,
        r: c[0],
        gr: c[1],
        b: c[2],
      });
    }
  }
  dust(x: number, y: number, z: number, n: number, s = 0.4) {
    for (let i = 0; i < n * this.quality; i++) {
      const a = Math.random() * 6.283;
      this.add({
        x: x + Math.cos(a) * 0.3,
        y: y + 0.15,
        z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * 1.4,
        vz: Math.sin(a) * 1.4,
        vy: 0.5,
        s,
        grow: 0.9,
        drag: 3,
        life: 0.7,
        k: 1,
        r: 0.62,
        gr: 0.44,
        b: 0.33,
        a: 0.32,
      });
    }
  }
  smoke(x: number, y: number, z: number, s: number, dark: number) {
    this.add({
      x,
      y,
      z,
      vx: 0.9 + Math.random() * 0.5,
      vy: 2.2 + Math.random(),
      vz: 0.3,
      s,
      grow: s * 0.7,
      drag: 0.15,
      life: 5 + Math.random() * 2,
      k: 1,
      r: dark,
      gr: dark,
      b: dark * 1.03,
      a: 0.34,
    });
  }
  confetti(x: number, y: number, z: number, n: number) {
    const cs = [
      [1, 0.44, 0.1],
      [0.1, 0.55, 0.52],
      [0.96, 0.75, 0.2],
      [0.95, 0.9, 0.8],
    ];
    for (let i = 0; i < n * this.quality; i++)
      this.burst(x, y, z, 1, cs[i & 3], { speed: 7, up: 11, s: 0.11, life: 2.4, k: 2, g: 8 });
  }
  rope(a: number[], b: number[], w: number, c: number[], alpha = 1, k = 3) {
    this.extra.push([a[0], a[1], a[2], w, b[0], b[1], b[2], k, c[0], c[1], c[2], alpha]);
  }
  ring(x: number, y: number, z: number, s: number, c: number[], life = 0.6) {
    this.add({ x, y, z, s: s * 0.2, grow: s * 1.6, life, k: 4, r: c[0], gr: c[1], b: c[2] });
  }
  step(dt: number) {
    let n = 0;
    const d = this.data;
    const live: typeof this.p = [];
    for (const q of this.p) {
      q.age += dt;
      if (q.age >= q.life) continue;
      const k = Math.exp(-q.drag * dt);
      q.vx *= k;
      q.vz *= k;
      q.vy = q.vy * k - q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      q.s += q.grow * dt;
      const t = q.age / q.life,
        a = q.a * (q.k === 1 ? Math.min(1, t * 6) * (1 - t) : 1 - t * t);
      d.set(
        [q.x, q.y, q.z, q.k === 2 ? q.s * Math.abs(Math.cos(q.age * 9 + q.x)) : q.s, q.x, q.y, q.z, q.k, q.r, q.gr, q.b, a],
        n++ * 12,
      );
      live.push(q);
    }
    this.p = live;
    for (const e of this.extra) if (n < MAX) d.set(e, n++ * 12);
    this.extra = [];
    this.count = n;
  }
}
export const SPARK_MAX = MAX;
