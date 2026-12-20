import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ARCHIMEDES, FORMS, PLATO, dual, group, midradius, nameOf, solid, weightsOf, type Entry, type Family, type Form, type Solid, type Weights } from '../../science/uniform';
import { Balls, Rods } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { Facets, HUE, write, type V3 } from './common';

const { attribute, varying } = TSL;
const ORDER: Form[] = ['regular', 'truncated', 'rectified', 'bitruncated', 'dual', 'expanded', 'bevelled', 'snub'], FAMS: Family[] = ['T', 'O', 'I'];
/** Colour of a face by its number of sides. */
const SIDES: Record<number, number> = { 3: 0xa8762a, 4: 0x66130e, 5: 0x11405c, 6: 0x10402f, 8: 0x16265e, 10: 0x421a46 };
const R = 0.4, CY = 1.66, SMALL = 0.128, DIAL: [number, number][] = [[-0.2, -0.115], [0, 0.231], [0.2, -0.115]], BOARD: V3 = [0, 1.0, 0.43], TILT = -0.95;

/** The eighteen most regular bodies on shelves, and one of glass that turns into any of them. */
export class Solids extends Experiment {
  private body = new THREE.Group(); private glass!: Facets; private bars!: Rods; private knots!: Balls; private wire!: Rods; private screen!: Screen; private board = new THREE.Group(); private puck!: THREE.Group;
  private w: Weights = [...FORMS.expanded]; private chiral = false; private path: { w: Weights; chiral: boolean }[] = []; private fam: Family = 'I'; private shape!: Solid; private dirty = true; private rest = 4; private push = new THREE.Vector2(); private held = false; private metal!: THREE.Material;

  constructor() {
    super({
      id: 'solids', wing: 'mathart', title: L('Восемнадцать тел', 'Eighteen solids'), category: 'exact', size: { w: 4.1, d: 1.5, h: 2.2 }, console: { x: 2.55, z: 0.95, rot: -0.45 }, view: { x: 0.05, z: 2.35, look: 1.28 }, spot: 0.9,
      card: {
        summary: L('Пять тел Платона и тринадцать тел Архимеда: больше таких нет, если не считать призм. Почти все они спрятаны в одном треугольнике из трёх зеркал, и стеклянное тело посередине плавно превращается из одного в другое.', 'Five solids of Plato and thirteen of Archimedes: apart from prisms there are no others. Nearly all of them hide in one triangle of three mirrors, and the glass body in the middle turns smoothly from one into the next.'),
        change: L('Двигайте латунную фишку по треугольнику. Крутите стеклянное тело. Любое тело с полки можно взять в руки, повертеть и поставить обратно.', 'Slide the brass counter over the triangle. Turn the glass body. Any solid on the shelves can be picked up, turned about and put back.'),
        observe: L('В углах треугольника правильное тело, его двойник и тело ровно посередине между ними. На сторонах срезаны углы, в центре срезано всё. Как ни двигай фишку, вершины минус рёбра плюс грани дают два.', 'The corners of the triangle hold a regular solid, its dual and the body exactly halfway between. Along the sides corners are cut off, in the centre everything is cut. Wherever the counter goes, vertices minus edges plus faces make two.'),
        math: L('В − Р + Г = 2\nУглы зеркал: π/p, π/3, π/2\np = 3, 4, 5: 24, 48, 120 отражений\nВершина: P = a·w₀ + b·w₁ + c·w₂\nКурносые тела: только повороты,\n12, 24 или 60 вершин', 'V − E + F = 2\nMirror angles: π/p, π/3, π/2\np = 3, 4, 5: 24, 48, 120 reflections\nVertex: P = a·w₀ + b·w₁ + c·w₂\nSnub solids: rotations only,\n12, 24 or 60 vertices'),
        limits: L('Форма точная. Материалы придуманы: настоящее латунное тело такого размера весило бы несколько килограммов. Призмы и антипризмы, а их бесконечно много, сюда не поместились.', 'The shapes are exact. The materials are invented: a real brass body of this size would weigh several kilograms. Prisms and antiprisms, of which there are infinitely many, did not fit in.'),
      },
      params: {
        family: { type: 'enum', label: L('Семья', 'Family'), default: 'I', options: [{ value: 'T', label: L('тетраэдр', 'tetrahedral') }, { value: 'O', label: L('куб', 'cubic') }, { value: 'I', label: L('икосаэдр', 'icosahedral') }] },
        form: { type: 'enum', label: L('Форма', 'Form'), default: 'expanded', options: [{ value: 'regular', label: L('правильная', 'regular') }, { value: 'truncated', label: L('усечённая', 'truncated') }, { value: 'rectified', label: L('середина', 'halfway') }, { value: 'bitruncated', label: L('усеч. двойн.', 'trunc. dual') }, { value: 'dual', label: L('двойник', 'dual') }, { value: 'expanded', label: L('раздвинутая', 'expanded') }, { value: 'bevelled', label: L('скошенная', 'bevelled') }, { value: 'snub', label: L('курносая', 'snub') }] },
        tour: { type: 'bool', label: L('Сама меняется', 'Changes itself'), default: true },
        twin: { type: 'bool', label: L('Двойник', 'Dual around'), default: false },
        glass: { type: 'number', label: L('Стекло', 'Glass'), min: 0, max: 1, default: 0.62, digits: 2 },
        edge: { type: 'number', label: L('Рёбра', 'Edges'), min: 0.2, max: 2.5, default: 1, digits: 2 },
        spin: { type: 'number', label: L('Вращение', 'Spin'), min: 0, max: 1.5, default: 0.22, digits: 2 },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.cabinet(3.7, 0.84, 0.72, [0, 0, 0]); const X0 = 0.78, DX = 0.36, steps = [0.84, 1.1, 1.36], zs = [0.2, -0.02, -0.24];
    for (const s of [-1, 1]) for (let j = 1; j < 3; j++) { k.block('walnut', 3 * DX + 0.02, steps[j] - 0.84, 0.215, [s * (X0 + DX), 0.84, zs[j]], { bevel: 0.005 }); k.block('marbleBlack', 3 * DX + 0.03, 0.014, 0.225, [s * (X0 + DX), steps[j], zs[j] + 0.003], { bevel: 0.003 }); k.box('brass', 3 * DX + 0.02, 0.004, 0.004, [s * (X0 + DX), steps[j] - 0.012, zs[j] + 0.11], { bevel: 0 }); k.collider('box', [s * (X0 + DX), (steps[j] + 0.854) / 2, zs[j]], [3 * DX + 0.03, steps[j] + 0.014 - 0.84, 0.225]); }
    // the stand of the glass body: three arms of a kaleidoscope
    k.lathe('brass', [[0.2, 0.84], [0.2, 0.856], [0.13, 0.875], [0.05, 0.92], [0.026, 1.0], [0.024, 1.12], [0.045, 1.15], [0.04, 1.18], [0, 1.19]], [0, 0, -0.14], { seg: 56 }); k.torus('brass', R * 1.16, 0.0075, [0, CY, -0.14], { r: [Math.PI / 2, 0, 0], seg: 130 }); k.torus('brassDark', R * 1.16, 0.0035, [0, CY, -0.126], { r: [Math.PI / 2, 0, 0], seg: 130 }); k.cyl('brass', 0.016, 0.03, [0, CY - R * 1.16 - 0.01, -0.14]);
    // the triangle of mirrors
    const b = k.at(...BOARD, TILT); const tri = (f: number): [number, number][] => DIAL.map(([x, y]) => [x * f, y * f] as [number, number]).reverse(); b.extrude('walnutGloss', tri(1.62), 0.03, [0, 0, -0.034], { bevel: 0.006 }); b.extrude('enamelBlack', tri(1.42), 0.004, [0, 0, -0.004], { bevel: 0.001 }); k.rod('brass', [0, 0.84, 0.3], [0, 0.97, 0.42], 0.018); k.lathe('brass', [[0.055, 0.84], [0.05, 0.85], [0.02, 0.87]], [0, 0, 0.3], { seg: 30 });
    for (let i = 0; i < 3; i++) { const [x, y] = DIAL[i], [u, v] = DIAL[(i + 1) % 3]; b.rod('brass', [x, y, 0.001], [u, v, 0.001], 0.0022, 6); b.rod('brassDark', [0, 0, 0.0005], [(x + u) / 2, (y + v) / 2, 0.0005], 0.001, 5); b.rod('brassDark', [0, 0, 0.0005], [x, y, 0.0005], 0.001, 5); }
    for (const f of ORDER) { if (f === 'snub') continue; const [x, y] = this.onDial(FORMS[f]); b.cyl('brass', 0.011, 0.004, [x, y, 0.002], { r: [Math.PI / 2, 0, 0], seg: 22 }); }
    const tag = (ru: string, en: string, x: number, y: number) => b.label(L(ru, en), [x, y, 0.0035], 0.0145, { color: '#e8c987', weight: 700 }); tag('правильное', 'regular', -0.185, -0.146); tag('двойник', 'dual', 0.19, -0.146); tag('середина', 'halfway', 0, 0.264); tag('раздвинутое', 'expanded', 0, -0.146); tag('усечённое', 'truncated', -0.052, 0.062); tag('усеч. двойник', 'trunc. dual', 0.052, 0.082); tag('скошенное', 'bevelled', 0, -0.03);
    screenCase(k, 1.0, 0.3, [0, 0.5, 0.375], [0, 0, 0], { mat: 'brassDark', depth: 0.03 });
    // the collection
    this.metal = this.solidMaterial(); const list: Entry[] = [...PLATO, ...ARCHIMEDES], meshes: { g: THREE.Mesh; hull: Float32Array }[] = [];
    list.forEach((e, n) => {
      const side = n < 9 ? -1 : 1, i = (n % 9) % 3, j = 2 - Math.floor((n % 9) / 3), x = side < 0 ? -(X0 + (2 - i) * DX) : X0 + i * DX, y = steps[j] + (j ? 0.014 : 0), z = zs[j]; k.cyl('brass', 0.07, 0.006, [x, y + 0.003, z - 0.01], { seg: 36 });
      const ly = j ? y - 0.068 : 0.79, lz = j ? z + 0.1085 : 0.3385; k.box('brassDark', 0.33, 0.042, 0.004, [x, ly, lz], { bevel: 0.001 }); k.label({ ru: e.ru, en: e.en }, [x, ly, lz + 0.003], 0.0195, { font: 'serif', weight: 700 });
      const g = this.little(e); g.g.position.set(x, y + 0.0065 + g.low, z - 0.01); meshes.push(g);
    });
    this.addKit(k); this.root.updateWorldMatrix(true, true); for (const q of meshes) { this.root.add(q.g); this.prop(q.g, { kind: 'hull', points: q.hull }, SMALL, 900); }
    this.screen = new Screen(1.0, 0.3, 1300, 12); this.screen.mesh.position.set(0, 0.5, 0.379); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // the glass body
    this.body.position.set(0, CY, -0.14); this.body.rotation.set(0.36, 0.5, 0); this.root.add(this.body); this.glass = new Facets(400, { glass: true, rough: 0.06, coat: 1 }); this.bars = new Rods(200, { metal: 1, rough: 0.2, detail: 12 }); this.knots = new Balls(124, { metal: 1, rough: 0.2, detail: 16 }); this.wire = new Rods(200, { metal: 0.2, rough: 0.35, detail: 8, emissive: 0.35 }); for (const m of [this.glass.mesh, this.bars.mesh, this.knots.mesh, this.wire.mesh]) this.add(m, this.body);
    this.touch({ object: this.body, radius: R, cursor: 'turn', hint: L('Повернуть тело', 'Turn the body'), reach: 3.6, onPress: () => { this.held = true; }, onDrag: (i) => { this.push.set(i.dx, i.dy).multiplyScalar(0.4); this.turn(i.dx * 0.008, i.dy * 0.008); }, onRelease: () => { this.held = false; }, onWheel: (s) => this.turn(s * 0.12, 0) });
    this.board.position.set(...BOARD); this.board.rotation.x = TILT; this.root.add(this.board); const q = this.kit(); q.lathe('gold', [[0.02, 0], [0.021, 0.006], [0.014, 0.012], [0.009, 0.02], [0.013, 0.028], [0, 0.033]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 }); this.puck = q.build('puck'); this.board.add(this.puck);
    this.handle(this.puck, 'xy', 0.05, L('Двигать вершину между зеркалами', 'Move the vertex between the mirrors'), (p) => { this.rest = 25; this.path = []; this.chiral = false; this.w = this.fromDial(p.x, p.y); this.dirty = true; });
    this.fam = this.params.str('family') as Family; this.rebuild();
  }
  /** Wood, enamel and brass from vertex attributes: one material for all bodies. */
  private solidMaterial(): THREE.Material { const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.5, clearcoatRoughness: 0.12 }), k = varying(attribute('mr', 'vec2')); m.colorNode = varying(attribute('tint', 'vec3')); m.metalnessNode = k.x; m.roughnessNode = k.y; return m; }
  /** A small body resting on its largest face: every face is enamel set into a brass rim. */
  private little(e: Entry): { g: THREE.Mesh; hull: Float32Array; low: number } {
    const s = solid(e.family, weightsOf(e.family, e.form), e.form === 'snub'), big = [...s.faces].sort((a, b) => b.idx.length - a.idx.length)[0], mid = (q: number[]) => { const c = new THREE.Vector3(); for (const i of q) c.add(new THREE.Vector3(...s.verts[i])); return c.divideScalar(q.length); }, down = new THREE.Quaternion().setFromUnitVectors(mid(big.idx).normalize(), new THREE.Vector3(0, -1, 0)), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5), V = s.verts.map((v) => new THREE.Vector3(...v).applyQuaternion(down).applyQuaternion(turn).multiplyScalar(SMALL));
    const pos: number[] = [], nor: number[] = [], tint: number[] = [], mr: number[] = [], brass = new THREE.Color(0xd9a84e), c = new THREE.Color(), put = (p: THREE.Vector3[], n: THREE.Vector3, q: THREE.Color, a: number, b: number) => { for (const v of p) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); tint.push(q.r, q.g, q.b); mr.push(a, b); } };
    for (const f of s.faces) { const P = f.idx.map((i) => V[i]), m = P.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(P.length), n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize(), ap = P[0].clone().add(P[1]).multiplyScalar(0.5).distanceTo(m), k = 1 - Math.min(0.3, 0.0062 / ap), I = P.map((v) => v.clone().sub(m).multiplyScalar(k).add(m)), metal = P.length === 3; c.set(SIDES[P.length] ?? HUE.ivory); P.forEach((v, i) => { const j = (i + 1) % P.length; put([v, P[j], I[j], v, I[j], I[i]], n, brass, 1, 0.22); put([m, I[i], I[j]], n, c, metal ? 0.9 : 0, metal ? 0.42 : 0.34); }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3)); g.setAttribute('mr', new THREE.Float32BufferAttribute(mr, 2)); const mesh = new THREE.Mesh(g, this.metal); mesh.castShadow = mesh.receiveShadow = true; mesh.name = e.en;
    this.defer(() => g.dispose()); return { g: mesh, hull: new Float32Array(V.flatMap((v) => [v.x, v.y, v.z])), low: -Math.min(...V.map((v) => v.y)) };
  }
  private onDial(w: Weights): [number, number] { const s = w[0] + w[1] + w[2]; return [0, 1].map((i) => (w[0] * DIAL[0][i] + w[1] * DIAL[1][i] + w[2] * DIAL[2][i]) / s) as [number, number]; }
  private fromDial(x: number, y: number): Weights {
    const [A, B, C] = DIAL, d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]), a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d, w = [a, b, 1 - a - b].map((v) => Math.max(0, v)), s = w[0] + w[1] + w[2]; let o = w.map((v) => v / s) as Weights;
    for (const f of Object.values(FORMS)) if (Math.hypot(o[0] - f[0], o[1] - f[1], o[2] - f[2]) < 0.07) o = [...f]; for (let i = 0; i < 3; i++) if (o[i] < 0.025 && o[i] > 0) { const q = 1 - o[i]; o = o.map((v, j) => (j === i ? 0 : v / q)) as Weights; } return o;
  }
  private turn(x: number, y: number): void { this.body.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(y, x, 0))); }
  private go(f: Form): void {
    const ex: Weights = [...FORMS.expanded]; this.path = []; if (this.chiral && f !== 'snub') this.path.push({ w: ex, chiral: true }); if (f === 'snub') { if (!this.chiral) this.path.push({ w: ex, chiral: false }); this.path.push({ w: [...weightsOf(this.fam, 'snub')], chiral: true }); } else this.path.push({ w: [...FORMS[f]], chiral: false }); this.rest = 4.5;
  }
  protected onParam(key: string, v: ParamValue): void { if (key === 'family') { this.fam = v as Family; if (this.chiral) this.w = [...weightsOf(this.fam, 'snub')]; this.dirty = true; this.rest = 4.5; } else if (key === 'form') this.go(v as Form); else if (key === 'edge' || key === 'twin') this.dirty = true; }
  protected onReset(): void { this.chiral = false; this.path = []; this.w = [...FORMS.expanded]; this.fam = 'I'; this.body.rotation.set(0.36, 0.5, 0); this.push.set(0, 0); this.rest = 4; this.dirty = true; }
  protected getState(): unknown { return { w: this.w.map((x) => +x.toFixed(4)), c: this.chiral }; }
  protected setState(s: any): void { if (s?.w?.length === 3 && s.w.every((x: number) => Number.isFinite(x) && x >= 0) && s.w[0] + s.w[1] + s.w[2] > 0.5) { this.w = s.w; this.chiral = !!s.c; this.path = []; this.dirty = true; } }

  /** Which named body is it, if any. */
  private form(): Form | null { if (this.chiral) { const s = weightsOf(this.fam, 'snub'); return Math.hypot(...this.w.map((x, i) => x - s[i])) < 4e-3 ? 'snub' : null; } for (const [f, q] of Object.entries(FORMS)) if (Math.hypot(...this.w.map((x, i) => x - q[i])) < 4e-3) return f as Form; return null; }
  private rebuild(): void {
    this.dirty = false; const s = (this.shape = solid(this.fam, this.w, this.chiral, 2e-3)), c = new THREE.Color(), brass = new THREE.Color(0xd9a84e), r = 0.0082 * this.num('edge'), P = s.verts.map((v) => v.map((x) => x * R) as V3);
    this.glass.begin(); for (const f of s.faces) { c.set(SIDES[f.idx.length] ?? HUE.ivory); this.glass.poly(f.idx.map((i) => P[i]), c); } this.glass.end();
    s.edges.forEach(([a, b], i) => { this.bars.set(i, ...P[a], ...P[b], r); this.bars.color(i, brass); }); this.bars.count = s.edges.length; this.bars.flush(); P.forEach((p, i) => { this.knots.set(i, ...p, r * 1.5); this.knots.color(i, brass); }); this.knots.count = P.length; this.knots.flush();
    const on = this.params.bool('twin'); this.wire.mesh.visible = on; if (on) { const d = dual(s, midradius(s)), m = new THREE.Color(0x2f8f8a); d.edges.forEach(([a, b], i) => { const A = d.verts[a], B = d.verts[b]; this.wire.set(i, A[0] * R, A[1] * R, A[2] * R, B[0] * R, B[1] * R, B[2] * R, r * 0.6); this.wire.color(i, m); }); this.wire.count = d.edges.length; this.wire.flush(); }
    this.screen?.invalidate();
  }
  protected tick(dt: number): void {
    if (!this.held) { this.turn(this.num('spin') * dt + this.push.x * dt * 0.5, this.push.y * dt * 0.5); this.push.multiplyScalar(Math.exp(-dt * 2)); }
    const go = this.path[0]; if (go) {
      if (go.chiral !== this.chiral && this.w[1] < 1e-3) this.chiral = go.chiral; const d = go.w.map((x, i) => x - this.w[i]), l = Math.hypot(...d), h = Math.min(l, dt * (0.16 + l * 0.9)); if (l < 1e-4) { this.w = [...go.w]; this.chiral = go.chiral; this.path.shift(); if (!this.path.length) this.ctx.audio.blip(this.body.getWorldPosition(new THREE.Vector3()), { freq: 880, dur: 0.5, gain: 0.07 }); } else this.w = this.w.map((x, i) => x + (d[i] * h) / l) as Weights; this.dirty = true; return;
    }
    if (!this.params.bool('tour')) return; this.rest -= dt; if (this.rest > 0) return; const f = this.params.str('form') as Form, i = ORDER.indexOf(f);
    if (i === ORDER.length - 1) { this.params.set('family', FAMS[(FAMS.indexOf(this.fam) + 1) % 3]); this.params.set('form', ORDER[0]); } else this.params.set('form', ORDER[i + 1]);
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty) this.rebuild(); this.glass.opacity.value = this.num('glass') * 0.85; const [x, y] = this.onDial(this.w); this.puck.position.set(x, y, 0.004);
    this.screen.draw(dt, (g, W, H) => {
      const s = this.shape, f = this.form(), v = s.verts.length, e = s.edges.length, q = s.faces.length, name = f ? t(nameOf(this.fam, f)) : t(L('переходная форма', 'in between')), p = group(this.fam).p;
      write(g, name, W * 0.04, H * 0.18, H * 0.17, f ? INK.amber : 'rgba(223,233,220,.55)', { font: 'serif', weight: 700, max: W * 0.66 }); write(g, `π/${p} · π/3 · π/2`, W * 0.96, H * 0.17, H * 0.1, INK.teal, { align: 'right' });
      [[t(L('вершины', 'vertices')), v], [t(L('рёбра', 'edges')), e], [t(L('грани', 'faces')), q]].forEach(([n, k], i) => { const cx = W * (0.13 + i * 0.21); write(g, String(k), cx, H * 0.53, H * 0.27, INK.white, { align: 'center', weight: 700 }); write(g, String(n), cx, H * 0.79, H * 0.1, INK.text, { align: 'center' }); if (i < 2) write(g, i ? '+' : '−', cx + W * 0.105, H * 0.53, H * 0.2, INK.teal, { align: 'center' }); });
      write(g, '=', W * 0.7, H * 0.53, H * 0.2, INK.teal, { align: 'center' }); write(g, String(v - e + q), W * 0.84, H * 0.55, H * 0.42, INK.amber, { align: 'center', weight: 700 });
    }, info.distance < 6);
  }
  protected onDispose(): void { this.glass.dispose(); this.bars.dispose(); this.knots.dispose(); this.wire.dispose(); this.metal.dispose(); }
}
