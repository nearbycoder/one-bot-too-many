// One entry per drawer. draw() builds it once; the Live list keeps it current.
import { ge, log10, val, type N } from '../../host/engine.ts';
import { B, K, R, T } from '../../host/abi.ts';
import { clamp } from '../../host/math.ts';
import {
  AWARDS,
  BUILDINGS,
  ERAS,
  FACTIONS,
  LOGS,
  MARKS,
  MEGAS,
  PARTS,
  PERKS,
  RESOURCES,
  ROLES,
  STAMPS,
  STATS,
  STAT_NAMES,
  TECHS,
  type Bag,
  type Building,
} from '../content.ts';
import { BIOMES, big, enough, share, sum, type Game } from '../game.ts';
import { who } from '../meta.ts';
import { clock, fmt, pct, picture, rate } from '../text.ts';
import { effect, meter, thumb, type Panel } from './bits.ts';
import { gem, h, icon, type Kid, type Live } from './dom.ts';
import { cost, net, type Interface } from './ui.ts';
import { drawMap } from './map.ts';
import { ORBIT, CHART } from './sky.ts';

const buyable = (g: Game, i: number) => BUILDINGS[i].era <= g.e.colony.era;
const makes = (b: Building) => {
  const q = (o: Bag | undefined) =>
    Object.entries(o ?? {}).map(([k, v]) => {
      const r = RESOURCES[(R as any)[k]];
      return h('span.io', { title: r.name }, gem(r.id, r.color, 12), fmt(v));
    });
  return b.rate
    ? h(
        'span.recipe',
        null,
        q(b.use),
        Object.keys(b.use ?? {}).length ? (Object.keys(b.make ?? {}).length ? ' → ' : ' burned') : null,
        q(b.make),
        h('em', null, ` ${b.rate}/s`),
      )
    : null;
};
const GIVES: Record<string, (v: number) => string> = {
  storage: (v) => `+${v} storage`,
  signal: (v) => `+${v} robots of signal`,
  fab: (v) => `Builds ${v} robots/s`,
  build: (v) => `Builders ×${1 + v}`,
  belt: (v) => `+${v} moved/s`,
  battery: () => 'Smooths out power',
  terra: () => 'Speeds terraforming',
  colony: () => 'Runs colonies',
  gravity: () => 'Lighter construction',
  courier: () => 'Faster couriers',
  morale: (v) => `+${v} morale`,
  station: () => 'Stronger stations',
};
/** What a discovery is waiting for, when it is not waiting for Data. */
const GATES: Record<string, (now: number, need: number) => string> = {
  worlds: (n, m) => `Colonies: ${n} of ${m}`,
  strength: (n, m) => `Ring strength: ${n} of ${m}`,
  stages: (n, m) => `Great Works stages: ${n} of ${m}`,
  lit: (n, m) => `Stars lit: ${n} of ${m}`,
  skies: (n, m) => `Constellations: ${n} of ${m}`,
  last: () => 'Reach the last star on the chart',
};
const CATS: [string, string][] = [
  ['all', 'All'],
  ['logistics', 'Logistics'],
  ['extract', 'Extraction'],
  ['process', 'Processing'],
  ['power', 'Power'],
  ['science', 'Science'],
  ['eco', 'Ecology'],
  ['space', 'Space'],
  ['exotic', 'Exotic'],
  ['civic', 'Civic'],
];
let cat = 'all',
  many = 1,
  showDone = false,
  rTab = 'crew',
  jTab = 'log',
  site = -1,
  armed = false,
  planet = 0;
const tabs = (list: [string, string][], at: string, go: (k: string) => void) =>
  h(
    'div.tabs',
    { role: 'tablist' },
    list.map(([k, n]) => h('button', { role: 'tab', 'aria-selected': String(k === at), onclick: () => go(k) }, n)),
  );
const slide = (min: number, max: number, step: number, v: number, on: (v: number) => void, label: string) =>
  h<HTMLInputElement>('input', {
    type: 'range',
    min,
    max,
    step,
    value: String(v),
    'aria-label': label,
    oninput: (e: Event) => on(+(e.target as HTMLInputElement).value),
  });

export const PANELS: Panel[] = [
  {
    id: 'build',
    name: 'Build',
    icon: 'build',
    when: () => true,
    badge: (g) =>
      BUILDINGS.some(
        (b, i) => i > 0 && buyable(g, i) && !g.meta.seen.includes('b' + b.id) && g.e.colony.built[i] + g.e.colony.queued[i] === 0,
      ),
    draw(g, el, live, ui) {
      const c = g.e.colony,
        t = g.e.town;
      if (g.picked > 0 && g.picked < t.n) {
        const i = g.picked,
          k = t.kind[i],
          b = BUILDINGS[k];
        el.append(
          h(
            'article.card.pick',
            null,
            thumb('b_' + b.id),
            h(
              'div',
              null,
              h('h3', null, b.name),
              h('p', null, b.note),
              live.text(h('p.dim'), () =>
                g.picked !== i || t.kind[i] !== k
                  ? 'Gone.'
                  : t.prog[i] < 1
                    ? `Under construction, ${pct(t.prog[i])}`
                    : b.rate
                      ? `Running at ${pct(c.run[k])}`
                      : b.power > 0
                        ? `Making ${fmt(b.power * val(g.e.at('stat', STATS.indexOf('power'))))} kW`
                        : 'Working',
              ),
              makes(b),
              h(
                'div.row',
                null,
                h(
                  'button.ghost',
                  {
                    onclick: () => {
                      if (g.e.demolish(i)) {
                        g.sound.play('hit');
                        g.w.r.sparks.dust(t.x[i], t.y[i], t.z[i], 20, 1.6);
                      }
                      g.picked = -1;
                      ui.redraw();
                    },
                  },
                  'Take down (half back)',
                ),
                h(
                  'button.ghost',
                  {
                    onclick: () => {
                      g.picked = -1;
                      ui.redraw();
                    },
                  },
                  'Deselect',
                ),
              ),
            ),
          ),
        );
      }
      const cats = CATS.filter(([k]) => k === 'all' || BUILDINGS.some((b, i) => i > 0 && b.cat === k && buyable(g, i)));
      el.append(
        tabs(cats, cat, (k) => {
          cat = k;
          ui.redraw();
        }),
        h(
          'div.row.amount',
          null,
          h('span.dim', null, 'Order'),
          [1, 10, 100].map((n) =>
            h(
              'button.small',
              {
                'aria-pressed': String(many === n),
                onclick: () => {
                  many = n;
                  ui.redraw();
                },
              },
              '×' + n,
            ),
          ),
        ),
      );
      const list = BUILDINGS.map((b, i) => [b, i] as const).filter(
        ([b, i]) => i > 0 && buyable(g, i) && (cat === 'all' || b.cat === cat),
      );
      list.sort((a, b) => b[0].era - a[0].era || a[1] - b[1]);
      for (const [b, i] of list) {
        const fresh = !g.meta.seen.includes('b' + b.id) && c.built[i] + c.queued[i] === 0;
        if (fresh) g.meta.seen.push('b' + b.id);
        const n = h('b.n'),
          row = h(
            'article.card.item' + (fresh ? '.fresh' : ''),
            null,
            thumb('b_' + b.id),
            h(
              'div',
              null,
              h('h3', null, b.name, n),
              h('p', null, b.note),
              h(
                'p.facts',
                null,
                makes(b),
                b.gives ? Object.entries(b.gives).map(([k, v]) => h('span.fx', null, GIVES[k]?.(v) ?? k)) : null,
                b.power
                  ? h('span.fx' + (b.power > 0 ? '' : '.dimmer'), null, `${b.power > 0 ? '+' : '−'}${fmt(Math.abs(b.power))} kW`)
                  : null,
              ),
              h(
                'div.row',
                null,
                cost(g, live, () => g.cost(0, i)),
                h('span.gap'),
                h(
                  'button.icon',
                  {
                    title: 'Choose the spot yourself',
                    'aria-label': `Place ${b.name} yourself`,
                    onclick: () => {
                      g.tool = { kind: 'build', id: i, flip: false, mode: 0, size: 0, count: 0 };
                      if (innerWidth < 760) ui.close();
                    },
                  },
                  icon('pin', 17),
                ),
                h('button.buy', { onclick: () => g.build(i, many) }, 'Build'),
              ),
            ),
          );
        live.text(n, () => {
          const q = c.queued[i];
          return c.built[i] || q ? `${fmt(c.built[i], true)}${q ? ` +${q}` : ''}` : '';
        });
        live.cls(row, 'no', () => !g.can(g.cost(0, i)));
        el.append(row);
      }
      if (g.has('terrain'))
        el.append(
          h('h4', null, 'Ground'),
          h(
            'article.card',
            null,
            h('p', null, 'Dig pits, raise hills, level a plot. Dug earth holds a little scrap.'),
            h(
              'button.buy',
              {
                onclick: () => {
                  g.tool = { kind: 'dig', id: 0, flip: false, mode: 0, size: 8, count: 0 };
                  ui.close();
                },
              },
              icon('dig', 17),
              'Terrain tool',
            ),
          ),
        );
      if (g.has('designer')) {
        el.append(h('h4', null, 'District stamps'));
        const all = [
          ...STAMPS.map((s) => ({ name: s.name, list: s.list.map((k) => (B as any)[k] as number), own: false })),
          ...g.meta.stamps.map((s) => ({ ...s, own: true })),
        ];
        for (const s of all) {
          if (s.list.some((k) => !buyable(g, k))) continue;
          const count = new Map<number, number>();
          s.list.forEach((k) => count.set(k, (count.get(k) ?? 0) + 1));
          el.append(
            h(
              'article.card.flat',
              null,
              h('h3', null, s.name),
              h('p.dim', null, [...count].map(([k, n]) => (n > 1 ? n + ' × ' : '') + BUILDINGS[k].name).join(', ')),
              h(
                'div.row',
                null,
                h('span.gap'),
                s.own
                  ? h(
                      'button.ghost',
                      {
                        onclick: () => {
                          g.meta.stamps = g.meta.stamps.filter((q) => q.name !== s.name);
                          ui.redraw();
                        },
                      },
                      'Forget',
                    )
                  : null,
                h(
                  'button.buy',
                  {
                    onclick: () => {
                      let n = 0;
                      for (const k of s.list) if (g.e.build(k) !== -2) n++;
                      g.sound.play(n ? 'place' : 'no');
                      g.ui.toast(
                        n === s.list.length
                          ? `${s.name}: all ${n} ordered.`
                          : `${s.name}: ${n} of ${s.list.length} ordered. The rest cost too much.`,
                        n ? 'good' : 'bad',
                      );
                    },
                  },
                  'Stamp',
                ),
              ),
            ),
          );
        }
        if (g.meta.recent.length > 2)
          el.append(
            h(
              'button.ghost.wide',
              {
                onclick: () => {
                  g.meta.stamps.push({ name: `My stamp ${g.meta.stamps.length + 1}`, list: g.meta.recent.slice(-8) });
                  ui.redraw();
                },
              },
              `Save my last ${Math.min(8, g.meta.recent.length)} orders as a stamp`,
            ),
          );
      }
    },
  },
  {
    id: 'research',
    name: 'Research',
    icon: 'research',
    when: () => true,
    badge: (g) => {
      let n = 0;
      TECHS.forEach((t, i) => {
        if (t.ranks === 1 && g.e.open(1, i) && g.can(g.cost(1, i))) n++;
      });
      return n;
    },
    draw(g, el, live, ui) {
      const c = g.e.colony,
        open = TECHS.map((t, i) => [t, i] as const).filter(([, i]) => g.e.open(1, i));
      const key = () => TECHS.map((_, i) => +g.e.open(1, i)).join('');
      let was = key();
      live.on(() => {
        const k = key();
        if (k !== was) {
          was = k;
          queueMicrotask(() => ui.redraw());
        }
      });
      if (c.era >= 1)
        el.append(
          h(
            'p.lead',
            null,
            gem('data', '#c8b6ff', 15),
            live.text(h('b'), () => ' ' + fmt(g.e.at('stock', R.data), true)),
            live.text(h('span.dim'), () => ` Data, ${rate(val(g.e.at('gain', R.data))) || '+0/s'}. From Labs and Researchers.`),
          ),
        );
      const row = (t: (typeof TECHS)[0], i: number) => {
        const r = h(
          'article.card.tech' + (t.ranks === 1 ? '.one' : ''),
          null,
          h(
            'div',
            null,
            h('h3', null, t.name, t.ranks > 1 ? live.text(h('b.n'), () => `${c.rank[i]} / ${t.ranks}`) : null),
            h('p', null, t.note),
            t.ranks > 1 ? h('p.facts', null, effect(t.gives), h('em', null, ' per rank')) : null,
            h(
              'div.row',
              null,
              cost(g, live, () => g.cost(1, i)),
              h('span.gap'),
              live.text(h('span.dim'), () => {
                const w = wait(g, g.cost(1, i));
                return w ? 'in ' + w : '';
              }),
              h('button.buy', { onclick: () => g.learn(i) }, t.ranks === 1 ? 'Discover' : 'Improve'),
            ),
          ),
        );
        live.cls(r, 'no', () => !g.can(g.cost(1, i)));
        return r;
      };
      const ones = open.filter(([t]) => t.ranks === 1),
        many_ = open.filter(([t]) => t.ranks > 1).sort((a, b) => b[0].era - a[0].era || a[1] - b[1]);
      if (ones.length) el.append(h('h4', null, 'Discoveries'), ...ones.map(([t, i]) => row(t, i)));
      // A closed door with only a gate left on it comes before the ones three rooms away.
      const missing = (t: (typeof TECHS)[0]) => t.req.filter((q) => c.rank[(T as any)[q]] < 1);
      const shut = TECHS.map((t, i) => [t, i] as const).filter(
        ([t, i]) => !g.e.open(1, i) && c.rank[i] === 0 && t.era <= c.era + 1 && t.ranks === 1,
      );
      const gated = shut.filter(([t]) => t.gate && !missing(t).length),
        far = shut.filter(([t]) => missing(t).length).slice(0, 5);
      if (gated.length)
        el.append(
          h('h4', null, 'Something to do first'),
          ...gated.map(([t, i]) => {
            const now = () => val(g.e.ask(13, i));
            return h(
              'article.card.far',
              null,
              h('h3', null, icon('lock', 15), t.name),
              h('p.dim', null, t.note),
              live.text(h('p.facts'), () => GATES[t.gate![0]](Math.floor(now()), t.gate![1])),
              meter(live, () => now() / t.gate![1]),
            );
          }),
        );
      if (many_.length) el.append(h('h4', null, 'Improvements'), ...many_.map(([t, i]) => row(t, i)));
      if (far.length)
        el.append(
          h('h4', null, 'Further off'),
          ...far.map(([t]) =>
            h(
              'article.card.far',
              null,
              h('h3', null, icon('lock', 15), t.name),
              h(
                'p.dim',
                null,
                'Needs ' +
                  missing(t)
                    .map((q) => TECHS[(T as any)[q]].name)
                    .join(' and '),
              ),
            ),
          ),
        );
      const done = TECHS.filter((t, i) => c.rank[i] >= t.ranks);
      if (done.length)
        el.append(
          h(
            'button.ghost.wide',
            {
              onclick: () => {
                showDone = !showDone;
                ui.redraw();
              },
            },
            showDone ? 'Hide finished research' : `${done.length} finished`,
          ),
        );
      if (showDone)
        el.append(
          ...done.map((t) => h('article.card.flat', null, h('h3', null, icon('check', 15), t.name), h('p.dim', null, t.note))),
        );
    },
  },
  {
    id: 'robots',
    name: 'Robots',
    icon: 'robots',
    when: () => true,
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony,
        s = e.swarm;
      if (g.bot >= 0 && g.bot < s.n) {
        const i = g.bot,
          q = who(i, c.seed, g.meta),
          role = ROLES[s.role[i]],
          name = h<HTMLInputElement>('input.name', {
            value: q.name,
            maxLength: 24,
            'aria-label': 'Robot name',
            onchange: () => {
              const v = name.value.trim();
              if (v) {
                g.meta.named[i] = v;
                g.say(i, `${v}? I love it.`);
              }
            },
          });
        el.append(
          h(
            'article.card.bot',
            { style: `--c:${role.color}` },
            thumb(
              'f_' +
                [
                  'scavenger',
                  'miner',
                  'hauler',
                  'builder',
                  'fabricator',
                  'engineer',
                  'researcher',
                  'scout',
                  'gardener',
                  'constructor',
                  'quantum',
                ][s.role[i]],
            ),
            h(
              'div',
              null,
              name,
              h('p', null, `${role.name.replace(/s$/, '')}. ${q.serial}. ${q.name} ${q.trait}.`),
              live.text(h('p.dim'), () =>
                i < s.n
                  ? ([
                      'Thinking.',
                      'On the way.',
                      'Working.',
                      'Unloading.',
                      'Walking home.',
                      'Flying out.',
                      'Flying back.',
                      'Being born.',
                      'Being you.',
                    ][s.state[i]] ?? '')
                  : 'Gone.',
              ),
              h(
                'div.row',
                null,
                h('button.ghost', { onclick: () => g.boop(i) }, 'Boop'),
                g.has('possess')
                  ? h(
                      'button.buy',
                      {
                        onclick: () => {
                          g.possess(i);
                          ui.redraw();
                        },
                      },
                      icon('eye', 17),
                      'Become',
                    )
                  : null,
                h(
                  'button.ghost',
                  {
                    onclick: () => {
                      g.bot = -1;
                      ui.redraw();
                    },
                  },
                  'Leave',
                ),
              ),
            ),
          ),
        );
      }
      if (g.possessed >= 0)
        el.append(
          h(
            'button.buy.wide',
            {
              onclick: () => {
                g.release();
                ui.redraw();
              },
            },
            'Return to your own body',
          ),
        );
      if (g.has('designer'))
        el.append(
          tabs(
            [
              ['crew', 'Jobs'],
              ['design', 'Designer'],
              ['paint', 'Paint shop'],
            ],
            rTab,
            (k) => {
              rTab = k;
              ui.redraw();
            },
          ),
        );
      else rTab = 'crew';
      if (rTab === 'crew') {
        el.append(
          h(
            'div.big',
            null,
            live.text(h('b'), () => fmt(g.robots(), true)),
            live.text(h('span'), () => picture(g.log)),
          ),
          h(
            'div.pair',
            null,
            h(
              'div',
              null,
              h('small', null, 'Signal'),
              live.text(h('b'), () => fmt(e.num('cap'), true)),
            ),
            h(
              'div',
              null,
              h('small', null, 'Built per second'),
              live.text(h('b'), () => fmt(e.num('births'))),
            ),
            h(
              'div',
              null,
              h('small', null, 'Morale'),
              live.text(h('b'), () => pct(c.morale)),
            ),
          ),
        );
        el.append(
          h('h4', null, 'Jobs'),
          h('p.dim', null, 'Slide to change how robots divide the work. New and idle robots switch first.'),
        );
        const total = () => ROLES.reduce((a, _, i) => a + (e.open(2, i) ? c.share[i] : 0), 0);
        ROLES.forEach((r, i) => {
          if (!e.open(2, i)) return;
          const inp = slide(
            0,
            60,
            1,
            Math.round(c.share[i]),
            (v) => {
              c.share[i] = v;
              c.dirty = 1;
            },
            r.name,
          );
          live.on(() => {
            if (document.activeElement !== inp && Math.abs(+inp.value - c.share[i]) >= 1)
              inp.value = String(Math.round(c.share[i]));
          });
          el.append(
            h(
              'div.job',
              { style: `--c:${r.color}`, title: r.note },
              h('span.dot'),
              h('b', null, r.name),
              live.text(h('span.dim'), () => `${fmt(e.at('crew', i), true)} · ${pct(c.share[i] / Math.max(1, total()))}`),
              inp,
              h('p.dim', null, r.note),
            ),
          );
        });
        el.append(
          h('h4', null, 'Growth'),
          h(
            'div.job',
            null,
            h('b', null, 'Share of parts spent on new robots'),
            live.text(h('span.dim'), () =>
              c.breed <= 0 ? 'Paused' : c.breed < 0.06 ? 'Careful' : c.breed < 0.2 ? 'Steady' : 'All of it',
            ),
            slide(
              0,
              40,
              1,
              Math.round(c.breed * 100),
              (v) => {
                c.breed = v / 100;
              },
              'Growth',
            ),
            h('p.dim', null, 'Lower it to save up for something expensive.'),
          ),
        );
      } else if (rTab === 'design') {
        const p = g.meta.pattern;
        el.append(h('p', null, 'One pattern, every robot. Each part gives something and takes something.'));
        PARTS.forEach((slot, k) => {
          el.append(
            h('h4', null, slot.slot),
            h(
              'div.parts',
              null,
              slot.list.map((q, n) => {
                const lock = q.era > c.era;
                return h(
                  'button.part',
                  {
                    'aria-pressed': String(p.parts[k] === n),
                    disabled: lock,
                    onclick: () => {
                      p.parts[k] = n;
                      g.applyPattern(p);
                      g.sound.play('place');
                      ui.redraw();
                    },
                  },
                  h('b', null, q.name),
                  h('span', null, lock ? `${ERAS[q.era].name} Era` : q.note),
                  lock ? null : effect(q.gives),
                );
              }),
            ),
          );
        });
        const name = h<HTMLInputElement>('input.name', { value: p.name, maxLength: 24, 'aria-label': 'Pattern name' });
        el.append(
          h('h4', null, 'Patterns'),
          h(
            'div.row',
            null,
            name,
            h(
              'button.buy',
              {
                onclick: () => {
                  p.name = name.value.trim() || 'Pattern';
                  g.meta.patterns = [...g.meta.patterns.filter((q) => q.name !== p.name), structuredClone(p)].slice(-12);
                  ui.redraw();
                },
              },
              'Save',
            ),
          ),
          ...g.meta.patterns.map((q) =>
            h(
              'div.row.line',
              null,
              h('b', null, q.name),
              h('span.gap'),
              h(
                'button.small',
                {
                  onclick: () => {
                    g.applyPattern(structuredClone(q));
                    g.sound.play('place');
                    ui.redraw();
                  },
                },
                'Use',
              ),
              h(
                'button.small',
                {
                  onclick: () => {
                    g.meta.patterns = g.meta.patterns.filter((o) => o !== q);
                    ui.redraw();
                  },
                },
                'Delete',
              ),
            ),
          ),
        );
      } else {
        const p = g.meta.pattern,
          names = ['Bin', 'Digger', 'Cart', 'Girder', 'Welder', 'Gauge', 'Lamp', 'Stilts', 'Planter', 'Crane', 'Prism'];
        el.append(h('p', null, 'Pick a body and a colour for each job. Looks only.'));
        const set = (i: number, body: number | null, col: string | null) => {
          if (body !== null) {
            p.body = ROLES.map((_, k) => p.body[k] ?? k);
            p.body[i] = body;
          }
          if (col) {
            for (let k = p.paint.length; k < 12; k++) p.paint[k] = ROLES[k]?.color ?? '#ff7a1f';
            p.paint[i] = col;
          }
          g.applyPattern(p);
        };
        el.append(
          h(
            'div.job',
            null,
            h('b', null, 'You'),
            h('span.gap'),
            h('input', {
              type: 'color',
              value: p.paint[11] ?? '#ff7a1f',
              'aria-label': 'Your colour',
              oninput: (ev: any) => set(11, null, ev.target.value),
            }),
          ),
        );
        ROLES.forEach((r, i) => {
          if (!e.open(2, i)) return;
          const sel = h<HTMLSelectElement>(
            'select',
            { 'aria-label': r.name + ' body', onchange: () => set(i, +sel.value, null) },
            names.map((n, k) => h('option', { value: String(k), selected: (p.body[i] ?? i) === k }, n)),
          );
          el.append(
            h(
              'div.job.line',
              null,
              h('b', null, r.name),
              h('span.gap'),
              sel,
              h('input', {
                type: 'color',
                value: p.paint[i] ?? r.color,
                'aria-label': r.name + ' colour',
                oninput: (ev: any) => set(i, null, ev.target.value),
              }),
            ),
          );
        });
        el.append(
          h(
            'button.ghost.wide',
            {
              onclick: () => {
                p.body = [];
                p.paint = [];
                g.applyPattern(p);
                ui.redraw();
              },
            },
            'Factory colours',
          ),
        );
      }
    },
  },
  {
    id: 'factory',
    name: 'Numbers',
    icon: 'factory',
    when: (g) => g.log > 0.6 || g.e.colony.era > 0,
    draw(g, el, live) {
      const e = g.e,
        c = e.colony;
      el.append(
        h(
          'div.pair',
          null,
          h(
            'div',
            null,
            h('small', null, 'Power'),
            live.text(h('b'), () => pct(c.grid)),
          ),
          h(
            'div',
            null,
            h('small', null, 'Transport'),
            live.text(h('b'), () => pct(c.flow)),
          ),
          h(
            'div',
            null,
            h('small', null, 'Storage each'),
            live.text(h('b'), () => fmt(e.num('store'), true)),
          ),
        ),
      );
      const cv = h<HTMLCanvasElement>('canvas.graph', { width: 760, height: 300, 'aria-label': 'History' });
      let kind = 1;
      const G: [string, number, string][] = [
        ['Robots', 1, '#ff7a1f'],
        ['Data', 2, '#9ad1ff'],
        ['Power', 3, '#ffd34d'],
        ['Scrap', 4, '#d9a06a'],
      ];
      const pickRow = h(
        'div.tabs',
        null,
        G.map(([n, k]) =>
          h(
            'button',
            {
              'aria-selected': String(k === kind),
              onclick: (ev: any) => {
                kind = k;
                for (const b of pickRow.children) b.setAttribute('aria-selected', String(b === ev.target));
                graph(cv, g.meta.history, kind, G[k - 1][2]);
              },
            },
            n,
          ),
        ),
      );
      let len = -1;
      live.on(() => {
        if (g.meta.history.length !== len) {
          len = g.meta.history.length;
          graph(cv, g.meta.history, kind, G[kind - 1][2]);
        }
      });
      el.append(h('h4', null, 'So far'), pickRow, cv, h('p.dim', null, 'Each line up is ten times more.'));
      el.append(h('h4', null, 'Resources'));
      const tb = h(
        'div.table',
        null,
        h(
          'div.th',
          null,
          h('span', null, ''),
          h('span', null, 'Held'),
          h('span', null, 'Made'),
          h('span', null, 'Used'),
          h('span', null, 'Net'),
        ),
      );
      RESOURCES.forEach((r, i) => {
        if (c.total[i * 2] <= 0) return;
        const netEl = h('span');
        live.text(netEl, () => rate(net(e.at('gain', i), e.at('spend', i))) || '0');
        live.cls(netEl, 'neg', () => net(e.at('gain', i), e.at('spend', i)) < -0.004);
        const row = h(
          'div.tr',
          { title: r.note },
          h('span', null, gem(r.id, r.color, 14), r.name),
          live.text(h('span'), () => fmt(e.at('stock', i), true)),
          live.text(h('span'), () => fmt(e.at('gain', i))),
          live.text(h('span'), () => fmt(e.at('spend', i))),
          netEl,
        );
        if (i !== R.data) live.bar(row, () => share(e.at('stock', i), e.num('store')));
        tb.append(row);
      });
      el.append(tb);
      el.append(h('h4', null, 'Keep in reserve'), h('p.dim', null, 'New robots will not use the last part of these shelves.'));
      const parts = new Set(MARKS.slice(0, c.mark + 1).flatMap((m) => Object.keys(m.cost)));
      for (const k of parts) {
        const i = (R as any)[k];
        el.append(
          h(
            'div.job.line',
            null,
            gem(k, RESOURCES[i].color),
            h('b', null, RESOURCES[i].name),
            live.text(h('span.dim'), () => pct(c.keep[i])),
            slide(
              0,
              90,
              5,
              c.keep[i] * 100,
              (v) => {
                c.keep[i] = v / 100;
              },
              'Reserve of ' + RESOURCES[i].name,
            ),
          ),
        );
      }
      el.append(h('h4', null, 'Machines'));
      BUILDINGS.forEach((b, i) => {
        if (!b.rate || c.built[i] <= 0) return;
        const row = h(
          'div.mach',
          null,
          h('span', null, b.name),
          live.text(h('b'), () => fmt(c.built[i], true)),
          makes(b),
          live.text(h('span.dim'), () => pct(c.run[i])),
        );
        live.bar(row, () => c.run[i]);
        live.cls(row, 'bad', () => c.run[i] < 0.4);
        el.append(row);
      });
      el.append(h('h4', null, 'Power'));
      const pw = BUILDINGS.map((b, i) => [b, i] as const).filter(([b, i]) => b.power > 0 && c.built[i] > 0);
      for (const [b, i] of pw)
        el.append(
          h(
            'div.mach',
            null,
            h('span', null, b.name),
            live.text(h('b'), () => fmt(c.built[i], true)),
            live.text(h('span.dim'), () => '+' + fmt(b.power * c.built[i] * val(e.at('stat', STATS.indexOf('power')))) + ' kW'),
          ),
        );
      el.append(
        h('h4', null, 'Multipliers'),
        h(
          'div.mults',
          null,
          STATS.map((s, i) => {
            const v = () => e.at('stat', i);
            return STAT_NAMES[s] && Math.abs(log10(v())) > 0.001
              ? h(
                  'div',
                  null,
                  h('span', null, STAT_NAMES[s]),
                  live.text(h('b'), () => '×' + fmt(v())),
                )
              : null;
          }),
        ),
      );
      if (g.log > 3)
        el.append(
          h(
            'p.dim',
            null,
            live.text(
              h('span'),
              () =>
                `${e.swarm.n.toLocaleString()} robots are simulated one by one. The rest are counted with the same formula, from the trip times those robots measure.`,
            ),
          ),
        );
    },
  },
  {
    id: 'map',
    name: 'Map',
    icon: 'map',
    when: () => true,
    badge: (g) => (g.e.colony.era >= 3 && g.can(g.cost(10)) ? [...g.e.colony.site].filter((s) => s === 1).length : 0),
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony,
        l = e.land,
        cv = h<HTMLCanvasElement>('canvas.map', { width: 720, height: 720, 'aria-label': 'Map' });
      el.append(cv);
      live.on(() => drawMap(g, cv, site));
      cv.onclick = (ev) => {
        const r = cv.getBoundingClientRect(),
          x = ((ev.clientX - r.left) / r.width - 0.5) * 7200,
          z = ((ev.clientY - r.top) / r.height - 0.5) * 7200;
        let best = 500;
        site = -1;
        for (let i = 0; i < K.SITES; i++)
          if (c.site[i] > 0) {
            const d = Math.hypot(l.site_x[i] - x, l.site_z[i] - z);
            if (d < best) {
              best = d;
              site = i;
            }
          }
        ui.redraw();
      };
      let was = c.found * 100 + c.claimed;
      live.on(() => {
        const k = c.found * 100 + c.claimed;
        if (k !== was) {
          was = k;
          queueMicrotask(() => ui.redraw());
        }
      });
      el.append(
        live.text(
          h('p.lead'),
          () =>
            `You are in the ${BIOMES[e.biome(e.hero.x, e.hero.z)]}. ${c.found} of ${K.SITES} sites found, ${c.claimed} claimed.`,
        ),
      );
      if (g.has('teleport'))
        el.append(
          h(
            'button.ghost.wide',
            {
              onclick: () => {
                g.teleport(-1);
                ui.close();
              },
            },
            icon('home', 17),
            'Step home',
          ),
        );
      if (!c.found)
        el.append(h('p.dim', null, 'Walk past the edge of the scrapyard and look for tall beacons. Scouts will find them too.'));
      const list = Array.from({ length: K.SITES }, (_, i) => i)
        .filter((i) => c.site[i] > 0)
        .sort(
          (a, b) =>
            +(b === site) - +(a === site) ||
            c.site[a] - c.site[b] ||
            Math.hypot(l.site_x[a], l.site_z[a]) - Math.hypot(l.site_x[b], l.site_z[b]),
        );
      for (const i of list) {
        const r = RESOURCES[l.site_res[i]],
          own = c.site[i] >= 2;
        el.append(
          h(
            'article.card.flat' + (i === site ? '.on' : ''),
            null,
            h('h3', null, gem(r.id, r.color), r.name, h('b.n', null, own ? 'Claimed' : '')),
            h('p.dim', null, `${BIOMES[l.site_bio[i]]}, ${(Math.hypot(l.site_x[i], l.site_z[i]) / 1000).toFixed(1)} km out`),
            h(
              'div.row',
              null,
              own ? null : c.era >= 3 ? cost(g, live, () => g.cost(10)) : h('span.dim', null, 'Claim it in the Autonomous Era'),
              h('span.gap'),
              g.has('teleport') && own
                ? h(
                    'button.small',
                    {
                      onclick: () => {
                        g.teleport(i);
                        ui.close();
                      },
                    },
                    'Step there',
                  )
                : null,
              own || c.era < 3
                ? null
                : h(
                    'button.buy',
                    {
                      onclick: () => {
                        if (g.claim(i)) ui.redraw();
                      },
                    },
                    'Claim',
                  ),
            ),
          ),
        );
      }
    },
  },
  {
    id: 'orders',
    name: 'Directives',
    icon: 'orders',
    when: (g) => g.has('directives'),
    draw(g, el, live) {
      const c = g.e.colony;
      el.append(
        h('p', null, 'Say what you want. The settlement pays for it from the shelves, twice a second, also while you are away.'),
      );
      const L: [number, string, string, boolean][] = [
        [0, 'Expand', 'Builds what is short: power, signal, storage, and whatever feeds the emptiest shelf.', true],
        [1, 'Research', 'Buys the cheapest open research.', true],
        [2, 'Balance jobs', 'Moves robots between scavenging, hauling and building.', true],
        [3, 'Claim sites', 'Claims every site the scouts find.', true],
        [4, 'Megastructures', 'Pays for the next stage when it can.', g.has('mega')],
        [5, 'Found colonies', 'Settles the next world when frames allow.', g.has('colonies')],
        [8, 'Keep the ring', 'Fits empty berths and raises the lowest station. Seating is left to you.', g.has('stations')],
        [9, 'Sail on', 'Sends ships to the nearest stars, and always gives the first answer.', g.has('stars')],
        [6, 'Trade', 'Accepts every offer it can pay for.', g.has('factions')],
      ];
      for (const [i, n, t, on] of L) {
        if (!on) continue;
        const b = h(
          'button.switch',
          {
            role: 'switch',
            onclick: () => {
              c.rule[i] = c.rule[i] ? 0 : 1;
              g.sound.play('click');
            },
          },
          h('i'),
        );
        live.on(() => b.setAttribute('aria-checked', String(!!c.rule[i])));
        el.append(h('article.card.flat.rule', null, h('div', null, h('h3', null, n), h('p.dim', null, t)), b));
        b.setAttribute('aria-label', n);
      }
      el.append(live.text(h('p.dim'), () => `${fmt(c.spree, true)} orders given so far.`));
    },
  },
  {
    id: 'works',
    name: 'Great Works',
    icon: 'works',
    when: (g) => g.has('mega'),
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony;
      let was = sum(c.mega_on) + sum(c.mega_stage) * 20;
      live.on(() => {
        const k = sum(c.mega_on) + sum(c.mega_stage) * 20;
        if (k !== was) {
          was = k;
          queueMicrotask(() => ui.redraw());
        }
      });
      el.append(h('p.dim', null, 'They stand in a ring beyond the settlement. Megaconstructors do the work.'));
      MEGAS.forEach((m, i) => {
        if (m.era > c.era) return;
        const all = c.mega_stage[i] >= m.stages,
          on = c.mega_on[i] > 0;
        el.append(
          h(
            'article.card.mega',
            null,
            thumb('m_' + m.id),
            h(
              'div',
              null,
              h('h3', null, m.name, h('b.n', null, `${c.mega_stage[i]} / ${m.stages}`)),
              h('p', null, m.note),
              h('p.facts', null, effect(m.gives), h('em', null, ' per stage')),
              h(
                'div.stages',
                null,
                Array.from({ length: m.stages }, (_, k) => {
                  const s = h('i' + (k < c.mega_stage[i] ? '.done' : ''));
                  if (k === c.mega_stage[i] && on)
                    live.bar(s, () => share([c.mega_work[i * 2], c.mega_work[i * 2 + 1]], e.ask(4, i)));
                  return s;
                }),
              ),
              h(
                'div.row',
                null,
                all
                  ? h('b.good', null, 'Finished')
                  : on
                    ? live.text(h('span.dim'), () => {
                        const w = share([c.mega_work[i * 2], c.mega_work[i * 2 + 1]], e.ask(4, i));
                        return `Building, ${pct(w)}`;
                      })
                    : cost(g, live, () => g.cost(3, i)),
                h('span.gap'),
                h(
                  'button.icon',
                  {
                    title: 'Go and look',
                    'aria-label': 'Go and look at ' + m.name,
                    onclick: () => {
                      const a = i * 2.39996 + 0.6,
                        r = 470 + (i % 3) * 90,
                        cam = g.w.cam;
                      cam.spaceWant = 0;
                      cam.want = 240;
                      cam.pan = [Math.cos(a) * r - e.hero.x, 0, Math.sin(a) * r - e.hero.z];
                      cam.pitch = 0.5;
                    },
                  },
                  icon('eye', 17),
                ),
                all || on
                  ? null
                  : h(
                      'button.buy',
                      {
                        onclick: () => {
                          g.sound.play(e.mega(i) ? 'place' : 'no');
                        },
                      },
                      'Begin stage',
                    ),
              ),
            ),
          ),
        );
      });
    },
  },
  {
    id: 'worlds',
    name: 'Worlds',
    icon: 'worlds',
    when: (g) => g.e.colony.era >= 3 && (g.has('role:gardener') || g.has('colonies')),
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony;
      el.append(
        h('h4', null, 'This world'),
        h(
          'div.pair',
          null,
          h(
            'div',
            null,
            h('small', null, 'Living ground'),
            live.text(h('b'), () => pct(c.green)),
          ),
          h(
            'div',
            null,
            h('small', null, 'Gardeners'),
            live.text(h('b'), () => fmt(e.at('crew', 8), true)),
          ),
        ),
        meter(live, () => c.green, '.green'),
        h('p.dim', null, 'Choose what this world is for. Change it whenever you like.'),
      );
      const D: [string, string][] = [
        ['Both, for now', 'No bonus and no regrets.'],
        ['An industrial world', 'All machines run ×2.5. The green stops spreading.'],
        ['A living world', 'All work rises with the green, up to ×3.'],
      ];
      el.append(
        h(
          'div.parts',
          null,
          D.map(([n, t], i) =>
            h(
              'button.part',
              {
                'aria-pressed': String(c.doctrine === i),
                onclick: () => {
                  c.doctrine = i;
                  c.dirty = 1;
                  ui.redraw();
                },
              },
              h('b', null, n),
              h('span', null, t),
            ),
          ),
        ),
      );
      if (g.w.cam.ceiling > 0)
        el.append(
          h(
            'button.ghost.wide',
            {
              onclick: () => {
                g.w.cam.want = 1500;
                g.w.cam.spaceWant = g.has('colonies') ? 1.9 : 0.4;
              },
            },
            icon('eye', 17),
            g.has('colonies') ? 'See the system' : 'See the planet',
          ),
        );
      if (!g.has('colonies')) return;
      el.append(h('h4', null, 'Colonies'), c.built[B.control] < 1 ? h('p.short', null, 'Build Mission Control first.') : '');
      const N = [
        'Second Breakfast',
        'Mildred',
        'Wet Tuesday',
        'The Attic',
        'Hopscotch',
        'Greater Dent',
        'Lullwater',
        'Ninety Below',
        'Applecart',
        'Penumbra',
        'Last But One',
        'Far Enough',
      ];
      let was = g.worlds();
      live.on(() => {
        if (g.worlds() !== was) {
          was = g.worlds();
          queueMicrotask(() => ui.redraw());
        }
      });
      for (let i = 0; i < K.WORLDS; i++) {
        const has = c.world_pop[i * 2] > 0,
          next = !has && (i === 0 || c.world_pop[(i - 1) * 2] > 0);
        if (!has && !next) {
          el.append(h('p.dim', null, `${K.WORLDS - i} more worlds beyond.`));
          break;
        }
        const pop = (): N => [c.world_pop[i * 2], c.world_pop[i * 2 + 1]];
        el.append(
          h(
            'article.card.flat.world',
            { style: `--h:${(i * 47) % 360}` },
            h('i.orb'),
            h(
              'div',
              null,
              h('h3', null, N[i]),
              has
                ? h(
                    'p',
                    null,
                    live.text(h('b'), () => fmt(pop(), true)),
                    ' robots, sending home ',
                    RESOURCES[c.world_res[i]]?.name.toLowerCase() ?? 'supplies',
                  )
                : h('p.dim', null, 'Nobody there yet.'),
              has
                ? meter(live, () => clamp(log10(pop()) / Math.max(1, log10(e.ask(6, i)))))
                : h(
                    'div.row',
                    null,
                    cost(g, live, () => g.cost(5, i)),
                    h('span.gap'),
                    h(
                      'button.buy',
                      {
                        onclick: () => {
                          const ok = e.world(i);
                          g.sound.play(ok ? 'launch' : 'no');
                          if (ok) {
                            g.ui.banner(N[i], 'A hundred robots and a bent spoon are on their way.', 'era');
                            ui.redraw();
                          }
                        },
                      },
                      'Found',
                    ),
                  ),
            ),
          ),
        );
      }
    },
  },
  ORBIT,
  CHART,
  {
    id: 'people',
    name: 'Neighbours',
    icon: 'people',
    when: (g) => g.has('factions'),
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony;
      FACTIONS.forEach((f, i) => {
        const k = () => [c.deal_give[i], c.deal_get[i], c.deal_pay[i * 2 + 1] > 5000].join();
        let was = k();
        live.on(() => {
          if (k() !== was) {
            was = k();
            queueMicrotask(() => ui.redraw());
          }
        });
        const a = c.deal_give[i],
          b = c.deal_get[i],
          gone = c.deal_pay[i * 2 + 1] > 5000,
          pay = (): N => [c.deal_pay[i * 2], c.deal_pay[i * 2 + 1]],
          win = (): N => [c.deal_win[i * 2], c.deal_win[i * 2 + 1]];
        el.append(
          h(
            'article.card.people',
            { style: `--c:${f.color}` },
            h(
              'h3',
              null,
              f.name,
              live.text(h('b.n'), () => 'Regard ' + Math.floor(c.regard[i])),
            ),
            h('p', null, `“${f.hello}”`),
            h('p.dim', null, `${f.note} Regard raises your ${STAT_NAMES[f.stat].toLowerCase()}.`),
            meter(live, () => c.regard[i] / 40),
            gone
              ? h('p.dim', null, 'They are thinking about what to ask for next.')
              : h(
                  'div.deal',
                  null,
                  h(
                    'span',
                    null,
                    'They want ',
                    gem(RESOURCES[a].id, RESOURCES[a].color),
                    h('b', null, fmt(pay()), ' ', RESOURCES[a].name),
                  ),
                  h(
                    'span',
                    null,
                    'and give ',
                    gem(RESOURCES[b].id, RESOURCES[b].color),
                    h('b', null, fmt(win()), ' ', RESOURCES[b].name),
                  ),
                  h(
                    'div.row',
                    null,
                    live.text(h('span.dim'), () => 'Offer ends in ' + clock(c.deal_left[i])),
                    h('span.gap'),
                    h(
                      'button.buy',
                      {
                        onclick: () => {
                          const ok = e.trade(i);
                          g.sound.play(ok ? 'good' : 'no');
                          if (!ok) g.ui.toast(`Not enough ${RESOURCES[a].name.toLowerCase()}.`, 'bad');
                          ui.redraw();
                        },
                      },
                      'Trade',
                    ),
                  ),
                ),
          ),
        );
      });
    },
  },
  {
    id: 'journal',
    name: 'Journal',
    icon: 'journal',
    when: (g) => g.meta.logs.length > 0,
    badge: (g) => g.meta.unread,
    draw(g, el, _live, ui) {
      const m = g.meta,
        c = g.e.colony;
      m.unread = 0;
      el.append(
        tabs(
          [
            ['log', 'Log'],
            ['time', 'Timeline'],
            ['award', `Awards ${m.awards.length}/${AWARDS.length}`],
          ],
          jTab,
          (k) => {
            jTab = k;
            ui.redraw();
          },
        ),
      );
      if (jTab === 'log') {
        for (const i of [...m.logs].reverse())
          el.append(h('article.log', null, h('h3', null, LOGS[i][0]), h('p', null, LOGS[i][2])));
        el.append(h('p.dim', null, `${m.logs.length} of ${LOGS.length} pieces found.`));
      } else if (jTab === 'time') {
        el.append(
          h('button.ghost.wide', { onclick: () => g.startLapse() }, icon('film', 17), 'Watch the settlement grow'),
          h('p.dim', null, `Playing for ${clock(c.played)}. This run: ${clock(c.time)}.`),
        );
        const rows: [number, Kid][] = Object.entries(m.times).map(([k, t]) => [
          t,
          k[0] === 'p' ? `${fmt([1, +k.slice(1)], true)} robots` : `${ERAS[+k.slice(1)].name} Era`,
        ]);
        for (const [t, n] of m.journal) if (!/Era began/.test(n)) rows.push([t, n]);
        rows.sort((a, b) => b[0] - a[0]);
        for (const [t, n] of rows)
          el.append(h('div.line.row', null, h('b', null, n), h('span.gap'), h('span.dim', null, clock(t))));
      } else {
        if (c.mode === 4) el.append(h('p.dim', null, 'Sandbox runs do not announce awards.'));
        for (const a of AWARDS) {
          const on = m.awards.includes(a.id);
          el.append(
            h(
              'div.award' + (on ? '.on' : ''),
              null,
              icon(on ? 'star' : 'lock', 18),
              h('div', null, h('b', null, a.name), h('span', null, a.note)),
            ),
          );
        }
      }
    },
  },
  {
    id: 'again',
    name: 'Singularity',
    icon: 'again',
    when: (g) => g.has('singularity') || g.e.colony.runs > 0,
    draw(g, el, live, ui) {
      const e = g.e,
        c = e.colony;
      el.append(
        h(
          'div.big',
          null,
          live.text(h('b'), () => fmt(e.num('echoes'), true)),
          h('span', null, 'Echoes. What is left of everyone you have been.'),
        ),
      );
      if (g.has('singularity')) {
        const other = c.perk[10] > 0;
        el.append(
          h(
            'article.card.end',
            null,
            h('h3', null, 'Fold it all into one'),
            h(
              'p',
              null,
              'Every robot, every building, every world becomes one small robot in a quiet yard. It keeps the Echoes.',
            ),
            h(
              'p',
              null,
              'You would take ',
              live.text(h('b'), () => fmt(e.ask(7), true)),
              ' Echoes with you.',
            ),
            other
              ? h(
                  'label.job',
                  null,
                  'Wake up on ',
                  h(
                    'select',
                    {
                      onchange: (ev: any) => {
                        planet = +ev.target.value;
                      },
                    },
                    ['Home', 'A blue world', 'A red world', 'A mossy world', 'A golden world', 'A pale world'].map((n, i) =>
                      h('option', { value: String(i), selected: i === planet }, n),
                    ),
                  ),
                )
              : null,
            h(
              'button.buy.wide' + (armed ? '.hot' : ''),
              {
                onclick: () => {
                  if (!armed) {
                    armed = true;
                    ui.redraw();
                    setTimeout(() => {
                      armed = false;
                    }, 6000);
                    return;
                  }
                  armed = false;
                  finale(g, ui, other ? planet : 0);
                },
              },
              armed ? 'Yes. Begin again.' : 'Begin again',
            ),
          ),
        );
      }
      el.append(h('h4', null, 'Memories'), h('p.dim', null, 'These last for ever.'));
      PERKS.forEach((p, i) => {
        const price = () => Math.ceil(p.cost * p.growth ** c.perk[i]),
          full = () => c.perk[i] >= p.ranks;
        const r = h(
          'article.card.tech',
          null,
          h(
            'div',
            null,
            h(
              'h3',
              null,
              p.name,
              live.text(h('b.n'), () => (p.ranks > 1 ? `${c.perk[i]} / ${p.ranks}` : full() ? 'Kept' : '')),
            ),
            h('p', null, p.note),
            h(
              'div.row',
              null,
              live.text(h('span.dim'), () => (full() ? '' : `${fmt(price())} Echoes`)),
              h('span.gap'),
              h(
                'button.buy',
                {
                  onclick: () => {
                    const ok = e.perk(i);
                    g.sound.play(ok ? 'learn' : 'no');
                    e.restat();
                    ui.redraw();
                  },
                },
                'Remember',
              ),
            ),
          ),
        );
        live.cls(r, 'no', () => full() || !ge(e.num('echoes'), big(price())));
        el.append(r);
      });
    },
  },
];
function wait(g: Game, c: [number, N][]) {
  let w = 0;
  for (const [r, n] of c) {
    const have = g.e.at('stock', r);
    if (enough(have, n)) continue;
    if (r !== R.data && !enough(g.e.num('store'), n)) return 'never: needs more storage';
    const v = net(g.e.at('gain', r), r === R.data ? [0, 0] : g.e.at('spend', r));
    if (v <= 0) return '';
    w = Math.max(w, (val(n) - val(have)) / v);
  }
  return w > 0 ? clock(w, w > 600) : '';
}
function graph(cv: HTMLCanvasElement, hist: number[][], k: number, color: string) {
  const x = cv.getContext('2d')!,
    W = cv.width,
    H = cv.height,
    L = 74,
    Bm = 34;
  x.clearRect(0, 0, W, H);
  if (hist.length < 2) {
    x.fillStyle = '#a89a86';
    x.font = '500 24px Barlow, sans-serif';
    x.fillText('Give it a minute.', L, H / 2);
    return;
  }
  const t0 = hist[0][0],
    t1 = hist.at(-1)![0],
    top = Math.max(1, Math.ceil(Math.max(...hist.map((r) => r[k])) + 0.05)),
    X = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - 14),
    Y = (v: number) => H - Bm - (Math.max(0, v) / top) * (H - Bm - 14),
    step = Math.max(1, Math.ceil(top / 5));
  x.font = '500 21px "Barlow Condensed", sans-serif';
  x.textAlign = 'right';
  x.lineWidth = 1;
  for (let v = 0; v <= top; v += step) {
    x.strokeStyle = 'rgba(243,233,216,.13)';
    x.beginPath();
    x.moveTo(L, Y(v));
    x.lineTo(W - 14, Y(v));
    x.stroke();
    x.fillStyle = '#a89a86';
    x.fillText(fmt([1, v], true), L - 10, Y(v) + 7);
  }
  x.textAlign = 'left';
  x.fillText(clock(t0), L, H - 6);
  x.textAlign = 'right';
  x.fillText(clock(t1), W - 14, H - 6);
  x.beginPath();
  hist.forEach((r, i) => (i ? x.lineTo(X(r[0]), Y(r[k])) : x.moveTo(X(r[0]), Y(r[k]))));
  x.strokeStyle = color;
  x.lineWidth = 4;
  x.lineJoin = 'round';
  x.stroke();
  x.lineTo(X(t1), Y(0));
  x.lineTo(X(t0), Y(0));
  x.closePath();
  x.globalAlpha = 0.16;
  x.fillStyle = color;
  x.fill();
  x.globalAlpha = 1;
}
/** Out to the galaxy, into the light, and back to the yard. */
function finale(g: Game, ui: Interface, to: number) {
  ui.close();
  g.sound.play('collapse');
  g.paused = true;
  const cam = g.w.cam,
    t0 = performance.now(),
    from = cam.space;
  document.documentElement.classList.add('bare');
  const run = () => {
    const t = (performance.now() - t0) / 1000;
    if (t < 5.5) {
      cam.spaceWant = cam.space = clamp(from + (t / 3) * (3.2 - from), 0, 3.2);
      g.w.fade = [1, 0.96, 0.86, clamp((t - 3) / 2.2)];
      requestAnimationFrame(run);
      return;
    }
    g.collapse(to);
    const t1 = performance.now(),
      back = () => {
        const q = (performance.now() - t1) / 2600;
        g.w.fade = [1, 0.96, 0.86, clamp(1 - q)];
        if (q < 1) requestAnimationFrame(back);
        else {
          document.documentElement.classList.remove('bare');
          ui.banner('One robot', 'In a quiet yard. Again.', 'era');
        }
      };
    back();
  };
  run();
}
