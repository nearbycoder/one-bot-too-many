// Sums about the ring and the chart that the engine keeps to itself.
// Rules live in engine/src/sky.blood; tests/engine.mjs checks that these agree.
import { K } from '../host/abi.ts';
import { MODULES } from './content.ts';
export const LIKED = 0.4,
  DISLIKED = 0.3;
const at = (id: string) => MODULES.findIndex((m) => m.id === id) + 1;
const LIKES = MODULES.map((m) => at(m.likes)),
  HATES = MODULES.map((m) => at(m.hates));
/** The two berths next door. The ring closes, so the ends are neighbours. */
export const beside = (i: number, n: number) => [(i + n - 1) % n, (i + 1) % n];
/** How a station of one kind feels about another: 1 likes it, -1 cannot stand it. */
export const feels = (kind: number, other: number) =>
  kind && other ? +(LIKES[kind - 1] === other) - +(HATES[kind - 1] === other) : 0;
/** Contentment of each berth: 1 is fine, more is better, 0 is empty. */
export const fits = (berth: ArrayLike<number>, n: number) =>
  Array.from({ length: n }, (_, i) =>
    berth[i]
      ? beside(i, n).reduce((f, s) => {
          const v = feels(berth[i], berth[s]);
          return f + (v > 0 ? LIKED : v < 0 ? -DISLIKED : 0);
        }, 1)
      : 0,
  );
export const grumbles = (berth: ArrayLike<number>, n: number) =>
  fits(berth, n).filter((_, i) => berth[i] && beside(i, n).some((s) => feels(berth[i], berth[s]) < 0)).length;
/** Levels times contentment, all round. Only good for comparing two seatings. */
export const weight = (berth: ArrayLike<number>, level: ArrayLike<number>, n: number) =>
  fits(berth, n).reduce((a, f, i) => a + f * level[i], 0);
export const berths = (c: { berth: ArrayLike<number>; berths: number }) => {
  let n = 0;
  for (let i = 0; i < c.berths; i++) if (c.berth[i]) n++;
  return n;
};
export const skyDone = (star: ArrayLike<number>, sky: number) => {
  for (let i = 0; i < 8; i++) if (star[sky * 8 + i] < 3) return false;
  return true;
};
/** Where a berth sits on the ring, as a fraction of a turn from the top. */
export const turn = (i: number) => i / K.BERTHS;
