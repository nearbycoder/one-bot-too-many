struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
struct P { px: vec2f, bloom: f32, exposure: f32, sat: f32, vignette: f32, time: f32, fxaa: f32, fade: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> U: P;
@group(0) @binding(3) var bloomTex: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: Out; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0.0).rgb; }
@fragment fn bright(v: Out) -> @location(0) vec4f {
  let e = U.px; var c = (tap(v.uv + e * vec2f(-1, -1)) + tap(v.uv + e * vec2f(1, -1)) + tap(v.uv + e * vec2f(-1, 1)) + tap(v.uv + e * vec2f(1, 1))) * 0.25;
  c = min(c, vec3f(24.0)); let l = max(c.r, max(c.g, c.b)); return vec4f(c * max(0.0, l - 1.05) / max(l, 0.001), 1.0);
}
@fragment fn down(v: Out) -> @location(0) vec4f {
  let e = U.px; return vec4f((tap(v.uv) * 4.0 + tap(v.uv + e * vec2f(-1.5, -1.5)) + tap(v.uv + e * vec2f(1.5, -1.5)) + tap(v.uv + e * vec2f(-1.5, 1.5)) + tap(v.uv + e * vec2f(1.5, 1.5))) / 8.0, 1.0);
}
@fragment fn up(v: Out) -> @location(0) vec4f {
  let e = U.px * 1.2; return vec4f((tap(v.uv + e * vec2f(-1, 0)) + tap(v.uv + e * vec2f(1, 0)) + tap(v.uv + e * vec2f(0, -1)) + tap(v.uv + e * vec2f(0, 1)) + tap(v.uv) * 2.0) / 6.0, 1.0);
}
fn film(x: vec3f) -> vec3f {
  // Filmic curve that keeps orange orange.
  let a = x * 0.92; return clamp((a * (2.43 * a + 0.03)) / (a * (2.21 * a + 0.56) + 0.13), vec3f(0.0), vec3f(1.0));
}
@fragment fn final_(v: Out) -> @location(0) vec4f {
  var c = tap(v.uv);
  let b = textureSampleLevel(bloomTex, smp, v.uv, 0.0).rgb;
  c = c + b * U.bloom;
  c *= U.exposure;
  let peak = max(c.r, max(c.g, c.b));
  c = mix(film(c), film(vec3f(peak)) * c / max(peak, 0.0001), 0.42);
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(l), c, U.sat);
  let q = v.uv - 0.5; c *= 1.0 - dot(q, q) * U.vignette;
  c = pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.2));
  let n = fract(sin(dot(v.pos.xy + U.time, vec2f(12.9898, 78.233))) * 43758.5453); c += (n - 0.5) / 200.0;
  return vec4f(mix(c, U.fade.rgb, U.fade.a), 1.0);
}
