import { log10, type N } from '../host/engine.ts';
export type Notation = 'short' | 'sci' | 'eng' | 'letters' | 'words';
export let notation: Notation = 'short';
export const setNotation = (n: Notation) => {
  notation = n;
};
const S1 = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No'];
const U = ['', 'U', 'D', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No'],
  D = ['', 'Dc', 'Vg', 'Tg', 'Qg', 'Qq', 'Sg', 'St', 'Og', 'Ng'];
const WORDS = [
  '',
  'thousand',
  'million',
  'billion',
  'trillion',
  'quadrillion',
  'quintillion',
  'sextillion',
  'septillion',
  'octillion',
  'nonillion',
  'decillion',
  'undecillion',
  'duodecillion',
  'tredecillion',
  'quattuordecillion',
  'quindecillion',
  'sexdecillion',
  'septendecillion',
  'octodecillion',
  'novemdecillion',
  'vigintillion',
];
const suffix = (g: number) => (g < S1.length ? S1[g] : g - 1 < 100 ? U[(g - 1) % 10] + D[((g - 1) / 10) | 0] : 'e' + g * 3);
const letters = (g: number) => {
  let s = '';
  let n = g - 5;
  do {
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = ((n / 26) | 0) - 1;
  } while (n >= 0);
  return s.length < 2 ? 'a' + s : s;
};
/** Three significant figures, whatever the size. */
export function fmt(v: N | number, whole = false): string {
  let m: number, e: number;
  if (typeof v === 'number') {
    if (!v) return '0';
    if (v < 0) return '−' + fmt(-v, whole);
    e = Math.floor(Math.log10(v));
    m = v / 10 ** e;
  } else {
    if (v[0] <= 0) return '0';
    const l = log10(v);
    e = Math.floor(l + 1e-9);
    m = 10 ** (l - e);
  }
  if (e < 3) {
    const x = m * 10 ** e;
    if (whole) return String(Math.floor(x + 1e-6));
    return x >= 100
      ? x.toFixed(0)
      : x >= 10
        ? x.toFixed(Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1)
        : x >= 0.995
          ? x.toFixed(Math.abs(x - Math.round(x)) < 0.005 ? 0 : 2).replace(/(\.\d)0$/, '$1')
          : x >= 0.01
            ? x.toFixed(2)
            : x > 0
              ? '<0.01'
              : '0';
  }
  if (e < 6 && whole && e < 5) return Math.floor(m * 10 ** e + 1e-6).toLocaleString('en-US');
  if (m >= 9.995) {
    m = 1;
    e++;
  }
  if (notation === 'sci') return `${m.toFixed(2)}e${e}`;
  const g = Math.floor(e / 3),
    x = Math.floor(m * 10 ** (e - g * 3) * 100 + 1e-6) / 100,
    n = x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2);
  if (notation === 'eng') return `${n}e${g * 3}`;
  if (notation === 'letters') return n + (g < 5 ? S1[g] : letters(g));
  if (notation === 'words') return `${n} ${WORDS[g] ?? '×10^' + g * 3}`;
  return n + suffix(g);
}
export const rate = (v: number, per = '/s') => (Math.abs(v) < 0.005 ? '' : (v > 0 ? '+' : '') + fmt(v) + per);
export function clock(s: number, short = false): string {
  if (!isFinite(s) || s > 86400 * 400) return 'ages';
  s = Math.max(0, Math.ceil(s));
  const d = Math.floor(s / 86400),
    h = Math.floor(s / 3600) % 24,
    m = Math.floor(s / 60) % 60,
    q = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return short ? `${m}m` : `${m}m ${String(q).padStart(2, '0')}s`;
  return `${q}s`;
}
export const pct = (v: number) =>
  v * 100 >= 99.5 ? '100%' : v * 100 < 10 && v > 0 ? (v * 100).toFixed(1) + '%' : Math.round(v * 100) + '%';
/** A comparison you can picture. */
export function picture(log: number): string {
  const T: [number, string][] = [
    [0, 'Enough for a conversation'],
    [1, 'A football team, with substitutes'],
    [1.5, 'A very full bus'],
    [2, 'A village'],
    [2.7, 'A jumbo jet'],
    [3.2, 'An ocean liner'],
    [4, 'A small stadium'],
    [5, 'A football final, both ends'],
    [6, 'A city'],
    [7, 'A megacity'],
    [8, 'A nation'],
    [9, 'More than there are cats on Earth'],
    [9.9, 'Every human alive'],
    [11, 'Every human who ever lived'],
    [11.6, 'Stars in the Milky Way'],
    [13, 'Cells in one person'],
    [15, 'Ants on Earth, roughly'],
    [18, 'Grains of sand on every beach'],
    [21, 'Stars in the observable sky'],
    [24, 'Drops in every ocean'],
    [27, 'Atoms in a person'],
    [40, 'We have run out of things to compare to'],
  ];
  let s = T[0][1];
  for (const [n, t] of T) if (log >= n) s = t;
  return s;
}
