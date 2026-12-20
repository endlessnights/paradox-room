/** Laboratory hardware and drawing helpers shared by the exhibits of the quantum wing. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { L10n } from '../../core/types';
import type { ModelKit } from '../../geometry/kit';
import type { V3 } from '../../geometry/primitives';
import type { MaterialLibrary, MatName } from '../../materials/library';
import { FONTS } from '../../geometry/labels';
import { INK, Screen } from '../../visual/screen';
import { toHalf } from '../../science/diffraction';

const { float, abs, dot, normalView, positionViewDirection, normalLocal, color, vec3, uniform, uv, smoothstep, exp } = TSL;
export const TAU = Math.PI * 2;
export const AMBER = 0xffa63a, TEAL = 0x3fd8c4, BLUE = 0x4f9dff, ROSE = 0xff5f6e;

/** Number with the decimal sign of the current language. */
export const num = (v: number, d = 2): string => { const s = v.toFixed(d).replace('-', '−'); return t(L(s.replace('.', ','), s)); };
/** Whole number with thin spaces between thousands. */
export const whole = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
/** Number times a power of ten for very large and very small values. */
export const power = (v: number): string => { if (!Number.isFinite(v)) return '∞'; const e = Math.floor(Math.log10(v)); if (e >= -2 && e < 4) return num(v, e < 0 ? 3 : e < 1 ? 2 : e < 2 ? 1 : 0); const sup = String(e).split('').map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])).join(''); return `${num(v / 10 ** e, 1)}·10${sup}`; };
export const write = (g: CanvasRenderingContext2D, s: string | L10n, x: number, y: number, size: number, ink: string = INK.text, align: CanvasTextAlign = 'left', font: keyof typeof FONTS = 'sans', weight = 700): void => { g.font = `${weight} ${size}px ${FONTS[font]}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = ink; g.fillText(typeof s === 'string' ? s : t(s), x, y); };
/** Glowing cold-cathode digits. */
export function nixie(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, ink = '#ff8a2c', align: CanvasTextAlign = 'center'): void { g.font = `500 ${size}px ${FONTS.mono}`; g.textAlign = align; g.textBaseline = 'middle'; g.strokeStyle = ink; g.lineJoin = 'round'; for (const [w, a] of [[0.34, 0.07], [0.2, 0.12], [0.1, 0.2]]) { g.globalAlpha = a; g.lineWidth = size * w; g.strokeText(s, x, y); } g.globalAlpha = 1; g.fillStyle = '#ffd9a8'; g.fillText(s, x, y); }

/** Polished solid glass, clear in the middle and bright at grazing angles. */
export function clearGlass(tint = 0xa8d8d8, o: { body?: number; rim?: number; name?: string; power?: number } = {}): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), f = float(1).sub(abs(dot(normalView, positionViewDirection))).pow(o.power ?? 3);
  m.colorNode = color(tint); m.opacityNode = f.mul(o.rim ?? 0.5).add(o.body ?? 0.08).clamp(0, 1); m.ior = 1.5; m.name = o.name ?? `q-glass-${tint.toString(16)}-${o.body ?? 0}-${o.rim ?? 0}`; return m;
}
/** Glow with a brightness that can change at run time. */
export function lampMaterial(hex: number, k = 1): { m: THREE.MeshBasicNodeMaterial; level: N; tint: N } { const level = uniform(k), tint = uniform(new THREE.Color(hex)), m = new THREE.MeshBasicNodeMaterial(); m.colorNode = tint.mul(level).add(tint.mul(0.02)).mul(GLOW); m.name = `lamp-${m.uuid.slice(0, 8)}`; return { m, level, tint }; }

/** Copper winding between two flanges, axis local Y, centred. */
export function coil(k: ModelKit, r: number, R: number, h: number, o: { turns?: number; mat?: MatName; flange?: MatName; seg?: number } = {}): void {
  const n = o.turns ?? Math.max(4, Math.round(h / 0.011)), p: [number, number][] = [], f = Math.min(0.012, h * 0.12), q = h - 2 * f, d = q / n; for (let i = 0; i < n; i++) for (const [u, v] of [[0.04, -1], [0.3, -0.2], [0.5, 0], [0.7, -0.2], [0.96, -1]]) p.push([R + v * d * 0.42, -q / 2 + (i + u) * d]);
  k.lathe(o.mat ?? 'copper', p, [0, 0, 0], { seg: o.seg ?? 44, crease: 75 }); for (const s of [-1, 1]) k.lathe(o.flange ?? 'enamelBlack', [[r, -f / 2], [R * 1.07, -f / 2], [R * 1.08, 0], [R * 1.07, f / 2], [r, f / 2]], [0, (s * (h - f)) / 2, 0], { seg: o.seg ?? 44 });
  k.lathe('enamelBlack', [[r, h / 2], [r, -h / 2]], [0, 0, 0], { seg: 32 });
}
/** Electron valve standing at p; the cathode glows. */
export function valve(k: ModelKit, lib: MaterialLibrary, p: V3, s = 1): void {
  const q = k.at(p[0], p[1], p[2], 0, 0, 0, s); q.cyl('enamelBlack', 0.017, 0.024, [0, 0.012, 0], { seg: 20 }); q.lathe('glass', [[0.015, 0.024], [0.0175, 0.034], [0.0185, 0.05], [0.0175, 0.068], [0.012, 0.08], [0.004, 0.085], [0.003, 0.092], [0, 0.093]], [0, 0, 0], { seg: 20 });
  q.cyl('steelDark', 0.0095, 0.034, [0, 0.051, 0], { seg: 14 }); q.cyl('steel', 0.012, 0.0015, [0, 0.069, 0], { seg: 16 }); q.cyl(lib.glow(0xff7a24, 2.4), 0.0026, 0.007, [0, 0.0735, 0], { seg: 8 }); for (const x of [-0.0125, 0.0125]) q.rod('steel', [x, 0.026, 0], [x, 0.07, 0], 0.0008, 5);
}
/** Bolted round window facing local +Z. */
export function porthole(k: ModelKit, r: number, p: V3, rot: V3 = [0, 0, 0], o: { mat?: MatName; bolts?: number } = {}): void {
  const q = k.at(p[0], p[1], p[2], rot[0], rot[1], rot[2]); q.lathe(o.mat ?? 'brass', [[r, -0.012], [r * 1.34, -0.012], [r * 1.36, 0], [r * 1.34, 0.01], [r * 1.12, 0.014], [r, 0.01], [r, -0.012]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); q.cyl('glass', r, 0.003, [0, 0, 0.003], { r: [Math.PI / 2, 0, 0], seg: 36 });
  const n = o.bolts ?? 8; for (let i = 0; i < n; i++) { const a = (i / n) * TAU; q.hexBolt([Math.cos(a) * r * 1.22, Math.sin(a) * r * 1.22, 0.009], [Math.PI / 2, 0, 0], r * 0.065 + 0.0015); }
}
/** Enamel instrument cabinet with vents, handles and feet; p is the floor centre. The front is free for screens and labels. */
export function rack(k: ModelKit, w: number, h: number, d: number, p: V3, mat: MatName = 'enamelGreen', o: { collide?: boolean; vents?: boolean } = {}): void {
  const q = k.at(p[0], p[1], p[2]); for (const x of [-1, 1]) for (const z of [-1, 1]) q.cyl('rubber', 0.022, 0.04, [x * (w / 2 - 0.05), 0.02, z * (d / 2 - 0.05)], { seg: 16 }); q.block(mat, w, h - 0.04, d, [0, 0.04, 0], { bevel: 0.014 }); q.box('steelDark', w - 0.05, h - 0.1, 0.006, [0, 0.04 + (h - 0.04) / 2, d / 2 + 0.001], { bevel: 0.002 });
  for (const s of [-1, 1]) q.tube('steel', [[s * (w / 2 - 0.045), h * 0.5 - 0.07, d / 2], [s * (w / 2 - 0.045), h * 0.5 - 0.07, d / 2 + 0.035], [s * (w / 2 - 0.045), h * 0.5 + 0.07, d / 2 + 0.035], [s * (w / 2 - 0.045), h * 0.5 + 0.07, d / 2]], 0.005, { smooth: 14, sides: 8 });
  if (o.vents !== false) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) q.box('black', 0.002, 0.012, d * 0.55, [s * (w / 2 + 0.0004), h * 0.62 + i * 0.026, 0], { bevel: 0 }); if (o.collide !== false) q.collider('box', [0, h / 2, 0], [w, h, d]);
}
/** Round ticks on a dial facing +Z; angles run clockwise from `from` over `arc`. */
export function ticks(k: ModelKit, R: number, n: number, p: V3, o: { arc?: number; from?: number; len?: number; major?: number; mat?: MatName } = {}): void {
  const arc = o.arc ?? TAU, g = k.at(p[0], p[1], p[2]), m = arc > 6.28 ? n : n - 1, from = o.from ?? Math.PI / 2 + arc / 2; for (let i = 0; i < n; i++) { const a = from - (i / m) * arc, big = i % (o.major ?? 5) === 0, l = (o.len ?? R * 0.08) * (big ? 1.7 : 1); g.box(o.mat ?? 'ivory', l, R * (big ? 0.016 : 0.009), 0.0008, [Math.cos(a) * (R - l / 2), Math.sin(a) * (R - l / 2), 0], { r: [0, 0, a], bevel: 0 }); }
}
/** Plate on which single hits are collected, shown through `light()`; texture cells hold the exposure. */
export class HitPlate {
  readonly data: Float32Array; readonly gain = uniform(1); readonly tex: THREE.DataTexture; total = 0; private half: Uint16Array; private dirty = false; private wait = 0;
  constructor(readonly w: number, readonly h: number) { this.data = new Float32Array(w * h); this.half = new Uint16Array(w * h); const x = (this.tex = new THREE.DataTexture(this.half, w, h, THREE.RedFormat, THREE.HalfFloatType)); x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; }
  /** One hit at u, v in 0..1 (v upwards). */
  hit(u: number, v: number, k = 1): void {
    const x = u * this.w - 0.5, y = v * this.h - 0.5, i0 = Math.round(x), j0 = Math.round(y); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue; const q = j * this.w + i, r2 = (i - x) ** 2 + (j - y) ** 2; this.data[q] += k * Math.exp(-r2 * 1.5); this.half[q] = toHalf(this.data[q]); } this.total++; this.dirty = true;
  }
  clear(): void { this.data.fill(0); this.half.fill(0); this.total = 0; this.dirty = true; this.wait = 0; }
  /** Uploads at most 30 times a second; `peak` is how many times the mean density the brightest place gets. */
  flush(dt: number, peak = 2): void { this.wait -= dt; const mean = (this.total * 2.09) / (this.w * this.h); this.gain.value = 1.7 / Math.max(1, mean * peak * 0.8); if (!this.dirty || this.wait > 0) return; this.wait = 1 / 30; this.dirty = false; this.tex.needsUpdate = true; }
  /** 0..1 brightness at a uv node. */
  light(p: N = uv()): N { return float(1).sub(exp(TSL.texture(this.tex, p).r.mul(this.gain).negate())); }
  dispose(): void { this.tex.dispose(); }
}
/** Dark phosphor glass that glows where hits were collected. */
export function phosphor(plate: HitPlate, tint: N, o: { base?: number; grain?: boolean } = {}): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: o.base ?? 0x07100f, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.08 }), q = plate.light(), p = uv(), edge = smoothstep(0, 0.012, p.x).mul(smoothstep(1, 0.988, p.x)).mul(smoothstep(0, 0.03, p.y)).mul(smoothstep(1, 0.97, p.y));
  m.emissiveNode = tint.mul(q).mul(1.7).add(vec3(1, 1, 1).mul(q.pow(3)).mul(0.28)).add(tint.mul(0.0035)).mul(edge).mul(GLOW); m.name = 'phosphor'; m.userData.noRoomEnv = true; return m;
}
void normalLocal;

/** Base class with push buttons and small conveniences. */
export abstract class Lab extends Experiment {
  private buttons: { cap: THREE.Object3D; t: number; y: number }[] = [];
  /** Push button whose face looks along local +Y of the given pose. Returns its group. */
  protected button(p: V3, rot: V3, r: number, mat: MatName, hint: L10n, press: () => void, o: { label?: string | L10n; parent?: THREE.Object3D; size?: number; ink?: string } = {}): THREE.Group {
    const g = new THREE.Group(); g.position.set(...p); g.rotation.set(...rot); const a = this.kit(); a.lathe('brass', [[r * 1.3, 0], [r * 1.32, 0.003], [r * 1.22, 0.008], [r * 1.06, 0.009], [r * 1.06, 0]], [0, 0, 0], { seg: 32 }); g.add(a.build('collar'));
    const b = this.kit(); b.lathe(mat, [[r, 0], [r, 0.012], [r * 0.92, 0.0165], [r * 0.6, 0.0155], [0, 0.015]], [0, 0, 0], { seg: 32 }); if (o.label) b.label(o.label, [0, 0.0162, 0], o.size ?? r * 1.05, { r: [-Math.PI / 2, 0, 0], color: o.ink ?? '#f6ecd4', weight: 700, font: 'serif' }); const cap = b.build('cap'); g.add(cap); this.add(g, o.parent); const s = { cap, t: 1, y: 0 }; this.buttons.push(s);
    this.touch({ object: g, radius: r * 1.5, cursor: 'press', hint, onPress: () => { s.t = 0; this.ctx.audio.ui('click', g.getWorldPosition(new THREE.Vector3())); press(); } }); return g;
  }
  /** Call from frame(): springs the buttons back. */
  protected buttonsFrame(dt: number): void { for (const b of this.buttons) if (b.t < 1) { b.t = Math.min(1, b.t + dt * 4); b.cap.position.y = -0.006 * Math.sin(Math.PI * Math.min(1, b.t)); } }
  /** Instrument display without the glare of the hall; freed together with the exhibit. */
  protected display(w: number, h: number, ppm: number, hz: number, p: V3, rot: V3 = [0, 0, 0], parent: THREE.Object3D = this.root): Screen { const s = new Screen(w, h, ppm, hz); s.mesh.material.userData.noRoomEnv = true; s.mesh.material.clearcoat = 0.3; s.mesh.position.set(...p); s.mesh.rotation.set(...rot); this.add(s.mesh, parent); this.defer(() => s.dispose()); return s; }
  /** Changes a parameter from inside the exhibit and refreshes the console. */
  protected put(key: string, v: number | string | boolean): void { this.params.set(key, v); this.ctx.consoles.markDirty(this); }
  protected at(x: number, y: number, z: number): THREE.Vector3 { return this.root.localToWorld(new THREE.Vector3(x, y, z)); }
  /** Pointer for a round gauge: a group turning about its own z axis. */
  protected pointer(len: number, p: V3, mat: MatName = 'enamelRed', parent: THREE.Object3D = this.root, rot: V3 = [0, 0, 0]): THREE.Group { const g = new THREE.Group(), k = this.kit(); k.extrude(mat, [[-len * 0.035, -len * 0.2], [len * 0.035, -len * 0.2], [len * 0.012, len], [-len * 0.012, len]], 0.0016, [0, 0, 0], { bevel: 0 }); k.cyl('brass', len * 0.08, 0.004, [0, 0, 0.001], { r: [Math.PI / 2, 0, 0], seg: 18 }); g.add(k.build('pointer')); const h = new THREE.Group(); h.position.set(...p); h.rotation.set(...rot); h.add(g); this.add(h, parent); return g; }
}
