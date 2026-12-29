// Plays the game: a person who picks things up, builds by hand until the
// settlement can, and spends sensibly. Prints when each milestone lands.
import fs from 'node:fs';
import { loadEngine, val, log10 } from '../host/engine.ts';
import { TECHS } from '../content/tech.mjs';
import { BUILDINGS, RESOURCES, STATS } from '../content/economy.mjs';
const e = await loadEngine(fs.readFileSync(new URL('../public/engine.wasm', import.meta.url)));
const hours = Number(process.argv[2] ?? 6),
  seed = Number(process.argv[3] ?? 11),
  log = process.argv.includes('-v');
e.begin(seed);
const c = e.colony,
  h = e.hero;
let t = 0,
  next = 0,
  era = 0,
  mark = 0,
  hand = 0;
const clock = (s) =>
  `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const say = (m) => console.log(clock(t), m);
const short = ['-', 'power', 'transport', 'signal', 'storage', 'parts'];
let act = 0,
  shown = 0;
const dump = () => {
  console.log('   gains ' + RESOURCES.map((r, i) => `${r.id} ${log10(e.at('gain', i)).toFixed(1)}`).join(' '));
  console.log('   stats ' + STATS.map((r, i) => `${r} ${log10(e.at('stat', i)).toFixed(1)}`).join(' '));
  console.log(
    '   built ' +
      BUILDINGS.map((b, i) => (c.built[i] ? `${b.id}${c.built[i]}` : ''))
        .filter(Boolean)
        .join(' ') +
      ` | morale ${c.morale.toFixed(2)} made ${log10(e.num('made')).toFixed(1)}`,
  );
  console.log(
    '   ranks ' +
      TECHS.map((q, i) => (q.ranks > 1 && c.rank[i] ? `${q.id}${c.rank[i]}` : ''))
        .filter(Boolean)
        .join(' ') +
      ` regard ${[...c.regard]}`,
  );
};
const goal = [2, 5, 10, 20, 50, 100, 200, 500];
for (let i = 3; i < 60; i++) goal.push(10 ** i);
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
  }
  t += dt;
  const p = val(e.num('pop'));
  while (goal[next] && p + 1 >= goal[next]) {
    say(
      `${goal[next] < 1000 ? goal[next] : goal[next].toExponential(0)} robots   short of ${short[c.short]}  grid ${c.grid.toFixed(2)} flow ${c.flow.toFixed(2)} hand-built ${hand}`,
    );
    next++;
  }
  if (c.era !== era) {
    era = c.era;
    say(`— era ${era}`);
    if (log) dump();
  }
  if (c.mark !== mark) {
    mark = c.mark;
    say(`— mark ${mark + 1}`);
  }
  if (log && t - shown > (t < 3600 ? 300 : 1800)) {
    shown = t;
    const list = RESOURCES.map((r, i) => [r.id, log10(e.at('stock', i)), val(e.at('gain', i))])
      .filter((r) => r[1] > 0 || r[2] > 0)
      .map((r) => `${r[0]} ${r[1].toFixed(1)}`)
      .join(' ');
    console.log(
      `   store ${log10(e.num('store')).toFixed(1)} cap ${log10(e.num('cap')).toFixed(1)} short ${short[c.short]} | ${list}`,
    );
    console.log(
      '   built ' +
        BUILDINGS.map((b, i) => (c.built[i] ? `${b.id}${c.built[i]}` : ''))
          .filter(Boolean)
          .join(' '),
    );
    const open = TECHS.map((q, i) => [q.id, e.open(1, i) && q.ranks === 1])
      .filter((q) => q[1])
      .map((q) => q[0]);
    console.log(
      '   open one-offs: ' +
        open.join(' ') +
        ` | sites ${c.found}/${c.claimed} worlds ${[...Array(12).keys()].filter((i) => c.world_pop[i * 2] > 0).length} megas ${[...c.mega_stage].join('')}`,
    );
  }
  if (c.feature[Object.keys((await import('../host/abi.ts')).F).indexOf('singularity')]) {
    say('Singularity open, echoes ' + val(e.ask(7)).toExponential(2));
    break;
  }
}
say(`end: 1e${log10(e.num('pop')).toFixed(1)} robots, ${e.town.n} buildings standing`);
