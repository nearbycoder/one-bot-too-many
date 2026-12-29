export type Kid = Node | string | number | null | undefined | false | Kid[];
/** h('button.big#go', { onclick }, 'Go') */
export function h<T extends HTMLElement = HTMLElement>(sel: string, props: Record<string, any> | null = null, ...kids: Kid[]): T {
  const [, tag, rest] = /^([a-z0-9]*)(.*)$/i.exec(sel)!,
    el = document.createElement(tag || 'div') as T;
  for (const m of rest.matchAll(/([.#])([^.#]+)/g)) m[1] === '#' ? (el.id = m[2]) : el.classList.add(m[2]);
  if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) (el as any)[k] = v;
      else if (k in el && k !== 'list' && !k.startsWith('aria')) (el as any)[k] = v;
      else el.setAttribute(k, String(v));
    }
  add(el, kids);
  return el;
}
export const add = (el: Element, kids: Kid[]) => {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
};
/** Things that change while a panel is open, checked together. */
export class Live {
  private list: (() => void)[] = [];
  text(el: Element, f: () => string) {
    let was = '\0';
    const run = () => {
      const v = f();
      if (v !== was) {
        was = v;
        el.textContent = v;
      }
    };
    this.list.push(run);
    run();
    return el as HTMLElement;
  }
  cls(el: Element, name: string, f: () => boolean) {
    let was: boolean | null = null;
    const run = () => {
      const v = !!f();
      if (v !== was) {
        was = v;
        el.classList.toggle(name, v);
      }
    };
    this.list.push(run);
    run();
    return el as HTMLElement;
  }
  bar(el: HTMLElement, f: () => number) {
    let was = -1;
    const run = () => {
      const v = Math.round(Math.max(0, Math.min(1, f())) * 500) / 500;
      if (v !== was) {
        was = v;
        el.style.setProperty('--v', String(v));
      }
    };
    this.list.push(run);
    run();
    return el;
  }
  on(f: () => void) {
    this.list.push(f);
    f();
  }
  run() {
    for (const f of this.list) f();
  }
}
const I: Record<string, string> = {
  build: 'M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6',
  research: 'M9 3h6M10 3v6L5 19a1.5 1.5 0 0 0 1.4 2h11.2A1.5 1.5 0 0 0 19 19L14 9V3M7.5 15h9',
  robots: 'M5 8h14v11H5zM12 8V4M9 13h.01M15 13h.01M2 12v4M22 12v4M9 16.5h6',
  factory: 'M3 20V10l6 4v-4l6 4V4h6v16zM7 17h.01M12 17h.01M17 17h.01',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  orders: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  works: 'M12 3v18M5 21h14M12 3l7 8M12 3 5 11M8 21V11h8v10',
  worlds: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM2 15c5 4 15 1 20-6',
  people:
    'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-4 3-6 6-6s6 2 6 6M14 14.5c4-1.5 8 1 8 5.5',
  journal: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  again: 'M7 8c-3 0-5 2-5 4s2 4 5 4c5 0 5-8 10-8 3 0 5 2 5 4s-2 4-5 4c-5 0-5-8-10-8z',
  orbit:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2.5M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M5 19l1.700-1.700M17.300 6.700 19 5',
  stars:
    'M4 17 10 9l5 5 5-9M4 17h.01M10 9h.01M15 14h.01M20 5h.01M4 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM15 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM20 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  swap: 'M4 8h14l-4-4M20 16H6l4 4',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  x: 'M5 5l14 14M19 5 5 19',
  pin: 'M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  photo: 'M4 7h4l2-3h4l2 3h4v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  plus: 'M12 4v16M4 12h16',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  signal: 'M12 13v8M8.5 9.5a5 5 0 0 1 7 0M5.5 6.5a9 9 0 0 1 13 0M12 13h.01',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  up: 'M12 20V5M5 12l7-7 7 7',
  hand: 'M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v9a6 6 0 0 1-6 6c-3 0-4-2-6-5l-2-3c1-1.500 3-1 5 1z',
  hook: 'M12 3v9M12 12c-5 0-6 8 0 8s5-6 5-6M9 3h6',
  wing: 'M3 7c6 0 9 2 9 6 0-4 3-6 9-6-1 6-4 9-9 9s-8-3-9-9zM12 16v4',
  star: 'm12 3 2.7 5.8 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  slide: 'M4 6l8 10h8M4 20h16',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  dig: 'M14 4l6 6M17 7l-9 9M4 20l4-4 1 1-3 4H4zM10 12l2 2',
  turn: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  check: 'M4 13l5 5L20 6',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  warn: 'M12 3 2 20h20zM12 10v5M12 17.500h.01',
};
export function icon(n: string, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', I[n] ?? I.star);
  s.append(p);
  return s;
}
// Resource shapes, one per family: lumps, sheets, coils, cogs, chips, cans, crystals, leaves, drops, stars.
const SHAPES: Record<string, string> = {
  lump: 'M3 11 5 5l5-2 6 2 2 6-3 5-7 1z',
  sheet: 'M3 7l9-4 6 4-9 5zM3 11l6 4 9-5v3l-9 5-6-4z',
  coil: 'M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  cog: 'M8.500 1h3l.6 2.600 2 .9 2.300-1.300 2 2-1.300 2.300.9 2 2 .5v3l-2.600.6-.9 2 1.300 2.300-2 2-2.300-1.300-2 .9-.6 2.000h-3l-.6-2.600-2-.9-2.300 1.300-2-2 1.300-2.300-.9-2L1 12V9l2.600-.6.9-2-1.300-2.300 2-2L7.500 3.500l.500-.200zM10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  chip: 'M5 5h10v10H5zM7 1h1.500v3H7zM11.500 1H13v3h-1.500zM7 16h1.500v3H7zM11.500 16H13v3h-1.500zM1 7h3v1.500H1zM1 11.500h3V13H1zM16 7h3v1.500h-3zM16 11.500h3V13h-3z',
  can: 'M7 1h6v2h2v15H5V3h2z',
  gem: 'M10 1l6 6-6 12L4 7z',
  leaf: 'M3 17C2 7 8 2 18 2c0 10-5 16-13 14z',
  star: 'M10 1l2.300 6.700L19 10l-6.700 2.300L10 19l-2.300-6.700L1 10l6.700-2.300z',
  ring: 'M10 1a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  ingot: 'M5 6h10l3 9H2z',
};
const FAMILY: Record<string, string> = {
  scrap: 'cog',
  ore: 'lump',
  copper: 'lump',
  carbon: 'lump',
  silicon: 'lump',
  plate: 'sheet',
  wire: 'coil',
  gear: 'cog',
  circuit: 'chip',
  alloy: 'ingot',
  cell: 'can',
  crystal: 'gem',
  lens: 'ring',
  biomass: 'leaf',
  composite: 'sheet',
  ice: 'gem',
  supercon: 'coil',
  chip: 'chip',
  relic: 'ring',
  frame: 'ingot',
  graviton: 'gem',
  stardust: 'star',
  void: 'ring',
  realloy: 'ingot',
  data: 'star',
  fuel: 'can',
  daylight: 'can',
};
export function gem(id: string, color: string, size = 14) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('class', 'gem');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', SHAPES[FAMILY[id]] ?? SHAPES.lump);
  p.setAttribute('fill', color);
  p.setAttribute('fill-rule', 'evenodd');
  s.append(p);
  return s;
}
