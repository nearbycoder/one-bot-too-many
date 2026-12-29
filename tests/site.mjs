// The built site, served from a sub-path like GitHub Pages does it.
// node tests/site.mjs [folder] or node tests/site.mjs https://…
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch } from '../tools/browser.mjs';

const TYPES = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  wasm: 'application/wasm',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};
const arg = process.argv[2] ?? 'dist';
let base = arg,
  server;
if (!/^https?:/.test(arg)) {
  const dir = path.resolve(arg);
  server = http
    .createServer((q, r) => {
      const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
      let f = path.join(dir, u.replace(/^\/one-bot-too-many\//, '/'));
      if (!u.startsWith('/one-bot-too-many/') || !f.startsWith(dir)) return r.writeHead(404).end();
      if (u.endsWith('/')) f += 'index.html';
      fs.readFile(f, (x, b) =>
        x
          ? r.writeHead(404).end()
          : r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' }).end(b),
      );
    })
    .listen(0);
  await new Promise((ok) => server.once('listening', ok));
  base = `http://localhost:${server.address().port}/one-bot-too-many/`;
}
const b = await launch();
let bad = 0;
const slow = process.env.SOFTWARE ? 6 : 1;
const ok = (n, v, note = '') => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', n, note);
};
const until = async (f, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms * slow) {
    if (await f().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const page = async (view, extra = {}) => {
  const c = await b.newContext({ viewport: view, ...extra }),
    p = await c.newPage();
  p.bad = [];
  p.on('pageerror', (e) => p.bad.push(e.message));
  p.on('response', (r) => r.status() >= 400 && p.bad.push(r.status() + ' ' + r.url()));
  p.on('console', (m) => m.type() === 'error' && p.bad.push(m.text().slice(0, 200)));
  return p;
};

const desk = async () => {
  const p = await page({ width: 1280, height: 720 });
  await p.goto(base);
  ok('site: headline', (await p.locator('h1').innerText()).replace(/\s+/g, ' ') === 'One Bot Too Many');
  ok(
    'site: live scene starts',
    (await until(() => p.evaluate(() => window.storyReady))) && (await p.locator('.stage.live').count()) === 1,
  );
  const seen = [];
  for (let i = 0; i <= 4; i++) {
    await p.evaluate((k) => scrollTo(0, (document.querySelector('#story').offsetHeight - innerHeight) * k), i / 4);
    await p.waitForTimeout(900 * slow);
    seen.push(await p.locator('#n').innerText());
  }
  ok('site: scrolling counts from one to silly', seen[0] === '1' && /nonillion/.test(seen[4]), seen.join(' > '));
  await p.locator('#look').scrollIntoViewIfNeeded();
  await p.evaluate(async () => {
    for (const i of document.images) {
      i.loading = 'eager';
      await i.decode().catch(() => {});
    }
  });
  ok('site: every picture loads', await p.evaluate(() => [...document.images].every((i) => i.naturalWidth > 0)));
  ok('site: benchmark table is filled', (await p.locator('#bench tbody tr').count()) >= 5);
  const links = await p.evaluate(
    () => [...document.querySelectorAll('a[href^="#"]')].filter((a) => !document.querySelector(a.getAttribute('href'))).length,
  );
  ok('site: page links lead somewhere', links === 0);
  await p.locator('#embed').click();
  const f = p.frameLocator('.frame iframe');
  ok(
    'site: the game starts on the page',
    await until(async () => (await f.getByRole('button', { name: 'Play', exact: true }).count()) === 1, 30000),
  );
  ok('site: no errors', !p.bad.length, p.bad.slice(0, 3).join(' | '));
};
const phone = async () => {
  const p = await page({ width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await p.goto(base);
  await p.waitForTimeout(1500);
  ok('phone: nothing spills sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator('.act .go').tap();
  await until(() => p.evaluate(() => window.ready));
  ok('phone: Play now leads to the game', /\/play\/$/.test(p.url()) && (await p.evaluate(() => window.ready)));
  await p.getByRole('button', { name: 'Play', exact: true }).tap();
  await p.waitForTimeout(1200 * slow);
  ok('phone: the game draws', await p.evaluate(() => game.running && world.r.stats.draws > 5));
  ok('phone: no errors', !p.bad.length, p.bad.slice(0, 3).join(' | '));
};
/** No WebGPU: the site shows pictures and the game says why it cannot start. */
const plain = async () => {
  const p = await page({ width: 1280, height: 720 });
  await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  await p.goto(base);
  await p.waitForTimeout(800);
  await p.evaluate(() => scrollTo(0, document.querySelector('#story').offsetHeight * 0.45));
  await p.waitForTimeout(1200);
  ok('no WebGPU: pictures follow the scroll', !/step0/.test(await p.locator('#poster').getAttribute('src')));
  await p.goto(base + 'play/');
  ok(
    'no WebGPU: the game explains itself',
    await until(async () => /no WebGPU/.test(await p.locator('.load').innerText()), 6000),
  );
};
await Promise.all([desk(), phone(), plain()].map((j) => j.catch((x) => ok('finished', false, x.message.slice(0, 200)))));
await b.close();
server?.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
