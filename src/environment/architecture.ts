/**
 * The building: an academy of science with a glass dome, two levels of halls,
 * galleries around the atrium and a glazed south facade.
 */
import * as THREE from 'three/webgpu';
import { ModelKit, type ColliderSpec, type Mat } from '../geometry/kit';
import type { V3 } from '../geometry/primitives';
import type { MaterialLibrary, MatName } from '../materials/library';
import type { LabelAtlas } from '../geometry/labels';
import { HALLS, PLAN } from './plan';
import { bound, inZones, reachOf } from '../rendering/fastpath';

export interface Opening { at: number; w: number; h: number; sill?: number; arch?: boolean; glass?: boolean; bars?: [number, number]; frame?: MatName | null }
/** Halls from which a part of the building can be seen. Roof, facade and terrace also show from outside and through windows: no entry. */
const REGION_SEEN: Record<string, string[]> = (() => {
  const m: Record<string, string[]> = { centre: ['atrium', 'cosmos'], columns: ['atrium', 'cosmos'], bridges: ['atrium'], stairE: ['atrium'], stairW: ['atrium'], dome: ['atrium', 'cosmos'] };
  for (const [s, n, mid, so, g, gn] of [['w', 'quantum', 'topology', 'optics', 'mathart', 'fourd'], ['e', 'waves', 'chaos', 'illusions', 'fractals', 'noneuclid']]) {
    m[`${s}n0`] = [n, mid, 'cosmos', 'atrium']; m[`${s}m0`] = [mid, n, so, 'atrium']; m[`${s}s0`] = [so, mid, 'atrium'];
    m[`${s}n1`] = [gn, g, 'cosmos', 'atrium']; m[`${s}m1`] = [g, gn, 'atrium']; m[`${s}s1`] = [g, gn, 'atrium'];
  }
  return m;
})();
export interface LampSpec { pos: V3; target: V3; color: number; intensity: number; angle: number; penumbra: number; distance: number; group: 'lampsWarm' | 'lampsCool' }

const { halfX: X, halfZ: Z, innerX: I, crossZ: C, groundCeil: G, galleryY: U, galleryCeil: V, centreCeil: H, wall: W } = PLAN;
const WARM = 0xffc98a, COOL = 0xd6e4ff;

export class Architecture {
  readonly group = new THREE.Group();
  readonly lamps: LampSpec[] = [];
  readonly colliders: ColliderSpec[] = [];
  private kits = new Map<string, ModelKit>();

  constructor(private lib: MaterialLibrary, private atlas: LabelAtlas) {
    this.group.name = 'architecture';
    this.floors();
    this.walls();
    this.ceilings();
    this.dome();
    this.facade();
    this.galleries();
    this.stairs();
    this.columns();
    this.lighting();
    this.terrace();
    for (const [name, k] of this.kits) {
      const g = k.build(name);
      this.group.add(g);
      this.colliders.push(...k.colliders);
    }
    this.group.updateMatrixWorld(true);
    // a wall belongs to the halls on both of its sides
    for (const g of this.group.children) { const s = new THREE.Box3().setFromObject(g).getBoundingSphere(new THREE.Sphere()); bound(g, reachOf(g, s.center, 0)); inZones(g, REGION_SEEN[g.name] ?? null); }
    this.group.traverse((o) => { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; });
  }

  /** One kit per region keeps frustum culling effective. */
  private k(region: string): ModelKit {
    let k = this.kits.get(region);
    if (!k) this.kits.set(region, (k = new ModelKit(this.lib, this.atlas)));
    return k;
  }

  // ---------------------------------------------------------------- floors
  private floors(): void {
    for (const sx of [-1, 1]) for (const [z0, z1, r] of [[-Z, -C, 'n'], [-C, C, 'm'], [C, Z, 's']] as const) {
      const side = sx < 0 ? 'w' : 'e', cx = (sx * (X + I)) / 2, w = X - I, d = z1 - z0, cz = (z0 + z1) / 2;
      const g = this.k(`${side}${r}0`), u = this.k(`${side}${r}1`);
      g.raw('parquet', plane(w, d), { p: [cx, 0, cz] });
      u.raw('parquet', plane(w, d), { p: [cx, U, cz] });
      // stone border with a brass line
      for (const [kit, y] of [[g, 0], [u, U]] as const) this.border(kit, cx, y, cz, w - W, d - W);
      // slab between the floors, visible at the gallery edge
      this.k(`${side}${r}1`).box('concrete', w, U - G - 0.01, d, [cx, (U + G) / 2 - 0.005, cz], { bevel: 0 });
      u.collider('box', [cx, (U + G) / 2, cz], [w, U - G, d]);
    }
    const c = this.k('centre');
    c.box('brass', 2 * I, 0.012, 0.05, [0, 0.001, PLAN.southZ], { bevel: 0 });
    c.box('brass', 2 * I, 0.012, 0.05, [0, 0.001, PLAN.cosmosZ], { bevel: 0 });
    c.collider('box', [0, -0.5, 0], [2 * X + 8, 1, 2 * Z + 30]);
  }

  private border(k: ModelKit, cx: number, y: number, cz: number, w: number, d: number): void {
    const b = 0.5;
    for (const s of [-1, 1]) {
      k.raw('marbleBlack', plane(w, b), { p: [cx, y + 0.003, cz + s * (d / 2 - b / 2)] });
      k.raw('marbleBlack', plane(b, d - 2 * b), { p: [cx + s * (w / 2 - b / 2), y + 0.003, cz] });
      k.raw('brass', plane(w - 2 * b, 0.025), { p: [cx, y + 0.005, cz + s * (d / 2 - b)] });
      k.raw('brass', plane(0.025, d - 2 * b), { p: [cx + s * (w / 2 - b), y + 0.005, cz] });
    }
  }

  // ----------------------------------------------------------------- walls
  /** A wall with openings. `along` = direction it runs in, `pos` = fixed coordinate. */
  private wall(region: string, along: 'x' | 'z', pos: number, from: number, to: number, y0: number, y1: number, openings: Opening[], o: { mat?: Mat; t?: number; dado?: [boolean, boolean]; dadoH?: number; cornice?: boolean; skirting?: boolean } = {}): void {
    const t = o.t ?? W, mat = o.mat ?? 'plaster';
    const k = along === 'x' ? this.k(region).at(0, 0, pos) : this.k(region).at(pos, 0, 0, 0, -Math.PI / 2, 0);
    // Doorways are notches in the outline; windows are holes (earcut needs holes clear of the edge).
    const foot: [number, number][] = [[from, y0]];
    for (const op of [...openings].filter((q) => !q.sill).sort((a, b) => a.at - b.at)) { const ol = openingOutline(op, y0); foot.push(ol[0], ...ol.slice(2).reverse(), ol[1]); }
    foot.push([to, y0], [to, y1], [from, y1]);
    const shape = new THREE.Shape(foot.map((q) => new THREE.Vector2(...q)));
    for (const op of openings.filter((q) => q.sill)) shape.holes.push(new THREE.Path(openingOutline(op, y0).map((q) => new THREE.Vector2(...q))));
    k.extrude(mat, shape, t, [0, 0, -t / 2], { bevel: 0 });
    // colliders: pieces between openings, lintels and sills
    const sorted = [...openings].sort((a, b) => a.at - b.at);
    let s = from;
    const solid = (a: number, b: number, lo: number, hi: number) => { if (b - a > 0.01 && hi - lo > 0.01) k.collider('box', [(a + b) / 2, (lo + hi) / 2, 0], [b - a, hi - lo, t]); };
    for (const op of sorted) {
      const a = op.at - op.w / 2, b = op.at + op.w / 2, sill = y0 + (op.sill ?? 0);
      solid(s, a, y0, y1);
      solid(a, b, sill + op.h, y1);
      if (op.sill) solid(a, b, y0, sill);
      if (op.glass) solid(a, b, sill, sill + op.h);
      s = b;
      this.openingTrim(k, op, y0, t);
    }
    solid(s, to, y0, y1);
    // panelling on either side, interrupted by the openings
    const dado = o.dado ?? [true, true];
    for (const [i, dir] of [[0, 1], [1, -1]] as const) {
      if (!dado[i]) continue;
      let a = from;
      for (const op of [...sorted.filter((q) => !q.sill || q.sill < (o.dadoH ?? 1.2)), { at: to + 1, w: 2, h: 0 } as Opening]) {
        const b = op.at - op.w / 2 - 0.14;
        if (b - a > 0.3) this.panelling(k, a, Math.min(b, to), y0, o.dadoH ?? 1.2, (dir * t) / 2, dir);
        a = op.at + op.w / 2 + 0.14;
      }
      if (o.cornice !== false) {
        const zz = (dir * t) / 2;
        k.box('walnut', to - from, 0.14, 0.05, [(from + to) / 2, y1 - 0.07, zz + dir * 0.02], { bevel: 0.015, grain: 'x' });
        k.box('walnut', to - from, 0.05, 0.1, [(from + to) / 2, y1 - 0.03, zz + dir * 0.045], { bevel: 0.012, grain: 'x' });
        k.box('brass', to - from, 0.012, 0.012, [(from + to) / 2, y1 - 0.16, zz + dir * 0.006], { bevel: 0.003 });
      }
    }
  }

  private panelling(k: ModelKit, a: number, b: number, y0: number, h: number, z: number, dir: number): void {
    const len = b - a, cx = (a + b) / 2;
    k.box('walnut', len, h, 0.03, [cx, y0 + h / 2, z + dir * 0.015], { bevel: 0.002, grain: 'y' });
    k.box('walnut', len, 0.16, 0.05, [cx, y0 + 0.08, z + dir * 0.025], { bevel: 0.01, grain: 'x' });
    k.box('walnut', len + 0.02, 0.05, 0.075, [cx, y0 + h, z + dir * 0.035], { bevel: 0.014, grain: 'x' });
    k.box('brass', len, 0.008, 0.008, [cx, y0 + h - 0.05, z + dir * 0.033], { bevel: 0 });
    const n = Math.max(1, Math.round(len / 0.85)), pw = len / n;
    for (let i = 0; i < n; i++) {
      const x = a + pw * (i + 0.5), ph = h - 0.34, py = y0 + 0.16 + 0.07 + ph / 2;
      k.box('walnut', pw - 0.16, ph, 0.022, [x, py, z + dir * 0.034], { bevel: 0.01, grain: 'y' });
    }
  }

  private openingTrim(k: ModelKit, op: Opening, y0: number, t: number): void {
    const frame = op.frame === undefined ? 'walnut' : op.frame;
    const outline = openingOutline(op, y0), sill = y0 + (op.sill ?? 0);
    const open = !op.sill;
    if (frame) {
      // Architrave: swept rectangular band around the opening on both faces, with a brass bead.
      for (const dir of [1, -1]) {
        const outer = openingOutline({ ...op, w: op.w + 0.22, h: op.h + 0.11 + (open ? 0 : 0.11), sill: (op.sill ?? 0) - (open ? 0 : 0.11) }, y0);
        const band = open ? [outer[1], ...outer.slice(2), outer[0], outline[0], ...outline.slice(2).reverse(), outline[1]] : outer;
        const shape = new THREE.Shape(band.map((q) => new THREE.Vector2(...q)));
        if (!open) shape.holes.push(new THREE.Path(outline.map((q) => new THREE.Vector2(...q))));
        k.extrude(frame, shape, 0.05, [0, 0, dir > 0 ? t / 2 : -t / 2 - 0.05], { bevel: 0.012 });
        const bead = (open ? [...outline.slice(1), outline[0]] : [...outline.slice(1), outline[0], outline[1]]).map((q) => [q[0], q[1], dir * (t / 2 + 0.05)] as V3);
        k.tube('brass', bead, 0.008, { sides: 6 });
      }
      // reveal lining
      const lining = open ? [...outline.slice(1), outline[0]] : [...outline.slice(1), outline[0], outline[1]];
      k.raw(frame, strip(lining, t));
    }
    if (op.glass) {
      const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map((q) => new THREE.Vector2(...q))), 8);
      k.geo('glass', g, { p: [0, 0, 0] });
      const [nx, ny] = op.bars ?? [Math.max(1, Math.round(op.w / 0.9)), Math.max(1, Math.round(op.h / 1.1))];
      const r = op.w / 2, spring = op.arch ? sill + op.h - r : sill + op.h;
      const topAt = (x: number) => (op.arch ? spring + Math.sqrt(Math.max(0, r * r - (x - op.at) ** 2)) : spring);
      for (let i = 1; i < nx; i++) { const x = op.at - r + (op.w * i) / nx, h = topAt(x) - sill; k.box('iron', 0.035, h, 0.06, [x, sill + h / 2, 0], { bevel: 0.006 }); }
      for (let j = 1; j <= ny; j++) {
        const y = sill + ((spring - sill) * j) / ny;
        if (j === ny && !op.arch) break;
        k.box('iron', op.w, 0.035, 0.06, [op.at, y, 0], { bevel: 0.006 });
      }
      k.tube('iron', [...outline, outline[0]].map((q) => [q[0], q[1], 0] as V3), 0.035, { sides: 6 });
    }
  }

  private walls(): void {
    const win = (at: number, w = 1.6, h = 4.2, sill = 1.2): Opening => ({ at, w, h, sill, arch: true, glass: true });
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'w' : 'e';
      // outer long walls, ground floor: high windows except in the dark laboratories
      const dark = (r: string) => (side === 'w' && r !== 'm') || (side === 'e' && r === 'n');
      for (const [z0, z1, r] of [[-Z, -C, 'n'], [-C, C, 'm'], [C, Z, 's']] as const) {
        const mid = (z0 + z1) / 2;
        this.wall(`${side}${r}0`, 'z', s * X, z0, z1, 0, G, dark(r) ? [] : [-5, 0, 5].map((d) => win(mid + d, 1.5, 2.6, 2.0)), { dadoH: 1.6 });
        // gallery: tall arched windows
        const dim = (side === 'w' && r === 'n') || (side === 'e' && r !== 's');
        const ws = dim ? [win(mid, 1.4, 4.0, 1.5)] : [-5.2, -1.75, 1.75, 5.2].map((d) => win(mid + d, 2.0, 4.6, 0.9));
        this.wall(`${side}${r}1`, 'z', s * X, z0, z1, U, V, ws, { dadoH: 0.85 });
      }
      // short outer walls
      this.wall(`${side}n0`, 'x', -Z, s < 0 ? -X : I, s < 0 ? -I : X, 0, G, [], { dadoH: 1.6 });
      this.wall(`${side}n1`, 'x', -Z, s < 0 ? -X : I, s < 0 ? -I : X, U, V, [], { dadoH: 0.85 });
      this.wall(`${side}s0`, 'x', Z, s < 0 ? -X : I, s < 0 ? -I : X, 0, G, s < 0 ? [] : [-6, 0, 6].map((d) => win(25 + d, 1.8, 3.6, 1.0)), { dadoH: 1.6 });
      this.wall(`${side}s1`, 'x', Z, s < 0 ? -X : I, s < 0 ? -I : X, U, V, [-7.2, -2.4, 2.4, 7.2].map((d) => win(s * 25 + d, 3.2, 5.0, 0.7)), { dadoH: 0.6 });
      // cross walls between halls
      for (const [cz, r] of [[-C, 'n'], [C, 's']] as const) {
        this.wall(`${side}${r}0`, 'x', cz, s < 0 ? -X : I, s < 0 ? -I : X, 0, G, [{ at: s * 25, w: 4.2, h: 4.4, arch: true }], { dadoH: 1.6 });
        if (r === 'n') this.wall(`${side}${r}1`, 'x', cz, s < 0 ? -X : I, s < 0 ? -I : X, U, V, [{ at: s * 25, w: 4.6, h: 5.0, arch: true }], { dadoH: 0.85 });
      }
      // inner long walls: ground floor
      const ix = s * I;
      this.wall(`${side}m0`, 'z', ix, -C, C, 0, G, [-5, 0, 5].map((z) => ({ at: z, w: 3.9, h: 4.6, arch: true })), { dadoH: 1.6 });
      this.wall(`${side}s0`, 'z', ix, C, Z, 0, G, [{ at: 10, w: 2.9, h: 4.2, arch: true }], { dadoH: 1.6 });
      this.wall(`${side}n0`, 'z', ix, -Z, -C, 0, G, [{ at: -16.5, w: 3.4, h: 4.2, arch: true }], { dadoH: 1.6 });
      // cosmos hall: solid wall up to the roof
      this.wall(`${side}n1`, 'z', ix, -Z, PLAN.cosmosZ, U, H, [], { dadoH: 0.85, mat: 'plasterDark' });
      this.k('centre').box('concrete', W, U - G, 14, [ix, (U + G) / 2, -17], { bevel: 0 });
      // clerestory above the galleries
      this.wall('centre', 'z', ix, PLAN.cosmosZ, Z, V, H, [-7, -3.5, 0, 3.5, 7, 10.5, 15, 18.5, 22].map((z) => ({ at: z, w: 2.2, h: 1.9, sill: 1.1, glass: true, bars: [2, 1] as [number, number], frame: 'steelDark' as MatName })), { dado: [false, false] });
    }
    // cosmos hall: back wall and monumental arch to the atrium
    this.wall('centre', 'x', -Z, -I, I, 0, H, [], { mat: 'plasterDark', dadoH: 1.6 });
    this.wall('centre', 'x', PLAN.cosmosZ, -I, I, 0, H, [{ at: 0, w: 9, h: 9.6, arch: true, frame: 'brassDark' }], { mat: 'plaster', dadoH: 1.6 });
    // beam between atrium and south hall
    this.k('centre').box('concrete', 2 * I, 1.1, 0.7, [0, H - 0.55, PLAN.southZ], { bevel: 0.03 });
    this.k('centre').box('brass', 2 * I, 0.03, 0.74, [0, H - 1.08, PLAN.southZ], { bevel: 0.004 });
  }

  // -------------------------------------------------------------- ceilings
  private ceilings(): void {
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'w' : 'e', x0 = s < 0 ? -X : I, cx = (s * (X + I)) / 2, w = X - I;
      for (const [z0, z1, r] of [[-Z, -C, 'n'], [-C, C, 'm'], [C, Z, 's']] as const) {
        const cz = (z0 + z1) / 2, d = z1 - z0, g = this.k(`${side}${r}0`), u = this.k(`${side}${r}1`);
        // coffered ceiling of the ground floor
        g.raw('plasterMid', plane(w, d), { p: [cx, G - 0.01, cz], r: [Math.PI, 0, 0] });
        const nx = 8, nz = 6;
        for (let i = 0; i <= nx; i++) g.box('walnut', i % nx ? 0.16 : 0.3, 0.26, d, [x0 + (w * i) / nx, G - 0.13, cz], { bevel: 0.02, grain: 'z' });
        for (let j = 0; j <= nz; j++) g.box('walnut', w, 0.2, j % nz ? 0.14 : 0.3, [cx, G - 0.1, z0 + (d * j) / nz], { bevel: 0.02, grain: 'x' });
        for (let i = 1; i < nx; i++) for (let j = 1; j < nz; j++) g.cyl('brass', 0.07, 0.03, [x0 + (w * i) / nx, G - 0.27, z0 + (d * j) / nz], { seg: 16, bevel: 0.012 });
        // roof of the galleries with a long skylight
        const sky = 1.5;
        for (const q of [-1, 1]) {
          const ww = w / 2 - sky, px = cx + q * (sky + ww / 2);
          u.box('concrete', ww, 0.4, d, [px, V + 0.2, cz], { bevel: 0 });
          u.raw('plaster', plane(ww, d), { p: [px, V - 0.005, cz], r: [Math.PI, 0, 0] });
          u.box('walnut', 0.12, 0.9, d, [cx + q * sky, V + 0.2, cz], { bevel: 0.01, grain: 'z' });
        }
        u.raw('glassFrosted', plane(sky * 2, d), { p: [cx, V + 0.6, cz] });
        for (let j = 0; j <= 8; j++) u.box('iron', sky * 2, 0.08, 0.05, [cx, V + 0.56, z0 + (d * j) / 8], { bevel: 0.006 });
        // roof trusses
        for (let j = 0; j < 4; j++) {
          const z = z0 + d * ((j + 0.5) / 4);
          u.box('walnut', w, 0.28, 0.16, [cx, V - 0.32, z], { bevel: 0.02, grain: 'x' });
          for (const q of [-1, 1]) {
            u.rod('iron', [cx + q * (w / 2 - 0.3), V - 1.5, z], [cx + q * (w / 2 - 1.9), V - 0.44, z], 0.025);
            u.box('iron', 0.1, 0.5, 0.1, [cx + q * (w / 2 - 0.3), V - 1.45, z], { bevel: 0.012 });
          }
          u.rod('iron', [cx - w / 2 + 1.9, V - 0.62, z], [cx + w / 2 - 1.9, V - 0.62, z], 0.014);
        }
      }
    }
    // central roof: ring around the dome opening
    const c = this.k('roof'), shape = new THREE.Shape([[-I, PLAN.cosmosZ], [I, PLAN.cosmosZ], [I, Z], [-I, Z]].map((q) => new THREE.Vector2(q[0], q[1])));
    const hole = new THREE.Path(); hole.absarc(0, PLAN.domeZ, PLAN.domeR, 0, Math.PI * 2, true); shape.holes.push(hole);
    c.extrude('plaster', shape, 0.5, [0, H + 0.5, 0], { bevel: 0, r: [Math.PI / 2, 0, 0], curve: 64 });
    c.box('plasterDark', 2 * I, 0.4, 14, [0, H + 0.2, -17], { bevel: 0 });
    // coffers of the south hall
    for (let i = 0; i <= 6; i++) c.box('walnut', 0.2, 0.45, 11.6, [-I + (2 * I * i) / 6, H - 0.2, 18], { bevel: 0.03, grain: 'z' });
    for (let j = 0; j <= 3; j++) c.box('walnut', 2 * I, 0.36, 0.2, [0, H - 0.17, 12.6 + (11 * j) / 3], { bevel: 0.03, grain: 'x' });
    // radial ribs between the dome ring and the atrium walls
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16, ca = Math.cos(a), sa = Math.sin(a);
      const lim = Math.min(Math.abs((I - 0.2) / ca), sa > 0 ? (PLAN.southZ - PLAN.domeZ - 0.2) / sa : (PLAN.cosmosZ - PLAN.domeZ + 0.2) / sa);
      const r0 = PLAN.domeR + 0.1, len = lim - r0;
      if (len < 0.2) continue;
      c.box('walnut', len, 0.32, 0.16, [ca * (r0 + len / 2), H - 0.14, PLAN.domeZ + sa * (r0 + len / 2)], { r: [0, -a, 0], bevel: 0.02, grain: 'x' });
    }
  }

  // ------------------------------------------------------------------ dome
  private dome(): void {
    const k = this.k('dome').at(0, PLAN.domeY, PLAN.domeZ), R = PLAN.domeR, DH = PLAN.domeH;
    k.lathe('walnut', [[R - 0.02, -0.5], [R - 0.02, 0.1], [R - 0.12, 0.2], [R - 0.12, 0.55], [R + 0.3, 0.62], [R + 0.3, 0.5]], [0, 0, 0], { seg: 96 });
    k.lathe('brass', [[R - 0.03, -0.52], [R - 0.14, -0.5], [R - 0.14, -0.42], [R - 0.03, -0.4]], [0, 0, 0], { seg: 96 });
    k.lathe('brass', [[R - 0.13, 0.3], [R - 0.17, 0.34], [R - 0.17, 0.4], [R - 0.13, 0.44]], [0, 0, 0], { seg: 96 });
    const prof = (a: number): [number, number] => [Math.cos(a) * (R - 0.1), 0.5 + Math.sin(a) * DH];
    const ribs = 24, aMax = Math.PI / 2 - 0.16;
    for (let i = 0; i < ribs; i++) {
      const th = (i / ribs) * Math.PI * 2, pts: V3[] = [];
      for (let j = 0; j <= 18; j++) { const [r, y] = prof((j / 18) * aMax); pts.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
      k.tube(i % 2 ? 'steelDark' : 'brassDark', pts, i % 2 ? 0.04 : 0.075, { sides: 6 });
    }
    for (const f of [0.2, 0.42, 0.64, 0.84]) { const [r, y] = prof(f * aMax); k.torus('brassDark', r, 0.035, [0, y, 0], { seg: 96, sides: 6 }); }
    const [tr, ty] = prof(aMax);
    k.lathe('brass', [[tr, ty - 0.12], [tr + 0.1, ty], [tr + 0.04, ty + 0.12], [tr - 0.08, ty + 0.16], [0, ty + 0.26]], [0, 0, 0], { seg: 48 });
    k.lathe('brass', [[0.0, ty - 0.7], [0.1, ty - 0.66], [0.18, ty - 0.5], [0.22, ty - 0.3], [0.5, ty - 0.14], [tr, ty - 0.12]], [0, 0, 0], { seg: 32 });
    const gl: [number, number][] = [];
    for (let j = 0; j <= 20; j++) gl.push(prof((j / 20) * aMax));
    k.lathe('glass', gl, [0, 0.0, 0], { seg: 72, crease: 80 });
    // gear teeth around the base ring: the dome reads as a giant instrument
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2; k.box('brassDark', 0.1, 0.16, 0.12, [Math.cos(a) * (R - 0.16), -0.2, Math.sin(a) * (R - 0.16)], { r: [0, -a, 0], bevel: 0.015 }); }
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; k.box('ivory', 0.02, i % 6 ? 0.12 : 0.22, 0.02, [Math.cos(a) * (R - 0.135), 0.0, Math.sin(a) * (R - 0.135)], { r: [0, -a, 0], bevel: 0 }); }
  }

  // ---------------------------------------------------------------- facade
  private facade(): void {
    const k = this.k('facade'), n = 12, w = 2 * I, step = w / n;
    k.box('glass', w, H, 0.02, [0, H / 2, Z], { bevel: 0 });
    for (let i = 0; i <= n; i++) {
      const x = -I + i * step, main = i % 3 === 0;
      k.box('steelDark', main ? 0.16 : 0.07, H, main ? 0.42 : 0.2, [x, H / 2, Z], { bevel: 0.012 });
      if (main) { k.box('brass', 0.03, H, 0.02, [x, H / 2, Z - 0.215], { bevel: 0.004 }); }
    }
    for (const y of [0.1, 3.2, 6, 9.2, 12.4, 15.9]) {
      const big = y === 6 || y === 12.4;
      k.box('steelDark', w, big ? 0.22 : 0.1, big ? 0.36 : 0.18, [0, y, Z], { bevel: 0.012 });
      if (big) k.box('brass', w, 0.03, 0.02, [0, y, Z - 0.185], { bevel: 0.004 });
    }
    // fan tracery in the upper field
    for (let i = 0; i < 4; i++) { const cx = -I + (i + 0.5) * step * 3; for (const r of [1.1, 2.2, 3.3]) k.torus('brassDark', r, 0.028, [cx, 12.5, Z - 0.05], { r: [Math.PI / 2, 0, 0], arc: Math.PI, seg: 40, sides: 6 }); for (let j = 1; j < 8; j++) { const a = (j / 8) * Math.PI; k.rod('brassDark', [cx + Math.cos(a) * 1.1, 12.5 + Math.sin(a) * 1.1, Z - 0.05], [cx + Math.cos(a) * 3.3, 12.5 + Math.sin(a) * 3.3, Z - 0.05], 0.014, 6); } }
    k.collider('box', [0, H / 2, Z], [w, H, 0.3]);
  }

  // ------------------------------------------------------------- galleries
  private railing(k: ModelKit, a: V3, b: V3): void {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = Math.hypot(d.x, d.z), yaw = -Math.atan2(d.z, d.x), pitch = Math.atan2(d.y, len), full = d.length();
    const n = Math.max(1, Math.round(len / 1.15));
    for (let i = 0; i <= n; i++) {
      const p = A.clone().addScaledVector(d, i / n);
      k.lathe('brass', [[0.04, 0], [0.04, 0.02], [0.02, 0.04], [0.013, 0.08], [0.013, 0.45], [0.022, 0.5], [0.013, 0.55], [0.013, 0.92], [0.022, 0.97], [0.012, 1.0]], [p.x, p.y, p.z], { seg: 12 });
    }
    const r = k.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, yaw, 0).at(0, 0, 0, 0, 0, pitch);
    r.box('walnutGloss', full, 0.045, 0.085, [0, 1.03, 0], { bevel: 0.018, grain: 'x' });
    r.box('brass', full, 0.012, 0.03, [0, 1.002, 0], { bevel: 0.003 });
    for (const y of [0.14, 0.9]) r.rod('brass', [-full / 2, y, 0], [full / 2, y, 0], 0.008, 8);
    r.box('glass', full, 0.7, 0.01, [0, 0.52, 0], { bevel: 0 });
    r.collider('box', [0, 0.6, 0], [full, 1.25, 0.12]);
  }

  private galleries(): void {
    const c = this.k('bridges');
    for (const s of [-1, 1]) {
      const x = s * (I - 0.06), side = s < 0 ? 'w' : 'e';
      const k = this.k(`${side}m1`);
      // gallery edge: fascia with brass lines
      for (const [z0, z1] of [[-10, 12], [12, 24]]) {
        k.box('walnut', 0.1, 0.62, z1 - z0, [s * (I - 0.28), U - 0.26, (z0 + z1) / 2], { bevel: 0.02, grain: 'z' });
        k.box('brass', 0.02, 0.025, z1 - z0, [s * (I - 0.335), U - 0.1, (z0 + z1) / 2], { bevel: 0.004 });
        k.box('brass', 0.02, 0.025, z1 - z0, [s * (I - 0.335), U - 0.45, (z0 + z1) / 2], { bevel: 0.004 });
      }
      k.box('marbleBlack', 0.36, 0.03, 34, [s * (I - 0.14), U - 0.012, 7], { bevel: 0.006 });
      k.collider('box', [s * (I - 0.14), (U + G) / 2, 7], [0.36, U - G, 34]);
      // railing, open at the bridges and at the stair landing
      this.railing(k, [x, U, -10 + 0.2], [x, U, -9.8]);
      this.railing(k, [x, U, -7.2], [x, U, 10.1]);
      this.railing(k, [x, U, 12.9], [x, U, 22.3]);
    }
    // two bridges across the atrium
    for (const [z, w] of [[-8.5, 2.4], [11.5, 2.6]] as const) {
      const L = 2 * (I - 0.3);
      c.box('walnut', L, 0.04, w - 0.3, [0, U - 0.02, z], { bevel: 0, grain: 'x' });
      for (const s of [-1, 1]) {
        c.box('marbleBlack', L, 0.05, 0.15, [0, U - 0.02, z + s * (w / 2 - 0.075)], { bevel: 0.008 });
        // arched steel girder with lattice
        const pts: V3[] = [], zz = z + s * (w / 2 - 0.12);
        for (let i = 0; i <= 32; i++) { const t = i / 32, x = -L / 2 + L * t; pts.push([x, U - 0.35 - 0.95 * (2 * t - 1) ** 2, zz]); }
        c.tube('brassDark', pts, 0.06, { sides: 8 });
        c.box('steelDark', L, 0.14, 0.12, [0, U - 0.13, zz], { bevel: 0.015 });
        for (let i = 1; i < 32; i++) if (i % 2) { c.rod('brass', [pts[i][0], U - 0.2, zz], [pts[i][0], pts[i][1], zz], 0.016, 8); if (i < 31) c.rod('steelDark', [pts[i][0], pts[i][1], zz], [pts[i + 2]?.[0] ?? pts[i][0], U - 0.2, zz], 0.01, 6); }
        this.railing(c, [-L / 2, U, z + s * (w / 2 - 0.06)], [L / 2, U, z + s * (w / 2 - 0.06)]);
      }
      for (let i = 0; i <= 12; i++) c.box('steelDark', 0.08, 0.1, w - 0.3, [-L / 2 + (L * i) / 12, U - 0.1, z], { bevel: 0 });
      c.collider('box', [0, U - 0.12, z], [L + 0.4, 0.24, w]);
    }
  }

  // ---------------------------------------------------------------- stairs
  private stairs(): void {
    const n = 34, z0 = 12.4, run = 0.3, rise = U / n, w = 2.3;
    for (const s of [-1, 1]) {
      const k = this.k(s < 0 ? 'stairW' : 'stairE'), x = s * (I - 0.55 - w / 2);
      for (let i = 0; i < n; i++) {
        const y = (i + 1) * rise, z = z0 + i * run;
        k.box('marbleWhite', w, 0.045, run + 0.03, [x, y - 0.022, z + run / 2 - 0.01], { bevel: 0.008 });
        k.box('walnut', w - 0.04, rise - 0.045, 0.02, [x, y - 0.045 - (rise - 0.045) / 2, z + 0.02], { bevel: 0, grain: 'x' });
        k.box('brass', w, 0.008, 0.012, [x, y - 0.004, z - 0.02], { bevel: 0 });
      }
      const len = n * run, ang = Math.atan2(U, len), full = Math.hypot(U, len);
      for (const q of [-1, 1]) {
        k.at(x + q * (w / 2 + 0.03), U / 2 - 0.1, z0 + len / 2, -ang, 0, 0).box('walnut', 0.07, 0.42, full + 0.1, [0, 0, 0], { bevel: 0.012, grain: 'z' });
        k.at(x + q * (w / 2 + 0.07), U / 2 - 0.02, z0 + len / 2, -ang, 0, 0).box('brass', 0.012, 0.02, full, [0, 0, 0], { bevel: 0.003 });
        this.railing(k, [x + q * (w / 2 - 0.02), rise, z0 + 0.1], [x + q * (w / 2 - 0.02), U, z0 + len - 0.1]);
      }
      k.collider('box', [x, U / 2 - 0.1 * Math.cos(ang), z0 + len / 2 - 0.08], [w, 0.2, full + 0.1], [-ang, 0, 0]);
      // landing at the window, joined to the gallery
      const lz = z0 + len, ld = 24 - 0.3 - lz;
      k.box('marbleWhite', w + 0.9, 0.06, ld, [x + s * 0.2, U - 0.03, lz + ld / 2], { bevel: 0.01 });
      k.box('walnut', w + 0.9, 0.3, ld, [x + s * 0.2, U - 0.21, lz + ld / 2], { bevel: 0.01 });
      k.collider('box', [x + s * 0.2, U - 0.15, lz + ld / 2], [w + 1.1, 0.3, ld]);
      this.railing(k, [x - s * (w / 2 - 0.02), U, lz], [x - s * (w / 2 - 0.02), U, 23.7]);
      // newel posts with globe lamps
      for (const q of [-1, 1]) {
        const px = x + q * (w / 2 - 0.02);
        k.lathe('walnutGloss', [[0.11, 0], [0.11, 0.2], [0.08, 0.24], [0.075, 0.9], [0.1, 0.95], [0.12, 1.02], [0.1, 1.08], [0, 1.1]], [px, 0, z0 - 0.06], { seg: 20 });
        k.lathe('brass', [[0.05, 1.08], [0.03, 1.12], [0.03, 1.2], [0.07, 1.24]], [px, 0, z0 - 0.06], { seg: 20 });
        k.sphere('lampWarm', 0.11, [px, 1.34, z0 - 0.06], 20);
      }
      // supports below the flight
      for (const f of [0.45, 0.8]) { const y = U * f, z = z0 + len * f; k.lathe('marbleBlack', [[0.26, 0], [0.26, 0.15], [0.19, 0.2], [0.17, 0.3], [0.16, y - 0.75], [0.2, y - 0.62], [0.28, y - 0.5], [0.28, y - 0.3]], [x, 0, z], { seg: 28 }); k.collider('cylinder', [x, y / 2, z], [0.28, y, 0.28]); }
    }
  }

  // --------------------------------------------------------------- columns
  private column(k: ModelKit, p: V3, h: number, r: number, stone: MatName): void {
    const c = k.at(...p), flutes = 20, body: V3[][] = [];
    c.block('marbleBlack', r * 3.1, 0.14, r * 3.1, [0, 0, 0], { bevel: 0.015 });
    c.lathe('brass', [[r * 1.45, 0.14], [r * 1.5, 0.18], [r * 1.45, 0.24], [r * 1.25, 0.26], [r * 1.22, 0.32], [r * 1.32, 0.36], [r * 1.25, 0.42], [r * 1.05, 0.45]], [0, 0, 0], { seg: 40 });
    const y0 = 0.42, y1 = h - 0.75;
    const shape: [number, number][] = [];
    for (let i = 0; i < flutes * 6; i++) { const a = (i / (flutes * 6)) * Math.PI * 2, f = Math.abs(Math.sin((i / 6) * Math.PI)); const rr = r * (1 - 0.075 * Math.pow(f, 0.7)); shape.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
    c.extrude(stone, shape, y1 - y0, [0, y0, 0], { r: [-Math.PI / 2, 0, 0], bevel: 0 });
    // capital: stylised gears and volutes
    c.lathe('brass', [[r * 1.02, y1], [r * 1.14, y1 + 0.04], [r * 1.02, y1 + 0.1], [r * 1.05, y1 + 0.2], [r * 1.3, y1 + 0.42], [r * 1.65, y1 + 0.55], [r * 1.65, y1 + 0.6]], [0, 0, 0], { seg: 40 });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.at(Math.cos(a) * r * 1.13, y1 + 0.28, Math.sin(a) * r * 1.13, 0, -a, -0.45).box('brassDark', 0.02, 0.34, r * 0.22, [0, 0, 0], { bevel: 0.006 }); }
    c.block(stone, r * 3.5, 0.15, r * 3.5, [0, h - 0.15, 0], { bevel: 0.02 });
    c.collider('cylinder', [0, h / 2, 0], [r * 1.2, h, r * 1.2]);
    void body;
  }

  private columns(): void {
    const k = this.k('columns');
    for (const s of [-1, 1]) {
      // giants carrying the beam between atrium and south hall
      this.column(k, [s * 8.2, 0, PLAN.southZ + 1.2], H - 1.1, 0.42, 'marbleGreen');
      // gallery columns: ground floor is carried by the arched wall, gallery level by slim columns
      for (const z of [-5.2, 0, 5.2, 14.6, 19]) this.column(k, [s * (I + 0.45), U, z], V - U, 0.16, 'marbleWhite');
      // pilasters of the atrium wall, ground floor
      for (const z of [-7.5, -2.5, 2.5, 7.5]) {
        k.box('marbleGreen', 0.16, G - 0.6, 0.55, [s * (I - 0.31), (G - 0.6) / 2 + 0.2, z], { bevel: 0.02 });
        k.box('marbleBlack', 0.22, 0.3, 0.66, [s * (I - 0.32), 0.15, z], { bevel: 0.02 });
        k.box('brass', 0.2, 0.1, 0.62, [s * (I - 0.32), G - 0.42, z], { bevel: 0.02 });
        k.box('brass', 0.2, 0.05, 0.6, [s * (I - 0.32), 0.34, z], { bevel: 0.012 });
      }
      // flanks of the cosmos arch
      this.column(k, [s * 5.6, 0, PLAN.cosmosZ + 0.75], 5.35, 0.3, 'marbleGreen');
    }
  }

  // -------------------------------------------------------------- lighting
  private lamp(k: ModelKit, p: V3, drop: number, warm: boolean, intensity: number, o: { angle?: number; range?: number; big?: boolean } = {}): void {
    const r = o.big ? 0.46 : 0.26, y = p[1] - drop, mat: MatName = warm ? 'lampWarm' : 'lampCool';
    k.cyl('brass', 0.07, 0.04, [p[0], p[1] - 0.02, p[2]], { seg: 20 });
    k.rod('brass', [p[0], p[1], p[2]], [p[0], y + r * 0.5, p[2]], 0.009, 8);
    k.lathe('brass', [[0.03, y + r * 0.62], [0.05, y + r * 0.5], [r * 0.4, y + r * 0.4], [r * 0.86, y + r * 0.12], [r, y - 0.02], [r * 1.03, y - 0.04], [r * 0.99, y - 0.045]].reverse() as [number, number][], [p[0], 0, p[2]], { seg: 36 });
    k.lathe('enamelCream', [[0.04, y + r * 0.46], [r * 0.4, y + r * 0.36], [r * 0.84, y + r * 0.08], [r * 0.98, y - 0.04]], [p[0], 0, p[2]], { seg: 36 });
    k.sphere(mat, r * 0.3, [p[0], y + 0.02, p[2]], 16);
    this.lamps.push({ pos: [p[0], y - 0.05, p[2]], target: [p[0], 0, p[2]], color: warm ? WARM : COOL, intensity, angle: o.angle ?? 1.12, penumbra: 0.9, distance: o.range ?? 6.6, group: warm ? 'lampsWarm' : 'lampsCool' });
  }

  private lighting(): void {
    for (const h of HALLS) {
      if (['atrium', 'lounge', 'cosmos'].includes(h.id)) continue;
      const side = h.min[0] < 0 ? 'w' : 'e', upper = h.min[1] > 1, warm = h.lampTone === 'warm';
      const L = h.max[2] - h.min[2], nz = Math.round(L / 8), nx = 3;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = h.min[0] + ((i + 0.5) / nx) * (h.max[0] - h.min[0]), z = h.min[2] + ((j + 0.5) / nz) * L;
        const r = z < -C ? 'n' : z < C ? 'm' : 's';
        if (upper && i === 1) continue; // leave the skylight free
        this.lamp(this.k(`${side}${r}${upper ? 1 : 0}`), [x, upper ? V - 0.4 : G - 0.28, z], upper ? 1.9 : 0.7, warm, 240 * h.lamp * (upper ? 1.25 : 1), { range: upper ? 7.2 : 6, angle: 1.15 });
      }
    }
    const c = this.k('centre');
    // south hall: large pendants
    for (const x of [-7, 0, 7]) this.lamp(c, [x, H - 0.4, 18.4], 5.6, true, 520, { big: true, range: 12.5, angle: 1.0 });
    // cosmos hall: cool wall washers only
    for (const x of [-11, 11]) for (const z of [-21, -13]) this.lamps.push({ pos: [x, 11, z], target: [x * 1.12, 0, z], color: COOL, intensity: 70, angle: 0.75, penumbra: 1, distance: 13, group: 'lampsCool' });
    // atrium: spots on the dome ring aimed at the floor around the sculpture
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2, p: V3 = [Math.cos(a) * 8.6, 15.2, PLAN.domeZ + Math.sin(a) * 8.6];
      c.at(p[0], p[1] + 0.25, p[2], 0, -a, 0).at(0, 0, 0, 0, 0, 0.35).cyl('brassDark', 0.1, 0.34, [0, -0.1, 0], { top: 0.07, seg: 18 });
      this.lamps.push({ pos: p, target: [Math.cos(a) * 10.5, 0, PLAN.domeZ + Math.sin(a) * 9.5], color: WARM, intensity: 1100, angle: 0.5, penumbra: 0.9, distance: 18, group: 'lampsWarm' });
    }
    // sconces on the atrium walls
    for (const s of [-1, 1]) for (const z of [-7.5, -2.5, 2.5, 7.5]) {
      const x = s * (I - 0.42), y = 3.2;
      c.box('brass', 0.03, 0.34, 0.12, [x, y, z], { bevel: 0.01 });
      c.tube('brass', [[x, y - 0.1, z], [x - s * 0.12, y - 0.16, z], [x - s * 0.18, y - 0.04, z]], 0.011, { smooth: 10 });
      c.lathe('brass', [[0.02, 0], [0.07, 0.03], [0.075, 0.05]], [x - s * 0.18, y - 0.04, z], { seg: 20 });
      c.lathe('lampWarm', [[0.06, 0.04], [0.085, 0.12], [0.07, 0.22], [0.045, 0.26]], [x - s * 0.18, y - 0.04, z], { seg: 20 });
      this.lamps.push({ pos: [x - s * 0.22, y + 0.3, z], target: [x, 8, z], color: WARM, intensity: 9, angle: 1.2, penumbra: 1, distance: 4.5, group: 'lampsWarm' });
    }
  }

  // --------------------------------------------------------------- outside
  private terrace(): void {
    const k = this.k('terrace');
    k.box('concrete', 2 * X + 6, 0.3, 9, [0, -0.17, Z + 4.8], { bevel: 0.02 });
    for (let i = 0; i <= 24; i++) { const x = -X - 2 + ((2 * X + 4) * i) / 24; k.box('iron', 0.05, 1, 0.05, [x, 0.5, Z + 9], { bevel: 0.006 }); }
    k.box('walnut', 2 * X + 4.2, 0.06, 0.12, [0, 1.03, Z + 9], { bevel: 0.015, grain: 'x' });
    for (const y of [0.3, 0.55, 0.8]) k.rod('iron', [-X - 2, y, Z + 9], [X + 2, y, Z + 9], 0.008, 6);
    // outer skin of the side wings, seen through windows and from the bridges
    for (const s of [-1, 1]) k.box('concreteDark', X - I + 1, 0.2, 2 * Z + 1, [(s * (X + I)) / 2, V + 0.75, 0], { bevel: 0 });
  }
}

/** Horizontal quad facing up, UV in metres. */
export function plane(w: number, d: number): { pos: number[]; nor: number[]; uv: number[]; idx: number[] } {
  const x = w / 2, z = d / 2;
  return { pos: [-x, 0, -z, -x, 0, z, x, 0, z, x, 0, -z], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [-x, -z, -x, z, x, z, x, -z], idx: [0, 1, 2, 0, 2, 3] };
}

/** Ribbon following an outline, spanning -t/2..t/2 in z and facing the inside of the opening. */
function strip(pts: [number, number][], t: number): { pos: number[]; nor: number[]; uv: number[]; idx: number[] } {
  const g = { pos: [] as number[], nor: [] as number[], uv: [] as number[], idx: [] as number[] };
  let len = 0;
  const N = pts.slice(0, -1).map((p, i) => { const dx = pts[i + 1][0] - p[0], dy = pts[i + 1][1] - p[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l, l]; });
  for (let i = 0; i < N.length; i++) {
    const smooth = (a: number[], b?: number[]) => { if (!b || a[0] * b[0] + a[1] * b[1] < 0.9) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    const n0 = smooth(N[i], N[i - 1]), n1 = smooth(N[i], N[i + 1]), o = g.pos.length / 3;
    for (const [p, n, v] of [[pts[i], n0, len], [pts[i + 1], n1, len + N[i][2]]] as [[number, number], number[], number][]) for (const z of [-t / 2, t / 2]) { g.pos.push(p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, z); g.nor.push(n[0], n[1], 0); g.uv.push(z, v); }
    g.idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    len += N[i][2];
  }
  return g;
}

/** Outline of a door or window, starting at the bottom left... clockwise point 0 is bottom right. */
function openingOutline(op: Opening, y0: number): [number, number][] {
  const a = op.at - op.w / 2, b = op.at + op.w / 2, s = y0 + (op.sill ?? 0), top = s + op.h;
  if (!op.arch) return [[a, s], [b, s], [b, top], [a, top]];
  const r = op.w / 2, pts: [number, number][] = [[a, s], [b, s]], n = 20;
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI; pts.push([op.at + Math.cos(t) * r, top - r + Math.sin(t) * r]); }
  return pts;
}
