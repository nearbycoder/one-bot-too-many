import { K } from '../../host/abi.ts';
import { RESOURCES } from '../content.ts';
import type { Game } from '../game.ts';
const LAND = [
  '#9a5a38',
  '#b4532c',
  '#4d8f8f',
  '#5f7f3c',
  '#b9cbd4',
  '#6a6f8c',
  '#77665a',
  '#8a837b',
  '#c2a56e',
  '#7c8791',
  '#3d3a44',
  '#4b6a78',
];
let base: HTMLCanvasElement | null = null,
  key = '';
/** The planet once, from the engine's own height field; then what is on it. */
export function drawMap(g: Game, cv: HTMLCanvasElement, chosen: number) {
  const e = g.e,
    l = e.land,
    c = e.colony,
    S = 7200,
    W = cv.width,
    x = cv.getContext('2d')!,
    k = `${l.seed}.${l.planet}`;
  const X = (v: number) => (v / S + 0.5) * W;
  if (k !== key) {
    key = k;
    const n = 240;
    base = document.createElement('canvas');
    base.width = base.height = n;
    const b = base.getContext('2d')!,
      im = b.createImageData(n, n),
      hs = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) hs[j * n + i] = e.ground(((i + 0.5) / n - 0.5) * S, ((j + 0.5) / n - 0.5) * S);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const q = j * n + i,
          y = hs[q];
        let r: number, gg: number, bl: number;
        if (y < -7) {
          const d = Math.max(0.35, 1 + (y + 7) / 60);
          r = 44 * d;
          gg = 78 * d;
          bl = 84 * d;
        } else {
          const h = LAND[e.biome(((i + 0.5) / n - 0.5) * S, ((j + 0.5) / n - 0.5) * S)],
            v = parseInt(h.slice(1), 16),
            s = Math.max(0.55, Math.min(1.45, 1 + (hs[Math.max(0, q - 1)] - y + (hs[Math.max(0, q - n)] - y)) * -0.022));
          r = (v >> 16) * s;
          gg = ((v >> 8) & 255) * s;
          bl = (v & 255) * s;
        }
        im.data.set([r, gg, bl, 255], q * 4);
      }
    b.putImageData(im, 0, 0);
  }
  x.imageSmoothingEnabled = true;
  x.drawImage(base!, 0, 0, W, W);
  if (c.green > 0) {
    x.globalAlpha = c.green * 0.45;
    x.fillStyle = '#5f8a35';
    x.globalCompositeOperation = 'soft-light';
    x.fillRect(0, 0, W, W);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
  }
  const t = e.town;
  x.fillStyle = '#f3e9d8';
  for (let i = 0; i < t.n; i++) x.fillRect(X(t.x[i]) - 1, X(t.z[i]) - 1, 2, 2);
  x.strokeStyle = 'rgba(255,122,31,.75)';
  x.lineWidth = 2;
  for (let i = 0; i < K.SITES; i++)
    if (c.site[i] >= 2) {
      x.beginPath();
      x.setLineDash([5, 7]);
      x.lineDashOffset = -g.w.time * 22;
      x.moveTo(X(0), X(0));
      x.lineTo(X(l.site_x[i]), X(l.site_z[i]));
      x.stroke();
    }
  x.setLineDash([]);
  for (let i = 0; i < K.SITES; i++) {
    if (c.site[i] < 1) continue;
    const px = X(l.site_x[i]),
      py = X(l.site_z[i]);
    x.beginPath();
    x.arc(px, py, i === chosen ? 13 : 8, 0, 7);
    x.fillStyle = RESOURCES[l.site_res[i]].color;
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = c.site[i] >= 2 ? '#ff7a1f' : '#1a1613';
    x.stroke();
  }
  const h = e.hero,
    px = X(h.x),
    py = X(h.z);
  x.save();
  x.translate(px, py);
  x.rotate(-h.face);
  x.fillStyle = '#fff';
  x.strokeStyle = '#1a1613';
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(0, 15);
  x.lineTo(-9, -9);
  x.lineTo(0, -4);
  x.lineTo(9, -9);
  x.closePath();
  x.stroke();
  x.fill();
  x.restore();
}
