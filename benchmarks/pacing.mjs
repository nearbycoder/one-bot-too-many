// Plays the game: a person who picks things up, builds by hand until the
// settlement can, and spends sensibly. Prints when each milestone lands, how
// long every era lasts and the longest wait in it for something new.
// node benchmarks/pacing.mjs [hours] [seed] [-v] [--runs=n] [--saves]
import fs from 'node:fs';
import { loadEngine, val, log10 } from '../host/engine.ts';
import { F } from '../host/abi.ts';
import { TECHS, PERKS } from '../content/tech.mjs';
import { BUILDINGS, ERAS, RESOURCES, STATS } from '../content/economy.mjs';
import { STARS } from '../content/sky.mjs';
import * as save from '../game/save.ts';
import { freshMeta } from '../game/meta.ts';
const e = await loadEngine(fs.readFileSync(process.env.ENGINE ?? new URL('../public/engine.wasm', import.meta.url)));
const hours = Number(process.argv[2] ?? 30),
  seed = Number(process.argv[3] ?? 11),
  log = process.argv.includes('-v'),
  runs = Number(process.argv.find((a) => a.startsWith('--runs='))?.slice(7) ?? 1);
const keep = process.argv.includes('--saves'),
  kept = new Set();
const c = e.colony,
  h = e.hero;
const clock = (s) =>
  `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const short = ['-', 'power', 'transport', 'signal', 'storage', 'parts'];
const goal = [2, 5, 10, 20, 50, 100, 200, 500];
for (let i = 3; i < 90; i++) goal.push(10 ** i);
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** Swap stations for as long as a swap helps and fuel allows. */
function arrange() {
  for (let round = 0; round < 3; round++)
    for (let a = 0; a < c.berths; a++)
      for (let b = a + 1; b < c.berths; b++) {
        const was = c.strength;
        if (e.swapBerths(a, b) && c.strength < was - 1e-9) e.swapBerths(a, b);
      }
}
async function play(run) {
  let t = 0,
    next = 0,
    era = 0,
    hand = 0,
    act = 0,
    shown = 0,
    mark = 0,
    berths = 0;
  const eras = [{ from: 0, things: 0, gap: 0, last: 0, what: '' }],
    seen = new Set();
  const say = (m) => (run === 1 || log) && console.log(clock(t), m);
  /** Something a player would notice: not another rank of the same thing. */
  const fresh = (k) => {
    if (seen.has(k)) return;
    seen.add(k);
    const q = eras.at(-1);
    if (t - q.last > q.gap) [q.gap, q.what] = [t - q.last, 'before ' + k];
    q.last = t;
    q.things++;
    if (log) say('  · ' + k);
  };
  while (t < hours * 3600) {
    const dt = t < 1800 ? 0.25 : t < 7200 ? 0.5 : 1;
    c.phys = 0;
    // Hands: about one piece every 0.9 s while the settlement is small.
    if (t < 1500) h.pack[0] += ((2 * dt) / 0.9) * val([e.colony.stat[23 * 2], e.colony.stat[23 * 2 + 1]]) * (t < 600 ? 1 : 0.4);
    e.tick(dt);
    e.fate(dt);
    act -= dt;
    if (act <= 0) {
      act = t < 3600 ? 2 : 4;
      if (t < 2400)
        for (let k = 0; k < 3; k++)
          if (e.replicate()) hand++;
          else break;
      if (t > 40) e.direct(true);
      const b = c.berth.reduce((n, v) => n + (v > 0), 0);
      if (b !== berths || (b > 2 && Math.floor(t) % 900 < 4)) arrange();
      berths = b;
      TECHS.forEach((q, i) => q.ranks === 1 && c.rank[i] > 0 && fresh(q.name));
      BUILDINGS.forEach((q, i) => c.built[i] > 0 && i && fresh(q.name));
      c.mega_stage.forEach((v, i) => v > 0 && fresh(`great work ${i} stage ${v}`));
      for (let i = 0; i < 12; i++) if (c.world_pop[i * 2] > 0) fresh(`world ${i + 1}`);
      for (let i = 0; i < b; i++) fresh(`station ${i + 1}`);
      STARS.forEach((s, i) => i && c.star[i] > 2 && fresh(`star ${s.name}`));
    }
    t += dt;
    const p = val(e.num('pop'));
    while (goal[next] && p + 1 >= goal[next]) {
      if (next < 14 || next % 3 === 0)
        say(
          `${goal[next] < 1000 ? goal[next] : goal[next].toExponential(0)} robots   short of ${short[c.short]}  grid ${c.grid.toFixed(2)} flow ${c.flow.toFixed(2)}${hand ? ` hand-built ${hand}` : ''}`,
        );
      next++;
    }
    if (c.era !== era) {
      era = c.era;
      const q = eras.at(-1);
      q.to = t;
      eras.push({ from: t, things: 0, gap: 0, last: t, what: '' });
      say(`— ${ERAS[era].name} Era, 1e${log10(e.num('pop')).toFixed(1)} robots`);
    }
    if (c.mark !== mark) say(`— mark ${(mark = c.mark) + 1}`);
    if (log && t - shown > 1800) {
      shown = t;
      console.log('   gains ' + RESOURCES.map((r, i) => `${r.id} ${log10(e.at('gain', i)).toFixed(1)}`).join(' '));
      console.log('   stock ' + RESOURCES.map((r, i) => `${r.id} ${log10(e.at('stock', i)).toFixed(1)}`).join(' '));
      console.log('   stats ' + STATS.map((r, i) => `${r} ${log10(e.at('stat', i)).toFixed(1)}`).join(' '));
      console.log('   built ' + BUILDINGS.map((b, i) => (c.built[i] ? b.id + c.built[i] : '')).join(' '));
      console.log(
        `   pop ${log10(e.num('pop')).toFixed(1)} store ${log10(e.num('store')).toFixed(1)} cap ${log10(e.num('cap')).toFixed(1)} short ${short[c.short]} strength ${c.strength.toFixed(1)} of ${c.berths} berths [${[...c.berth_lv]}] lit ${c.lit} skies ${c.skies} works ${[...c.mega_stage].join('')}`,
      );
      console.log(
        '   waiting for: ' +
          TECHS.map((q, i) => [q, i])
            .filter(
              ([q, i]) =>
                q.ranks === 1 && !c.rank[i] && q.era <= c.era && q.req.every((r) => c.rank[TECHS.findIndex((x) => x.id === r)]),
            )
            .map(
              ([q, i]) =>
                `${q.id}${q.gate ? ` (${q.gate[0]} ${val(e.ask(13, i)).toFixed(1)}/${q.gate[1]})` : ''} ${log10(e.ask(1, i)).toFixed(1)}`,
            )
            .join(', '),
      );
    }
    // Saves for the tests: an hour or so into each of the two longest eras.
    if (keep && run === 1 && (era === 5 || era === 6) && !kept.has(era) && t - eras.at(-1).from > 4800) {
      kept.add(era);
      const rules = [...c.rule];
      c.rule[8] = c.rule[9] = 0;
      fs.writeFileSync(
        `tests/saves/era${era}.obot`,
        await save.pack(save.snapshot(e, { ...freshMeta(), milestone: Math.floor(log10(e.num('pop'))) })),
      );
      c.rule.set(rules);
    }
    if (c.feature[F.singularity] || (keep && kept.size === 2)) break;
  }
  eras.at(-1).to = t;
  console.log(
    `run ${run}: ${c.feature[F.singularity] ? 'the Question' : 'stopped'} at ${clock(t)}, 1e${log10(e.num('pop')).toFixed(1)} robots, ${sum([...c.berth_lv])} station levels, ${c.lit} stars, ${c.skies} constellations, ${val(e.ask(7)).toExponential(2)} Echoes`,
  );
  if (run === 1 || log)
    for (const [i, q] of eras.entries())
      console.log(
        `  ${ERAS[i].name.padEnd(13)} ${clock(q.to - q.from)}  ${String(q.things).padStart(3)} new things, longest wait ${clock(q.gap)} ${q.what}`,
      );
}
e.begin(seed);
for (let run = 1; run <= runs; run++) {
  await play(run);
  if (run === runs || !e.collapse(seed + run)) break;
  e.begin(seed + run);
  // Spend Echoes the way most people do: the cheapest thing first.
  for (let n = 0; n < 400; n++) {
    const i = PERKS.map((p, i) => [p.cost * p.growth ** c.perk[i], i, c.perk[i] < p.ranks])
      .filter((q) => q[2])
      .sort((a, b) => a[0] - b[0])[0];
    if (!i || !e.perk(i[1])) break;
  }
  e.begin(seed + run);
}
