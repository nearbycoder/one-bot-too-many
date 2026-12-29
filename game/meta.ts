// Everything about a run that the simulation does not need to know.
import { NAMES, TRAITS } from '../content/story.mjs';
export interface Settings {
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  notation: string;
  master: number;
  music: number;
  effects: number;
  look: number;
  invert: boolean;
  lock: boolean;
  shake: boolean;
  chatter: boolean;
  text: number;
  contrast: boolean;
  motion: boolean;
  robots: number;
  fps: boolean;
  trail: boolean;
  tips: boolean;
}
export const SETTINGS: Settings = {
  quality: 'auto',
  notation: 'short',
  master: 0.8,
  music: 0.6,
  effects: 0.8,
  look: 1,
  invert: false,
  lock: false,
  shake: true,
  chatter: true,
  text: 1,
  contrast: false,
  motion: true,
  robots: 40000,
  fps: false,
  trail: true,
  tips: true,
};
export interface Pattern {
  name: string;
  parts: number[];
  body: number[];
  paint: string[];
}
export interface Meta {
  name: string;
  mode: number;
  goal: number;
  logs: number[];
  unread: number;
  awards: string[];
  boops: number;
  named: Record<string, string>;
  liked: number[];
  seen: string[];
  history: number[][];
  every: number;
  next: number;
  milestone: number;
  built: number;
  pattern: Pattern;
  patterns: Pattern[];
  stamps: { name: string; list: number[] }[];
  recent: number[];
  planet: number;
  journal: [number, string][];
  away: number;
  best: number;
  times: Record<string, number>;
  hooks: number;
  launches: number;
  photos: number;
}
export const freshMeta = (name = 'New yard', mode = 0): Meta => ({
  name,
  mode,
  goal: 0,
  logs: [],
  unread: 0,
  awards: [],
  boops: 0,
  named: {},
  liked: [],
  seen: [],
  history: [],
  every: 2,
  next: 0,
  milestone: 0,
  built: 0,
  pattern: { name: 'Standard', parts: [0, 0, 0, 0, 0, 0], body: [], paint: [] },
  patterns: [],
  stamps: [],
  recent: [],
  planet: 0,
  journal: [],
  away: 0,
  best: 0,
  times: {},
  hooks: 0,
  launches: 0,
  photos: 0,
});
const hash = (n: number) => {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return (n ^ (n >>> 15)) >>> 0;
};
/** The same robot always has the same name, without storing a million of them. */
export function who(i: number, seed: number, meta: Meta) {
  const h = hash(i * 7919 + seed),
    names = NAMES as string[],
    traits = TRAITS as string[];
  const n = i < names.length ? names[(i * 37 + (seed % names.length)) % names.length] : `${names[h % names.length]}-${i + 1}`;
  return {
    name: meta.named[i] ?? n,
    trait: traits[(h >>> 9) % traits.length],
    serial: `OB-${String(i + 1).padStart(6, '0')}`,
    born: i,
  };
}
