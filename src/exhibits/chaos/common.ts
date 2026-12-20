/** Small helpers shared by the exhibits of the hall of chaos. */
import * as THREE from 'three/webgpu';
import type { ModelKit } from '../../geometry/kit';
import type { Interactable } from '../../interaction/interaction';
import type { MatName } from '../../materials/library';
import { TSL } from '../../rendering/tsl';

/** Compact powers of ten for instrument displays: 3.2e-7 becomes "3·10⁻⁷". */
export function sci(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '∞'; if (v === 0) return '0'; const a = Math.abs(v); if (a >= 0.01 && a < 10000) return (v < 0 ? '−' : '') + +a.toPrecision(digits + 1);
  let e = Math.floor(Math.log10(a)), m = a / 10 ** e; if (+m.toFixed(digits - 1) >= 10) { m /= 10; e++; } const sup = String(e).replace('-', '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]);
  return `${v < 0 ? '−' : ''}${m.toFixed(digits - 1)}·10${sup}`;
}
/** Colours of a family of nearly equal copies, t in 0..1: pale gold, orange, crimson, violet. */
const FAMILY = [0xffd27a, 0xff9a3c, 0xee4a2c, 0xb02a6a, 0x5a3fd0].map((h) => new THREE.Color(h));
export function family(t: number, out = new THREE.Color()): THREE.Color { const x = Math.min(0.9999, Math.max(0, t)) * 4, i = Math.floor(x); return out.lerpColors(FAMILY[i], FAMILY[i + 1], x - i); }

/** Engraved circular scale in the local XY plane, facing +Z. `at` gives the label of a main division or null. */
export function dialRing(k: ModelKit, r: number, n: number, o: { main?: number; len?: number; mat?: MatName; size?: number; label?: (i: number) => string | null; z?: number; inward?: boolean } = {}): void {
  const main = o.main ?? 10, len = o.len ?? r * 0.035, z = o.z ?? 0, s = o.inward === false ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, big = i % main === 0, l = big ? len : len * 0.5, q = r + s * l * 0.5;
    k.box(o.mat ?? 'brass', big ? r * 0.0055 : r * 0.003, l, 0.0012, [Math.sin(a) * q, Math.cos(a) * q, z], { bevel: 0, r: [0, 0, -a] });
    if (big && o.label) { const t = o.label(i); if (t) { const q2 = r + s * (len + (o.size ?? 0.03) * 0.9); k.label(t, [Math.sin(a) * q2, Math.cos(a) * q2, z + 0.0008], o.size ?? 0.03, { font: 'serif', weight: 700 }); } }
  }
}
/** Black velvet: swallows light at every angle, so glowing lines in front of it keep their contrast. */
export function velvet(hex = 0x030407): THREE.MeshPhysicalNodeMaterial { const m = new THREE.MeshPhysicalNodeMaterial({ color: hex, roughness: 1, metalness: 0 }); m.specularIntensity = 0.06; m.name = `chaos-velvet-${hex}`; return m; }
/** Sound panel for repeated events: allows `rate` events per second on average. */
export class Gate { private left = 1; constructor(private rate: number, private burst = 4) {} tick(dt: number): void { this.left = Math.min(this.burst, this.left + dt * this.rate); } ok(): boolean { if (this.left < 1) return false; this.left--; return true; } }
/** Clean optical glass for vitrines: only reflections near the rim of the view and a trace of tint, so what is behind keeps its colour. */
export function clearGlass(tint = 0x0a1512, base = 0.03, edge = 0.5): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: tint, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false });
  m.opacityNode = TSL.float(1).sub(TSL.dot(TSL.normalView, TSL.positionViewDirection).abs()).pow(4).mul(edge).add(base); m.name = `chaos-glass-${tint}-${base}-${edge}`; m.specularIntensity = 0.5; return m;
}
/** Lets the view turn while the thing is dragged: with a locked pointer the ray follows the camera, so otherwise nothing would move. */
export function loose(i: Interactable): Interactable { i.cursor = 'drag'; return i; }
