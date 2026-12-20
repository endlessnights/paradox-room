import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { knotCurve, Thread4 } from '../../science/four';
import { knotDeterminant, type KnotName } from '../../science/knots';
import type { V4 } from '../../science/math4';
import { Edges4, Verts4, View4 } from '../../visual/figure4';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { rayPlane } from '../../interaction/interaction';

const N = 120, LEN = 4.2, Y = 1.62, S = 0.32;
/** A knotted ring of charged thread that comes undone by itself as soon as it may use the fourth direction. */
export class Untie extends Experiment {
  private T = new Thread4(N, LEN); private view4 = new View4(); private rods = new Edges4(this.view4, N, { segments: 1, sides: 10, metal: 0.25, rough: 0.3, emissive: 0.7 }); private beads = new Verts4(this.view4, N, 12); private pts: V4[] = Array.from({ length: N }, () => [0, 0, 0, 0]); private edges = Array.from({ length: N }, (_, i) => [i, (i + 1) % N] as [number, number]);
  private body = new THREE.Group(); private screen!: Screen; private hist: [number, number][] = []; private acc = 0; private sample = 0; private free = 0; private lever!: THREE.Group; private hold: { i: number; x: number[] } | null = null; private plane = { n: new THREE.Vector3(), o: new THREE.Vector3() }; private det = 3; private rest = 0; private spin = 0; private calm = 0;
  constructor() {
    super({
      id: 'untie', wing: 'fourd', title: L('Узел, который развязался', 'The knot that came undone'), category: 'simplified', size: { w: 1.9, d: 1.1, h: 2.5 }, console: { x: 1.35, z: 0.95, rot: -0.4 }, view: { x: -0.1, z: 2.2, look: 1.4 }, spot: 0.5,
      card: {
        summary: L('Замкнутую нить с узлом нельзя распутать, не разрезав. В четырёх измерениях узлов не бывает: нити есть куда отступить, и она раскрывается в кольцо сама.', 'A closed thread with a knot in it cannot be untangled without scissors. In four dimensions there are no knots: the thread has room to step aside and opens into a ring by itself.'),
        change: L('Рычаг открывает и закрывает четвёртое направление. Выберите узел, завяжите его снова, потяните нить рукой.', 'The lever opens and closes the fourth direction. Choose a knot, tie it again, pull the thread by hand.'),
        observe: L('Цвет показывает отклонение по W: оранжевое сдвинуто в одну сторону, синее в другую. На экране синяя кривая, зазор между видимыми нитями, падает до нуля: тень проходит сквозь себя. Жёлтая, настоящий зазор, до нуля не доходит никогда.', 'Colour shows the shift along W: orange went one way, blue the other. On the screen the blue curve, the gap between the visible strands, drops to zero: the shadow passes through itself. The yellow one, the true gap, never does.'),
        math: L('Кривая S¹ в R³ бывает узлом,\nв R⁴ любая кривая распускается\nd₄² = Δx² + Δy² + Δz² + Δw²\nНить: отталкивание ~ 1/d², упругость,\nпостоянная длина, трение\nОпределитель узла: трилистник 3,\nвосьмёрка 5, кольцо 1', 'A curve S¹ can be knotted in R³,\nin R⁴ every curve comes undone\nd₄² = Δx² + Δy² + Δz² + Δw²\nThread: repulsion ~ 1/d², stiffness,\nconstant length, friction\nKnot determinant: trefoil 3,\nfigure-eight 5, plain ring 1'),
        limits: L('Нить приближена цепочкой из 120 звеньев и движется с сильным трением. Закройте W на полпути, и она может застрять в другом узле: это честный результат.', 'The thread is a chain of 120 links moving with strong friction. Close W half way and it may get stuck in a different knot: that is an honest result.'),
      },
      params: {
        knot: { type: 'enum', label: L('Узел', 'Knot'), default: 'trefoil', options: [{ value: 'trefoil', label: L('трилистник', 'trefoil') }, { value: 'eight', label: L('восьмёрка', 'figure-8') }, { value: 'cinque', label: L('пятилистник', 'cinquefoil') }, { value: 'stevedore', label: L('стивидор', 'stevedore') }, { value: 'k74', label: L('узел 7₄', 'knot 7₄') }, { value: 't34', label: L('тор (3, 4)', 'torus (3, 4)') }] },
        open: { type: 'bool', label: L('Открыть W', 'Open W'), default: true },
        charge: { type: 'number', label: L('Заряд нити', 'Charge'), min: 0.2, max: 3, default: 1, digits: 1 },
        rate: { type: 'number', label: L('Темп', 'Pace'), min: 0.2, max: 6, default: 2, digits: 1 },
        loop: { type: 'bool', label: L('По кругу', 'Repeat'), default: true },
        tie: { type: 'action', label: L('Завязать', 'Tie again') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(1.5, 0.5, 0.62, [0, 0, 0], { top: 'marbleBlack' });
    for (const s of [-1, 1]) { k.lathe('brass', [[0.07, 0.5], [0.07, 0.515], [0.03, 0.54], [0.02, 0.6], [0.02, 0.84], [0.032, 0.86], [0.02, 0.89], [0.02, 1.5], [0.034, 1.53], [0.034, 1.71], [0.02, 1.74], [0.016, 2.36], [0.03, 2.39], [0.022, 2.43], [0, 2.45]], [s * 0.7, 0, -0.16], { seg: 28 }); k.rod('brass', [s * 0.7, 1.62, -0.16], [s * 0.7, 1.62, 0], 0.008); }
    k.rod('brass', [-0.7, 2.34, -0.16], [0.7, 2.34, -0.16], 0.011); k.rod('brass', [-0.7, 0.87, -0.16], [0.7, 0.87, -0.16], 0.009); for (let i = 0; i < 29; i++) k.box('brass', 0.002, i % 7 ? 0.018 : 0.034, 0.003, [-0.62 + i * 0.0443, 2.36, -0.16], { bevel: 0 });
    screenCase(k, 0.62, 0.25, [-0.22, 0.695, 0.16], [-0.38, 0, 0], { mat: 'brassDark', depth: 0.05 }); k.box('enamelBlack', 0.2, 0.05, 0.2, [0.5, 0.525, 0.12], { bevel: 0.01 }); k.label(L('W: 4-е измерение', 'W: 4th dimension'), [0.5, 0.527, 0.2215], 0.018, {}); this.addKit(k);
    this.screen = new Screen(0.62, 0.25, 1300, 12); this.screen.mesh.position.set(-0.22, 0.695, 0.161); this.screen.mesh.rotation.x = -0.38; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const l = this.kit(); l.cyl('brass', 0.032, 0.07, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 28 }); l.rod('steel', [0, 0.02, 0], [0, 0.2, 0], 0.009); l.sphere('enamelRed', 0.026, [0, 0.215, 0], 22); this.lever = l.build('lever'); this.lever.position.set(0.5, 0.56, 0.12); this.root.add(this.lever); this.touch({ object: this.lever, radius: 0.16, cursor: 'press', hint: L('Открыть или закрыть W', 'Open or close W'), onPress: () => this.params.set('open', !this.params.bool('open')) } as never);
    this.view4.ortho.value = 1; this.view4.limit.value = 99; this.view4.scale.value = S; this.view4.mid.value.set(0xd9c08c); this.view4.sync(); this.rods.thickness.value = 0.019; this.beads.size.value = 0.019; this.beads.glow.value = 1.2;
    this.body.position.set(0, Y, 0); this.root.add(this.body); this.add(this.rods.mesh, this.body); this.add(this.beads.mesh, this.body); this.rods.mesh.castShadow = true; this.glow(0xffc080, 1.1, 3.2, [0, Y, 0.5]);
    const g = new THREE.Object3D(); g.position.set(0, Y, 0); this.root.add(g); this.touch({ object: g, radius: 0.62, cursor: 'grab', hint: L('Потянуть нить', 'Pull the thread'), reach: 3.4, onPress: (i) => this.grab(i.ray), onDrag: (i) => this.pull(i.ray), onRelease: () => { this.hold = null; }, onWheel: (s) => { this.spin += s * 0.5; } });
    this.tie();
  }
  private grab(ray: THREE.Ray): void { const r = ray.clone().applyMatrix4(this.body.matrixWorld.clone().invert()), v = new THREE.Vector3(); let b = -1, bd = 0.08; for (let i = 0; i < N; i++) { v.fromArray(this.T.p, i * 4); const d = r.distanceToPoint(v); if (d < bd) { bd = d; b = i; } } if (b < 0) { this.hold = null; return; } v.fromArray(this.T.p, b * 4); this.plane.o.copy(v); this.plane.n.copy(r.direction).normalize(); this.hold = { i: b, x: v.toArray() }; }
  private pull(ray: THREE.Ray): void { if (!this.hold) return; const r = ray.clone().applyMatrix4(this.body.matrixWorld.clone().invert()), h = rayPlane(r, this.plane.o, this.plane.n, new THREE.Vector3()); if (h) this.hold.x = h.clampLength(0, 0.9).toArray(); }
  private tie(): void { this.T.load(knotCurve(this.params.str('knot') as KnotName, 600)); this.T.free = 0; this.free = 0; this.hist = []; this.rest = 0; this.calm = 0; this.hold = null; this.det = 0; }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'knot') this.tie(); if (k === 'open') this.ctx.audio.blip(this.lever.getWorldPosition(new THREE.Vector3()), { freq: 240, dur: 0.09, gain: 0.12, noise: true } as never); }
  protected onAction(): void { this.tie(); }
  protected onReset(): void { this.spin = 0; this.body.rotation.set(0, 0, 0); this.tie(); }
  protected getState(): unknown { return { p: [...this.T.p].map((x) => +x.toFixed(5)) }; }
  protected setState(s: any): void { if (s?.p?.length === N * 4) this.T.p.set(s.p); }
  protected tick(dt: number): void {
    const want = this.params.bool('open') && this.T.time > 0 && this.calm > 2.2 ? 1 : 0; this.calm += dt; this.free += THREE.MathUtils.clamp(want - this.free, -dt * 1.5, dt * 0.8); this.T.free = this.free < 0.01 ? 0 : this.free; this.T.charge = this.num('charge');
    this.acc = Math.min(this.acc + dt * this.num('rate'), 0.11); while (this.acc > 1 / 60) { this.acc -= 1 / 60; this.T.step(1 / 60, this.hold ?? undefined); }
    this.sample -= dt; if (this.sample <= 0) { this.sample = 0.12; this.T.measure(); this.hist.push([this.T.minShadow, this.T.minD]); if (this.hist.length > 260) this.hist.shift(); }
    if (this.params.bool('loop') && this.T.roundness() > 0.985 && !this.hold) { this.rest += dt; if (this.rest > 7) this.tie(); } else this.rest = 0;
  }
  protected frame(dt: number, info: FrameInfo): void {
    const p = this.T.p; for (let i = 0; i < N; i++) for (let c = 0; c < 4; c++) this.pts[i][c] = p[i * 4 + c] / S; this.rods.set(this.pts, this.edges); this.beads.show({ points: this.pts, edges: [], spherical: false, showVertices: true });
    this.spin *= Math.exp(-dt * 1.2); this.body.rotation.y += (this.spin + (this.paused || this.hold ? 0 : 0.14)) * dt; const a = this.params.bool('open') ? -0.5 : 0.5; this.lever.rotation.x += (a - this.lever.rotation.x) * Math.min(1, dt * 9); this.screen.draw(dt, (g, W, H) => this.panel(g, W, H), info.distance < 8);
  }
  private panel(g: CanvasRenderingContext2D, W: number, H: number): void {
    const P = new Plot(g, { x: W * 0.07, y: H * 0.2, w: W * 0.6, h: H * 0.66 }, { min: 0, max: 260, ticks: 4, format: () => '' }, { min: 0, max: 0.3, ticks: 3, format: (v) => `${Math.round(v * 100)}` }); P.frame(t(L('зазор между нитями, см', 'gap between strands, cm'))); const h = this.hist; if (h.length > 1) P.clip(() => { P.line(h.length, (i) => [i, h[i][1]], INK.amber, 3); P.line(h.length, (i) => [i, h[i][0]], INK.blue, 2.5); });
    const flat = this.T.range() < 0.004; if (flat) { const c = new Float64Array(N * 3); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = this.T.p[i * 4 + k]; this.det = knotDeterminant(c).det; } const x = W * 0.72; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK.text; g.font = `600 ${H * 0.085}px ${FONTS.sans}`; g.fillText(t(L('в 4D', 'in 4D')), x, H * 0.16); g.fillText(t(L('в тени', 'in shadow')), x, H * 0.44); g.fillText(t(L('сейчас', 'now')), x, H * 0.72); g.font = `600 ${H * 0.14}px ${FONTS.mono}`; g.fillStyle = INK.amber; g.fillText(`${(this.T.minD * 100).toFixed(1)}`, x, H * 0.29); g.fillStyle = INK.blue; g.fillText(`${(this.T.minShadow * 100).toFixed(1)}`, x, H * 0.57);
    g.fillStyle = INK.teal; g.font = `700 ${H * 0.1}px ${FONTS.sans}`; g.fillText(this.T.roundness() > 0.97 ? t(L('кольцо', 'a ring')) : flat && this.det > 1 ? t(L(`узел, det ${this.det}`, `knot, det ${this.det}`)) : flat ? t(L('не узел', 'no knot')) : t(L('нить в 4D', 'loose in 4D')), x, H * 0.86);
  }
}
