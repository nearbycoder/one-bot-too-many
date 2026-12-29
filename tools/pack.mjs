// One glTF scene of named parts -> one quantized mesh pack with three levels
// of detail and baked ambient occlusion. Part names carry material and motion.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { MeshoptSimplifier } from 'meshoptimizer';
import { PROPS, FORMS } from '../content/props.mjs';
import { BUILDINGS, MEGAS } from '../content/economy.mjs';

export const CLASSES = ['paint', 'metal', 'tint', 'glow', 'glass', 'cargo', 'matte', 'leaf', 'rock', 'ice', 'eye', 'panel'];
export const ANIMS = [
  'still',
  'leg_l',
  'leg_r',
  'arm_l',
  'arm_r',
  'head',
  'eyes',
  'wheel',
  'spin',
  'spin_z',
  'spin_zr',
  'slow',
  'piston',
  'rotor',
  'float',
  'cargo',
  'drill',
  'boom',
  'belt_a',
  'belt_b',
  'tilt',
  'shake',
  'plunge',
  'slide',
  'rocket',
  'lift',
];
const CREASE = Math.cos((38 * Math.PI) / 180);

function readGLB(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw Error('Not a GLB');
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const read = (i) => {
    const a = json.accessors[i],
      v = json.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const step = v.byteStride ?? 0;
    if (step && step !== n * T.BYTES_PER_ELEMENT) {
      const src = new T(b.buffer.slice(at, at + (a.count - 1) * step + n * T.BYTES_PER_ELEMENT)),
        k = step / T.BYTES_PER_ELEMENT,
        out = new T(a.count * n);
      for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) out[i * n + j] = src[i * k + j];
      return out;
    }
    return new T(b.buffer.slice(at, at + a.count * n * T.BYTES_PER_ELEMENT));
  };
  return json.nodes
    .filter((n) => n.mesh !== undefined)
    .map((n) => {
      const p = json.meshes[n.mesh].primitives[0];
      const m = json.materials[p.material];
      const c = m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      const [mesh, mat, anim] = n.name.split('/');
      if (!CLASSES.includes(mat)) throw Error(`${n.name}: unknown material`);
      if (!ANIMS.includes(anim)) throw Error(`${n.name}: unknown motion`);
      const t = n.matrix ? n.matrix.slice(12, 15) : (n.translation ?? [0, 0, 0]);
      return {
        mesh,
        mat: CLASSES.indexOf(mat),
        anim: ANIMS.indexOf(anim),
        pivot: t,
        pos: read(p.attributes.POSITION),
        idx: Uint32Array.from(read(p.indices)),
        color: c.slice(0, 3).map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)),
      };
    });
}

/** Weld by position, then split normals at creases. */
function finish(part) {
  const { pos, idx, pivot } = part;
  const key = new Map(),
    weld = new Uint32Array(pos.length / 3),
    P = [];
  for (let i = 0; i < weld.length; i++) {
    const k = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`;
    let j = key.get(k);
    if (j === undefined) {
      j = P.length / 3;
      key.set(k, j);
      P.push(pos[i * 3] + pivot[0], pos[i * 3 + 1] + pivot[1], pos[i * 3 + 2] + pivot[2]);
    }
    weld[i] = j;
  }
  const tris = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = weld[idx[i]],
      b = weld[idx[i + 1]],
      c = weld[idx[i + 2]];
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { ...part, P: new Float32Array(P), tris: Uint32Array.from(tris) };
}
function shade(P, tris) {
  const n = tris.length / 3,
    face = new Float32Array(n * 3),
    around = new Map();
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [tris[i * 3] * 3, tris[i * 3 + 1] * 3, tris[i * 3 + 2] * 3];
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    face[i * 3] = uy * vz - uz * vy;
    face[i * 3 + 1] = uz * vx - ux * vz;
    face[i * 3 + 2] = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const v = tris[i * 3 + k];
      let l = around.get(v);
      if (!l) around.set(v, (l = []));
      l.push(i);
    }
  }
  const outP = [],
    outN = [],
    out = new Uint32Array(tris.length),
    seen = new Map();
  for (let i = 0; i < n; i++) {
    const fl = Math.hypot(face[i * 3], face[i * 3 + 1], face[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      const v = tris[i * 3 + k];
      let x = 0,
        y = 0,
        z = 0;
      for (const j of around.get(v)) {
        const jl = Math.hypot(face[j * 3], face[j * 3 + 1], face[j * 3 + 2]) || 1;
        const d = (face[i * 3] * face[j * 3] + face[i * 3 + 1] * face[j * 3 + 1] + face[i * 3 + 2] * face[j * 3 + 2]) / fl / jl;
        if (d >= CREASE) {
          x += face[j * 3];
          y += face[j * 3 + 1];
          z += face[j * 3 + 2];
        }
      }
      const l = Math.hypot(x, y, z) || 1;
      const q = [x / l, y / l, z / l].map((s) => Math.round(s * 127));
      const id = `${v},${q}`;
      let j = seen.get(id);
      if (j === undefined) {
        j = outP.length / 3;
        seen.set(id, j);
        outP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        outN.push(...q);
      }
      out[i * 3 + k] = j;
    }
  }
  return { P: Float32Array.from(outP), N: Int8Array.from(outN), I: out };
}

/** Median-split BVH over raw triangles. Any-hit only. */
function bvh(T) {
  const n = T.length / 9,
    order = Uint32Array.from({ length: n }, (_, i) => i),
    nodes = [];
  const build = (s, e) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = s; i < e; i++)
      for (let k = 0; k < 9; k++) {
        const v = T[order[i] * 9 + k],
          a = k % 3;
        if (v < lo[a]) lo[a] = v;
        if (v > hi[a]) hi[a] = v;
      }
    const id = nodes.length;
    nodes.push([...lo, ...hi, s, e, 0]);
    if (e - s > 4) {
      const ax = [0, 1, 2].reduce((a, b) => (hi[b] - lo[b] > hi[a] - lo[a] ? b : a));
      const c = (i) => T[i * 9 + ax] + T[i * 9 + ax + 3] + T[i * 9 + ax + 6];
      order.subarray(s, e).sort((a, b) => c(a) - c(b));
      const m = (s + e) >> 1;
      build(s, m);
      nodes[id][8] = nodes.length;
      build(m, e);
    }
    return id;
  };
  if (n) build(0, n);
  const N = Float32Array.from(nodes.flat());
  const stack = new Int32Array(64);
  return (ox, oy, oz, dx, dy, dz, far) => {
    let sp = 0;
    stack[sp++] = 0;
    const ix = 1 / dx,
      iy = 1 / dy,
      iz = 1 / dz;
    while (sp) {
      const k = stack[--sp],
        o = k * 9;
      let t0 = 0,
        t1 = far,
        a = (N[o] - ox) * ix,
        b = (N[o + 3] - ox) * ix;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
      a = (N[o + 1] - oy) * iy;
      b = (N[o + 4] - oy) * iy;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
      a = (N[o + 2] - oz) * iz;
      b = (N[o + 5] - oz) * iz;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
      if (t0 > t1) continue;
      if (N[o + 8]) {
        stack[sp++] = k + 1;
        stack[sp++] = N[o + 8];
        continue;
      }
      for (let i = N[o + 6]; i < N[o + 7]; i++) {
        const q = order[i] * 9;
        const e1x = T[q + 3] - T[q],
          e1y = T[q + 4] - T[q + 1],
          e1z = T[q + 5] - T[q + 2],
          e2x = T[q + 6] - T[q],
          e2y = T[q + 7] - T[q + 1],
          e2z = T[q + 8] - T[q + 2];
        const px = dy * e2z - dz * e2y,
          py = dz * e2x - dx * e2z,
          pz = dx * e2y - dy * e2x,
          det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det,
          sx = ox - T[q],
          sy = oy - T[q + 1],
          sz = oz - T[q + 2],
          u = f * (sx * px + sy * py + sz * pz);
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y,
          qy = sz * e1x - sx * e1z,
          qz = sx * e1y - sy * e1x,
          v = f * (dx * qx + dy * qy + dz * qz);
        if (v < 0 || u + v > 1) continue;
        const t = f * (e2x * qx + e2y * qy + e2z * qz);
        if (t > 1e-4 && t < far) return true;
      }
    }
    return false;
  };
}
const RAYS = 40;
const DIRS = Array.from({ length: RAYS }, (_, i) => {
  const y = Math.sqrt((i + 0.5) / RAYS),
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
function occlude(levels, T, size, ground) {
  const hit = bvh(T),
    far = Math.max(0.35, size * 0.32);
  for (const l of levels) {
    l.A = new Uint8Array(l.P.length / 3);
    for (let i = 0; i < l.A.length; i++) {
      const nx = l.N[i * 3] / 127,
        ny = l.N[i * 3 + 1] / 127,
        nz = l.N[i * 3 + 2] / 127;
      const s = nz < 0 ? -1 : 1,
        a = -1 / (s + nz),
        b = nx * ny * a;
      const t = [1 + s * nx * nx * a, s * b, -s * nx],
        u = [b, s + ny * ny * a, -ny];
      const e = size * 0.0025 + 0.002,
        ox = l.P[i * 3] + nx * e,
        oy = l.P[i * 3 + 1] + ny * e,
        oz = l.P[i * 3 + 2] + nz * e;
      let open = 0;
      for (const [x, y, z] of DIRS) {
        const dx = t[0] * x + nx * y + u[0] * z || 1e-7,
          dy = t[1] * x + ny * y + u[1] * z || 1e-7,
          dz = t[2] * x + nz * y + u[2] * z || 1e-7;
        // The ground blocks light too, softly.
        const floor = ground && dy < 0 && -oy / dy < far && oy > -0.05 ? 0.45 : 1;
        if (!hit(ox, oy, oz, dx, dy, dz, far)) open += floor;
      }
      l.A[i] = Math.round(255 * Math.min(1, (open / RAYS) * 1.06));
    }
  }
}

const F16 = new Float32Array(1),
  U16 = new Uint32Array(F16.buffer);
function half(v) {
  F16[0] = v;
  const x = U16[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | ((e << 10) + ((m + 0x1000) >> 13));
}

async function pack({ name, parts, robot, mega }) {
  await MeshoptSimplifier.ready;
  const done = parts.map(finish);
  const T = [];
  let r2 = 0,
    y1 = 0;
  for (const p of done) {
    for (const v of p.tris) T.push(p.P[v * 3], p.P[v * 3 + 1], p.P[v * 3 + 2]);
    for (let i = 0; i < p.P.length; i += 3) {
      r2 = Math.max(r2, p.P[i] ** 2 + p.P[i + 1] ** 2 + p.P[i + 2] ** 2);
      y1 = Math.max(y1, p.P[i + 1]);
    }
  }
  const size = Math.sqrt(r2);
  const lods = [[], [], []];
  const box = (p) => {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < p.P.length; i++) {
      b[i % 3] = Math.min(b[i % 3], p.P[i]);
      b[3 + (i % 3)] = Math.max(b[3 + (i % 3)], p.P[i]);
    }
    return b;
  };
  const area = (b) => {
    const [x, y, z] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
    return x * y + y * z + x * z;
  };
  const chosen = robot
    ? new Set(
        [...done]
          .map((p) => [p, area(box(p))])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 7)
          .map((x) => x[0]),
      )
    : null;
  for (const p of done) {
    const add = (lod, P, tris) => {
      if (tris.length) lods[lod].push({ ...shade(P, tris), part: p });
    };
    add(0, p.P, p.tris);
    const count = p.tris.length;
    const cut = (ratio, err) => {
      if (count < 60) return p.tris;
      const [i] = MeshoptSimplifier.simplify(p.tris, p.P, 3, Math.max(24, Math.floor((count * ratio) / 3) * 3), err, [
        'ErrorAbsolute',
        'Prune',
      ]);
      return i;
    };
    add(1, p.P, cut(robot ? 0.22 : 0.3, size * (robot ? 0.03 : 0.012)));
    if (robot) {
      if (chosen.has(p) || p.anim === ANIMS.indexOf('eyes') || p.mat === CLASSES.indexOf('cargo')) {
        const b = box(p);
        const q = new Float32Array(24);
        for (let i = 0; i < 8; i++) q.set([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]], i * 3);
        add(2, q, Uint32Array.from([4, 5, 7, 4, 7, 6, 1, 0, 2, 1, 2, 3, 5, 1, 3, 5, 3, 7, 0, 4, 6, 0, 6, 2, 6, 7, 3, 6, 3, 2]));
      }
    } else if (!mega) {
      const b = area(box(p));
      if (b > size * size * 0.04 || p.mat === 3) add(2, p.P, count < 60 ? p.tris : cut(0.07, size * 0.06));
    }
  }
  if (!lods[2].length) lods[2] = lods[1];
  for (const l of lods) for (const m of l) if (!m.A) occlude([m], T, size, !mega && !['courier', 'quantum'].includes(name));
  const out = lods.map((l) => {
    const nv = l.reduce((a, m) => a + m.P.length / 3, 0),
      ni = l.reduce((a, m) => a + m.I.length, 0);
    const v = new ArrayBuffer(nv * 32),
      d = new DataView(v),
      idx = new Uint32Array(ni);
    let at = 0,
      q = 0;
    for (const m of l) {
      const base = at,
        { mat, anim, pivot, color } = m.part;
      for (let i = 0; i < m.P.length / 3; i++, at++) {
        const o = at * 32;
        for (let k = 0; k < 3; k++) {
          d.setFloat32(o + k * 4, m.P[i * 3 + k], true);
          d.setInt8(o + 12 + k, m.N[i * 3 + k]);
          d.setUint8(o + 16 + k, Math.round(color[k] * 255));
          d.setUint16(o + 24 + k * 2, half(pivot[k]), true);
        }
        d.setInt8(o + 15, Math.round((m.A[i] / 255) * 127));
        d.setUint8(o + 19, 255);
        d.setUint8(o + 20, anim);
        d.setUint8(o + 21, mat);
        d.setUint16(o + 30, half(Math.max(y1, 0.01)), true);
      }
      for (const i of m.I) idx[q++] = i + base;
    }
    return { v: new Uint8Array(v), i: idx };
  });
  return { name, size, height: y1, lods: out };
}

if (!isMainThread) {
  parentPort.on('message', async (job) => parentPort.postMessage(await pack(job)));
} else {
  const root = path.resolve(import.meta.dirname, '..');
  const parts = readGLB(path.join(root, process.argv[2] ?? 'build/onebot.glb'));
  // Mesh index = the engine's M_FORM / M_BLD / M_PROP / M_MEGA bases.
  const wheelFix = (n, base) => ({ name: n, base });
  const want = [
    ...FORMS.map((n, i) => wheelFix(n, i)),
    ...BUILDINGS.map((b, i) => wheelFix(b.id, 24 + i)),
    ...PROPS.map((n, i) => wheelFix(n, 96 + i)),
    ...MEGAS.map((m, i) => wheelFix(m.id, 150 + i)),
  ];
  const byName = Map.groupBy(parts, (p) => p.mesh);
  const missing = want.filter((w) => !byName.has(w.name)),
    extra = [...byName.keys()].filter((k) => !want.some((w) => w.name === k));
  if (missing.length || extra.length) throw Error(`Missing: ${missing.map((m) => m.name)} | unexpected: ${extra}`);
  const jobs = want.map((w) => ({ name: w.name, parts: byName.get(w.name), robot: w.base < 24, mega: w.base >= 150 }));
  const results = new Map();
  const { cpus } = await import('node:os');
  await Promise.all(
    Array.from(
      { length: Math.min(16, cpus().length) },
      () =>
        new Promise((ok, no) => {
          const w = new Worker(new URL(import.meta.url));
          const next = () => {
            const j = jobs.shift();
            if (j) w.postMessage(j);
            else {
              w.terminate();
              ok();
            }
          };
          w.on('message', (r) => {
            results.set(r.name, r);
            next();
          });
          w.on('error', no);
          next();
        }),
    ),
  );
  let v = 0,
    i = 0;
  const meta = [],
    vs = [],
    is = [];
  for (const w of want) {
    const r = results.get(w.name),
      lods = [];
    for (const l of r.lods) {
      lods.push([i, l.i.length, v]);
      vs.push(l.v);
      is.push(new Uint8Array(l.i.buffer, l.i.byteOffset, l.i.byteLength));
      v += l.v.length / 32;
      i += l.i.length;
    }
    meta.push([w.base, w.name, +r.size.toFixed(2), +r.height.toFixed(2), lods]);
  }
  const head = Buffer.from(JSON.stringify({ version: 1, vertices: v, indices: i, classes: CLASSES, anims: ANIMS, meshes: meta }));
  const pad = Buffer.alloc((4 - ((head.length + 8) % 4)) % 4, 32);
  const h = Buffer.alloc(8);
  h.write('OBM1', 0);
  h.writeUInt32LE(head.length + pad.length, 4);
  fs.mkdirSync(path.join(root, 'public/models'), { recursive: true });
  // Shipped gzipped, unpacked by the browser: static hosts rarely compress unknown types.
  fs.writeFileSync(
    path.join(root, 'public/models/onebot.pack.gz'),
    gzipSync(Buffer.concat([h, head, pad, ...vs, ...is]), { level: 9 }),
  );
  const tri = (k) => meta.reduce((a, m) => a + m[4][k][1] / 3, 0);
  console.log(`${want.length} models, ${v} vertices, LOD triangles ${tri(0)} / ${tri(1)} / ${tri(2)}`);
  for (const m of meta.slice(0, 16)) console.log(m[1].padEnd(12), m[4].map((l) => l[1] / 3).join(' / '));
  console.log(
    meta
      .slice(16, 40)
      .map((m) => `${m[1]} ${m[4].map((l) => l[1] / 3).join('/')}`)
      .join('  '),
  );
}
