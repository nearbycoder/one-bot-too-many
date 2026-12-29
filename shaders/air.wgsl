// Half-size passes over the finished picture: how enclosed each point is, how
// much light hangs in the air in front of it, and then both laid over the frame.
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@group(1) @binding(0) var depthMap: DEPTH;
@group(1) @binding(1) var zMap: texture_2d<f32>;
@group(1) @binding(2) var aMap: texture_2d<f32>;
@group(1) @binding(3) var bMap: texture_2d<f32>;
@group(1) @binding(4) var scene: texture_2d<f32>;
override STEPS: i32 = 16;
override RAYS: i32 = 10;
const NEAR = 0.12;
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: Out; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
fn far(d: f32) -> f32 { return NEAR / max(d, 0.000002); }
/// Of each four pixels keep the nearest or the furthest, in a checkerboard, so thin things survive.
@fragment fn shrink(v: Out) -> @location(0) vec4f {
  let p = vec2i(v.pos.xy) * 2; let a = textureLoad(depthMap, p, 0); let b = textureLoad(depthMap, p + vec2i(1, 0), 0); let c = textureLoad(depthMap, p + vec2i(0, 1), 0); let d = textureLoad(depthMap, p + vec2i(1, 1), 0);
  let odd = ((i32(v.pos.x) + i32(v.pos.y)) & 1) == 1; return vec4f(far(select(max(max(a, b), max(c, d)), min(min(a, b), min(c, d)), odd)));
}
/// View space from a pixel of the half-size depth.
fn place(q: vec2i, size: vec2i) -> vec3f {
  let p = clamp(q, vec2i(0), size - 1); let z = textureLoad(zMap, p, 0).x; let u = (vec2f(p) + 0.5) / vec2f(size) * 2.0 - 1.0;
  return vec3f(u.x * G.lens.x, -u.y * G.lens.y, -1.0) * z;
}
fn enclosed(q: vec2i, turn: f32) -> f32 {
  let size = vec2i(textureDimensions(zMap)); let p = place(q, size); let z = -p.z; if (z > 900.0) { return 1.0; }
  let l = p - place(q - vec2i(1, 0), size); let r = place(q + vec2i(1, 0), size) - p; let u = p - place(q - vec2i(0, 1), size); let d = place(q + vec2i(0, 1), size) - p;
  let n = normalize(cross(select(l, r, abs(r.z) < abs(l.z)), select(u, d, abs(d.z) < abs(u.z)))) * -1.0;
  // About a metre up close, wider from above, so buildings settle into the ground too.
  let R = clamp(z * 0.05, 0.55, 9.0); let px = min(R / z / G.lens.y * f32(size.y) * 0.5, 72.0); var s = 0.0;
  for (var i = 0; i < RAYS; i++) {
    let e = spiral(i, RAYS, turn * 6.283) * px; let k = place(q + vec2i(round(e)), size) - p; let k2 = dot(k, k); let h = dot(k, n) - 0.012 * z * 0.12 - 0.01;
    let f = max(0.0, 1.0 - k2 / (R * R)); s += f * f * max(h, 0.0) / sqrt(k2 + 0.0001);
  }
  return pow(clamp(1.0 - s * 2.3 / f32(RAYS), 0.0, 1.0), 1.5);
}
/// Lamps light the air under them.
fn lampAir(p: vec3f) -> vec3f {
  if (G.misc.y < 0.03 || max(abs(p.x), abs(p.z)) > 318.0 || p.y > 9.0) { return vec3f(0.0); }
  let q = vec2f(-286.7) + round((p.xz + 286.7) / 44.0) * 44.0; let on = textureSampleLevel(townMap, smooth_, (q + 2.6 + 320.0) / 640.0, 0.0).r;
  let d = vec3f(q.x + 0.7, 4.9, q.y + 0.7) - p; let r = length(d); let cone = smoothstep(0.42, 0.85, d.y / max(r, 0.01)) + 0.12;
  return vec3f(1.0, 0.68, 0.34) * on * G.misc.y * cone * 15.0 / (r * r + 0.9);
}
struct Two { @location(0) air: vec4f, @location(1) shade: vec4f };
/// Walk from the eye to the surface. At each step: how thick is the air, and can the sun see it?
@fragment fn gather(v: Out) -> Two {
  let q = vec2i(v.pos.xy); let turn = ign(v.pos.xy); let z = textureLoad(zMap, q, 0).x;
  let a = G.invViewProj * vec4f(v.uv.x * 2.0 - 1.0, 1.0 - v.uv.y * 2.0, 0.5, 1.0); let ray = a.xyz / a.w - G.eye.xyz; let dir = normalize(ray);
  let along = z / max(dot(dir, G.gaze.xyz), 0.1); let end = min(along, G.view.w * 1.15);
  var T = 1.0; var c = vec3f(0.0); var last = 0.0; let mist = G.air.x; let t = G.eye.w;
  let mu = dot(dir, G.sun.xyz); let phase = 0.26 + min(0.42 * 0.51 / pow(1.49 - 1.4 * mu, 1.5), 1.9);
  let soft = mix(G.skyLow.rgb, G.skyTop.rgb, 0.4) * 0.42;
  for (var i = 0; i < STEPS; i++) {
    let k = (f32(i) + turn) / f32(STEPS); let s = k * k * end; let e = (f32(i) + 1.0) / f32(STEPS); let ds = e * e * end - last; last = e * e * end;
    let p = G.eye.xyz + dir * s; let h = max(p.y + 1.0, 0.0);
    let roll = textureSampleLevel(detail, tile_, p.xz * 0.009 + vec2f(t * 0.0021, t * 0.0013) + p.y * 0.006, 10, 1.0);
    let den = 0.00022 * exp(-h * 0.012) * (1.0 - G.air.y) + mist * exp(-h * 0.085) * (0.15 + smoothstep(0.3, 0.75, roll.r) * 1.5) + mist * 0.015;
    let lit = shadowQuick(p); let got = 1.0 - exp(-den * ds);
    c += T * got * (G.sunColor.rgb * phase * lit + soft * min(1.0, mist * 60.0) + lampAir(p) * min(3.0, 0.02 / den)); T *= 1.0 - got * min(1.0, mist * 60.0);
  }
  return Two(vec4f(c, T), vec4f(enclosed(q, turn)));
}
/// Four by four, the size of the dither, skipping anything at another depth.
@fragment fn smear(v: Out) -> Two {
  let q = vec2i(v.pos.xy); let size = vec2i(textureDimensions(zMap)) - 1; let z = textureLoad(zMap, q, 0).x; var a = vec4f(0.0); var b = 0.0; var w = 0.0001; var wb = 0.0001;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let p = clamp(q + vec2i(x, y), vec2i(0), size); let e = textureLoad(zMap, p, 0).x; let g = (1.0 - 0.28 * abs(f32(x))) * (1.0 - 0.28 * abs(f32(y)));
    let k = g * max(0.0, 1.0 - abs(e - z) / (0.06 * z + 0.05)); let m = g * max(0.02, 1.0 - abs(e - z) / (0.5 * z)); a += textureLoad(aMap, p, 0) * m; w += m; b += textureLoad(bMap, p, 0).x * k; wb += k;
  } }
  return Two(a / w, vec4f(b / wb));
}
@fragment fn lay(v: Out) -> @location(0) vec4f {
  let p = vec2i(v.pos.xy); let c = textureLoad(scene, p, 0); let z = far(textureLoad(depthMap, p, 0)); let size = vec2i(textureDimensions(zMap)) - 1;
  let u = v.pos.xy * 0.5 - 0.5; let i = vec2i(floor(u)); let f = fract(u); var a = vec4f(0.0); var b = 0.0; var w = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let q = clamp(i + o, vec2i(0), size); let e = textureLoad(zMap, q, 0).x; let g = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y));
    let m = (g + 0.01) / (0.02 + abs(e - z) / z); a += textureLoad(aMap, q, 0) * m; b += textureLoad(bMap, q, 0).x * m; w += m;
  }
  a /= w; b /= w;
  // Skylight is what gets lost in corners. Colour bounces back in from bright surfaces.
  let shade = mix(1.0, b, clamp(c.a * 0.92 + 0.08, 0.0, 1.0) * step(z, 899.0));
  return vec4f(c.rgb * shade * a.a + a.rgb, 1.0);
}
