struct Out { @builtin(position) pos: vec4f, @location(0) p: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[i];
  var o: Out; o.p = vec3f(G.eye.x + q.x * 7000.0, -7.0, G.eye.z + q.y * 7000.0); o.pos = G.viewProj * vec4f(o.p, 1.0); return o;
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  let t = G.eye.w; let w = v.p.xz;
  let d = distance(v.p, G.eye.xyz);
  let k = 1.0 / (1.0 + d * 0.012);
  let a = vnoise(w * 0.22 + vec2f(t * 0.35, t * 0.2)); let b = vnoise(w * 0.61 - vec2f(t * 0.5, -t * 0.3));
  let e = 0.7;
  let ax = vnoise((w + vec2f(e, 0)) * 0.22 + vec2f(t * 0.35, t * 0.2)); let az = vnoise((w + vec2f(0, e)) * 0.22 + vec2f(t * 0.35, t * 0.2));
  let bx = vnoise((w + vec2f(e, 0)) * 0.61 - vec2f(t * 0.5, -t * 0.3)); let bz = vnoise((w + vec2f(0, e)) * 0.61 - vec2f(t * 0.5, -t * 0.3));
  let n = normalize(vec3f((a - ax) * 1.0 + (b - bx) * 0.5, 1.6 / k * 0.5 + 0.7, (a - az) * 1.0 + (b - bz) * 0.5));
  let e2 = normalize(G.eye.xyz - v.p); let f = 0.03 + 0.97 * pow(1.0 - max(dot(n, e2), 0.0), 5.0);
  let r = reflect(-e2, n);
  let deep = mix(vec3f(0.05, 0.09, 0.075), vec3f(0.02, 0.16, 0.17), G.misc.x) * (0.15 + 0.85 * G.sun.w);
  let glint = pow(max(dot(r, G.sun.xyz), 0.0), 340.0) * 9.0;
  let c = mix(deep, skyColor(vec3f(r.x, abs(r.y) + 0.02, r.z)), f) + G.sunColor.rgb * glint;
  return vec4f(haze(c, v.p), 0.9);
}
