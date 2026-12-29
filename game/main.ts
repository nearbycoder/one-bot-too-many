import './ui/style.css';
import { PRESETS } from '../host/gpu.ts';
import { ERAS, MODES } from './content.ts';
import { Game, type Away } from './game.ts';
import { Controls } from './input.ts';
import { cards, erase, SLOTS, type Card } from './save.ts';
import { clock } from './text.ts';
import { h, icon } from './ui/dom.ts';
import { Interface } from './ui/ui.ts';
import { World } from './world.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const bar = h('div.bar'),
  what = h('p.dim', null, 'Waking the engine'),
  cover = h('div.load', null, h('b', null, 'One Bot Too Many'), bar, what);
document.body.append(cover);
const fail = (title: string, text: string) => {
  cover.replaceChildren(h('b', null, title), h('p', null, text), h('p', null, h('a', { href: '../' }, 'Back to the site')));
};
async function boot() {
  const set = Game.loadSettings();
  let w: World;
  try {
    w = await World.open(canvas, PRESETS[Game.pickQuality(set)], (n, t) => {
      bar.style.setProperty('--v', String(n));
      what.textContent = t;
    });
  } catch (x) {
    const m = (x as Error).message;
    if (m === 'no-webgpu' || m === 'no-adapter')
      fail(
        'Your browser has no WebGPU',
        'The game draws with WebGPU. Use a current Chrome, Edge or Safari 26, or Firefox on Windows or Apple silicon, with graphics acceleration switched on.',
      );
    else fail('It did not start', m);
    console.error(x);
    return;
  }
  w.r.device.onuncapturederror = (e) => console.error('GPU', e.error.message);
  w.r.onlost = () => {
    fail('The graphics card went away', 'Your last save is safe. Reload to carry on.');
    cover.classList.remove('gone');
    game.save();
  };
  const pad = new Controls(canvas),
    game = new Game(w, pad, set),
    ui = new Interface(game);
  Object.assign(window, { world: w, game });
  // The yard behind the title.
  w.e.begin(11);
  w.fresh();
  w.cam.focus = [0, 2, 8];
  w.settle(120);
  w.hourFix = 17.3;
  document.documentElement.classList.add('bare');
  const list = await cards();
  let last = performance.now(),
    hiddenAt = 0,
    titled = true,
    spin = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.0005, (now - last) / 1000));
    last = now;
    if (titled) {
      pad.poll(dt);
      for (const m of pad.menuHit.splice(0)) titleMenu(m);
      pad.look();
      spin += dt;
      const a = 0.62 + Math.sin(spin * 0.05) * 0.3,
        r = 15;
      w.e.step(dt);
      w.e.chart();
      w.cam.drive = { eye: [Math.sin(a) * r - 2, 3.2, 15 + Math.cos(a) * r], at: [-4.5, 3.1, 12], fov: 0.95 };
      w.cam.focus = [0, 1, 15];
      w.cam.dist = 15;
      w.cam.step(w.e, [0, 1, 15], { x: 0, z: 0, fast: false }, dt);
      w.draw(dt);
      game.sound.frame();
      return;
    }
    game.tick(dt, now);
    ui.sync(dt);
  };
  const go = (away: Away | null) => {
    titled = false;
    w.cam.drive = null;
    w.cam.fov = 1.05;
    w.hourFix = -1;
    document.documentElement.classList.remove('bare');
    title.classList.add('gone');
    setTimeout(() => title.remove(), 600);
    game.sound.start();
    ui.refresh();
    if (away) ui.report(away);
    canvas.focus();
  };
  const title = h('main.title');
  const front = () =>
    title.replaceChildren(
      h('h1', null, 'One Bot ', h('em', null, 'Too Many')),
      h(
        'p.sub',
        null,
        'You are one small robot in a very large scrapyard. You can build another one. That is the whole problem.',
      ),
      h('div.slots', null, ...slots()),
    );
  const slots = () => {
    const used = list
        .map((c, i) => [c, i] as const)
        .filter(([c]) => c)
        .sort((a, b) => b[0]!.at - a[0]!.at),
      free = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !list[i]);
    return [
      ...used.map(([c, i]) => slot(c!, i)),
      ...free
        .slice(0, 1)
        .map((i) =>
          h(
            'div.slot',
            null,
            h(
              'div.grow1',
              null,
              h('b', null, used.length ? 'Another yard' : 'A new yard'),
              h(
                'span',
                null,
                used.length ? `${free.length} of ${SLOTS} slots free` : 'Nothing to install. Saves stay in this browser.',
              ),
            ),
            h('button.buy', { autofocus: true, onclick: () => fresh(i) }, used.length ? 'New' : 'Play'),
          ),
        ),
    ];
  };
  const slot = (c: Card, i: number) => {
    let sure = false;
    const bin = h(
      'button.round',
      {
        'aria-label': 'Delete ' + c.name,
        onclick: async () => {
          if (!sure) {
            sure = true;
            bin.classList.add('short');
            bin.replaceChildren('?');
            bin.title = 'Press again to delete for good';
            return;
          }
          await erase(i);
          list[i] = null;
          front();
        },
      },
      icon('x', 16),
    );
    return h(
      'div.slot',
      null,
      h(
        'div.grow1',
        null,
        h('b', null, c.name),
        h(
          'span',
          null,
          `${c.pop} ${c.pop === '1' ? 'robot' : 'robots'}, ${ERAS[c.era].name} Era, ${clock(c.played, true)} played`,
        ),
      ),
      bin,
      h(
        'button.buy',
        {
          onclick: async (e: any) => {
            game.sound.start();
            e.target.disabled = true;
            try {
              go(await game.load(i));
            } catch (x) {
              e.target.disabled = false;
              e.target.textContent = 'Failed';
              ui.toast((x as Error).message, 'bad');
              title.append(h('p.short', null, (x as Error).message));
            }
          },
        },
        'Continue',
      ),
    );
  };
  const fresh = (i: number) => {
    game.sound.start();
    if (!list.some(Boolean)) return begin(i, 'First yard', 0, (Math.random() * 1e9) >>> 0);
    let mode = 0;
    const name = h<HTMLInputElement>('input', {
        type: 'text',
        value: ['First yard', 'Second yard', 'Third yard'][i],
        maxLength: 24,
      }),
      seed = h<HTMLInputElement>('input', { type: 'text', placeholder: 'Any word or number', maxLength: 24 }),
      box = h(
        'div.modes',
        null,
        MODES.map((m, k) =>
          h(
            'button',
            {
              'aria-pressed': String(!k),
              onclick: (e: any) => {
                mode = k;
                for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
              },
            },
            h('b', null, m.name),
            h('span', null, m.note),
          ),
        ),
      );
    title.replaceChildren(
      h('h2', { style: 'font:800 44px/1 var(--big);margin-bottom:16px' }, 'A new yard'),
      h('label', null, 'Name', name),
      h('label', null, 'Seed', seed),
      box,
      h(
        'div.row',
        null,
        h('button.ghost', { onclick: front }, 'Back'),
        h('button.buy', { onclick: () => begin(i, name.value.trim() || 'Yard', mode, toSeed(seed.value)) }, 'Wake up'),
      ),
    );
  };
  const begin = (i: number, name: string, mode: number, seed: number) => {
    game.fresh(i, name, mode, seed);
    go(null);
    game.save();
  };
  const titleMenu = (m: string) => {
    const all = [...title.querySelectorAll<HTMLElement>('button,input')],
      at = all.indexOf(document.activeElement as HTMLElement);
    if (m === 'ok') {
      (document.activeElement as HTMLElement)?.click?.();
      return;
    }
    if (m === 'down' || m === 'right') all[(at + 1) % all.length]?.focus();
    if (m === 'up' || m === 'left') all[(at - 1 + all.length) % all.length]?.focus();
  };
  pad.busy = () => titled || ui.busy();
  // Coming back to the tab after a while counts as time worked.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      if (game.running && !titled) game.save();
      if (game.sound.c?.state === 'running') game.sound.c.suspend();
    } else {
      game.sound.c?.resume();
      last = performance.now();
      if (hiddenAt && !titled && game.running && !game.paused) {
        const s = (Date.now() - hiddenAt) / 1000;
        const r = game.away(s, s < 3600);
        if (r && s > 300) ui.report(r);
      }
      hiddenAt = 0;
    }
  });
  addEventListener('pagehide', () => {
    if (!titled) game.save();
  });
  document.body.append(title);
  front();
  cover.classList.add('gone');
  setTimeout(() => cover.remove(), 700);
  requestAnimationFrame(loop);
  (window as any).ready = true;
}
const toSeed = (s: string) => {
  if (!s.trim()) return (Math.random() * 1e9) >>> 0;
  if (/^\d+$/.test(s.trim())) return Number(s) >>> 0;
  let n = 2166136261;
  for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
};
boot();
