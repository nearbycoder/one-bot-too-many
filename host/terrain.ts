// Quadtree ground. Blood fills each 33 x 33 tile; this decides which exist.
import type { Engine } from './engine.ts';

const SLOTS = 640,
  STRIDE = 1221 * 12,
  ROOT = 8192,
  LEAF = 64;
interface Tile {
  x: number;
  z: number;
  size: number;
  slot: number;
  used: number;
  edits: number;
  top: number;
  low: number;
}

export class Terrain {
  readonly verts: GPUBuffer;
  readonly info: GPUBuffer;
  readonly index: GPUBuffer;
  readonly indexCount: number;
  readonly tiles = new Map<string, Tile>();
  private free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private device: GPUDevice;
  private engine: Engine;
  private frame = 0;
  private homeEdits = 0;
  draw: Tile[] = [];
  pending = 0;
  /** Some ground in view lies under water. */
  wet = false;
  constructor(device: GPUDevice, engine: Engine) {
    this.device = device;
    this.engine = engine;
    this.verts = device.createBuffer({ size: SLOTS * STRIDE, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.info = device.createBuffer({ size: SLOTS * 16, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const idx: number[] = [];
    for (let z = 0; z < 32; z++)
      for (let x = 0; x < 32; x++) {
        const i = z * 33 + x;
        idx.push(i, i + 33, i + 1, i + 1, i + 33, i + 34);
      }
    const rim = (e: number, k: number) => (e === 0 ? k : e === 1 ? 32 * 33 + k : e === 2 ? k * 33 : k * 33 + 32);
    for (let e = 0; e < 4; e++)
      for (let k = 0; k < 32; k++) {
        const a = rim(e, k),
          b = rim(e, k + 1),
          c = 1089 + e * 33 + k,
          d = c + 1;
        if (e === 0 || e === 3) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    this.indexCount = idx.length;
    this.index = device.createBuffer({ size: idx.length * 2, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.index, 0, new Uint16Array(idx));
  }
  clear() {
    for (const t of this.tiles.values()) this.free.push(t.slot);
    this.tiles.clear();
  }
  /** Ground changed inside a circle. Tiles there are rebuilt first. */
  touch(x: number, z: number, r: number) {
    this.homeEdits++;
    for (const t of this.tiles.values())
      if (x + r > t.x && x - r < t.x + t.size && z + r > t.z && z - r < t.z + t.size) t.edits = -1;
  }
  private fill(t: Tile) {
    const e = this.engine;
    t.top = e.x.obm_tile(e.p.land, t.x, t.z, t.size, e.p.tile, 3663);
    this.device.queue.writeBuffer(this.verts, t.slot * STRIDE, e.memory.buffer, e.p.tile, STRIDE);
    t.edits = 0;
    const y = new Float32Array(e.memory.buffer, e.p.tile, 3267);
    t.low = y[0];
    for (let i = 3; i < 3267; i += 3) if (y[i] < t.low) t.low = y[i];
  }
  private make(x: number, z: number, size: number): Tile | null {
    if (!this.free.length) {
      let old: [string, Tile] | null = null;
      for (const q of this.tiles) if (!old || q[1].used < old[1].used) old = q;
      if (!old || old[1].used >= this.frame - 1) return null;
      this.tiles.delete(old[0]);
      this.free.push(old[1].slot);
    }
    const t = { x, z, size, slot: this.free.pop()!, used: this.frame, edits: 0, top: 0, low: 0 };
    this.device.queue.writeBuffer(this.info, t.slot * 16, new Float32Array([x, z, size, 0]));
    this.fill(t);
    this.tiles.set(`${x},${z},${size}`, t);
    return t;
  }
  update(eye: number[], planes: Float32Array, budget: number, detail = 1.5, mirror = false) {
    this.frame++;
    this.draw = [];
    this.pending = 0;
    let left = budget;
    const get = (x: number, z: number, s: number) => {
      const k = `${x},${z},${s}`;
      let t: Tile | null | undefined = this.tiles.get(k);
      if (!t) {
        if (left-- > 0) t = this.make(x, z, s);
        if (!t) {
          this.pending++;
          return null;
        }
      }
      if (t.edits < 0 && left-- > 0) this.fill(t);
      t.used = this.frame;
      return t;
    };
    const far = (x: number, z: number, s: number) => {
      const dx = Math.max(x - eye[0], 0, eye[0] - x - s),
        dz = Math.max(z - eye[2], 0, eye[2] - z - s);
      return Math.hypot(dx, dz, Math.max(0, eye[1] - 40) * 0.8);
    };
    // What a mirror needs beyond the view is drawn at whatever detail is already there.
    const visible = (t: Tile, any = false) => {
      const cx = t.x + t.size / 2,
        cz = t.z + t.size / 2,
        r = t.size * 0.71 + 130;
      for (let i = 0; i < 5; i++)
        if (!(any && i === 3) && planes[i * 4] * cx + planes[i * 4 + 1] * 20 + planes[i * 4 + 2] * cz + planes[i * 4 + 3] < -r)
          return false;
      return true;
    };
    // The coarsest tiles come first and always, so nothing can leave a hole.
    for (let z = -ROOT / 2; z < ROOT / 2; z += ROOT / 4)
      for (let x = -ROOT / 2; x < ROOT / 2; x += ROOT / 4) {
        left = Math.max(left, 1);
        get(x, z, ROOT / 4);
      }
    const walk = (x: number, z: number, s: number): boolean => {
      const me = get(x, z, s);
      if (!me) return false;
      if (s > LEAF && far(x, z, s) < s * (visible(me) ? detail : detail * 0.45)) {
        const h = s / 2,
          kids = [
            [x, z],
            [x + h, z],
            [x, z + h],
            [x + h, z + h],
          ];
        // Children take over only when all four are ready, so there is never a hole.
        const mark = this.draw.length;
        let ok = true;
        for (const [a, b] of kids) ok = walk(a, b, h) && ok;
        if (ok) return true;
        this.draw.length = mark;
      }
      if (visible(me, mirror)) this.draw.push(me);
      return true;
    };
    for (let z = -ROOT / 2; z < ROOT / 2; z += ROOT / 4)
      for (let x = -ROOT / 2; x < ROOT / 2; x += ROOT / 4) walk(x, z, ROOT / 4);
    this.wet = this.draw.some((t) => t.low < -7);
  }
}
