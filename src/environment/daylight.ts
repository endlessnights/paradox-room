/** Sun position and sky colours as a function of the hour. Pure maths. */
import * as THREE from 'three/webgpu';
import { SUN_HOURS, type GiBasis } from '../rendering/lightField';
import type { LampMode } from '../settings/settings';

const LAT = (46.5 * Math.PI) / 180, DECL = (14 * Math.PI) / 180;

/** Direction towards the sun; the south facade faces +z. */
export function sunDirection(hour: number, target = new THREE.Vector3()): THREE.Vector3 {
  const h = ((hour - 12.6) / 24) * Math.PI * 2;
  const sinE = Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(h);
  const e = Math.asin(sinE), cosE = Math.cos(e) || 1e-6;
  const south = (Math.sin(LAT) * Math.cos(DECL) * Math.cos(h) - Math.cos(LAT) * Math.sin(DECL)) / cosE;
  const west = (Math.cos(DECL) * Math.sin(h)) / cosE;
  return target.set(-west * cosE, sinE, south * cosE).normalize();
}

type Key = { e: number; zenith: number; horizon: number; sun: number; sunI: number; skyI: number; night: number };
// e = sun elevation in degrees
const KEYS: Key[] = [
  { e: -90, zenith: 0x060b1c, horizon: 0x0e1730, sun: 0xff7a3a, sunI: 0, skyI: 0.05, night: 1 },
  { e: -14, zenith: 0x070d20, horizon: 0x131d3a, sun: 0xff7a3a, sunI: 0, skyI: 0.06, night: 1 },
  { e: -6, zenith: 0x14224a, horizon: 0x6d4a58, sun: 0xff7038, sunI: 0, skyI: 0.16, night: 0.7 },
  { e: -0.5, zenith: 0x2b4577, horizon: 0xe08a55, sun: 0xff7a3c, sunI: 0.25, skyI: 0.42, night: 0.12 },
  { e: 6, zenith: 0x3a66a6, horizon: 0xf0b98a, sun: 0xffa766, sunI: 2.6, skyI: 0.75, night: 0 },
  { e: 18, zenith: 0x3674c4, horizon: 0xc9d6e2, sun: 0xffd2a0, sunI: 4.6, skyI: 1, night: 0 },
  { e: 55, zenith: 0x2766b8, horizon: 0xb4cde6, sun: 0xfff0dc, sunI: 5.6, skyI: 1.1, night: 0 },
  { e: 90, zenith: 0x2766b8, horizon: 0xb4cde6, sun: 0xfff2e2, sunI: 5.8, skyI: 1.1, night: 0 },
];

export interface DayState { hour: number; sunDir: THREE.Vector3; elevation: number; zenith: THREE.Color; horizon: THREE.Color; sunColor: THREE.Color; sunI: number; skyI: number; night: number; lampW: number; lampC: number }

export function dayState(hour: number, lamps: LampMode): DayState {
  const sunDir = sunDirection(hour), elevation = (Math.asin(sunDir.y) * 180) / Math.PI;
  let i = 0;
  while (i < KEYS.length - 2 && elevation > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = Math.min(1, Math.max(0, (elevation - a.e) / (b.e - a.e)));
  const mixC = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), k), mix = (x: number, y: number) => x + (y - x) * k;
  const night = mix(a.night, b.night), dusk = 1 - Math.min(1, Math.max(0, (elevation + 2) / 16));
  const auto: [number, number] = [0.6 + 0.4 * dusk, 0.6 + 0.4 * dusk];
  const [lampW, lampC] = lamps === 'auto' ? auto : lamps === 'gallery' ? [1, 1] : lamps === 'warm' ? [1.1, 0.12] : lamps === 'dim' ? [0.2, 0.2] : [0, 0];
  return { hour, sunDir, elevation, zenith: mixC(a.zenith, b.zenith), horizon: mixC(a.horizon, b.horizon), sunColor: mixC(a.sun, b.sun), sunI: mix(a.sunI, b.sunI), skyI: mix(a.skyI, b.skyI), night, lampW, lampC };
}

/** Weights of the baked light volumes for a given moment. */
export function giWeights(d: DayState): Partial<Record<GiBasis, THREE.Color>> {
  const w: Partial<Record<GiBasis, THREE.Color>> = {};
  // Photographic liberty: indoor daylight is lifted, as an adapted eye would see it.
  w.sky = d.zenith.clone().lerp(d.horizon, 0.7).multiplyScalar(d.skyI * 4.2);
  const sun = d.sunColor.clone().multiplyScalar(d.sunI * 2.1), H = SUN_HOURS;
  const h = Math.min(H[H.length - 1], Math.max(H[0], d.hour));
  for (let i = 0; i < H.length - 1; i++) if (h >= H[i] && h <= H[i + 1]) {
    const k = (h - H[i]) / (H[i + 1] - H[i]);
    w[`sun${i}` as GiBasis] = sun.clone().multiplyScalar(1 - k);
    w[`sun${i + 1}` as GiBasis] = sun.clone().multiplyScalar(k);
    break;
  }
  w.lampsWarm = new THREE.Color(d.lampW, d.lampW, d.lampW).multiplyScalar(2.6);
  w.lampsCool = new THREE.Color(d.lampC, d.lampC, d.lampC).multiplyScalar(2.6);
  return w;
}

/** Uniform fill light: light scattered by lampshades and dust that the bake does not see. */
export function giFill(d: DayState): THREE.Color {
  return new THREE.Color(0.085, 0.066, 0.045).multiplyScalar(d.lampW).add(new THREE.Color(0.02, 0.024, 0.03).multiplyScalar(d.lampC)).add(d.horizon.clone().multiplyScalar(0.07 * d.skyI)).add(new THREE.Color(0.004, 0.006, 0.011));
}
