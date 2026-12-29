struct Out { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f };
fn grid(raw: u32, y: f32, n: vec4f, c: vec4f, tile: vec4f) -> Out {
  let i = raw % 1221u;
  var g = vec2f(f32(i % 33u), f32(i / 33u));
  if (i >= 1089u) {
    let e = (i - 1089u) / 33u; let k = f32((i - 1089u) % 33u);
    g = select(select(select(vec2f(32.0, k), vec2f(0.0, k), e == 2u), vec2f(k, 32.0), e == 1u), vec2f(k, 0.0), e == 0u);
  }
  var o: Out;
  o.p = vec3f(tile.x + g.x * tile.z / 32.0, y, tile.y + g.y * tile.z / 32.0);
  o.pos = G.viewProj * vec4f(o.p, 1.0);
  o.n = n.xyz; o.c = c;
  return o;
}
@vertex fn vs(@builtin(vertex_index) raw: u32, @location(0) y: f32, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) tile: vec4f) -> Out { return grid(raw, y, n, c, tile); }
@vertex fn vsShadow(@builtin(vertex_index) raw: u32, @location(0) y: f32, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) tile: vec4f) -> @builtin(position) vec4f {
  return grid(raw, y, n, c, tile).pos;
}
/// What grows, by patches, where the soil allows it.
fn alive(w: vec2f, fertile: f32) -> f32 { return smoothstep(0.0, 0.22, G.misc.x * 1.22 - fbm2(w * 0.021 + 9.0) + (fertile - 0.75) * 0.3) * fertile; }
@fragment fn fsMirror(v: Out) -> @location(0) vec4f {
  if (v.p.y < G.mirror.x + select(2.5, 0.0, G.mirror.w > 0.5)) { discard; }
  let c = mix(linear(v.c.rgb), vec3f(0.085, 0.125, 0.036), alive(v.p.xz, v.c.a) * 0.92) * mix(vec3f(1.0), G.tone.rgb, 0.8);
  return vec4f(haze(lightQuick(c, 0.9, vec3f(0.0), v.p, normalize(v.n)), v.p), 1.0);
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  frame(v.p, v.p, normalize(v.n), v.pos);
  let d = distance(v.p, G.eye.xyz);
  let near = 1.0 - smoothstep(20.0, 150.0, d);
  let n0 = normalize(v.n); var n = n0; let w = v.p.xz;
  var c = linear(v.c.rgb);
  let big = noiseAt(w * 0.013); let mid = noiseAt(w * 0.071 + 0.37);
  let broad = big.a * 0.5 + mid.a * 0.5;
  c *= 0.78 + broad * 0.3 + (mid.r - 0.5) * 0.5;
  let live = alive(w, v.c.a) * smoothstep(0.62, 0.8, n0.y + (mid.g - 0.5) * 0.2);
  let cliff = smoothstep(0.86, 0.7, n0.y + (mid.g - 0.5) * 0.16);
  var rough = 0.9; var glow = vec3f(0.0); var thin = 0.0; var ao = 1.0; var mirror = 0.0; var rim = 0.0;
  // Soil, rock and grass each bring their own bumps, shine and colour. Two scales hide the tiling.
  var bare = Bump(n, 0.8, 0.62);
  if (cliff < 0.99 && live < 0.99) {
    let a = bumpy(3, 0.27, 1.15, v.p, n0, n0); let b = bumpy(3, 0.061, 0.8, v.p.zyx + 3.0, n0, n0.zyx);
    bare = Bump(a.n, a.rough, mix(a.tone, b.tone, 0.4));
  }
  if (cliff > 0.01) {
    let a = bumpy(2, 0.11, 1.5, v.p, n0, n0); let b = bumpy(2, 0.021, 1.1, v.p, n0, n0);
    bare.n = normalize(mix(bare.n, a.n + b.n - n0, cliff)); bare.rough = mix(bare.rough, a.rough, cliff); bare.tone = mix(bare.tone, a.tone * 0.55 + b.tone * 0.5, cliff);
  }
  n = bare.n; rough = bare.rough; c *= 0.42 + bare.tone * 1.0; ao *= 0.7 + 0.3 * smoothstep(0.35, 0.7, bare.tone);
  if (live > 0.01) {
    let a = bumpy(6, 0.41, 1.2, v.p, n0, n0); let t = mix(a.tone, 0.52, smoothstep(30.0, 140.0, d));
    var turf = mix(vec3f(0.028, 0.062, 0.014), vec3f(0.14, 0.205, 0.048), clamp(t * 1.25 - 0.12, 0.0, 1.0));
    turf = mix(turf, vec3f(0.23, 0.2, 0.075) * (0.5 + t), smoothstep(0.52, 0.78, big.g * 0.55 + mid.r * 0.5) * 0.55);
    turf *= 0.62 + big.r * 0.7;
    c = mix(c, turf, live * 0.95); n = normalize(mix(n, a.n, live)); rough = mix(rough, a.rough, live); thin = live * 0.5; rim = live * 0.35; ao *= mix(1.0, 0.55 + t * 0.7, live);
  }
  var road = 0.0; let home = max(abs(w.x), abs(w.y)) < 319.0;
  if (home) {
    let t = textureSampleLevel(townMap, smooth_, (w + 320.0) / 640.0, 0.0);
    let grain = mid.g;
    let edge = t.g + (grain - 0.5) * 0.3 * step(0.02, t.g);
    let dirt = smoothstep(0.1, 0.75, edge) * 0.85;
    c = mix(c, vec3f(0.33, 0.215, 0.135) * (0.45 + bare.tone * 0.8) * (0.75 + mid.r * 0.5), dirt); n = normalize(mix(n, bare.n, dirt)); thin *= 1.0 - dirt; rim *= 1.0 - dirt; rough = mix(rough, bare.rough, dirt);
    road = smoothstep(0.42, 0.58, t.r + (grain - 0.5) * 0.16);
    if (road > 0.0) {
      // Pressed plates early, smooth paving with lane lines later on.
      let k = (w + 322.0) / 4.0;
      let m = fract((k + vec2f(1.0)) / 11.0) * 11.0;
      let q = fract(w / 2.0) - 0.5; let slab = abs(q);
      let gap = max(slab.x, slab.y); let seam = smoothstep(0.462, 0.487, gap) * near;
      let id = floor(w / 2.0); let tint = hash21(id); let b = bumpy(4, 0.33, 0.9, v.p + vec3f(tint * 7.0, 0.0, tint * 3.0), n0, n0);
      let smooth_ = clamp(G.extra.x / 4.0, 0.0, 1.0);
      var pave = mix(vec3f(0.18, 0.145, 0.115), vec3f(0.15, 0.156, 0.163), smooth_) * (0.76 + tint * 0.36) * (0.4 + b.tone * 0.85);
      pave = mix(pave, vec3f(0.028, 0.024, 0.02), seam * 0.85);
      // Tyres and feet polish the middle of the lane and leave it darker.
      let inX = m.x > 9.0; let inZ = m.y > 9.0;
      let lane = select(select(9.0, abs(m.x - 10.0) * 4.0, inX && !inZ), abs(m.y - 10.0) * 4.0, inZ && !inX);
      pave *= 1.0 - 0.24 * smoothstep(1.1, 0.2, abs(lane - 1.7)) * (0.4 + mid.r);
      let along = select(w.x, w.y, inX);
      let dash = step(0.45, fract(along / 5.0));
      let worn = smoothstep(0.3, 0.62, b.tone * 0.6 + mid.b * 0.5);
      pave = mix(pave, vec3f(0.62, 0.5, 0.26), (1.0 - smoothstep(0.09, 0.14, lane)) * dash * step(0.5, G.extra.x) * 0.85 * worn);
      var pn = b.n;
      pn = normalize(pn + vec3f(sign(q.x) * smoothstep(0.44, 0.475, slab.x), 0.0, sign(q.y) * smoothstep(0.44, 0.475, slab.y)) * 0.35 * near + vec3f(tint - 0.5, 0.0, fract(tint * 7.3) - 0.5) * 0.035);
      c = mix(c, pave, road); n = normalize(mix(n, pn, road)); rough = mix(rough, clamp(b.rough - smooth_ * 0.26, 0.2, 1.0), road); thin *= 1.0 - road; rim *= 1.0 - road; ao *= mix(1.0, 1.0 - seam * 0.5, road);
      mirror = road * smooth_ * 0.8;
      if (G.extra.x > 4.5) { glow += vec3f(0.1, 0.9, 0.85) * (1.0 - smoothstep(0.05, 0.12, abs(lane - 3.4))) * road * (0.25 + G.misc.y * 1.6); }
    }
    c = mix(c, c * 0.62, smoothstep(0.55, 0.95, t.b) * 0.7);
    // Puddles: coolant and rain in the low spots, with a skin of oil on some.
    let level = big.g * 0.62 + mid.r * 0.34 + big.b * 0.1 - live * (1.0 - road) * 0.11 - smoothstep(0.2, 0.9, abs(v.p.y)) - (1.0 - n0.y) * 5.0;
    let wet = smoothstep(0.565, 0.634, level); let pool = smoothstep(0.632, 0.645, level + (n.x + n.z) * 0.012);
    if (wet > 0.0) {
      c *= 1.0 - wet * 0.46; rough = mix(rough, 0.3, wet * 0.6);
      let film = 0.5 + 0.5 * cos(6.28318 * (vec3f(0.0, 0.33, 0.67) + mid.g * 3.2 + big.r * 4.0 + d * 0.02));
      let t2 = G.eye.w; let rip = textureSample(detail, tile_, w * 0.23 + vec2f(t2 * 0.012, t2 * 0.009), 8).xy - 0.5;
      n = normalize(mix(n, vec3f(rip.x * 0.035, 1.0, rip.y * 0.035), pool)); rough = mix(rough, 0.045, pool); thin *= 1.0 - pool; rim *= 1.0 - pool; mirror = max(mirror, pool);
      c = mix(c, vec3f(0.012, 0.011, 0.01) + film * 0.012 * smoothstep(0.55, 0.75, big.a), pool * 0.9); ao = mix(ao, 1.0, pool);
    }
  }
  // The edge of the water: wet sand, a line of foam that comes and goes.
  let above = v.p.y - WATER;
  if (above < 2.4) {
    let sand = smoothstep(1.6, 0.4, above + mid.g * 0.8) * (1.0 - cliff); n = normalize(mix(n, n0, sand * 0.65)); bare.tone = mix(bare.tone, 0.6, sand * 0.5);
    let lap = 0.18 * sin(G.eye.w * 0.8 + mid.r * 9.0) + mid.g * 0.5;
    let wet = 1.0 - smoothstep(0.1 + lap, 0.9 + lap, above);
    c = mix(c, vec3f(0.3, 0.235, 0.15) * (0.4 + bare.tone * 0.9), smoothstep(1.4, 0.3, above + mid.g * 0.8) * (1.0 - cliff) * 0.85); thin *= smoothstep(0.2, 1.2, above);
    c *= 1.0 - wet * 0.35 * step(0.0, above); rough = mix(rough, select(0.95, 0.3, above > 0.0), wet * 0.8); if (above > 0.0) { mirror = 0.0; }
    let line = above + 0.16 - 0.17 * sin(G.eye.w * 0.8 + mid.r * 9.0); let froth = textureSample(detail, tile_, w * 0.27 + vec2f(G.eye.w * 0.012, 0.0), 9).a * 1.3 + mid.g * 0.3;
    c = mix(c, vec3f(0.85), (1.0 - smoothstep(0.02, 0.2, abs(line))) * smoothstep(0.22, 0.75, froth) * 0.8 * near);
  }
  let hex = G.brush;
  if (hex.w > 0.5) {
    let q = abs(length(w - hex.xy) - hex.z);
    glow += vec3f(1.0, 0.46, 0.1) * (1.0 - smoothstep(0.05, 0.22, q)) * 2.2 + vec3f(1.0, 0.46, 0.1) * 0.06 * step(length(w - hex.xy), hex.z);
  }
  // Hollow ground in the Broken Sky glows along its cracks.
  let cyan = clamp((v.c.b - v.c.r) * 5.0 - 0.7, 0.0, 1.0) * step(v.c.r, 0.3);
  glow += vec3f(0.05, 0.55, 0.6) * cyan * pow(vnoise(w * 0.35), 6.0) * 5.0;
  ao *= 0.74 + 0.26 * clamp(n0.y, 0.0, 1.0);
  var s = plain(c * mix(vec3f(1.0), G.tone.rgb, 0.8), rough, ao);
  s.glow = glow; s.thin = thin; s.through = s.albedo * vec3f(1.5, 1.45, 0.6); s.mirror = mirror; s.rim = rim;
  return hazed(light(s, v.p, n), v.p);
}
