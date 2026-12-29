// The renderer on every quality setting: each place must draw without a single
// GPU complaint, and come out as a picture, not a black or burnt-out frame.
// node tests/graphics.mjs [url]. Needs npm run dev, or a url.
import fs from 'node:fs';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { launch, openGame } from '../tools/browser.mjs';

const url = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5177/play/',
  b = await launch(),
  p = await openGame(b, url, { width: 960, height: 540 });
await p.getByRole('button', { name: 'Play', exact: true }).click();
await p.waitForTimeout(300);
await p.keyboard.press('Escape');
await p.locator('.pause input[type=file]').setInputFiles({
  name: 'x.obot',
  mimeType: 'application/octet-stream',
  buffer: fs.readFileSync(new URL('./saves/era4.obot', import.meta.url)),
});
await p.waitForTimeout(1200);
await p.evaluate(() => {
  window.faults = [];
  world.r.device.addEventListener('uncapturederror', (e) => faults.push(e.error.message.slice(0, 300)));
  game.ui.shut();
  document.documentElement.classList.add('bare');
});
const places = {
  yard: [[24, 5.4, 36], [-2, 3.4, 10], 15],
  sunrise: [[-26, 3.2, -8], [20, 7, 14], 7.4],
  night: [[31, 4.4, 48], [14, 5.5, 14], 21.5],
  above: [[200, 170, 260], [0, 0, 0], 12],
  shore: 'shore',
};
/** Average, contrast, and how much is pure white or pure black. */
const measure = async () => {
  const { data } = await sharp(await p.screenshot())
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let sum = 0,
    sq = 0,
    hot = 0,
    dead = 0;
  for (const v of data) {
    sum += v;
    sq += v * v;
    if (v > 253) hot++;
    if (v < 2) dead++;
  }
  const n = data.length,
    mean = sum / n;
  return { mean, spread: Math.sqrt(sq / n - mean * mean), hot: hot / n, dead: dead / n };
};
for (const quality of ['low', 'medium', 'high', 'ultra']) {
  await p.evaluate((q) => game.quality(q), quality);
  const line = [];
  for (const [name, place] of Object.entries(places)) {
    await p.evaluate((place) => {
      let [eye, at, hour] = place;
      if (place === 'shore') {
        let x = -940;
        while (game.e.ground(x, 200) < -6.2) x++;
        eye = [x + 3, -4.4, 214];
        at = [x - 5, -8.2, 206];
        hour = 12.5;
      }
      const l = Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]);
      Object.assign(world.cam, { want: l, dist: l, focus: at, drive: { eye, at, fov: 0.95 } });
      world.hourFix = hour;
      world.settle(120);
    }, place);
    await p.waitForTimeout(800);
    const m = await measure();
    line.push(`${name} ${m.mean.toFixed(0)}±${m.spread.toFixed(0)}`);
    const where = `${quality}, ${name}: ${JSON.stringify(m)}`;
    assert(m.mean > 12 && m.mean < 215, 'exposure is off. ' + where);
    assert(m.spread > 14, 'the picture is flat. ' + where);
    assert(m.hot < 0.12, 'burnt out. ' + where);
    assert(m.dead < 0.3, 'black. ' + where);
  }
  const gpu = await p.evaluate(() => world.r.stats.gpu);
  console.log(`${quality.padEnd(7)} ${line.join('  ')}  ${gpu.toFixed(2)} ms`);
}
// A canvas squeezed to nothing, as in a hidden panel, must not upset anything.
await p.evaluate(async () => {
  const c = world.r.canvas;
  for (const width of ['2px', '40px', '']) {
    c.style.width = c.style.height = width;
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
  }
});
await p.evaluate(() => {
  world.cam.drive = null;
  world.cam.want = 1500;
  world.cam.space = world.cam.spaceWant = 0.42;
});
await p.waitForTimeout(700);
const orbit = await measure();
assert(orbit.spread > 14 && orbit.hot < 0.1, 'orbit: ' + JSON.stringify(orbit));
assert.deepEqual(await p.evaluate(() => faults), [], 'the GPU complained');
assert.deepEqual(p.errors, []);
console.log('graphics: four qualities, five places and orbit, no faults');
await b.close();
