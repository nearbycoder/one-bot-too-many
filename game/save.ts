// Saves are read and written by field name, so adding a field never breaks an
// old one. Three rotating copies, a checksum on each, gzip around the lot.
import { LAYOUT } from '../host/abi.ts';
import type { Engine } from '../host/engine.ts';
import { freshMeta, type Meta } from './meta.ts';

export const FORMAT = 1;
const KEEP: Record<string, string[] | null> = {
  Colony: null,
  Town: ['n', 'version', 'waiting', 'kind', 'x', 'y', 'z', 'w', 'd', 'h', 'rot', 'prog', 'age', 'stop', 'occ', 'road'],
  Land: ['seed', 'planet', 'edits', 'green', 'dep_dug', 'cut'],
  Hero: ['x', 'y', 'z', 'face', 'pack', 'pack_n', 'pack_cap', 'walked', 'picked', 'loot_x', 'loot_y', 'loot_z', 'loot_t', 'rng'],
};
const WIDTH: Record<string, number> = { f64: 8, Num: 16, f32: 4, u32: 4, i32: 4, u16: 2, u8: 1 };
const PTR = { Colony: 'colony', Town: 'town', Land: 'land', Hero: 'hero' } as const;
let table: Uint32Array | null = null;
export function crc(b: Uint8Array) {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as any)).arrayBuffer());

/** Copy the state out at once; compression can take its time afterwards. */
export function snapshot(e: Engine, meta: Meta): Uint8Array {
  const parts: Uint8Array[] = [],
    fields: [string, string, string, number][] = [];
  let size = 0;
  for (const [name, only] of Object.entries(KEEP)) {
    const L = (LAYOUT as any)[name],
      base = (e.p as any)[(PTR as any)[name]];
    for (const [k, [off, type, n]] of Object.entries(L.fields) as [string, [number, string, number]][]) {
      if (only && !only.includes(k)) continue;
      const len = (n || 1) * WIDTH[type];
      fields.push([name, k, type, n || 1]);
      parts.push(new Uint8Array(e.memory.buffer, base + off, len).slice());
      size += len;
    }
  }
  const head = new TextEncoder().encode(JSON.stringify({ v: FORMAT, at: Date.now(), meta, fields }));
  const out = new Uint8Array(4 + head.length + size);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let o = 4 + head.length;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
export async function pack(raw: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const z = await pipe(raw, new CompressionStream('gzip')),
    out = new Uint8Array(12 + z.length),
    v = new DataView(out.buffer);
  out.set([79, 66, 77, 83]);
  v.setUint32(4, FORMAT, true);
  v.setUint32(8, crc(z), true);
  out.set(z, 12);
  return out;
}
export async function unpack(b: Uint8Array): Promise<Uint8Array> {
  if (b.length < 20 || b[0] !== 79 || b[1] !== 66 || b[2] !== 77 || b[3] !== 83)
    throw Error('This is not a One Bot Too Many save.');
  const v = new DataView(b.buffer, b.byteOffset);
  if (v.getUint32(4, true) > FORMAT) throw Error('This save comes from a newer version of the game.');
  const z = b.slice(12);
  if (crc(z) !== v.getUint32(8, true)) throw Error('This save is damaged: its checksum does not match.');
  return pipe(z, new DecompressionStream('gzip'));
}
export function header(raw: Uint8Array): { v: number; at: number; meta: Meta; fields: [string, string, string, number][] } {
  const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  return JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n)));
}
/** Put a snapshot back. Unknown fields are skipped; new ones keep their defaults. */
export function restore(e: Engine, raw: Uint8Array): { meta: Meta; at: number } {
  const h = header(raw);
  let o = 4 + new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const spot: Record<string, number> = {};
  for (const [s, k, t, n] of h.fields) {
    spot[s + '.' + k] = o;
    o += n * WIDTH[t];
  }
  if (o > raw.length) throw Error('This save is shorter than it says it is.');
  const v = new DataView(raw.buffer, raw.byteOffset),
    at = (k: string) => {
      if (spot[k] === undefined) throw Error('This save is missing ' + k + '.');
      return v.getUint32(spot[k], true);
    };
  // A blank world of the right shape first, then what was saved on top.
  e.begin(at('Land.seed'), at('Land.planet'));
  for (const [s, k, t, n] of h.fields) {
    const f = (LAYOUT as any)[s]?.fields[k];
    if (!f || f[1] !== t) continue;
    const len = Math.min(n, f[2] || 1) * WIDTH[t];
    new Uint8Array(e.memory.buffer, (e.p as any)[(PTR as any)[s]] + f[0], len).set(
      raw.subarray(spot[s + '.' + k], spot[s + '.' + k] + len),
    );
  }
  e.wake();
  return { meta: { ...freshMeta(), ...h.meta }, at: h.at };
}

// ---- where they live -------------------------------------------------------
export interface Card {
  slot: number;
  name: string;
  at: number;
  pop: string;
  era: number;
  played: number;
  mode: number;
  runs: number;
  turn: number;
}
let db: IDBDatabase | null = null;
const ram = new Map<string, any>();
const open = () =>
  new Promise<IDBDatabase | null>((ok) => {
    if (db) return ok(db);
    try {
      const r = indexedDB.open('one-bot-too-many', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('saves');
      r.onsuccess = () => ok((db = r.result));
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  });
const get = async (k: string) => {
  const d = await open();
  if (!d) return ram.get(k);
  return new Promise<any>((ok) => {
    const r = d.transaction('saves').objectStore('saves').get(k);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(undefined);
  });
};
const put = async (all: [string, any][]) => {
  const d = await open();
  if (!d) {
    for (const [k, v] of all) ram.set(k, v);
    return false;
  }
  return new Promise<boolean>((ok, no) => {
    const t = d.transaction('saves', 'readwrite'),
      s = t.objectStore('saves');
    for (const [k, v] of all) v === undefined ? s.delete(k) : s.put(v, k);
    t.oncomplete = () => ok(true);
    t.onerror = () => no(t.error);
    t.onabort = () => no(t.error);
  });
};
export const SLOTS = 3,
  COPIES = 3;
export async function cards(): Promise<(Card | null)[]> {
  return Promise.all(Array.from({ length: SLOTS }, (_, i) => get(`card${i}`).then((c) => c ?? null)));
}
export async function store(slot: number, bytes: Uint8Array, card: Card) {
  card.turn = (((await get(`card${slot}`))?.turn ?? -1) + 1) % COPIES;
  return put([
    [`save${slot}.${card.turn}`, bytes],
    [`card${slot}`, card],
  ]);
}
/** Newest copy that still checks out. */
export async function fetchSave(slot: number): Promise<{ raw: Uint8Array; fallback: number } | null> {
  const c: Card | undefined = await get(`card${slot}`);
  if (!c) return null;
  let err: unknown = null;
  for (let i = 0; i < COPIES; i++) {
    const b = await get(`save${slot}.${(c.turn - i + COPIES) % COPIES}`);
    if (!b) continue;
    try {
      return { raw: await unpack(b), fallback: i };
    } catch (x) {
      err = x;
    }
  }
  throw err ?? Error('No copy of this save could be read.');
}
export const erase = (slot: number) =>
  put([
    [`card${slot}`, undefined],
    ...Array.from({ length: COPIES }, (_, i) => [`save${slot}.${i}`, undefined] as [string, any]),
  ]);
export const rawCopy = async (slot: number): Promise<Uint8Array | null> => {
  const c = await get(`card${slot}`);
  return c ? await get(`save${slot}.${c.turn}`) : null;
};
export const toCode = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
export const fromCode = (s: string) => Uint8Array.from(atob(s.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
