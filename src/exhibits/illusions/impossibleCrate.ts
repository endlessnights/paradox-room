import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { Balls, Lines, Rods } from '../../visual/lines';
import { boxFaces, carve, corners, eyeAt, sightCone, type Face, type P3 } from '../../science/perspective';
import { EYE, FaceMesh, SpotExhibit } from './common';

const W = 1.0, H = 1.16, D = 0.92, B = 0.088, YAW = 0.56, BASE = 0.2, Z = 2.45, TAU = Math.PI * 2;
interface Beam { a: P3; b: P3; axis: 0 | 1 | 2 }
interface Piece extends Face { beam: number }

/** A packing case whose far post stands in front of its near rail. */
export class ImpossibleCrate extends SpotExhibit {
  private turn = new THREE.Group(); private wood: Record<string, { body: FaceMesh; cut: FaceMesh | null }> = {}; private beams: Beam[] = []; private depth: number[] = []; private nails!: Balls; private nailAt: { p: P3; beam: number }[] = []; private rods!: Rods; private sight!: Lines;
  private ang = 0; private spread = 0; private built = NaN; private cy = Math.cos(YAW); private sy = Math.sin(YAW); private E: P3 = [0, 0, 0];
  constructor() {
    super({
      id: 'impossible-trident', wing: 'illusions', title: L('Невозможный ящик', 'The impossible crate'), category: 'exact', size: { w: 1.9, d: 1.9, h: 1.5 }, view: { x: 0, z: Z, look: 0.82 }, console: { x: 1.4, z: 1.0, rot: -0.4 },
      card: {
        summary: L('Дальняя стойка этого ящика проходит перед ближней перекладиной. Плотник ни при чём: каждая доска прямая и стоит на своём месте.', 'The far post of this crate passes in front of the near rail. Do not blame the carpenter: every board is straight and in its place.'),
        change: L('Выберите, сколько узлов подменить. Раздвиньте доски по лучам зрения: ящик разлетится, а с отметки останется целым. Поверните его.', 'Choose how many joints are swapped. Slide the boards along the lines of sight: the crate flies apart, yet from the mark it stays whole. Turn it.'),
        observe: L('Обойдите ящик и найдите латунные срезы: в ближней перекладине и в ближней стойке есть просветы, и ровно через них видны дальние доски.', 'Walk round and find the brass cuts: the near rail and the near post have gaps, and the far boards are seen exactly through them.'),
        math: L('Просвет в ближнем брусе вырезан\nпирамидой с вершиной в глазу E.\nЕё грани идут через контур дальнего.\nРазлёт: P = E + s·(P₀ − E), s > 0.\nНаправление луча не меняется,\nзначит, не меняется и картинка', 'The gap in the near beam is cut by\na pyramid with its apex in the eye E.\nIts sides pass through the far outline.\nSliding: P = E + s·(P₀ − E), s > 0.\nThe direction of the ray stays,\nand so does the picture'),
        limits: L('Точно только для одного глаза. Тени не обманешь: дальняя стойка не отбрасывает тени на ближнюю перекладину, и внимательный зритель это заметит.', 'Exact for one eye only. Shadows do not lie: the far post casts none on the near rail, and a careful visitor will notice.'),
      },
      params: {
        swap: { type: 'enum', label: L('Подмена', 'Swapped'), default: 'two', options: [{ value: 'none', label: L('честный', 'honest') }, { value: 'one', label: L('один узел', 'one joint') }, { value: 'two', label: L('два узла', 'two joints') }] },
        spread: { type: 'number', label: L('Раздвинуть', 'Slide apart'), min: 0, max: 1, default: 0, digits: 2 },
        turn: { type: 'number', label: L('Поворот', 'Turn'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        sight: { type: 'bool', label: L('Лучи зрения', 'Sight lines'), default: false },
      },
    });
  }
  /** Room point to crate coordinates and back (crate floor centre at the origin). */
  private toLocal(p: P3): P3 { return [p[0] * this.cy - p[2] * this.sy, p[1] - BASE, p[0] * this.sy + p[2] * this.cy]; }
  private toRoom(p: P3): P3 { return [p[0] * this.cy + p[2] * this.sy, p[1] + BASE, -p[0] * this.sy + p[2] * this.cy]; }

  protected build(): void {
    const k = this.kit(); this.markSpot(k);
    k.lathe('steelDark', [[0.86, 0], [0.86, 0.03], [0, 0.03]], [0, 0, 0], { seg: 96 }); k.lathe('walnut', [[0.9, 0.03], [0.92, 0.05], [0.92, 0.13], [0.9, 0.155]], [0, 0, 0], { seg: 96 }); k.lathe('brass', [[0.9, 0.155], [0.908, 0.162], [0.9, 0.172], [0.86, 0.172]], [0, 0, 0], { seg: 96 }); k.collider('cylinder', [0, 0.65, 0], [0.8, 1.3, 0.8]); k.collider('cylinder', [0, 0.08, 0], [0.92, 0.16, 0.92]);
    k.at(0, 0, 0, 0, 0.5, 0).label(L('НЕ КАНТОВАТЬ · НЕ ОБХОДИТЬ', 'THIS SIDE UP · DO NOT WALK ROUND'), [0, 0.092, 0.9225], 0.045, { weight: 700 }); this.addKit(k);
    this.root.add(this.turn); const d = this.kit(); d.lathe('walnutGloss', [[0.855, 0.172], [0.855, BASE - 0.004], [0.848, BASE], [0, BASE]], [0, 0, 0], { seg: 96 }); this.turn.add(d.build('disc'));
    const E = (this.E = this.toLocal([0, EYE, Z])), eye = eyeAt(E, this.toLocal([0, 0.82, 0])), x = W / 2 - B / 2, z = D / 2 - B / 2, add = (a: P3, b: P3, axis: 0 | 1 | 2) => { this.beams.push({ a, b, axis }); return this.beams.length - 1; };
    const post = (sx: number, sz: number) => add([sx * x - B / 2, 0.001, sz * z - B / 2], [sx * x + B / 2, H, sz * z + B / 2], 1), rx = (y: number, sz: number) => add([-x + B / 2, y - B / 2, sz * z - B / 2], [x - B / 2, y + B / 2, sz * z + B / 2], 0), rz = (y: number, sx: number) => add([sx * x - B / 2, y - B / 2, -z + B / 2], [sx * x + B / 2, y + B / 2, z - B / 2], 2);
    const P = { pp: post(1, 1), pm: post(1, -1), mp: post(-1, 1), mm: post(-1, -1) }, top = H - B * 0.5, bot = B * 0.5 + 0.001; const R = { tf: rx(top, 1), tb: rx(top, -1), bf: rx(bot, 1), bb: rx(bot, -1), tr: rz(top, 1), tl: rz(top, -1), br: rz(bot, 1), bl: rz(bot, -1) };
    const dist = (b: Beam) => Math.hypot(...[0, 1, 2].map((i) => (b.a[i] + b.b[i]) / 2 - E[i])); this.depth = this.beams.map(dist);
    const near = [[1, 1, 'pp'], [1, -1, 'pm'], [-1, 1, 'mp'], [-1, -1, 'mm']].sort((a, b) => dist(this.beams[(P as any)[a[2]]]) - dist(this.beams[(P as any)[b[2]]])), nearPost = (P as any)[near[0][2]] as number, farPost = (P as any)[near[3][2]] as number;
    const cone = (i: number) => sightCone(eye, corners(boxFaces(this.beams[i].a, this.beams[i].b)), 0.0007), same = (a: number, i: number) => Math.abs(carve(boxFaces(this.beams[a].a, this.beams[a].b), cone(i)).length) > 1;
    const touch = (i: number, j: number) => [0, 1, 2].every((q) => this.beams[i].a[q] < this.beams[j].b[q] + 0.01 && this.beams[j].a[q] < this.beams[i].b[q] + 0.01), topCut = [R.tf, R.tr, R.tl, R.tb].filter((i) => !touch(i, farPost) && same(i, farPost)), lowFar = [R.bf, R.bb, R.bl, R.br].filter((i) => !touch(i, nearPost) && same(nearPost, i));
    this.ballAt = Math.hypot(E[0], E[1] - 0.3, E[2]); const lib = this.ctx.lib.get('walnut') as THREE.MeshStandardNodeMaterial, pine = new THREE.MeshStandardNodeMaterial(), lum = TSL.luminance(lib.colorNode as any); pine.name = 'crate-pine'; pine.colorNode = TSL.mix(TSL.vec3(0.3, 0.14, 0.05), TSL.vec3(0.78, 0.5, 0.24), lum.mul(9).clamp(0, 1)); pine.roughnessNode = TSL.float(0.55); pine.normalNode = lib.normalNode;
    for (const mode of ['none', 'one', 'two']) {
      const faces: Piece[] = [];
      this.beams.forEach((b, i) => { let parts: Face[][] = [boxFaces(b.a, b.b)]; if (mode !== 'none' && topCut.includes(i)) parts = parts.flatMap((s) => carve(s, cone(farPost))); if (mode === 'two' && i === nearPost) for (const j of lowFar) parts = parts.flatMap((s) => carve(s, cone(j))); for (const s of parts) for (const f of s) faces.push({ ...f, beam: i }); });
      const uv = (p: P3, f: Face): [number, number] => { const b = this.beams[(f as Piece).beam], o = [0, 1, 2].filter((i) => i !== b.axis), s = (f as Piece).beam * 0.37; return [p[o[f.tag >> 1 === o[0] ? 1 : 0]] + s, p[b.axis] + s * 1.7]; };
      const body = new FaceMesh(faces.filter((f) => f.tag >= 0), pine, undefined, uv), cf = faces.filter((f) => f.tag < 0), cut = cf.length ? new FaceMesh(cf, this.ctx.lib.get('brass'), undefined, uv) : null; this.wood[mode] = { body, cut }; this.add(body.mesh, this.turn); if (cut) this.add(cut.mesh, this.turn);
    }
    // nails at the joints
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [top, bot]) for (const q of [-1, 1]) for (const side of [0, 1]) { const i = (P as any)[`${sx > 0 ? 'p' : 'm'}${sz > 0 ? 'p' : 'm'}`]; this.nailAt.push({ beam: i, p: side ? [sx * (x + B / 2), y + q * 0.02, sz * z + q * 0.018] : [sx * x - q * 0.018, y + q * 0.02, sz * (z + B / 2)] }); }
    this.nails = new Balls(this.nailAt.length, { metal: 1, rough: 0.25, detail: 10 }); this.add(this.nails.mesh, this.turn); this.nails.count = this.nailAt.length;
    this.rods = new Rods(40, { metal: 1, rough: 0.25, detail: 12 }); this.add(this.rods.mesh, this.turn);
    const s = this.kit(); for (let i = -3; i <= 3; i++) s.box(pine, 0.1, 0.018, D - 2 * B - 0.01, [i * 0.115, 0.012, 0], { bevel: 0.003, grain: 'z' }); s.sphere('chrome', 0.17, [0.02, 0.191, -0.06], 48); const inner = s.build('load'); inner.position.y = BASE; inner.rotation.y = YAW; this.turn.add(inner);
    this.sight = new Lines(40, { width: 0.005, additive: false }); this.sight.mesh.visible = false; this.add(this.sight.mesh); this.sightTo = [farPost, ...lowFar];
    this.handWheel([0, 0.2, 0.96], L('повернуть ящик', 'turn the crate'), (r) => this.params.set('turn', ((this.num('turn') + (r * 180) / Math.PI * 1.2 + 540) % 360) - 180), 1.0); this.place();
  }
  private sightTo: number[] = [];
  /** Slide factor of a beam: whatever is nearer than the ball comes closer still, so nothing changes places along a line of sight. */
  private slide(i: number): number { return 1 - this.spread * Math.max(0, 0.06 + this.ballAt - this.depth[i]) * 0.62; }
  private ballAt = 2.5;
  private at(p: P3, beam: number): P3 { const s = this.slide(beam), E = this.E; return this.toRoom([E[0] + (p[0] - E[0]) * s, E[1] + (p[1] - E[1]) * s, E[2] + (p[2] - E[2]) * s]); }
  private place(): void {
    this.built = this.spread; for (const w of Object.values(this.wood)) for (const m of [w.body, w.cut]) m?.update((p, f) => this.at(p, (f as Piece).beam));
    const c = new THREE.Color(0xd9a84e); this.nailAt.forEach((n, i) => { const q = this.at(n.p, n.beam); this.nails.set(i, q[0], q[1], q[2], 0.0065 * this.slide(n.beam)); this.nails.color(i, c); }); this.nails.flush();
    let j = 0; if (this.spread > 0.01) for (let i = 0; i < this.beams.length; i++) { const b = this.beams[i]; for (const t of b.axis === 1 ? [0.5] : [0.2, 0.8]) { const p: P3 = [0, 0, 0]; for (let q = 0; q < 3; q++) p[q] = b.axis === 1 ? (q === 1 ? b.a[1] : (b.a[q] + b.b[q]) / 2) : q === b.axis ? b.a[q] + (b.b[q] - b.a[q]) * t : q === 1 ? b.a[1] : (b.a[q] + b.b[q]) / 2; const w = this.at(p, i); if (w[1] < BASE + 0.005) continue; const foot = Math.hypot(w[0], w[2]); this.rods.set(j, w[0], foot < 0.855 ? BASE : foot < 0.9 ? 0.17 : 0, w[2], w[0], w[1], w[2], 0.0026); this.rods.color(j++, c); } }
    this.rods.count = j; this.rods.flush();
  }
  private drawSight(): void {
    const E = this.eye, s = this.sight.begin(), q = new THREE.Vector3(); this.sightTo.forEach((i, n) => { const b = this.beams[i]; for (const c of [b.a, b.b, [b.a[0], b.b[1], b.b[2]] as P3, [b.b[0], b.a[1], b.a[2]] as P3]) { q.set(...this.at(c, i)).applyMatrix4(this.turn.matrix); s.color(n ? 0x3f9ad8 : 0xe89a2c).move(E[0], E[1] - 0.004, E[2]).to(q.x, q.y, q.z); } }); s.end();
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'sight') this.sight.mesh.visible = this.params.bool('sight'); }
  protected onReset(): void { this.sight.mesh.visible = false; }
  protected frame(dt: number, info: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-5 * dt), want = (this.num('turn') * Math.PI) / 180, d = ((((want - this.ang + Math.PI) % TAU) + TAU) % TAU) - Math.PI; this.ang += d * k; this.turn.rotation.y = this.ang; this.turn.updateMatrix();
    this.spread += (this.num('spread') - this.spread) * k; if (Math.abs(this.spread - this.num('spread')) < 0.001) this.spread = this.num('spread'); if (this.spread !== this.built) this.place();
    const mode = this.params.str('swap'); for (const [m, w] of Object.entries(this.wood)) { w.body.mesh.visible = m === mode; if (w.cut) w.cut.mesh.visible = m === mode; }
    if (this.sight.mesh.visible && info.distance < 9) this.drawSight();
  }
}
