// The Blood engine, as the browser and the tests see it. All state lives in
// WebAssembly memory; this file only finds it.
import { LAYOUT, K } from './abi.ts';
import type { Colony, Hero, Input, Land, Nav, Scatter, Swarm, Town, View } from './abi.ts';

type Name = keyof typeof LAYOUT;
const ARRAYS: Record<string, any> = {
  f64: Float64Array,
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  u8: Uint8Array,
  Num: Float64Array,
};

/** Live accessors over one struct. Scalars read and write through a DataView. */
function bind<T>(memory: WebAssembly.Memory, name: Name, at: number): T {
  const out: any = {};
  let buffer = memory.buffer;
  let view = new DataView(buffer);
  const cache: Record<string, any> = {};
  const fresh = () => {
    if (buffer === memory.buffer) return;
    buffer = memory.buffer;
    view = new DataView(buffer);
    for (const k in cache) delete cache[k];
  };
  for (const [key, f] of Object.entries(LAYOUT[name].fields)) {
    const [off, type, n] = f as unknown as [number, string, number];
    const p = at + off;
    if (n || type === 'Num') {
      const len = type === 'Num' ? (n || 1) * 2 : n;
      Object.defineProperty(out, key, {
        enumerable: true,
        get() {
          fresh();
          return (cache[key] ??= new ARRAYS[type](buffer, p, len));
        },
      });
    } else {
      const g = { f64: 'Float64', f32: 'Float32', u32: 'Uint32', i32: 'Int32', u16: 'Uint16', u8: 'Uint8' }[type]!;
      Object.defineProperty(out, key, {
        enumerable: true,
        get() {
          fresh();
          return (view as any)[`get${g}`](p, true);
        },
        set(v: number) {
          fresh();
          (view as any)[`set${g}`](p, v, true);
        },
      });
    }
  }
  return out;
}

export type N = readonly [m: number, e: number];
export const val = (n: N) => (n[0] === 0 ? 0 : n[1] > 300 ? 1e300 : n[1] < -300 ? 0 : n[0] * 10 ** n[1]);
export const log10 = (n: N) => (n[0] > 0 ? Math.log10(n[0]) + n[1] : 0);
export const ge = (a: N, b: N) => (b[0] <= 0 ? true : a[0] <= 0 ? false : log10(a) >= log10(b) - 1e-12);

export async function loadEngine(source: BufferSource | Response | Promise<Response>, bots: number = K.BOTS, seen = 150000) {
  const bytes =
    source instanceof ArrayBuffer || ArrayBuffer.isView(source)
      ? source
      : await (await (source as Promise<Response>)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes as BufferSource, {});
  return new Engine(instance.exports as any, bots, seen);
}

export class Engine {
  readonly x: Record<string, (...a: any[]) => any>;
  readonly memory: WebAssembly.Memory;
  readonly p: Record<
    'colony' | 'town' | 'land' | 'nav' | 'swarm' | 'hero' | 'view' | 'scatter' | 'input' | 'num' | 'out' | 'tile',
    number
  >;
  readonly colony: Colony;
  readonly town: Town;
  readonly land: Land;
  readonly nav: Nav;
  readonly swarm: Swarm;
  readonly hero: Hero;
  readonly view: View;
  readonly scatter: Scatter;
  readonly input: Input;
  readonly room: number;
  #out: Uint8Array | null = null;
  constructor(x: any, _bots: number, seen: number) {
    this.x = x;
    this.memory = x.memory;
    this.room = seen;
    const a = (n: number) => x.blood_alloc(n, 16) >>> 0;
    const s = (n: Name) => a(LAYOUT[n].size);
    this.p = {
      colony: s('Colony'),
      town: s('Town'),
      land: s('Land'),
      nav: s('Nav'),
      swarm: s('Swarm'),
      hero: s('Hero'),
      view: s('View'),
      scatter: s('Scatter'),
      input: s('Input'),
      num: a(16),
      out: a(seen * 32),
      tile: a(3663 * 4),
    };
    for (const [k, n] of [
      ['colony', 'Colony'],
      ['town', 'Town'],
      ['land', 'Land'],
      ['nav', 'Nav'],
      ['swarm', 'Swarm'],
      ['hero', 'Hero'],
      ['view', 'View'],
      ['scatter', 'Scatter'],
    ] as const) {
      const real = x[`obm_sizeof_${k}`]() >>> 0;
      if (real !== LAYOUT[n].size)
        throw Error(`Engine and host disagree about ${n}: ${real} against ${LAYOUT[n].size}. Rebuild with npm run engine.`);
    }
    const m = this.memory;
    this.colony = bind(m, 'Colony', this.p.colony);
    this.town = bind(m, 'Town', this.p.town);
    this.land = bind(m, 'Land', this.p.land);
    this.nav = bind(m, 'Nav', this.p.nav);
    this.swarm = bind(m, 'Swarm', this.p.swarm);
    this.hero = bind(m, 'Hero', this.p.hero);
    this.view = bind(m, 'View', this.p.view);
    this.scatter = bind(m, 'Scatter', this.p.scatter);
    this.input = bind(m, 'Input', this.p.input);
  }
  /** Scalar Num fields arrive as two-element arrays. */
  num(field: keyof Colony): N {
    const v = this.colony[field] as unknown as Float64Array;
    return [v[0], v[1]];
  }
  at(field: keyof Colony, i: number): N {
    const v = this.colony[field] as unknown as Float64Array;
    return [v[i * 2], v[i * 2 + 1]];
  }

  begin(seed: number, planet = 0) {
    const p = this.p;
    this.x.obm_land(p.land, seed >>> 0, planet >>> 0);
    this.x.obm_begin(p.colony, p.town, p.land, p.nav, p.swarm, p.hero, p.scatter, seed >>> 0);
  }
  wake() {
    const p = this.p;
    this.x.obm_wake(p.colony, p.town, p.land, p.nav, p.swarm, p.scatter);
  }
  tick(dt: number) {
    this.x.obm_tick(this.p.colony, dt);
    return this.x.obm_raise(this.p.colony, this.p.town, dt) as number;
  }
  step(dt: number) {
    const p = this.p;
    this.x.obm_step(p.colony, p.town, p.land, p.nav, p.swarm, p.hero, p.input, dt);
  }
  away(seconds: number, steps: number) {
    const p = this.p;
    this.x.obm_away(p.colony, p.town, p.land, seconds, steps);
  }
  props(x: number, z: number, budget: number) {
    return this.x.obm_props(this.p.scatter, this.p.land, x, z, budget) as number;
  }
  emit() {
    const p = this.p;
    return this.x.obm_emit(p.view, p.swarm, p.colony, p.town, p.land, p.scatter, p.hero, p.out, this.room * 8) >>> 0;
  }
  get out() {
    if (!this.#out || this.#out.buffer !== this.memory.buffer)
      this.#out = new Uint8Array(this.memory.buffer, this.p.out, this.room * 32);
    return this.#out;
  }
  ask(kind: number, i = 0, k = 0): N {
    this.x.obm_ask(this.p.colony, kind, i, k, this.p.num);
    const v = new Float64Array(this.memory.buffer, this.p.num, 2);
    return [v[0], v[1]];
  }
  open(kind: number, i: number) {
    return !!this.x.obm_open(this.p.colony, kind, i);
  }
  replicate() {
    return !!this.x.obm_replicate(this.p.colony, this.p.hero, this.p.swarm);
  }
  build(kind: number, at = 0xffffffff) {
    return this.x.obm_build(this.p.colony, this.p.town, this.p.land, kind, at) as number;
  }
  fits(kind: number, gx: number, gz: number, flip: boolean) {
    return !!this.x.obm_fits(this.p.town, this.p.land, kind, gx, gz, flip ? 1 : 0);
  }
  suggest(kind: number) {
    return this.x.obm_suggest(this.p.town, this.p.land, kind) >>> 0;
  }
  demolish(i: number) {
    return !!this.x.obm_demolish(this.p.colony, this.p.town, i);
  }
  learn(i: number) {
    return !!this.x.obm_learn(this.p.colony, i);
  }
  mega(i: number) {
    return !!this.x.obm_mega(this.p.colony, i);
  }
  world(i: number) {
    return !!this.x.obm_world(this.p.colony, i);
  }
  /** Fit a kind of station into a berth, or refit the one that is there. */
  berth(i: number, kind: number) {
    return !!this.x.obm_berth(this.p.colony, i, kind);
  }
  raiseBerth(i: number) {
    return !!this.x.obm_raise_berth(this.p.colony, i);
  }
  swapBerths(a: number, b: number) {
    return !!this.x.obm_swap(this.p.colony, a, b);
  }
  voyage(star: number) {
    return !!this.x.obm_voyage(this.p.colony, star);
  }
  /** 0 is the first answer, 1 the second. There is no taking it back. */
  answer(star: number, which: number) {
    return !!this.x.obm_answer(this.p.colony, star, which);
  }
  perk(i: number) {
    return !!this.x.obm_perk(this.p.colony, i);
  }
  claim(i: number) {
    return !!this.x.obm_claim(this.p.colony, this.p.land, i);
  }
  trade(i: number) {
    return !!this.x.obm_trade(this.p.colony, i);
  }
  mend(i: number) {
    return !!this.x.obm_mend(this.p.colony, i);
  }
  event(i: number) {
    return !!this.x.obm_event(this.p.colony, i);
  }
  fate(dt: number) {
    return this.x.obm_fate(this.p.colony, this.p.land, this.p.swarm, dt) >>> 0;
  }
  direct(force = false) {
    return this.x.obm_direct(this.p.colony, this.p.town, this.p.land, force ? 1 : 0) >>> 0;
  }
  collapse(seed: number) {
    return !!this.x.obm_collapse(this.p.colony, seed >>> 0);
  }
  restat() {
    this.x.obm_restat(this.p.colony);
  }
  chart(all = false) {
    this.x.obm_chart(this.p.town, this.p.land, all ? 1 : 0);
  }
  ground(x: number, z: number) {
    return this.x.obm_ground(this.p.land, x, z) as number;
  }
  biome(x: number, z: number) {
    return this.x.obm_biome(this.p.land, x, z) >>> 0;
  }
  pick(o: number[], d: number[], reach: number) {
    return this.x.obm_pick(this.p.swarm, ...o, ...d, reach) >>> 0;
  }
  cast(o: number[], d: number[], reach: number) {
    return this.x.obm_cast(this.p.town, this.p.land, ...o, ...d, reach) as number;
  }
  /** Like cast, for cameras. */
  see(o: number[], d: number[], reach: number) {
    return this.x.obm_see(this.p.town, this.p.land, ...o, ...d, reach) as number;
  }
}
