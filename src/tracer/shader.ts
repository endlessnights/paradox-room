/**
 * WGSL of the software path tracer.
 *
 * The first hit comes from a rasterised G-buffer drawn with the real materials (jittered for
 * anti-aliasing and for the lens). From there on every bounce is a ray through our own BVH, with
 * materials read from a small baked atlas. Long paths end in the baked light volume.
 */
export const CELL = 64, ATLAS = 4096;
export const TRACE_WGSL = /* wgsl */ `
struct U {
  inv: mat4x4f,
  eye: vec4f,          // xyz, sample number
  size: vec4u,         // width, height, band start, bounces
  sunDir: vec4f,       // xyz, cos of the angular radius
  sun: vec4f,          // rgb, indirect gain of the sun
  zenith: vec4f,       // rgb, sky intensity
  horizon: vec4f,      // rgb, night
  glow: vec4f,         // sun colour for the halo, sun strength
  gain: vec4f,         // sky gain, spare, clamp, light count
  gmin: vec4f /* w: paths per pixel */, gres: vec4f, gsize: vec4f,
};
struct Light { pos: vec4f, color: vec4f, dir: vec4f, cone: vec4f };
struct Node { lo: vec3f, a: u32, hi: vec3f, b: u32 };
struct Tri { v: vec3f, n0: u32, e1: vec3f, n1: u32, e2: vec3f, n2: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> tris: array<Tri>;
@group(0) @binding(3) var<storage, read> attrs: array<vec4u>;
@group(0) @binding(4) var<storage, read> lights: array<Light>;
@group(0) @binding(5) var<storage, read> field: array<vec4f>;
@group(1) @binding(0) var gAlbedo: texture_2d<f32>;
@group(1) @binding(1) var gNormal: texture_2d<f32>;
@group(1) @binding(2) var gEmit: texture_2d<f32>;
@group(1) @binding(3) var gDepth: texture_depth_2d;
@group(1) @binding(4) var mAlbedo: texture_2d<f32>;
@group(1) @binding(5) var mNormal: texture_2d<f32>;
@group(1) @binding(6) var mEmit: texture_2d<f32>;
@group(1) @binding(7) var outTex: texture_storage_2d<rgba16float, write>;

const PI = 3.14159265;
var<private> seed: u32;
fn rnd() -> f32 { seed = seed * 747796405u + 2891336453u; let w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064e-10; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn oct(w: u32) -> vec3f { let e = unpack2x16snorm(w); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }

struct Hit { t: f32, tri: u32, uv: vec2f };
fn slab(i: u32, o: vec3f, inv: vec3f, tm: f32) -> f32 {
  let a = (nodes[i].lo - o) * inv; let b = (nodes[i].hi - o) * inv; let l = min(a, b); let h = max(a, b);
  let n = max(max(l.x, l.y), max(l.z, 0.0)); let f = min(min(h.x, h.y), min(h.z, tm));
  return select(1e30, n, n <= f);
}
fn shoot(o: vec3f, d: vec3f, tMax: f32, shadow: bool) -> Hit {
  var h = Hit(tMax, 0xffffffffu, vec2f(0.0)); let inv = 1.0 / select(d, vec3f(1e-18), abs(d) < vec3f(1e-18));
  var st: array<u32, 60>; var sp = 0u; var i = 0u;
  if (slab(0u, o, inv, tMax) > 1e29) { return h; }
  loop {
    let a = nodes[i].a; let c = nodes[i].b;
    if (c == 0u) {
      let l = slab(a, o, inv, h.t); let r = slab(a + 1u, o, inv, h.t);
      if (l < 1e29 && r < 1e29) { if (sp < 59u) { st[sp] = select(a, a + 1u, l <= r); sp++; } i = select(a + 1u, a, l <= r); continue; }
      if (l < 1e29) { i = a; continue; }
      if (r < 1e29) { i = a + 1u; continue; }
    } else {
      for (var k = a; k < a + c; k++) {
        let e1 = tris[k].e1; let e2 = tris[k].e2; let p = cross(d, e2); let det = dot(e1, p); if (abs(det) < 1e-14) { continue; }
        let q = 1.0 / det; let s = o - tris[k].v; let x = dot(s, p) * q; if (x < 0.0 || x > 1.0) { continue; }
        let g = cross(s, e1); let y = dot(d, g) * q; if (y < 0.0 || x + y > 1.0) { continue; }
        let t = dot(e2, g) * q; if (t > 1e-5 && t < h.t) { h = Hit(t, k, vec2f(x, y)); if (shadow) { return h; } }
      }
    }
    if (sp == 0u) { break; } sp--; i = st[sp];
  }
  return h;
}
struct Surf { p: vec3f, n: vec3f, g: vec3f, albedo: vec3f, metal: f32, rough: f32, emit: vec3f, coat: f32, unlit: bool, lamp: bool };
fn surface(o: vec3f, d: vec3f, h: Hit) -> Surf {
  var s: Surf; let t = tris[h.tri]; let a = attrs[h.tri]; let w = 1.0 - h.uv.x - h.uv.y;
  s.p = o + d * h.t; s.g = normalize(cross(t.e1, t.e2)); s.g = select(s.g, -s.g, dot(s.g, d) > 0.0);
  s.n = normalize(oct(t.n0) * w + oct(t.n1) * h.uv.x + oct(t.n2) * h.uv.y); s.n = select(s.n, -s.n, dot(s.n, s.g) < 0.0);
  if (dot(s.n, d) > -0.02) { s.n = normalize(s.n - d * (dot(s.n, d) + 0.02)); }
  let uv = fract(unpack2x16float(a.x) * w + unpack2x16float(a.y) * h.uv.x + unpack2x16float(a.z) * h.uv.y);
  let id = a.w & 0xffffffu; let cols = ${ATLAS / CELL}u; let c = vec2f(f32(id % cols), f32(id / cols)) * ${CELL}.0;
  let px = vec2u(c + clamp(vec2f(uv.x, 1.0 - uv.y) * ${CELL}.0 + vec2f(rnd(), rnd()) - 0.5, vec2f(0.0), vec2f(${CELL - 1}.0)));
  let A = textureLoad(mAlbedo, px, 0); let B = textureLoad(mNormal, px, 0); let E = textureLoad(mEmit, px, 0);
  s.albedo = clamp(A.rgb, vec3f(0.0), vec3f(0.97)); s.metal = clamp(A.a, 0.0, 1.0); s.rough = clamp(B.a, 0.02, 1.0); s.emit = max(E.rgb, vec3f(0.0)); s.unlit = E.a < -0.5; s.coat = clamp(E.a, 0.0, 1.0); s.lamp = (a.w >> 31u) == 1u;
  return s;
}
fn sky(d: vec3f) -> vec3f {
  let h = max(d.y, 0.0); let mu = max(dot(d, u.sunDir.xyz), 0.0);
  let base = mix(u.horizon.rgb, u.zenith.rgb, pow(h, 0.42)) * u.zenith.a + u.glow.rgb * (pow(mu, 6.0) * 0.18 + pow(mu, 60.0) * 0.5) * u.glow.a * 0.2;
  let c = base * mix(1.0, 0.8, u.horizon.a);
  return mix(c, u.horizon.rgb * u.zenith.a * vec3f(0.16, 0.2, 0.13), smoothstep(0.0, -0.06, d.y));
}
/** Mean irradiance of the baked volume, trilinear. */
fn ambient(p: vec3f) -> vec3f {
  let r = vec3i(u.gres.xyz); let x = clamp((p - u.gmin.xyz) / u.gsize.xyz * u.gres.xyz - 0.5, vec3f(0.0), u.gres.xyz - 1.001); let b = vec3i(floor(x)); let f = x - floor(x); var c = vec3f(0.0);
  for (var i = 0; i < 8; i++) { let o = vec3i(i & 1, (i >> 1) & 1, i >> 2); let q = min(b + o, r - 1); let w = select(1.0 - f, f, o == vec3i(1)); c += field[(q.z * r.y + q.y) * r.x + q.x].rgb * w.x * w.y * w.z; }
  return c;
}
fn D(a2: f32, nh: f32) -> f32 { let k = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * k * k); }
fn V(a2: f32, nl: f32, nv: f32) -> f32 { return 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-5); }
fn F(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(clamp(1.0 - c, 0.0, 1.0), 5.0); }
/** BRDF times cosine. */
fn bsdf(s: Surf, v: vec3f, l: vec3f) -> vec3f {
  let nl = dot(s.n, l); let nv = max(dot(s.n, v), 1e-3); if (nl <= 0.0) { return vec3f(0.0); }
  let h = normalize(l + v); let nh = max(dot(s.n, h), 0.0); let vh = max(dot(v, h), 0.0); let a = max(s.rough * s.rough, 0.0016);
  let f = F(mix(vec3f(0.04), s.albedo, s.metal), vh); let cf = 0.04 + 0.96 * pow(1.0 - vh, 5.0);
  var r = s.albedo * (1.0 - s.metal) * (1.0 - f) / PI + f * D(a * a, nh) * V(a * a, nl, nv);
  if (s.coat > 0.0) { r = r * (1.0 - s.coat * cf) + s.coat * cf * D(2.5e-5, nh) * V(2.5e-5, nl, nv); }
  return r * nl;
}
/** One lamp is drawn in proportion to what it would give here, then one shadow ray decides. */
fn direct(s: Surf, v: vec3f, depth: u32) -> vec3f {
  let n = u32(u.gain.w); var sum = 0.0; var pick = 0xffffffffu; var pc = vec3f(0.0); var pw = 0.0; 
  for (var i = 0u; i < n; i++) {
    let L = lights[i]; let to = L.pos.xyz - s.p; let d2 = max(dot(to, to), 0.01); let d = sqrt(d2); let l = to / d; let nl = dot(s.n, l); if (nl <= 0.0) { continue; }
    var k = pow(d, -L.color.a); if (L.pos.w > 0.0) { let q = d / L.pos.w; let w = clamp(1.0 - q * q * q * q, 0.0, 1.0); k *= w * w; }
    if (L.cone.x > -1.5) { k *= smoothstep(L.cone.x, L.cone.y, dot(-l, L.dir.xyz)); }
    if (k <= 1e-7) { continue; }
    let c = L.color.rgb * k; let w = lum(c) * nl; if (w <= 0.0) { continue; }
    sum += w; if (rnd() * sum < w) { pick = i; pc = c; pw = w; }
  }
  var out = vec3f(0.0); let o = s.p + s.g * (1e-3 + length(s.p - u.eye.xyz) * 1.5e-4);
  if (pick != 0xffffffffu) {
    let L = lights[pick]; let a = rnd() * 2.0 * PI; let z = rnd() * 2.0 - 1.0; let q = L.pos.xyz + vec3f(sqrt(1.0 - z * z) * vec2f(cos(a), sin(a)), z) * L.cone.z;
    let to = q - o; let d = length(to); let l = to / d;
    let f = bsdf(s, v, normalize(L.pos.xyz - s.p));
    if (lum(f) > 0.0 && shoot(o, l, d - L.cone.w, true).tri == 0xffffffffu) { out += f * pc * (sum / pw) * select(L.dir.w, 1.0, depth == 0u); }
  }
  if (u.sunDir.y > 0.0 && lum(u.sun.rgb) > 0.0) {
    let a = rnd() * 2.0 * PI; let z = mix(u.sunDir.w, 1.0, rnd()); let l = basis(u.sunDir.xyz) * vec3f(sqrt(1.0 - z * z) * vec2f(cos(a), sin(a)), z);
    let f = bsdf(s, v, l); if (lum(f) > 0.0 && shoot(o, l, 400.0, true).tri == 0xffffffffu) { out += f * u.sun.rgb * select(u.sun.a, 1.0, depth == 0u); }
  }
  return out;
}
fn path(first: Surf, view: vec3f) -> vec3f {
  var s = first; var v = view; var T = vec3f(1.0); var L = vec3f(0.0); var spec = true; let N = u.size.w;
  for (var b = 0u; b < N; b++) {
    var add = select(direct(s, v, b), vec3f(0.0), s.unlit);
    if (b == 0u || spec || !s.lamp) { add += s.emit; }
    add *= T; if (b > 0u) { add *= min(1.0, u.gain.z / max(lum(add), 1e-6)); } L += add;
    if (s.unlit) { break; }
    if (b > 0u && (b + 1u == N || (!spec && b > 1u))) { let c = T * s.albedo * (1.0 - s.metal * 0.6) * ambient(s.p) / PI; L += c; break; }
    // choose a lobe
    let nv = max(dot(s.n, v), 1e-3); let f0 = mix(vec3f(0.04), s.albedo, s.metal); let cf = s.coat * (0.04 + 0.96 * pow(1.0 - nv, 5.0)); let fs = F(f0, nv); let dif = s.albedo * (1.0 - s.metal);
    let ws = lum(fs) + 0.02; let wd = lum(dif); let r = rnd(); var l: vec3f; let ps = ws / max(ws + wd, 1e-4);
    if (r < cf) { l = reflect(-v, s.n); spec = true; }
    else if (rnd() < ps) {
      // visible normals of the GGX distribution
      let a = max(s.rough * s.rough, 0.0016); let B = basis(s.n); let vl = v * B; let vh = normalize(vec3f(a * vl.xy, max(vl.z, 1e-3)));
      let ph = 2.0 * PI * rnd(); let z = (1.0 - rnd()) * (1.0 + vh.z) - vh.z; let st = sqrt(clamp(1.0 - z * z, 0.0, 1.0)); let c = vec3f(st * cos(ph), st * sin(ph), z) + vh;
      let h = normalize(vec3f(a * c.xy, max(c.z, 1e-6))); let ll = reflect(-vl, h); if (ll.z <= 0.0) { break; }
      let a2 = a * a; let g = 2.0 * ll.z / (ll.z + sqrt(a2 + (1.0 - a2) * ll.z * ll.z)); // close to G2/G1
      l = B * ll; T *= F(f0, max(dot(vl, h), 0.0)) * min(g, 1.0) / ps; spec = s.rough < 0.35;
    } else { let x = rnd(); let ph = 2.0 * PI * rnd(); l = basis(s.n) * vec3f(sqrt(x) * cos(ph), sqrt(x) * sin(ph), sqrt(1.0 - x)); T *= dif * (1.0 - fs) / (1.0 - ps); spec = false; }
    if (dot(l, s.g) <= 0.0) { l = normalize(l - s.g * (dot(l, s.g) - 0.01)); }
    if (max(T.x, max(T.y, T.z)) < 0.004) { break; }
    let o = s.p + s.g * (1e-3 + length(s.p - u.eye.xyz) * 1.5e-4); let h = shoot(o, l, 1e4, false);
    if (h.tri == 0xffffffffu) { var c = T * sky(l) * select(u.gain.x, 1.0, spec); c *= min(1.0, u.gain.z / max(lum(c), 1e-6)); L += c; break; }
    s = surface(o, l, h); v = -l;
  }
  return L;
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2u(g.x, g.y + u.size.z); if (p.x >= u.size.x || p.y >= u.size.y) { return; }
  seed = (p.x * 1973u + p.y * 9277u + u32(u.eye.w) * 26699u) | 1u; _ = rnd(); seed ^= p.y * 65537u + p.x;
  let A = textureLoad(gAlbedo, p, 0); let B = textureLoad(gNormal, p, 0); let E = textureLoad(gEmit, p, 0);
  let z = textureLoad(gDepth, p, 0);
  var c = max(E.rgb, vec3f(0.0));
  if (E.a > -0.5 && z < 1.0 && dot(B.xyz, B.xyz) > 0.1) {
    let ndc = vec2f((f32(p.x) + 0.5) / f32(u.size.x) * 2.0 - 1.0, 1.0 - (f32(p.y) + 0.5) / f32(u.size.y) * 2.0);
    let q = u.inv * vec4f(ndc, z, 1.0); var s: Surf; s.p = q.xyz / q.w; let v = normalize(u.eye.xyz - s.p);
    s.n = normalize(B.xyz); if (dot(s.n, v) < 0.02) { s.n = normalize(s.n + v * (0.02 - dot(s.n, v))); } s.g = s.n;
    s.albedo = clamp(A.rgb, vec3f(0.0), vec3f(0.97)); s.metal = clamp(A.a, 0.0, 1.0); s.rough = clamp(B.a, 0.02, 1.0); s.emit = c; s.coat = clamp(E.a, 0.0, 1.0); s.unlit = false; s.lamp = false;
    let m = u32(max(u.gmin.w, 1.0)); c = vec3f(0.0); for (var i = 0u; i < m; i++) { c += path(s, v); } c /= f32(m);
  }
  if (!(lum(c) < 1e6)) { c = vec3f(0.0); }
  textureStore(outTex, p, vec4f(c, 1.0));
}`;

/** Adds a finished sample to the running sum; writes the mean and, in alpha, the variance of the mean. */
export const SUM_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> k: vec4u;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= k.x || g.y >= k.y) { return; } let i = g.y * k.x + g.x; var c = textureLoad(src, g.xy, 0).rgb;
  if (!(c.x + c.y + c.z < 1e6)) { c = vec3f(0.0); }
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)); var a = vec4f(c, l * l); if (k.z > 0u) { a += acc[i]; } acc[i] = a;
  let n = f32(k.z + 1u); let m = a.rgb / n; let ml = dot(m, vec3f(0.2126, 0.7152, 0.0722));
  textureStore(dst, g.xy, vec4f(m, clamp(max(a.w / n - ml * ml, ml * ml * 0.1 / n) / n, 0.0, 6e4)));
}`;

/**
 * Edge-avoiding wavelet filter. Two pixels are averaged only as far as their difference can be
 * explained by the measured noise, so the filter fades out by itself while the picture converges.
 */
export const CLEAN_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> k: vec4u; // width, height, step, 1 = trust the guides
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var gNormal: texture_2d<f32>;
@group(0) @binding(3) var gAlbedo: texture_2d<f32>;
@group(0) @binding(4) var gEmit: texture_2d<f32>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= k.x || g.y >= k.y) { return; } let p = vec2i(g.xy); let hi = vec2i(k.xy) - 1; let st = i32(k.z);
  let c = textureLoad(src, p, 0); let n = textureLoad(gNormal, p, 0).xyz; let a = textureLoad(gAlbedo, p, 0).rgb; let e = textureLoad(gEmit, p, 0).rgb;
  var v = 0.0; var vw = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let w = 1.0 / f32(1 + abs(x) + abs(y)); v += textureLoad(src, clamp(p + vec2i(x, y), vec2i(0), hi), 0).a * w; vw += w; } } v /= vw;
  let l = lum(c.rgb); var sum = vec4f(0.0); var tw = 0.0; let kern = array<f32, 3>(0.375, 0.25, 0.0625);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = p + vec2i(x, y) * st; if (any(q < vec2i(0)) || any(q > hi)) { continue; }
    let d = textureLoad(src, q, 0); let dl = lum(d.rgb) - l; var w = kern[abs(x)] * kern[abs(y)] * exp(-dl * dl / (9.0 * (v + d.a) + 1e-7));
    if (k.w == 1u) { let dn = textureLoad(gNormal, q, 0).xyz; let da = textureLoad(gAlbedo, q, 0).rgb - a; let de = textureLoad(gEmit, q, 0).rgb - e; w *= pow(clamp(dot(dn, n), 0.0, 1.0) + select(0.0, 1.0, dot(n, n) + dot(dn, dn) < 0.1), 24.0) * exp(-dot(da, da) * 220.0 - dot(de, de) * 8.0); }
    if (x == 0 && y == 0) { w = kern[0] * kern[0]; }
    sum += vec4f(d.rgb * w, d.a * w * w); tw += w;
  } }
  textureStore(dst, g.xy, vec4f(sum.rgb / tw, sum.a / (tw * tw)));
}`;
