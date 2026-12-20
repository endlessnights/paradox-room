import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { alignW, slice3, solid, type SOLIDS } from '../../science/four';
import { apply4, mul4, orthonormalize4, rotatePlane, type M4, type V4 } from '../../science/math4';
import { cellEdges, polytope, slice, type Polytope, type PolytopeName, type SliceFace } from '../../science/polytopes';
import { Section4 } from '../../visual/figure4';
import { Balls, Lines, Rods } from '../../visual/lines';
import { GLOW } from '../../rendering/adapt';

const PAIR: Record<PolytopeName, keyof typeof SOLIDS> = { '5': 'tetra', '8': 'cube', '16': 'octa', '24': 'rhombic', '120': 'dodeca', '600': 'icosa' };
const PAL = [0xd9822b, 0x2c8f8a, 0xb8402e, 0x3c6fc4, 0xd8bd86, 0x5b8a3c, 0x8a4f9c].map((c) => new THREE.Color(c));
const R = 0.46, R3 = 0.34, SX = -0.82, SY = 1.28, FRAMES = 9, MINI = 0.095, STEP = 0.272;

/** A solid crosses a sheet of glass, a 4D body crosses our space: the same lever moves both. */
export class Slicer extends Experiment {
  private P!: Polytope;
  private ce: [number, number][][] = [];
  private M: M4 = new Float64Array(16);
  private drift: M4 = new Float64Array(16);
  private main = new Section4(3200);
  private film = new Section4(14000);
  private body = new THREE.Group();
  private rods = new Rods(40, { metal: 0.85, rough: 0.22 });
  private balls = new Balls(24, { metal: 0.85, rough: 0.2 });
  private rim = new Lines(16, { width: 0.008 });
  private cut!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
  private sol = solid('cube');
  private tilt = new THREE.Quaternion();
  private w = -1; private dir = 1; private filmKey = ''; private sig = ''; private spin = 0;
  private cols: THREE.Color[] = [];
  private slider!: THREE.Group; private marker!: THREE.Group;

  constructor() {
    super({
      id: 'slicer', wing: 'fourd', title: L('Гость из четвёртого измерения', 'A guest from the fourth dimension'), category: 'exact', size: { w: 3, d: 1.5, h: 2.6 }, console: { x: 1.95, z: 1.1, rot: -0.4 }, view: { x: -0.05, z: 3.0, look: 1.35 }, spot: 0.6,
      card: {
        summary: L('Когда шар проходит сквозь лист бумаги, плоские жители видят точку, растущий круг и снова точку. Справа то же самое происходит с нами: через комнату проходит четырёхмерное тело.', 'When a ball passes through a sheet of paper, its flat inhabitants see a dot, a growing circle and a dot again. On the right the same happens to us: a four-dimensional body is passing through the room.'),
        change: L('Двигайте латунный ползунок, выбирайте тело и то, чем оно входит: ячейкой, гранью, ребром или вершиной.', 'Move the brass slider, choose the body and what enters first: a cell, a face, an edge or a vertex.'),
        observe: L('Тело не растёт и не меняется, меняется только место разреза. Тессеракт, вошедший вершиной, появляется тетраэдром, на полпути становится октаэдром и уходит перевёрнутым тетраэдром. Внизу весь визит в девяти кадрах.', 'The body does not grow or change, only the cut moves. A tesseract that comes in corner first appears as a tetrahedron, is an octahedron half way and leaves as an upside-down tetrahedron. Below is the whole visit in nine frames.'),
        math: L('Сечение = тело ∩ {w = c}\nКаждая ячейка режется отдельно:\nv = a + (b − a)·(c − a_w)/(b_w − a_w)\nЧисло граней среза = число\nпересечённых ячеек', 'Section = body ∩ {w = c}\nEvery cell is cut on its own:\nv = a + (b − a)·(c − a_w)/(b_w − a_w)\nNumber of faces of the cut = number\nof cells it meets'),
        limits: L('Разрезы вычислены точно. Цвет нужен лишь для того, чтобы отличать ячейки: один цвет значит одно и то же трёхмерное «лицо» тела.', 'The cuts are computed exactly. Colour only tells cells apart: the same colour means the same three-dimensional “side” of the body.'),
      },
      params: {
        form: { type: 'enum', label: L('Тело', 'Body'), default: '8', options: [{ value: '5', label: L('5-ячейник', '5-cell') }, { value: '8', label: L('тессеракт', 'tesseract') }, { value: '16', label: L('16-ячейник', '16-cell') }, { value: '24', label: L('24-ячейник', '24-cell') }, { value: '120', label: L('120-ячейник', '120-cell') }, { value: '600', label: L('600-ячейник', '600-cell') }] },
        first: { type: 'enum', label: L('Входит', 'Enters by'), default: 'vertex', options: [{ value: 'vertex', label: L('вершиной', 'vertex') }, { value: 'edge', label: L('ребром', 'edge') }, { value: 'face', label: L('гранью', 'face') }, { value: 'cell', label: L('ячейкой', 'cell') }] },
        w: { type: 'number', label: L('Положение W', 'Position W'), min: -1, max: 1, default: -0.35, digits: 2 },
        auto: { type: 'bool', label: L('Само', 'By itself'), default: true },
        tumble: { type: 'number', label: L('Кувырок 4D', '4D tumble'), min: 0, max: 1, default: 0, digits: 2 },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.cabinet(2.8, 0.78, 0.9, [0, 0, 0], { top: 'marbleBlack' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.lathe('brass', [[0.022, 0.78], [0.022, 0.8], [0.008, 0.82], [0.008, SY - 0.03], [0.014, SY - 0.02], [0.014, SY + 0.02], [0, SY + 0.03]], [SX + sx * 0.4, 0, -0.06 + sz * 0.3], { seg: 18 });
    for (const s of [-1, 1]) { k.box('brass', 0.82, 0.012, 0.01, [SX, SY, -0.06 + s * 0.312], { bevel: 0.002 }); k.box('brass', 0.01, 0.012, 0.62, [SX + s * 0.412, SY, -0.06], { bevel: 0.002 }); }
    k.lathe('brass', [[0.2, 0.78], [0.2, 0.795], [0.1, 0.815], [0.03, 0.85], [0.02, 0.88], [0, 0.89]], [0.5, 0, -0.06], { seg: 44 });
    k.torus('brass', 0.5, 0.009, [0.5, 1.46, -0.06], { r: [Math.PI / 2, 0, 0], seg: 110 }); k.rod('brass', [0.5, 0.86, -0.06], [0.5, 0.965, -0.06], 0.01);
    k.box('enamelBlack', 2.5, 0.03, 0.05, [0, 0.8, 0.385], { bevel: 0.006 }); k.rod('steel', [-1.2, 0.83, 0.385], [1.2, 0.83, 0.385], 0.008);
    for (const s of [-1, 1]) k.box('brass', 0.03, 0.05, 0.05, [s * 1.21, 0.82, 0.385], { bevel: 0.006 });
    for (let i = 0; i <= 40; i++) k.box('brass', 0.0016, 0.0015, i % 10 ? 0.012 : 0.022, [-1.1 + i * 0.055, 0.8158, 0.4], { bevel: 0 });
    k.box('walnutGloss', 2.5, 0.3, 0.03, [0, 0.5, 0.462], { bevel: 0.008 });
    for (let i = 0; i < FRAMES; i++) {
      const x = (i - 4) * STEP; k.box('enamelBlack', 0.25, 0.25, 0.01, [x, 0.5, 0.476], { bevel: 0.003 });
      for (const s of [-1, 1]) { k.box('brass', 0.258, 0.004, 0.012, [x, 0.5 + s * 0.127, 0.482], { bevel: 0 }); k.box('brass', 0.004, 0.258, 0.012, [x + s * 0.127, 0.5, 0.482], { bevel: 0 }); }
    }
    this.addKit(k);
    const s = this.kit(); s.box('brass', 0.05, 0.05, 0.05, [0, 0, 0], { bevel: 0.008 }); s.cyl('walnutGloss', 0.02, 0.05, [0, 0.05, 0], { seg: 24, bevel: 0.006 }); s.box('brass', 0.004, 0.006, 0.05, [0, -0.02, 0.03], { bevel: 0 });
    this.slider = s.build('slider'); this.slider.position.set(0, 0.83, 0.385); this.root.add(this.slider);
    this.handle(this.slider, 'x', 0.12, L('Сдвинуть срез', 'Move the cut'), (p) => { this.params.set('auto', false); this.params.set('w', THREE.MathUtils.clamp(p.x / 1.1, -1, 1)); }, { onWheel: (n) => { this.params.set('auto', false); this.params.set('w', THREE.MathUtils.clamp(this.num('w') + n * 0.02, -1, 1)); } });
    const m = this.kit(), lit = this.ctx.lib.glow(0xffb050, 1.6); for (const q of [-1, 1]) { m.box(lit, 0.262, 0.005, 0.006, [0, q * 0.131, 0], { bevel: 0 }); m.box(lit, 0.005, 0.262, 0.006, [q * 0.131, 0, 0], { bevel: 0 }); }
    this.marker = m.build('marker'); this.marker.position.set(0, 0.5, 0.49); this.root.add(this.marker);
    this.body.position.set(0.5, 1.46, -0.06); this.root.add(this.body); this.add(this.main.mesh, this.body); this.add(this.main.rim, this.body); this.main.mesh.castShadow = true;
    const f = new THREE.Group(); f.position.set(0, 0.5, 0.5); f.scale.z = 0.55; this.root.add(f); this.add(this.film.mesh, f); this.add(this.film.rim, f);
    for (const o of [this.rods.mesh, this.balls.mesh, this.rim.mesh]) { o.position.set(SX, SY, -0.06); this.add(o); }
    const pane = new THREE.MeshPhysicalNodeMaterial({ color: 0x0c1a1e, roughness: 0.08, transparent: true, opacity: 0.32, depthWrite: false }), sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.62).rotateX(-Math.PI / 2), pane); pane.side = THREE.DoubleSide; sheet.position.set(SX, SY, -0.06); sheet.renderOrder = 4; this.add(sheet);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 40), 3).setUsage(THREE.DynamicDrawUsage));
    const cm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }); cm.colorNode = TSL.color(0xff9a30).mul(GLOW).mul(1.1); cm.opacityNode = TSL.float(0.75);
    this.cut = new THREE.Mesh(g, cm); this.cut.position.set(SX, SY, -0.06); this.cut.frustumCulled = false; this.cut.renderOrder = 5; this.add(this.cut); this.glow(0xffc890, 1.6, 3, [0.5, 1.5, 0.7]);
    const h = new THREE.Object3D(); h.position.copy(this.body.position); this.root.add(h); this.turnable(h, 0.48, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.body.rotation.y += a; });
    this.still(); this.choose();
  }
  private still(): void { this.drift.fill(0); this.drift[0] = this.drift[5] = this.drift[10] = this.drift[15] = 1; }
  private choose(): void {
    const name = this.params.str('form') as PolytopeName, first = this.params.str('first'); this.P = polytope(name); this.ce = cellEdges(this.P);
    const V = this.P.vertices, mean = (ids: number[]): V4 => { const c: V4 = [0, 0, 0, 0]; for (const i of ids) for (let k = 0; k < 4; k++) c[k] += V[i][k] / ids.length; return c; };
    const d = first === 'vertex' ? V[0] : first === 'edge' ? mean(this.P.edges[0]) : first === 'face' ? mean(this.P.faces[0]) : mean(this.P.cells[0]);
    this.M = alignW([-d[0], -d[1], -d[2], -d[3]]); this.filmKey = ''; this.sig = '';
    this.cols = this.P.cells.map((_, i) => PAL[(i * 3 + Math.floor(i / 7)) % PAL.length]);
    // the three-dimensional relative enters the glass in the same way
    this.sol = solid(PAIR[name]); const { v, e } = this.sol, vec = (i: number) => new THREE.Vector3().fromArray(v[i]), t = new THREE.Vector3();
    if (first === 'vertex') t.copy(vec(0)); else if (first === 'edge') t.copy(vec(e[0][0])).add(vec(e[0][1]));
    else {
      const A = vec(0), adj = e.filter((q) => q.includes(0)).map((q) => (q[0] === 0 ? q[1] : q[0]));
      for (const i of adj) for (const j of adj) if (i < j) { const n = vec(i).sub(A).cross(vec(j).sub(A)).normalize(); if (n.dot(A) < 0) n.negate(); if (v.every((_, q) => n.dot(vec(q)) <= n.dot(A) + 1e-6)) t.copy(n); }
    }
    this.tilt.setFromUnitVectors(t.normalize(), new THREE.Vector3(0, -1, 0));
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'form' || key === 'first') { this.choose(); this.still(); } }
  protected onReset(): void { this.still(); this.spin = 0; this.dir = 1; this.body.rotation.y = 0; this.choose(); }
  protected tick(dt: number): void {
    if (this.params.bool('auto')) { const w = this.num('w') + this.dir * dt * 0.16; if (Math.abs(w) >= 1) this.dir = -Math.sign(w); this.params.set('w', THREE.MathUtils.clamp(w, -1, 1)); }
    const t = this.num('tumble') * dt * 0.5; if (t) { rotatePlane(this.drift, 0, 3, t); rotatePlane(this.drift, 1, 3, t * 0.62); rotatePlane(this.drift, 0, 2, t * 0.4); orthonormalize4(this.drift); }
    this.spin *= Math.exp(-dt * 1.4); this.body.rotation.y += (this.spin * 0.5 + 0.16) * dt;
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.w += (this.num('w') - this.w) * Math.min(1, dt * 12); this.slider.position.x = this.num('w') * 1.1; this.marker.position.x = THREE.MathUtils.clamp(this.w, -1, 1) * 4 * STEP;
    const tum = this.num('tumble') > 0 && !this.paused, sig = this.w.toFixed(4); if (sig === this.sig && !tum) return; this.sig = sig;
    const M = mul4(this.drift, this.M), V = this.P.vertices.map((p) => apply4(M, p)), m = Math.max(...V.map((p) => Math.abs(p[3]))) * 1.001; this.main.update(slice(V, this.ce, this.w * m), R, (c) => this.cols[c]);
    const key = tum ? `${Math.floor(this.time * (info.distance < 5 ? 8 : 2))}` : 'still';
    if (key !== this.filmKey) {
      this.filmKey = key; const F: SliceFace[] = [];
      for (let i = 0; i < FRAMES; i++) for (const f of slice(V, this.ce, ((i - 4) / 4) * m * 0.985)) F.push({ cell: f.cell, points: f.points.map((p) => [p[0] + ((i - 4) * STEP) / MINI, p[1], p[2]]) });
      this.film.update(F, MINI, (c) => this.cols[c]);
    }
    // the same cut one dimension lower
    const q = new THREE.Vector3(), v = this.sol.v.map((p) => q.fromArray(p).applyQuaternion(this.tilt).toArray()), ext = Math.max(...v.map((p) => Math.abs(p[1]))) * 1.001, h = this.w * ext, c = new THREE.Color(0xc8923c);
    v.forEach((p, i) => { this.balls.set(i, p[0] * R3, (p[1] - h) * R3, p[2] * R3, 0.0145); this.balls.color(i, c); }); this.balls.count = v.length; this.balls.flush();
    this.sol.e.forEach(([i, j], n) => { this.rods.set(n, v[i][0] * R3, (v[i][1] - h) * R3, v[i][2] * R3, v[j][0] * R3, (v[j][1] - h) * R3, v[j][2] * R3, 0.0075); this.rods.color(n, c); }); this.rods.count = this.sol.e.length; this.rods.flush();
    const p = slice3(v, this.sol.e, h), a = this.cut.geometry.attributes.position as THREE.BufferAttribute; let n = 0;
    for (let i = 1; i + 1 < p.length; i++) for (const s of [p[0], p[i], p[i + 1]]) a.setXYZ(n++, s[0] * R3, 0.006, s[1] * R3);
    a.needsUpdate = true; this.cut.geometry.setDrawRange(0, n); this.cut.visible = n > 0;
    this.rim.begin(); this.rim.color(0xffd9a0); if (p.length > 2) this.rim.poly(p.map((s) => [s[0] * R3, 0.007, s[1] * R3]), true); this.rim.end();
  }
}
