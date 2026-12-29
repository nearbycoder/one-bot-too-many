// Only the surface is drawn here. What lies under it was already lit, dimmed
// and tinted by its own shader, so this adds reflection and lets the rest show.
struct Out { @builtin(position) pos: vec4f, @location(0) p: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[i];
  var o: Out; o.p = vec3f(G.eye.x + q.x * 7000.0, WATER, G.eye.z + q.y * 7000.0); o.pos = G.viewProj * vec4f(o.p, 1.0); return o;
}
fn chop(q: vec2f) -> vec2f { return textureSample(detail, tile_, q, 8).xy * 2.0 - 1.0; }
@fragment fn fs(v: Out) -> @location(0) vec4f {
  PX = v.pos.xy;
  let t = G.eye.w; let w = v.p.xz; let d = distance(v.p, G.eye.xyz); let gust = 0.5 + noiseAt(w * 0.004 + t * 0.002).r * 0.9 + G.extra.z;
  let s = (chop(w * 0.018 + vec2f(t * 0.0053, t * 0.003)) * 0.55 + chop(w.yx * 0.067 - vec2f(t * 0.012, -t * 0.007)) * 0.5 + chop(w * 0.23 + vec2f(-t * 0.031, t * 0.024)) * 0.32) * gust * 0.23;
  let n = normalize(vec3f(s.x, 1.0, s.y)); let e = normalize(G.eye.xyz - v.p);
  // Far waves are smaller than a pixel: flatten them, and spread the glint instead.
  let calm = 1.0 / (1.0 + d * 0.006); let m = normalize(vec3f(n.x * calm, 1.0, n.z * calm));
  let f = 0.02 + 0.98 * pow(1.0 - max(dot(m, e), 0.0), 5.0);
  let r = reflect(-e, m); let sky = skyColor(vec3f(r.x, abs(r.y) + 0.02, r.z));
  let real = reflection(v.p, m * vec3f(1.0 + d * 0.05, 1.0, 1.0 + d * 0.05), 0.02 + 0.04 * (1.0 - calm));
  var c = mix(sky, real.rgb, real.a * G.mirror.w);
  let h = normalize(e + G.sun.xyz); let nh = max(dot(n, h), 0.0); let a = mix(0.09, 0.05, calm); let a2 = a * a; let q = nh * nh * (a2 - 1.0) + 1.0;
  let lit = shadowAt(v.p, vec3f(0.0, 1.0, 0.0)).x; let glint = min(a2 / (3.14159 * q * q), 60.0) * 0.06 * lit;
  // A little light scattered back by the crests.
  let crest = deepColor() * vec3f(0.6, 1.5, 1.3) * clamp(length(s) * 0.7, 0.0, 0.5);
  c = c * f + crest * (1.0 - f) + G.sunColor.rgb * glint + lamps(v.p, n) * 0.05;
  let k = hazed(vec4f(c, 1.0), v.p + vec3f(0.0, 0.01, 0.0)); let fog = 1.0 - k.a;
  return vec4f(k.rgb, 1.0 - (1.0 - f) * (1.0 - fog));
}
