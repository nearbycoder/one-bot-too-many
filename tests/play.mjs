// Plays the opening with real key presses and clicks, as a person would, and
// checks that each step does what it says. node tests/play.mjs [url] [seconds]
import fs from 'node:fs';
import { launch, openGame } from '../tools/browser.mjs';
const url = process.argv[2] ?? 'http://localhost:5177/play/',
  span = Number(process.argv[3] ?? 48),
  out = process.env.SHOTS;
if (out) fs.mkdirSync(out, { recursive: true });
const b = await launch(),
  p = await openGame(b, url);
let bad = 0;
const t0 = Date.now(),
  at = () => ((Date.now() - t0) / 1000).toFixed(1);
const ok = (n, v) => {
    if (!v) bad++;
    console.log(`${at()}s`.padStart(7), v ? 'ok  ' : 'FAIL', n);
  },
  shot = async (n) => out && p.screenshot({ path: `${out}/${n}.png` });
const S = () =>
  p.evaluate(() => {
    const g = window.game,
      e = g.e,
      c = e.colony,
      h = e.hero;
    return {
      pop: c.pop[0] * 10 ** c.pop[1],
      scrap: c.stock[0] * 10 ** c.stock[1],
      pack: h.pack_n,
      picked: h.picked,
      walked: h.walked,
      x: h.x,
      z: h.z,
      y: h.y,
      mode: h.mode,
      near: h.near_kind,
      n: e.town.n,
      goal: g.meta.goal,
      ranks: [...c.rank].reduce((a, v) => a + v, 0),
      era: c.era,
      cap: c.cap[0] * 10 ** c.cap[1],
    };
  });
await p.getByRole('button', { name: 'Play', exact: true }).click();
await p.waitForTimeout(1200);
await shot('01-start');
const a = await S();
await p.keyboard.down('KeyW');
await p.waitForTimeout(500);
await p.keyboard.up('KeyW');
let s = await S();
ok('W walks', Math.hypot(s.x - a.x, s.z - a.z) > 1);
await p.keyboard.press('Space');
await p.waitForTimeout(180);
s = await S();
ok('Space jumps', s.y > a.y + 0.5 && s.mode === 1);
const yaw0 = await p.evaluate(() => window.world.cam.yaw);
await p.mouse.move(700, 400);
await p.mouse.down();
await p.mouse.move(820, 410, { steps: 6 });
await p.mouse.up();
await p.waitForTimeout(80);
ok('dragging turns the camera', Math.abs((await p.evaluate(() => window.world.cam.yaw)) - yaw0) > 0.3);
/** Turn toward the nearest loose scrap, or toward the Cradle to unload, and keep walking. */
const steer = (home) =>
  p.evaluate((home) => {
    const g = window.game,
      h = g.e.hero;
    let best = 1e9,
      t = null;
    for (let i = 0; i < 320; i++) {
      if (h.loot_t[i] > 0) continue;
      const d = Math.hypot(h.loot_x[i] - h.x, h.loot_z[i] - h.z);
      if (d < best) {
        best = d;
        t = i;
      }
    }
    if (home) g.w.cam.yaw = Math.atan2(-h.x, 5 - h.z);
    else if (t !== null) g.w.cam.yaw = Math.atan2(h.loot_x[t] - h.x, h.loot_z[t] - h.z);
    return best;
  }, home);
await p.keyboard.down('ShiftLeft');
await p.keyboard.down('KeyW');
const seen = {};
let placed = false,
  learned = 0;
const mark = async (k, v) => {
  if (v && !seen[k]) {
    seen[k] = at();
    ok(k, true);
    await shot(k.replace(/\W+/g, '-'));
  }
};
let was = [0, 0],
  dodge = 0;
while ((Date.now() - t0) / 1000 < span) {
  await steer((s.pack >= 20 || s.pack + s.scrap >= 46) && s.pop >= 3);
  s = await S();
  // Walked into something? Turn aside for a moment, as anyone would.
  if (Math.hypot(s.x - was[0], s.z - was[1]) < 0.25) dodge = 6;
  was = [s.x, s.z];
  if (dodge-- > 0) await p.evaluate(() => (window.world.cam.yaw += 1.5));
  await mark('first scrap picked up', s.picked >= 1);
  if (s.scrap + s.pack >= 10 && s.pop < s.cap && !(s.pop >= 3 && !learned) && !(s.pop >= 9 && !placed)) {
    await p.keyboard.press('KeyR');
    await p.waitForTimeout(60);
    s = await S();
    await mark('first robot', s.pop >= 1);
    await mark('5 robots', s.pop >= 4);
    await mark('10 robots', s.pop >= 9);
    await mark('20 robots', s.pop >= 19);
  }
  if (s.pop >= 3 && s.scrap >= 12 && learned < 2) {
    await p.keyboard.up('KeyW');
    await p.keyboard.press('KeyT');
    await p.waitForTimeout(120);
    const buy = p.locator('.research .card:not(.no) .buy').first();
    if (await buy.count()) {
      await buy.click();
      learned++;
      await p.waitForTimeout(80);
      s = await S();
      await mark('research bought in the panel', s.ranks >= 1);
    }
    await p.keyboard.press('Escape');
    await p.keyboard.down('KeyW');
  }
  if (s.pop >= 6 && !placed && s.goal >= 4 && s.scrap >= 45) {
    await p.keyboard.up('KeyW');
    await p.keyboard.press('KeyB');
    await p.waitForTimeout(150);
    await p.getByRole('button', { name: 'Place Signal Mast yourself' }).click();
    const spot = await p.evaluate(async () => {
      const g = window.game;
      for (let y = 200; y < 640; y += 22)
        for (let x = 330; x < 830; x += 26) {
          g.pad.pointer.x = x;
          g.pad.pointer.y = y;
          g.ghost();
          if (g.plot?.ok && document.elementFromPoint(x, y)?.id === 'stage') return [x, y];
        }
      return null;
    });
    if (spot) {
      await p.mouse.move(...spot);
      await p.waitForTimeout(90);
      await shot('ghost');
      const n = (await S()).n;
      await p.mouse.click(...spot);
      await p.waitForTimeout(150);
      s = await S();
      placed = s.n > n;
      await mark('mast placed where I clicked', placed);
    }
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(50);
    if (await p.locator('.veil').count()) await p.keyboard.press('Escape');
    await p.keyboard.down('KeyW');
  }
  await p.waitForTimeout(70);
}
await p.keyboard.up('KeyW');
await p.keyboard.up('ShiftLeft');
await shot('99-end');
s = await S();
console.log(JSON.stringify(s));
ok('settlement is growing', s.pop >= 8);
ok('goals move on', s.goal >= 4);
// Save, reload, and be where we were.
await p.evaluate(() => window.game.save());
await p.reload();
for (let i = 0; i < 200 && !(await p.evaluate(() => window.ready)); i++) await p.waitForTimeout(100);
await p.getByRole('button', { name: 'Continue' }).first().click();
await p.waitForTimeout(900);
const r = await S();
ok('save survives a reload', r.pop >= s.pop && r.n === s.n && r.ranks === s.ranks && Math.hypot(r.x - s.x, r.z - s.z) < 3);
await shot('reloaded');
const errs = p.errors;
ok('no page or GPU errors', !errs.length);
for (const e of errs.slice(0, 8)) console.log('   ', e);
await b.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
