struct In {
  @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) kind: vec4u, @location(4) pivot: vec4f,
  @location(5) at: vec4f, @location(6) yaw: f32, @location(7) tint: vec4f, @location(8) word: u32, @location(9) phase: f32,
};
struct Out {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) o: vec3f,
  @location(4) @interpolate(flat) kind: u32, @location(5) ao: f32, @location(6) cut: vec2f, @location(7) @interpolate(flat) fx: vec4f, @location(8) @interpolate(flat) rust: f32,
  @location(9) on: vec3f, @location(10) @interpolate(flat) what: u32, // robot, building, scenery
};
fn rx(p: vec3f, a: f32) -> vec3f { let s = sin(a); let c = cos(a); return vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
fn ry(p: vec3f, a: f32) -> vec3f { let s = sin(a); let c = cos(a); return vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
fn rz(p: vec3f, a: f32) -> vec3f { let s = sin(a); let c = cos(a); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

struct Pose { p: vec3f, n: vec3f, cut: vec2f, fx: vec4f };
fn pose(v: In) -> Pose {
  let t = G.eye.w; let anim = v.kind.x; let ph = v.phase;
  var p = v.p; var n = v.n.xyz; let q = v.pivot.xyz;
  var r: Pose; r.cut = vec2f(0.0, 1.0); r.fx = vec4f(1.0, 0.0, 0.0, 0.0);
  if ((v.word & 0x80000000u) != 0u) {
    // World props.
    let sway = f32(v.word & 255u) / 255.0;
    if (anim == 14u) { p.y += sin(t * 0.7 + ph) * 0.35; p = ry(p, t * 0.12 + ph); n = ry(n, t * 0.12 + ph); }
    else if (anim == 8u) { p = q + ry(p - q, t * 1.4); n = ry(n, t * 1.4); }
    else if (sway > 0.0) { let k = sin(t * 1.7 + v.at.x * 0.3 + v.at.z * 0.2) + 0.5 * sin(t * 3.9 + ph); p.x += k * sway * p.y * 0.06 * (1.0 + G.extra.z * 3.0); }
  } else if ((v.word & 0x40000000u) != 0u) {
    // Buildings and megastructures. phase is time spent working.
    let done = f32(v.word & 255u) / 255.0; let busy = f32((v.word >> 8u) & 255u) / 255.0; let flash = f32((v.word >> 16u) & 63u) / 63.0;
    let ghost = f32((v.word >> 23u) & 1u); let chosen = f32((v.word >> 22u) & 1u);
    var d = p - q; var a = 0.0;
    switch anim {
      case 7u: { d = rx(d, ph * 1.3); n = rx(n, ph * 1.3); }
      case 8u: { d = ry(d, ph * 1.3); n = ry(n, ph * 1.3); }
      case 9u: { d = rz(d, ph * 1.3); n = rz(n, ph * 1.3); }
      case 10u: { d = rz(d, -ph * 1.75); n = rz(n, -ph * 1.75); }
      case 11u: { d = ry(d, ph * 0.22); n = ry(n, ph * 0.22); }
      case 12u: { d.y -= pow(0.5 + 0.5 * sin(ph * 2.6), 5.0) * 1.2; }
      case 13u: { d = ry(d, ph * 11.0); n = ry(n, ph * 11.0); }
      case 14u: { d.y += sin(t * 1.1 + q.x) * 0.3; }
      case 17u: { a = sin(ph * 0.4) * 1.5; d = ry(d, a); n = ry(n, a); }
      case 18u, 19u: {
        let way = select(-1.0, 1.0, anim == 18u);
        if (q.x == 0.0) { d.x += sin(ph * 0.12 + q.z) * 4.4; }
        else { let x = q.x + fract(ph * 0.3) * 3.6 * way; d *= smoothstep(7.5, 6.6, abs(x)); d.x += x - q.x; }
      }
      case 20u: { a = sin(t * 0.04) * 0.25; d = rx(d, a); n = rx(n, a); }
      case 21u: { d += vec3f(sin(t * 31.0), sin(t * 27.0), 0.0) * 0.05 * busy; }
      case 22u: { d = ry(d, ph * 2.6); d.y -= (0.5 - 0.5 * cos(ph * 0.9)) * 2.3; n = ry(n, ph * 2.6); }
      case 23u: { d.x += sin(ph * 0.45) * 6.6; }
      case 24u: { let k = fract(ph / 46.0); let up = max(0.0, k - 0.72) / 0.28; d.y += up * up * up * 1300.0; if (k < 0.12) { d *= smoothstep(0.0, 0.12, k); } }
      case 25u: { d.y += (0.5 - 0.5 * cos(ph * 0.14)) * 760.0; }
      default: {}
    }
    p = q + d;
    let pop = 1.0 + flash * flash * sin(flash * 18.0) * 0.05;
    p.y *= pop;
    r.cut = vec2f(clamp(v.p.y / v.pivot.w, 0.0, 1.0), select(done, 2.0, done >= 0.999));
    r.fx = vec4f(busy, flash, ghost, chosen);
  } else {
    // Robots.
    let st = v.word & 15u; let cargo = (v.word >> 4u) & 31u;
    let lean = (f32((v.word >> 9u) & 63u) / 63.0 - 0.5) * 2.0; let roll = (f32((v.word >> 15u) & 63u) / 63.0 - 0.5) * 2.0;
    let sq = f32((v.word >> 21u) & 31u) / 31.0 + 0.5 ; let who = f32((v.word >> 26u) & 15u);
    let step_ = sin(ph * 4.2); let walk = select(0.0, 1.0, st == 1u);
    let blink = step(0.965, fract(t * 0.23 + who * 0.137 + v.at.x * 0.01));
    var d = p - q; var a = 0.0;
    let hold = cargo > 0u;
    switch anim {
      case 1u, 2u: {
        let s = select(-1.0, 1.0, anim == 1u);
        a = step_ * s * 0.85 * walk;
        if (st == 3u) { a = -0.5 * s + 0.25; } if (st == 4u) { a = 0.5 + 0.12 * sin(t * 3.0 + s); }
        d = rx(d, a); n = rx(n, a); d.y += max(0.0, -a) * 0.05;
      }
      case 3u, 4u: {
        let s = select(1.0, -1.0, anim == 3u);
        a = -step_ * s * -0.7 * walk + 0.06 * sin(t * 1.3 + who);
        if (hold && walk > 0.5) { a = -0.35 + step_ * s * 0.2; }
        if (st == 2u) { a = -1.0 + 0.55 * sin(ph * 3.4 + s * 0.7); }
        if (st == 3u) { a = -2.3; } if (st == 4u) { a = 0.7; } if (st == 5u) { a = -2.7 + 0.25 * sin(t * 16.0 + s); }
        d = rx(d, a); n = rx(n, a);
      }
      case 5u: {
        a = select(0.35 * sin(t * 0.6 + who * 1.7) * step(0.0, sin(t * 0.21 + who)), 0.0, st == 1u);
        d = ry(d, a); n = ry(n, a); d.y += abs(cos(ph * 4.2)) * 0.02 * walk;
        if (st == 2u) { d = rx(d, 0.22 + 0.06 * sin(ph * 3.4)); }
      }
      case 6u: {
        a = select(0.35 * sin(t * 0.6 + who * 1.7) * step(0.0, sin(t * 0.21 + who)), 0.0, st == 1u);
        d.y *= 1.0 - blink * 0.9; let z = q.z; d = ry(d + vec3f(0, 0, z), a) - vec3f(0, 0, z); d.y += abs(cos(ph * 4.2)) * 0.02 * walk;
        if (st == 2u) { d = rx(d + vec3f(0.0, 0.2, z), 0.22 + 0.06 * sin(ph * 3.4)) - vec3f(0.0, 0.2, z); }
      }
      case 7u: { d = rx(d, ph * 5.2); n = rx(n, ph * 5.2); }
      case 8u: { d = ry(d, t * 1.9 + who); n = ry(n, t * 1.9 + who); }
      case 13u: { d = ry(d, t * 34.0); n = ry(n, t * 34.0); }
      case 14u: { d.y += sin(t * 2.1 + who) * 0.06; }
      case 15u: { d *= select(0.0, 1.0, hold); }
      case 16u: { a = t * 24.0 * step(1.5, f32(st)) * step(f32(st), 2.5); d = rz(d, a); n = rz(n, a); }
      default: {}
    }
    p = q + d;
    p.y += abs(step_) * 0.055 * walk;
    p = vec3f(p.x / sqrt(sq + 0.0001), p.y * sq, p.z / sqrt(sq + 0.0001)) ;
    // squash is centred on one: 0.5 + 15.5 / 31
    p = rz(rx(p, lean * 0.9), roll * 0.8); n = rz(rx(n, lean * 0.9), roll * 0.8);
    r.fx = vec4f(1.0, 0.0, 0.0, 0.0);
    r.cut = vec2f(0.0, 2.0);
  }
  r.p = v.at.xyz + ry(p * v.at.w, v.yaw); r.n = ry(n, v.yaw);
  return r;
}
@vertex fn vs(v: In) -> Out {
  let q = pose(v);
  var o: Out;
  o.p = q.p; o.n = q.n; o.pos = G.viewProj * vec4f(q.p, 1.0);
  var c = linear(v.c.rgb); let k = v.kind.y;
  if (k == 2u) { c = linear(v.tint.rgb); }
  if (k == 5u) { c = G.cargo[max((v.word >> 4u) & 31u, 1u) - 1u].rgb; }
  if ((v.word & 0x80000000u) != 0u && k != 2u) { c *= v.tint.rgb * (0.86 + v.tint.a * 0.24); }
  o.c = c; o.o = v.p; o.kind = k; o.ao = v.n.w; o.cut = q.cut; o.fx = q.fx;
  o.on = v.n.xyz; o.what = select(select(0u, 1u, (v.word & 0x40000000u) != 0u), 2u, (v.word & 0x80000000u) != 0u);
  o.rust = select(0.35, clamp(1.0 - v.tint.a * 1.25, 0.0, 0.9), (v.word & 0xC0000000u) == 0u);
  return o;
}
@vertex fn vsShadow(v: In) -> @builtin(position) vec4f { return G.viewProj * vec4f(pose(v).p, 1.0); }

/// Buildings going up are cut off at the height they have reached. True if there is nothing here.
fn unbuilt(v: Out) -> f32 { if (v.cut.y > 1.5) { return 1.0; } return v.cut.y * 1.04 - v.cut.x + (vnoise(v.o.xz * 1.7 + v.o.y) - 0.5) * 0.03; }
@fragment fn fsMirror(v: Out) -> @location(0) vec4f {
  if (v.p.y < G.mirror.x || v.fx.z > 0.5 || unbuilt(v) < 0.0) { discard; }
  var glow = vec3f(0.0); var c = v.c;
  if (v.kind == 3u) { glow = c * (1.1 + 3.4 * G.misc.y) * (0.25 + 0.75 * v.fx.x); c *= 0.3; } if (v.kind == 10u) { glow = c * 3.0; c *= 0.2; }
  return vec4f(haze(lightQuick(c, v.ao, glow, v.p, normalize(v.n)), v.p), 1.0);
}
struct Pixel { @location(0) c: vec4f, @builtin(sample_mask) mask: u32 };
override SAMPLES: i32 = 4;
/// Glass lets some samples through; which ones changes from pixel to pixel.
fn cover(a: f32) -> u32 {
  let n = i32(floor(a * f32(SAMPLES) + ign(PX) * 0.98));
  if (SAMPLES == 1) { return select(0u, 1u, n > 0); }
  let m = (1u << u32(clamp(n, 0, 4))) - 1u; return select(m, 9u, m == 3u);
}
/// Glass, foliage and building sites leave holes, so the GPU must shade before it knows the
/// depth. Everything else goes through `solid`, where hidden pixels cost nothing.
@fragment fn fs(v: Out) -> Pixel {
  if (v.cut.y < 1.5 && unbuilt(v) < 0.0) { discard; }
  if (v.fx.z > 0.5 && fract((v.p.y + v.p.x * 0.3) * 1.6 - G.eye.w) < 0.35) { discard; }
  return shade(v, true);
}
@fragment fn solid(v: Out) -> @location(0) vec4f { return shade(v, false).c; }
fn shade(v: Out, holes: bool) -> Pixel {
  frame(v.p, v.o, normalize(v.n), v.pos); let baked = clamp(v.ao, 0.0, 1.0);
  let d = distance(v.p, G.eye.xyz);
  let near = 1.0 - smoothstep(14.0, 90.0, d);
  let n0 = normalize(v.n); var n = n0; var c = v.c; var mask = 15u;
  let eye = normalize(G.eye.xyz - v.p); let on = normalize(v.on);
  var s = plain(c, 0.6, baked * baked * 0.35 + baked * 0.65);
  let night = G.misc.y; let busy = v.fx.x;
  if (v.cut.y < 1.5) {
    let e = unbuilt(v);
    s.glow += vec3f(1.0, 0.42, 0.08) * (1.0 - smoothstep(0.0, 0.035, e)) * 5.0;
  }
  if (v.fx.z > 0.5) {
    // Placement ghost.
    let g = select(vec3f(1.0, 0.16, 0.1), vec3f(0.2, 1.0, 0.6), G.brush.w > -0.5);
    return Pixel(vec4f(g * (0.7 + 0.8 * pow(1.0 - abs(dot(n, eye)), 2.0)), 0.0), 15u);
  }
  // How finely the library surfaces repeat: once a metre on a robot, every few on a wall.
  let grain = array<f32, 3>(0.95, 0.3, 0.36)[v.what]; let blot = textureSampleGrad(detail, tile_, (v.o.xy + v.o.z * vec2f(0.71, 0.37)) * grain * 0.7, 10, (ODX.xy + ODX.z * vec2f(0.71, 0.37)) * grain * 0.7, (ODY.xy + ODY.z * vec2f(0.71, 0.37)) * grain * 0.7);
  s.rim = 0.55;
  switch v.kind {
    case 0u, 2u: {
      let b = bumpy(0, grain, 0.7, v.o, n0, on); n = b.n;
      s.rough = b.rough; s.coat = 0.55 * (1.0 - v.rust); s.albedo = c * (0.66 + 0.4 * b.tone);
      if (G.extra.x > 5.5) { s.rough *= 0.6; s.coat = 0.9; }
      // Chips: varnish, then bare steel, then rust spreading from the edges.
      let w = blot.r * 0.62 + blot.g * 0.42 + v.rust * 0.26 - (baked - 0.6) * 0.1;
      let worn = smoothstep(0.7, 0.735, w) * step(0.02, v.rust); let steel = worn * (1.0 - smoothstep(0.735, 0.775, w));
      if (worn > 0.0) {
        let r = bumpy(5, grain * 1.3, 1.0, v.o, n0, on);
        s.albedo = mix(s.albedo, mix(mix(vec3f(0.1, 0.035, 0.014), vec3f(0.33, 0.125, 0.04), r.tone), vec3f(0.5, 0.49, 0.47), steel), worn); s.rough = mix(s.rough, mix(r.rough, 0.36, steel), worn); s.metal = steel * worn * 0.9; s.coat *= 1.0 - worn; n = normalize(mix(n, r.n, worn * (1.0 - steel * 0.85)));
      }
    }
    case 1u: {
      let b = bumpy(1, grain, 0.8, v.o, n0, on); n = b.n; s.metal = 0.94; s.rough = clamp(b.rough + v.rust * 0.12, 0.14, 1.0); s.albedo = mix(c, vec3f(dot(c, vec3f(0.33))), 0.15) * (0.9 + 0.5 * b.tone);
      let tarnish = smoothstep(0.52, 0.78, blot.r + v.rust * 0.2) * 0.7; s.albedo = mix(s.albedo, vec3f(0.15, 0.08, 0.05), tarnish * 0.6); s.metal *= 1.0 - tarnish * 0.6; s.rough = mix(s.rough, 0.78, tarnish);
    }
    case 3u: { if (v.what == 2u) { // a crystal: light held inside, brighter towards the edges and along the flaws
        let b = bumpy(7, grain * 0.55, 0.9, v.o, n0, on); n = b.n; let e = pow(1.0 - max(dot(n, eye), 0.0), 2.5); let deep = noiseAt((v.o.xy + eye.xz * 0.35) * grain * 0.5).r;
        s.albedo = c * (0.25 + 0.5 * b.tone); s.rough = b.rough * 0.7; s.coat = 1.0; s.thin = 1.0; s.through = c; s.rim = 1.0;
        s.glow += c * (0.12 + e * 0.7 + pow(deep, 3.0) * 1.6 * (0.4 + b.tone)) * (0.55 + 2.6 * night); break;
      }
      s.albedo = c * 0.3; s.glow += c * (0.9 + 5.0 * night) * (0.22 + 0.78 * busy) * (1.0 + v.fx.y * 2.0) * (0.75 + 0.5 * max(dot(n0, eye), 0.0)); s.rough = 0.25; s.rim = 0.2; }
    case 4u: {
      let f = pow(1.0 - abs(dot(n0, eye)), 3.0); s.rough = 0.05 + blot.r * 0.08; s.albedo = c * 0.35; s.coat = 1.0; s.thin = 0.7; s.through = c * 0.8; s.rim = 0.9;
      mask = cover(mix(0.5, 1.0, smoothstep(0.12, 0.8, f))); s.glow += c * night * 0.7 * busy;
    }
    case 5u: { let b = bumpy(4, grain * 1.4, 0.8, v.o, n0, on); n = b.n; s.rough = b.rough + 0.1; s.albedo = c * (0.55 + 0.5 * b.tone) * (0.8 + 0.3 * step(0.5, fract((v.o.x + v.o.y) * 7.0))); }
    case 6u: {
      if (v.what == 2u) { // bark and stalks: rock, pulled tall
        ODX.y *= 0.22; ODY.y *= 0.22; let b = bumpy(2, grain * 1.6, 0.9, v.o * vec3f(1.0, 0.22, 1.0), n0, on); n = b.n; s.rough = 0.9; s.albedo = c * (0.3 + b.tone * 1.15); s.rim = 0.3;
      } else { let b = bumpy(4, grain * select(1.7, 4.5, v.what == 1u), 0.45, v.o, n0, on); n = b.n; s.rough = 0.6 + b.rough * 0.35; s.albedo = c * (0.6 + 0.6 * b.tone); s.rim = 0.7; }
    }
    case 7u: {
      let b = bumpy(11, grain * 0.95, 1.3, v.o, n0, on); n = b.n;
      // The outline breaks up into leaves.
      if (holes && b.tone + abs(dot(n0, eye)) * 2.2 < 0.62 && near > 0.2) { mask = 0u; }
      s.rough = b.rough; s.thin = 0.85; s.albedo = c * (0.16 + 1.15 * b.tone) * mix(vec3f(1.0), vec3f(1.25, 1.05, 0.6), blot.r * 0.6);
      s.through = c * vec3f(1.7, 1.45, 0.5) * (0.5 + b.tone); s.ao *= 0.4 + 0.8 * b.tone; s.rim = 0.35;
    }
    case 8u: { let b = bumpy(select(2, 4, v.what == 1u), grain * 0.9, select(1.5, 1.0, v.what == 1u), v.o, n0, on); n = b.n; s.rough = b.rough + 0.1; s.albedo = c * (0.35 + b.tone * 1.05); s.ao *= 0.6 + 0.6 * b.tone; s.rim = 0.3; }
    case 9u: {
      let b = bumpy(7, grain * 0.7, 1.2, v.o, n0, on); n = b.n; s.rough = b.rough; s.thin = 1.0; s.albedo = c * (0.5 + b.tone * 0.5); s.through = mix(c, c * c * 1.6, 0.4); s.coat = 0.7; s.rim = 1.2;
      s.glow += c * (0.09 + 0.22 * night) * (0.5 + pow(1.0 - max(dot(n0, eye), 0.0), 2.0));
    }
    case 10u: { s.albedo = c * 0.2; s.glow += c * (2.3 + night * 2.6) * mix(0.3, 1.0, G.extra.y); s.rough = 0.12; s.coat = 0.8; }
    case 11u: {
      // Solar cells under glass: silver fingers, blue silicon that shifts with the angle.
      let q = v.o.xz * 1.3; let g = abs(fract(q) - 0.5); let e = smoothstep(0.44, 0.48, max(g.x, g.y)) * near; let id = hash21(floor(q)); let f = smoothstep(0.4, 0.5, abs(fract(q.x * 9.0) - 0.5)) * near * 0.35;
      s.albedo = mix(c * (0.65 + id * 0.6) + vec3f(0.02, 0.0, 0.05) * id, vec3f(0.3, 0.33, 0.38), max(e, f)); s.rough = 0.3; s.metal = 0.25; s.coat = 1.0; n = normalize(n + vec3f(id - 0.5, 0.0, fract(id * 9.1) - 0.5) * 0.02);
    }
    default: {}
  }
  if (v.kind < 3u || (v.kind == 6u && v.what != 2u) || v.kind == 11u) {
    // Dust settles on top, rain drags it down the sides.
    let up = smoothstep(0.35, 0.95, n0.y) * smoothstep(0.42, 0.78, blot.g + blot.a * 0.25); let run = smoothstep(0.55, 0.8, noiseAt(vec2f((v.o.x + v.o.z) * grain * 1.9, v.o.y * grain * 0.09)).g) * (1.0 - abs(n0.y));
    let dirt = clamp(up * 0.5 + run * 0.34 + (1.0 - baked) * 0.38, 0.0, 0.75) * (0.42 + v.rust * 0.7) * select(1.0, 0.35, v.kind == 11u);
    s.albedo = mix(s.albedo, mix(vec3f(0.24, 0.155, 0.1), vec3f(0.17, 0.165, 0.13), G.misc.x), dirt); s.rough = mix(s.rough, 0.92, dirt); s.metal *= 1.0 - dirt; s.coat *= 1.0 - dirt;
  }
  s.glow += c * v.fx.y * v.fx.y * 2.0;
  if (v.fx.w > 0.5) { s.glow += vec3f(1.0, 0.5, 0.12) * pow(1.0 - abs(dot(n0, eye)), 2.0) * 2.4; }
  s.albedo = s.albedo * mix(vec3f(1.0), G.tone.rgb, 0.35);
  return Pixel(hazed(light(s, v.p, n), v.p), mask);
}
