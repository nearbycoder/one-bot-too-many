// How fast is the crowd? Runs the shipped WebAssembly under Node.
import fs from 'node:fs';
import { loadEngine } from '../host/engine.ts';
const e = await loadEngine(fs.readFileSync(new URL('../public/engine.wasm', import.meta.url)));
const rows = [];
for (const n of [100, 1000, 5000, 10000, 25000, 50000, 100000, 131072]) {
  e.begin(7);
  const c = e.colony;
  for (let i = 0; i < 100; i++) {
    c.rank[i] = i < 26 ? 1 : 0;
  }
  e.restat();
  c.stat.set([1, 9], 10 * 2);
  e.restat();
  for (const [k, m] of [
    [1, 6],
    [2, 12],
    [3, 5],
    [11, 6],
    [12, 4],
    [21, 10],
    [13, 4],
  ])
    for (let i = 0; i < m; i++) {
      c.stock.fill(0);
      for (let r = 0; r < 24; r++) c.stock.set([1, 9], r * 2);
      e.build(k);
    }
  for (let i = 0; i < 40; i++) e.tick(1);
  c.pop.set([n / 10 ** Math.floor(Math.log10(n)), Math.floor(Math.log10(n))]);
  c.breed = 0;
  e.swarm.limit = 131072;
  for (let i = 0; i < 2600; i++) {
    e.tick(1 / 60);
    e.step(1 / 60);
  }
  const time = (f, k) => {
    const t = performance.now();
    for (let i = 0; i < k; i++) f();
    return (performance.now() - t) / k;
  };
  const step = time(() => {
    e.tick(1 / 60);
    e.step(1 / 60);
  }, 400);
  rows.push({ robots: n, live: e.swarm.n, 'step ms': step.toFixed(3) });
}
console.table(rows);
