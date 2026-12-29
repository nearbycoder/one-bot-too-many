diagnostic(off, derivative_uniformity);
struct Globals {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  sun0: mat4x4f,
  sun1: mat4x4f,
  eye: vec4f,        // xyz, time
  sun: vec4f,        // direction to the light, strength
  sunColor: vec4f,
  skyTop: vec4f,
  skyLow: vec4f,
  ground: vec4f,     // bounce colour, fog density
  misc: vec4f,       // green, night, exposure, shadows on
  brush: vec4f,      // x, z, radius, on
  view: vec4f,       // width, height, shadow radius near, far
  tone: vec4f,       // planet tint, saturation
  extra: vec4f,      // mark, power, storm, seed
  cargo: array<vec4f, 32>,
  mirrorVP: mat4x4f,
  mirror: vec4f,     // its height, how much, unused, water (1) or yard (0)
  air: vec4f,        // mist, clear air (for studio pictures)
  lens: vec4f,       // half width and height of the view one metre away
  gaze: vec4f,       // the way the camera looks
};
@group(0) @binding(0) var<uniform> G: Globals;
@group(0) @binding(1) var shadowMap: texture_depth_2d_array;
@group(0) @binding(2) var shadowCmp: sampler_comparison;
@group(0) @binding(3) var townMap: texture_2d<f32>;
@group(0) @binding(4) var smooth_: sampler;
@group(0) @binding(5) var detail: texture_2d_array<f32>;
@group(0) @binding(6) var tile_: sampler;
@group(0) @binding(7) var mirrorMap: texture_2d<f32>;
override TAPS: i32 = 12;
const WATER = -7.0;
/// Pixel being shaded, for dither.
var<private> PX: vec2f;
/// The surface as modelled, before any bumps.
var<private> FACE: vec3f;

fn hash21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1, 0)), u.x), mix(hash21(i + vec2f(0, 1)), hash21(i + vec2f(1, 1)), u.x), u.y);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash31(i), hash31(i + vec3f(1, 0, 0)), u.x), mix(hash31(i + vec3f(0, 1, 0)), hash31(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash31(i + vec3f(0, 0, 1)), hash31(i + vec3f(1, 0, 1)), u.x), mix(hash31(i + vec3f(0, 1, 1)), hash31(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm2(p: vec2f) -> f32 {
  var s = 0.0; var a = 0.5; var q = p;
  for (var i = 0; i < 4; i++) { s += vnoise(q) * a; a *= 0.5; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q; }
  return s;
}
fn linear(c: vec3f) -> vec3f { return c * c * (c * 0.305306 + 0.682171) + c * 0.012523; }

fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn spiral(i: i32, n: i32, turn: f32) -> vec2f {
  let r = sqrt((f32(i) + 0.5) / f32(n)); let a = f32(i) * 2.399963 + turn; return vec2f(cos(a), sin(a)) * r;
}
/// How much sun arrives, and how many metres of matter it came through.
/// Shadows start sharp where things touch and soften with distance.
fn shadowAt(p: vec3f, n: vec3f) -> vec2f {
  if (G.misc.w < 0.5 || G.sun.w < 0.01) { return vec2f(1.0, 0.0); }
  let a = G.sun0 * vec4f(p + n * (0.03 + G.view.z * 0.0011), 1.0);
  let b = G.sun1 * vec4f(p + n * (0.06 + G.view.w * 0.0016), 1.0);
  let turn = ign(PX);
  let edge = max(abs(a.x), abs(a.y));
  let inA = edge < 0.93 - turn * 0.1 && a.z > 0.0 && a.z < 1.0;
  if (!inA && !(max(abs(b.x), abs(b.y)) < 0.98 && b.z > 0.0 && b.z < 1.0)) { return vec2f(1.0, 0.0); }
  let c = select(b, a, inA); let layer = select(1, 0, inA); let reach = select(G.view.w, G.view.z, inA);
  let size = f32(textureDimensions(shadowMap).x); let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  let metre = size / (2.0 * reach);
  // Average the things in the way: the further off they are, the wider the blur.
  let look = clamp(0.55 * metre, 2.0, 22.0); var sum = 0.0; var hits = 0.0;
  for (var i = 0; i < TAPS / 2 + 1; i++) {
    let q = clamp(vec2i(uv * size + spiral(i, TAPS / 2 + 1, turn * 6.283) * look), vec2i(0), vec2i(i32(size) - 1));
    let z = textureLoad(shadowMap, q, layer, 0); if (z > c.z + 0.00002) { sum += z; hits += 1.0; }
  }
  if (hits < 0.5) { return vec2f(1.0, 0.0); }
  let gap = (sum / hits - c.z) * reach * 8.0;
  if (hits > f32(TAPS / 2) + 0.5) { return vec2f(0.0, gap); }
  let r = clamp(gap * 0.05 * metre, 1.1, 24.0) / size; var s = 0.0;
  for (var i = 0; i < TAPS; i++) { s += textureSampleCompareLevel(shadowMap, shadowCmp, uv + spiral(i, TAPS, turn * 6.283) * r, layer, c.z); }
  return vec2f(s / f32(TAPS), gap);
}
fn shadowQuick(p: vec3f) -> f32 {
  if (G.misc.w < 0.5) { return 1.0; }
  let a = G.sun0 * vec4f(p, 1.0); let b = G.sun1 * vec4f(p, 1.0); let inA = max(abs(a.x), abs(a.y)) < 0.98 && a.z > 0.0 && a.z < 1.0;
  if (!inA && !(max(abs(b.x), abs(b.y)) < 0.98 && b.z > 0.0 && b.z < 1.0)) { return 1.0; }
  let c = select(b, a, inA); return textureSampleCompareLevel(shadowMap, shadowCmp, c.xy * vec2f(0.5, -0.5) + 0.5, select(1, 0, inA), c.z);
}

fn skyColor(d: vec3f) -> vec3f {
  let h = clamp(d.y, -0.2, 1.0);
  let k = pow(1.0 - clamp(h, 0.0, 1.0), 3.2);
  var c = mix(G.skyTop.rgb, G.skyLow.rgb, k);
  let s = max(dot(d, G.sun.xyz), 0.0);
  c += G.sunColor.rgb * (pow(s, 7.0) * 0.08 + pow(s, 60.0) * 0.14 + pow(s, 700.0) * 0.5) * (1.0 - G.misc.y * 0.7);
  if (d.y < 0.0) { c = mix(c, G.ground.rgb * 0.55, clamp(-d.y * 4.0, 0.0, 0.85)); }
  return c;
}

/// Sunlight focused by the surface, seen on whatever lies below it.
fn caustics(p: vec3f) -> f32 {
  let t = G.eye.w; let q = p.xz + G.sun.xz / max(G.sun.y, 0.25) * (WATER - p.y); let far = max(log2(distance(p, G.eye.xyz) * 0.12), 0.0);
  let a = textureSampleLevel(detail, tile_, q * 0.19 + vec2f(t * 0.021, t * 0.013), 9, far).a; let b = textureSampleLevel(detail, tile_, q * vec2f(-0.153, 0.167) + vec2f(t * 0.017, -t * 0.019), 9, far).a;
  return min(a, b) * 2.6 + a * b * 3.0;
}
/// Looking down through water: red goes first, then everything, into the colour of the deep.
fn deepColor() -> vec3f { return mix(vec3f(0.045, 0.075, 0.055), vec3f(0.01, 0.105, 0.115), G.misc.x * 0.8 + 0.2) * (0.08 + 0.92 * G.sun.w * (1.0 - G.misc.y * 0.7)); }
fn submerge(c: vec3f, p: vec3f) -> vec3f {
  let down = WATER - p.y; if (down <= 0.0) { return c; }
  let v = normalize(G.eye.xyz - p); let path = down / sqrt(1.0 - (1.0 - v.y * v.y) * 0.565);
  let t = exp(-path * mix(vec3f(0.42, 0.24, 0.3), vec3f(0.46, 0.13, 0.12), clamp(G.misc.x + 0.35, 0.0, 1.0)));
  return c * t + deepColor() * (1.0 - t);
}

/// Street lamps stand on a known grid, so any surface can find its own.
fn lamps(p: vec3f, n: vec3f) -> vec3f {
  if (G.misc.y < 0.03 || max(abs(p.x), abs(p.z)) > 318.0) { return vec3f(0.0); }
  let q = vec2f(-286.7) + round((p.xz + 286.7) / 44.0) * 44.0;
  let on = textureSampleLevel(townMap, smooth_, (q + 2.6 + 320.0) / 640.0, 0.0).r;
  let d = vec3f(q.x + 0.7, 0.0, q.y + 0.7) - vec3f(p.x, 0.0, p.z);
  let r2 = dot(d, d) + 7.0;
  let l = normalize(d + vec3f(0.0, 4.2, 0.0));
  return vec3f(1.0, 0.72, 0.38) * on * G.misc.y * (0.3 + 0.7 * max(dot(n, l), 0.0)) * 52.0 / (r2 + r2 * r2 * 0.01);
}

/// One surface, ready to be lit. `thin` lets light through, `coat` is a clear varnish,
/// `mirror` mixes in the real reflection, `rim` is how much the outline catches the sky.
struct Surface { albedo: vec3f, rough: f32, metal: f32, ao: f32, glow: vec3f, thin: f32, coat: f32, mirror: f32, rim: f32, through: vec3f };
fn plain(albedo: vec3f, rough: f32, ao: f32) -> Surface { return Surface(albedo, rough, 0.0, ao, vec3f(0.0), 0.0, 0.0, 0.0, 0.0, albedo); }
fn ggx(nh: f32, nl: f32, nv: f32, rough: f32) -> f32 {
  let a = max(rough * rough, 0.004); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let k = a * 0.5;
  return min(a2 / (3.14159 * d * d) * 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)), 40.0);
}
/// What a surface sees of its surroundings: sharp sky when polished, soft light when rough.
fn around(r: vec3f, rough: f32) -> vec3f {
  let up = vec3f(r.x, max(r.y, 0.0) * 0.95 + 0.03, r.z);
  let land = G.ground.rgb * 0.6 * (0.35 + 0.65 * G.sun.w * (1.0 - G.misc.y)) + G.skyLow.rgb * 0.1;
  let sharp = mix(land, skyColor(up), smoothstep(-0.05 - rough * 0.5, 0.05 + rough * 0.5, r.y));
  let soft = mix(G.ground.rgb, mix(G.skyLow.rgb, G.skyTop.rgb, 0.45), r.y * 0.5 + 0.5);
  return mix(sharp, soft, smoothstep(0.25, 0.95, rough));
}
fn reflection(p: vec3f, n: vec3f, rough: f32) -> vec4f {
  let c = G.mirrorVP * vec4f(p.x + n.x * 1.4, p.y, p.z + n.z * 1.4, 1.0); if (c.w < 0.05) { return vec4f(0.0); }
  let q = c.xy / c.w; let e = 1.0 - smoothstep(0.86, 1.0, max(abs(q.x), abs(q.y)));
  return vec4f(textureSampleLevel(mirrorMap, smooth_, q * vec2f(0.5, -0.5) + 0.5, 0.6 + rough * 5.4).rgb, e * G.mirror.y);
}
/// Colour in rgb. Alpha says what share of it is skylight, which screen-space occlusion may take away.
fn light(raw: Surface, p: vec3f, n: vec3f) -> vec4f {
  var s = raw; s.ao = clamp(s.ao, 0.0, 1.0); s.albedo = max(s.albedo, vec3f(0.0));
  let v = normalize(G.eye.xyz - p);
  let l = G.sun.xyz; var sun = G.sunColor.rgb;
  let nl = min(dot(n, l), dot(n, l) * 0.35 + max(dot(FACE, l), 0.0) * 1.6); let nv = max(dot(n, v), 0.03); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  var hit = vec2f(0.0); if (nl > 0.0 || s.thin > 0.0) { hit = shadowAt(p, FACE); } let lit = hit.x;
  if (p.y < WATER) { let d = WATER - p.y; sun *= mix(1.0, 0.45 + caustics(p) * 1.5, smoothstep(0.0, 0.35, d)) * exp(-d * vec3f(0.16, 0.05, 0.05)); }
  // Bumps smaller than a pixel become roughness instead of sparkle.
  let dx = dpdx(n); let dy = dpdy(n); let rough = sqrt(min(1.0, s.rough * s.rough + min(0.5 * (dot(dx, dx) + dot(dy, dy)), 0.18)));
  let f0 = mix(vec3f(0.04), s.albedo, s.metal); let diffuse = s.albedo * (1.0 - s.metal);
  let fs = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  let direct = diffuse * max(nl, 0.0) * mix(1.0, s.ao, 0.3) + fs * ggx(nh, max(nl, 0.0), nv, rough) * 3.14159 * max(nl, 0.0);
  var c = sun * direct * lit;
  // Subsurface: light that went in at the back comes out here, less of it the thicker the thing is.
  if (s.thin > 0.0) {
    let deep = exp(-hit.y * vec3f(1.5, 1.1, 1.9)); let back = pow(clamp(dot(v, -normalize(l + n * 0.35)), 0.0, 1.0), 3.0) * 1.5;
    let wrap = clamp((nl + 0.6) / 1.6, 0.0, 1.0) - max(nl, 0.0);
    c += sun * s.through * s.thin * (back + wrap * 0.75 + max(-nl, 0.0) * 0.3) * mix(deep, vec3f(1.0), lit) * (0.45 + 0.55 * s.ao);
  }
  // Skylight and bounce.
  let sky = mix(G.ground.rgb, mix(G.skyLow.rgb, G.skyTop.rgb, 0.45), n.y * 0.5 + 0.5);
  let bounce = sqrt(s.ao) * s.ao; let occ = mix(vec3f(s.ao * bounce), vec3f(s.ao), s.albedo);
  var soft = diffuse * sky * occ * 1.05;
  let r = reflect(-v, n); let e1 = vec4f(-1.0, -0.0275, -0.572, 0.022) * rough + vec4f(1.0, 0.0425, 1.04, -0.04);
  let e2 = min(e1.x * e1.x, exp2(-9.28 * nv)) * e1.x + e1.y; let env = vec2f(-1.04, 1.04) * e2 + e1.zw;
  let open = clamp(pow(nv + s.ao, exp2(-16.0 * rough - 1.0)) - 1.0 + s.ao, 0.0, 1.0);
  var seen = around(r, rough);
  if (s.mirror > 0.0) { let m = reflection(p, n, rough); seen = mix(seen, m.rgb, m.a * s.mirror); }
  soft += seen * (f0 * env.x + env.y) * open;
  if (s.coat > 0.0) { let f = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * s.coat; soft = soft * (1.0 - f) + around(r, 0.12) * f * open; c += sun * ggx(nh, max(nl, 0.0), nv, 0.16) * 0.12 * s.coat * max(nl, 0.0) * lit; }
  // Rim: outlines catch the sky, and the sun when it is behind them.
  if (s.rim > 0.0) { let k = pow(1.0 - nv, 3.5) * s.rim * s.ao; soft += (mix(G.skyLow.rgb, G.skyTop.rgb, 0.35) * (0.55 + 0.45 * n.y) + s.albedo * 0.12) * k; c += sun * k * pow(clamp(dot(-v, l) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.8 * mix(0.25, 1.0, lit); }
  c += (diffuse + f0 * 0.6) * lamps(p, n) * (0.5 + 0.5 * s.ao) + s.glow;
  let all = c + soft; let w = vec3f(0.3, 0.6, 0.1);
  return vec4f(all, clamp(dot(soft, w) / max(dot(all, w), 0.0001), 0.0, 1.0));
}
/// The short version, for things seen in a reflection.
fn lightQuick(albedo: vec3f, ao: f32, glow: vec3f, p: vec3f, n: vec3f) -> vec3f {
  let sky = mix(G.ground.rgb, mix(G.skyLow.rgb, G.skyTop.rgb, 0.45), n.y * 0.5 + 0.5);
  return albedo * (sky * ao + G.sunColor.rgb * max(dot(n, G.sun.xyz), 0.0) * shadowQuick(p + n * 0.3) + lamps(p, n)) + glow;
}

/// Bend a normal by a library surface laid on the plane the face points along.
/// The tilt is found on the object, then carried to the world with the surface.
struct Bump { n: vec3f, rough: f32, tone: f32 };
var<private> PDX: vec3f; var<private> PDY: vec3f; var<private> ODX: vec3f; var<private> ODY: vec3f;
fn frame(p: vec3f, o: vec3f, n: vec3f, at: vec4f) { FACE = n; PX = at.xy; PDX = dpdx(p); PDY = dpdy(p); ODX = dpdx(o); ODY = dpdy(o); }
fn bumpy(layer: i32, scale: f32, amount: f32, o: vec3f, n: vec3f, on: vec3f) -> Bump {
  let px = PDX; let py = PDY; let ox = ODX; let oy = ODY;
  // One pixel already covers a good part of the tile: its average will do.
  if (min(dot(ox, ox), dot(oy, oy)) * scale * scale > 0.014) { return Bump(n, 0.6, 0.62); }
  var w = pow(abs(on), vec3f(6.0)); w /= w.x + w.y + w.z + 0.0001;
  var g = vec3f(0.0); var rest = vec2f(0.0);
  if (w.x > 0.04) { let t = textureSampleGrad(detail, tile_, o.zy * scale, layer, ox.zy * scale, oy.zy * scale); g += vec3f(0.0, t.y * 2.0 - 1.0, t.x * 2.0 - 1.0) * w.x; rest += t.zw * w.x; } else { rest += vec2f(0.5) * w.x; }
  if (w.y > 0.04) { let t = textureSampleGrad(detail, tile_, o.xz * scale, layer, ox.xz * scale, oy.xz * scale); g += vec3f(t.x * 2.0 - 1.0, 0.0, t.y * 2.0 - 1.0) * w.y; rest += t.zw * w.y; } else { rest += vec2f(0.5) * w.y; }
  if (w.z > 0.04) { let t = textureSampleGrad(detail, tile_, o.xy * scale, layer, ox.xy * scale, oy.xy * scale); g += vec3f(t.x * 2.0 - 1.0, t.y * 2.0 - 1.0, 0.0) * w.z; rest += t.zw * w.z; } else { rest += vec2f(0.5) * w.z; }
  let E = dot(ox, ox); let F = dot(ox, oy); let H = dot(oy, oy); let d = E * H - F * F; var out_ = n;
  if (d > E * H * 0.0004 && d > 0.0) {
    let a = dot(g, ox); let b = dot(g, oy); var q = (px * (a * H - b * F) + py * (b * E - a * F)) / d; let l = length(q);
    q *= min(1.0, 1.2 / max(l, 0.001)); out_ = normalize(n + q * amount);
  }
  return Bump(out_, rest.x, rest.y);
}
fn noiseAt(p: vec2f) -> vec4f { return textureSample(detail, tile_, p, 10); }

fn haze(raw: vec3f, p: vec3f) -> vec3f { return hazed(vec4f(raw, 1.0), p).rgb; }
fn hazed(raw: vec4f, p: vec3f) -> vec4f {
  let c = submerge(raw.rgb, p);
  let d = p - G.eye.xyz;
  let m = length(d);
  let dir = d / max(m, 0.001);
  // Thicker near the ground, so peaks and masts rise out of it.
  let low = exp(-max(min(p.y, G.eye.y) + 8.0, 0.0) * 0.011);
  let f = (1.0 - exp(-pow(m * G.ground.w * (0.35 + 0.65 * low), 1.25))) * (1.0 - G.air.y);
  let far = skyColor(normalize(vec3f(dir.x, max(dir.y, 0.015) + 0.02, dir.z)));
  return vec4f(mix(c, far, clamp(f, 0.0, 1.0)), raw.a * (1.0 - clamp(f, 0.0, 1.0)) * select(1.0, 0.3, p.y < WATER));
}
