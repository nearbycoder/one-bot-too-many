// The rules of the simulation, checked without a browser.
// node tests/engine.mjs [land|saves|economy|sky|soak] : no argument runs them all.
import fs from 'node:fs';
import { log10, loadEngine, val } from '../host/engine.ts';
import { K, LAYOUT, R, T } from '../host/abi.ts';
import * as save from '../game/save.ts';
import { freshMeta } from '../game/meta.ts';
import { fits, weight } from '../game/sky.ts';
import { MODULES, STARS } from '../content/sky.mjs';
import { TECHS } from '../content/tech.mjs';

const bytes = fs.readFileSync(new URL('../public/engine.wasm', import.meta.url));
const only = process.argv[2];
let bad = 0;
const ok = (name, value, note = '') => {
  if (!value) bad++;
  console.log(value ? 'ok  ' : 'FAIL', name, note);
};
const engine = () => loadEngine(bytes);
const file = async (n) => save.unpack(new Uint8Array(fs.readFileSync(new URL(`./saves/era${n}.obot`, import.meta.url))));
const hash = (a) => {
  let h = 2166136261;
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i += 7) h = Math.imul(h ^ b[i], 16777619);
  return h >>> 0;
};
const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

async function land() {
  const e = await engine();
  const survey = (seed, planet = 0) => {
    e.begin(seed, planet);
    const h = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) h[i] = e.ground(((i % 64) - 32) * 110, ((i >> 6) - 32) * 110);
    return h;
  };
  const a = hash(survey(77)),
    b = hash(survey(78)),
    c = hash(survey(77));
  ok('a seed always makes the same planet', a === c);
  ok('another seed makes another planet', a !== b);
  ok('the same seed differs on another world', hash(survey(77, 2)) !== a);
  let wet = 0,
    sites = 0,
    dry = 0,
    far = 0;
  const biomes = new Set();
  for (let s = 1; s <= 12; s++) {
    const h = survey(s * 9173),
      l = e.land;
    if (h.some((v) => !Number.isFinite(v))) wet += 1000;
    for (let i = 0; i < K.SITES; i++) {
      sites++;
      if (e.ground(l.site_x[i], l.site_z[i]) > -6) dry++;
    }
    if (!(Math.hypot(l.dep_x[0], l.dep_z[0]) < 260)) far++;
    for (let i = 0; i < 1600; i++) biomes.add(e.biome(((i % 40) - 20) * 175, (((i / 40) | 0) - 20) * 175));
  }
  ok('heights are always finite', wet === 0);
  ok('sites stand on dry ground', dry / sites > 0.97, `${dry} of ${sites}`);
  ok('the first deposit is near the start', far === 0);
  ok('all twelve regions exist', biomes.size >= 12, [...biomes].sort((x, y) => x - y).join());
  e.begin(5);
  const y0 = e.ground(180, 180);
  let moved = 0;
  for (let i = 0; i < 400; i++) moved += Math.abs(e.x.obm_dig(e.p.land, 180, 180, 8, 0.35, 0, 0));
  const y1 = e.ground(180, 180);
  ok('digging has a floor', y1 < y0 - 2 && y1 > y0 - 80, `${y0.toFixed(1)} to ${y1.toFixed(1)}`);
  for (let i = 0; i < 800; i++) e.x.obm_dig(e.p.land, 180, 180, 8, 0.35, 1, 0);
  ok('raising has a ceiling', e.ground(180, 180) < y0 + 80, e.ground(180, 180).toFixed(1));
  ok('digging far away changes nothing here', e.ground(400, 400) === (e.begin(5), e.ground(400, 400)));
}

async function saves() {
  const e = await engine();
  const raw = await file(4),
    { meta } = save.restore(e, raw),
    before = save.snapshot(e, meta);
  const other = await engine();
  save.restore(other, await save.unpack(await save.pack(before)));
  let same = 0,
    all = 0;
  for (const f of ['pop', 'stock', 'built', 'rank', 'share', 'mega_stage', 'total']) {
    all++;
    if (hash(e.colony[f]) === hash(other.colony[f])) same++;
  }
  ok('a save round-trips exactly', same === all && hash(e.land.cut) === hash(other.land.cut) && e.town.n === other.town.n);
  for (let i = 0; i < 300; i++) {
    e.tick(0.5);
    other.tick(0.5);
  }
  ok('both go on the same way afterwards', Math.abs(log10(e.num('pop')) - log10(other.num('pop'))) < 1e-9);
  const packed = await save.pack(before);
  let caught = 0;
  const rnd = dice(4);
  for (let i = 0; i < 40; i++) {
    const b = packed.slice();
    b[12 + ((rnd() * (b.length - 12)) | 0)] ^= 1 << ((rnd() * 8) | 0);
    try {
      await save.unpack(b);
    } catch {
      caught++;
    }
  }
  ok('any flipped bit is caught', caught === 40);
  let cut = 0;
  for (const n of [0, 5, 19, 100, packed.length - 1])
    try {
      await save.unpack(packed.slice(0, n));
    } catch {
      cut++;
    }
  ok('a cut-off file is caught', cut === 5);
  const newer = packed.slice();
  new DataView(newer.buffer).setUint32(4, save.FORMAT + 1, true);
  ok(
    'a newer format is refused politely',
    await save.unpack(newer).then(
      () => false,
      (x) => /newer/.test(x.message),
    ),
  );
  // An older save that lacks a field, and one with a field we no longer have.
  const edit = (fn) => {
    const n = new DataView(before.buffer).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(before.subarray(4, 4 + n)));
    const body = before.slice(4 + n);
    const [h, b] = fn(head, body),
      t = new TextEncoder().encode(JSON.stringify(h)),
      o = new Uint8Array(4 + t.length + b.length);
    new DataView(o.buffer).setUint32(0, t.length, true);
    o.set(t, 4);
    o.set(b, 4 + t.length);
    return o;
  };
  const old = edit((h, b) => {
    delete h.meta.photos;
    h.fields.push(['Colony', 'long_gone', 'f64', 4]);
    const o = new Uint8Array(b.length + 32);
    o.set(b);
    return [h, o];
  });
  const third = await engine(),
    m = save.restore(third, old);
  ok(
    'unknown fields are skipped and missing ones get defaults',
    m.meta.photos === 0 && log10(third.num('pop')) === log10(num(before, e)),
  );
  ok('codes survive copy and paste', hash(save.fromCode(save.toCode(packed).replace(/(.{76})/g, '$1\n'))) === hash(packed));
  ok('saves stay small', packed.length < 400_000, `${(packed.length / 1024).toFixed(0)} KB at ${e.town.n} buildings`);
  function num() {
    const q = save.restore(third, before);
    const v = third.num('pop');
    save.restore(third, old);
    return v;
  }
}

async function economy() {
  const e = await engine(),
    c = e.colony;
  e.begin(3);
  const give = (r, m, x) => c.stock.set([m, x], R[r] * 2);
  // One robot costs what it says, and one robot appears.
  give('scrap', 2.5, 1);
  const price = val(e.ask(2, 0, 0)),
    had = val(e.at('stock', R.scrap));
  ok('building a robot works', e.replicate());
  ok('it costs exactly its price', Math.abs(had - val(e.at('stock', R.scrap)) - price) < 1e-9 && val(e.num('pop')) === 1);
  give('scrap', 1, 0);
  ok('without scrap there is no robot', !e.replicate() && val(e.num('pop')) === 1);
  give('scrap', 1, 6);
  let n = 0;
  while (e.replicate() && n++ < 100);
  ok(
    'signal limits the population',
    val(e.num('pop')) <= val(e.num('cap')) + 1e-9,
    `${val(e.num('pop'))} of ${val(e.num('cap'))}`,
  );
  // Nothing goes negative or above the shelves over a long mixed run.
  save.restore(e, await file(2));
  let low = 0,
    over = 0,
    nan = 0;
  for (let i = 0; i < 4000; i++) {
    e.tick(0.5);
    for (let r = 0; r < K.RES_N; r++) {
      const v = e.at('stock', r);
      if (v[0] < 0) low++;
      if (!Number.isFinite(v[0]) || !Number.isFinite(v[1])) nan++;
      if (r !== R.data && log10(v) > log10(e.num('store')) + 1e-6 && val(e.at('gain', r)) > 0 && i > 200) over++;
    }
  }
  ok('stock never goes below nothing', !low);
  ok('numbers stay finite', !nan);
  ok('storage is respected', !over, String(over));
  // Step size must not change the outcome: watched, simplified and away agree.
  const run = async (dt) => {
    const q = await engine();
    save.restore(q, await file(4));
    q.colony.phys = 0;
    for (let t = 0; t < 1200; t += dt) q.tick(dt);
    return q;
  };
  const fine = await run(0.05),
    mid = await run(1),
    wide = await run(5);
  const gap = (a, b) =>
    Math.max(
      ...['scrap', 'ore', 'copper', 'plate', 'circuit', 'alloy'].map((r) =>
        Math.abs(log10(a.at('total', R[r])) - log10(b.at('total', R[r]))),
      ),
    );
  ok('one-second steps match fine steps', gap(fine, mid) < 0.01, gap(fine, mid).toExponential(1));
  ok('five-second steps match fine steps', gap(fine, wide) < 0.03, gap(fine, wide).toExponential(1));
  // Crossing from walking robots to counted ones must not jump.
  const hop = await engine();
  save.restore(hop, await file(2));
  const hc = hop.colony;
  const rate = () => {
    const t0 = val(hop.at('total', R.ore));
    for (let i = 0; i < 1200; i++) {
      hop.tick(1 / 60);
      hop.step(1 / 60);
    }
    return (val(hop.at('total', R.ore)) - t0) / 20;
  };
  hc.pop.set([2.99, 3]);
  hc.breed = 0;
  hc.cap.set([2.99, 3]);
  for (let i = 0; i < 4800; i++) {
    hop.tick(1 / 60);
    hop.step(1 / 60);
  }
  const p1 = hc.phys,
    r1 = rate();
  hc.pop.set([3.05, 3]);
  hop.tick(0.01);
  rate();
  const p2 = hc.phys,
    r2 = rate();
  ok('the change from watched to counted happens', p1 !== p2, `${p1} to ${p2}`);
  ok('and income does not jump', r1 > 0 && Math.abs(r2 / r1 - 1) < 0.2, `${r1.toFixed(1)} to ${r2.toFixed(1)} ore/s`);
}

/** The ring and the star chart, through the same calls the page makes. */
async function sky() {
  const e = await engine(),
    c = e.colony,
    r = dice(9);
  const rich = () => {
    for (let k = 0; k < K.RES_N; k++) c.stock.set([5, 60], k * 2);
  };
  // Runs from before there was anything up here still open, and can catch up.
  for (const n of [2, 4, 7]) {
    save.restore(e, await file(n));
    e.restat();
    for (let i = 0; i < 200; i++) e.tick(1);
    ok(
      `an era ${n} save from 1.0 has a dark sky and an empty ring`,
      c.lit === 0 && c.strength === 0 && c.berths === 0 && Number.isFinite(log10(e.num('pop'))),
    );
  }
  const moor = TECHS.findIndex((t) => t.id === 'moorings'),
    sails = TECHS.findIndex((t) => t.id === 'sails');
  rich();
  ok('and can still research both', e.learn(moor) && (rich(), e.learn(sails)) && c.berths >= 3 && c.ships === 1);
  rich();
  ok('stars have kinds and people even then', e.voyage(1) && c.star_kind.some((k) => k > 0) && c.star_meet.some((k) => k > 0));

  // The page predicts what a swap is worth. It has to be right.
  save.restore(e, await file(5));
  e.restat();
  const n = c.berths;
  let worst = 0;
  for (let k = 0; k < 200; k++) {
    rich();
    const a = (r() * n) | 0,
      b = (r() * n) | 0,
      w = weight(c.berth, c.berth_lv, n),
      was = c.strength;
    if (k % 3) e.berth(a, 1 + ((r() * MODULES.length) | 0));
    else e.swapBerths(a, b);
    worst = Math.max(worst, Math.abs(c.strength / was / (weight(c.berth, c.berth_lv, n) / w) - 1));
    for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(val(e.ask(15, i)) - fits(c.berth, n)[i]));
  }
  ok('page and engine agree on every seating', n > 5 && worst < 1e-6, `${n} berths, ${worst.toExponential(1)}`);
  const kinds = [...c.berth],
    lv = [...c.berth_lv];
  for (let k = 0; k < K.RES_N; k++) c.stock.set([0, 0], k * 2);
  ok(
    'nothing moves without fuel',
    !e.swapBerths(0, 1) && !e.raiseBerth(0) && !e.berth(0, (kinds[0] % 8) + 1) && kinds.every((v, i) => v === c.berth[i]),
  );
  ok('levels survive the shuffle', lv.reduce((a, b) => a + b) === [...c.berth_lv].reduce((a, b) => a + b));

  // Light every star, one answer at a time, and never the same one twice.
  save.restore(e, await file(6));
  e.restat();
  let trips = 0;
  const first = c.lit,
    met = [...c.star].filter((s) => s === 1 || s === 2).length;
  for (let k = 0; k < 4000 && c.lit < STARS.length - 1; k++) {
    rich();
    for (let i = 0; i < STARS.length; i++) {
      if (c.star[i] === 2) e.answer(i, k & 1);
      if (e.open(3, i) && e.voyage(i)) trips++;
    }
    e.tick(5);
  }
  ok('every star can be lit from a real run', c.lit === STARS.length - 1 && c.skies === 6, `${c.lit} lit`);
  ok('with one voyage each', trips + met + first === STARS.length - 1, `${trips} voyages from ${first}`);
  ok(
    'and the end of the chart opens what it should',
    val(
      e.ask(
        13,
        TECHS.findIndex((t) => t.id === 'elsewhere'),
      ),
    ) === 1,
  );
  // Away for hours: ships arrive, and wait politely for an answer.
  save.restore(e, await file(6));
  c.rule[9] = 0;
  const out = [...c.ship_to].filter(Boolean).length;
  e.away(3600 * 3, 2000);
  ok(
    'voyages arrive while nobody is watching',
    out > 0 && [...c.ship_to].filter(Boolean).length === 0 && [...c.star].filter((s) => s === 2).length >= out,
  );
}

/** Do everything, in any order, for a long time. The engine traps on overflow, so a crash shows. */
async function soak() {
  const e = await engine();
  let acts = 0;
  const count = (k) => LAYOUT.Colony.fields[k][2];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const r = dice(seed * 101),
      i = (n) => (r() * n) | 0;
    if (seed === 1) e.begin(seed);
    else save.restore(e, await file([2, 4, 7, 5, 6][seed - 2]));
    const c = e.colony,
      h = e.hero;
    if (seed > 1) c.feature.fill(1);
    let last = '';
    try {
      for (let k = 0; k < 900; k++) {
        const dt = [0.0005, 0.016, 0.05, 1][i(4)];
        const act = i(32);
        last = `${seed}/${k} act ${act}`;
        acts++;
        if (act === 0) e.build(i(count('built')));
        if (act === 1) e.build(i(count('built')), i(160) | (i(160) << 8) | (i(2) << 16));
        if (act === 2) e.learn(i(count('rank')));
        if (act === 3) e.demolish(1 + i(Math.max(1, e.town.n + 3)));
        if (act === 4) e.mega(i(count('mega_stage')));
        if (act === 5) e.world(i(8));
        if (act === 6) e.claim(i(K.SITES));
        if (act === 7) e.trade(i(4));
        if (act === 8) e.event(i(12));
        if (act === 9) c.share[i(8)] = i(60);
        if (act === 10) {
          h.x = (r() - 0.5) * 8000;
          h.z = (r() - 0.5) * 8000;
          h.y = e.ground(h.x, h.z) + r() * 300;
          h.mode = i(6);
        }
        if (act === 11) e.direct(true);
        if (act === 12) e.x.obm_dig(e.p.land, (r() - 0.5) * 7600, (r() - 0.5) * 7600, 4 + i(12), 0.35, i(3), r() * 40);
        if (act === 13) e.town.prog.fill(0, 1, e.town.n);
        if (act === 14) e.away(1 + r() * 9000, 40 + i(300));
        if (act === 15) for (let q = 0; q < 20; q++) e.replicate();
        if (act === 16) c.rule[i(4)] = i(2);
        if (act === 17) e.mend(i(3));
        // Past the ends on purpose: an index the page got wrong must be refused, not obeyed.
        if (act === 24) e.berth(i(14), i(10));
        if (act === 25) e.raiseBerth(i(14));
        if (act === 26) e.swapBerths(i(14), i(14));
        if (act === 27) e.voyage(i(K.STAR_N + 2));
        if (act === 28) for (let q = 0; q < K.STAR_N + 2; q++) e.answer(q, i(2));
        if (act === 29) c.rule[8 + i(2)] = i(2);
        if (act === 30) for (let q = 11; q < 17; q++) e.ask(q, i(130), i(3));
        if (act === 18) {
          const p = 10 ** (r() * 4);
          c.pop.set([p / 10 ** Math.floor(Math.log10(p)), Math.floor(Math.log10(p)) + i(280)]);
        }
        for (const q of ['mx', 'mz', 'up']) e.input[q] = r() * 2 - 1;
        for (const q of ['jump', 'hold', 'sprint', 'slide', 'fly', 'hook', 'act']) e.input[q] = i(4) === 0 ? 1 : 0;
        const y = r() * 6.3;
        e.input.ax = Math.sin(y);
        e.input.ay = r() - 0.5;
        e.input.az = Math.cos(y);
        e.tick(dt);
        e.fate(dt);
        e.step(Math.min(dt, 0.05));
        e.chart(i(20) === 0);
        view(e, r);
        e.props(h.x, h.z, 6);
        e.emit();
        e.pick([h.x, h.y + 5, h.z], [Math.sin(y), -0.2, Math.cos(y)], 260);
      }
      const good = [h.x, h.y, h.z, ...c.pop].every(Number.isFinite);
      ok(`soak, seed ${seed}`, good);
    } catch (x) {
      ok(
        `soak, seed ${seed}`,
        false,
        `${last}: ${x.message} ${(x.stack ?? '')
          .split('\n')
          .slice(1, 6)
          .map((l) => l.trim().replace(/\(?wasm:\/\/\S*:/, ''))
          .join(' < ')}`,
      );
    }
  }
  // Robots on the very border of the map once rounded into a cell past the end.
  const edge = await engine();
  save.restore(edge, await file(2));
  edge.swarm.limit = 4000;
  edge.step(1 / 60);
  let fell = '';
  for (const v of [319.99998, 319.9999, 320, -320, -319.99998])
    for (let k = 0; k < 4; k++) {
      const s = edge.swarm;
      for (let i = 0; i < 64; i++) {
        s.x[i] = v;
        s.z[i] = k & 1 ? v : 319.99998;
      }
      try {
        edge.step(1 / 60);
      } catch (x) {
        fell ||= `${v}: ${x.message}`;
      }
    }
  ok('robots can stand on the border', !fell, fell);
  console.log('    ', acts, 'random actions');
}
/** The draw list may never point past the instance buffer, or the card drops the whole frame. */
async function culling() {
  const e = await loadEngine(bytes, K.BOTS, 2000);
  save.restore(e, await file(4));
  e.swarm.limit = 20000;
  for (let i = 0; i < 20; i++) e.step(1 / 60);
  const v = e.view;
  for (let i = 0; i < 24; i += 4) v.plane.set([0, 1, 0, 1e6], i);
  v.eye_y = 40;
  v.near_lod = 30;
  v.mid_lod = 120;
  v.reach = 1400;
  e.emit();
  let end = 0;
  for (let i = 0; i < v.draws; i++) end = Math.max(end, v.draw[i * 3 + 1] + v.draw[i * 3 + 2]);
  ok('a full screen never overruns the buffer', v.n > 2000 && end === 2000, `${v.n} wanted, ${end} drawn`);
}

/** Point the view somewhere, sometimes somewhere impossible: a canvas with no size gives a frustum of NaN. */
function view(e, r) {
  const v = e.view,
    h = e.hero,
    broken = r() < 0.03 ? NaN : 1;
  v.eye_x = h.x + (r() - 0.5) * 800;
  v.eye_y = h.y + r() * 900 * broken;
  v.eye_z = h.z + (r() - 0.5) * 800;
  for (let i = 0; i < 24; i += 4) {
    const x = r() - 0.5,
      y = r() - 0.5,
      z = r() - 0.5,
      l = Math.hypot(x, y, z);
    v.plane.set([(x / l) * broken, y / l, z / l, r() * 900], i);
  }
  v.near_lod = 10 + r() * 60;
  v.mid_lod = 60 + r() * 200;
  v.reach = r() < 0.5 ? 400 : 1400;
  v.time = r() * 1e6;
  v.dt = r() * 0.05;
  v.night = r();
  v.hero_on = r() < 0.5 ? 1 : 0;
  v.picked = (r() * 1200) | 0;
  v.ghost = r() < 0.3 ? 1 : 0;
  v.ghost_kind = (r() * 60) | 0;
  v.ghost_x = h.x;
  v.ghost_z = h.z;
}

for (const [name, run] of Object.entries({ land, saves, economy, sky, culling, soak }))
  if (!only || only === name) {
    const t = performance.now();
    await run();
    console.log(`     ${name} ${((performance.now() - t) / 1000).toFixed(1)}s`);
  }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
