// Small pieces more than one panel uses.
import { STAT_NAMES, type Bag } from '../content.ts';
import type { Game } from '../game.ts';
import { fmt } from '../text.ts';
import { root } from '../world.ts';
import { h, type Live } from './dom.ts';
import type { Interface } from './ui.ts';

export interface Panel {
  id: string;
  name: string;
  icon: string;
  when(g: Game): boolean;
  badge?(g: Game): boolean | number;
  draw(g: Game, el: HTMLElement, live: Live, ui: Interface): void;
}
export const thumb = (id: string, alt = '') => {
  const i = h<HTMLImageElement>('img.thumb', {
    src: root() + 'thumbs/' + id + '.webp',
    alt,
    width: 84,
    height: 84,
    loading: 'lazy',
  });
  i.onerror = () => i.remove();
  return h('span.shot', null, i);
};
export const effect = (g: Bag) =>
  Object.entries(g).map(([k, v]) => {
    const low = k === 'drain' || k === 'botcost' || k === 'cost',
      good = low ? v < 1 : v > 1;
    return h('span.fx' + (good ? '' : '.bad'), null, `${STAT_NAMES[k] ?? k} ×${v < 1000 ? +v.toFixed(2) : fmt(v)}`);
  });
export const meter = (live: Live, f: () => number, cls = '') => live.bar(h('div.bar' + cls), f);
