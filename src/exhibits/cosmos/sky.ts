/** The sky shared by the hall of the cosmos: orientation by the hour, Milky Way, star colours, procedural star fields. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { blackbody, cieXYZ } from '../../visual/color';
import { GAL, BRIGHT, starTemp } from './starcat';

const { Fn, uniform, texture, vec2, vec3, vec4, float, floor, fract, dot, abs, max, sin, cos, atan, asin, exp, pow, mix, smoothstep, select, length, dFdx, dFdy, uv, mat3, mx_fractal_noise_float } = TSL;

/** Latitude of the museum; the pole hangs above the black hole on the north wall. */
const LAT = (46.5 * Math.PI) / 180;
/** World direction to equatorial direction, and back. */
export const TO_EQ = uniform(new THREE.Matrix3());
export const FROM_EQ = uniform(new THREE.Matrix3());
let hourNow = NaN;
/** Turns the sky; hour of the day on 20 December. */
export function turnSky(hour: number): void {
  if (hour === hourNow) return;
  hourNow = hour;
  const lst = ((5.95 + hour * 1.0027379) * Math.PI) / 12, c = Math.cos(lst), s = Math.sin(lst), sl = Math.sin(LAT), cl = Math.cos(LAT);
  // rows: east (+x), up (+y), south (+z) written in equatorial axes
  (FROM_EQ.value as THREE.Matrix3).set(-s, c, 0, cl * c, cl * s, sl, sl * c, sl * s, -cl);
  (TO_EQ.value as THREE.Matrix3).copy(FROM_EQ.value as THREE.Matrix3).transpose();
}
turnSky(21);

/** Renders a node into a texture once. */
export function bake(renderer: THREE.WebGPURenderer, w: number, h: number, node: N, o: { wrapS?: boolean; mips?: boolean } = {}): THREE.RenderTarget {
  const rt = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: !!o.mips, minFilter: o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: o.wrapS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping });
  rt.texture.colorSpace = THREE.NoColorSpace;
  const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.fog = false;
  const q = new THREE.QuadMesh(m), keep = renderer.getRenderTarget(), mrt = renderer.getMRT();
  renderer.setMRT(null); renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(keep); renderer.setMRT(mrt);
  m.dispose();
  return rt;
}

let milky: THREE.RenderTarget | null = null;
/** Equirectangular Milky Way in galactic coordinates, drawn by the GPU on first use and kept for the whole session. */
export function milkyTexture(renderer: THREE.WebGPURenderer): THREE.Texture {
  if (milky) return milky.texture;
  const node = Fn(() => {
    const l = uv().x.sub(0.5).mul(Math.PI * 2).toVar(), b = uv().y.sub(0.5).mul(Math.PI).toVar(), d = vec3(cos(b).mul(cos(l)), cos(b).mul(sin(l)), sin(b)).toVar();
    const n = (f: number, o: number, s: number) => mx_fractal_noise_float(d.mul(f).add(s), o, 2.1, 0.55, 1);
    const toC = d.x.mul(0.5).add(0.5), warp = n(2.2, 4, 3.1).mul(0.06), bb = b.add(warp).toVar(), width = mix(0.1, 0.2, toC.pow(3));
    const band = exp(bb.div(width).pow(2).mul(-1)), bulge = exp(l.div(0.42).pow(2).add(b.div(0.24).pow(2)).mul(-1)), cloud = n(5.5, 6, 11.3).mul(0.9).add(0.75).clamp(0.05, 2), fine = n(17, 4, 5.7).mul(0.6).add(1).clamp(0.2, 2);
    const glow = band.mul(mix(0.32, 0.95, toC.pow(1.5))).mul(cloud).mul(fine).add(bulge.mul(0.95).mul(fine));
    // the Great Rift and smaller dust lanes
    const lane = exp(bb.add(n(3, 3, 8.8).mul(0.07)).add(0.012).div(0.045).pow(2).mul(-1)).mul(smoothstep(-0.2, 0.75, d.x)), wisps = smoothstep(0.08, 0.5, n(8.5, 5, 1.9)).mul(band), dust = lane.mul(smoothstep(-0.35, 0.3, n(7, 5, 21.2))).mul(0.86).add(wisps.mul(0.55)).clamp(0, 0.93);
    const tone = mix(vec3(0.62, 0.74, 1), vec3(1, 0.8, 0.56), toC.pow(2)).toVar();
    const spot = (A: number, B: number, r: number) => { const q = vec3(Math.cos(B) * Math.cos(A), Math.cos(B) * Math.sin(A), Math.sin(B)); return exp(length(d.sub(q)).div(r).pow(2).mul(-1)); };
    const neb = smoothstep(0.25, 0.62, n(13, 3, 31.7)).mul(band.pow(3)).mul(toC);
    const clouds = spot(4.89, -0.574, 0.055).mul(0.6).add(spot(5.287, -0.773, 0.03).mul(0.4)).mul(fine); // Magellanic Clouds
    return vec4(tone.mul(glow.mul(float(1).sub(dust))).add(vec3(1, 0.2, 0.28).mul(neb).mul(0.35)).add(vec3(0.75, 0.85, 1).mul(clouds)), 1);
  })();
  milky = bake(renderer, 2048, 1024, node, { wrapS: true });
  return milky.texture;
}
/** Surface brightness of the Milky Way in an equatorial direction. */
export function milkyWay(renderer: THREE.WebGPURenderer, d: N): N {
  const g = mat3(GAL[0][0], GAL[1][0], GAL[2][0], GAL[0][1], GAL[1][1], GAL[2][1], GAL[0][2], GAL[1][2], GAL[2][2]).mul(d).toVar();
  return texture(milkyTexture(renderer), vec2(atan(g.y, g.x).div(Math.PI * 2).add(0.5), asin(g.z.clamp(-1, 1)).div(Math.PI).add(0.5))).level(0).rgb;
}

// ---- colours of hot bodies ---------------------------------------------------------
const T0 = 500, T1 = 120000, LN = Math.log(T1 / T0);
const bandY = (t: number): number => { let y = 0; for (let nm = 390; nm <= 720; nm += 10) y += cieXYZ(nm)[1] / ((nm * 1e-9) ** 5 * 1e30 * Math.expm1(0.0143878 / (nm * 1e-9 * t))); return y; };
/** log10 of the visual brightness of a black body surface, 0 at 5800 K. */
export const visual = (T: number): number => Math.log10(bandY(T) / bandY(5800));
let bbTex: THREE.DataTexture | null = null;
/** Lookup by temperature: rgb = colour with brightest channel 1, a = log10 of the visual brightness relative to 5800 K. */
export function hotColor(T: N): N {
  if (!bbTex) {
    const n = 256, d = new Uint16Array(n * 4), c = new THREE.Color(), h = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < n; i++) { const t = T0 * Math.exp((LN * i) / (n - 1)); blackbody(t, c); d.set([h(c.r), h(c.g), h(c.b), h(Math.max(-12, visual(t)))], i * 4); }
    bbTex = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat, THREE.HalfFloatType); bbTex.minFilter = bbTex.magFilter = THREE.LinearFilter; bbTex.needsUpdate = true;
  }
  return texture(bbTex, vec2(T.max(1).div(T0).log().div(LN).clamp(0, 1).mul(255 / 256).add(0.5 / 256), 0.5)).level(0);
}

// ---- stars --------------------------------------------------------------------------
export interface StarSet { dir: Float32Array; mag: Float32Array; temp: Float32Array; n: number }
/** Repeatable random numbers. */
export function rng(seed: number): () => number { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Real bright stars plus random faint ones with the true magnitude law, crowded along the Milky Way. */
export function starSet(n: number, limit = 6.4): StarSet {
  const rnd = rng(20261220), out: StarSet = { dir: new Float32Array(n * 3), mag: new Float32Array(n), temp: new Float32Array(n), n };
  const put = (i: number, d: ArrayLike<number>, m: number, t: number) => { out.dir.set(d, i * 3); out.mag[i] = m; out.temp[i] = t; };
  let i = 0;
  for (const b of BRIGHT) if (i < n) put(i++, b.dir, b.mag, starTemp(b.bv));
  const floor0 = 10 ** (-0.51 * (limit - 3.1));
  while (i < n) {
    const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), d = [q * Math.cos(a), q * Math.sin(a), z], g = GAL.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]), lat = Math.asin(g[2]);
    if (rnd() > 0.28 + 0.72 * Math.exp(-((lat / 0.24) ** 2)) * (0.65 + 0.35 * g[0])) continue;
    const mag = limit + Math.log10(floor0 + rnd() * (1 - floor0)) / 0.51, k = rnd(); // the number of stars brighter than m grows as 10^(0.51 m)
    put(i++, d, mag, k < 0.3 ? 3600 + rnd() * 1200 : k < 0.62 ? 5000 + rnd() * 2200 : k < 0.9 ? 7500 + rnd() * 3500 : 12000 + rnd() * 12000);
  }
  return out;
}

const hash2 = (p: N): N => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
/**
 * Point stars in the direction `d`, drawn at a constant size on screen however strongly the picture is bent or magnified.
 * Must be called outside loops and branches (uses derivatives). `cells` per cube face edge sets the density.
 */
export function starField(d: N, cells: number, seed = 0, px = 1.15): N {
  const a = abs(d).toVar(), mx = max(a.x, max(a.y, a.z)), isX = a.x.greaterThanEqual(mx), isY = a.y.greaterThanEqual(mx), q = select(isX, vec3(d.y, d.z, d.x), select(isY, vec3(d.z, d.x, d.y), d)).toVar();
  const face = select(isX, float(0), select(isY, float(2), float(4))).add(select(q.z.lessThan(0), float(1), float(0))), p = q.xy.div(abs(q.z)).add(1).mul(0.5 * cells).toVar(), c = floor(p), f = fract(p);
  const h = hash2(c.add(face.mul(57.3)).add(seed)).toVar(), k = hash2(c.mul(1.7).add(face.mul(13.1)).add(seed + 9.2)).toVar(), jx = dFdx(p).toVar(), jy = dFdy(p).toVar(), w = max(length(jx), length(jy)).max(1e-5).toVar();
  // offset from the star in pixels, so stars stay round however the picture is sheared
  const o = f.sub(h.mul(0.6).add(0.2)).toVar(), det = jx.x.mul(jy.y).sub(jx.y.mul(jy.x)).toVar(), inv = select(abs(det).lessThan(1e-9), float(0), float(1).div(select(abs(det).lessThan(1e-9), float(1), det))), r = length(vec2(o.x.mul(jy.y).sub(o.y.mul(jy.x)), jx.x.mul(o.y).sub(jx.y.mul(o.x))).mul(inv)).div(px);
  const shape = exp(r.mul(r).mul(-1.1)).mul(select(inv.equal(0), float(0), float(1))), m = pow(k.x, 14).mul(4).add(pow(k.x, 3).mul(0.3)).mul(float(1).sub(smoothstep(0.1, 0.4, w)));
  const tone = mix(mix(vec3(1, 0.62, 0.36), vec3(1, 0.93, 0.84), smoothstep(0, 0.45, k.y)), vec3(0.62, 0.76, 1), smoothstep(0.5, 1, k.y));
  return tone.mul(shape.mul(m));
}
