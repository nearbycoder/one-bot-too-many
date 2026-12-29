import { log10 } from '../../host/engine.ts';
import { ERAS, MODES, RESOURCES } from '../content.ts';
import type { Away, Game } from '../game.ts';
import { clock, fmt } from '../text.ts';
import * as save from '../save.ts';
import { gem, h, icon, type Kid } from './dom.ts';
import type { Interface } from './ui.ts';

const sheet = (cls: string, ...kids: Kid[]) =>
  h('div.veil', null, h('div.sheet.' + cls, { role: 'dialog', 'aria-modal': 'true' }, kids));
export const give = (name: string, data: BlobPart, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
export function awayCard(g: Game, ui: Interface, r: Away) {
  const grew = log10(r.pop[1]) - log10(r.pop[0]);
  return sheet(
    'away',
    h('h1', null, 'While you were out'),
    h(
      'p',
      null,
      `You were gone for ${clock(r.seconds)}.${r.counted < r.seconds - 60 ? ` The robots worked for the first ${clock(r.counted)} and then sat down.` : ''}`,
    ),
    h(
      'div.pair',
      null,
      h('div', null, h('small', null, 'Robots'), h('b', null, `${fmt(r.pop[0], true)} → ${fmt(r.pop[1], true)}`)),
      h('div', null, h('small', null, 'Buildings'), h('b', null, '+' + fmt(r.built, true))),
      r.learned ? h('div', null, h('small', null, 'Research'), h('b', null, '+' + r.learned)) : null,
      r.sites ? h('div', null, h('small', null, 'Sites found'), h('b', null, '+' + r.sites)) : null,
    ),
    h(
      'div.got',
      null,
      r.got
        .slice(0, 12)
        .map((q) =>
          h(
            'span',
            null,
            gem(RESOURCES[q.id].id, RESOURCES[q.id].color, 16),
            h('b', null, '+' + fmt(q.n, true)),
            ' ' + RESOURCES[q.id].name,
          ),
        ),
    ),
    h(
      'p.dim',
      null,
      grew < 0.01 && g.has('directives') && !g.e.colony.rule[0]
        ? 'They ran out of room to grow. Switch on the Expand directive and they will build more while you are out.'
        : grew > 1
          ? 'They would like you to know nothing exploded.'
          : 'They saved you a seat.',
    ),
    h('button.buy.wide', { autofocus: true, onclick: () => ui.shut() }, 'Back to work'),
  );
}
export function pauseMenu(g: Game, ui: Interface) {
  const s = g.set,
    line = (n: string, el: HTMLElement, note = '') =>
      h('label.set', null, h('span', null, n, note ? h('small', null, note) : null), el),
    apply = () => g.applySettings();
  const range = (k: 'master' | 'music' | 'effects' | 'look' | 'text', min: number, max: number, step: number) =>
    h('input', {
      type: 'range',
      min,
      max,
      step,
      value: String(s[k]),
      oninput: (e: any) => {
        (s as any)[k] = +e.target.value;
        apply();
      },
    });
  const flip = (k: 'invert' | 'lock' | 'shake' | 'chatter' | 'contrast' | 'motion' | 'trail' | 'tips') => {
    const b = h(
      'button.switch',
      {
        role: 'switch',
        'aria-checked': String(s[k]),
        onclick: () => {
          s[k] = !s[k];
          b.setAttribute('aria-checked', String(s[k]));
          apply();
          ui.refresh();
        },
      },
      h('i'),
    );
    return b;
  };
  const pick = (v: string, list: [string, string][], on: (v: string) => void) =>
    h(
      'select',
      { onchange: (e: any) => on(e.target.value) },
      list.map(([k, n]) => h('option', { value: k, selected: k === v }, n)),
    );
  const code = h<HTMLTextAreaElement>('textarea', { placeholder: 'Paste a save code here', rows: 2, 'aria-label': 'Save code' }),
    file = h<HTMLInputElement>('input', {
      type: 'file',
      accept: '.obot',
      style: 'display:none',
      onchange: async () => {
        const f = file.files?.[0];
        if (f) await take(new Uint8Array(await f.arrayBuffer()));
      },
    });
  const take = async (b: Uint8Array) => {
    try {
      const raw = await save.unpack(b);
      const away = g.adopt(g.slot, raw);
      await g.save();
      ui.shut();
      if (away) ui.report(away);
      ui.toast('Save loaded into this slot.', 'good');
    } catch (x) {
      ui.toast((x as Error).message, 'bad');
    }
  };
  const K: [string, string, string][] = [
    ['Walk', 'W A S D', 'Left stick'],
    ['Look', 'Drag', 'Right stick'],
    ['Zoom', 'Wheel', 'Triggers'],
    ['Run', 'Shift', 'Left stick press'],
    ['Jump, glide, rise', 'Space', 'A'],
    ['Work', 'E', 'X'],
    ['Build a robot', 'R', 'Y'],
    ['Slide, sink', 'C', 'B'],
    ['Grapple', 'Q', 'RB'],
    ['Fly', 'F', 'LB'],
    ['From above', 'V', 'Triggers'],
    ['Panels', '1 – 9', 'D-pad, View'],
    ['Photo mode', 'P', ''],
    ['Hide everything', 'H', ''],
    ['Frame timings', '`', ''],
  ];
  return sheet(
    'pause',
    h(
      'header',
      null,
      h('h1', null, g.meta.name),
      h('button.round', { 'aria-label': 'Close', onclick: () => ui.shut() }, icon('x', 18)),
    ),
    h(
      'div.scroll',
      null,
      h(
        'div.quick',
        null,
        h('button.buy', { onclick: () => ui.shut() }, 'Resume'),
        h('button.ghost', { onclick: () => g.save(true) }, 'Save'),
        h('button.ghost', { onclick: () => ui.photo() }, icon('photo', 17), 'Photo'),
        h(
          'button.ghost',
          {
            onclick: () => {
              ui.shut();
              g.startLapse();
            },
          },
          icon('film', 17),
          'Time-lapse',
        ),
        h(
          'button.ghost',
          {
            onclick: async () => {
              await g.save();
              location.reload();
            },
          },
          'Quit to title',
        ),
      ),
      g.saveError
        ? h('p.short', null, g.saveError)
        : h(
            'p.dim',
            null,
            g.savedAt
              ? `Saved ${clock((Date.now() - g.savedAt) / 1000)} ago. ${MODES[g.e.colony.mode].name} run.`
              : 'Saves every 20 seconds.',
          ),
      h('h4', null, 'Picture'),
      line(
        'Quality',
        pick(
          s.quality,
          [
            ['auto', 'Automatic'],
            ['low', 'Low'],
            ['medium', 'Medium'],
            ['high', 'High'],
            ['ultra', 'Ultra'],
          ],
          (v) => g.quality(v as any),
        ),
      ),
      line(
        'Robots simulated one by one',
        pick(
          String(s.robots),
          [
            ['6000', '6,000'],
            ['20000', '20,000'],
            ['40000', '40,000'],
            ['80000', '80,000'],
            ['131072', '131,072'],
          ],
          (v) => {
            s.robots = +v;
            apply();
          },
        ),
        'The rest of the population is counted, not drawn.',
      ),
      line('Camera shake', flip('shake')),
      line('Particles and motion', flip('motion')),
      line(
        'Full screen',
        h(
          'button.small',
          {
            onclick: () =>
              document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(),
          },
          'Toggle',
        ),
      ),
      h('h4', null, 'Sound'),
      line('Everything', range('master', 0, 1, 0.05)),
      line('Music', range('music', 0, 1, 0.05)),
      line('Effects', range('effects', 0, 1, 0.05)),
      h('h4', null, 'Controls'),
      line('Look speed', range('look', 0.3, 2.5, 0.1)),
      line('Invert look', flip('invert')),
      line('Capture the mouse', flip('lock'), 'Click the world to look without dragging.'),
      line('Camera follows as you walk', flip('trail')),
      h(
        'div.keys',
        null,
        h('div', null, h('span'), h('small', null, 'Keyboard'), h('small', null, 'Gamepad')),
        K.map(([n, a, b]) => h('div', null, h('span', null, n), h('kbd', null, a), h('span.dim', null, b))),
      ),
      h('h4', null, 'Reading'),
      line(
        'Numbers',
        pick(
          s.notation,
          [
            ['short', '1.50M'],
            ['words', '1.50 million'],
            ['sci', '1.50e6'],
            ['eng', '1.50e6, in thousands'],
            ['letters', '1.50aa'],
          ],
          (v) => {
            s.notation = v;
            apply();
          },
        ),
      ),
      line('Text size', range('text', 0.85, 1.4, 0.05)),
      line('Higher contrast', flip('contrast')),
      line('Robot chatter', flip('chatter')),
      line('Next-step card', flip('tips')),
      h('h4', null, 'Your save'),
      h('p.dim', null, 'Saves live in this browser. Export one to keep it safe or to move it.'),
      h(
        'div.quick',
        null,
        h(
          'button.ghost',
          {
            onclick: async () => {
              await g.save();
              const b = await save.rawCopy(g.slot);
              if (b)
                give(
                  `${g.meta.name.replace(/\W+/g, '-').toLowerCase() || 'save'}.obot`,
                  b as BlobPart,
                  'application/octet-stream',
                );
            },
          },
          'Export file',
        ),
        h('button.ghost', { onclick: () => file.click() }, 'Import file'),
        h(
          'button.ghost',
          {
            onclick: async () => {
              await g.save();
              const b = await save.rawCopy(g.slot);
              if (!b) return;
              try {
                await navigator.clipboard.writeText(save.toCode(b));
                ui.toast('Save code copied.', 'good');
              } catch {
                code.value = save.toCode(b);
                code.select();
              }
            },
          },
          'Copy code',
        ),
      ),
      code,
      h(
        'button.ghost',
        {
          onclick: () => {
            try {
              take(save.fromCode(code.value));
            } catch {
              ui.toast('That is not a save code.', 'bad');
            }
          },
        },
        'Load code',
      ),
      file,
    ),
  );
}
export function photoBar(g: Game, ui: Interface) {
  const w = g.w;
  w.hourFix = w.hour;
  const r = (n: string, min: number, max: number, step: number, v: number, on: (v: number) => void) =>
    h(
      'label',
      null,
      h('span', null, n),
      h('input', { type: 'range', min, max, step, value: String(v), oninput: (e: any) => on(+e.target.value) }),
    );
  const snap = async (card: boolean) => {
    const cv = w.r.canvas;
    w.draw(0);
    const shot = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
    g.sound.play('shutter');
    if (!shot) return;
    g.meta.photos++;
    if (!card) return give('one-bot-too-many.png', shot, 'image/png');
    const im = await createImageBitmap(shot),
      W = 1600,
      H = 900,
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!,
      k = Math.max(W / im.width, H / im.height);
    x.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
    const q = x.createLinearGradient(0, H * 0.52, 0, H);
    q.addColorStop(0, 'rgba(20,16,12,0)');
    q.addColorStop(1, 'rgba(20,16,12,.88)');
    x.fillStyle = q;
    x.fillRect(0, H * 0.5, W, H / 2);
    await document.fonts.load('800 90px "Bricolage Grotesque Variable"');
    x.fillStyle = '#fff3e0';
    x.font = '800 104px "Bricolage Grotesque Variable"';
    x.fillText(`${fmt(g.robots(), true)} robots`, 64, H - 118);
    x.font = '600 34px Barlow';
    x.fillStyle = '#ffb27a';
    x.fillText(`${ERAS[g.e.colony.era].name} Era, after ${clock(g.e.colony.played)}`, 68, H - 62);
    x.textAlign = 'right';
    x.fillStyle = '#fff3e0';
    x.font = '800 38px "Bricolage Grotesque Variable"';
    x.fillText('One Bot Too Many', W - 64, H - 62);
    c.toBlob((b) => b && give('one-bot-too-many-card.png', b, 'image/png'), 'image/png');
  };
  return h(
    'div.photobar',
    null,
    r('Time of day', 0, 24, 0.1, w.hour, (v) => {
      w.hourFix = v;
    }),
    r('Light', 0.5, 1.8, 0.02, 1, (v) => {
      w.exposure = v;
    }),
    r('Colour', 0, 1.8, 0.02, 1.06, (v) => {
      w.sat = v;
    }),
    r('Lens', 0.35, 1.5, 0.01, 1.05, (v) => {
      w.cam.fov = v;
    }),
    h(
      'button.ghost',
      {
        onclick: () => {
          w.heroOn = !w.heroOn;
        },
      },
      'Show or hide you',
    ),
    h('button.buy', { onclick: () => snap(false) }, icon('photo', 17), 'Take it'),
    h('button.buy', { onclick: () => snap(true) }, 'Milestone card'),
    h('button.ghost', { onclick: () => ui.shut() }, 'Done'),
  );
}
