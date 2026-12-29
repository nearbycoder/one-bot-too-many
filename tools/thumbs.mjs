// Renders every building, robot and megastructure with the game's own renderer.
// Needs the dev server running: npm run dev. Writes public/thumbs.
import fs from 'node:fs';
import sharp from 'sharp';
import { launch, openGame } from './browser.mjs';
import { BUILDINGS, MEGAS, ROLES } from '../content/economy.mjs';
import { FORMS } from '../content/props.mjs';
const url = process.argv[2] ?? 'http://localhost:5177/play/',
  S = 336;
fs.mkdirSync('public/thumbs', { recursive: true });
const jobs = [
  ...BUILDINGS.map((b, i) => ['b_' + b.id, 24 + i, 0x40000000 | 255 | (255 << 8)]),
  ...FORMS.map((f, i) => ['f_' + f, i, (16 << 21) | (32 << 9) | (32 << 15)]),
  ...MEGAS.map((m, i) => ['m_' + m.id, 150 + i, 0x40000000 | 255 | (255 << 8)]),
];
const b = await launch(),
  p = await openGame(b, url, { width: S, height: S });
await p.evaluate(() => {
  document.querySelector('#stage').style.cssText = 'position:fixed;inset:0;width:336px;height:336px;z-index:99';
  window.stop = true;
  window.requestAnimationFrame = () => 0;
});
await p.waitForTimeout(200);
let n = 0;
for (const [name, mesh, word] of jobs) {
  const tint = (ROLES[mesh]?.color ?? '#ff7a1f').slice(1),
    t = parseInt(tint, 16),
    rgba = (((t >> 16) & 255) | (t & 0xff00) | ((t & 255) << 16) | (220 << 24)) >>> 0;
  const data = await p.evaluate(
    async ([mesh, word, rgba]) => {
      const w = window.world,
        m = w.r.meta.find((q) => q.base === mesh);
      if (!m) return null;
      const h = m.height,
        bot = mesh < 24,
        r = Math.max(m.size, h * 0.62),
        d = bot ? h * 2.15 : r * 2.75,
        y = h * (bot ? 0.52 : 0.44),
        a = bot ? 0.45 : 0.7,
        el = bot ? 0.16 : 0.42;
      const eye = [Math.sin(a) * Math.cos(el) * d, y + Math.sin(el) * d, Math.cos(a) * Math.cos(el) * d];
      const look = {
        eye,
        at: [0, y, 0],
        fov: 0.62,
        time: 3,
        hour: 14.6,
        green: 0,
        mark: 2,
        power: 1,
        storm: 0,
        focus: [0, 0, 0],
        shadowReach: Math.max(4, r * 1.6),
        exposure: 1.12,
        studio: { mesh, yaw: 0, word: word >>> 0, tint: rgba, phase: 2, back: [0.13, 0.078, 0.048] },
      };
      for (let i = 0; i < 2; i++) w.r.frame(w.e, look, 0.016);
      const c = w.r.canvas,
        blob = await new Promise((ok) => c.toBlob(ok, 'image/png')),
        u = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
      return btoa(s);
    },
    [mesh, word, rgba],
  );
  if (!data) {
    console.log('no mesh for', name);
    continue;
  }
  await sharp(Buffer.from(data, 'base64')).resize(224, 224).webp({ quality: 82 }).toFile(`public/thumbs/${name}.webp`);
  n++;
}
console.log(`${n} thumbnails`, p.errors.filter((e) => !/404/.test(e)).join('\n'));
await b.close();
