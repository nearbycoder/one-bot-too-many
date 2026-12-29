import { log10, val, type Engine, type N } from '../host/engine.ts';
import { PRESETS, software } from '../host/gpu.ts';
import { B, F, FORM, K, LAYOUT, R, T } from '../host/abi.ts';
import { clamp, hex, pack8, toLinear, type V3 } from '../host/math.ts';
import {
  AWARDS,
  BARKS,
  BUILDINGS,
  ERAS,
  EVENTS,
  GOALS,
  LOGS,
  MARKS,
  MEGAS,
  PARTS,
  RESOURCES,
  ROLES,
  SKIES,
  STARS,
  STATS,
  TECHS,
} from './content.ts';
import { berths, fits, grumbles, skyDone } from './sky.ts';
import { Controls } from './input.ts';
import { Sound } from './audio.ts';
import { freshMeta, SETTINGS, who, type Meta, type Pattern, type Settings } from './meta.ts';
import { clock, fmt, setNotation } from './text.ts';
import * as save from './save.ts';
import { World } from './world.ts';

export const BIOMES = [
  'Scrapyard',
  'Rust Desert',
  'Crystal Valley',
  'Verdant Wilds',
  'Frozen Expanse',
  'Magnet Fields',
  'Robot Graveyard',
  'Titan Peaks',
  'Abandoned Coast',
  'Silent Metropolis',
  'The Hollow',
  'Broken Sky',
];
export interface Ui {
  toast(text: string, kind?: string, icon?: string): void;
  banner(title: string, sub: string, kind?: string): void;
  bark(id: string, text: string, at: () => V3 | null, name?: string): void;
  sync(dt: number): void;
  closeAll(): void;
  busy(): boolean;
  pop(at: V3, text: string, color: string): void;
  refresh(): void;
  open(id: string): void;
  menu(hit: string): void;
  letter(i: number): void;
  key(code: string): boolean;
  report(r: Away): void;
}
export interface Away {
  seconds: number;
  counted: number;
  pop: [N, N];
  got: { id: number; n: N }[];
  built: number;
  sites: number;
  learned: number;
  stages: number;
}
export interface Tool {
  kind: 'build' | 'dig';
  id: number;
  flip: boolean;
  mode: number;
  size: number;
  count: number;
}

export class Game {
  w: World;
  e: Engine;
  pad: Controls;
  sound = new Sound();
  meta: Meta = freshMeta();
  set: Settings;
  ui!: Ui;
  slot = 0;
  running = false;
  paused = false;
  photo = false;
  tool: Tool | null = null;
  picked = -1;
  bot = -1;
  possessed = -1;
  speed = 1;
  dug = 0;
  flown = false;
  everPossessed = false;
  frame = { ms: 0, sim: 0, draw: 0, fps: 60 };
  saving = false;
  savedAt = 0;
  saveError = '';
  lapse: null | { t: number; prog: Float32Array; yaw: number } = null;
  reveal = 0;
  unlocked = new Set<string>();
  private ev = { jump: 0, land: 0, pick: 0, hit: 0, hook: 0, drop: 0, done: 0 };
  private born = 0;
  private slow = 0;
  private fast = 0;
  private autosave = 0;
  private barkIn = 6;
  private stride = 0;
  private chain = 0;
  private chainAt = 0;
  private featured = 0;
  private era = 0;
  private mark = 0;
  private stages = 0;
  private arrivals = 0;
  private lit = 0;
  private hold = 0;
  private holdRate = 0;
  private lowFps = 0;
  private autoQ = 0;
  private digT = 0;
  private digLevel = 0;
  private trailAt = 0;
  private launched = 0;
  constructor(w: World, pad: Controls, set: Settings) {
    this.w = w;
    this.e = w.e;
    this.pad = pad;
    this.set = set;
    this.applySettings();
    pad.busy = () => this.ui?.busy() ?? false;
    pad.onkey = (c) => this.ui?.key(c) ?? false;
  }
  // ---- settings ------------------------------------------------------------
  applySettings() {
    const s = this.set;
    setNotation(s.notation as any);
    this.sound.levels = { master: s.master, music: s.music, effects: s.effects };
    this.sound.volume();
    this.pad.lock = s.lock;
    this.e.swarm.limit = clamp(s.robots, 1000, K.BOTS);
    if (!s.lock && document.pointerLockElement) document.exitPointerLock();
    const d = document.documentElement;
    d.style.setProperty('--text', String(s.text));
    d.classList.toggle('contrast', s.contrast);
    d.classList.toggle('still', !s.motion);
    this.w.r.sparks.quality = s.motion ? 1 : 0.35;
    try {
      localStorage.setItem('obtm.settings', JSON.stringify(s));
    } catch {
      /* private window */
    }
  }
  static loadSettings(): Settings {
    try {
      return { ...SETTINGS, ...JSON.parse(localStorage.getItem('obtm.settings') ?? '{}') };
    } catch {
      return { ...SETTINGS };
    }
  }
  static pickQuality(s: Settings) {
    if (s.quality !== 'auto') return s.quality;
    const small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches;
    return small || software ? 'low' : 'high';
  }
  async quality(q: Settings['quality']) {
    this.set.quality = q;
    this.autoQ = 0;
    await this.w.r.setQuality(PRESETS[Game.pickQuality(this.set)]);
    this.applySettings();
  }

  // ---- runs ----------------------------------------------------------------
  fresh(slot: number, name: string, mode: number, seed: number) {
    const e = this.e;
    new Uint8Array(e.memory.buffer, e.p.colony, LAYOUT.Colony.size).fill(0);
    this.slot = slot;
    this.meta = freshMeta(name, mode);
    e.begin(seed);
    e.colony.mode = mode;
    e.restat();
    this.enter();
    this.w.cam.yaw = Math.atan2(this.e.land.dep_x[0], this.e.land.dep_z[0] - 13) + 0.25;
    this.w.cam.pitch = 0.3;
    this.w.cam.dist = this.w.cam.want = 7.5;
    e.hero.face = this.w.cam.yaw + 2.9;
  }
  async load(slot: number): Promise<Away | null> {
    const s = await save.fetchSave(slot);
    if (!s) throw Error('That slot is empty.');
    return this.adopt(slot, s.raw, s.fallback);
  }
  adopt(slot: number, raw: Uint8Array, fallback = 0): Away | null {
    const { meta, at } = save.restore(this.e, raw);
    this.slot = slot;
    this.meta = meta;
    const away = this.away((Date.now() - at) / 1000);
    this.enter();
    if (fallback)
      setTimeout(
        () => this.ui.toast(`The latest copy of this save was damaged. Loaded copy ${fallback + 1} instead.`, 'bad'),
        1500,
      );
    return away;
  }
  /** Work done while nobody was watching. */
  away(seconds: number, whole = false): Away | null {
    const e = this.e,
      c = e.colony;
    if (!(seconds > 20)) return null;
    const lull = c.perk[11],
      skill = val(e.at('stat', STATS.indexOf('offline'))),
      limit = (4 * Math.min(skill, 12) + lull * 12) * 3600,
      worth = whole || c.mode === 1 ? 1 : Math.min(1, 0.4 * skill);
    const counted = Math.min(seconds, limit),
      dt = counted * worth;
    const was = {
      pop: e.num('pop'),
      stock: RESOURCES.map((_: any, i: number) => e.at('total', i)),
      n: sum(c.built),
      sites: c.found,
      rank: sum(c.rank),
      st: sum(c.mega_stage),
    };
    e.away(dt, Math.round(clamp(dt / 1.5, 40, 6000)));
    e.chart(true);
    this.meta.away += counted;
    const got = RESOURCES.map((_: any, i: number) => ({ id: i, n: less(e.at('total', i), was.stock[i]) }))
      .filter((q) => q.n[0] > 0 && log10(q.n) > -1)
      .sort((a, b) => b.id - a.id);
    return {
      seconds,
      counted,
      pop: [was.pop, e.num('pop')],
      got,
      built: sum(c.built) - was.n,
      sites: c.found - was.sites,
      learned: sum(c.rank) - was.rank,
      stages: sum(c.mega_stage) - was.st,
    };
  }
  private enter() {
    const e = this.e,
      c = e.colony,
      h = e.hero,
      w = this.w;
    w.fresh();
    this.applyPattern();
    this.applySettings();
    e.restat();
    this.tool = null;
    this.picked = this.bot = this.possessed = -1;
    this.lapse = null;
    this.ev = {
      jump: h.ev_jump,
      land: h.ev_land,
      pick: h.ev_pick,
      hit: h.ev_hit,
      hook: h.ev_hook,
      drop: h.ev_drop,
      done: h.ev_done,
    };
    this.born = val(e.num('born'));
    this.featured = sum(c.feature);
    this.era = c.era;
    this.mark = c.mark;
    this.stages = sum(c.mega_stage);
    this.arrivals = c.news;
    this.lit = c.lit;
    this.unlocked = new Set(Object.keys(F).filter((k) => c.feature[(F as any)[k]]));
    this.speed = c.mode === 3 ? 3 : 1;
    w.cam.pan = [0, 0, 0];
    w.cam.focus = w.hero;
    w.cam.space = w.cam.spaceWant = 0;
    w.settle();
    this.running = true;
    this.paused = false;
    this.autosave = 12;
    this.ui?.refresh();
  }
  async save(note = false) {
    if (!this.running || this.saving) return;
    this.saving = true;
    try {
      const c = this.e.colony,
        bytes = await save.pack(save.snapshot(this.e, this.meta));
      const kept = await save.store(this.slot, bytes, {
        slot: this.slot,
        name: this.meta.name,
        at: Date.now(),
        pop: fmt(this.robots(), true),
        era: c.era,
        played: c.played,
        mode: c.mode,
        runs: c.runs,
        turn: 0,
      });
      this.savedAt = Date.now();
      this.saveError = kept ? '' : 'This browser is not letting the game store saves. Export one from Settings before you leave.';
      if (note) this.ui.toast(kept ? 'Saved.' : this.saveError, kept ? 'good' : 'bad');
    } catch (x) {
      this.saveError = 'Saving failed: ' + (x as Error).message;
      this.ui.toast(this.saveError, 'bad');
    }
    this.saving = false;
  }
  collapse(planet = 0) {
    const e = this.e,
      seed = (Math.random() * 1e9) >>> 0,
      m = this.meta;
    if (!e.collapse(seed)) return false;
    e.begin(seed, planet);
    m.goal = 0;
    m.milestone = 0;
    m.history = [];
    m.every = 2;
    m.next = 0;
    m.seen = m.seen.filter((s) => s.startsWith('tip'));
    m.recent = [];
    m.pattern = { ...m.pattern };
    m.planet = planet;
    m.journal.unshift([e.colony.runs, `Singularity ${e.colony.runs}. ${fmt(e.num('peak'))} robots, folded into one.`]);
    this.enter();
    e.restat();
    this.w.cam.dist = this.w.cam.want = 7;
    this.save();
    return true;
  }

  // ---- facts ---------------------------------------------------------------
  /** You are a robot too, so the count starts at one. */
  robots(): N {
    const p = this.e.num('pop');
    return log10(p) < 12 ? big(val(p) + 1) : p;
  }
  has(k: keyof typeof F) {
    return !!this.e.colony.feature[F[k]];
  }
  get log() {
    return log10(this.e.num('pop'));
  }
  facts() {
    const c = this.e.colony,
      h = this.e.hero;
    return {
      pop: val(this.e.num('pop')),
      log: this.log,
      era: c.era,
      runs: c.runs,
      boops: this.meta.boops,
      named: Object.keys(this.meta.named).length,
      walked: h.walked,
      picked: h.picked,
      hooks: this.meta.hooks,
      flown: this.flown,
      flying: h.mode === K.H_FLY,
      y: h.y,
      far: Math.hypot(h.x, h.z),
      buildings: sum(c.built),
      dug: this.dug,
      found: c.found,
      claimed: c.claimed,
      megas: MEGAS.filter((m: any, i: number) => c.mega_stage[i] >= m.stages).length,
      green: c.green,
      worlds: this.worlds(),
      photos: this.meta.photos,
      events: c.ev_count,
      grid: c.grid,
      regard: Math.min(...c.regard.slice(0, 3)),
      possessed: this.everPossessed,
      logs: this.meta.logs.length,
      allLogs: LOGS.length,
      berths: berths(c),
      strength: c.strength,
      glad: fits(c.berth, c.berths).filter((f) => f > 1.05).length,
      grumbles: grumbles(c.berth, c.berths),
      lit: c.lit,
      skies: c.skies,
      sailing: [...c.ship_to].filter(Boolean).length,
    };
  }
  worlds() {
    let n = 0;
    for (let i = 0; i < K.WORLDS; i++) if (this.e.colony.world_pop[i * 2] > 0) n++;
    return n;
  }

  // ---- actions -------------------------------------------------------------
  replicate(quiet = false) {
    const h = this.e.hero,
      ok = this.e.replicate();
    if (ok) {
      h.squash = 0.72;
      this.w.r.sparks.burst(h.x + Math.sin(h.face) * 2, h.y + 0.6, h.z + Math.cos(h.face) * 2, 14, [1, 0.6, 0.15], {
        speed: 4,
        up: 4,
      });
      this.w.r.sparks.ring(h.x + Math.sin(h.face) * 2, h.y + 0.15, h.z + Math.cos(h.face) * 2, 1.6, [1, 0.5, 0.12]);
    } else if (!quiet) {
      this.sound.play('no');
      if (this.capped()) this.ui.toast('No signal left. Build a Signal Mast so more robots can join in.', 'bad');
      else {
        const s = this.missing(this.cost(2));
        if (s) this.ui.toast(`Not enough ${s}.`, 'bad');
      }
    }
    return ok;
  }
  capped() {
    return log10(this.e.num('pop')) >= log10(this.e.num('cap')) - 1e-9 && val(this.e.num('pop')) > 0;
  }
  /** [resource, amount] rows for a price. kind as in Engine.ask. */
  cost(kind: number, i = 0): [number, N][] {
    const src: any =
      kind === 0
        ? BUILDINGS[i].cost
        : kind === 1
          ? TECHS[i].cost
          : kind === 2
            ? MARKS[this.e.colony.mark].cost
            : kind === 3
              ? MEGAS[i].cost
              : null;
    if (kind === 5) return [[R.frame, this.e.ask(5, i)]];
    if (kind === 11) return [R.frame, R.fuel, R.chip].map((r, n) => [r, this.e.ask(11, i, n)]);
    if (kind === 12) return [R.frame, R.fuel, R.daylight].map((r, n) => [r, this.e.ask(12, i, n)]);
    if (kind === 16) return [[R.fuel, this.e.ask(16)]];
    if (kind === 10)
      return [
        [R.alloy, this.e.ask(10, 0, 0)],
        [R.circuit, this.e.ask(10, 0, 1)],
        [R.cell, this.e.ask(10, 0, 2)],
      ];
    return Object.keys(src).map((k, n) => [(R as any)[k], this.e.ask(kind, i, n)]);
  }
  missing(c: [number, N][]) {
    for (const [r, n] of c) if (!enough(this.e.at('stock', r), n)) return RESOURCES[r].name.toLowerCase();
    return '';
  }
  can(c: [number, N][]) {
    return !this.missing(c);
  }
  build(kind: number, n = 1, at = 0xffffffff) {
    let done = 0;
    for (let i = 0; i < n; i++) {
      if (this.e.build(kind, at) === -2) break;
      done++;
      this.remember(kind);
      if (at !== 0xffffffff) break;
    }
    if (done) {
      this.sound.play('place');
      this.meta.built += done;
    } else {
      this.sound.play('no');
      const m = this.missing(this.cost(0, kind));
      this.ui.toast(m ? `Not enough ${m}.` : 'Not yet.', 'bad');
    }
    return done;
  }
  private remember(kind: number) {
    this.meta.recent.push(kind);
    if (this.meta.recent.length > 40) this.meta.recent.shift();
  }
  learn(i: number) {
    if (!this.e.learn(i)) {
      this.sound.play('no');
      const m = this.missing(this.cost(1, i));
      if (m) this.ui.toast(`Not enough ${m}.`, 'bad');
      return false;
    }
    const t = TECHS[i];
    this.sound.play(t.ranks === 1 ? 'big' : 'learn');
    if (t.ranks === 1) {
      const h = this.e.hero;
      this.w.r.sparks.confetti(h.x, h.y + 2, h.z, 30);
    }
    return true;
  }
  claim(i: number) {
    const ok = this.e.claim(i);
    this.sound.play(ok ? 'big' : 'no');
    if (!ok) this.ui.toast(`Not enough ${this.missing(this.cost(10)) || 'to claim it'}.`, 'bad');
    return ok;
  }
  teleport(i: number) {
    const h = this.e.hero,
      l = this.e.land;
    const [x, z] = i < 0 ? [0, 15] : [l.site_x[i] + 6, l.site_z[i] + 6];
    this.sound.play('fly');
    this.w.r.sparks.ring(h.x, h.y + 0.3, h.z, 3, [0.2, 0.9, 0.85]);
    h.x = x;
    h.z = z;
    h.y = this.e.ground(x, z) + 1.5;
    h.vx = h.vy = h.vz = 0;
    h.mode = K.H_AIR;
    this.w.cam.focus = [x, h.y, z];
    this.w.cam.pan = [0, 0, 0];
    this.w.cam.space = this.w.cam.spaceWant = 0;
    this.w.cam.want = 14;
    this.w.settle(80);
  }
  applyPattern(p: Pattern = this.meta.pattern) {
    const c = this.e.colony,
      v = this.e.view;
    for (let i = 0; i < 32; i++) c.design[i] = 1;
    p.parts.forEach((k, s) => {
      const q = PARTS[s].list[k];
      if (q && q.era <= Math.max(c.era, 0))
        for (const [st, g] of Object.entries(q.gives)) c.design[STATS.indexOf(st)] *= g as number;
    });
    ROLES.forEach((r: any, i: number) => {
      v.form[i] = p.body[i] ?? i;
      v.tint[i] = pack8(hex(p.paint[i] ?? r.color));
    });
    v.tint[FORM.hero] = pack8(hex(p.paint[11] ?? '#ff7a1f'));
    this.meta.pattern = p;
    c.dirty = 1;
    e_restat(this.e);
  }
  possess(i: number) {
    const s = this.e.swarm,
      h = this.e.hero,
      v = this.e.view;
    this.release();
    if (i < 0 || i >= s.n) return;
    const role = s.role[i];
    this.possessed = i;
    this.everPossessed = true;
    s.state[i] = 8;
    h.x = s.x[i];
    h.y = s.y[i] + 0.2;
    h.z = s.z[i];
    h.face = s.face[i];
    h.vx = h.vy = h.vz = 0;
    s.grow[i] = 0;
    v.form[FORM.hero] = v.form[role];
    v.tint[FORM.hero] = v.tint[role];
    this.w.cam.pan = [0, 0, 0];
    if (this.w.cam.want > 30) this.w.cam.want = 8;
    this.sound.play('fly');
    const q = who(i, this.e.colony.seed, this.meta);
    this.ui.toast(`You are ${q.name} now. ${q.name} ${q.trait}.`, 'good');
    this.bot = -1;
  }
  release() {
    if (this.possessed < 0) return;
    const s = this.e.swarm,
      i = this.possessed,
      v = this.e.view;
    if (i < s.n) {
      s.state[i] = 0;
      s.grow[i] = 255;
    }
    v.form[FORM.hero] = FORM.hero;
    v.tint[FORM.hero] = pack8(hex(this.meta.pattern.paint[11] ?? '#ff7a1f'));
    this.possessed = -1;
  }
  boop(i: number) {
    const s = this.e.swarm,
      m = this.meta;
    m.boops++;
    s.vx[i] += Math.sin(this.w.cam.yaw) * 2;
    s.vz[i] += Math.cos(this.w.cam.yaw) * 2;
    this.w.r.sparks.burst(s.x[i], s.y[i] + 1.3, s.z[i], 7, [1, 0.75, 0.25], { speed: 2.4, up: 3 });
    this.sound.play('bark', 1, i);
    this.say(i, pick(BARKS.boop));
  }
  say(i: number, text: string) {
    const s = this.e.swarm;
    this.ui.bark(
      'b' + i,
      text,
      () => (i < s.n ? [s.x[i], s.y[i] + 1.75, s.z[i]] : null),
      who(i, this.e.colony.seed, this.meta).name,
    );
  }
  mend(slot: number) {
    const ok = this.e.mend(slot);
    this.sound.play(ok ? 'good' : 'no');
    if (!ok)
      this.ui.toast(
        `That takes a tenth of your storage in ${['scrap', 'plate', 'plate', 'circuits'][Math.min(3, this.e.colony.era)]}.`,
        'bad',
      );
  }
  startLapse() {
    if (this.lapse || this.e.town.n < 3) return;
    const t = this.e.town;
    this.lapse = { t: 0, prog: t.prog.slice(0, t.n), yaw: this.w.cam.yaw };
    t.prog.fill(0, 1, t.n);
    this.ui.closeAll();
  }
  private endLapse() {
    const l = this.lapse!;
    this.e.town.prog.set(l.prog);
    this.lapse = null;
    this.w.heroOn = true;
    this.w.hourFix = -1;
    this.w.cam.drive = null;
  }

  // ---- each frame ----------------------------------------------------------
  tick(dt: number, now: number) {
    const w = this.w,
      e = this.e,
      pad = this.pad,
      cam = w.cam;
    pad.poll(dt);
    for (const m of pad.menuHit.splice(0)) this.ui.menu(m);
    const [lx, ly, wheel] = pad.look(),
      inv = this.set.invert ? -1 : 1;
    const busy = this.ui.busy();
    if (this.lapse) {
      this.stepLapse(dt);
      return;
    }
    if (this.running) {
      const c = e.colony;
      cam.ceiling = c.era >= 6 ? 3.2 : c.era >= 5 ? 2.25 : c.era >= 3 ? 1.15 : 0;
      cam.look(lx * this.set.look, ly * this.set.look * inv);
      if (wheel) cam.zoom(wheel);
      if (this.lock2(dt)) cam.trail(e.hero.face, Math.hypot(e.hero.vx, e.hero.vz), dt);
      if (!this.paused) this.simulate(dt, busy);
      else pad.hit.clear();
      this.taps();
      cam.step(
        e,
        w.hero,
        busy && pad.device === 'pad' ? { x: 0, z: 0, fast: false } : { x: pad.mx, z: pad.my, fast: pad.is('sprint') },
        dt,
      );
      cam.shake = this.set.shake ? cam.shake : 0;
    }
    const s0 = performance.now();
    this.lean();
    this.ghost();
    e.chart();
    w.draw(dt);
    this.frame.draw = performance.now() - s0;
    this.sound.crowd = Math.max(0, this.log);
    this.sound.era = e.colony.era;
    this.sound.high = clamp((cam.eye[1] - 20) / 260);
    this.sound.space = clamp(cam.space * 3);
    this.sound.night = w.hour > 19.5 || w.hour < 5 ? 1 : 0;
    this.sound.frame();
    this.pace(dt, now);
  }
  private lock2(dt: number) {
    this.trailAt += dt;
    if (this.pad.pointer.down || Math.abs(this.pad.lx) > 0) this.trailAt = 0;
    return (
      this.set.trail &&
      this.trailAt > 0.8 &&
      !this.w.cam.overhead &&
      this.pad.my > 0.2 &&
      this.pad.device !== 'pad' &&
      !this.set.lock
    );
  }
  private simulate(dt: number, busy: boolean) {
    const e = this.e,
      h = e.hero,
      i = e.input,
      pad = this.pad,
      cam = this.w.cam,
      t0 = performance.now(),
      over = cam.overhead || cam.space > 0;
    const sn = Math.sin(cam.yaw),
      cs = Math.cos(cam.yaw),
      x = over ? 0 : pad.mx,
      y = over ? 0 : pad.my;
    i.mx = -cs * x + sn * y;
    i.mz = sn * x + cs * y;
    const fly = h.mode === K.H_FLY;
    i.up = over ? 0 : fly ? +pad.is('jump') - +pad.is('slide') : 0;
    i.sprint = +pad.is('sprint');
    i.jump = !over && !fly && pad.take('jump') ? 1 : 0;
    i.hold = +pad.is('jump');
    i.slide = +pad.is('slide');
    i.fly = !over && pad.take('fly') ? 1 : 0;
    i.act = +(!over && pad.is('act') && !this.tool);
    i.hook = !over && pad.take('hook') ? 1 : 0;
    if (fly) pad.hit.delete('jump');
    pad.hit.delete('slide');
    pad.hit.delete('sprint');
    if (pad.take('act')) this.context();
    if (i.hook) {
      const d = this.aim();
      i.ax = d[0];
      i.ay = d[1];
      i.az = d[2];
      if (this.has('grapple')) this.meta.hooks++;
    }
    if (i.fly && !this.has('flight')) i.fly = 0;
    // Hold to keep building robots, a little faster each time.
    if (pad.take('replicate')) {
      this.replicate();
      this.hold = 0.35;
      this.holdRate = 0.14;
    } else if (pad.is('replicate')) {
      this.hold -= dt;
      let n = 0;
      while (this.hold < 0 && n++ < 12) {
        if (!this.replicate(true)) {
          this.hold = 0.2;
          break;
        }
        this.hold += this.holdRate;
        this.holdRate = Math.max(0.012, this.holdRate * 0.94);
      }
    }
    const n = this.speed;
    for (let k = 0; k < n; k++) {
      e.tick(dt);
      this.news(e.fate(dt));
      e.step(k ? dt * 0.999 : dt);
      i.jump = i.fly = i.hook = 0;
    }
    if (this.possessed >= 0) {
      const s = e.swarm,
        p = this.possessed;
      if (p < s.n && s.state[p] === 8) {
        s.x[p] = h.x;
        s.y[p] = h.y;
        s.z[p] = h.z;
      } else this.release();
    }
    this.fast -= dt;
    if (this.fast < 0) {
      this.fast = 0.5;
      if (this.has('directives')) e.direct();
    }
    this.slow -= dt;
    if (this.slow < 0) {
      this.slow = 0.4;
      this.watch();
    }
    this.feel(dt);
    this.chat(dt);
    this.autosave -= dt;
    if (this.autosave < 0) {
      this.autosave = 20;
      this.save();
    }
    this.pad.tool = this.tool?.kind === 'dig' && !document.pointerLockElement;
    if (this.tool?.kind === 'dig') this.dig(dt);
    this.frame.sim = performance.now() - t0;
  }
  private stepLapse(dt: number) {
    const l = this.lapse!,
      t = this.e.town,
      w = this.w,
      span = clamp(4 + t.n * 0.06, 6, 24);
    l.t += dt;
    const k = clamp((l.t - 0.6) / span),
      at = k * k * (3 - 2 * k) * t.n;
    for (let i = 1; i < t.n; i++) {
      const v = clamp(at - i + 1);
      if (v > 0 && t.prog[i] < l.prog[i]) {
        t.prog[i] = Math.min(l.prog[i], v);
        t.age[i] = v >= 1 ? 0 : 1;
        if (v >= 1 && t.n < 90) this.sound.play('place', 0.4);
      } else if (t.prog[i] >= 1) t.age[i] += dt;
    }
    const r = 40 + 330 * Math.sqrt(k) * clamp(t.n / 500, 0.18, 1),
      a = l.yaw + l.t * 0.13;
    w.heroOn = false;
    w.hourFix = 8 + ((l.t * 1.4) % 24);
    w.cam.focus = [0, 4, 0];
    w.cam.dist = r;
    w.cam.drive = { eye: [Math.sin(a) * r, 12 + r * 0.5, Math.cos(a) * r], at: [0, 4, 0] };
    w.cam.step(this.e, [0, 4, 0], { x: 0, z: 0, fast: false }, dt);
    this.e.chart();
    w.draw(dt);
    this.sound.frame();
    if (l.t > span + 3 || this.pad.taps.length || this.pad.hit.size) {
      this.pad.taps = [];
      this.pad.hit.clear();
      this.endLapse();
    }
  }
  aim(): V3 {
    // Where the screen centre points, measured from the robot's shoulder.
    const cam = this.w.cam,
      h = this.e.hero,
      f =
        this.pad.device === 'keys' && !this.set.lock && this.pad.pointer.over
          ? this.w.r.ray(this.pad.pointer.x, this.pad.pointer.y)
          : cam.forward,
      d = this.e.cast(cam.eye, f, 160),
      q = d > 0 ? d : 80;
    const v: V3 = [cam.eye[0] + f[0] * q - h.x, cam.eye[1] + f[1] * q - h.y - 1.3, cam.eye[2] + f[2] * q - h.z],
      l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  /** Where the pointer (or the middle of the screen) meets the ground. */
  /** Where the tool points: under the mouse, the last spot tapped, or straight ahead. */
  spot(): V3 | null {
    if (this.pad.device === 'touch' && this.pinned) return this.pinned;
    const use = this.pad.device === 'keys' && !document.pointerLockElement;
    return use ? this.under(this.pad.pointer.x, this.pad.pointer.y) : this.under(innerWidth / 2, innerHeight * 0.42);
  }
  private pinned: V3 | null = null;
  private stepBack: { want: number; pitch: number } | null = null;
  /** With a tool out the camera rises for a better look, and comes back down after. */
  private lean() {
    const cam = this.w.cam;
    if (this.tool && !this.stepBack) {
      this.stepBack = { want: cam.want, pitch: cam.pitch };
      this.pinned = null;
      if (cam.want < 24) {
        cam.want = 24;
        cam.pitch = Math.max(cam.pitch, 0.62);
      }
    } else if (!this.tool && this.stepBack) {
      if (Math.abs(cam.want - 24) < 0.5) {
        cam.want = this.stepBack.want;
        cam.pitch = this.stepBack.pitch;
      }
      this.stepBack = this.pinned = null;
    }
  }
  private under(x: number, y: number): V3 | null {
    const cam = this.w.cam,
      d = this.w.r.ray(x, y);
    let t = 1;
    const e = this.e;
    for (let i = 0; i < 260 && t < 2500; i++) {
      const q: V3 = [cam.eye[0] + d[0] * t, cam.eye[1] + d[1] * t, cam.eye[2] + d[2] * t],
        g = q[1] - e.ground(q[0], q[2]);
      if (g < 0.05) return [q[0], e.ground(q[0], q[2]), q[2]];
      t += Math.max(0.2, g * 0.55);
    }
    return null;
  }
  private plot: { gx: number; gz: number; ok: boolean } | null = null;
  private ghost() {
    const v = this.e.view,
      t = this.tool;
    v.ghost = 0;
    v.picked = this.picked + 1;
    this.w.brush = undefined;
    this.plot = null;
    if (!t || this.w.cam.space > 0) return;
    const p = this.spot();
    if (!p) return;
    if (t.kind === 'dig') {
      this.w.brush = [p[0], p[2], t.size, 1];
      return;
    }
    const b = BUILDINGS[t.id],
      w = t.flip ? b.d : b.w,
      d = t.flip ? b.w : b.d,
      fx = (p[0] + 322) / 4 - w / 2,
      fz = (p[2] + 322) / 4 - d / 2,
      fits = (x: number, z: number) => x > 0 && z > 0 && x < 158 && z < 158 && this.e.fits(t.id, x, z, t.flip);
    let gx = Math.round(fx),
      gz = Math.round(fz),
      ok = fits(gx, gz);
    // Slide to the nearest plot that works, within four cells.
    if (!ok) {
      let best = 20;
      const x0 = gx,
        z0 = gz;
      for (let x = x0 - 4; x <= x0 + 4; x++)
        for (let z = z0 - 4; z <= z0 + 4; z++) {
          const far = (x - fx) ** 2 + (z - fz) ** 2;
          if (far < best && fits(x, z)) {
            best = far;
            gx = x;
            gz = z;
            ok = true;
          }
        }
    }
    v.ghost = 1;
    v.ghost_kind = t.id;
    v.ghost_x = -322 + (gx + w / 2) * 4;
    v.ghost_z = -322 + (gz + d / 2) * 4;
    v.ghost_rot = t.flip ? Math.PI / 2 : 0;
    v.ghost_ok = +(ok && this.can(this.cost(0, t.id)));
    this.w.ghostOk = !!v.ghost_ok;
    this.plot = { gx, gz, ok };
  }
  place() {
    const t = this.tool,
      p = this.plot;
    if (!t || t.kind !== 'build') return;
    if (!p?.ok) {
      this.sound.play('no');
      this.ui.toast('It does not fit there. Keep off streets, slopes and other buildings.', 'bad');
      return;
    }
    if (this.build(t.id, 1, p.gx | (p.gz << 8) | (t.flip ? 1 << 16 : 0))) {
      const v = this.e.view;
      this.w.r.sparks.dust(v.ghost_x, this.e.ground(v.ghost_x, v.ghost_z), v.ghost_z, 14, 1.4);
      if (!this.can(this.cost(0, t.id))) this.tool = null;
    }
  }
  private dig(dt: number) {
    const t = this.tool!,
      p = this.pad;
    const on = p.is('act') || p.using;
    this.digT -= dt;
    const at = this.spot();
    if (!on) {
      if (at) this.digLevel = at[1];
      return;
    }
    if (!at || this.digT > 0) return;
    this.digT = 0.09;
    const v = this.e.x.obm_dig(this.e.p.land, at[0], at[2], t.size, 0.35, t.mode, this.digLevel) as number;
    if (!v) {
      return;
    }
    this.dug += Math.abs(v);
    this.w.r.terrain.touch(at[0], at[2], t.size + 4);
    this.w.r.sparks.dust(at[0], at[1], at[2], 5, 0.9);
    this.sound.play('hit', 0.5);
    if (t.mode === 0) {
      const c = this.e.colony,
        r = R.scrap,
        n = add2(this.e.at('stock', r), big(Math.abs(v) * 0.4));
      c.stock[r * 2] = n[0];
      c.stock[r * 2 + 1] = n[1];
    }
  }
  private taps() {
    for (const q of this.pad.taps.splice(0)) {
      if (q.right) {
        if (this.tool) this.tool = null;
        else this.picked = this.bot = -1;
        continue;
      }
      if (this.w.cam.space > 0) continue;
      if (this.tool && this.pad.device === 'touch') {
        this.pinned = this.under(q.x, q.y);
        continue;
      }
      if (this.tool?.kind === 'build') {
        this.place();
        continue;
      }
      if (this.tool) continue;
      const o = this.w.cam.eye,
        d = this.w.r.ray(q.x, q.y),
        i = this.e.pick(o, d, 260);
      if (i !== K.NOWHERE) {
        const s = this.e.swarm,
          near = Math.hypot(s.x[i] - o[0], s.z[i] - o[2]);
        const wall = this.e.cast(o, d, near);
        if (wall < 0 || wall > near - 2) {
          this.boop(i);
          this.bot = i;
          this.picked = -1;
          this.ui.refresh();
          continue;
        }
      }
      this.bot = -1;
      const at = this.e.cast(o, d, 900);
      this.picked = -1;
      if (at > 0) {
        const x = o[0] + d[0] * at,
          z = o[2] + d[2] * at,
          t = this.e.town;
        for (let k = 0; k < t.n; k++)
          if (Math.abs(x - t.x[k]) < t.w[k] && Math.abs(z - t.z[k]) < t.d[k]) {
            this.picked = k;
            this.sound.play('open');
          }
      }
      this.ui.refresh();
    }
  }
  /** The act button, pressed once. */
  private context() {
    const h = this.e.hero,
      c = this.e.colony;
    if (this.tool?.kind === 'build') {
      this.place();
      return;
    }
    if (h.near_kind === 4) {
      const s = h.near_id;
      if (c.site[s] === 1 && c.era >= 3) this.claim(s);
      else if (c.site[s] >= 2) this.ui.toast('Claimed. The robots here say hello.', 'good');
    } else if (h.near_kind === 3) {
      this.picked = h.near_id;
      this.ui.refresh();
    } else if (h.near_kind === 5) this.ui.open('research');
  }
  /** Sounds, sparks and squash for things that just happened. */
  private feel(dt: number) {
    const e = this.e,
      h = e.hero,
      s = this.w.r.sparks,
      a = this.sound,
      v = this.ev,
      y = h.y;
    const d = (k: keyof typeof v) => {
      const n = (h as any)['ev_' + k] - v[k];
      v[k] = (h as any)['ev_' + k];
      return n;
    };
    if (d('jump')) {
      a.play('jump');
      s.dust(h.x, y, h.z, 5, 0.3);
      h.squash = 1.22;
    }
    if (d('land')) {
      a.play('land', clamp(h.hard / 18, 0.3, 1));
      s.dust(h.x, y, h.z, 9, 0.35 + h.hard * 0.012);
      if (h.hard > 20) {
        this.w.cam.shake = Math.min(0.8, h.hard / 40);
        this.pad.rumble(0.6, 130);
      }
    }
    const p = d('pick');
    if (p) {
      this.chain = this.w.time - this.chainAt < 1.3 ? this.chain + 1 : 0;
      this.chainAt = this.w.time;
      a.play('pick', 1, this.chain % 8);
      s.burst(h.x, y + 0.9, h.z, 4, [1, 0.8, 0.35], { speed: 1.8, up: 2.4, s: 0.06 });
      this.pad.rumble(0.12, 30);
    }
    if (d('hit')) {
      a.play('hit');
      const c = h.dig_res < 25 ? toLinear(hex(RESOURCES[h.dig_res].color)) : ([1, 0.6, 0.2] as V3);
      s.burst(h.x + Math.sin(h.face) * 1.1, y + 0.9, h.z + Math.cos(h.face) * 1.1, 7, c, {
        speed: 3.4,
        up: 3.4,
        k: h.dig_res < 25 ? 2 : 0,
        s: 0.09,
      });
      this.pad.rumble(0.2, 40);
    }
    if (d('hook')) a.play('hook');
    if (d('drop')) {
      a.play('drop');
    }
    if (d('done')) {
      a.play('done');
    }
    if (h.mode === K.H_HOOK) s.rope([h.x, y + 1.2, h.z], [h.hook_x, h.hook_y, h.hook_z], 0.045, [0.9, 0.45, 0.12]);
    if (h.mode === K.H_FLY) {
      this.flown = true;
      if (Math.random() < 0.5)
        s.add({
          x: h.x + (Math.random() - 0.5) * 0.4,
          y: y + 0.1,
          z: h.z + (Math.random() - 0.5) * 0.4,
          vy: -4,
          s: 0.16,
          life: 0.35,
          r: 0.3,
          gr: 0.9,
          b: 1,
        });
    }
    if (h.mode === K.H_SLIDE && Math.random() < 0.6) s.dust(h.x, y, h.z, 1, 0.3);
    const st = Math.floor((h.phase * 4.2) / Math.PI);
    if (h.mode === K.H_WALK && Math.hypot(h.vx, h.vz) > 1.5 && st !== this.stride) {
      a.play('step', 0.8);
      if (h.speed > 10) s.dust(h.x, y, h.z, 1, 0.22);
    }
    this.stride = st;
    // New arrivals.
    const born = val(e.num('born')),
      n = born - this.born;
    this.born = born;
    if (n > 0.5) a.play('born', clamp(1.1 - this.log * 0.13, 0.12, 1), Math.floor(born));
    // Buildings finishing, rockets leaving.
    const t = e.town,
      cam = this.w.cam;
    for (let i = 0; i < t.n; i++) {
      if (t.prog[i] >= 1 && t.age[i] < dt * 1.5 * this.speed) {
        s.dust(t.x[i], t.y[i], t.z[i], 16, 1.6);
        s.burst(t.x[i], t.y[i] + t.h[i] * 0.7, t.z[i], 18, [1, 0.6, 0.2], { speed: 6, up: 7, s: 0.14 });
        if (Math.hypot(t.x[i] - cam.focus[0], t.z[i] - cam.focus[2]) < 160) a.play('done', 0.6);
      }
    }
    const turn = e.view.turn[B.pad];
    if (c_built(e, B.pad)) {
      const k = Math.floor(turn / 46 + 0.28);
      if (k > this.launched) {
        this.launched = k;
        this.meta.launches++;
        a.play('launch');
      }
    }
  }
  private news(n: number) {
    if (!n) return;
    if (n < 100) {
      const v = EVENTS[n - 1];
      this.ui.toast(`${v.name}. ${v.text}`, v.good ? 'good' : 'bad', 'event');
      this.sound.play(v.good ? 'good' : 'bad');
      return;
    }
    const s = n - 100,
      l = this.e.land;
    this.ui.toast(`Scouts found a site in the ${BIOMES[l.site_bio[s]]}: ${RESOURCES[l.site_res[s]].name}.`, 'good', 'map');
    this.sound.play('good');
  }
  private chat(dt: number) {
    if (!this.set.chatter) return;
    this.barkIn -= dt;
    if (this.barkIn > 0) return;
    this.barkIn = 5 + Math.random() * 7;
    const s = this.e.swarm,
      h = this.e.hero,
      c = this.e.colony,
      near: number[] = [];
    if (this.w.cam.dist > 60) return;
    for (let i = 0; i < s.n && near.length < 24; i++) {
      const dx = s.x[i] - h.x,
        dz = s.z[i] - h.z;
      if (dx * dx + dz * dz < 130 && s.state[i] !== 8) near.push(i);
    }
    if (!near.length) return;
    const i = pick(near),
      role = ROLES[s.role[i]].id;
    let set: string[] = (BARKS as any)[role] ?? BARKS.any;
    const q = Math.random();
    if (c.short === 1 && q < 0.5) set = BARKS.power;
    else if (c.short === 3 && q < 0.5) set = BARKS.signal;
    else if (c.short === 4 && q < 0.5) set = BARKS.full;
    else if (s.cargo[i] && q < 0.35) set = BARKS.carry;
    else if (q < 0.6) set = BARKS.any;
    this.say(i, pick(set));
    this.sound.play('bark', 0.6, i);
  }
  /** Things worth noticing, a few times a second. */
  private watch() {
    const e = this.e,
      c = e.colony,
      m = this.meta,
      h = e.hero,
      ui = this.ui,
      log = this.log;
    m.best = Math.max(m.best, log);
    // Milestones: 10, 100, 1000 …
    const rung = Math.floor(log10(this.robots()) + 1e-9);
    if (rung > m.milestone) {
      m.milestone = rung;
      if (!m.times['p' + rung]) m.times['p' + rung] = c.time;
      if (rung >= 1) {
        const v = fmt([1, rung], true);
        ui.banner(
          `${v} robots`,
          [
            '',
            'Ten of you. Ten!',
            'They have started forming queues for fun.',
            'You no longer recognise everyone. They still recognise you.',
            'From above, it looks like weather.',
            'The ground hums when they all walk at once.',
            'A city’s worth of robots. Not one spare chair.',
          ][rung] ?? `Reached after ${clock(c.played)}.`,
          'count',
        );
        this.sound.play('big');
        this.w.r.sparks.confetti(h.x, h.y + 2, h.z, 60);
      }
    }
    if (c.era !== this.era) {
      if (c.era > this.era) {
        const q = ERAS[c.era];
        ui.banner(`${q.name} Era`, q.note, 'era');
        this.sound.play('big');
        if (!m.times['e' + c.era]) m.times['e' + c.era] = c.time;
        m.journal.unshift([c.time, `The ${q.name} Era began.`]);
        this.applyPattern();
      }
      this.era = c.era;
    }
    if (c.mark !== this.mark) {
      if (c.mark > this.mark) {
        ui.banner(MARKS[c.mark].name, 'Every robot, refitted. Look at them.', 'mark');
        const s = e.swarm;
        for (let i = 0; i < Math.min(s.n, 160); i++)
          this.w.r.sparks.burst(s.x[i], s.y[i] + 0.7, s.z[i], 3, [0.3, 1, 0.9], { speed: 2 });
      }
      this.mark = c.mark;
    }
    const st = sum(c.mega_stage);
    if (st > this.stages) {
      for (let i = 0; i < MEGAS.length; i++)
        if (c.mega_stage[i] >= MEGAS[i].stages && !m.seen.includes('mega' + i)) {
          m.seen.push('mega' + i);
          ui.banner(MEGAS[i].name, 'Finished. ' + MEGAS[i].note, 'era');
          m.journal.unshift([c.time, `${MEGAS[i].name} was finished.`]);
        }
      if (st > this.stages) {
        this.sound.play('big');
        ui.toast('A megastructure stage is complete.', 'good', 'mega');
      }
    }
    this.stages = st;
    if (c.news > this.arrivals && !c.rule[9])
      for (const i of STARS.keys())
        if (c.star[i] === 2) {
          ui.toast(`Your ship has reached ${STARS[i].name}. Somebody has a question.`, 'good', 'new');
          this.sound.play('good');
        }
    this.arrivals = c.news;
    if (c.lit > this.lit) this.sound.play('big');
    this.lit = c.lit;
    SKIES.forEach((q, i) => {
      if (m.seen.includes('sky' + i) || !skyDone(c.star, i)) return;
      m.seen.push('sky' + i);
      ui.banner(q.name, 'Every star of it, lit. ' + q.note, 'era');
      m.journal.unshift([c.time, `We finished ${q.name}.`]);
      this.sound.play('big');
    });
    const f = sum(c.feature);
    if (f !== this.featured) {
      this.featured = f;
      for (const k of Object.keys(F))
        if (c.feature[(F as any)[k]] && !this.unlocked.has(k)) {
          this.unlocked.add(k);
          const t = TIPS[k];
          if (t) ui.toast(t, 'tip', 'new');
        }
      ui.refresh();
    }
    // Sites are also found the old-fashioned way.
    if (h.near_kind === 4 && c.site[h.near_id] === 0) {
      c.site[h.near_id] = 1;
      c.found++;
      const l = e.land;
      ui.banner(
        BIOMES[l.site_bio[h.near_id]],
        `You found a deposit of ${RESOURCES[l.site_res[h.near_id]].name.toLowerCase()}. ${c.era >= 3 ? 'Claim it to send couriers.' : 'Robots can claim it once the Autonomous Era begins.'}`,
        'site',
      );
      this.sound.play('good');
    }
    const g = GOALS[m.goal];
    if (g && this.goalDone(g.need)) {
      while (GOALS[m.goal] && this.goalDone(GOALS[m.goal].need)) m.goal++;
      this.sound.play('good');
      ui.refresh();
    }
    LOGS.forEach(([, trig]: any, i: number) => {
      if (m.logs.includes(i)) return;
      const [k, v] = trig;
      const ok =
        k === 'pop'
          ? log10(this.robots()) >= v && (v > 0 || c.time > 2)
          : k === 'era'
            ? c.era >= v
            : k === 'tech'
              ? c.rank[(T as any)[v]] > 0
              : k === 'site'
                ? c.found >= v
                : k === 'mega'
                  ? MEGAS.filter((q: any, j: number) => c.mega_stage[j] >= q.stages).length >= v
                  : k === 'run'
                    ? c.runs >= v
                    : k === 'sky'
                      ? skyDone(c.star, v)
                      : k === 'star' || k === 'berths' || k === 'strength' || k === 'lit'
                        ? this.aloft(k) >= v
                        : false;
      if (ok) {
        m.logs.push(i);
        m.unread++;
        ui.letter(i);
      }
    });
    const facts = this.facts();
    for (const a of AWARDS)
      if (!m.awards.includes(a.id) && a.test(facts)) {
        m.awards.push(a.id);
        if (c.mode !== 4) ui.toast(`${a.name}. ${a.note}`, 'award', 'award');
      }
    if (c.played >= m.next) {
      m.history.push([
        Math.round(c.time),
        +log.toFixed(3),
        +log10(e.at('gain', R.data)).toFixed(3),
        +log10(e.num('made')).toFixed(3),
        +log10(e.at('gain', R.scrap)).toFixed(3),
      ]);
      m.next = c.played + m.every;
      if (m.history.length > 480) {
        m.history = m.history.filter((_, i) => i % 2 === 0);
        m.every *= 2;
      }
    }
  }
  goalDone([k, id, n]: [string, string, number]) {
    const c = this.e.colony,
      h = this.e.hero;
    return k === 'picked'
      ? h.picked >= n
      : k === 'pop'
        ? val(this.robots()) >= (n === 1 ? 2 : n)
        : k === 'tech'
          ? c.rank[(T as any)[id]] >= n
          : k === 'built'
            ? c.built[(B as any)[id]] >= n
            : k === 'sites'
              ? c.claimed >= n
              : k === 'mega'
                ? sum(c.mega_stage) >= n
                : k === 'worlds'
                  ? this.worlds() >= n
                  : k === 'runs'
                    ? c.runs >= n
                    : this.aloft(k) >= n;
  }
  /** Counts of things overhead, by the names goals and logs use for them. */
  aloft(k: string) {
    const c = this.e.colony;
    if (k === 'star') return c.star.reduce((far, s, i) => (s >= 3 ? i : far), 0);
    return k === 'berths' ? berths(c) : k === 'strength' ? c.strength : k === 'lit' ? c.lit : k === 'skies' ? c.skies : 0;
  }
  goalShare([k, id, n]: [string, string, number]) {
    const c = this.e.colony,
      h = this.e.hero;
    if (k === 'picked') return h.picked / n;
    if (k === 'pop') return n > 1000 ? this.log / Math.log10(n) : val(this.robots()) / n;
    if (k === 'tech') {
      const q = this.cost(1, (T as any)[id]);
      const t = TECHS[(T as any)[id]],
        paid = Math.min(...q.map(([r, a]) => share(this.e.at('stock', r), a)));
      return t.gate ? Math.min(paid, val(this.e.ask(13, (T as any)[id])) / t.gate[1]) : paid;
    }
    if (['berths', 'strength', 'lit', 'skies', 'star'].includes(k)) return this.aloft(k) / n;
    if (k === 'built') {
      const b = (B as any)[id];
      if (c.queued[b]) {
        const t = this.e.town;
        for (let i = 0; i < t.n; i++) if (t.kind[i] === b && t.prog[i] < 1) return 0.5 + t.prog[i] / 2;
      }
      return Math.min(...this.cost(0, b).map(([r, a]) => share(this.e.at('stock', r), a))) * 0.5;
    }
    return 0;
  }
  /** Drop a quality step if the machine is struggling, once it has settled. */
  private pace(dt: number, now: number) {
    this.frame.fps = this.frame.fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
    if (this.set.quality !== 'auto' || document.hidden) return;
    this.lowFps = this.frame.fps < 42 ? this.lowFps + dt : Math.max(0, this.lowFps - dt * 2);
    if (this.lowFps > 5 && this.autoQ < 3) {
      const order = ['high', 'medium', 'low'],
        cur = order.findIndex((q) => PRESETS[q] === this.w.r.quality);
      this.lowFps = -4;
      this.autoQ++;
      if (cur >= 0 && cur < 2) this.w.r.setQuality(PRESETS[order[cur + 1]]);
      else {
        this.set.robots = Math.max(6000, this.set.robots >> 1);
        this.e.swarm.limit = this.set.robots;
      }
    }
  }
}
const TIPS: Record<string, string> = {
  'role:builder': 'Builders will raise what you order. You can help: stand close and hold the work button.',
  'role:miner': 'Miners are heading for the red and orange ground.',
  doublejump: 'Double jump: press jump again in the air.',
  'role:hauler': 'Haulers feed machines. The Robots panel sets how many.',
  'role:fabricator': 'Fabricators build robots. More of them, more of everyone.',
  grapple: 'Grapple: aim at anything solid and fire.',
  hover: 'Hold jump to glide.',
  designer: 'The Robot Designer is open.',
  terrain: 'The terrain tool is in the Build panel.',
  'role:scout': 'Scouts are leaving the yard. You could go too.',
  directives: 'Directives are open: the settlement can now spend for itself.',
  possess: 'Tap a robot, then Become.',
  flight: 'You can fly. Toggle it, then jump to rise and slide to sink.',
  factions: 'Other machine peoples want to trade.',
  mega: 'Megastructures are open.',
  teleport: 'Open the map to step between claimed sites.',
  colonies: 'Build Mission Control and found colonies on other worlds.',
  stations: 'Orbit is open. Give a station the neighbour it likes and it works harder.',
  farside: 'Three more berths, round the back.',
  stars: 'The star chart is open. Send a ship somewhere near.',
  'fleet:2': 'Two voyages at once now.',
  'fleet:3': 'Three voyages at once now.',
  'fleet:4': 'Four voyages at once now.',
  singularity: 'There is a new choice at the end of the dock.',
  'era:3': 'Keep zooming out. You can see the planet now.',
  'era:5': 'Keep zooming out. You can see the other worlds now.',
  'era:6': 'Keep zooming out. All the way.',
};
export const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
};
export const big = (v: number): N => {
  if (v <= 0) return [0, 0];
  const e = Math.floor(Math.log10(v));
  return [v / 10 ** e, e];
};
export const share = (a: N, b: N) => (b[0] <= 0 ? 1 : a[0] <= 0 ? 0 : clamp(10 ** (log10(a) - log10(b))));
export const enough = (a: N, b: N) => b[0] <= 0 || (a[0] > 0 && log10(a) >= log10(b) - 1e-10);
const less = (a: N, b: N): N => {
  if (a[0] <= 0) return [0, 0];
  const l = log10(a),
    k = b[0] > 0 ? 10 ** (log10(b) - l) : 0,
    v = 1 - k;
  return v <= 1e-9 ? [0, 0] : [10 ** (l + Math.log10(v) - Math.floor(l)), Math.floor(l)];
};
const add2 = (a: N, b: N): N => (a[0] <= 0 ? b : [a[0] + b[0] * 10 ** (b[1] - a[1]), a[1]]);
const pick = <X>(a: readonly X[]): X => a[Math.floor(Math.random() * a.length)];
const c_built = (e: Engine, i: number) => e.colony.built[i] > 0;
const e_restat = (e: Engine) => e.restat();
