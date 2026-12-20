/**
 * ModelKit: the workshop every model in the building comes from.
 * Parts are collected per material and merged, so a detailed instrument made
 * of hundreds of pieces costs only a few draw calls.
 */
import * as THREE from 'three/webgpu';
import { boxGeo, cylGeo, fromThree, latheGeo, raw, sphereGeo, surfaceGeo, toGeometry, tubeGeo, type RawGeo, type V3 } from './primitives';
import type { MaterialLibrary, MatName } from '../materials/library';
import type { LabelAtlas, LabelOptions } from './labels';
import type { L10n } from '../core/types';

export type Mat = MatName | THREE.Material;
export interface Place { p?: V3; r?: V3; s?: number | V3 }
export interface ColliderSpec { kind: 'box' | 'cylinder'; center: V3; size: V3; quat: [number, number, number, number]; material?: 'stone' | 'wood' | 'metal' | 'carpet' }
type BoxOpts = { bevel?: number; r?: V3; grain?: 'x' | 'y' | 'z' };

interface Shared { buckets: Map<string, RawGeo>; mats: Map<string, THREE.Material>; colliders: ColliderSpec[]; noShadow: Set<string>; labels: RawGeo }

const compose = (p: V3, r: V3, s: V3) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

export class ModelKit {
  private shared: Shared;
  constructor(readonly lib: MaterialLibrary, readonly atlas: LabelAtlas | null = null, private matrix = new THREE.Matrix4(), shared?: Shared) {
    this.shared = shared ?? { buckets: new Map(), mats: new Map(), colliders: [], noShadow: new Set(), labels: raw() };
  }

  private child(local: THREE.Matrix4): ModelKit { return new ModelKit(this.lib, this.atlas, new THREE.Matrix4().multiplyMatrices(this.matrix, local), this.shared); }
  /** Sub-kit with a local transform; parts still merge into the parent. Rotation is XYZ Euler in radians. */
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1): ModelKit { return this.child(compose([x, y, z], [rx, ry, rz], [s, s, s])); }
  /** Sub-kit whose +Y axis points from `a` to `b`, with the origin in the middle. */
  between(a: V3, b: V3): { kit: ModelKit; length: number } {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), length = d.length();
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
    return { kit: this.child(m), length };
  }

  private key(mat: Mat): string {
    if (typeof mat === 'string') return mat;
    const k = mat.name || mat.uuid;
    this.shared.mats.set(k, mat);
    return k;
  }

  /** Adds raw geometry. */
  raw(mat: Mat, g: RawGeo, place?: Place): this {
    const key = this.key(mat);
    let b = this.shared.buckets.get(key);
    if (!b) this.shared.buckets.set(key, (b = raw()));
    let m = this.matrix;
    if (place) {
      const s = place.s ?? 1;
      m = new THREE.Matrix4().multiplyMatrices(this.matrix, compose(place.p ?? [0, 0, 0], place.r ?? [0, 0, 0], typeof s === 'number' ? [s, s, s] : s));
    }
    const e = m.elements, nm = new THREE.Matrix3().getNormalMatrix(m).elements;
    const flip = m.determinant() < 0;
    const base = b.pos.length / 3;
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      b.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const a = g.nor[i], c = g.nor[i + 1], d = g.nor[i + 2];
      const nx = nm[0] * a + nm[3] * c + nm[6] * d, ny = nm[1] * a + nm[4] * c + nm[7] * d, nz = nm[2] * a + nm[5] * c + nm[8] * d, l = Math.hypot(nx, ny, nz) || 1;
      b.nor.push(nx / l, ny / l, nz / l);
    }
    for (let i = 0; i < g.uv.length; i++) b.uv.push(g.uv[i]);
    for (let i = 0; i < g.idx.length; i += 3) b.idx.push(base + g.idx[i], base + g.idx[flip ? i + 2 : i + 1], base + g.idx[flip ? i + 1 : i + 2]);
    return this;
  }
  /** Adds a three.js BufferGeometry (box-projected UVs unless keepUv). */
  geo(mat: Mat, g: THREE.BufferGeometry, place?: Place, keepUv = false): this { return this.raw(mat, fromThree(g, !keepUv), place); }

  // ---- primitives -------------------------------------------------------
  /** Box centred at p. Default bevel 4 mm; pass 0 for hidden or tiny parts. */
  box(mat: Mat, w: number, h: number, d: number, p: V3 = [0, 0, 0], o: BoxOpts = {}): this {
    return this.raw(mat, boxGeo(w, h, d, o.bevel ?? Math.min(0.004, Math.min(w, h, d) * 0.18), o.grain), { p, r: o.r });
  }
  /** Box standing on its base: p is the centre of the bottom face. */
  block(mat: Mat, w: number, h: number, d: number, p: V3 = [0, 0, 0], o: BoxOpts = {}): this { return this.box(mat, w, h, d, [p[0], p[1] + h / 2, p[2]], o); }
  /** Cylinder centred at p, axis Y (`top` = different top radius). */
  cyl(mat: Mat, r: number, h: number, p: V3 = [0, 0, 0], o: { top?: number; seg?: number; bevel?: number; r?: V3 } = {}): this {
    return this.raw(mat, cylGeo(o.top ?? r, r, h, o.seg ?? Math.max(10, Math.min(48, Math.round(14 + r * 60))), o.bevel ?? Math.min(0.003, h * 0.2, r * 0.2)), { p, r: o.r });
  }
  /** Surface of revolution; profile [radius, y] listed bottom to top on the outside. */
  lathe(mat: Mat, profile: [number, number][], p: V3 = [0, 0, 0], o: { seg?: number; r?: V3; crease?: number } = {}): this {
    return this.raw(mat, latheGeo(profile, o.seg ?? 32, o.crease), { p, r: o.r });
  }
  sphere(mat: Mat, r: number, p: V3 = [0, 0, 0], seg = 20): this { return this.raw(mat, sphereGeo(r, seg, Math.max(6, Math.round(seg * 0.66))), { p }); }
  /** Cylinder rod between two points. */
  rod(mat: Mat, a: V3, b: V3, r: number, seg = 10): this {
    const { kit, length } = this.between(a, b);
    kit.raw(mat, cylGeo(r, r, length, seg));
    return this;
  }
  /** Round tube through points; `smooth` resamples them with a Catmull-Rom spline. */
  tube(mat: Mat, pts: V3[], r: number, o: { sides?: number; closed?: boolean; smooth?: number } = {}): this {
    let P = pts;
    if (o.smooth) {
      const c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), !!o.closed, 'centripetal');
      P = c.getPoints(o.smooth).map((v) => [v.x, v.y, v.z] as V3);
      if (o.closed) P.pop();
    }
    return this.raw(mat, tubeGeo(P, r, o.sides ?? 8, o.closed));
  }
  /** Ring in the local XZ plane (axis Y). */
  torus(mat: Mat, R: number, r: number, p: V3 = [0, 0, 0], o: { r?: V3; seg?: number; sides?: number; arc?: number } = {}): this {
    const seg = o.seg ?? Math.max(24, Math.min(160, Math.round(R * 60))), arc = o.arc ?? Math.PI * 2, closed = arc > 6.28;
    const pts: V3[] = [];
    for (let i = 0; i < (closed ? seg : seg + 1); i++) { const a = (i / seg) * arc; pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]); }
    return this.raw(mat, tubeGeo(pts, r, o.sides ?? 10, closed), { p, r: o.r });
  }
  /** Extrudes a 2D outline (x, y) along +z by `depth`, with a bevel. */
  extrude(mat: Mat, outline: [number, number][] | THREE.Shape, depth: number, p: V3 = [0, 0, 0], o: { bevel?: number; r?: V3; holes?: [number, number][][]; curve?: number } = {}): this {
    const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map((q) => new THREE.Vector2(...q)));
    for (const h of o.holes ?? []) shape.holes.push(new THREE.Path(h.map((q) => new THREE.Vector2(...q))));
    const b = o.bevel ?? 0.003;
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-4, depth - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 1, curveSegments: o.curve ?? 16 });
    g.translate(0, 0, b);
    return this.raw(mat, fromThree(g), { p, r: o.r });
  }
  /** Parametric surface, u and v in 0..1. */
  surface(mat: Mat, fn: (u: number, v: number) => V3, nu: number, nv: number, uvScale?: [number, number]): this { return this.raw(mat, surfaceGeo(fn, nu, nv, uvScale)); }

  // ---- details ----------------------------------------------------------
  /** Slotted screw head; its axis is local +Y before rotation `r`. */
  screw(p: V3, r: V3 = [0, 0, 0], size = 0.006, mat: MatName = 'brass'): this {
    const k = this.at(p[0], p[1], p[2], r[0], r[1], r[2]);
    k.raw(mat, latheGeo([[size, 0], [size * 0.95, size * 0.2], [size * 0.5, size * 0.5], [0, size * 0.55]], 10));
    k.raw('iron', boxGeo(size * 1.7, size * 0.14, size * 0.26), { p: [0, size * 0.52, 0], r: [0, (Math.abs(p[0]) * 91 + Math.abs(p[2]) * 57) % 3, 0] });
    return this;
  }
  /** Screws at the corners of a w x d rectangle lying in the local XZ plane. */
  screws4(w: number, d: number, y = 0, size = 0.006, mat: MatName = 'brass'): this {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.screw([(sx * w) / 2, y, (sz * d) / 2], [0, 0, 0], size, mat);
    return this;
  }
  hexBolt(p: V3, r: V3 = [0, 0, 0], size = 0.012, mat: MatName = 'steel'): this {
    const k = this.at(p[0], p[1], p[2], r[0], r[1], r[2]);
    k.cyl(mat, size * 1.35, size * 0.2, [0, size * 0.1, 0], { seg: 18 });
    k.cyl(mat, size, size * 0.75, [0, size * 0.55, 0], { seg: 6, bevel: size * 0.1 });
    return this;
  }
  /** Sagging cable between two points. */
  cable(a: V3, b: V3, sag = 0.1, r = 0.006, mat: MatName = 'rubber'): this {
    const pts: V3[] = [], n = 18;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]); }
    return this.raw(mat, tubeGeo(pts, r, 7));
  }
  /** Knurled knob, axis +Y. */
  knob(mat: MatName, r: number, h: number, p: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): this {
    const k = this.at(p[0], p[1], p[2], rot[0], rot[1], rot[2]), n = 24, pts: [number, number][] = [];
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? r : r * 0.94; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
    k.extrude(mat, pts, h * 0.8, [0, 0, 0], { r: [-Math.PI / 2, 0, 0], bevel: r * 0.05 });
    k.cyl(mat, r * 0.8, h * 0.25, [0, h * 0.88, 0], { bevel: r * 0.08 });
    return this;
  }
  /** Round analogue gauge body facing +Z. The needle is added by the caller. */
  gaugeCase(r: number, p: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], mat: MatName = 'brass'): this {
    const k = this.at(p[0], p[1], p[2], rot[0], rot[1], rot[2]);
    k.lathe(mat, [[0, -r * 0.55], [r * 0.8, -r * 0.55], [r * 0.95, -r * 0.45], [r * 0.98, 0], [r * 1.1, 0.01 * r], [r * 1.12, r * 0.1], [r * 1.04, r * 0.18], [r * 0.95, r * 0.14], [r * 0.94, r * 0.02]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 });
    k.cyl('enamelCream', r * 0.95, r * 0.02, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; k.screw([Math.cos(a) * r * 1.06, Math.sin(a) * r * 1.06, r * 0.12], [Math.PI / 2, 0, 0], r * 0.045, mat === 'brass' ? 'steel' : 'brass'); }
    return this;
  }
  /** Round plinth with mouldings; p is the floor centre. */
  plinth(r: number, h: number, p: V3 = [0, 0, 0], o: { body?: MatName; trim?: MatName; top?: MatName; seg?: number; collide?: boolean } = {}): this {
    const k = this.at(p[0], p[1], p[2]), seg = o.seg ?? Math.max(32, Math.min(96, Math.round(r * 64))), body = o.body ?? 'marbleBlack', trim = o.trim ?? 'brass', top = o.top ?? body;
    k.lathe('steelDark', [[r, 0], [r, 0.03], [0, 0.03]], [0, 0, 0], { seg });
    k.lathe(body, [[0, 0.03], [r * 1.06, 0.03], [r * 1.08, 0.05], [r * 1.08, 0.1], [r * 1.03, 0.13], [r * 0.97, 0.15], [r * 0.95, 0.19], [r * 0.95, h - 0.12], [r * 0.97, h - 0.08]], [0, 0, 0], { seg });
    k.lathe(trim, [[r * 0.95, 0.2], [r * 0.965, 0.205], [r * 0.965, 0.215], [r * 0.95, 0.22]], [0, 0, 0], { seg });
    k.lathe(trim, [[r * 0.96, h - 0.085], [r * 1.0, h - 0.08], [r * 1.015, h - 0.06], [r * 1.0, h - 0.04], [r * 0.97, h - 0.036]], [0, 0, 0], { seg });
    k.lathe(top, [[r * 0.97, h - 0.04], [r * 1.03, h - 0.035], [r * 1.04, h - 0.02], [r * 1.035, h - 0.005], [r * 1.02, h], [0, h]], [0, 0, 0], { seg });
    if (o.collide !== false) k.collider('cylinder', [0, h / 2, 0], [r * 1.06, h, r * 1.06]);
    return this;
  }
  /** Rectangular cabinet plinth with panelled wooden sides and a stone top; p is the floor centre. */
  cabinet(w: number, h: number, d: number, p: V3 = [0, 0, 0], o: { body?: MatName; top?: MatName; trim?: MatName; collide?: boolean; rotY?: number } = {}): this {
    const k = this.at(p[0], p[1], p[2], 0, o.rotY ?? 0, 0), body = o.body ?? 'walnut', trim = o.trim ?? 'brass', top = o.top ?? 'marbleBlack';
    k.block('steelDark', w - 0.06, 0.06, d - 0.06, [0, 0, 0], { bevel: 0 });
    k.block(body, w, 0.08, d, [0, 0.06, 0], { bevel: 0.012 });
    const bh = h - 0.14 - 0.05;
    k.block(body, w - 0.05, bh, d - 0.05, [0, 0.14, 0], { bevel: 0.003, grain: 'y' });
    const panel = (len: number, off: number, ry: number) => {
      const n = Math.max(1, Math.round(len / 0.7)), pw = (len - 0.05) / n, s = k.at(0, 0, 0, 0, ry, 0);
      if (pw <= 0.16 || bh <= 0.2) return;
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + 0.025 + pw * (i + 0.5);
        s.box(body, pw - 0.1, bh - 0.12, 0.018, [x, 0.14 + bh / 2, off], { bevel: 0.008, grain: 'y' });
        for (const sy of [-1, 1]) s.box(trim, pw - 0.13, 0.004, 0.004, [x, 0.14 + bh / 2 + sy * (bh / 2 - 0.085), off + 0.0095], { bevel: 0 });
        for (const sx of [-1, 1]) s.box(trim, 0.004, bh - 0.166, 0.004, [x + sx * (pw / 2 - 0.067), 0.14 + bh / 2, off + 0.0095], { bevel: 0 });
      }
    };
    panel(w, d / 2 - 0.02, 0); panel(w, d / 2 - 0.02, Math.PI); panel(d, w / 2 - 0.02, Math.PI / 2); panel(d, w / 2 - 0.02, -Math.PI / 2);
    k.block(trim, w - 0.02, 0.012, d - 0.02, [0, h - 0.052, 0]);
    k.block(top, w + 0.03, 0.04, d + 0.03, [0, h - 0.04, 0], { bevel: 0.008 });
    if (o.collide !== false) k.collider('box', [0, h / 2, 0], [w + 0.03, h, d + 0.03]);
    return this;
  }
  /** Laboratory table with turned legs and a brass-edged top; p is the floor centre. */
  table(w: number, h: number, d: number, p: V3 = [0, 0, 0], o: { top?: MatName; legs?: MatName; trim?: MatName; collide?: boolean } = {}): this {
    const k = this.at(p[0], p[1], p[2]), legs = o.legs ?? 'steelDark', trim = o.trim ?? 'brass';
    k.block(o.top ?? 'walnutGloss', w, 0.045, d, [0, h - 0.045, 0], { bevel: 0.01 });
    k.block(trim, w + 0.008, 0.01, d + 0.008, [0, h - 0.06, 0], { bevel: 0.002 });
    const lx = w / 2 - 0.08, lz = d / 2 - 0.08;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.lathe(legs, [[0.018, 0], [0.032, 0.005], [0.03, 0.03], [0.016, 0.05], [0.016, h * 0.3], [0.024, h * 0.5], [0.02, h * 0.7], [0.03, h - 0.1], [0.036, h - 0.07]], [sx * lx, 0, sz * lz], { seg: 16 });
      k.torus(trim, 0.021, 0.005, [sx * lx, h * 0.3, sz * lz], { seg: 16, sides: 6 });
    }
    for (const sz of [-1, 1]) k.rod(legs, [-lx, 0.16, sz * lz], [lx, 0.16, sz * lz], 0.01);
    k.rod(legs, [0, 0.16, -lz], [0, 0.16, lz], 0.01);
    if (o.collide !== false) k.collider('box', [0, h / 2, 0], [w, h, d]);
    return this;
  }
  /** Glass bell jar; p is the centre of its base. */
  bellJar(r: number, h: number, p: V3 = [0, 0, 0]): this {
    const prof: [number, number][] = [[r, 0], [r, h - r]];
    for (let i = 1; i <= 10; i++) { const a = ((i / 10) * Math.PI) / 2; prof.push([Math.cos(a) * r, h - r + Math.sin(a) * r]); }
    prof[prof.length - 1][0] = 0;
    const k = this.at(p[0], p[1], p[2]);
    k.lathe('glass', prof, [0, 0, 0], { seg: 48, crease: 80 });
    k.lathe('brass', [[r * 1.06, 0], [r * 1.07, 0.012], [r * 1.02, 0.022], [r * 1.004, 0.024], [r * 0.98, 0.024]], [0, 0, 0], { seg: 48 });
    k.sphere('brass', r * 0.07 + 0.006, [0, h + r * 0.07, 0], 14);
    return this;
  }
  /** Rectangular glass case with metal edges; p is the base centre. */
  glassCase(w: number, h: number, d: number, p: V3 = [0, 0, 0], edge = 0.012, mat: MatName = 'brass'): this {
    const k = this.at(p[0], p[1], p[2]), x = w / 2, z = d / 2, b = { bevel: edge * 0.2 };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(mat, edge, h, edge, [sx * x, h / 2, sz * z], b);
    for (const y of [edge / 2, h - edge / 2]) for (const s of [-1, 1]) { k.box(mat, w, edge, edge, [0, y, s * z], b); k.box(mat, edge, edge, d, [s * x, y, 0], b); }
    for (const s of [-1, 1]) { k.box('glass', w - edge, h - edge, 0.004, [0, h / 2, s * z], { bevel: 0 }); k.box('glass', 0.004, h - edge, d - edge, [s * x, h / 2, 0], { bevel: 0 }); }
    k.box('glass', w - edge, 0.004, d - edge, [0, h, 0], { bevel: 0 });
    return this;
  }
  /** Adjustable laboratory stand; the column ends at height h above p. */
  stand(h: number, p: V3 = [0, 0, 0], o: { foot?: number; mat?: MatName; r?: number } = {}): this {
    const k = this.at(p[0], p[1], p[2]), f = o.foot ?? 0.09, r = o.r ?? 0.008, mat = o.mat ?? 'steel';
    k.lathe('steelDark', [[0, 0], [f, 0], [f, 0.012], [f * 0.9, 0.02], [f * 0.35, 0.03], [r * 2.2, 0.05], [r * 2.2, 0.07], [0, 0.07]], [0, 0, 0], { seg: 32 });
    k.cyl(mat, r, h - 0.03, [0, h / 2 + 0.015, 0], { seg: 14 });
    k.cyl('brass', r * 2, 0.03, [0, h * 0.62, 0], { seg: 18 });
    k.knob('brassDark', 0.011, 0.018, [r * 2, h * 0.62, 0], [0, 0, -Math.PI / 2]);
    return this;
  }
  /** Engraved text facing local +Z, x to the right. `size` is the line height in metres. */
  label(text: string | L10n, p: V3, size = 0.02, o: LabelOptions & { r?: V3 } = {}): this {
    if (!this.atlas) return this;
    const q = this.atlas.place(text, o), h = size * 1.28 * q.lines, w = h * q.aspect, g = this.shared.labels;
    const ax = o.align === 'left' ? 0 : o.align === 'right' ? -w : -w / 2;
    const m = new THREE.Matrix4().multiplyMatrices(this.matrix, compose(p, o.r ?? [0, 0, 0], [1, 1, 1]));
    const n = new THREE.Vector3(0, 0, 1).applyMatrix3(new THREE.Matrix3().getNormalMatrix(m)).normalize(), v = new THREE.Vector3();
    const base = g.pos.length / 3;
    for (const [x, y, uu, vv] of [[ax, -h / 2, q.u0, q.v0], [ax + w, -h / 2, q.u1, q.v0], [ax + w, h / 2, q.u1, q.v1], [ax, h / 2, q.u0, q.v1]]) {
      v.set(x, y, 0).applyMatrix4(m);
      g.pos.push(v.x, v.y, v.z); g.nor.push(n.x, n.y, n.z); g.uv.push(uu, vv);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  // ---- collisions and output -------------------------------------------
  /** Declares a static collider (box size = full extents, cylinder size = [radius, height, radius]). */
  collider(kind: 'box' | 'cylinder', center: V3, size: V3, rot: V3 = [0, 0, 0]): this {
    const m = new THREE.Matrix4().multiplyMatrices(this.matrix, compose(center, rot, [1, 1, 1]));
    const c = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(c, q, s);
    this.shared.colliders.push({ kind, center: [c.x, c.y, c.z], size: [size[0] * s.x, size[1] * s.y, size[2] * s.z], quat: [q.x, q.y, q.z, q.w] });
    return this;
  }
  get colliders(): ColliderSpec[] { return this.shared.colliders; }
  /** Parts with these materials will not cast shadows. */
  noShadow(...mats: string[]): this { for (const m of mats) this.shared.noShadow.add(m); return this; }

  /** Merges everything into one mesh per material. Colliders stay readable afterwards. */
  build(name = 'kit'): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [key, g] of this.shared.buckets) {
      if (!g.idx.length) continue;
      const mat = this.shared.mats.get(key) ?? this.lib.get(key);
      const mesh = new THREE.Mesh(toGeometry(g), mat);
      mesh.name = `${name}:${key}`;
      mesh.castShadow = !mat.transparent && !this.shared.noShadow.has(key);
      mesh.receiveShadow = !mat.transparent;
      if (mat.transparent) mesh.renderOrder = 5;
      group.add(mesh);
    }
    if (this.shared.labels.idx.length && this.atlas) {
      const mesh = new THREE.Mesh(toGeometry(this.shared.labels), this.atlas.material);
      mesh.name = `${name}:labels`;
      mesh.renderOrder = 2;
      group.add(mesh);
    }
    this.shared.buckets.clear();
    this.shared.labels = raw();
    return group;
  }
}
