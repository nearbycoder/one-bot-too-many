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
@fragment fn fs(v: Out) -> @location(0) vec4f {
  let d = distance(v.p, G.eye.xyz);
  let near = 1.0 - smoothstep(20.0, 130.0, d);
  var n = normalize(v.n);
  var c = linear(v.c.rgb);
  let w = v.p.xz;
  let broad = fbm2(w * 0.06);
  let grain = vnoise(w * 1.9) * 0.6 + vnoise(w * 6.1) * 0.4;
  c *= 0.84 + broad * 0.36 + (grain - 0.5) * 0.24 * near;
  // Small stones and chips up close.
  let cell = floor(w * 2.6); let chip = hash21(cell);
  let off = (vec2f(hash21(cell + 7.1), hash21(cell + 3.7)) - 0.5) * 0.6;
  let r = length(fract(w * 2.6) - 0.5 - off);
  if (chip > 0.78) { c = mix(c, c * (0.62 + chip * 0.7), (1.0 - smoothstep(0.09, 0.17, r)) * near); }
  if (near > 0.0) {
    let e = 0.22;
    let gx = vnoise((w + vec2f(e, 0)) * 1.9) - vnoise((w - vec2f(e, 0)) * 1.9);
    let gz = vnoise((w + vec2f(0, e)) * 1.9) - vnoise((w - vec2f(0, e)) * 1.9);
    n = normalize(n - vec3f(gx, 0.0, gz) * 0.24 * near);
  }
  var rough = 0.93; var metal = 0.0; var glow = vec3f(0.0);
  // Life returns where the soil allows it, in patches first.
  let live = smoothstep(0.0, 0.22, G.misc.x * 1.22 - fbm2(w * 0.021 + 9.0) * 1.0 + (v.c.a - 0.75) * 0.3) * v.c.a;
  let blade = vnoise(w * vec2f(8.0, 7.0)) * 0.5 + vnoise(w * 0.4) * 0.5;
  c = mix(c, mix(vec3f(0.045, 0.085, 0.024), vec3f(0.135, 0.175, 0.05), blade), live * 0.92);
  if (max(abs(w.x), abs(w.y)) < 319.0) {
    let t = textureSampleLevel(townMap, smooth_, (w + 320.0) / 640.0, 0.0);
    let edge = t.g + (grain - 0.5) * 0.22 * step(0.02, t.g);
    c = mix(c, vec3f(0.36, 0.24, 0.155) * (0.8 + grain * 0.3), smoothstep(0.1, 0.75, edge) * 0.8);
    let road = smoothstep(0.42, 0.58, t.r + (grain - 0.5) * 0.12);
    if (road > 0.0) {
      // Pressed plates early, smooth paving with lane lines later on.
      let k = (w + 322.0) / 4.0;
      let m = fract((k + vec2f(1.0)) / 11.0) * 11.0;
      let slab = abs(fract(w / 2.0) - 0.5);
      let seam = smoothstep(0.455, 0.485, max(slab.x, slab.y)) * near;
      let tint = hash21(floor(w / 2.0));
      var pave = mix(vec3f(0.19, 0.16, 0.135), vec3f(0.155, 0.16, 0.165), clamp(G.extra.x / 3.0, 0.0, 1.0)) * (0.82 + tint * 0.3) * (0.86 + grain * 0.22);
      pave = mix(pave, pave * 0.45, seam);
      let inX = m.x > 9.0; let inZ = m.y > 9.0;
      let line = select(select(9.0, abs(m.x - 10.0) * 4.0, inX && !inZ), abs(m.y - 10.0) * 4.0, inZ && !inX);
      let along = select(w.x, w.y, inX);
      let dash = step(0.45, fract(along / 5.0));
      pave = mix(pave, vec3f(0.62, 0.5, 0.26), (1.0 - smoothstep(0.09, 0.14, line)) * dash * step(0.5, G.extra.x) * 0.8);
      c = mix(c, pave, road); rough = mix(rough, 0.74, road);
      if (G.extra.x > 4.5) { glow += vec3f(0.1, 0.9, 0.85) * (1.0 - smoothstep(0.05, 0.12, abs(line - 3.4))) * road * (0.12 + G.misc.y); }
    }
    c = mix(c, c * 0.62, smoothstep(0.55, 0.95, t.b) * 0.7);
  }
  let hex = G.brush;
  if (hex.w > 0.5) {
    let q = abs(length(w - hex.xy) - hex.z);
    glow += vec3f(1.0, 0.46, 0.1) * (1.0 - smoothstep(0.05, 0.22, q)) * 1.6 + vec3f(1.0, 0.46, 0.1) * 0.06 * step(length(w - hex.xy), hex.z);
  }
  // Hollow ground in the Broken Sky glows along its cracks.
  let cyan = clamp((v.c.b - v.c.r) * 5.0 - 0.7, 0.0, 1.0) * step(v.c.r, 0.3);
  glow += vec3f(0.05, 0.55, 0.6) * cyan * pow(vnoise(w * 0.35), 6.0) * 3.0;
  let ao = 0.72 + 0.28 * clamp(n.y, 0.0, 1.0);
  let o = light(Surface(c * mix(vec3f(1.0), G.tone.rgb, 0.8), rough, metal, ao, glow, 0.0), v.p, n);
  return vec4f(haze(o, v.p), 1.0);
}
