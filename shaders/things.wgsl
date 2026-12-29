struct In {
  @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) kind: vec4u, @location(4) pivot: vec4f,
  @location(5) at: vec4f, @location(6) yaw: f32, @location(7) tint: vec4f, @location(8) word: u32, @location(9) phase: f32,
};
struct Out {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) o: vec3f,
  @location(4) @interpolate(flat) kind: u32, @location(5) ao: f32, @location(6) cut: vec2f, @location(7) @interpolate(flat) fx: vec4f, @location(8) @interpolate(flat) rust: f32,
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
  o.rust = select(0.35, clamp(1.0 - v.tint.a * 1.25, 0.0, 0.9), (v.word & 0xC0000000u) == 0u);
  return o;
}
@vertex fn vsShadow(v: In) -> @builtin(position) vec4f { return G.viewProj * vec4f(pose(v).p, 1.0); }

@fragment fn fs(v: Out) -> @location(0) vec4f {
  let d = distance(v.p, G.eye.xyz);
  let near = 1.0 - smoothstep(12.0, 60.0, d);
  var n = normalize(v.n); var c = v.c; var alpha = 1.0;
  var s = Surface(c, 0.6, 0.0, v.ao * v.ao * 0.35 + v.ao * 0.65, vec3f(0.0), 0.0);
  let night = G.misc.y; let busy = v.fx.x;
  if (v.cut.y < 1.5) {
    let e = v.cut.y * 1.04 - v.cut.x + (vnoise(v.o.xz * 1.7 + v.o.y) - 0.5) * 0.03;
    if (e < 0.0) { discard; }
    s.glow += vec3f(1.0, 0.42, 0.08) * (1.0 - smoothstep(0.0, 0.035, e)) * 3.0;
  }
  if (v.fx.z > 0.5) {
    // Placement ghost.
    if (fract((v.p.y + v.p.x * 0.3) * 1.6 - G.eye.w) < 0.35) { discard; }
    let g = select(vec3f(1.0, 0.16, 0.1), vec3f(0.2, 1.0, 0.6), G.brush.w > -0.5);
    return vec4f(g * (0.6 + 0.5 * pow(1.0 - abs(dot(n, normalize(G.eye.xyz - v.p))), 2.0)), 1.0);
  }
  switch v.kind {
    case 0u, 2u: {
      if (near > 0.0) {
        let w = vnoise3(v.o * 3.1) * 0.6 + vnoise3(v.o * 9.7) * 0.4;
        let worn = smoothstep(0.62, 0.74, w + v.rust * 0.22 - v.ao * 0.08) * v.rust * near;
        s.albedo = mix(c, vec3f(0.16, 0.075, 0.035), worn); s.rough = mix(0.46, 0.9, worn);
        s.albedo *= 0.95 + 0.1 * vnoise3(v.o * 21.0) * near;
      }
      if (G.extra.x > 5.5) { s.rough = 0.24; }
    }
    case 1u: { s.metal = 0.85; s.rough = 0.38 + 0.2 * vnoise3(v.o * 5.0) * near; }
    case 3u: { s.albedo = c * 0.3; s.glow += c * (0.55 + 2.1 * night) * (0.25 + 0.75 * busy) * (1.0 + v.fx.y * 2.0); }
    case 4u: { s.rough = 0.06; s.metal = 0.3; s.albedo = c * 0.5; alpha = 0.42; s.glow += c * night * 0.25 * busy; }
    case 5u: { s.rough = 0.7; s.albedo = c * (0.8 + 0.3 * step(0.5, fract((v.o.x + v.o.y) * 7.0))); }
    case 6u: { s.rough = 0.92; }
    case 7u: { s.rough = 0.85; s.thin = 0.6; s.albedo = c * (0.75 + 0.5 * vnoise3(v.o * 2.6)); }
    case 8u: { let w = vnoise3(v.o * 1.4) * 0.6 + vnoise3(v.p * 2.3) * 0.4; s.albedo = c * (0.66 + w * 0.6); s.rough = 0.95; }
    case 9u: { s.rough = 0.12; s.thin = 0.5; s.glow += c * 0.10; }
    case 10u: { s.albedo = c * 0.2; s.glow += c * (1.5 + night * 1.2) * mix(0.35, 1.0, G.extra.y); }
    case 11u: {
      let g = abs(fract(v.o.xz * 1.3) - 0.5); let e = smoothstep(0.44, 0.48, max(g.x, g.y)) * near;
      s.albedo = mix(c, vec3f(0.2, 0.24, 0.3), e); s.rough = 0.14; s.metal = 0.35;
    }
    default: {}
  }
  s.glow += c * v.fx.y * v.fx.y * 1.4;
  if (v.fx.w > 0.5) { let v_ = normalize(G.eye.xyz - v.p); s.glow += vec3f(1.0, 0.5, 0.12) * pow(1.0 - abs(dot(n, v_)), 2.0) * 1.5; }
  s.albedo = s.albedo * mix(vec3f(1.0), G.tone.rgb, 0.35);
  return vec4f(haze(light(s, v.p, n), v.p), alpha);
}
