// A real frame at growing populations: what is counted, what is simulated, what
// is drawn, and what it costs. node benchmarks/render.mjs [url] [--write]
import fs from 'node:fs';
import os from 'node:os';
import { launch, openGame } from '../tools/browser.mjs';

const url = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5177/play/';
const view = { width: 1920, height: 1080 };
const b = await launch(),
  p = await openGame(b, url, view);
await p.getByRole('button', { name: 'Play', exact: true }).click();
await p.waitForTimeout(300);
await p.keyboard.press('Escape');
await p.locator('.pause input[type=file]').setInputFiles({
  name: 'x.obot',
  mimeType: 'application/octet-stream',
  buffer: fs.readFileSync(new URL('../tests/saves/era4.obot', import.meta.url)),
});
await p.waitForTimeout(1500);
await p.evaluate(async () => {
  game.ui.shut();
  game.set.quality = 'high';
  await game.quality('high');
  world.hourFix = 11;
  world.heroOn = true;
});
const rows = [];
for (const [population, log, limit] of [
  ['100', 2, 131072],
  ['1,000', 3, 131072],
  ['10,000', 4, 131072],
  ['50,000', 4.699, 131072],
  ['131,072', 5.1175, 131072],
  ['1 million', 6, 131072],
  ['1 billion', 9, 131072],
  ['10^30', 30, 131072],
]) {
  const r = await p.evaluate(
    async ([log, limit]) => {
      const c = game.e.colony,
        e = Math.floor(log),
        hold = () => {
          c.pop.set([10 ** (log - e), e]);
          c.breed = 0;
        };
      game.e.swarm.limit = limit;
      world.cam.want = 150;
      world.cam.pitch = 0.5;
      world.cam.pan = [0, 0, 0];
      game.e.hero.x = 0;
      game.e.hero.z = 14;
      const frames = (n, f) =>
        new Promise((ok) => {
          const go = () => {
            hold();
            f?.();
            --n > 0 ? requestAnimationFrame(go) : ok();
          };
          go();
        });
      await frames(log > 4 ? 140 : 60);
      const sim = [],
        gpu = [],
        cpu = [];
      // Draw every frame a few times over, or an idle graphics card slows its clock and small scenes look dear.
      const busy = () => {
        const look = world.look();
        for (let i = 0; i < 3; i++) world.r.frame(game.e, look, 0.0001);
      };
      // The processor's share is timed first, without the extra drawing.
      await frames(45, () => {
        sim.push(game.frame.sim);
        cpu.push(game.frame.draw);
      });
      await frames(35, busy);
      await frames(45, () => {
        busy();
        gpu.push(world.r.stats.gpu);
      });
      const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
      return { simulated: game.e.swarm.n, drawn: world.r.stats.robots, sim: mid(sim), draw: mid(cpu), gpu: mid(gpu) };
    },
    [log, limit],
  );
  rows.push({ population, ...r });
}
console.table(rows);
const gpu = await p.evaluate(async () => {
  const a = await navigator.gpu.requestAdapter();
  return [a.info.description, a.info.vendor, a.info.architecture].filter(Boolean)[0];
});
if (p.errors.length) console.log(p.errors.slice(0, 4));
if (process.argv.includes('--write'))
  fs.writeFileSync(
    new URL('./results.json', import.meta.url),
    JSON.stringify(
      {
        rig: `${os.cpus()[0].model.trim()}`,
        gpu,
        view: '1920 × 1080, High quality',
        date: new Date().toISOString().slice(0, 10),
        rows: rows.map((r) => ({ ...r, sim: +r.sim.toFixed(2), draw: +r.draw.toFixed(2), gpu: +r.gpu.toFixed(2) })),
      },
      null,
      2,
    ) + '\n',
  );
await b.close();
