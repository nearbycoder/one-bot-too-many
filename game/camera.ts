import { add, chase, clamp, ease, mix, mul, norm, turnTo, type V3 } from '../host/math.ts';
import type { Engine } from '../host/engine.ts';

export const NEAR = 2.2,
  FAR = 1500;
/** One dolly from over the shoulder to over the galaxy. */
export class Camera {
  yaw = 2.6;
  pitch = 0.32;
  dist = 8.5;
  want = 8.5;
  focus: V3 = [0, 0, 0];
  pan: V3 = [0, 0, 0];
  free = false;
  eye: V3 = [0, 5, 0];
  at: V3 = [0, 0, 0];
  fov = 1.05;
  /** 0 on the ground; above it the orbit views, up to 3.2. */
  space = 0;
  spaceWant = 0;
  ceiling = 0;
  shake = 0;
  private clear = 99;
  private kick = 0;
  private lift = 0;
  drive: { eye: V3; at: V3; fov?: number } | null = null;

  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch + dy, -0.95, 1.5);
  }
  zoom(k: number) {
    if (this.spaceWant > 0 || (k > 0 && this.want >= FAR * 0.98 && this.ceiling > 0)) {
      this.spaceWant = clamp(this.spaceWant + k * 0.55, 0, this.ceiling);
      if (this.spaceWant < 0.04) this.spaceWant = 0;
      return;
    }
    this.want = clamp(this.want * Math.exp(k), NEAR, FAR);
  }
  get overhead() {
    return this.want > 46;
  }
  /** Strategic height frees the camera from the robot. */
  step(e: Engine, hero: V3, move: { x: number; z: number; fast: boolean }, dt: number) {
    this.space += (this.spaceWant - this.space) * chase(2.6, dt);
    if (Math.abs(this.spaceWant - this.space) < 0.002) this.space = this.spaceWant;
    this.dist = Math.exp(mix(Math.log(this.dist), Math.log(this.want), chase(7, dt)));
    if (this.overhead) {
      const v = this.dist * (move.fast ? 1.7 : 0.8) * dt,
        s = Math.sin(this.yaw),
        c = Math.cos(this.yaw);
      this.pan[0] += (move.x * c - move.z * s) * v * -1;
      this.pan[2] += (-move.x * s - move.z * c) * v * -1;
      const r = Math.hypot(hero[0] + this.pan[0], hero[2] + this.pan[2]);
      if (r > 3600) {
        this.pan[0] *= 0.98;
        this.pan[2] *= 0.98;
      }
    } else this.pan = mul(this.pan, 1 - chase(5, dt));
    const high = ease(30, 160, this.dist);
    const want: V3 = [hero[0] + this.pan[0], 0, hero[2] + this.pan[2]];
    const g = e.ground(want[0], want[2]);
    want[1] = mix(hero[1] + 1.25, Math.max(g, 0) + 3, Math.max(high, Math.hypot(this.pan[0], this.pan[2]) > 4 ? 1 : 0));
    const k = chase(this.overhead ? 9 : 14, dt);
    if (Math.hypot(want[0] - this.focus[0], want[2] - this.focus[2]) > 400 && !this.overhead) this.focus = want;
    this.focus = [mix(this.focus[0], want[0], k), mix(this.focus[1], want[1], chase(9, dt)), mix(this.focus[2], want[2], k)];
    // Boxed in by buildings: rise over them rather than press against the wall.
    const base = Math.max(this.pitch, mix(-0.95, 0.5, high));
    const ray = (p: number): V3 => [-Math.sin(this.yaw) * Math.cos(p), Math.sin(p), -Math.cos(this.yaw) * Math.cos(p)];
    let lift = 0;
    if (this.dist < 90 && this.dist > 5) {
      let best = 0;
      for (let k = 0; k < 8; k++) {
        const p = base + k * 0.16;
        if (p > 1.45) break;
        const hit = e.see(this.focus, ray(p), this.dist),
          room = hit > 0 ? hit : 999;
        if (room > best + 0.5) {
          best = room;
          lift = k * 0.16;
        }
        if (room >= this.dist * 0.75) break;
      }
    }
    this.lift = mix(this.lift, lift, chase(lift > this.lift ? 7 : 2.2, dt));
    const back = ray(Math.min(1.5, base + this.lift));
    let d = this.dist;
    if (this.dist < 60) {
      const hit = e.see(this.focus, back, this.dist + 0.6);
      const room = hit > 0 ? Math.max(0.7, hit - 0.5) : 99;
      this.clear = room < this.clear ? room : mix(this.clear, room, chase(3.5, dt));
      d = Math.min(d, this.clear);
    } else this.clear = 99;
    // Look past the shoulder when close.
    const side = 0.55 * (1 - ease(5, 14, this.dist));
    const right: V3 = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
    this.at = add(this.focus, mul(right, -side));
    this.eye = add(this.at, mul(back, d));
    const floor = e.ground(this.eye[0], this.eye[2]) + 0.45;
    if (this.eye[1] < floor) this.eye[1] = floor;
    if (this.eye[1] < 0.6) this.eye[1] = 0.6;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.kick += dt * 34;
    const s = this.shake * this.shake * 0.35;
    this.eye = add(this.eye, [Math.sin(this.kick) * s, Math.cos(this.kick * 1.3) * s, Math.sin(this.kick * 0.8) * s]);
    if (this.drive) {
      this.eye = this.drive.eye;
      this.at = this.drive.at;
      if (this.drive.fov) this.fov = this.drive.fov;
    }
  }
  /** Drift behind a running robot, gently. */
  trail(face: number, speed: number, dt: number) {
    this.yaw += turnTo(this.yaw, face) * chase(0.55, dt) * clamp(speed / 12);
  }
  get forward(): V3 {
    return norm([this.at[0] - this.eye[0], this.at[1] - this.eye[1], this.at[2] - this.eye[2]]);
  }
}
