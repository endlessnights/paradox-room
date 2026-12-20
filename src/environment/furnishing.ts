/**
 * Puts furniture along the free walls of every hall. Walls are cut into free
 * stretches by doors and by the exhibits themselves, so furniture never blocks
 * an installation, its console or its viewing point.
 */
import * as THREE from 'three/webgpu';
import { ModelKit, type ColliderSpec } from '../geometry/kit';
import type { MaterialLibrary } from '../materials/library';
import type { LabelAtlas } from '../geometry/labels';
import type { ExperimentDef } from '../core/types';
import { PLAN, hallAt, hallsInSight } from './plan';
import { armchair, bench, bigGlobe, board, bookcase, clockCase, frame, gasBottles, pipes, plant, rack, radiator, random, rug, sideTable, stool, vitrine, type FlatMats, type Rnd } from './furniture';
import { blackboards, carpet, engravings } from './prints';

const { halfX: X, halfZ: Z, innerX: I, crossZ: C, galleryY: U, groundCeil: G } = PLAN;
export interface Placed { def: ExperimentDef; at: [number, number, number]; rot: number }
/** Keep-out rectangle on the floor. `tall` also keeps pictures away. */
export interface Block { x0: number; x1: number; z0: number; z1: number; y: number; h: number }
type Span = [number, number];
/** A wall seen from inside a hall: position along `u`, the normal points into the room. */
export interface WallSpec { hall: string; y: number; axis: 'x' | 'z'; pos: number; normal: 1 | -1; from: number; to: number; doors: { at: number; w: number }[]; windows: { at: number; w: number; sill: number }[]; dado: number }

export function wallSpecs(): WallSpec[] {
  const out: WallSpec[] = [], T = 0.25;
  for (const s of [-1, 1] as const) {
    const west = s < 0, x0 = west ? -X + T : I + T, x1 = west ? -I - T : X - T, outer = s * (X - T), inner = s * (I + T), n = -s as 1 | -1, door = { at: s * 25, w: 4.2 };
    const rooms: [string, number, number][] = [[west ? 'quantum' : 'waves', -Z, -C], [west ? 'topology' : 'chaos', -C, C], [west ? 'optics' : 'illusions', C, Z]];
    for (const [hall, a, b] of rooms) {
      const mid = (a + b) / 2, dark = hall === 'quantum' || hall === 'optics' || hall === 'waves', base = { hall, y: 0, dado: 1.6 };
      out.push({ ...base, axis: 'z', pos: outer, normal: n, from: a + T, to: b - T, doors: [], windows: dark ? [] : [-5, 0, 5].map((d) => ({ at: mid + d, w: 1.5, sill: 2 })) });
      out.push({ ...base, axis: 'z', pos: inner, normal: s, from: a + T, to: b - T, doors: hall === 'topology' || hall === 'chaos' ? [-5, 0, 5].map((z) => ({ at: z, w: 3.9 })) : [{ at: a > 0 ? 10 : -16.5, w: a > 0 ? 2.9 : 3.4 }], windows: [] });
      out.push({ ...base, axis: 'x', pos: a + T, normal: 1, from: x0, to: x1, doors: a === -Z ? [] : [door], windows: [] });
      out.push({ ...base, axis: 'x', pos: b - T, normal: -1, from: x0, to: x1, doors: b === Z ? [] : [door], windows: b === Z && !west ? [-6, 0, 6].map((d) => ({ at: 25 + d, w: 1.8, sill: 1 })) : [] });
    }
    const up = { y: U, dado: 0.85 }, small = west ? 'fourd' : 'noneuclid', large = west ? 'mathart' : 'fractals';
    const four = (m: number) => [-5.2, -1.75, 1.75, 5.2].map((d) => ({ at: m + d, w: 2, sill: 0.9 })), one = (m: number) => [{ at: m, w: 1.4, sill: 1.5 }];
    out.push({ ...up, hall: small, axis: 'z', pos: outer, normal: n, from: -Z + T, to: -C - T, doors: [], windows: one(-16) });
    out.push({ ...up, hall: small, axis: 'z', pos: inner, normal: s, from: -Z + T, to: PLAN.cosmosZ, doors: [], windows: [] });
    out.push({ ...up, hall: small, axis: 'x', pos: -Z + T, normal: 1, from: x0, to: x1, doors: [], windows: [] });
    out.push({ ...up, hall: small, axis: 'x', pos: -C - T, normal: -1, from: x0, to: x1, doors: [{ at: s * 25, w: 4.6 }], windows: [] });
    out.push({ ...up, hall: large, axis: 'x', pos: -C + T, normal: 1, from: x0, to: x1, doors: [{ at: s * 25, w: 4.6 }], windows: [] });
    out.push({ ...up, hall: large, axis: 'z', pos: outer, normal: n, from: -C + T, to: Z - T, doors: [], windows: [...(west ? four(0) : one(0)), ...four(16)] });
    out.push({ ...up, dado: 0.6, hall: large, axis: 'x', pos: Z - T, normal: -1, from: x0, to: x1, doors: [], windows: [-7.2, -2.4, 2.4, 7.2].map((d) => ({ at: s * 25 + d, w: 3.2, sill: 0.7 })) });
  }
  return out;
}

/** Floor rectangles taken by the exhibits, their consoles and the spot from which they are looked at. */
export function blocks(list: readonly Placed[]): Block[] {
  const out: Block[] = [];
  for (const e of list) {
    if (e.def.hidden) continue;
    const c = Math.cos(e.rot), s = Math.sin(e.rot), y = e.at[1];
    const box = (x: number, z: number, hw: number, hd: number, h: number) => { const px = e.at[0] + x * c + z * s, pz = e.at[2] - x * s + z * c, rx = Math.abs(hw * c) + Math.abs(hd * s), rz = Math.abs(hw * s) + Math.abs(hd * c); out.push({ x0: px - rx, x1: px + rx, z0: pz - rz, z1: pz + rz, y, h }); };
    const { w, d, h } = e.def.size; box(0, 0, w / 2, d / 2, h);
    const k = e.def.console; if (k) box(k.x, k.z, 0.5, 0.5, 1.2); else if (k === undefined) box(w / 2 + 0.5, d / 2, 0.6, 0.6, 1.2);
    const v = e.def.view ?? { x: 0, z: d / 2 + Math.max(1.5, Math.min(3, Math.max(w, h) * 0.62)) }; box(v.x, v.z, 0.6, 0.6, 1.8);
  }
  return out;
}

/** Free stretches of [from, to] after cutting out `cuts`. */
export function freeSpans(from: number, to: number, cuts: Span[]): Span[] {
  const out: Span[] = []; let a = from;
  for (const [c0, c1] of [...cuts].sort((p, q) => p[0] - q[0])) { if (c0 > a) out.push([a, Math.min(c0, to)]); a = Math.max(a, c1); if (a >= to) break; }
  if (a < to) out.push([a, to]);
  return out.filter(([p, q]) => q - p > 0.05);
}
export function wallCuts(w: WallSpec, list: Block[], depth: number, gap: number, minH = 0): Span[] {
  const cuts: Span[] = [];
  for (const b of list) {
    if (Math.abs(b.y - w.y) > 1 || b.h < minH) continue;
    const [n0, n1, u0, u1] = w.axis === 'z' ? [b.x0, b.x1, b.z0, b.z1] : [b.z0, b.z1, b.x0, b.x1], near = w.normal > 0 ? n0 - w.pos : w.pos - n1, far = w.normal > 0 ? n1 - w.pos : w.pos - n0;
    if (far > 0 && near < depth) cuts.push([u0 - gap, u1 + gap]);
  }
  for (const d of w.doors) cuts.push([d.at - d.w / 2 - 0.45, d.at + d.w / 2 + 0.45]);
  return cuts;
}

type Piece = 'bookcase' | 'vitrine' | 'bench' | 'plant' | 'rack' | 'gas' | 'board' | 'radiator' | 'chairs' | 'stool' | 'globe';
const WIDTH: Record<Piece, [number, number]> = { bookcase: [1.0, 3.0], vitrine: [0.9, 1.6], bench: [1.5, 2.0], plant: [0.7, 0.7], rack: [0.64, 1.9], gas: [0.9, 0.9], board: [2.2, 2.2], radiator: [1.0, 1.6], chairs: [2.5, 2.5], stool: [0.45, 0.45], globe: [1.0, 1.0] };
const HEIGHT: Record<Piece, number> = { bookcase: 2.35, vitrine: 1.95, bench: 0.55, plant: 1.6, rack: 1.9, gas: 1.6, board: 2.1, radiator: 0.7, chairs: 1.05, stool: 0.7, globe: 1.2 };
const TASTE: Record<string, Piece[]> = {
  topology: ['bookcase', 'plant', 'bench', 'board', 'globe'], chaos: ['board', 'plant', 'bookcase', 'bench', 'stool'], illusions: ['plant', 'bench', 'bookcase', 'vitrine'],
  optics: ['vitrine', 'stool', 'rack', 'bookcase', 'gas', 'board'], quantum: ['rack', 'gas', 'board', 'stool', 'vitrine'], waves: ['rack', 'gas', 'vitrine', 'stool', 'board'],
  fourd: ['plant', 'vitrine', 'bench', 'bookcase'], noneuclid: ['bench', 'plant', 'bookcase', 'globe'], mathart: ['bench', 'plant', 'chairs', 'vitrine', 'bookcase'], fractals: ['plant', 'bench', 'plant', 'chairs', 'bookcase'],
};

export class Furnishing {
  readonly group = new THREE.Group();
  readonly colliders: ColliderSpec[] = [];
  readonly hands: { h: THREE.Object3D; m: THREE.Object3D; p: THREE.Object3D }[] = [];
  private rooms = new Map<string, THREE.Object3D>(); private sight = new Map<string, Set<string>>();
  private M: FlatMats; private kits = new Map<string, ModelKit>();

  constructor(private lib: MaterialLibrary, private atlas: LabelAtlas, list: readonly Placed[]) {
    this.group.name = 'furniture';
    const tex = (t: THREE.Texture, dim: number, rough: number) => { const m = new THREE.MeshStandardNodeMaterial({ map: t, roughness: rough }); m.color.setScalar(dim); m.name = t.name; return m; };
    const green = (hex: number, name: string) => { const m = new THREE.MeshStandardNodeMaterial({ color: hex, roughness: 0.48, side: THREE.DoubleSide }); m.name = name; return m; };
    this.M = { print: tex(engravings(), 0.62, 0.85), board: tex(blackboards(), 0.9, 0.9), carpet: tex(carpet(), 0.85, 0.97), leaf: green(0x2c5226, 'leaf'), leafDark: green(0x17361c, 'leaf-dark'), soil: lib.solid(0x1c130c, 1) };
    const taken = blocks(list); let seed = 17;
    for (const w of wallSpecs()) this.furnish(w, taken, random(seed += 7919));
    this.centre(taken);
    for (const [name, k] of this.kits) { const g = k.build(name); this.rooms.set(name, g); this.group.add(g); this.colliders.push(...k.colliders); }
    this.clocks();
    this.group.updateMatrixWorld(true);
  }
  /** Furniture of the side halls, which the atrium floor does not reflect. */
  *sideRooms(): Iterable<THREE.Object3D> { for (const [id, g] of this.rooms) if (id !== 'centre' && id !== 'atrium' && id !== 'lounge') yield g; }
  private k(hall: string): ModelKit { let k = this.kits.get(hall); if (!k) this.kits.set(hall, (k = new ModelKit(this.lib, this.atlas))); return k; }
  /** Sub-kit on a wall: x runs along the wall, +z points into the room. */
  private on(w: WallSpec, u: number, off: number, y = 0): ModelKit { const p = w.pos + w.normal * off; return this.k(w.hall).at(w.axis === 'z' ? p : u, w.y + y, w.axis === 'z' ? u : p, 0, w.axis === 'z' ? (w.normal * Math.PI) / 2 : w.normal > 0 ? 0 : Math.PI, 0); }

  private furnish(w: WallSpec, taken: Block[], r: Rnd): void {
    const taste = TASTE[w.hall]; let turn = Math.floor(r() * taste.length);
    const low = freeSpans(w.from + 0.15, w.to - 0.15, wallCuts(w, taken, 0.75, 0.3)), windows = w.windows.map((q): Span => [q.at - q.w / 2 - 0.2, q.at + q.w / 2 + 0.2]);
    const behindGlass = (p: Piece, a: number, b: number) => w.windows.some((q) => HEIGHT[p] > q.sill + 0.05 && a < q.at + q.w / 2 + 0.15 && b > q.at - q.w / 2 - 0.15);
    const used: Span[] = []; let benches = 0, last = '';
    for (const [a, b] of low) {
      let u = a;
      while (b - u > 0.5) {
        // under a window only low things are allowed
        let done = false;
        for (let t = 0; t < taste.length && !done; t++) {
          const p = taste[(turn + t) % taste.length], [lo, hi] = WIDTH[p], room = b - u; if (room < lo + 0.1 || (p === 'bench' && (benches > 2 || last === 'bench')) || (p === last && p !== 'plant' && taste.length > 3) || (this.tally.get(w.hall + p) ?? 0) >= (p === 'gas' ? 1 : p === 'rack' || p === 'board' ? 3 : 99)) continue;
          const len = Math.min(hi, room - 0.1), at = u + len / 2 + 0.05; if (behindGlass(p, at - len / 2, at + len / 2)) continue;
          this.piece(w, p, at, len, r); used.push([at - len / 2, at + len / 2]); u = at + len / 2 + 0.45 + r() * 0.7; turn += t + 1; done = true; last = p; if (p === 'bench') benches++;
        }
        if (!done) { const q = w.windows.find((g) => g.sill > 0.75 && u < g.at + g.w / 2 && u + 0.6 > g.at - g.w / 2); if (q && b - Math.max(u, q.at - 0.6) > 1.25) { const at = Math.max(u + 0.65, q.at); this.piece(w, 'radiator', at, 1.1, r); used.push([at - 0.6, at + 0.6]); u = at + q.w / 2 + 0.3; last = 'radiator'; } else { u += 0.5; last = ''; } }
      }
    }
    // pictures above the panelling
    const tall = [...wallCuts(w, taken, 0.7, 0.35, w.dado + 0.2), ...windows], y = w.y ? 2.05 : 2.5; let id = Math.floor(r() * 12);
    for (const [a, b] of freeSpans(w.from + 0.5, w.to - 0.5, tall)) { const n = Math.min(4, Math.floor((b - a) / 1.5)); for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) / n) * (b - a), big = used.some(([p, q]) => u > p - 0.3 && u < q + 0.3) ; if (big && this.tallAt.some((q) => q.w === w && u > q.a - 0.4 && u < q.b + 0.4)) continue; frame(this.on(w, u, 0.005, y), this.M, id, w.y ? 0.7 : 0.62); id += 5; } }
    // pipes run below the ceiling of the laboratories
    if (!w.y && ['quantum', 'optics', 'waves'].includes(w.hall) && w.axis === 'z') { const len = w.to - w.from; pipes(this.on(w, w.normal > 0 ? w.to : w.from, 0, G - 0.52), len, r, w.pos === (w.pos < 0 ? -X + 0.25 : X - 0.25)); }
  }
  private tallAt: { w: WallSpec; a: number; b: number }[] = [];
  private tally = new Map<string, number>();
  private piece(w: WallSpec, p: Piece, u: number, len: number, r: Rnd): void {
    this.tally.set(w.hall + p, (this.tally.get(w.hall + p) ?? 0) + 1);
    if (HEIGHT[p] > 1.4) this.tallAt.push({ w, a: u - len / 2, b: u + len / 2 });
    switch (p) {
      case 'bookcase': bookcase(this.on(w, u, 0.32), this.lib, len - 0.12, 2.2, r); break;
      case 'vitrine': vitrine(this.on(w, u, 0.34), len - 0.05, 1.9, r); break;
      case 'bench': bench(this.on(w, u, 0.42), len, r() < 0.5 ? 'leather' : 'leatherRed'); break;
      case 'plant': plant(this.on(w, u, 0.42), this.M, r, r() < 0.5 ? 0 : 1); break;
      case 'rack': { const n = Math.max(1, Math.floor(len / 0.62)); for (let i = 0; i < n; i++) rack(this.on(w, u + (i - (n - 1) / 2) * 0.62, 0.38), r() < 0.3 ? 1.5 : 1.9, r); break; }
      case 'gas': gasBottles(this.on(w, u, 0.3)); break;
      case 'board': board(this.on(w, u, 0.22), this.M, Math.floor(r() * 2)); break;
      case 'radiator': radiator(this.on(w, u, 0.22), len); break;
      case 'chairs': armchair(this.on(w, u - 0.8, 0.62).at(0, 0, 0, 0, 0.3), 'leather'); armchair(this.on(w, u + 0.8, 0.62).at(0, 0, 0, 0, -0.3), 'leather'); sideTable(this.on(w, u, 0.42), this.lib, r); break;
      case 'stool': stool(this.on(w, u, 0.35)); break;
      case 'globe': bigGlobe(this.on(w, u, 0.62)); break;
    }
  }

  /** Atrium, south hall and the hall of the cosmos are laid out by hand. */
  private centre(taken: Block[]): void {
    const r = random(99), k = this.k('centre'), free = (x: number, z: number, q: number) => !taken.some((b) => b.y < 1 && x + q > b.x0 && x - q < b.x1 && z + q > b.z0 && z - q < b.z1);
    for (const s of [-1, 1]) {
      const back = (z: number, off = 0.34) => k.at(s * (I - 0.25 - off), 0, z, 0, (-s * Math.PI) / 2, 0);
      // a reading corner under each flight of stairs
      bookcase(back(18.9), this.lib, 2.9, 2.5, r); bookcase(back(21.95), this.lib, 2.9, 2.5, r);
      const c = k.at(s * 10.6, 0, 18.3); rug(c, this.M, 2.9, 2.9); armchair(k.at(s * 11.35, 0, 17.75, 0, -s * 1.05), s < 0 ? 'leather' : 'leatherRed'); armchair(k.at(s * 11.3, 0, 19.35, 0, -s * 2.0), s < 0 ? 'leather' : 'leatherRed'); sideTable(k.at(s * 11.65, 0, 18.55), this.lib, r);
      if (s > 0) bigGlobe(k.at(s * 9.75, 0, 17.05)); else plant(k.at(s * 9.7, 0, 17.0), this.M, r, 1);
      clockCase(back(16.85, 0.2));
      for (const z of [23.1]) plant(k.at(s * 9.4, 0, z), this.M, r, 0);
      // benches and plants of the atrium stand beside the pilasters
      for (const z of [-7.5, -2.5, 2.5, 7.5]) { const x = s * (I - 0.85); if (free(x, z, 0.5)) { if (Math.abs(z) < 3) bench(k.at(x, 0, z, 0, (-s * Math.PI) / 2), 1.0, 'leather'); else plant(k.at(x + s * 0.05, 0, z), this.M, r, z > 0 ? 1 : 0); } }
      for (const z of [-9.2]) if (free(s * 9.8, z, 0.6)) bench(k.at(s * 9.8, 0, z + 0.05), 1.9, 'leatherRed');
    }
  }
  private clocks(): void {
    for (const s of [-1, 1]) {
      const c = new THREE.Group(); c.position.set(s * (I - 0.45), 0, 16.85); c.rotation.y = (-s * Math.PI) / 2;
      const mk = (f: (k: ModelKit) => void, y: number, z: number) => { const k = new ModelKit(this.lib, this.atlas); f(k); const g = k.build('clock-part'); g.position.set(0, y, z); c.add(g); return g; };
      const hand = (len: number, w: number) => (k: ModelKit) => { k.extrude('black', [[-w, -0.025], [w, -0.025], [w * 1.6, len * 0.6], [0, len], [-w * 1.6, len * 0.6]], 0.0015, [0, 0, 0], { bevel: 0 }); k.cyl('brass', 0.008, 0.004, [0, 0, 0.002], { r: [Math.PI / 2, 0, 0] }); };
      const p = mk((k) => { k.rod('brass', [0, 0, 0], [0, -0.82, 0], 0.005); k.cyl('brass', 0.085, 0.014, [0, -0.86, 0], { r: [Math.PI / 2, 0, 0], seg: 44, bevel: 0.006 }); k.torus('copper', 0.06, 0.004, [0, -0.86, 0.008], { r: [Math.PI / 2, 0, 0] }); }, 1.63, 0.02);
      this.hands.push({ h: mk(hand(0.1, 0.004), 1.91, 0.139), m: mk(hand(0.15, 0.0028), 1.91, 0.142), p }); this.group.add(c);
    }
  }
  /** The clocks show the time of day chosen in the settings. */
  update(time: number, hour: number, eye: THREE.Vector3): void {
    // only the furniture of halls that can be seen from here is drawn (portals of the building never lead into another hall); from outside everything is
    const h = hallAt(eye.x, eye.y, eye.z), all = !h && eye.y > -20; let seen: Set<string> | undefined;
    if (h) { seen = this.sight.get(h.id); if (!seen) this.sight.set(h.id, (seen = hallsInSight(h.id))); }
    for (const [id, g] of this.rooms) if (id !== 'centre') g.visible = all || !!seen?.has(id); else g.visible = all || !!h;
    for (const c of this.hands) { c.h.rotation.z = (-hour / 12) * Math.PI * 2; c.m.rotation.z = -(hour % 1) * Math.PI * 2; c.p.rotation.z = 0.055 * Math.sin(time * Math.PI); } }
}
