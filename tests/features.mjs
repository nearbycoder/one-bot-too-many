// Everything a player can reach that the opening play-through does not touch,
// driven through the real interface. node tests/features.mjs [part] [url]
// Parts: early, saves, late, sky, end, touch. Run them side by side; each opens its own browser.
import fs from 'node:fs';
import { launch, openGame } from '../tools/browser.mjs';

const part = process.argv[2] ?? 'early';
const url = process.argv[3] ?? 'http://localhost:5177/play/';
const out = process.env.SHOTS;
if (out) fs.mkdirSync(out, { recursive: true });
const browser = await launch();
let bad = 0;
const ok = (name, value, note = '') => {
  if (!value) bad++;
  console.log(value ? 'ok  ' : 'FAIL', name, note);
};
const saveFile = (n) => fs.readFileSync(new URL(`./saves/era${n}.obot`, import.meta.url));

/** A gamepad that the page believes in. window.padset({ b: { 0: 1 }, a: [0, 0, 0, 0] }) */
const fakePad = () => {
  const pad = {
    id: 'Test pad',
    index: 0,
    connected: true,
    mapping: 'standard',
    timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  let on = false;
  navigator.getGamepads = () => (on ? [pad] : []);
  window.padset = ({ b = {}, a = [0, 0, 0, 0] } = {}) => {
    on = true;
    pad.axes = a;
    pad.buttons = pad.buttons.map((_, i) => ({ pressed: !!b[i], touched: !!b[i], value: b[i] ?? 0 }));
  };
};
const open = async (init) => {
  const context = { acceptDownloads: true };
  const p = await openGame(browser, 'about:blank' === url ? url : url, { width: 1280, height: 720 }, context);
  if (init) {
    await p.addInitScript(init);
    await p.reload();
    await ready(p);
  }
  return p;
};
const ready = async (p) => {
  for (let i = 0; i < 300 && !(await p.evaluate(() => window.ready).catch(() => false)); i++) await p.waitForTimeout(50);
};
const start = async (p) => {
  await p.getByRole('button', { name: 'Play', exact: true }).click();
  await p.waitForTimeout(900);
};
/** Import through the pause menu, as a player would. */
const importSave = async (p, n, buffer = saveFile(n)) => {
  // Escape puts away a tool or a panel first, and only then opens the menu.
  for (let i = 0; i < 4 && !(await p.locator('.pause').count()); i++) {
    await p.keyboard.press('Escape');
    await wait(p, 60);
  }
  await p
    .locator('.pause input[type=file]')
    .setInputFiles({ name: 'x.obot', mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });
  await p.waitForTimeout(1600);
};
const shot = async (p, name) => {
  if (out) await p.screenshot({ path: `${out}/${part}-${name}.png` });
};
const wait = (p, ms) => p.waitForTimeout(ms);
const finish = async (p) => {
  ok('no page or GPU errors', !p.errors.length);
  for (const e of p.errors.slice(0, 6)) console.log('    ', e);
};

if (part === 'early') {
  const p = await open(fakePad);
  await start(p);
  // Gamepad: walk, look, jump, replicate, menus.
  const at = () =>
    p.evaluate(() => {
      const h = game.e.hero;
      return { x: h.x, z: h.z, y: h.y, yaw: world.cam.yaw, mode: h.mode, pop: game.e.colony.pop[0], device: game.pad.device };
    });
  let a = await at();
  await p.evaluate(() => padset({ a: [0, -1, 0, 0] }));
  await wait(p, 700);
  let z = await at();
  ok('left stick walks', Math.hypot(z.x - a.x, z.z - a.z) > 2);
  ok('hints switch to gamepad', z.device === 'pad');
  await p.evaluate(() => padset({ a: [0, 0, 1, 0] }));
  await wait(p, 400);
  a = z;
  z = await at();
  ok('right stick looks', Math.abs(z.yaw - a.yaw) > 0.4);
  await p.evaluate(() => padset({ b: { 0: 1 } }));
  await wait(p, 180);
  ok('A jumps', (await at()).mode === 1);
  await p.evaluate(() => padset());
  await wait(p, 700);
  await p.evaluate(() => {
    game.e.hero.pack[0] = 10;
    game.e.hero.pack_n = 10;
    padset({ b: { 3: 1 } });
  });
  await wait(p, 120);
  ok('Y builds a robot', (await at()).pop > z.pop);
  await p.evaluate(() => padset());
  await wait(p, 80);
  await p.evaluate(() => padset({ b: { 14: 1 } }));
  await wait(p, 80);
  await p.evaluate(() => padset());
  await wait(p, 200);
  ok(
    'D-pad opens Research',
    (await p.locator('.drawer.on .research').count()) > 0 ||
      (await p.locator('.drawer.on h2', { hasText: 'Research' }).count()) > 0,
  );
  await p.evaluate(() => {
    game.e.hero.pack[0] = 60;
    game.e.hero.pack_n = 60;
    game.e.hero.x = 0;
    game.e.hero.z = 14;
  });
  await wait(p, 200);
  const ranks = () => p.evaluate(() => [...game.e.colony.rank].reduce((s, v) => s + v, 0));
  const r0 = await ranks();
  for (let i = 0; i < 8 && (await ranks()) === r0; i++) {
    await p.evaluate(() => padset({ b: { 13: 1 } }));
    await wait(p, 60);
    await p.evaluate(() => padset());
    await wait(p, 40);
    if (await p.evaluate(() => document.activeElement?.classList.contains('buy') && !document.activeElement.disabled)) {
      await p.evaluate(() => padset({ b: { 0: 1 } }));
      await wait(p, 60);
      await p.evaluate(() => padset());
      await wait(p, 60);
    }
  }
  ok('D-pad and A buy research', (await ranks()) > r0);
  await shot(p, 'pad');
  await p.evaluate(() => padset({ b: { 1: 1 } }));
  await wait(p, 80);
  await p.evaluate(() => padset());
  await wait(p, 80);
  ok('B closes the panel', (await p.locator('.drawer.on').count()) === 0);
  // Slide, grapple, mantle and flight on a richer run.
  await importSave(p, 2);
  ok('import reaches era 2', (await p.evaluate(() => game.e.colony.era)) >= 2);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  await p.keyboard.press('Escape');
  if (await p.locator('.veil').count()) await p.keyboard.press('Escape');
  await p.evaluate(() => {
    const h = game.e.hero;
    h.x = 60;
    h.z = 90;
    h.y = game.e.ground(60, 90);
    world.cam.yaw = 2;
  });
  await wait(p, 300);
  await p.keyboard.down('ShiftLeft');
  await p.keyboard.down('KeyW');
  await wait(p, 600);
  await p.keyboard.down('KeyC');
  await wait(p, 160);
  const slide = await p.evaluate(() => game.e.hero.mode);
  await p.keyboard.up('KeyC');
  await p.keyboard.up('KeyW');
  await p.keyboard.up('ShiftLeft');
  ok('C slides', slide === 2 || slide > 0, `mode ${slide}`);
  await wait(p, 500);
  // Terrain tool: raise a mound where the pointer is.
  await p.evaluate(() => {
    game.e.colony.feature.fill(1);
    game.ui.refresh();
  });
  await p.keyboard.press('KeyB');
  await wait(p, 200);
  const terrain = p.getByRole('button', { name: /raise|dig|terrain/i }).first();
  ok('terrain tool is in Build', (await terrain.count()) > 0);
  if (await terrain.count()) {
    await terrain.click();
    await wait(p, 150);
    const before = await p.evaluate(() => game.dug);
    await p.mouse.move(420, 480);
    await p.mouse.down();
    await wait(p, 700);
    await p.mouse.up();
    await wait(p, 100);
    ok('holding the button moves earth', (await p.evaluate(() => game.dug)) > before);
    await shot(p, 'dig');
  }
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  if (await p.locator('.veil').count()) await p.keyboard.press('Escape');
  await wait(p, 100);
  // Possession: click a robot, take it over, walk, let go.
  const s = await p.evaluate(() => {
    const s = game.e.swarm;
    for (let i = 0; i < s.n; i++) if (s.grow[i] > 250) return i;
    return 0;
  });
  await p.evaluate((i) => game.possess(i), s);
  await wait(p, 200);
  await p.keyboard.down('KeyW');
  await wait(p, 600);
  await p.keyboard.up('KeyW');
  const body = await p.evaluate((i) => {
    const s = game.e.swarm,
      h = game.e.hero;
    return Math.hypot(s.x[i] - h.x, s.z[i] - h.z);
  }, s);
  ok('a possessed robot goes where I go', body < 0.5, body.toFixed(2));
  await shot(p, 'possess');
  await p.evaluate(() => game.release());
  // Fly, on a save that has learned it.
  await importSave(p, 4);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  await p.keyboard.press('KeyF');
  await p.keyboard.down('Space');
  await wait(p, 900);
  await p.keyboard.up('Space');
  const f = await p.evaluate(() => [game.e.hero.mode, game.e.hero.y - game.e.ground(game.e.hero.x, game.e.hero.z)]);
  ok('F flies', f[1] > 3, f.map((v) => v.toFixed(1)).join());
  await shot(p, 'fly');
  await p.keyboard.press('KeyF');
  await finish(p);
  await p.context().close();
}

if (part === 'saves') {
  const p = await open();
  await start(p);
  await importSave(p, 2);
  const pop = await p.evaluate(() => game.log);
  ok('import loads the file', pop > 3, `10^${pop.toFixed(2)}`);
  await shot(p, 'away');
  ok('offline report appears', (await p.locator('.away').count()) === 1);
  await p.getByRole('button', { name: 'Back to work' }).click();
  await p.keyboard.press('Escape');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export file' }).click()]);
  const bytes = fs.readFileSync(await dl.path());
  ok(
    'export gives a file',
    bytes.length > 10000 && bytes.subarray(0, 4).toString() === 'OBMS',
    `${(bytes.length / 1024).toFixed(0)} KB, ${dl.suggestedFilename()}`,
  );
  // A damaged file is refused and changes nothing.
  const hurt = Buffer.from(bytes);
  hurt[hurt.length >> 1] ^= 0xff;
  const before = await p.evaluate(() => game.e.town.n);
  await importSave(p, 0, hurt);
  ok(
    'a damaged file is refused',
    (await p.locator('.toast.bad').allTextContents()).some((t) => /damaged/.test(t)) &&
      (await p.evaluate(() => game.e.town.n)) >= before,
  );
  await p.evaluate(async () => {
    await game.save();
    await game.save();
  });
  // Damage the newest stored copy: loading falls back to the one before.
  await p.evaluate(
    () =>
      new Promise((done) => {
        const r = indexedDB.open('one-bot-too-many', 1);
        r.onsuccess = () => {
          const s = r.result.transaction('saves', 'readwrite').objectStore('saves'),
            c = s.get('card0');
          c.onsuccess = () => {
            const k = `save0.${c.result.turn}`,
              g = s.get(k);
            g.onsuccess = () => {
              const b = g.result.slice();
              b[b.length >> 1] ^= 255;
              game.running = false;
              s.put(b, k).onsuccess = () => done();
            };
          };
        };
      }),
  );
  await p.reload();
  await ready(p);
  await p.getByRole('button', { name: 'Continue' }).click();
  await wait(p, 2600);
  ok(
    'a damaged copy falls back to the previous one',
    (await p.evaluate(() => game.log)) > 3 && (await p.locator('.toast.bad').allTextContents()).some((t) => /damaged/.test(t)),
  );
  await shot(p, 'fallback');
  // An hour away while the tab was hidden.
  const r = await p.evaluate(() => {
    const a = game.log,
      w = game.away(3600 * 3);
    return [a, game.log, w.counted, w.got.length];
  });
  ok('three hours away fills the shelves', r[1] >= r[0] && r[3] > 3, `10^${r[0].toFixed(2)} to 10^${r[1].toFixed(2)}`);
  // Modes and seeds.
  await p.evaluate(() => game.save());
  await p.reload();
  await ready(p);
  await p.getByRole('button', { name: 'New', exact: true }).click();
  await p.locator('input[type=text]').nth(1).fill('teapot');
  const modes = p.locator('.modes button');
  ok('modes are offered', (await modes.count()) >= 4, (await modes.locator('b').allTextContents()).join(', '));
  await shot(p, 'new');
  await modes.nth(1).click();
  await p.getByRole('button', { name: 'Wake up' }).click();
  await wait(p, 900);
  ok('second slot starts in the chosen mode', await p.evaluate(() => game.slot === 1 && game.e.colony.mode === 1));
  const seed1 = await p.evaluate(() => game.e.land.seed);
  ok('a word makes a seed', seed1 > 0, String(seed1));
  await p.evaluate(() => game.save());
  await p.reload();
  await ready(p);
  ok('both runs are listed', (await p.getByRole('button', { name: 'Continue' }).count()) === 2);
  await shot(p, 'slots');
  await finish(p);
  await p.context().close();
}

if (part === 'late') {
  const p = await open();
  await start(p);
  await importSave(p, 4);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  // Every panel opens and has something in it.
  await p.evaluate(() => {
    game.e.colony.feature.fill(1);
    game.ui.refresh();
  });
  const n = await p.locator('.dock button').count();
  ok('panels available', n >= 13, String(n));
  for (let i = 0; i < n; i++) {
    await p.locator('.dock button').nth(i).click();
    await wait(p, 160);
    const t = await p.locator('.drawer.on .panel').innerText();
    ok(`panel ${t.split('\n')[0]}`, t.length > 60);
    await shot(p, 'panel' + i);
  }
  await p.keyboard.press('Escape');
  for (const q of ['low', 'medium', 'ultra', 'high']) {
    await p.evaluate((q) => game.quality(q), q);
    await wait(p, 700);
    const s = await p.evaluate(() => ({ gpu: world.r.stats.gpu, robots: world.r.stats.robots, fps: game.frame.fps }));
    ok(
      `quality ${q}`,
      s.robots >= 0 && s.fps > 20,
      `gpu ${s.gpu.toFixed(2)} ms, ${s.fps.toFixed(0)} fps, ${s.robots} robots on screen`,
    );
    await shot(p, 'quality-' + q);
  }
  // Photo mode saves pictures.
  await p.keyboard.press('KeyP');
  await wait(p, 200);
  let [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Take it' }).click()]);
  ok('photo downloads', fs.statSync(await d.path()).size > 100000, d.suggestedFilename());
  [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Milestone card' }).click()]);
  if (out) await d.saveAs(`${out}/card.png`);
  ok('milestone card downloads', fs.statSync(await d.path()).size > 100000);
  await p.getByRole('button', { name: 'Done' }).click();
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Time-lapse' }).click();
  await wait(p, 4000);
  ok('time-lapse runs', await p.evaluate(() => !!game.lapse));
  await shot(p, 'lapse');
  await p.waitForFunction(() => !game.lapse, null, { timeout: 40000 });
  ok(
    'time-lapse ends and gives the town back',
    await p.evaluate(() => {
      const t = game.e.town;
      let d = 0;
      for (let i = 0; i < t.n; i++) d += t.prog[i] >= 0.999;
      return d / t.n > 0.7;
    }),
  );
  await finish(p);
  await p.context().close();
}

if (part === 'sky') {
  const p = await open();
  await start(p);
  await importSave(p, 5);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  // Plenty of everything, so that only the rules can say no.
  const rich = () =>
    p.evaluate(() => {
      const c = game.e.colony;
      for (let r = 0; r < 27; r++) c.stock.set([5, 40], r * 2);
    });
  const ring = () =>
    p.evaluate(() => {
      const c = game.e.colony;
      return { kinds: [...c.berth], levels: [...c.berth_lv], open: c.berths, strength: c.strength };
    });
  await p.locator('.dock button', { hasText: 'Orbit' }).click();
  await wait(p, 200);
  let a = await ring();
  ok(
    'the ring shows twelve berths, open ones first',
    (await p.locator('.berth').count()) === 12 && (await p.locator('.berth:enabled').count()) === a.open,
    `${a.open} open, strength ${a.strength.toFixed(0)}`,
  );
  await shot(p, 'orbit');
  await rich();
  await p.locator('.berth').nth(1).click();
  await p.getByRole('button', { name: 'Raise' }).click();
  await wait(p, 200);
  let b = await ring();
  ok('Raise adds a level and strength', b.levels[1] === a.levels[1] + 1 && b.strength > a.strength);
  // Moving shows what each swap would do, and the promise is kept.
  await rich();
  await p.getByRole('button', { name: 'Move' }).click();
  await wait(p, 100);
  const promise = await p.locator('.berth').nth(4).innerText();
  await shot(p, 'moving');
  await p.locator('.berth').nth(4).click();
  await wait(p, 200);
  a = b;
  b = await ring();
  const got = Math.round((b.strength / a.strength - 1) * 100),
    said = Number(promise.replace('−', '-').replace(/[+%]/g, ''));
  ok(
    'a swap changes strength by what it said',
    b.kinds[4] === a.kinds[1] && b.kinds[1] === a.kinds[4] && Math.abs(got - said) <= 1,
    `${promise}, got ${got}%`,
  );
  await rich();
  await p.locator('.kind').first().click();
  await wait(p, 200);
  ok('a station can be turned into another', (await ring()).kinds[4] !== b.kinds[4]);
  // Research says what a closed discovery is waiting for.
  await p.locator('.dock button', { hasText: 'Research' }).click();
  await wait(p, 200);
  ok(
    'Research shows progress towards a gate',
    /(Colonies|Ring strength|Great Works stages): \d+ of \d+/.test(await p.locator('.drawer.on').innerText()),
  );
  await shot(p, 'research');
  await p.keyboard.press('Escape');
  await p.evaluate(() => {
    world.cam.want = 1500;
    world.cam.spaceWant = 0.55;
  });
  await wait(p, 1800);
  await shot(p, 'stations');
  await p.evaluate(() => {
    world.cam.space = world.cam.spaceWant = 0;
  });

  await importSave(p, 6);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  if (await p.locator('.veil').count()) await p.keyboard.press('Escape');
  await p.locator('.dock button', { hasText: 'Stars' }).click();
  await wait(p, 300);
  const chart = () =>
    p.evaluate(() => {
      const c = game.e.colony;
      return {
        lit: c.lit,
        out: [...c.ship_to].filter(Boolean).length,
        wait: [...c.star].filter((s) => s === 2).length,
        ships: c.ships,
      };
    });
  await shot(p, 'chart');
  // Answer whoever came in while we were away, then send every ship out.
  let s = await chart();
  for (; s.wait; s = await chart()) {
    await p.locator('.choice').first().click();
    await wait(p, 120);
  }
  await rich();
  for (let i = s.out; i < s.ships; i++) {
    await p
      .getByRole('button', { name: /^Sail to/ })
      .first()
      .click();
    await wait(p, 150);
  }
  let z = await chart();
  ok('ships leave until none are at home', z.out === z.ships, `${z.out} of ${z.ships}`);
  await rich();
  await p
    .getByRole('button', { name: /^Sail to/ })
    .first()
    .click();
  await wait(p, 100);
  ok('and no more than that', (await chart()).out === z.ships);
  await shot(p, 'sailing');
  await p.evaluate(() => game.e.colony.ship_left.fill(0.01));
  await wait(p, 900);
  z = await chart();
  ok('arrivals ask their question', z.wait === z.ships && (await p.locator('.meet').count()) === z.ships, `${z.wait} waiting`);
  ok(
    'and say so',
    (await p.locator('.toast').allTextContents()).some((t) => /reached/.test(t)),
  );
  await shot(p, 'meeting');
  await p.locator('.choice').nth(1).click();
  await wait(p, 600);
  s = await chart();
  ok('an answer lights the star', s.lit === z.lit + 1 && s.wait === z.wait - 1, `${s.lit} lit`);
  await p.keyboard.press('Escape');
  await p.evaluate(() => {
    world.cam.want = 1500;
    world.cam.spaceWant = 3.1;
  });
  await wait(p, 2600);
  await shot(p, 'galaxy');
  await finish(p);
  await p.context().close();
}

if (part === 'end') {
  const p = await open();
  await start(p);
  await importSave(p, 7);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  await p.evaluate(() => {
    game.e.colony.feature.fill(1);
    game.ui.refresh();
  });
  const era = await p.evaluate(() => [game.e.colony.era, game.log]);
  ok('era 7 loads', era[0] === 7, `10^${era[1].toFixed(1)}`);
  // From the ground to the galaxy and back.
  for (const [v, name] of [
    [0.6, 'planet'],
    [1.9, 'system'],
    [3, 'galaxy'],
  ]) {
    await p.evaluate((v) => {
      world.cam.want = 1500;
      world.cam.spaceWant = v;
    }, v);
    await wait(p, 1500);
    ok('view: ' + name, Math.abs((await p.evaluate(() => world.cam.space)) - v) < 0.4);
    await shot(p, name);
  }
  await p.evaluate(() => {
    world.cam.spaceWant = 0;
    world.cam.want = 9;
  });
  await wait(p, 1500);
  await p.evaluate(() => {
    const c = game.e.colony;
    game.ui.open('again');
  });
  await wait(p, 300);
  await shot(p, 'again');
  const btn = p.locator('.drawer.on button', { hasText: /collapse|begin|fold/i }).first();
  ok('Singularity can be started', (await btn.count()) > 0);
  const was = await p.evaluate(() => game.e.colony.runs);
  if (await btn.count()) {
    await btn.click();
    await wait(p, 300);
    await p.getByRole('button', { name: 'Yes. Begin again.' }).click();
    await wait(p, 3200);
    await shot(p, 'collapse');
    await wait(p, 4500);
    const s = await p.evaluate(() => ({ runs: game.e.colony.runs, pop: game.e.colony.pop[0], echoes: game.e.num('echoes') }));
    ok('the run starts again with Echoes', s.runs === was + 1 && s.pop < 40, JSON.stringify(s));
    await shot(p, 'again-after');
  }
  await finish(p);
  await p.context().close();
}
if (part === 'touch') {
  const p = await openGame(browser, url, { width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await p.getByRole('button', { name: 'Play', exact: true }).tap();
  // A known yard, so the taps below always meet the same streets and heaps.
  await p.evaluate(() => game.fresh(0, 'Touch', 0, 11));
  await wait(p, 900);
  ok('touch buttons are there from the start', await p.locator('.glass button', { hasText: 'Jump' }).isVisible());
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  const at = () => p.evaluate(() => [game.e.hero.x, game.e.hero.z, world.cam.yaw]);
  const a = await at();
  await touch('touchStart', [[70, 675, 1]]);
  await touch('touchMove', [[70, 625, 1]]);
  await wait(p, 700);
  await touch('touchStart', [
    [70, 625, 1],
    [240, 340, 2],
  ]);
  for (let i = 1; i < 8; i++)
    await touch('touchMove', [
      [70, 625, 1],
      [240 + i * 8, 340, 2],
    ]);
  await wait(p, 100);
  await touch('touchEnd', []);
  const z = await at();
  ok('left thumb walks while the right one looks', Math.hypot(z[0] - a[0], z[1] - a[1]) > 2 && Math.abs(z[2] - a[2]) > 0.1);
  await p.evaluate(() => game.e.colony.stock.set([5, 2], 0));
  await p.locator('.dock button', { hasText: 'Build' }).tap();
  await p.getByRole('button', { name: 'Place Signal Mast yourself' }).tap();
  await wait(p, 900);
  for (const [x, y] of [
    [200, 420],
    [320, 400],
    [90, 400],
    [200, 330],
    [60, 330],
  ]) {
    await p.touchscreen.tap(x, y);
    await wait(p, 200);
    if (await p.evaluate(() => game.plot?.ok)) break;
  }
  await shot(p, 'place');
  await p.getByRole('button', { name: 'Place here' }).tap();
  await wait(p, 200);
  ok('tap a spot, then Place here, builds it', (await p.evaluate(() => game.e.town.n)) === 2);
  // The two widest panels, on the narrowest screen.
  await importSave(p, 6);
  if (await p.locator('.away').count()) await p.getByRole('button', { name: 'Back to work' }).click();
  if (await p.locator('.veil').count()) await p.keyboard.press('Escape');
  for (const name of ['Orbit', 'Stars']) {
    await p.locator('.dock button', { hasText: name }).tap();
    await wait(p, 300);
    const wide = await p.locator('.drawer.on .scroll').evaluate((e) => e.scrollWidth - e.clientWidth);
    ok(`${name} fits a phone`, wide <= 1, `${wide} px over`);
    await shot(p, name.toLowerCase());
    if (name === 'Orbit') {
      await p.locator('.berth').nth(5).tap();
      ok('a berth can be tapped', (await p.locator('.berth').nth(5).getAttribute('aria-pressed')) === 'true');
    }
    await p.locator('.drawer.on header button').tap();
    await wait(p, 200);
  }
  await finish(p);
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
