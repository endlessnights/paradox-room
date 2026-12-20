import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { HALLS, PLAN } from '../../src/environment/plan';
import { DOORS, ZoneView, cellAt, cellOf, cellsOf, neighbours } from '../../src/environment/zones';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function look(eye: THREE.Vector3, at: THREE.Vector3): ZoneView {
  const c = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 500); c.position.copy(eye); c.lookAt(at); c.updateMatrixWorld();
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); return new ZoneView().look(eye, f);
}
/** Walks along the straight line and checks that every wall is passed through an opening. */
function clear(a: THREE.Vector3, b: THREE.Vector3): boolean {
  let cell = cellAt(a.x, a.y, a.z); const p = V(0, 0, 0), n = 3000;
  for (let i = 1; i <= n; i++) {
    p.lerpVectors(a, b, i / n); const next = cellAt(p.x, p.y, p.z); if (next === cell) continue; if (!next || !cell) return false;
    const d = DOORS.find((q) => ((q.a === cell && q.b === next) || (q.b === cell && q.a === next)) && Math.abs((q.axis === 'x' ? p.x : p.z) - q.at) < 0.3 && (q.axis === 'x' ? p.z : p.x) > q.u0 && (q.axis === 'x' ? p.z : p.x) < q.u1 && p.y > q.y0 && p.y < q.y1);
    if (!d) return false; cell = next;
  }
  return true;
}
describe('visibility through doorways', () => {
  it('every hall can be reached and doors are mutual', () => { const ids = new Set(HALLS.map((h) => cellOf(h.id))); for (const a of ids) { expect(neighbours(a).length, a).toBeGreaterThan(0); for (const b of neighbours(a)) expect(neighbours(b)).toContain(a); } });
  it('from the closed corner of a laboratory the other wing is out of sight', () => { const v = look(V(-33, 1.7, -21), V(-36, 1.7, -24)); expect(v.sees('quantum')).toBe(true); for (const c of ['waves', 'chaos', 'fractals', 'cosmos', 'optics']) expect(v.sees(c), c).toBe(false); });
  it('never hides what a straight line can reach', () => {
    let seed = 7, hits = 0; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spot = () => { const h = HALLS[Math.floor(r() * HALLS.length)]; return V(h.min[0] + 0.5 + r() * (h.max[0] - h.min[0] - 1), h.min[1] + 0.3 + r() * (Math.min(h.max[1], PLAN.galleryCeil) - h.min[1] - 0.6), h.min[2] + 0.5 + r() * (h.max[2] - h.min[2] - 1)); };
    for (let i = 0; i < 4000; i++) { const a = spot(), b = spot(), from = cellAt(a.x, a.y, a.z), to = cellAt(b.x, b.y, b.z); if (from === to || !to || !clear(a, b)) continue; hits++; expect(look(a, b).reaches(to, b, 0.1), `${from} ${a.toArray()} > ${to} ${b.toArray()}`).toBe(true); }
    expect(hits).toBeGreaterThan(150);
  });
  it('an exhibit in a doorway belongs to both halls', () => { expect(cellsOf(new THREE.Box3(V(-15, 0, -1), V(-13, 2, 1))).sort()).toEqual(['atrium', 'topology']); expect(cellsOf(new THREE.Box3(V(-2, 0, 13), V(2, 2, 15)))).toEqual(['atrium']); });
});
