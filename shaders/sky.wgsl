struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: Out; o.pos = vec4f(p, 0.0, 1.0); o.uv = p; return o;
}
fn stars(d: vec3f) -> f32 {
  let p = d * 190.0; let i = floor(p); let h = hash31(i);
  if (h < 0.991) { return 0.0; }
  let c = i + 0.5 + (vec3f(hash31(i + 1.7), hash31(i + 5.1), hash31(i + 9.3)) - 0.5) * 0.7;
  return (1.0 - smoothstep(0.0, 0.42, distance(p, c))) * (0.4 + 0.6 * sin(G.eye.w * 2.0 + h * 900.0) * 0.5 + 0.3);
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  let a = G.invViewProj * vec4f(v.uv, 0.5, 1.0);
  let d = normalize(a.xyz / a.w - G.eye.xyz);
  var c = skyColor(d);
  let night = G.misc.y;
  if (d.y > -0.02) {
    c += vec3f(0.9, 0.95, 1.0) * stars(d) * night * 1.3;
    // The neighbour: a ringed giant that never sets.
    let g = normalize(vec3f(-0.72, 0.3, -0.62)); let R = 0.2;
    let k = dot(d, g); let q = d - g * k;
    let up = normalize(vec3f(0.34, 0.9, -0.28)); let ax = normalize(cross(up, g)); let ay = cross(g, ax);
    let u = vec2f(dot(q, ax), dot(q, ay)) / R; let r = length(u);
    if (k > 0.0) {
      let vis = mix(0.3, 0.9, night) * smoothstep(-0.02, 0.12, d.y);
      if (r < 1.0) {
        let n = normalize(ax * u.x + ay * u.y - g * sqrt(1.0 - r * r));
        let band = 0.55 + 0.45 * sin(u.y * 21.0 + sin(u.x * 3.0) * 0.8 + vnoise(u * vec2f(4.0, 22.0)) * 2.4);
        let lit = smoothstep(-0.25, 0.7, dot(n, normalize(vec3f(0.6, 0.5, 0.45))));
        let body = mix(vec3f(0.78, 0.5, 0.34), vec3f(0.95, 0.8, 0.62), band) * lit;
        c = mix(c, body * mix(0.9, 0.55, night) + c * 0.35, vis * smoothstep(1.0, 0.975, r));
      }
      let e = vec2f(u.x, u.y / 0.24); let er = length(e);
      if (er > 1.32 && er < 2.3 && (r > 1.0 || u.y < 0.0)) {
        let s = (0.35 + 0.65 * vnoise(vec2f(er * 26.0, 0.5))) * smoothstep(1.32, 1.42, er) * smoothstep(2.3, 2.1, er) * (1.0 - 0.9 * smoothstep(0.03, 0.0, abs(er - 1.86)));
        c = mix(c, vec3f(0.92, 0.82, 0.68) * mix(0.95, 0.5, night), s * vis * 0.75);
      }
    }
    // Sun, or the brighter moon.
    let s = dot(d, G.sun.xyz);
    c += G.sunColor.rgb * smoothstep(0.99925, 0.9996, s) * mix(9.0, 1.6, night);
    // Two sheets of cloud.
    let h = d.y + 0.06;
    let t = G.eye.w * 0.006;
    let p = d.xz / h * 0.9;
    let m = smoothstep(0.5, 0.86, fbm2(p + vec2f(t, t * 0.4)) + fbm2(p * 3.1 - t) * 0.22 + G.extra.z * 0.25);
    let edge = fbm2(p + vec2f(t, t * 0.4) + G.sun.xz * 0.08);
    let cl = mix(G.skyLow.rgb * 1.05, G.sunColor.rgb * 0.42 + G.skyLow.rgb * 0.5, clamp(1.35 - edge * 1.7, 0.0, 1.0));
    c = mix(c, cl, m * smoothstep(0.03, 0.3, d.y) * 0.72);
  }
  return vec4f(c, 1.0);
}
