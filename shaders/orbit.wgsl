// From the rooftop to the galaxy. One full-screen pass, no geometry.
struct U_ {
  size: vec2f, time: f32, zoom: f32,       // 0 planet close, 1 planet far, 2 system, 3 galaxy
  yaw: f32, pitch: f32, pop: f32, green: f32,
  ring: f32, basket: f32, moon: f32, gate: f32,
  tint: vec4f,
  worlds: array<vec4f, 12>,                // log population, hue, station colour (0 empty, -1 closed), level
  counts: vec4f,                           // lit stars, lit lanes
  stars: array<vec4f, 48>,                 // x, y, colour
  lanes: array<vec4f, 54>,                 // from, to
};
@group(0) @binding(0) var<uniform> U: U_;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0; var o: Out; o.pos = vec4f(p, 0.0, 1.0); o.uv = p; return o;
}
fn h2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h3(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn n3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(h3(i), h3(i + vec3f(1, 0, 0)), u.x), mix(h3(i + vec3f(0, 1, 0)), h3(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(h3(i + vec3f(0, 0, 1)), h3(i + vec3f(1, 0, 1)), u.x), mix(h3(i + vec3f(0, 1, 1)), h3(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm3(p: vec3f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var i = 0; i < 5; i++) { s += n3(q) * a; a *= 0.5; q = q * 2.03 + 7.1; } return s; }
fn n2(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2f(1, 0)), u.x), mix(h2(i + vec2f(0, 1)), h2(i + vec2f(1, 1)), u.x), u.y); }

fn sphere(o: vec3f, d: vec3f, r: f32) -> f32 { let b = dot(o, d); let c = dot(o, o) - r * r; let h = b * b - c; if (h < 0.0) { return -1.0; } return -b - sqrt(h); }
fn paint(v: f32) -> vec3f { let c = vec3f(floor(v / 65536.0), floor(v / 256.0) % 256.0, v % 256.0) / 255.0; return c * c; }
/// Distance along the ray in x, face normal in yzw. Behind or missed is -1.
fn block(o: vec3f, d: vec3f, h: vec3f) -> vec4f {
  let m = 1.0 / d; let n = m * o; let k = abs(m) * h; let a = -n - k; let b = -n + k;
  let near = max(max(a.x, a.y), a.z); let far = min(min(b.x, b.y), b.z);
  if (near > far || far < 0.0) { return vec4f(-1.0); }
  return vec4f(near, -sign(d) * step(a.yzx, a.xyz) * step(a.zxy, a.xyz));
}
/// Twelve berths on one slow turn, each a hull and two panels.
fn stations(o: vec3f, d: vec3f, sun: vec3f, limit: f32, back: vec3f) -> vec3f {
  var c = back; var close = select(limit, 1e9, limit < 0.0); let R = 1.38;
  if (U.worlds[0].z < -0.5) { return c; }
  for (var i = 0; i < 12; i++) {
    let w = U.worlds[i]; if (w.z < -0.5) { continue; }
    let a = f32(i) * 0.5235988 + U.time * 0.015; let q = vec3f(cos(a), 0.0, sin(a)) * R;
    let b = max(-dot(o - q, d), 0.0); let miss = length(o - q + d * b);
    if (miss > 0.13) { continue; }
    if (w.z < 0.5) { if (b < close) { c += vec3f(1.0, 0.6, 0.25) * (1.0 - smoothstep(0.004, 0.009, miss)) * 0.7; } continue; }
    let x = vec3f(cos(a), 0.0, sin(a)); let z = vec3f(-sin(a), 0.0, cos(a)); let e = o - q;
    let oo = vec3f(dot(e, x), e.y, dot(e, z)); let dd = vec3f(dot(d, x), d.y, dot(d, z)) + 1e-5;
    let size = 0.6 + 0.4 * clamp(w.w / 20.0, 0.0, 1.0); let tone = paint(w.z);
    let hull = block(oo, dd, vec3f(0.022, 0.026, 0.036) * size); let wing = block(oo, dd, vec3f(0.095, 0.0025, 0.02) * size);
    for (var k = 0; k < 2; k++) {
      let t = select(wing, hull, k == 0); if (t.x < 0.0 || t.x > close) { continue; }
      close = t.x; let n = t.y * x + vec3f(0.0, t.z, 0.0) + t.w * z;
      let l = 0.12 + max(dot(n, sun), 0.0) * 1.1; let at_ = oo + dd * t.x;
      c = select(vec3f(0.05, 0.09, 0.24) * l * 1.6, tone * l + vec3f(1.0, 0.8, 0.45) * step(0.6, fract(at_.z * 90.0)) * step(abs(at_.y), 0.007) * 0.9, k == 0);
    }
  }
  return c;
}
fn starfield(d: vec3f) -> vec3f {
  var c = vec3f(0.0);
  for (var k = 0; k < 2; k++) {
    let s = 120.0 + f32(k) * 170.0; let p = d * s; let i = floor(p); let h = h3(i + f32(k) * 31.0);
    if (h > 0.985) { let q = i + 0.5 + (vec3f(h3(i + 1.7), h3(i + 5.1), h3(i + 9.3)) - 0.5) * 0.7; c += mix(vec3f(1.0, 0.75, 0.55), vec3f(0.7, 0.85, 1.0), h3(i + 3.0)) * (1.0 - smoothstep(0.0, 0.4, distance(p, q))) * (h - 0.985) * 70.0; }
  }
  return c + vec3f(0.045, 0.034, 0.028) * pow(fbm3(d * 2.4), 3.0) * 3.0;
}
/// City light on a unit sphere: districts joined by roads, spreading outward from home.
fn city(p: vec3f, cover: f32) -> f32 {
  let home = normalize(vec3f(0.35, 0.42, 0.84));
  let d = acos(clamp(dot(p, home), -1.0, 1.0)) / 3.14159;
  let n = fbm3(p * 5.0);
  let here = smoothstep(0.0, 0.16, cover * 1.3 - d - (n - 0.5) * 0.45);
  let q = p * 30.0; let cell = abs(fract(q + n3(p * 9.0) * 1.4) - 0.5);
  let road = smoothstep(0.42, 0.49, max(cell.x, max(cell.y, cell.z)));
  let fine = pow(n3(p * 85.0), 3.0) * 1.8;
  let node_ = pow(n3(p * 21.0), 5.0) * 3.0;
  return here * (road * 0.75 + fine * 0.8 + node_) + smoothstep(0.018 + cover * 0.03, 0.0, d) * step(0.001, cover) * 1.6;
}
fn planet(o: vec3f, d: vec3f, sun: vec3f, back: vec3f) -> vec3f {
  var c = back;
  let t = sphere(o, d, 1.0);
  let near = max(-dot(o, d), 0.0); let miss = length(o + d * near);
  let halo = exp(-max(miss - 1.0, 0.0) * 22.0);
  let air = mix(vec3f(1.0, 0.52, 0.28), vec3f(0.36, 0.72, 0.95), U.green * 0.8 + 0.1);
  let side = dot(normalize(o + d * near), sun);
  if (t < 0.0) { c += air * halo * smoothstep(-0.35, 0.8, side) * 0.55; }
  if (t > 0.0) {
    let p = o + d * t; let n = p;
    let spin = U.time * 0.006; let cs = cos(spin); let sn = sin(spin);
    let q = vec3f(cs * p.x - sn * p.z, p.y, sn * p.x + cs * p.z);
    let h = fbm3(q * 2.1 + 3.0) + 0.24 * fbm3(q * 8.0);
    let land = smoothstep(0.57, 0.6, h);
    let hot = mix(vec3f(0.34, 0.15, 0.075), vec3f(0.55, 0.33, 0.17), fbm3(q * 7.0));
    let live = mix(vec3f(0.07, 0.16, 0.05), vec3f(0.2, 0.27, 0.09), fbm3(q * 9.0));
    let greenHere = smoothstep(0.0, 0.25, U.green * 1.25 - fbm3(q * 4.0 + 5.0) * 0.9);
    var g = mix(hot, live, greenHere) * U.tint.rgb;
    g = mix(g, vec3f(0.85, 0.9, 0.95), smoothstep(0.76, 0.86, abs(q.y) + (h - 0.6) * 0.3));
    let sea = mix(vec3f(0.035, 0.05, 0.06), vec3f(0.015, 0.09, 0.13), U.green);
    let nl = dot(n, sun); let day = smoothstep(-0.12, 0.3, nl);
    let cover = clamp((U.pop - 2.5) / 9.0, 0.0, 1.0);
    let l = city(q, cover) * mix(0.35, 1.0, land);
    // Relief, from the slope of the land, and the shadows of the clouds a little way towards the sun.
    let tx = normalize(cross(n, vec3f(0.0, 1.0, 0.001))); let ty = cross(n, tx); let e = 0.006; let qx = vec3f(cs * tx.x - sn * tx.z, tx.y, sn * tx.x + cs * tx.z); let qy = vec3f(cs * ty.x - sn * ty.z, ty.y, sn * ty.x + cs * ty.z);
    let rough_ = fbm3(q * 14.0); let bump = (tx * (fbm3((q + qx * e) * 14.0) - rough_) + ty * (fbm3((q + qy * e) * 14.0) - rough_)) / e * 0.05;
    let nb = normalize(n - bump * land); let shade = smoothstep(0.55, 0.78, fbm3((q + normalize(vec3f(cs * sun.x - sn * sun.z, sun.y, sn * sun.x + cs * sun.z)) * 0.03) * 3.2 + vec3f(U.time * 0.008, 0.0, 0.0)));
    var s = mix(sea, g, land) * (0.012 + max(dot(nb, sun), 0.0) * smoothstep(-0.02, 0.12, nl) * 1.05 * (1.0 - shade * 0.5));
    s = mix(s, s * 0.45 + vec3f(0.16, 0.14, 0.12) * max(nl, 0.0), clamp(l * 0.55, 0.0, 0.75));
    let v = -d; let hv = normalize(sun + v);
    s += pow(max(dot(n, hv), 0.0), 90.0) * (1.0 - land) * 1.2 * day * vec3f(1.0, 0.85, 0.7);
    s += mix(vec3f(1.0, 0.55, 0.2), vec3f(0.45, 1.0, 0.92), smoothstep(9.0, 15.0, U.pop) * n3(q * 12.0)) * l * (1.0 - day * 0.93) * 1.7;
    let cl = smoothstep(0.55, 0.78, fbm3(q * 3.2 + vec3f(U.time * 0.008, 0.0, 0.0)));
    s = mix(s, vec3f(0.95, 0.9, 0.85) * (0.02 + max(nl, 0.0) * 1.15 * (0.7 + 0.5 * fbm3(q * 11.0))), cl * 0.72);
    let rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    c = s + air * rim * smoothstep(-0.25, 0.7, nl) * 0.55;
  }
  // Orbital ring, satellites, moon forge.
  if (abs(d.y) > 0.0001) {
    let k = -o.y / d.y; let p = o + d * k; let r = length(p);
    if (k > 0.0 && (t < 0.0 || k < t)) {
      let a = atan2(p.z, p.x) / 6.28318 + 0.5;
      if (U.ring > 0.0) {
        let e = 1.0 - smoothstep(0.014, 0.02, abs(r - 1.55));
        let seg = step(0.12, fract(a * 96.0)); let on = step(fract(a + 0.25), U.ring);
        c = mix(c, vec3f(0.55, 0.52, 0.48) * (0.3 + 0.7 * max(dot(normalize(p), sun), 0.0)) + vec3f(1.0, 0.6, 0.25) * step(0.93, fract(a * 192.0 + U.time * 0.4)) * 2.0, e * on * mix(0.35, 1.0, seg));
      }
      for (var i = 0; i < 3; i++) {
        let R = 1.2 + f32(i) * 0.16; let n = 14.0 + f32(i) * 11.0; let q = fract(a * n + U.time * (0.12 - f32(i) * 0.03) * n * 0.05) - 0.5;
        let w = length(vec2f(q / n * 6.28318 * R, r - R));
        c += vec3f(0.9, 1.0, 1.0) * (1.0 - smoothstep(0.0, 0.007, w)) * smoothstep(6.5 + f32(i), 9.0 + f32(i), U.pop) * 1.7;
      }
    }
  }
  c = stations(o, d, sun, t, c);
  if (U.moon > 0.0) {
    let m = vec3f(cos(U.time * 0.05), 0.24, sin(U.time * 0.05)) * 2.5; let k = sphere(o - m, d, 0.2);
    if (k > 0.0 && (t < 0.0 || k < t)) { let n = normalize(o - m + d * k); c = vec3f(0.42, 0.38, 0.35) * (0.04 + max(dot(n, sun), 0.0)) + vec3f(1.0, 0.45, 0.1) * smoothstep(0.6, 0.75, n3(n * 9.0)) * U.moon * 1.6; }
  }
  return c;
}
fn system(o: vec3f, d: vec3f, back: vec3f) -> vec3f {
  var c = back;
  let near = max(-dot(o, d), 0.0); let miss = length(o + d * near);
  c += vec3f(1.0, 0.72, 0.4) * (0.05 / (miss * miss + 0.02)) + vec3f(1.0, 0.9, 0.7) * smoothstep(0.24, 0.2, miss) * 3.0;
  if (U.basket > 0.0) {
    let k = sphere(o, d, 0.5);
    if (k > 0.0) { let n = (o + d * k) / 0.5; let q = abs(fract(vec3f(n.x, n.y, n.z) * 9.0 + U.time * 0.03) - 0.5); let e = step(0.3, max(q.x, q.z)) * step(h3(floor(n * 9.0 + U.time * 0.03)), U.basket); c = mix(c, vec3f(0.5, 0.36, 0.14) * (0.4 + 0.6 * pow(1.0 - abs(dot(n, d)), 2.0)) * 2.0, e * 0.82); }
  }
  let k = -o.y / d.y; let p = o + d * k; let r = length(p);
  for (var i = 0; i < 13; i++) {
    let R = 0.95 + f32(i) * 0.36;
    if (k > 0.0) { c += vec3f(0.75, 0.55, 0.38) * 0.10 * (1.0 - smoothstep(0.0, 0.012, abs(r - R))); }
    let a = U.time * 0.05 / R + f32(i) * 2.4; let q = vec3f(cos(a) * R, 0.0, sin(a) * R);
    let size = 0.075 + 0.05 * h2(vec2f(f32(i), 3.0)); let e = sphere(o - q, d, size);
    var pop = U.pop; var hue = 0.05;
    if (i > 0) { pop = U.worlds[i - 1].x; hue = U.worlds[i - 1].y; }
    if (e > 0.0) {
      let n = normalize(o - q + d * e); let l = max(dot(n, normalize(-q)), 0.0);
      let base = 0.5 + 0.5 * cos(6.28318 * (vec3f(0.0, 0.12, 0.24) + hue));
      c = mix(vec3f(0.3), base, 0.75) * (0.05 + l * 1.1) * (0.8 + 0.4 * n3(n * 7.0));
      c += vec3f(1.0, 0.66, 0.3) * step(0.62, n3(n * 26.0)) * (1.0 - l) * clamp(pop / 9.0, 0.0, 1.4);
    } else if (pop > 0.0) {
      let b = max(-dot(o - q, d), 0.0); let m = length(o - q + d * b);
      c += vec3f(1.0, 0.55, 0.22) * exp(-max(m - size, 0.0) * 26.0) * 0.4 * clamp(pop / 10.0, 0.1, 1.0);
    }
  }
  return c;
}
fn galaxy(o: vec3f, d: vec3f, back: vec3f) -> vec3f {
  var c = back * 0.6;
  let reach = clamp((U.pop - 14.0) / 24.0, 0.0, 1.0);
  for (var i = 0; i < 9; i++) {
    let y = (f32(i) - 4.0) * 0.028; let k = (y - o.y) / d.y; if (k < 0.0) { continue; }
    let p = o + d * k; let r = length(p.xz); if (r > 2.6) { continue; }
    let a = atan2(p.z, p.x) + U.time * 0.01;
    let arm = pow(0.5 + 0.5 * cos(2.0 * a - log(r + 0.08) * 5.2), 2.2);
    let thick = exp(-abs(y) * 26.0 / (0.3 + exp(-r * 3.0) * 3.0));
    let dust = n2(p.xz * 6.0) * 0.6 + n2(p.xz * 15.0) * 0.4;
    let den = exp(-r * 1.55) * (0.16 + arm * 1.1 * dust) * thick;
    c += mix(vec3f(1.0, 0.78, 0.5), vec3f(0.42, 0.62, 1.0), clamp(r * 0.75, 0.0, 1.0)) * den * 0.55 * smoothstep(2.6, 1.8, r);
    let g = p.xz * 60.0 + f32(i) * 13.0; let h = h2(floor(g));
    if (h > 0.93) {
      let s = 1.0 - smoothstep(0.0, 0.4, length(fract(g) - 0.5)); let home = distance(p.xz, vec2f(1.05, 0.35)) / 3.4;
      let ours = step(home + (h2(floor(g) + 5.0) - 0.5) * 0.25, reach) * step(0.001, reach);
      c += mix(vec3f(0.8, 0.86, 1.0) * 0.7, vec3f(1.0, 0.45, 0.1) * 2.4, ours) * s * (0.2 + den * 5.0);
    }
  }
  c += vec3f(1.0, 0.82, 0.58) * exp(-length(cross(o, d)) * 9.0) * 1.3;
  // The chart, laid over the arm we live on: lit stars and the lanes between them.
  let k = -o.y / d.y;
  if (k > 0.0) {
    let p = (o + d * k).xz; let w = 0.0016 * k; let q = p - vec2f(1.05, 0.35);
    if (max(abs(q.x), abs(q.y)) < 0.75) {
      for (var i = 0; i < i32(U.counts.y); i++) {
        let l = U.lanes[i]; let ab = l.zw - l.xy; let v = p - l.xy; let e = v - ab * clamp(dot(v, ab) / dot(ab, ab), 0.0, 1.0);
        c += vec3f(1.0, 0.6, 0.26) * (1.0 - smoothstep(w, w * 2.6, length(e))) * 0.55;
      }
      for (var i = 0; i < i32(U.counts.x); i++) {
        let s = U.stars[i]; let e = length(p - s.xy);
        c += paint(s.z) * (exp(-e / w * 0.32) * 1.5) + vec3f(1.0, 0.95, 0.85) * (1.0 - smoothstep(w * 2.2, w * 3.8, e)) * 1.6;
      }
    }
  }
  return c;
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  let asp = U.size.x / U.size.y; let uv = v.uv * vec2f(max(asp, 1.0), max(1.0 / asp, 1.0)) * select(1.0, 1.0, asp > 1.0);
  let z = U.zoom;
  let cp = cos(U.pitch); let dir = vec3f(sin(U.yaw) * cp, sin(U.pitch), cos(U.yaw) * cp);
  let f = -dir; let r = normalize(cross(f, vec3f(0, 1, 0))); let u = cross(r, f);
  let d = normalize(f * 1.75 + r * uv.x + u * uv.y);
  let back = starfield(d);
  let sun = normalize(vec3f(0.95, 0.3, -0.05));
  var c = vec3f(0.0);
  let a = 1.0 - smoothstep(1.2, 1.38, z); let g = smoothstep(2.42, 2.6, z); let s = smoothstep(1.36, 1.54, z) * (1.0 - smoothstep(2.25, 2.43, z));
  if (a > 0.0) { c += planet(dir * mix(1.9, 9.0, pow(clamp(z / 1.5, 0.0, 1.0), 1.7)), d, sun, back) * a; }
  if (s > 0.0) { c += system(dir * mix(1.6, 9.0, clamp((z - 1.25) / 1.25, 0.0, 1.0)), d, back) * s; }
  if (g > 0.0) { c += galaxy(dir * mix(1.5, 3.8, clamp(z - 2.25, 0.0, 1.0)), d, back) * g; }
  return vec4f(c, 1.0);
}
