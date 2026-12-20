/**
 * What can be seen from where. The museum is one building without loading screens, and its halls are
 * boxes joined by doorways, so visibility is exact: the view is narrowed at every doorway it passes
 * through, and a hall that no such view reaches cannot be seen, whatever stands in it.
 */
import * as THREE from 'three/webgpu';
import { HALLS, PLAN } from './plan';

const { innerX: I, crossZ: C, groundCeil: G, galleryY: U, galleryCeil: V, halfZ: Z } = PLAN;

/** An opening in the plane `axis = at`, from (u0, y0) to (u1, y1); u is the other horizontal axis. */
export interface Door { a: string; b: string; axis: 'x' | 'z'; at: number; u0: number; u1: number; y0: number; y1: number; /** Side of the plane on which `a` lies. */ side: 1 | -1 }
const door = (a: string, b: string, axis: 'x' | 'z', at: number, mid: number, w: number, y0: number, y1: number, side: 1 | -1): Door => ({ a, b, axis, at, u0: mid - w / 2, u1: mid + w / 2, y0, y1, side });

/** The atrium and the south hall are one space: only a beam under the roof separates them. */
export const cellOf = (hall: string): string => (hall === 'lounge' ? 'atrium' : hall);
export const DOORS: readonly Door[] = (() => {
  const out: Door[] = [door('atrium', 'cosmos', 'z', PLAN.cosmosZ, 0, 9.3, 0, 9.8, 1)];
  for (const [s, n, m, so, g, gn] of [[-1, 'quantum', 'topology', 'optics', 'mathart', 'fourd'], [1, 'waves', 'chaos', 'illusions', 'fractals', 'noneuclid']] as const) {
    const c = s < 0 ? 1 : -1; // towards the middle of the building
    for (const z of [-5, 0, 5]) out.push(door('atrium', m, 'x', s * I, z, 4.1, 0, 4.8, c));
    out.push(door('atrium', so, 'x', s * I, 10, 3.1, 0, 4.4, c), door('cosmos', n, 'x', s * I, -16.5, 3.6, 0, 4.4, c));
    out.push(door(m, n, 'z', -C, s * 25, 4.4, 0, 4.6, 1), door(m, so, 'z', C, s * 25, 4.4, 0, 4.6, -1), door(g, gn, 'z', -C, s * 25, 4.8, U, U + 5.2, 1));
    // the galleries are open towards the middle along their whole length
    out.push({ a: 'atrium', b: g, axis: 'x', at: s * I, u0: -C, u1: Z, y0: G - 0.1, y1: V + 0.1, side: c }, { a: 'atrium', b: gn, axis: 'x', at: s * I, u0: PLAN.cosmosZ, u1: -C, y0: G - 0.1, y1: V + 0.1, side: c });
  }
  return out;
})();

/** Halls next to a hall, through one doorway. */
export function neighbours(hall: string): string[] { const c = cellOf(hall), s = new Set<string>(); for (const d of DOORS) { if (d.a === c) s.add(d.b); if (d.b === c) s.add(d.a); } return [...s]; }

type V3 = [number, number, number];
/** A convex bundle of rays from the eye: inside every plane (nx, ny, nz, d). */
type Beam = number[][];
const inside = (b: Beam, x: number, y: number, z: number, r: number): boolean => { for (const p of b) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false; return true; };

function clip(poly: V3[], p: number[]): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = p[0] * a[0] + p[1] * a[1] + p[2] * a[2] + p[3], db = p[0] * b[0] + p[1] * b[1] + p[2] * b[2] + p[3];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

export class ZoneView {
  /** Beams that reach each hall; empty = out of sight. */
  readonly beams = new Map<string, Beam[]>();
  /** True when the eye is outside the plan (terrace, hidden rooms): everything counts as visible. */
  open = true;
  cell: string | null = null;
  private eye: V3 = [0, 0, 0];

  /** `from` is the point whose hall the view starts in: the eye itself, or the far side of a portal. */
  look(eye: THREE.Vector3, frustum: THREE.Frustum, from: THREE.Vector3 = eye): this {
    this.beams.clear(); this.cell = cellAt(from.x, from.y, from.z); this.open = this.cell === null;
    if (this.cell === null) return this;
    this.eye = [eye.x, eye.y, eye.z];
    const first: Beam = []; for (let i = 0; i < 4; i++) { const p = frustum.planes[i]; first.push([p.normal.x, p.normal.y, p.normal.z, p.constant]); }
    this.visit(this.cell, first, [this.cell]); return this;
  }
  private visit(cell: string, beam: Beam, path: string[]): void {
    const list = this.beams.get(cell); if (list) list.push(beam); else this.beams.set(cell, [beam]);
    if (path.length > 5) return;
    for (const d of DOORS) {
      const next = d.a === cell ? d.b : d.b === cell ? d.a : null; if (!next || path.includes(next)) continue;
      const near = (this.eye[d.axis === 'x' ? 0 : 2] - d.at) * (d.a === cell ? d.side : -d.side); if (near < -0.45) continue; // a ray never comes back through a wall it has passed
      let b: Beam | null = beam;
      if (near > 0.45) { // closer than that the visitor stands in the doorway and sees everything
        const at = (u: number, y: number): V3 => (d.axis === 'x' ? [d.at, y, u] : [u, y, d.at]);
        let poly: V3[] = [at(d.u0, d.y0), at(d.u1, d.y0), at(d.u1, d.y1), at(d.u0, d.y1)];
        for (const p of beam) { poly = clip(poly, p); if (poly.length < 3) break; }
        b = poly.length < 3 ? null : this.through(poly);
      }
      if (b) this.visit(next, b, [...path, next]);
    }
  }
  private through(poly: V3[]): Beam {
    const e = this.eye, out: Beam = []; let cx = 0, cy = 0, cz = 0; for (const p of poly) { cx += p[0] / poly.length; cy += p[1] / poly.length; cz += p[2] / poly.length; }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ux = a[0] - e[0], uy = a[1] - e[1], uz = a[2] - e[2], vx = b[0] - e[0], vy = b[1] - e[1], vz = b[2] - e[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue; nx /= l; ny /= l; nz /= l;
      let w = -(nx * e[0] + ny * e[1] + nz * e[2]); if (nx * cx + ny * cy + nz * cz + w < 0) { nx = -nx; ny = -ny; nz = -nz; w = -w; } out.push([nx, ny, nz, w]);
    }
    return out;
  }
  /** The same view in a floor that mirrors at y = 0. */
  mirror(eye: THREE.Vector3, frustum: THREE.Frustum, from: readonly string[]): this {
    this.beams.clear(); this.open = false; this.cell = from[0]; this.eye = [eye.x, -eye.y, eye.z];
    const first: Beam = []; for (let i = 0; i < 4; i++) { const p = frustum.planes[i]; first.push([p.normal.x, -p.normal.y, p.normal.z, p.constant]); }
    for (const c of from) this.visit(c, first, [c]); return this;
  }
  sees(cell: string): boolean { return this.open || this.beams.has(cell); }
  /** Can any part of the sphere in `cell` be seen? */
  reaches(cell: string, c: THREE.Vector3, r: number): boolean {
    if (this.open) return true; const list = this.beams.get(cell); if (!list) return false;
    for (const b of list) if (inside(b, c.x, c.y, c.z, r)) return true; return false;
  }
}
/** Halls that a box reaches into; a tenth of a metre inside a wall does not count. */
export function cellsOf(b: THREE.Box3): string[] {
  const out = new Set<string>(), m = 0.15;
  for (const h of HALLS) if (b.max.x > h.min[0] + m && b.min.x < h.max[0] - m && b.max.y > h.min[1] + m && b.min.y < h.max[1] - m && b.max.z > h.min[2] + m && b.min.z < h.max[2] - m) out.add(cellOf(h.id));
  return [...out];
}
/** The hall (with the south hall counted to the atrium) a point lies in; walls and floors belong to the nearest hall. */
export function cellAt(x: number, y: number, z: number): string | null {
  for (const h of HALLS) if (x >= h.min[0] && x < h.max[0] && y >= h.min[1] - 0.6 && y < h.max[1] + 0.4 && z >= h.min[2] && z < h.max[2]) return cellOf(h.id);
  return null;
}
