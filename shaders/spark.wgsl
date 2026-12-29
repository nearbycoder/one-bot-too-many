// Billboards and beams from one stream: sparks, dust, smoke, confetti, ropes.
struct In { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) c: vec4f, @location(2) @interpolate(flat) kind: f32, @location(3) p: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32, v: In) -> Out {
  let q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[i];
  let mid = (v.a.xyz + v.b.xyz) * 0.5; let eye = normalize(G.eye.xyz - mid);
  let along = v.b.xyz - v.a.xyz; let len = length(along);
  var up = vec3f(0, 1, 0); var side = normalize(cross(up, eye)); up = cross(eye, side);
  var p = mid + (side * q.x + up * q.y) * v.a.w;
  if (len > 0.001) { let y = along / len; side = normalize(cross(y, eye)); p = mid + side * q.x * v.a.w + y * q.y * (len * 0.5 + v.a.w * 0.3); }
  var o: Out; o.p = p; o.uv = q; o.c = v.c; o.kind = v.b.w; o.pos = G.viewProj * vec4f(p, 1.0);
  return o;
}
@fragment fn fs(v: Out) -> @location(0) vec4f {
  let r = length(v.uv); let k = i32(v.kind + 0.5);
  if (k == 0) { let a = pow(max(1.0 - r, 0.0), 2.0) * v.c.a; return vec4f(v.c.rgb * a * 3.0, 0.0); }      // glow, additive
  if (k == 1) {                                                                                             // smoke
    let n = vnoise(v.uv * 2.3 + v.p.xz * 0.2); let a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.5) * v.c.a;
    let lit = G.sunColor.rgb * (0.32 + 0.22 * v.uv.y) + G.skyTop.rgb * 0.6;
    return vec4f(haze(v.c.rgb * lit, v.p) * a, a);
  }
  if (k == 2) { let a = v.c.a; return vec4f(v.c.rgb * (0.5 + G.sun.w) * a, a); }                            // confetti, chips
  if (k == 3) { let e = 1.0 - abs(v.uv.x); return vec4f(v.c.rgb * (0.4 + e) * v.c.a, v.c.a); }              // rope
  let a = (smoothstep(1.0, 0.92, r) - smoothstep(0.86, 0.78, r)) * v.c.a;                                    // ring
  return vec4f(v.c.rgb * a * 2.0, 0.0);
}
