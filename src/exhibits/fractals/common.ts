import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { L } from '../../core/i18n';
import type { EnumParam } from '../../core/types';

/** Closed colour circles (sRGB), used for everything that counts iterations. */
const WHEELS = {
  night: [0x03061a, 0x0c2f7a, 0x3f86c8, 0xf2e4bd, 0xe08a22, 0x5a1a0c],
  ember: [0x0a0306, 0x5a1018, 0xc8481a, 0xf7c25a, 0x8a3a1a, 0x24101c],
  peacock: [0x02100f, 0x0b4a4e, 0x1fa08a, 0xe9dc9a, 0xb5691f, 0x2a1230],
  ivory: [0x120c08, 0x4a3524, 0xb99a6a, 0xf6ecd2, 0x9a8b78, 0x2c2a2c],
  orchid: [0x08041a, 0x3a1a6a, 0xa0409a, 0xf4c9b0, 0x3f7f9a, 0x0c2440],
} as const;
export type WheelName = keyof typeof WHEELS;
export const WHEEL_PARAM = (def: WheelName = 'night'): EnumParam => ({ type: 'enum', label: L('Краски', 'Colours'), default: def, options: [{ value: 'night', label: L('ночь', 'night') }, { value: 'ember', label: L('угли', 'embers') }, { value: 'peacock', label: L('павлин', 'peacock') }, { value: 'ivory', label: L('кость', 'ivory') }, { value: 'orchid', label: L('орхидея', 'orchid') }] });
/** A colour wheel in a small texture, so that palettes change without new shaders. */
export class Wheel {
  readonly tex: THREE.DataTexture; private data = new Uint8Array(256 * 4);
  constructor(name: WheelName = 'night') { const t = (this.tex = new THREE.DataTexture(this.data, 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; this.set(name); }
  set(name: string): void {
    const w = WHEELS[(name in WHEELS ? name : 'night') as WheelName];
    for (let i = 0; i < 256; i++) { const x = (i / 256) * w.length, k = Math.floor(x), f = x - k, s = f * f * (3 - 2 * f) * 0.6 + f * 0.4, a = w[k], b = w[(k + 1) % w.length]; for (let c = 0; c < 3; c++) { const sh = 16 - 8 * c; this.data[i * 4 + c] = Math.round(((a >> sh) & 255) * (1 - s) + ((b >> sh) & 255) * s); } this.data[i * 4 + 3] = 255; }
    this.tex.needsUpdate = true;
  }
  /** Linear colour at t (period 1). */
  at(t: N): N { return TSL.texture(this.tex, TSL.vec2(t, 0.5)).level(0).rgb; }
  css(t: number): string { const i = (Math.floor(t * 256) & 255) * 4; return `rgb(${this.data[i]},${this.data[i + 1]},${this.data[i + 2]})`; }
  color(t: number, out = new THREE.Color()): THREE.Color { const i = (Math.floor(t * 256) & 255) * 4; return out.setRGB(this.data[i] / 255, this.data[i + 1] / 255, this.data[i + 2] / 255, THREE.SRGBColorSpace); }
  dispose(): void { this.tex.dispose(); }
}

/** The point of the Mandelbrot set from which the Julia set next to it is made. Shared by both exhibits. */
export const julia = { x: -0.7436, y: 0.1318, version: 0, set(x: number, y: number): void { this.x = x; this.y = y; this.version++; } };

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', sup = (n: number) => (n < 0 ? '⁻' : '') + String(Math.abs(n)).replace(/\d/g, (d) => SUP[+d]);
/** 12 345 or 3.4·10¹². */
export function big(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '∞'; if (v === 0) return '0'; const a = Math.abs(v); if (a < 1e6 && a >= 1e-3) return a >= 100 ? Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009') : String(+v.toPrecision(digits + 1));
  let e = Math.floor(Math.log10(a)), m = v / 10 ** e; if (+m.toFixed(digits - 1) >= 10) { m /= 10; e++; } return `${m.toFixed(digits - 1)}·10${sup(e)}`;
}
/** Rotation that carries +z to a direction. */
export const facing = (d: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize());
