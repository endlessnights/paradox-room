import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { CUBE_EDGES, CUBE_FACES, tesseractNet } from '../../science/four';
import { orthonormalize4, rotatePlane, type V4 } from '../../science/math4';
import { Edges4, Verts4, View4 } from '../../visual/figure4';
import { Walls4 } from './cells';

const COLS = [0xd8a24c, 0xc2402c, 0x2f8f7d, 0x3a6fd0, 0xb85a9a, 0x7a9a3a, 0x4a4fb8, 0xe07a2a], Q = 0.17;
/** A cube and a tesseract open into their nets at the same pace; every joint is a rigid turn. */
export class NetFold extends Experiment {
  private view4 = new View4(); private rods = new Edges4(this.view4, 96, { segments: 1, sides: 8, metal: 0.7, rough: 0.22, emissive: 0.25 }); private balls = new Verts4(this.view4, 64, 10); private walls = new Walls4(this.view4, 48); private body = new THREE.Group(); private pts: V4[] = []; private plates: THREE.Group[] = []; private box = new THREE.Group(); private a = 0; private dir = 1; private wait = 0; private push = [0, 0]; private crank!: THREE.Group; private cols = COLS.map((c) => new THREE.Color(c).multiplyScalar(0.8));
  constructor() {
    super({
      id: 'netfold', wing: 'fourd', title: L('Выкройка тессеракта', 'The pattern of a tesseract'), category: 'exact', size: { w: 2.6, d: 1.5, h: 3.2 }, console: { x: 1.7, z: 1.05, rot: -0.4 }, view: { x: -0.1, z: 2.95, look: 1.65 }, spot: 0.5,
      card: {
        summary: L('Коробку можно разрезать и разложить в крест из шести квадратов. Тессеракт раскладывается точно так же, только в крест из восьми кубов. Сложить его обратно в нашем пространстве уже не получится.', 'A box can be cut and laid out as a cross of six squares. A tesseract opens in the same way, only into a cross of eight cubes. Folding it back is not possible in our space.'),
        change: L('Крутите ручку: обе выкройки раскрываются вместе. Вращайте тессеракт в 4D, меняйте проекцию и стекло граней.', 'Turn the crank: both patterns open together. Turn the tesseract in 4D, change the projection and the glass of its walls.'),
        observe: L('Кажется, что кубы сплющиваются и растягиваются. На самом деле все восемь остаются твёрдыми и только поворачиваются вокруг общих граней, как дверцы. Искажает их взгляд сбоку из трёх измерений.', 'The cubes seem to be squashed and stretched. In fact all eight stay rigid and only swing about their common faces, like doors. It is our sideways look from three dimensions that distorts them.'),
        math: L('Дверь в 3D поворачивается вокруг ребра,\nв 4D вокруг целой грани:\n(1 + t·cos θ, y, z, −1 + t·sin θ)\nθ = 90° собран, θ = 0° развёрнут\nГраней у тессеракта 8 (кубы), общих квадратов 24\nРазных развёрток: у куба 11, у тессеракта 261', 'In 3D a door turns about an edge,\nin 4D about a whole face:\n(1 + t·cos θ, y, z, −1 + t·sin θ)\nθ = 90° closed, θ = 0° open\nA tesseract has 8 walls (cubes), 24 shared squares\nDifferent nets: 11 for a cube, 261 for a tesseract'),
        limits: L('Углы и длины точные. Показана одна развёртка из 261, та самая, что у Дали на картине «Распятие, или Гиперкубическое тело».', 'Angles and lengths are exact. One net out of 261 is shown, the one Dalí painted in “Crucifixion (Corpus Hypercubus)”.'),
      },
      params: {
        open: { type: 'number', label: L('Раскрытие', 'Opening'), min: 0, max: 1, default: 0.35, digits: 2 },
        auto: { type: 'bool', label: L('Само', 'By itself'), default: true },
        xw: { type: 'number', label: L('Вращение XW', 'Turn XW'), min: -1, max: 1, default: 0, digits: 2 },
        ortho: { type: 'bool', label: L('Паралл. вид', 'Parallel view'), default: false },
        glass: { type: 'number', label: L('Стекло', 'Glass'), min: 0, max: 1, default: 0.45, digits: 2 },
        align: { type: 'action', label: L('Выпрямить', 'Align') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(2.4, 0.72, 0.95, [0, 0, 0], { top: 'leather' }); k.lathe('brass', [[0.15, 0.72], [0.15, 0.735], [0.06, 0.755], [0.02, 0.79], [0.014, 0.9], [0.014, 1.02], [0, 1.02]], [0.42, 0, -0.05], { seg: 40 });
    k.box('brass', 0.12, 0.1, 0.1, [-0.14, 0.77, 0.36], { bevel: 0.012 }); k.label(L('раскрыть', 'open'), [-0.14, 0.77, 0.4115], 0.02, {}); for (let i = 0; i < 21; i++) k.box('brass', 0.0015, 0.0012, i % 5 ? 0.012 : 0.022, [-1.06 + i * 0.04, 0.7215, 0.42], { bevel: 0 }); this.addKit(k);
    const c = this.kit(); c.cyl('steel', 0.011, 0.08, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 18 }); c.box('brass', 0.014, 0.11, 0.022, [-0.045, 0.045, 0], { bevel: 0.004 }); c.cyl('walnutGloss', 0.014, 0.06, [-0.08, 0.09, 0], { r: [0, 0, Math.PI / 2], seg: 20, bevel: 0.004 }); this.crank = c.build('crank'); this.crank.position.set(-0.2, 0.77, 0.36); this.root.add(this.crank); this.turnable(this.crank, 0.15, L('Раскрыть', 'Open'), (d) => { this.params.set('auto', false); this.params.set('open', THREE.MathUtils.clamp(this.num('open') + d * 0.12, 0, 1)); });
    // the paper cube: six hinged plates
    const plate = (i: number) => { const p = this.kit(); p.box('brass', Q * 2 - 0.004, 0.006, Q * 2 - 0.004, [0, 0, 0], { bevel: 0.0015 }); const m = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(COLS[i]).multiplyScalar(0.6), roughness: 0.5 }); p.box(m as never, Q * 1.7, 0.0075, Q * 1.7, [0, 0.0006, 0], { bevel: 0.001 }); return p.build('plate'); };
    this.box.position.set(-0.62, 0.726, -0.06); this.root.add(this.box); this.box.add(plate(0)); for (let i = 0; i < 4; i++) { const h = new THREE.Group(), q = new THREE.Group(); h.rotation.y = (i * Math.PI) / 2; h.add(q); q.position.x = Q; const p = plate(i + 1); p.position.x = Q; q.add(p); this.box.add(h); this.plates.push(q); if (i === 1) { const top = new THREE.Group(), r = plate(5); top.position.x = Q * 2; r.position.x = Q; top.add(r); q.add(top); this.plates.push(top); } }
    this.view4.limit.value = 99; this.view4.scale.value = 0.235; this.view4.near.value.set(0xffc070); this.view4.mid.value.set(0xe8cfa0); this.view4.far.value.set(0x8ab0e8); this.rods.thickness.value = 0.0085; this.balls.size.value = 0.015; this.body.position.set(0.42, 1.72, -0.05); this.body.rotation.y = 0.5; this.root.add(this.body); this.add(this.rods.mesh, this.body); this.add(this.balls.mesh, this.body); this.add(this.walls.mesh, this.body); this.rods.mesh.castShadow = true; this.glow(0xffd0a0, 1.6, 3.4, [0.5, 1.8, 0.7]);
    const g = new THREE.Object3D(); g.position.copy(this.body.position); this.root.add(g); this.touch({ object: g, radius: 0.62, cursor: 'grab', hint: L('Повернуть', 'Turn'), reach: 3.6, onDrag: (i) => { this.body.rotation.y += i.dx * 0.008; this.body.rotation.x = THREE.MathUtils.clamp(this.body.rotation.x + i.dy * 0.006, -1.2, 1.2); }, onWheel: (s) => { this.push[0] += s * 0.5; } });
    for (let i = 0; i < 8; i++) for (const [a, b] of CUBE_EDGES) this.edges.push([i * 8 + a, i * 8 + b]); this.a = this.num('open');
  }
  private edges: [number, number][] = [];
  protected onAction(): void { this.straight(); }
  private straight(): void { const m = this.view4.matrix; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; this.push = [0, 0]; this.body.rotation.set(0, 0.5, 0); }
  protected onReset(): void { this.straight(); this.wait = 0; this.dir = 1; }
  protected tick(dt: number): void { const m = this.view4.matrix; rotatePlane(m, 0, 3, (this.num('xw') * 0.6 + this.push[0]) * dt); orthonormalize4(m); this.push[0] *= Math.exp(-dt * 1.3); if (this.params.bool('auto')) { this.wait -= dt; if (this.wait <= 0) { const o = THREE.MathUtils.clamp(this.num('open') + this.dir * dt * 0.09, 0, 1); this.params.set('open', o); if (o === 0 || o === 1) { this.dir = o ? -1 : 1; this.wait = 2.5; } } } if (!this.paused) this.body.rotation.y += dt * 0.1; }
  protected frame(dt: number, _i: FrameInfo): void {
    this.a += (this.num('open') - this.a) * Math.min(1, dt * 8); const a = THREE.MathUtils.smoothstep(this.a, 0, 1), C = tesseractNet(a), eyeW = 2.9 + 4.2 * Math.sqrt(Math.max(0, Math.sin(Math.PI * a))), mid = a * -0.85; this.pts = C.flat(); const V = this.view4; V.eye.value = eyeW; V.ortho.value += ((this.params.bool('ortho') ? 1 : 0) - V.ortho.value) * Math.min(1, dt * 4);
    for (const p of this.pts) { p[1] -= mid; } V.scale.value = THREE.MathUtils.lerp(0.205, 0.2, a); V.sync(); this.rods.set(this.pts, this.edges); this.balls.show({ points: this.pts, edges: [], spherical: false, showVertices: true }); this.walls.opacity.value = this.num('glass') * 0.6; this.walls.begin(); C.forEach((c, i) => { for (const f of CUBE_FACES) this.walls.quad(f.map((j) => c[j]), this.cols[i]); }); this.walls.end(); this.walls.mesh.visible = this.num('glass') > 0.01;
    const th = ((1 - a) * Math.PI) / 2; for (const p of this.plates) p.rotation.z = th; this.box.rotation.y += this.paused ? 0 : 0; this.crank.rotation.x = -this.a * 14;
  }
}
