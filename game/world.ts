// A running planet and a way to draw it. The game and the website both sit on this.
import { loadEngine, log10, type Engine } from '../host/engine.ts';
import { openDevice, PRESETS, Renderer, software, type Look, type OrbitLook, type Quality } from '../host/gpu.ts';
import { FORM, K } from '../host/abi.ts';
import { clamp, ease, hex, pack8, type V3 } from '../host/math.ts';
import { ROLES, BUILDINGS, MEGAS } from '../content/economy.mjs';
import { LANES, MODULES, STARS, SUNS } from './content.ts';
import { Camera } from './camera.ts';

export const root = () => new URL(document.documentElement.dataset.root ?? './', location.href).href;
const DAY = 660;
/** Chimneys and vents, in each building's own frame: x, y, z, size, darkness. */
const STACKS: Record<string, number[][]> = {
  smelter: [[2.6, 12.2, -2.2, 1.1, 0.16]],
  foundry: [
    [-5, 16.4, -4, 1.4, 0.13],
    [0, 16.4, -4, 1.4, 0.15],
    [5, 16.4, -4, 1.4, 0.13],
  ],
  burner: [[0, 12.4, 0, 1.2, 0.1]],
  geo: [[0, 14, 0, 1.6, 0.82]],
  cryo: [[0, 17, 0, 1.2, 0.9]],
  reactor: [[3, 20, 0, 1.8, 0.85]],
  gearworks: [[3, 8.4, -2, 0.7, 0.3]],
};
export class World {
  e: Engine;
  r: Renderer;
  cam = new Camera();
  time = 0;
  hourFix = -1;
  storm = 0;
  heroOn = true;
  dim = 0;
  roads = 0;
  smoke = 1;
  brush: [number, number, number, number] | undefined;
  ghostOk = true;
  exposure = 1;
  sat = 1.06;
  fade: [number, number, number, number] = [0, 0, 0, 0];
  private puff = 0;
  private planet = 0;
  constructor(e: Engine, r: Renderer) {
    this.e = e;
    this.r = r;
    ROLES.forEach((q: any, i: number) => {
      e.view.tint[i] = pack8(hex(q.color));
      e.view.form[i] = i;
    });
    e.view.tint[FORM.hero] = pack8(hex('#ff7a1f'));
    e.view.form[11] = FORM.hero;
    e.view.form[12] = FORM.courier;
  }
  static async open(canvas: HTMLCanvasElement, quality: Quality, progress: (n: number, what: string) => void) {
    const at = root();
    progress(0.02, 'Waking the engine');
    const [device, e] = await Promise.all([
      openDevice(),
      fetch(at + 'engine.wasm').then((r) => {
        if (!r.ok) throw Error('engine.wasm ' + r.status);
        return loadEngine(r);
      }),
    ]);
    progress(0.12, 'Unfolding the machines');
    const r = new Renderer(device, canvas);
    r.quality = software ? PRESETS.low : quality;
    await r.load(e, at + 'models/onebot.pack.gz', (n) => progress(0.12 + n * 0.68, 'Unfolding the machines'));
    progress(0.85, 'Sweeping the yard');
    return new World(e, r);
  }
  fresh() {
    this.r.terrain?.clear();
    this.planet = this.e.land.planet;
  }
  get hour() {
    if (this.hourFix >= 0) return this.hourFix;
    // Seven tenths of a cycle is daylight.
    const p = (this.e.colony.time / DAY + 0.12) % 1;
    return p < 0.7 ? 6 + (p / 0.7) * 12.6 : 18.6 + ((p - 0.7) / 0.3) * 11.4;
  }
  get hero(): V3 {
    const h = this.e.hero;
    return [h.x, h.y, h.z];
  }
  /** Fill terrain and props around the camera before the first frame. */
  settle(n = 60) {
    const f = this.cam.focus;
    for (let i = 0; i < n; i++) this.e.props(f[0], f[2], 40);
  }
  look(): Look {
    const c = this.e.colony,
      cam = this.cam;
    return {
      eye: cam.eye,
      at: cam.at,
      fov: cam.fov,
      time: this.time,
      hour: this.hour,
      green: c.green,
      mark: c.mark,
      power: clamp(c.grid * 1.05),
      storm: this.storm,
      focus: cam.focus,
      exposure: this.exposure,
      sat: this.sat,
      fade: this.fade,
      brush: this.brush,
      ghostOk: this.ghostOk,
      tint: TINTS[this.planet] ?? TINTS[0],
      shadowReach: clamp(cam.dist * 1.7, 28, 420),
      seed: c.seed % 1000,
    };
  }
  orbitLook(zoom: number, yaw: number, pitch: number): OrbitLook {
    const c = this.e.colony,
      m = (id: string) => {
        const i = MEGAS.findIndex((q: any) => q.id === id);
        return clamp((c.mega_stage[i] + 0) / (MEGAS[i] as any).stages);
      };
    return {
      zoom,
      yaw,
      pitch,
      pop: log10(this.e.num('pop')),
      green: c.green,
      ring: m('ring'),
      basket: m('basket'),
      moon: m('moonforge'),
      gate: m('gate'),
      tint: TINTS[this.planet] ?? TINTS[0],
      time: this.time,
      worlds: Array.from(
        { length: K.WORLDS },
        (_, i) =>
          [
            c.world_pop[i * 2] > 0 ? log10([c.world_pop[i * 2], c.world_pop[i * 2 + 1]]) + 0.1 : 0,
            (c.world_seed[i] % 97) / 97,
            i >= c.berths ? -1 : c.berth[i] ? parseInt(MODULES[c.berth[i] - 1].color.slice(1), 16) : 0,
            c.berth_lv[i],
          ] as [number, number, number, number],
      ),
      ...this.chart(),
      fade: this.fade,
    };
  }
  private chart(): Pick<OrbitLook, 'stars' | 'lanes'> {
    const c = this.e.colony,
      lit = (i: number) => c.star[i] >= 3,
      x = (i: number) => 1.05 + STARS[i].x * 0.62,
      y = (i: number) => 0.35 + STARS[i].y * 0.62;
    if (!c.lit) return { stars: [], lanes: [] };
    return {
      stars: [...STARS.keys()]
        .filter(lit)
        .map((i) => [x(i), y(i), parseInt((i ? SUNS[c.star_kind[i]].color : '#ff7a1f').slice(1), 16)]),
      lanes: LANES.filter(([a, b]) => lit(a) && lit(b)).map(([a, b]) => [x(a), y(a), x(b), y(b)]),
    };
  }
  private smokes(dt: number) {
    const e = this.e,
      t = e.town,
      cam = this.cam;
    this.puff -= dt;
    if (this.puff > 0 || cam.dist > 500 || !this.smoke) return;
    this.puff = 0.22;
    for (let i = 0; i < t.n; i++) {
      const b = BUILDINGS[t.kind[i]] as any,
        s = STACKS[b.id];
      if (!s || t.prog[i] < 1 || (b.rate && e.colony.run[t.kind[i]] < 0.08)) continue;
      const dx = t.x[i] - cam.eye[0],
        dz = t.z[i] - cam.eye[2];
      if (dx * dx + dz * dz > 240 * 240) continue;
      const a = t.rot[i],
        sn = Math.sin(a),
        cs = Math.cos(a);
      for (const [x, y, z, w, k] of s)
        if (Math.random() < 0.8) this.r.sparks.smoke(t.x[i] + cs * x + sn * z, t.y[i] + y, t.z[i] + cs * z - sn * x, w, k);
    }
  }
  draw(dt: number) {
    this.time += dt;
    if (this.cam.space > 0.001) {
      const s = this.cam.space,
        enter = ease(0, 0.12, s);
      if (enter >= 1 || s > 0.08) {
        this.r.orbit(this.orbitLook(Math.max(0, s - 0.1), this.cam.yaw * 0.5, clamp(this.cam.pitch * 0.7, -0.6, 1.1)));
        return;
      }
      const f = this.fade;
      this.fade = [0.9, 0.8, 0.7, enter];
      this.ground(dt);
      this.fade = f;
      return;
    }
    this.ground(dt);
  }
  private ground(dt: number) {
    this.e.view.hero_on = this.heroOn && this.cam.dist > 1.2 ? 1 : 0;
    this.e.props(this.cam.focus[0], this.cam.focus[2], 6);
    this.smokes(dt);
    this.r.frame(this.e, this.look(), dt);
  }
}
export const TINTS: V3[] = [
  [1, 1, 1],
  [0.8, 0.95, 1.15],
  [1.15, 0.85, 0.75],
  [0.9, 1.1, 0.85],
  [1.1, 1.02, 0.8],
  [0.86, 0.9, 1.1],
  [1.2, 0.95, 0.95],
  [0.85, 1.05, 1.05],
  [1.05, 0.9, 1.05],
  [1.1, 1.1, 1],
  [0.9, 0.85, 0.8],
  [0.8, 1.1, 1],
  [1.15, 1, 0.7],
];
