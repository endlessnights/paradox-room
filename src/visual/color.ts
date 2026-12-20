/** Colour science shared by the exhibits: spectrum, black body, gradients. CPU and shader versions. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';

const { vec3, mix, exp, float, select, cos, mat3 } = TSL;
const g = (x: number, m: number, a: number, b: number) => { const t = (x - m) * (x < m ? a : b); return Math.exp(-0.5 * t * t); };
/** CIE 1931 2-degree observer, multi-lobe fit by Wyman, Sloan and Shirley (2013). */
export const cieXYZ = (nm: number): [number, number, number] => [
  0.362 * g(nm, 442, 0.0624, 0.0374) + 1.056 * g(nm, 599.8, 0.0264, 0.0323) - 0.065 * g(nm, 501.1, 0.049, 0.0382),
  0.821 * g(nm, 568.8, 0.0213, 0.0247) + 0.286 * g(nm, 530.9, 0.0613, 0.0322),
  1.217 * g(nm, 437, 0.0845, 0.0278) + 0.681 * g(nm, 459, 0.0385, 0.0725),
];
export const xyzToRgb = (x: number, y: number, z: number): [number, number, number] => [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
/** Linear RGB of a pure wavelength, brought into gamut; peak channel = 1, fading at the ends of the visible range. */
export function wavelengthColor(nm: number, out = new THREE.Color()): THREE.Color {
  const [x, y, z] = cieXYZ(nm); let c = xyzToRgb(x, y, z); const lo = Math.min(...c, 0); c = c.map((v) => v - lo) as typeof c; const m = Math.max(...c, 1e-6);
  const edge = Math.min(1, Math.max(0, (nm - 380) / 40)) * Math.min(1, Math.max(0, (730 - nm) / 60));
  return out.setRGB((c[0] / m) * edge, (c[1] / m) * edge, (c[2] / m) * edge, THREE.LinearSRGBColorSpace);
}
const lobe = (x: N, m: number, a: number, b: number): N => { const t = x.sub(m).mul(select(x.lessThan(m), float(a), float(b))); return exp(t.mul(t).mul(-0.5)); };
/** Shader version: linear RGB contribution of wavelength `nm` (not normalised, sums to white over the spectrum). */
export const spectrumTSL = (nm: N): N => {
  const x = lobe(nm, 442, 0.0624, 0.0374).mul(0.362).add(lobe(nm, 599.8, 0.0264, 0.0323).mul(1.056)).sub(lobe(nm, 501.1, 0.049, 0.0382).mul(0.065));
  const y = lobe(nm, 568.8, 0.0213, 0.0247).mul(0.821).add(lobe(nm, 530.9, 0.0613, 0.0322).mul(0.286));
  const z = lobe(nm, 437, 0.0845, 0.0278).mul(1.217).add(lobe(nm, 459, 0.0385, 0.0725).mul(0.681));
  return mat3(3.2406, -0.9689, 0.0557, -1.5372, 1.8758, -0.204, -0.4986, 0.0415, 1.057).mul(vec3(x, y, z));
};
/** Linear RGB of a black body at T kelvin, brightest channel = 1. */
export function blackbody(T: number, out = new THREE.Color()): THREE.Color {
  let X = 0, Y = 0, Z = 0; for (let nm = 380; nm <= 730; nm += 10) { const l = nm * 1e-9, B = 1 / (l ** 5 * (Math.exp(0.0143878 / (l * T)) - 1)), [x, y, z] = cieXYZ(nm); X += B * x; Y += B * y; Z += B * z; }
  const c = xyzToRgb(X, Y, Z).map((v) => Math.max(0, v)), m = Math.max(...c); return out.setRGB(c[0] / m, c[1] / m, c[2] / m, THREE.LinearSRGBColorSpace);
}
/** Inigo Quilez cosine palette. */
export const cosine = (t: N, a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): N => vec3(...a).add(vec3(...b).mul(cos(vec3(...c).mul(t).add(vec3(...d)).mul(6.28318))));
export type RampName = keyof typeof RAMPS;
/** Gradients in linear light, dark to bright; `signed` runs blue - dark - amber for values around zero. */
export const RAMPS = {
  ember: [0x05020a, 0x3b0a3f, 0xa32a2c, 0xf2872b, 0xfff0b8],
  sea: [0x02040c, 0x0a2c5e, 0x117a8c, 0x53d1a5, 0xf4ffd8],
  brass: [0x0a0603, 0x4b2a0e, 0xa86a22, 0xeebb5e, 0xfff4d6],
  violet: [0x04020c, 0x28145e, 0x6f3fc4, 0xd888e0, 0xfff0ff],
  ice: [0x01030a, 0x0c2566, 0x2d6fd6, 0x8fcbff, 0xffffff],
  signed: [0x9fd8ff, 0x1c62d8, 0x04050a, 0xd8641c, 0xffe09f],
  viridis: [0x440154, 0x3b528b, 0x21918c, 0x5ec962, 0xfde725],
} as const;
const rampColors = new Map<string, THREE.Color[]>();
const colors = (n: RampName) => { let c = rampColors.get(n); if (!c) rampColors.set(n, (c = RAMPS[n].map((h) => new THREE.Color(h)))); return c; };
export function ramp(name: RampName, t: number, out = new THREE.Color()): THREE.Color { const c = colors(name), x = Math.min(0.9999, Math.max(0, t)) * 4, i = Math.floor(x); return out.lerpColors(c[i], c[i + 1], x - i); }
export const rampTSL = (name: RampName, t: N): N => { const c = colors(name).map((q) => vec3(q.r, q.g, q.b)), x = t.clamp(0, 1).mul(4).toVar(); return mix(mix(mix(mix(c[0], c[1], x.clamp(0, 1)), c[2], x.sub(1).clamp(0, 1)), c[3], x.sub(2).clamp(0, 1)), c[4], x.sub(3).clamp(0, 1)); };
/** Hue wheel for phases, angle in radians. Even brightness. */
export const phaseTSL = (a: N): N => cos(vec3(0, -2.0944, 2.0944).add(a)).mul(0.5).add(0.5).pow(1.4).mul(0.94).add(0.06);
export const phaseColor = (a: number, out = new THREE.Color()): THREE.Color => out.setRGB(...([0, -2.0944, 2.0944].map((d) => ((Math.cos(a + d) * 0.5 + 0.5) ** 1.4) * 0.94 + 0.06) as [number, number, number]), THREE.LinearSRGBColorSpace);
