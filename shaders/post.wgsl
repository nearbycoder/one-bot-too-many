struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
struct P { px: vec2f, bloom: f32, exposure: f32, sat: f32, vignette: f32, time: f32, fxaa: f32, fade: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> U: P;
@group(0) @binding(3) var bloomTex: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: Out; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0.0).rgb; }
/// Plain halving, for blurred reflections.
@fragment fn halve(v: Out) -> @location(0) vec4f {
  let e = U.px * 0.75; return vec4f((tap(v.uv + e * vec2f(-1, -1)) + tap(v.uv + e * vec2f(1, -1)) + tap(v.uv + e * vec2f(-1, 1)) + tap(v.uv + e * vec2f(1, 1))) * 0.25, 1.0);
}
// Bloom. Each block of four is weighed by its brightness first, so one hot
// pixel cannot flicker, and only light past white spreads.
fn soft(c: vec3f) -> vec4f { let k = 1.0 / (1.0 + max(c.r, max(c.g, c.b))); return vec4f(c * k, k); }
fn block(uv: vec2f) -> vec4f { let e = U.px; return soft((tap(uv + e * vec2f(-1, -1)) + tap(uv + e * vec2f(1, -1)) + tap(uv + e * vec2f(-1, 1)) + tap(uv + e * vec2f(1, 1))) * 0.25); }
@fragment fn bright(v: Out) -> @location(0) vec4f {
  let e = U.px; let s = block(v.uv) * 4.0 + block(v.uv + e * vec2f(-2, -2)) + block(v.uv + e * vec2f(2, -2)) + block(v.uv + e * vec2f(-2, 2)) + block(v.uv + e * vec2f(2, 2));
  let c = min(s.rgb / s.w, vec3f(40.0)); let l = max(c.r, max(c.g, c.b)) * U.exposure; let knee = clamp(l - 0.85, 0.0, 0.9); let k = max(knee * knee / 1.8, l - 1.3) / max(l, 0.001);
  return vec4f(c * k + c * 0.012, 1.0);
}
@fragment fn down(v: Out) -> @location(0) vec4f {
  let e = U.px; let a = (tap(v.uv + e * vec2f(-1, -1)) + tap(v.uv + e * vec2f(1, -1)) + tap(v.uv + e * vec2f(-1, 1)) + tap(v.uv + e * vec2f(1, 1))) * 0.125;
  let b = (tap(v.uv + e * vec2f(-2, -2)) + tap(v.uv + e * vec2f(2, -2)) + tap(v.uv + e * vec2f(-2, 2)) + tap(v.uv + e * vec2f(2, 2))) * 0.03125;
  let c = (tap(v.uv + e * vec2f(0, -2)) + tap(v.uv + e * vec2f(0, 2)) + tap(v.uv + e * vec2f(-2, 0)) + tap(v.uv + e * vec2f(2, 0))) * 0.0625;
  return vec4f(a + b + c + tap(v.uv) * 0.125, 1.0);
}
@fragment fn up(v: Out) -> @location(0) vec4f {
  let e = U.px; let a = tap(v.uv + e * vec2f(-1, -1)) + tap(v.uv + e * vec2f(1, -1)) + tap(v.uv + e * vec2f(-1, 1)) + tap(v.uv + e * vec2f(1, 1));
  let b = tap(v.uv + e * vec2f(0, -1)) + tap(v.uv + e * vec2f(0, 1)) + tap(v.uv + e * vec2f(-1, 0)) + tap(v.uv + e * vec2f(1, 0)); return vec4f((a + b * 2.0 + tap(v.uv) * 4.0) / 16.0 * 0.86, 1.0);
}
/// ACES filmic: the reference rendering and display transforms, as fitted by Stephen Hill.
fn aces(c: vec3f) -> vec3f {
  let a = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  let b = (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.4329510) + 0.238081);
  return clamp(mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * b, vec3f(0.0), vec3f(1.0));
}
fn lum(c: vec3f) -> f32 { let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)) * U.exposure; return sqrt(l / (1.0 + l)); }
/// Smooth stair-steps where there is no multisampling to do it.
fn smoothed(uv: vec2f) -> vec3f {
  let e = U.px; let m = tap(uv); if (U.fxaa < 0.5) { return m; }
  let nw = lum(tap(uv + e * vec2f(-1, -1))); let ne = lum(tap(uv + e * vec2f(1, -1))); let sw = lum(tap(uv + e * vec2f(-1, 1))); let se = lum(tap(uv + e * vec2f(1, 1))); let mm = lum(m);
  let lo = min(mm, min(min(nw, ne), min(sw, se))); let hi = max(mm, max(max(nw, ne), max(sw, se))); if (hi - lo < max(0.04, hi * 0.12)) { return m; }
  var d = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); let k = max((nw + ne + sw + se) * 0.03, 0.008); d = clamp(d / (min(abs(d.x), abs(d.y)) + k), vec2f(-8.0), vec2f(8.0)) * e;
  let a = 0.5 * (tap(uv + d * (1.0 / 3.0 - 0.5)) + tap(uv + d * (2.0 / 3.0 - 0.5))); let b = a * 0.5 + 0.25 * (tap(uv - d * 0.5) + tap(uv + d * 0.5)); let l = lum(b);
  return select(b, a, l < lo || l > hi);
}
@fragment fn final_(v: Out) -> @location(0) vec4f {
  var c = smoothed(v.uv);
  let b = textureSampleLevel(bloomTex, smp, v.uv, 0.0).rgb;
  c = (c + b * U.bloom) * U.exposure;
  let q = v.uv - 0.5; c *= 1.0 - dot(q, q) * U.vignette;
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)); c = max(mix(vec3f(l), c, U.sat * 1.14), vec3f(0.0));
  c = aces(c * 1.2);
  c = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308));
  let n = fract(sin(dot(v.pos.xy + U.time, vec2f(12.9898, 78.233))) * 43758.5453); c += (n - 0.5) / 200.0;
  return vec4f(mix(c, U.fade.rgb, U.fade.a), 1.0);
}
