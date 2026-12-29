// Pictures for the website, taken in the running game. Needs npm run dev.
// node tools/shots.mjs [name …]
import fs from 'node:fs';
import sharp from 'sharp';
import { launch, openGame } from './browser.mjs';

const site = 'http://localhost:5177/',
  out = new URL('../public/site/', import.meta.url).pathname,
  want = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await launch();
const load = async (p, era) => {
  await p.getByRole('button', { name: 'Play', exact: true }).click();
  await p.waitForTimeout(300);
  await p.keyboard.press('Escape');
  await p.locator('.pause input[type=file]').setInputFiles({
    name: 'x.obot',
    mimeType: 'application/octet-stream',
    buffer: fs.readFileSync(new URL(`../tests/saves/era${era}.obot`, import.meta.url)),
  });
  await p.waitForTimeout(900);
  await p.evaluate(async () => {
    game.ui.shut();
    game.set.chatter = false;
    await game.quality('ultra');
  });
};
/** Drive the camera by hand and hide the interface. */
const view = (p, eye, at, hour, fov = 0.95, bare = true) =>
  p.evaluate(
    ([eye, at, hour, fov, bare]) => {
      document.documentElement.classList.toggle('bare', bare);
      world.cam.want = world.cam.dist = Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]);
      world.cam.drive = { eye, at, fov };
      world.hourFix = hour;
      world.cam.focus = at;
      world.settle(120);
    },
    [eye, at, hour, fov, bare],
  );
const save = async (p, name, w, h, q = 82) =>
  sharp(await p.screenshot())
    .resize(w, h, { fit: 'cover' })
    .webp({ quality: q })
    .toFile(`${out}${name}.webp`);

const jobs = {
  async yard(p) {
    await p.getByRole('button', { name: 'Play', exact: true }).click();
    await p.evaluate(async () => {
      await game.quality('ultra');
      const e = game.e,
        c = e.colony;
      game.set.chatter = false;
      e.begin(4021);
      game.w.fresh();
      const rich = () => {
        for (let r = 0; r < 24; r++) c.stock.set([1, 6], r * 2);
      };
      rich();
      for (let i = 0; i < 8; i++) {
        rich();
        e.learn(i);
      }
      for (const k of [1, 2, 3, 2, 3, 1, 2, 3, 3]) {
        rich();
        e.build(k);
      }
      for (let i = 0; i < 60; i++) {
        rich();
        e.tick(1);
      }
      c.pop.set([5.6, 1]);
      c.breed = 0;
      for (let i = 0; i < 1500; i++) {
        e.tick(1 / 30);
        e.step(1 / 30);
      }
      {
        const s = e.swarm;
        for (let i = 0; i < s.n; i++) {
          const a = i * 2.4,
            r = 5 + Math.sqrt(i) * 3.1;
          s.x[i] = Math.cos(a) * r + 2;
          s.z[i] = 22 + Math.sin(a) * r * 0.6;
          s.timer[i] = 0.1;
        }
      }
      for (let i = 0; i < 60; i++) e.step(1 / 60);
      e.hero.x = 7;
      e.hero.z = 28;
      e.hero.face = 2.6;
      e.hero.y = e.ground(6, 25);
    });
    await p.evaluate(() => {
      game.meta.milestone = 2;
    });
    await view(p, [24, 5.4, 36], [-2, 3.4, 10], 16.2);
    await p.addStyleTag({ content: '.banners{display:none!important}' });
    await p.waitForTimeout(700);
    await save(p, 'yard', 1600, 900);
  },
  async city(p) {
    await load(p, 4);
    await p.evaluate(() => {
      const c = game.e.colony;
      c.green = 0.4;
      game.e.hero.x = 16;
      game.e.hero.z = 30;
    });
    await view(p, [44, 17, 74], [-6, 5, -4], 16.6, 0.95);
    await p.waitForTimeout(2500);
    // Wait for the windmill in front to turn its blades out of the picture.
    await p.waitForTimeout(+(process.env.BLADE ?? 900));
    await save(p, 'city', 1600, 900);
  },
  async night(p) {
    await load(p, 4);
    await p.evaluate(() => {
      const h = game.e.hero;
      h.x = 26;
      h.z = 38;
      h.face = 3.6;
      h.y = game.e.ground(26, 38);
    });
    await view(p, [31, 4.4, 48], [14, 5.5, 14], 20.4, 1);
    await p.waitForTimeout(2500);
    await save(p, 'night', 1200, 900);
  },
  async works(p) {
    await load(p, 7);
    const at = await p.evaluate(() => {
      const s = [];
      for (let i = 0; i < 12; i++) {
        const a = i * 2.39996 + 0.6,
          r = 470 + (i % 3) * 90;
        s.push([Math.cos(a) * r, Math.sin(a) * r, game.e.colony.mega_stage[i]]);
      }
      return s;
    });
    const m = at[+(process.env.MEGA ?? 2)];
    const l = Math.hypot(m[0], m[1]),
      u = [m[0] / l, m[1] / l];
    await view(p, [m[0] - u[0] * 190 + u[1] * 70, 42, m[1] - u[1] * 190 - u[0] * 70], [m[0], 48, m[1]], 17.3, 0.95);
    await p.waitForTimeout(2500);
    await save(p, 'works', 1200, 900);
  },
  async worlds(p) {
    await load(p, 7);
    await p.evaluate(() => {
      document.documentElement.classList.add('bare');
      world.cam.want = 1500;
      world.cam.space = world.cam.spaceWant = 1.8;
      world.cam.yaw = 4.1;
      world.cam.pitch = 0.62;
    });
    await p.waitForTimeout(1500);
    await save(p, 'worlds', 1200, 900);
  },
  async ring(p) {
    await load(p, 5);
    await p.evaluate(() => {
      document.documentElement.classList.add('bare');
      world.cam.want = 1500;
      world.cam.space = world.cam.spaceWant = 0.42;
      world.cam.yaw = 2.2;
      world.cam.pitch = 0.42;
    });
    await p.waitForTimeout(1500);
    await save(p, 'ring', 1200, 900);
  },
  async chart(p) {
    await load(p, 6);
    await p.evaluate(() => {
      game.meta.seen.push('sky0');
      game.ui.open('stars');
      world.cam.want = 1500;
      world.cam.space = world.cam.spaceWant = 3.1;
      world.cam.pitch = 0.9;
    });
    await p.addStyleTag({ content: '.banners,.toasts,.left,.right,.bottom,.dock{display:none!important}' });
    await p.waitForTimeout(1500);
    await save(p, 'chart', 1200, 900, 86);
  },
  async designer(p) {
    await load(p, 4);
    await view(p, [10, 3.2, 27], [-1, 2.2, 13], 16, 0.95, false);
    await p.keyboard.press('KeyN');
    await p.waitForTimeout(300);
    await p.locator('.drawer.on').getByText('Designer', { exact: true }).click();
    await p.waitForTimeout(1500);
    await save(p, 'designer', 1200, 900, 86);
  },
  async steps() {
    const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
    await p.goto(site);
    for (let i = 0; i < 200 && !(await p.evaluate(() => window.storyReady).catch(() => false)); i++) await p.waitForTimeout(100);
    await p.addStyleTag({
      content:
        '.top,.steps article>*,.shade,.count{visibility:hidden!important}.stage>canvas{width:100%!important;height:100%!important;top:0!important;left:0!important}',
    });
    const y = await p.evaluate(() =>
      [...document.querySelectorAll('.steps article')].map((s, i, a) =>
        i === 0
          ? 0
          : i === a.length - 1
            ? document.querySelector('#story').offsetHeight - innerHeight
            : s.offsetTop + s.offsetHeight / 2 - innerHeight / 2,
      ),
    );
    for (let i = 0; i < y.length; i++) {
      await p.evaluate((v) => scrollTo(0, v), y[i]);
      await p.waitForTimeout(1500);
      await save(p, 'step' + i, 1600, 900, 76);
    }
  },
  async card() {
    const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
    await p.goto(site);
    for (let i = 0; i < 200 && !(await p.evaluate(() => window.storyReady).catch(() => false)); i++) await p.waitForTimeout(100);
    await p.addStyleTag({
      content: '.top,.act,.count{display:none!important}.steps article:first-child{padding-bottom:12vh!important}',
    });
    await p.waitForTimeout(1200);
    await sharp(await p.screenshot())
      .jpeg({ quality: 86 })
      .toFile(`${out}card.jpg`);
  },
};
await Promise.all(
  Object.entries(jobs)
    .filter(([k]) => !want.length || want.includes(k))
    .map(async ([k, f]) => {
      try {
        const p = f.length
          ? await openGame(
              b,
              site + 'play/',
              k === 'yard' || k === 'city' ? { width: 1600, height: 900 } : { width: 1200, height: 900 },
            )
          : null;
        await f(p);
        console.log('ok', k, p?.errors.slice(0, 2) ?? '');
      } catch (x) {
        console.log('FAILED', k, x.message);
      }
    }),
);
await b.close();
