// Robots you can watch must earn what the formula says they earn.
import fs from 'node:fs';
import { loadEngine } from '../host/engine.ts';
import { T } from '../host/abi.ts';
const e = await loadEngine(fs.readFileSync(new URL('../public/engine.wasm', import.meta.url)));
const only = process.argv.slice(2).map(Number);
let bad = 0,
  trips = [0, 0, 0];
for (const n of only.length ? only : [8, 60, 300, 1500]) {
  const run = (phys) => {
    e.begin(11);
    const c = e.colony;
    for (const t of ['basket', 'magnet', 'picks', 'scaffold', 'oil']) c.rank[Object.keys(T).indexOf(t)] = 1;
    c.built[1] = 300; // storage only; these depots are not on the map
    e.restat();
    c.pop.set([n / 10 ** Math.floor(Math.log10(n)), Math.floor(Math.log10(n))]);
    c.breed = 0;
    const base = [0, 1, 2].map((r) => 0);
    const steps = 60 * 300;
    for (let i = 0; i < steps; i++) {
      if (i === 60 * 90) for (let r = 0; r < 3; r++) base[r] = c.total[r * 2] * 10 ** c.total[r * 2 + 1];
      for (let r = 0; r < 24; r++) if (c.stock[r * 2 + 1] > 4) c.stock.set([1, 3], r * 2);
      if (phys) {
        e.tick(1 / 60);
        e.step(1 / 60);
      } else {
        c.phys = 0;
        for (let r = 0; r < 3; r++) c.trip[r] = trips[r];
        e.tick(1 / 60);
      }
    }
    if (phys) trips = [...c.trip.slice(0, 3)];
    return [0, 1, 2].map((r) => (c.total[r * 2] * 10 ** c.total[r * 2 + 1] - base[r]) / 210);
  };
  const a = run(true),
    b = run(false);
  const s = (v) => v.reduce((x, y) => x + y, 0);
  const err = s(a) / s(b) - 1;
  if (Math.abs(err) > 0.12) bad++;
  console.log(
    n,
    'trip m',
    trips.map((v) => v.toFixed(0)).join(' '),
    'walked',
    a.map((v) => v.toFixed(2)).join(' '),
    '| formula',
    b.map((v) => v.toFixed(2)).join(' '),
    '| error',
    (err * 100).toFixed(1) + '%',
  );
}
process.exitCode = bad ? 1 : 0;
