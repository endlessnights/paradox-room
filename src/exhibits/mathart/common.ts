import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { FONTS } from '../../geometry/labels';
import { Lines } from '../../visual/lines';
import type { ExperimentContext } from '../../experiments/experiment';

const { attribute, uniform, varying, float, vec3, mix, abs, dot, normalView, positionViewDirection, positionLocal, sin, smoothstep, cos } = TSL;
export type V3 = [number, number, number];

/** Text on an instrument display; `s` is the size in pixels. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, s: number, color: string, o: { align?: CanvasTextAlign; weight?: number; font?: 'sans' | 'serif' | 'mono'; max?: number } = {}): void {
  g.font = `${o.weight ?? 600} ${s}px ${FONTS[o.font ?? 'sans']}`; g.textAlign = o.align ?? 'left'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, x, y, o.max);
}

/** Flat facets with a colour each, rebuilt on the CPU whenever the shape changes. */
export class Facets {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>; readonly opacity = uniform(0.4);
  private p: THREE.BufferAttribute; private n: THREE.BufferAttribute; private c: THREE.BufferAttribute; private k = 0;
  constructor(readonly capacity: number, o: { glass?: boolean; rough?: number; metal?: number; film?: boolean; coat?: number } = {}) {
    const g = new THREE.BufferGeometry(), mk = (): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(capacity * 9), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', (this.p = mk())); g.setAttribute('normal', (this.n = mk())); g.setAttribute('tint', (this.c = mk())); g.setDrawRange(0, 0);
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: o.rough ?? 0.12, metalness: o.metal ?? 0, transparent: !!o.glass, depthWrite: !o.glass, clearcoat: o.coat ?? 0 }), tint = varying(attribute('tint', 'vec3')), f = float(1).sub(abs(dot(normalView, positionViewDirection))).toVar();
    m.colorNode = tint; if (o.film) m.emissiveNode = filmColor(f.oneMinus(), positionLocal.y.mul(260).add(330).add(sin(positionLocal.x.mul(9).add(positionLocal.z.mul(7))).mul(60))).mul(f.pow(2).mul(0.35).add(0.04)).mul(GLOW);
    if (o.glass) m.opacityNode = mix(this.opacity, float(1), f.pow(3).mul(0.6)).mul(smoothstep(0, 0.02, this.opacity)); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = !o.glass; this.mesh.receiveShadow = !o.glass; this.mesh.renderOrder = o.glass ? 5 : 0; this.mesh.name = 'facets';
  }
  begin(): this { this.k = 0; return this; }
  tri(a: ArrayLike<number>, b: ArrayLike<number>, c: ArrayLike<number>, q: THREE.Color): void {
    if (this.k >= this.capacity) return; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const P = this.p.array as Float32Array, M = this.n.array as Float32Array, T = this.c.array as Float32Array; let i = this.k++ * 9; for (const v of [a, b, c]) { P[i] = v[0]; P[i + 1] = v[1]; P[i + 2] = v[2]; M[i] = x; M[i + 1] = y; M[i + 2] = z; T[i] = q.r; T[i + 1] = q.g; T[i + 2] = q.b; i += 3; }
  }
  /** Convex polygon. */
  poly(p: ArrayLike<number>[], q: THREE.Color): void { for (let i = 1; i + 1 < p.length; i++) this.tri(p[0], p[i], p[i + 1], q); }
  end(): void { this.mesh.geometry.setDrawRange(0, this.k * 3); for (const a of [this.p, this.n, this.c]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.k) * 9); a.needsUpdate = true; } this.mesh.visible = this.k > 0; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
/** Colours of a soap film: two reflected waves with a half-wave loss. `c` = cosine of the viewing angle, `nm` = thickness. */
export const filmColor = (c: N, nm: N): N => { const ct = float(1).sub(float(1).sub(c.mul(c)).div(1.777)).max(0).sqrt(), ph = nm.mul(ct).mul(2 * 1.333 * Math.PI * 2); return vec3(1).sub(cos(ph.div(vec3(620, 540, 455)))).mul(0.5); };
/** Deep, rich colours of the wing. */
export const HUE = { oxblood: 0x7a1c16, blue: 0x173f6e, green: 0x1c5a46, brass: 0xc9943c, ivory: 0xb7a680, plum: 0x4a2350, teal: 0x1f6f74, rust: 0xa5481c } as const;

/** Ink on paper: long strokes kept in several line buffers, so that only the newest one is sent to the graphics card. */
export class Ink {
  readonly group = new THREE.Group(); private parts: Lines[] = []; private k = 0; private n = 0; private at: [number, number] | null = null; private tone = new THREE.Color(); private dirty = false;
  constructor(width: number, private chunk = 5000, count = 4, z = 0.0012) { for (let i = 0; i < count; i++) { const l = new Lines(chunk, { width, additive: false, minPx: 1.1 }); l.mesh.position.z = z + i * 2e-5; l.mesh.renderOrder = 2; this.parts.push(l); this.group.add(l.mesh); } this.clear(); }
  get full(): boolean { return this.k === this.parts.length - 1 && this.n >= this.chunk - 2; }
  clear(): void { for (const l of this.parts) l.begin().end(); this.k = this.n = 0; this.at = null; }
  color(c: number): void { this.tone.set(c); this.at && this.parts[this.k].color(this.tone); }
  lift(): void { this.at = null; }
  to(x: number, y: number): void {
    if (!this.at) { this.at = [x, y]; this.parts[this.k].color(this.tone).move(x, y, 0); return; } if (this.full) return;
    if (this.n >= this.chunk - 1) { this.parts[this.k].end(); this.k++; this.n = 0; this.parts[this.k].color(this.tone).move(this.at[0], this.at[1], 0); } this.parts[this.k].to(x, y, 0); this.n++; this.at = [x, y]; this.dirty = true;
  }
  flush(): void { if (this.dirty) { this.dirty = false; this.parts[this.k].end(); } }
  dispose(): void { for (const l of this.parts) l.dispose(); }
}

/** A few steady tones from one place. */
export class Tones {
  private n: { out: GainNode; pan: PannerNode; v: { o: OscillatorNode; g: GainNode }[] } | null = null;
  constructor(private ctx: ExperimentContext, private root: THREE.Object3D, private count: number) {}
  mute(): void { const n = this.n; if (!n) return; this.n = null; const c = this.ctx.audio.context!; n.out.gain.setTargetAtTime(0, c.currentTime, 0.08); setTimeout(() => { for (const v of n.v) v.o.stop(); n.pan.disconnect(); }, 600); }
  play(gain: number, list: { f: number; a: number }[]): void {
    const A = this.ctx.audio, c = A.context, bus = A.fxBus; if (!c || !bus || c.state !== 'running') return; if (gain <= 0) { this.mute(); return; }
    if (!this.n) { const out = c.createGain(), pan = c.createPanner(), p = this.root.getWorldPosition(new THREE.Vector3()); pan.refDistance = 1.5; pan.rolloffFactor = 2.2; pan.positionX.value = p.x; pan.positionY.value = p.y + 1.3; pan.positionZ.value = p.z; out.gain.value = 0; out.connect(pan).connect(bus); this.n = { out, pan, v: Array.from({ length: this.count }, () => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; g.gain.value = 0; o.connect(g).connect(out); o.start(); return { o, g }; }) }; }
    const n = this.n, t = c.currentTime; n.out.gain.setTargetAtTime(gain, t, 0.06); n.v.forEach((v, i) => { const x = list[i]; if (x) v.o.frequency.setTargetAtTime(x.f, t, 0.02); v.g.gain.setTargetAtTime(x ? x.a : 0, t, 0.05); });
  }
}
/** A flat body from an outline with holes, thickness along z from 0. */
export function plate(outline: [number, number][], depth: number, holes: [number, number][][] = [], bevel = 0): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(outline.map((p) => new THREE.Vector2(...p))); for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p)))); return new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, bevelOffset: -bevel, curveSegments: 1 }).translate(0, 0, bevel) as THREE.ExtrudeGeometry;
}
export const ring = (r: number, n = 64, cx = 0, cy = 0): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
/** Where a ray meets the local plane z = 0 of an object. */
const _ray = new THREE.Ray(), _inv = new THREE.Matrix4();
export function onPlane(o: THREE.Object3D, r: THREE.Ray): [number, number] | null { _ray.copy(r).applyMatrix4(_inv.copy(o.matrixWorld).invert()); const s = -_ray.origin.z / _ray.direction.z; return s > 0 ? [_ray.origin.x + _ray.direction.x * s, _ray.origin.y + _ray.direction.y * s] : null; }
/** Inks that stay dark under bright light. */
export const INKS = [0x0a1840, 0x5a0d0a, 0x0a3324, 0x2a0e3c, 0x573004, 0x0c0a08];
