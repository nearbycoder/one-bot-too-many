export type V3 = [number, number, number];
export type M4 = Float32Array<ArrayBuffer>;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const chase = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const turnTo = (a: number, b: number) => {
  const d = (b - a) / (Math.PI * 2);
  return (d - Math.floor(d + 0.5)) * Math.PI * 2;
};
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));
export const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function mmul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function lookAt(eye: V3, at: V3, up: V3 = [0, 1, 0]): M4 {
  const z = norm(sub(eye, at)),
    x = norm(cross(up, z)),
    y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]);
}
/** Reversed depth: one at the near plane, zero at infinity. */
export function perspective(fov: number, aspect: number, near: number): M4 {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, -1, 0, 0, near, 0]);
}
export function ortho(r: number, near: number, far: number): M4 {
  return new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / (far - near), 0, 0, 0, -near / (far - near), 1]);
}
export function invert(m: M4): M4 {
  const o = new Float32Array(16),
    b: number[] = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) b.push(m[i] * m[4 + j] - m[j] * m[4 + i]);
  const c: number[] = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) c.push(m[8 + i] * m[12 + j] - m[8 + j] * m[12 + i]);
  const d = 1 / (b[0] * c[5] - b[1] * c[4] + b[2] * c[3] + b[3] * c[2] - b[4] * c[1] + b[5] * c[0]);
  o[0] = (m[5] * c[5] - m[6] * c[4] + m[7] * c[3]) * d;
  o[1] = (m[2] * c[4] - m[1] * c[5] - m[3] * c[3]) * d;
  o[2] = (m[13] * b[5] - m[14] * b[4] + m[15] * b[3]) * d;
  o[3] = (m[10] * b[4] - m[9] * b[5] - m[11] * b[3]) * d;
  o[4] = (m[6] * c[2] - m[4] * c[5] - m[7] * c[1]) * d;
  o[5] = (m[0] * c[5] - m[2] * c[2] + m[3] * c[1]) * d;
  o[6] = (m[14] * b[2] - m[12] * b[5] - m[15] * b[1]) * d;
  o[7] = (m[8] * b[5] - m[10] * b[2] + m[11] * b[1]) * d;
  o[8] = (m[4] * c[4] - m[5] * c[2] + m[7] * c[0]) * d;
  o[9] = (m[1] * c[2] - m[0] * c[4] - m[3] * c[0]) * d;
  o[10] = (m[12] * b[4] - m[13] * b[2] + m[15] * b[0]) * d;
  o[11] = (m[9] * b[2] - m[8] * b[4] - m[11] * b[0]) * d;
  o[12] = (m[5] * c[1] - m[4] * c[3] - m[6] * c[0]) * d;
  o[13] = (m[0] * c[3] - m[1] * c[1] + m[2] * c[0]) * d;
  o[14] = (m[13] * b[1] - m[12] * b[3] - m[14] * b[0]) * d;
  o[15] = (m[8] * b[3] - m[9] * b[1] + m[10] * b[0]) * d;
  return o;
}
/** Left, right, bottom, top and near planes, normalised. */
export function planes(vp: M4, out: Float32Array) {
  const row = (i: number) => [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
  const [x, y, , w] = [row(0), row(1), row(2), row(3)];
  [
    [x, 1],
    [x, -1],
    [y, 1],
    [y, -1],
  ].forEach(([r, s], i) => {
    const p = [0, 1, 2, 3].map((k) => w[k] + (r as number[])[k] * (s as number)),
      l = Math.hypot(p[0], p[1], p[2]);
    for (let k = 0; k < 4; k++) out[i * 4 + k] = p[k] / l;
  });
  const l = Math.hypot(w[0], w[1], w[2]);
  for (let k = 0; k < 4; k++) out[16 + k] = w[k] / l;
}
export const hex = (h: string): V3 => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255) as V3;
};
export const toLinear = (c: V3): V3 => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as V3;
export const pack8 = (c: V3, a = 1) =>
  (Math.round(c[0] * 255) | (Math.round(c[1] * 255) << 8) | (Math.round(c[2] * 255) << 16) | (Math.round(a * 255) << 24)) >>> 0;
