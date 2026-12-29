// The material library. Twelve tiling surfaces, computed once at load: rg is a
// tangent-space normal, b is roughness around one half, a is colour and cavity.
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) layer: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) layer: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: Out; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); o.layer = layer; return o;
}
fn hash(p: vec2f, s: f32) -> vec2f {
  var q = fract(vec3f(p.xyx + s * 17.31) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy);
}
fn wrap(p: vec2f, n: vec2f) -> vec2f { return p - floor(p / n) * n; }
/// Value noise that repeats every n cells.
fn value(uv: vec2f, n: vec2f, s: f32) -> f32 {
  let p = uv * n; let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = hash(wrap(i, n), s).x; let b = hash(wrap(i + vec2f(1, 0), n), s).x; let c = hash(wrap(i + vec2f(0, 1), n), s).x; let d = hash(wrap(i + vec2f(1, 1), n), s).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm(uv: vec2f, n: vec2f, oct: i32, s: f32) -> f32 {
  var v = 0.0; var a = 0.5; var m = n; for (var i = 0; i < oct; i++) { v += value(uv, m, s + f32(i)) * a; m *= 2.0; a *= 0.5; } return v / (1.0 - pow(0.5, f32(oct)));
}
/// Nearest cell, second nearest, and the cell's own number.
fn cells(uv: vec2f, n: f32, s: f32) -> vec3f {
  let p = uv * n; let i = floor(p); let f = p - i; var a = 9.0; var b = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let h = hash(wrap(i + g, vec2f(n)), s); let d = length(g + 0.15 + h * 0.7 - f);
    if (d < a) { b = a; a = d; id = h.x; } else if (d < b) { b = d; }
  } }
  return vec3f(a, b, id);
}
/// Straight scratches: a few long thin lines at random angles in each cell.
fn scratch(uv: vec2f, n: f32, s: f32) -> f32 {
  let p = uv * n; let i = floor(p); var k = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = i + vec2f(f32(x), f32(y)); let h = hash(wrap(g, vec2f(n)), s); let e = hash(wrap(g, vec2f(n)), s + 3.0);
    let d = p - g - h; let a = e.x * 3.14159; let q = vec2f(dot(d, vec2f(cos(a), sin(a))), dot(d, vec2f(-sin(a), cos(a))));
    k = max(k, (1.0 - smoothstep(0.008, 0.026, abs(q.y + q.x * q.x * 0.12))) * smoothstep(0.75 * e.y + 0.1, 0.3 * e.y, abs(q.x)) * (0.35 + 0.65 * e.y));
  } }
  return k;
}
/// Height, roughness, colour. Heights are in tile units, so slopes come out right.
fn surface(k: u32, uv: vec2f) -> vec3f {
  let warp = uv + (vec2f(value(uv, vec2f(6.0), 90.0), value(uv, vec2f(6.0), 91.0)) - 0.5) * 0.09;
  switch k {
    case 0u: { // painted steel: orange peel, scuffs, dents
      let s = scratch(uv, 5.0, 1.0) * 0.7 + scratch(uv, 11.0, 2.0) * 0.5; let m = fbm(uv, vec2f(5.0), 4, 3.0);
      let d = smoothstep(0.34, 0.05, cells(uv, 5.0, 4.0).x);
      return vec3f(fbm(uv, vec2f(42.0), 2, 5.0) * 0.0016 - s * 0.0011 - d * d * 0.0034 + m * 0.0032, 0.36 + m * 0.26 + s * 0.26 + smoothstep(0.55, 0.75, fbm(uv, vec2f(9.0), 3, 6.0)) * 0.12, 0.8 + m * 0.2 + s * 0.2);
    }
    case 1u: { // bare metal: brushed one way, smudged by hands
      let b = value(uv, vec2f(3.0, 190.0), 7.0) * 0.6 + value(uv, vec2f(7.0, 256.0), 8.0) * 0.4; let s = scratch(uv, 7.0, 9.0); let m = fbm(uv, vec2f(4.0), 5, 10.0);
      return vec3f(b * 0.0011 - s * 0.0014 + m * 0.005, 0.24 + b * 0.18 + s * 0.2 + smoothstep(0.42, 0.7, m) * 0.34, 0.76 + b * 0.18 + m * 0.12);
    }
    case 2u: { // rock: strata, facets and cracks
      let c = cells(warp, 5.0, 11.0); let e = cells(warp + 0.31, 13.0, 12.0); let f = fbm(uv, vec2f(8.0), 6, 13.0);
      let g = fbm(warp, vec2f(3.0, 14.0), 5, 80.0); let open = smoothstep(0.42, 0.68, value(uv, vec2f(4.0), 81.0));
      let crack = (smoothstep(0.05, 0.0, c.y - c.x) + smoothstep(0.05, 0.0, e.y - e.x) * 0.5) * open;
      return vec3f((c.z * 0.007 + e.z * 0.003) * open + f * 0.052 + g * 0.018 - crack * 0.009, 0.62 + f * 0.2, 0.3 + f * 0.56 + g * 0.3 - crack * 0.2);
    }
    case 3u: { // soil: pebbles on packed dirt
      let a = cells(uv, 13.0, 14.0); let b = cells(uv + 0.17, 29.0, 15.0); let f = fbm(uv, vec2f(7.0), 6, 16.0);
      let p = sqrt(max(0.0, 1.0 - pow(a.x / (0.16 + 0.22 * a.z), 2.0))) * step(0.42, a.z); let q = sqrt(max(0.0, 1.0 - pow(b.x / (0.2 + 0.2 * b.z), 2.0))) * step(0.35, b.z);
      let rim = smoothstep(0.12, 0.0, abs(a.x - 0.16 - 0.22 * a.z)) * step(0.42, a.z);
      return vec3f(f * 0.034 + p * 0.012 + q * 0.005, 0.78 - p * 0.12 + f * 0.1, 0.42 + f * 0.42 - rim * 0.13 + smoothstep(0.0, 0.4, p) * (fract(a.z * 17.3) - 0.42) * 0.62 + smoothstep(0.0, 0.4, q) * (fract(b.z * 19.7) - 0.45) * 0.4);
    }
    case 4u: { // paving: pores, hairline cracks, stains
      let c = cells(warp, 3.0, 17.0); let f = fbm(uv, vec2f(5.0), 6, 18.0); let pore = smoothstep(0.24, 0.06, cells(uv, 42.0, 19.0).x) * step(0.6, value(uv, vec2f(42.0), 20.0));
      let crack = smoothstep(0.012, 0.0, c.y - c.x) * smoothstep(0.6, 0.8, value(uv, vec2f(5.0), 21.0));
      return vec3f(f * 0.009 + fbm(uv, vec2f(70.0), 2, 22.0) * 0.0022 - pore * 0.0026 - crack * 0.008, 0.46 + f * 0.26 + pore * 0.12, 0.58 + f * 0.42 - crack * 0.36 - pore * 0.16);
    }
    case 5u: { // rust: blisters and pits
      let f = fbm(warp, vec2f(9.0), 6, 23.0); let c = cells(warp, 24.0, 24.0); let pit = smoothstep(0.4, 0.1, c.x) * step(0.45, c.z);
      return vec3f(f * 0.03 - pit * 0.006, 0.72 + f * 0.22, 0.3 + f * 0.75 - pit * 0.16);
    }
    case 6u: { // grass: strokes laid every way, darker at the roots
      var h = 0.0; var tone = 0.0;
      for (var i = 0; i < 5; i++) {
        let v = vec2f(select(-1.0, 1.0, (i & 1) == 0), f32(i) - 2.0); let q = vec2f(uv.x * 1.0 + uv.y * v.y, uv.y);
        let n = value(q, vec2f(58.0 + f32(i) * 7.0, 11.0), 25.0 + f32(i)); let e = pow(1.0 - abs(n * 2.0 - 1.0), 2.4); if (e > h) { h = e; tone = value(q, vec2f(58.0 + f32(i) * 7.0, 3.0), 35.0 + f32(i)); }
      }
      let f = fbm(uv, vec2f(6.0), 4, 31.0); return vec3f(h * 0.011 + f * 0.03, 0.66 + f * 0.1 - h * 0.12, 0.2 + h * 0.36 + tone * 0.22 + f * 0.24);
    }
    case 7u: { // ice: slow swells, frozen veins, frost
      let c = cells(warp, 4.0, 32.0); let f = fbm(warp, vec2f(4.0), 5, 33.0); let v = smoothstep(0.05, 0.0, c.y - c.x); let frost = smoothstep(0.5, 0.75, fbm(uv, vec2f(14.0), 4, 34.0));
      return vec3f(f * 0.03 - v * 0.006 + frost * 0.004, 0.18 + frost * 0.5 + v * 0.2, 0.6 + f * 0.2 + v * 0.35 + frost * 0.2);
    }
    case 8u: { // water: chop
      let q = uv + (vec2f(value(uv, vec2f(5.0), 40.0), value(uv, vec2f(5.0), 41.0)) - 0.5) * 0.12;
      let a = 1.0 - abs(fbm(q, vec2f(7.0), 4, 42.0) * 2.0 - 1.0); return vec3f(a * a * 0.05 + fbm(uv, vec2f(4.0), 3, 43.0) * 0.06, 0.1, 0.5);
    }
    case 9u: { // caustics: bright seams where ripples focus the sun
      let q = uv + (vec2f(value(uv, vec2f(5.0), 50.0), value(uv, vec2f(5.0), 51.0)) - 0.5) * 0.16; let c = cells(q, 6.0, 52.0); let e = cells(q + 0.4, 9.0, 53.0);
      return vec3f(0.0, 0.5, pow(1.0 - clamp(c.y - c.x, 0.0, 1.0), 7.0) * 0.75 + pow(1.0 - clamp(e.y - e.x, 0.0, 1.0), 9.0) * 0.3);
    }
    case 11u: { // foliage: leaves over leaves, each with a midrib, dark in the gaps
      var top = -1.0; var tone = 0.0; let f = fbm(uv, vec2f(5.0), 4, 61.0);
      for (var k = 0; k < 3; k++) {
        let n = 9.0 + f32(k) * 4.0; let p = uv * n; let i = floor(p);
        for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
          let g = i + vec2f(f32(x), f32(y)); let h = hash(wrap(g, vec2f(n)), 62.0 + f32(k)); let e = hash(wrap(g, vec2f(n)), 66.0 + f32(k));
          let d = p - g - 0.2 - h * 0.6; let a = e.x * 6.28318; let q = vec2f(dot(d, vec2f(cos(a), sin(a))), dot(d, vec2f(-sin(a), cos(a)))) / 0.72;
          let w = 0.4 * (1.0 - q.x * q.x); if (abs(q.x) > 1.0 || abs(q.y) > w) { continue; }
          let z = e.y * 0.7 + f32(2 - k) * 0.22 - q.x * 0.22 + abs(q.y) * 0.5; if (z > top) { top = z; tone = 0.52 + e.y * 0.34 - smoothstep(0.05, 0.0, abs(q.y)) * 0.12 + abs(q.y) * 0.25; }
        } }
      }
      if (top < 0.0) { return vec3f(-0.012 + f * 0.02, 0.8, 0.12); }
      return vec3f(top * 0.017 + f * 0.02, 0.42 + f * 0.15, clamp(tone * (0.7 + f * 0.6), 0.0, 1.0));
    }
    default: { return vec3f(0.0, 0.5, 0.5); }
  }
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  if (v.layer == 10u) { // plain noise, four kinds that do not line up
    return vec4f(fbm(v.uv, vec2f(4.0), 6, 70.0), fbm(v.uv, vec2f(11.0), 5, 71.0), smoothstep(0.0, 0.8, cells(v.uv, 9.0, 72.0).x), value(v.uv, vec2f(4.0), 73.0));
  }
  let e = 1.0 / 512.0; let s = surface(v.layer, v.uv);
  let g = vec2f(surface(v.layer, v.uv + vec2f(e, 0.0)).x - s.x, surface(v.layer, v.uv + vec2f(0.0, e)).x - s.x) / e;
  let n = normalize(vec3f(-g, 1.0));
  return vec4f(n.xy * 0.5 + 0.5, clamp(s.yz, vec2f(0.0), vec2f(1.0)));
}

// Smaller copies. Bumps too small to see turn into roughness, so nothing sparkles far away.
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn half_(v: Out) -> @location(0) vec4f {
  let p = vec2i(v.pos.xy) * 2; var n = vec3f(0.0); var m = vec4f(0.0);
  for (var i = 0; i < 4; i++) { let t = textureLoad(src, p + vec2i(i & 1, i >> 1), 0); let e = t.xy * 2.0 - 1.0; n += vec3f(e, sqrt(max(0.0, 1.0 - dot(e, e)))); m += t; }
  n *= 0.25; m *= 0.25;
  if (v.layer == 9u || v.layer == 10u) { return m; }
  let l = length(n); return vec4f(n.xy / l * 0.5 + 0.5, min(1.0, m.z + (1.0 - l) * 1.6), m.w);
}
