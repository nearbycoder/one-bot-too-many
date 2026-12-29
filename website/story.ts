// The long scroll: one saved settlement, played forward by how far down you are.
// The same engine, robots and renderer as the game; nothing here is a video.
import { PRESETS } from '../host/gpu.ts';
import { clamp, ease, mix, type V3 } from '../host/math.ts';
import { restore, unpack } from '../game/save.ts';
import { root, World } from '../game/world.ts';

interface Key {
  eye: V3;
  at: V3;
  fov: number;
  built: number;
  bots: number;
  log: number;
  green: number;
  hour: number;
  space: number;
}
/** One per step. `log` is the count shown; `bots` is how many are really walking. */
const KEYS: Key[] = [
  { eye: [3.4, 1.7, 21.6], at: [0.9, 1.45, 15.6], fov: 0.86, built: 0, bots: 0, log: 0, green: 0, hour: 17.2, space: 0 },
  { eye: [21, 7.5, 36], at: [0, 2, 9], fov: 0.95, built: 0.012, bots: 20, log: 1.32, green: 0, hour: 16.4, space: 0 },
  { eye: [58, 30, 86], at: [0, 3, 2], fov: 0.95, built: 0.07, bots: 1000, log: 3, green: 0.12, hour: 15, space: 0 },
  { eye: [150, 128, 236], at: [0, 0, -8], fov: 0.95, built: 1, bots: 30000, log: 6.1, green: 0.9, hour: 13, space: 0 },
  { eye: [420, 900, 900], at: [0, 0, 0], fov: 0.95, built: 1, bots: 30000, log: 11, green: 1, hour: 13, space: 1.0 },
  { eye: [420, 900, 900], at: [0, 0, 0], fov: 0.95, built: 1, bots: 30000, log: 20, green: 1, hour: 13, space: 1.95 },
  { eye: [420, 900, 900], at: [0, 0, 0], fov: 0.95, built: 1, bots: 30000, log: 32, green: 1, hour: 13, space: 3.05 },
];
export const STEPS = KEYS.length;
const NAMES = [
  '',
  ' thousand',
  ' million',
  ' billion',
  ' trillion',
  ' quadrillion',
  ' quintillion',
  ' sextillion',
  ' septillion',
  ' octillion',
  ' nonillion',
];
export function words(log: number) {
  if (log < 6) return Math.round(10 ** log).toLocaleString('en-US');
  const g = Math.floor(log / 3);
  return (10 ** (log - g * 3)).toFixed(log % 3 < 1 ? 1 : 0) + NAMES[g];
}
const at = (p: number) => {
  const i = Math.min(STEPS - 2, Math.floor(p));
  return [KEYS[i], KEYS[i + 1], ease(0.12, 0.88, p - i)] as const;
};
export const count = (p: number) => {
  const [a, b, k] = at(p);
  return mix(a.log, b.log, k);
};

export async function openStory(canvas: HTMLCanvasElement) {
  const small = matchMedia('(pointer: coarse)').matches || innerWidth < 800;
  const [w, bytes] = await Promise.all([
    World.open(canvas, small ? PRESETS.low : PRESETS.medium, () => {}),
    fetch(root() + 'site/city.obot').then((r) => r.arrayBuffer()),
  ]);
  const e = w.e,
    c = e.colony,
    t = e.town,
    h = e.hero;
  restore(e, await unpack(new Uint8Array(bytes)));
  w.fresh();
  e.restat();
  const whole = t.prog.slice(0, t.n),
    most = small ? 6000 : 30000;
  e.swarm.limit = 131072;
  h.x = 1.2;
  h.z = 16.5;
  h.y = e.ground(h.x, h.z);
  h.face = 0.35;
  h.vx = h.vy = h.vz = 0;
  let shown = -1,
    turn = 0;
  const pose = (p: number, dt: number) => {
    const [a, b, k] = at(p),
      up = Math.exp(mix(Math.log(a.eye[1]), Math.log(b.eye[1]), k)) / Math.max(1e-6, mix(a.eye[1], b.eye[1], k));
    const eye = a.eye.map((v, i) => mix(v, b.eye[i], k) * up) as V3,
      look = a.at.map((v, i) => mix(v, b.at[i], k)) as V3;
    const tall = innerHeight > innerWidth ? 1 + 0.45 * Math.max(0, 1 - p) : 1,
      sway = Math.sin(turn * 0.12) * 0.09,
      s = Math.sin(sway),
      q = Math.cos(sway),
      x = (eye[0] - look[0]) * tall,
      z = (eye[2] - look[2]) * tall;
    w.cam.drive = { eye: [look[0] + x * q + z * s, eye[1], look[2] + z * q - x * s], at: look, fov: mix(a.fov, b.fov, k) };
    w.cam.focus = look;
    w.cam.want = w.cam.dist = Math.max(5, Math.hypot(x, eye[1], z));
    w.cam.space = w.cam.spaceWant = mix(a.space, b.space, k);
    w.cam.yaw = 4.1 + turn * 0.02;
    w.cam.pitch = 0.4;
    w.hourFix = mix(a.hour, b.hour, k);
    const built =
      a.built === b.built ? a.built : Math.exp(mix(Math.log(Math.max(0.0012, a.built)), Math.log(Math.max(0.0012, b.built)), k));
    const n = Math.max(1, built * t.n);
    if (Math.abs(n - shown) > 0.02) {
      shown = n;
      for (let i = 1; i < t.n; i++) t.prog[i] = Math.min(whole[i], clamp(n - i));
      e.chart();
    }
    const bots = Math.min(
      most,
      a.bots === b.bots
        ? a.bots
        : Math.round(10 ** mix(Math.log10(Math.max(1, a.bots)), Math.log10(b.bots), k)) - (k < 0.02 && !a.bots ? 1 : 0),
    );
    e.x.obm_tick(e.p.colony, Math.max(0.001, dt));
    c.green = mix(a.green, b.green, k); // The engine works this out itself; here the page decides.
    const d = Math.max(0, Math.floor(Math.log10(Math.max(1, bots))));
    (c.pop as unknown as Float64Array).set(bots ? [bots / 10 ** d, d] : [0, 0]);
    for (let j = 0; j < 12; j++) c.crew.set(share(j, bots), j * 2);
    if (w.cam.space < 0.09) {
      const was = e.swarm.n;
      e.step(dt);
      // Newcomers are already out working, not queueing at the Cradle door.
      for (let i = was, s = e.swarm; i < s.n && s.n < 2000; i++) {
        const a = Math.random() * 6.283,
          r = 7 + Math.random() * (14 + Math.sqrt(s.n) * 1.6);
        s.x[i] = Math.cos(a) * r;
        s.z[i] = 13 + Math.sin(a) * r * 0.8;
        s.y[i] = e.ground(s.x[i], s.z[i]);
        s.timer[i] = 0.05;
        s.grow[i] = 255;
      }
    }
  };
  const SHARE = [0.22, 0.2, 0.22, 0.12, 0.04, 0.06, 0.04, 0.03, 0.05, 0.02];
  const share = (j: number, n: number): [number, number] => {
    const v = Math.floor((SHARE[j] ?? 0) * n + (j ? 0 : 0.99));
    if (v < 1) return [0, 0];
    const d = Math.floor(Math.log10(v));
    return [v / 10 ** d, d];
  };
  pose(0, 0.016);
  w.settle(120);
  return {
    world: w,
    frame(p: number, dt: number, still: boolean) {
      if (!still) turn += dt;
      pose(clamp(p, 0, STEPS - 1), dt);
      w.cam.step(e, w.cam.focus, { x: 0, z: 0, fast: false }, dt);
      w.draw(dt);
    },
  };
}
