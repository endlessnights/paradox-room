import * as THREE from 'three/webgpu';
import { TSL } from '../rendering/tsl';
import { steady } from '../rendering/fastpath';

const { attribute, length, max, min, vec2, select, smoothstep, color, abs, float } = TSL;
let shared: THREE.MeshBasicNodeMaterial | null = null;

function material(): THREE.MeshBasicNodeMaterial {
  if (shared) return shared;
  const m = (shared = steady(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  const p = attribute('aP', 'vec2'), h = attribute('aH', 'vec3');
  const q = abs(p).sub(h.xy), box = length(max(q, vec2(0))).add(min(max(q.x, q.y), float(0))), disc = length(p.div(h.xy)).sub(1).mul(min(h.x, h.y));
  const d = select(h.z.greaterThan(0.5), disc, box);
  m.colorNode = color(0x000000);
  m.opacityNode = smoothstep(0.34, -0.05, d).pow(1.7).mul(0.72);
  m.name = 'contact-shadow';
  return m;
}
/** One mesh of soft dark decals for everything that stands on the floor. */
export function contactShadows(prints: { x: number; z: number; w: number; d: number; r: number; round: boolean }[]): THREE.Mesh {
  const pos: number[] = [], aP: number[] = [], aH: number[] = [], idx: number[] = [], pad = 0.36;
  for (const f of prints) {
    const b = pos.length / 3, hx = f.w / 2, hz = f.d / 2, c = Math.cos(f.r), s = Math.sin(f.r);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = sx * (hx + pad), z = sz * (hz + pad); pos.push(f.x + x * c + z * s, 0.004, f.z - x * s + z * c); aP.push(x, z); aH.push(hx, hz, f.round ? 1 : 0); }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 2)); g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, material()); m.name = 'contact'; m.renderOrder = 1; return m;
}
/** Switches the dark pools under stands on and off. */
export const showContacts = (on: boolean): void => { material().visible = on; };
export const isContactMaterial = (m: unknown): boolean => m === shared;
