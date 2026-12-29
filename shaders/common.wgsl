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
};
@group(0) @binding(0) var<uniform> G: Globals;
@group(0) @binding(1) var shadowMap: texture_depth_2d_array;
@group(0) @binding(2) var shadowCmp: sampler_comparison;
@group(0) @binding(3) var townMap: texture_2d<f32>;
@group(0) @binding(4) var smooth_: sampler;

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

fn shadowAt(p: vec3f, n: vec3f) -> f32 {
  if (G.misc.w < 0.5 || G.sun.w < 0.01) { return 1.0; }
  let q = p + n * 0.06;
  let a = G.sun0 * vec4f(q, 1.0);
  let b = G.sun1 * vec4f(p + n * 0.35, 1.0);
  let inA = all(abs(a.xy) < vec2f(0.96)) && a.z > 0.0 && a.z < 1.0;
  let inB = all(abs(b.xy) < vec2f(0.98)) && b.z > 0.0 && b.z < 1.0;
  var s = 0.0;
  let px = 1.0 / vec2f(textureDimensions(shadowMap));
  let c = select(b, a, inA);
  let layer = select(1, 0, inA);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  let spin = hash21(floor(p.xz * 37.0) + p.y) * 0.0;
  let o = array<vec2f, 5>(vec2f(0, 0), vec2f(-1.3, -0.4), vec2f(0.4, -1.3), vec2f(1.3, 0.4), vec2f(-0.4, 1.3));
  for (var i = 0; i < 5; i++) { s += textureSampleCompareLevel(shadowMap, shadowCmp, uv + (o[i] + spin) * px, layer, c.z); }
  s *= 0.2;
  if (!inA && !inB) { return 1.0; }
  return s;
}

fn skyColor(d: vec3f) -> vec3f {
  let h = clamp(d.y, -0.2, 1.0);
  let k = pow(1.0 - clamp(h, 0.0, 1.0), 3.2);
  var c = mix(G.skyTop.rgb, G.skyLow.rgb, k);
  let s = max(dot(d, G.sun.xyz), 0.0);
  c += G.sunColor.rgb * (pow(s, 7.0) * 0.10 + pow(s, 60.0) * 0.16) * (1.0 - G.misc.y * 0.7);
  if (d.y < 0.0) { c = mix(c, G.ground.rgb * 0.55, clamp(-d.y * 4.0, 0.0, 0.85)); }
  return c;
}

/// Street lamps stand on a known grid, so any surface can find its own.
fn lamps(p: vec3f, n: vec3f) -> vec3f {
  if (G.misc.y < 0.03 || max(abs(p.x), abs(p.z)) > 318.0) { return vec3f(0.0); }
  let q = vec2f(-286.7) + round((p.xz + 286.7) / 44.0) * 44.0;
  let on = textureSampleLevel(townMap, smooth_, (q + 2.6 + 320.0) / 640.0, 0.0).r;
  let d = vec3f(q.x + 0.7, 0.0, q.y + 0.7) - vec3f(p.x, 0.0, p.z);
  let r2 = dot(d, d) + 7.0;
  let l = normalize(d + vec3f(0.0, 4.2, 0.0));
  return vec3f(1.0, 0.72, 0.38) * on * G.misc.y * (0.35 + 0.65 * max(dot(n, l), 0.0)) * 26.0 / (r2 + r2 * r2 * 0.012);
}

struct Surface { albedo: vec3f, rough: f32, metal: f32, ao: f32, glow: vec3f, thin: f32 };
fn light(s: Surface, p: vec3f, n: vec3f) -> vec3f {
  let v = normalize(G.eye.xyz - p);
  let l = G.sun.xyz;
  let nl = dot(n, l);
  let lit = shadowAt(p, n);
  let wrap = max(mix(nl, nl * 0.5 + 0.5, s.thin), 0.0);
  let h = normalize(v + l);
  let nh = max(dot(n, h), 0.0); let nv = max(dot(n, v), 0.02);
  let a = max(s.rough * s.rough, 0.02); let a2 = a * a;
  let dn = nh * nh * (a2 - 1.0) + 1.0;
  let spec = a2 / (dn * dn) * 0.25 / max(0.2, max(dot(l, h), 0.1));
  let f0 = mix(vec3f(0.04), s.albedo, s.metal);
  let f = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0) * (1.0 - s.rough * 0.8);
  let diffuse = s.albedo * (1.0 - s.metal * 0.85);
  let sky = mix(G.ground.rgb, mix(G.skyLow.rgb, G.skyTop.rgb, 0.45), n.y * 0.5 + 0.5);
  var c = diffuse * (sky * s.ao * 1.02 + G.sunColor.rgb * wrap * lit * mix(1.0, s.ao, 0.35));
  c += G.sunColor.rgb * f0 * min(spec, 12.0) * max(nl, 0.0) * lit;
  let r = reflect(-v, n);
  c += skyColor(vec3f(r.x, abs(r.y) * 0.9 + 0.05, r.z)) * f * (0.35 + 0.65 * s.metal) * (1.0 - s.rough * 0.75) * s.ao;
  c += (diffuse + f0 * 0.6) * lamps(p, n) * (0.5 + 0.5 * s.ao);
  return c + s.glow;
}
fn haze(c: vec3f, p: vec3f) -> vec3f {
  let d = p - G.eye.xyz;
  let m = length(d);
  let dir = d / max(m, 0.001);
  // Thicker near the ground, so peaks and masts rise out of it.
  let low = exp(-max(min(p.y, G.eye.y) + 8.0, 0.0) * 0.011);
  let f = 1.0 - exp(-pow(m * G.ground.w * (0.35 + 0.65 * low), 1.25));
  let far = skyColor(normalize(vec3f(dir.x, max(dir.y, 0.015) + 0.02, dir.z)));
  return mix(c, far, clamp(f, 0.0, 1.0));
}
