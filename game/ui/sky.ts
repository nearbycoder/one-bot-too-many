// The two panels about things overhead: the ring of stations, and the star chart.
import { log10, val } from '../../host/engine.ts';
import { B, K } from '../../host/abi.ts';
import { LANES, MEETINGS, MODULES, SKIES, STARS, STATS, SUNS, type Bag } from '../content.ts';
import type { Game } from '../game.ts';
import { beside, berths, feels, fits, skyDone, turn, weight } from '../sky.ts';
import { clock, fmt } from '../text.ts';
import { effect, meter, type Panel } from './bits.ts';
import { h, icon, type Live } from './dom.ts';
import { cost, type Interface } from './ui.ts';

let berth = 0,
  moving = false,
  chosen = -1;

const watch = (live: Live, ui: Interface, key: () => string) => {
  let was = key();
  live.on(() => {
    const k = key();
    if (k !== was) {
      was = k;
      queueMicrotask(() => ui.redraw());
    }
  });
};
const svg = (tag: string, a: Record<string, string | number>) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  return e;
};
const signed = (v: number) => {
  const n = Math.round(v * 100);
  return n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}%` : '0%';
};

// ---- stations ----------------------------------------------------------------
/** What one station multiplies right now. The same sum as sky_stats in the engine. */
const pays = (g: Game, i: number): Bag => {
  const c = g.e.colony,
    tender = c.built[B.tender],
    crew = val(g.e.at('stat', STATS.indexOf('station'))) * (1 + (0.5 * tender) / (tender + 10)),
    p = c.berth_lv[i] * fits(c.berth, c.berths)[i] * crew,
    n = 4 * Math.log2(1 + p / 4);
  return Object.fromEntries(Object.entries(MODULES[c.berth[i] - 1].gives).map(([k, v]) => [k, v ** n]));
};
const mood = (g: Game, i: number) => {
  const c = g.e.colony,
    out: HTMLElement[] = [];
  for (const s of new Set(beside(i, c.berths))) {
    const v = feels(c.berth[i], c.berth[s]);
    if (v)
      out.push(
        h('span.fx' + (v > 0 ? '' : '.bad'), null, `${v > 0 ? 'Likes' : 'Cannot stand'} the ${MODULES[c.berth[s] - 1].name}`),
      );
  }
  return out.length ? out : [h('span.dim', null, 'No strong feelings about the neighbours.')];
};
const tastes = (k: number) => {
  const m = MODULES[k],
    name = (id: string) => MODULES.find((q) => q.id === id)!;
  return h(
    'span.tastes',
    null,
    h('i.yes', { style: `--c:${name(m.likes).color}` }),
    name(m.likes).name,
    h('i.not', { style: `--c:${name(m.hates).color}` }),
    name(m.hates).name,
  );
};
function ring(g: Game, ui: Interface) {
  const c = g.e.colony,
    n = c.berths,
    f = fits(c.berth, n),
    now = weight(c.berth, c.berth_lv, n);
  const box = h('div.ring' + (moving ? '.moving' : '')),
    lines = svg('svg', { viewBox: '-100 -100 200 200', 'aria-hidden': 'true' }),
    at = (i: number, r: number) => {
      const a = turn(i) * Math.PI * 2 - Math.PI / 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
  lines.append(svg('circle', { r: 34, class: 'world' }), svg('circle', { r: 76, class: 'track' }));
  // The seam: berths fill from the top, and the last open one is next door to the first.
  if (n > 2 && n < K.BERTHS) {
    const [x, y] = at(n - 1, 76),
      [u, v] = at(0, 76);
    lines.append(svg('path', { d: `M${x} ${y}Q0 0 ${u} ${v}`, class: 'seam' }));
  }
  for (let i = 0; i < n; i++) {
    const s = (i + 1) % n;
    if (s === i || !c.berth[i] || !c.berth[s]) continue;
    const v = feels(c.berth[i], c.berth[s]) + feels(c.berth[s], c.berth[i]),
      cross = feels(c.berth[i], c.berth[s]) < 0 || feels(c.berth[s], c.berth[i]) < 0;
    if (!v && !cross) continue;
    const [x, y] = at(i, 76),
      [u, w] = at(s, 76),
      wrap = s === 0 && n < K.BERTHS;
    lines.append(
      svg('path', { d: wrap ? `M${x} ${y}Q0 0 ${u} ${w}` : `M${x} ${y}A76 76 0 0 1 ${u} ${w}`, class: cross ? 'cross' : 'fond' }),
    );
  }
  box.append(lines);
  for (let i = 0; i < K.BERTHS; i++) {
    const [x, y] = at(i, 76),
      k = c.berth[i],
      open = i < n,
      m = k ? MODULES[k - 1] : null;
    let hint = '';
    if (moving && open && i !== berth) {
      const b = [...c.berth],
        l = [...c.berth_lv];
      [b[i], b[berth]] = [b[berth], b[i]];
      [l[i], l[berth]] = [l[berth], l[i]];
      hint = signed(weight(b, l, n) / now - 1);
    }
    const what = !open
      ? 'closed'
      : m
        ? `${m.name}, level ${c.berth_lv[i]}${f[i] < 0.99 ? ', unhappy' : f[i] > 1.01 ? ', happy' : ''}`
        : 'empty';
    box.append(
      h(
        'button.berth' + (m ? '.full' : open ? '.free' : '.shut') + (f[i] < 0.99 && m ? '.sad' : f[i] > 1.01 ? '.glad' : ''),
        {
          style: `left:${50 + x / 2}%;top:${50 + y / 2}%;--c:${m?.color ?? 'transparent'}`,
          'aria-label': `Berth ${i + 1}, ${what}${hint ? `. Swapping changes strength by ${hint}` : ''}`,
          title: `Berth ${i + 1}: ${what}`,
          'aria-pressed': String(i === berth),
          disabled: !open,
          onclick: () => {
            if (moving && i !== berth) {
              const ok = g.e.swapBerths(berth, i);
              g.sound.play(ok ? 'place' : 'no');
              if (ok) {
                berth = i;
                moving = false;
              } else g.ui.toast('Not enough rocket fuel to move them.', 'bad');
            } else {
              berth = i;
              moving = false;
            }
            ui.redraw();
          },
        },
        !open
          ? icon('lock', 13)
          : hint
            ? h('b' + (hint[0] === '+' ? '.good' : hint[0] === '−' ? '.bad' : ''), null, hint)
            : m
              ? String(c.berth_lv[i])
              : icon('plus', 15),
      ),
    );
  }
  box.append(h('div.hub', null, h('small', null, 'Strength'), h('b', null, fmt(c.strength))));
  return box;
}
export const ORBIT: Panel = {
  id: 'orbit',
  name: 'Orbit',
  icon: 'orbit',
  when: (g) => g.has('stations'),
  badge: (g) => {
    const c = g.e.colony;
    let n = 0;
    for (let i = 0; i < c.berths; i++) if (!c.berth[i]) n++;
    return n &&
      g.can(
        g.cost(
          11,
          [...c.berth].findIndex((k) => !k),
        ),
      )
      ? n
      : 0;
  },
  draw(g, el, live, ui) {
    const c = g.e.colony,
      n = c.berths;
    if (berth >= n) berth = 0;
    if (!c.berth[berth]) moving = false;
    watch(live, ui, () => [c.berths, ...c.berth, ...c.berth_lv, Math.round(c.strength)].join());
    el.append(
      h(
        'p.dim',
        null,
        'Every station works harder beside the one it likes, and sulks beside the one it cannot stand. The ring closes: the last berth is next to the first.',
      ),
      ring(g, ui),
    );
    const k = c.berth[berth];
    if (k) {
      const m = MODULES[k - 1];
      el.append(
        h(
          'article.card.flat.on',
          null,
          h('h3', null, h('i.dot', { style: `--c:${m.color}` }), m.name, h('b.n', null, `Level ${c.berth_lv[berth]}`)),
          h('p', null, m.note),
          h('p.facts', null, effect(pays(g, berth))),
          h('p.facts', null, mood(g, berth)),
          h(
            'div.row',
            null,
            cost(g, live, () => g.cost(11, berth)),
            h('span.gap'),
            h(
              'button.buy',
              {
                onclick: () => {
                  g.sound.play(g.e.raiseBerth(berth) ? 'place' : 'no');
                },
              },
              'Raise',
            ),
          ),
          h(
            'div.row',
            null,
            h(
              'button.ghost',
              {
                'aria-pressed': String(moving),
                onclick: () => {
                  moving = !moving;
                  ui.redraw();
                },
              },
              icon('swap', 16),
              moving ? 'Pick a berth to swap with' : 'Move',
            ),
            h('span.gap'),
            cost(g, live, () => g.cost(16)),
          ),
        ),
      );
    } else if (n)
      el.append(
        h('p.lead', null, `Berth ${berth + 1} is empty.`),
        h(
          'div.row',
          null,
          h('span.dim', null, 'Fitting one out'),
          h('span.gap'),
          cost(g, live, () => g.cost(11, berth)),
        ),
      );
    el.append(h('h4', null, k ? 'Turn it into' : 'Fit a station'));
    const now = weight(c.berth, c.berth_lv, n);
    el.append(
      h(
        'div.kinds',
        null,
        MODULES.map((m, j) => {
          if (j + 1 === k) return null;
          const b = [...c.berth],
            l = [...c.berth_lv];
          b[berth] = j + 1;
          l[berth] ||= 1;
          const d = now > 0 ? signed(weight(b, l, n) / now - 1) : '';
          return h(
            'button.kind',
            {
              style: `--c:${m.color}`,
              title: m.note,
              onclick: () => {
                const ok = g.e.berth(berth, j + 1);
                g.sound.play(ok ? 'big' : 'no');
                if (!ok) {
                  const s = g.missing(g.cost(k ? 16 : 11, k ? 0 : berth));
                  g.ui.toast(s ? `Not enough ${s}.` : 'Not yet.', 'bad');
                }
                ui.redraw();
              },
            },
            h('b', null, h('i.dot'), m.name, d ? h('em' + (d[0] === '−' ? '.bad' : ''), null, d) : null),
            h('span', null, effect(m.gives), h('small', null, ' to begin with')),
            tastes(j),
          );
        }),
      ),
    );
    if (n < K.BERTHS)
      el.append(
        h(
          'p.dim',
          null,
          g.has('farside')
            ? 'Each stage of the Sky Ladder opens another berth.'
            : 'Each stage of the Sky Ladder opens another berth. Research finds three more on the far side.',
        ),
      );
    if (berths(c) > 0 && !g.has('stars'))
      el.append(h('p.dim', null, 'Station Tenders and The Harbour make every station stronger.'));
  },
};

// ---- the star chart ------------------------------------------------------------
const near = (g: Game) => [...STARS.keys()].filter((i) => g.e.open(3, i));
const place = (i: number, w: number) => [(STARS[i].x * 0.47 + 0.5) * w, (STARS[i].y * 0.47 + 0.5) * w];
let paper: HTMLCanvasElement | null = null;
function drawChart(g: Game, cv: HTMLCanvasElement) {
  const c = g.e.colony,
    w = cv.width,
    x = cv.getContext('2d')!,
    t = g.set.motion ? g.w.time : 0;
  if (paper?.width !== w) {
    // Faint stars nobody will ever visit.
    paper = document.createElement('canvas');
    paper.width = paper.height = w;
    const p = paper.getContext('2d')!;
    p.fillStyle = '#0d0c16';
    p.fillRect(0, 0, w, w);
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 520; i++) {
      p.fillStyle = `rgba(${200 + r() * 55},${200 + r() * 40},${210 + r() * 45},${0.08 + r() * 0.3})`;
      const z = r() < 0.06 ? 3 : 1.5;
      p.fillRect(r() * w, r() * w, z, z);
    }
  }
  x.drawImage(paper, 0, 0);
  const lit = (i: number) => c.star[i] >= 3;
  x.lineCap = 'round';
  for (const [a, b] of LANES) {
    const [ax, ay] = place(a, w),
      [bx, by] = place(b, w),
      own = STARS[a].sky === STARS[b].sky,
      both = lit(a) && lit(b);
    if (!lit(a) && !lit(b) && !own) continue;
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(bx, by);
    x.lineWidth = both ? 4 : 2;
    x.setLineDash(both ? [] : [3, 8]);
    x.strokeStyle = both ? (own ? 'rgba(255,190,96,.85)' : 'rgba(120,160,220,.6)') : 'rgba(160,170,210,.28)';
    x.stroke();
  }
  x.setLineDash([]);
  const open = new Set(near(g));
  for (const i of STARS.keys()) {
    const [px, py] = place(i, w),
      s = c.star[i],
      col = i === 0 ? '#ff7a1f' : SUNS[c.star_kind[i]].color;
    if (s >= 3) {
      const q = x.createRadialGradient(px, py, 0, px, py, 26);
      q.addColorStop(0, col + 'cc');
      q.addColorStop(1, col + '00');
      x.fillStyle = q;
      x.fillRect(px - 26, py - 26, 52, 52);
    }
    x.beginPath();
    x.arc(px, py, s >= 3 ? 7.5 : open.has(i) || s > 0 ? 7 : 4, 0, 7);
    x.fillStyle = s >= 3 ? '#fff6e4' : s === 2 ? '#8fd16a' : open.has(i) ? '#0d0c16' : 'rgba(150,158,190,.55)';
    x.fill();
    if (open.has(i) || s === 1) {
      x.lineWidth = 3;
      x.strokeStyle = col;
      x.stroke();
    }
    if (s === 2) {
      x.beginPath();
      x.arc(px, py, 12 + 4 * Math.sin(t * 4), 0, 7);
      x.lineWidth = 3;
      x.strokeStyle = '#8fd16a';
      x.stroke();
    }
    if (i === chosen) {
      x.beginPath();
      x.arc(px, py, 18, 0, 7);
      x.lineWidth = 3;
      x.strokeStyle = '#fff';
      x.stroke();
    }
  }
  for (let s = 0; s < K.SHIPS; s++) {
    const to = c.ship_to[s];
    if (!to) continue;
    const lane = LANES.find(([a, b]) => (a === to && lit(b)) || (b === to && lit(a)));
    if (!lane) continue;
    const from = lane[0] === to ? lane[1] : lane[0],
      k = 1 - c.ship_left[s] / Math.max(1, c.ship_all[s]),
      [ax, ay] = place(from, w),
      [bx, by] = place(to, w);
    x.save();
    x.translate(ax + (bx - ax) * k, ay + (by - ay) * k);
    x.rotate(Math.atan2(by - ay, bx - ax));
    x.fillStyle = '#ffe08a';
    x.strokeStyle = '#1a1512';
    x.lineWidth = 2.5;
    x.beginPath();
    x.moveTo(13, 0);
    x.lineTo(-8, -8);
    x.lineTo(-4, 0);
    x.lineTo(-8, 8);
    x.closePath();
    x.stroke();
    x.fill();
    x.restore();
  }
  x.textAlign = 'center';
  SKIES.forEach((q, k) => {
    if (!skyDone(c.star, k)) return;
    let sx = 0,
      sy = 0;
    for (let i = 0; i < 8; i++) {
      const [px, py] = place(k * 8 + i, w);
      sx += px / 8;
      sy = Math.max(sy, py);
    }
    label(x, q.name, Math.max(90, Math.min(w - 90, sx)), Math.min(w - 12, sy + 34), '#ffc873', 24);
  });
  if (chosen >= 0) {
    const [px, py] = place(chosen, w);
    label(x, STARS[chosen].name, Math.max(110, Math.min(w - 110, px)), py < 60 ? py + 44 : py - 26, '#fff', 26);
  }
}
const label = (x: CanvasRenderingContext2D, s: string, px: number, py: number, color: string, size: number) => {
  x.font = `700 ${size}px Barlow, sans-serif`;
  x.lineWidth = 6;
  x.strokeStyle = 'rgba(13,12,22,.85)';
  x.lineJoin = 'round';
  x.strokeText(s, px, py);
  x.fillStyle = color;
  x.fillText(s, px, py);
};
const send = (g: Game, i: number, ui: Interface) => {
  const ok = g.e.voyage(i),
    c = g.e.colony;
  g.sound.play(ok ? 'launch' : 'no');
  if (!ok) {
    const s = g.missing(g.cost(12, i));
    g.ui.toast(
      s ? `Not enough ${s}.` : [...c.ship_to].filter(Boolean).length >= c.ships ? 'Every ship is out.' : 'Not yet.',
      'bad',
    );
  }
  ui.redraw();
};
export const CHART: Panel = {
  id: 'stars',
  name: 'Stars',
  icon: 'stars',
  when: (g) => g.has('stars'),
  badge: (g) => {
    const c = g.e.colony;
    let n = 0;
    for (const s of c.star) if (s === 2) n++;
    if (n) return n;
    if ([...c.ship_to].filter(Boolean).length >= c.ships) return 0;
    return near(g).some((i) => g.can(g.cost(12, i))) ? 1 : 0;
  },
  draw(g, el, live, ui) {
    const c = g.e.colony,
      cv = h<HTMLCanvasElement>('canvas.chart', {
        width: 720,
        height: 720,
        role: 'img',
        'aria-label': 'Star chart. The stars you can reach are listed below it.',
      });
    watch(live, ui, () => [c.ships, ...c.star].join());
    el.append(cv);
    live.on(() => drawChart(g, cv));
    cv.onclick = (ev) => {
      const r = cv.getBoundingClientRect(),
        x = ((ev.clientX - r.left) / r.width) * 720,
        y = ((ev.clientY - r.top) / r.height) * 720;
      let best = 46;
      chosen = -1;
      for (const i of STARS.keys()) {
        const [px, py] = place(i, 720),
          d = Math.hypot(px - x, py - y);
        if (d < best) {
          best = d;
          chosen = i;
        }
      }
      ui.redraw();
    };
    el.append(
      h(
        'p.lead',
        null,
        `${c.lit} of ${STARS.length - 1} stars lit, ${c.skies} of ${SKIES.length} constellations. `,
        live.text(h('span.dim'), () => {
          const out = [...c.ship_to].filter(Boolean).length;
          return `${c.ships - out} of ${c.ships} ship${c.ships > 1 ? 's' : ''} at home.`;
        }),
      ),
    );
    // Whoever is waiting comes first.
    for (const i of STARS.keys())
      if (c.star[i] === 2) {
        const m = MEETINGS[c.star_meet[i]];
        el.append(
          h(
            'article.card.flat.meet',
            null,
            h('small', null, `At ${STARS[i].name}`),
            h('h3', null, m.name),
            h('p', null, m.text),
            m.choices.map((q, w) =>
              h(
                'button.choice',
                {
                  onclick: () => {
                    g.sound.play(g.e.answer(i, w) ? 'big' : 'no');
                    if (chosen === i) chosen = -1;
                    ui.redraw();
                  },
                },
                h('b', null, q.label),
                h('span', null, effect(q.gives)),
              ),
            ),
            h('p.dim', null, 'You only answer once.'),
          ),
        );
      }
    for (let s = 0; s < K.SHIPS; s++) {
      if (!c.ship_to[s]) continue;
      el.append(
        h(
          'article.card.flat',
          null,
          h(
            'h3',
            null,
            icon('stars', 16),
            `On the way to ${STARS[c.ship_to[s]].name}`,
            live.text(h('b.n'), () => (c.ship_to[s] ? clock(c.ship_left[s], true) : '')),
          ),
          meter(live, () => 1 - c.ship_left[s] / Math.max(1, c.ship_all[s])),
        ),
      );
    }
    const row = (i: number, on = false) => {
      const q = STARS[i],
        sun = SUNS[c.star_kind[i]],
        s = c.star[i],
        k = STARS.filter((o, j) => o.sky === q.sky && c.star[j] >= 3).length;
      return h(
        'article.card.flat.star' + (on ? '.on' : ''),
        null,
        h('h3', null, h('i.dot', { style: `--c:${i ? sun.color : '#ff7a1f'}` }), q.name, h('b.n', null, i ? sun.name : 'Us')),
        h('p.dim', null, `${SKIES[q.sky].name}, ${k} of 8 lit`),
        i ? h('p.facts', null, effect(sun.gives)) : h('p', null, 'Where the scrap is.'),
        s >= 3 && i
          ? h(
              'p.facts',
              null,
              `${MEETINGS[c.star_meet[i]].name}: “${MEETINGS[c.star_meet[i]].choices[s - 3].label}” `,
              effect(MEETINGS[c.star_meet[i]].choices[s - 3].gives),
            )
          : null,
        s
          ? null
          : g.e.open(3, i)
            ? h(
                'div.row',
                null,
                cost(g, live, () => g.cost(12, i)),
                h('span.gap'),
                h('span.dim', null, clock(val(g.e.ask(14, i)), true)),
                h('button.buy', { 'aria-label': `Sail to ${q.name}`, onclick: () => send(g, i, ui) }, 'Sail'),
              )
            : h('p.dim', null, 'Light a star next to it first.'),
      );
    };
    if (chosen >= 0 && c.star[chosen] !== 1 && c.star[chosen] !== 2) el.append(row(chosen, true));
    const list = near(g)
      .filter((i) => i !== chosen)
      .sort((a, b) => log10(g.e.ask(12, a)) - log10(g.e.ask(12, b)));
    if (list.length) el.append(h('h4', null, 'Within reach'), ...list.map((i) => row(i)));
    el.append(h('h4', null, 'Constellations'));
    SKIES.forEach((q, k) => {
      const n = STARS.filter((o, j) => o.sky === k && c.star[j] >= 3).length;
      el.append(
        h(
          'article.card.flat' + (n > 7 ? '.on' : ''),
          null,
          h('h3', null, q.name, h('b.n', null, n > 7 ? 'Lit' : `${n} / 8`)),
          h('p.dim', null, q.note),
          h('p.facts', null, effect(q.gives), n > 7 ? null : h('em', null, ' when all eight are lit')),
          meter(live, () => n / 8),
        ),
      );
    });
  },
};
