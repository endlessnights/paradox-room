import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import type { Interactable } from '../../interaction/interaction';
import { boxExtent, mandelbox, type BoxFolds } from '../../science/fractalSolids';
import { WHEEL_PARAM, Wheel } from './common';
import { Flight, FractalSolid, hall } from './solid';

const { uniform, vec3, vec4, float, int, Loop, length, min, abs, mix, smoothstep, select, dot } = TSL;
const H = 0.5, CY = 1.33;

/** Tom Lowe's box in a steel cage on a turntable. */
export class Mandelbox extends Experiment {
  private solid!: FractalSolid; private body = new THREE.Group(); private scale = uniform(2); private minR = uniform(0.5); private fold = uniform(1); private it = uniform(10, 'int'); private wheel = new Wheel('ember'); private flight!: Flight; private ext = 6; private s = 2; private shown = ''; private cut = 1.1; private swing = 0; private hands: Interactable[] = []; private plate!: THREE.Group;

  constructor() {
    super({
      id: 'mandelbox', wing: 'fractals', title: L('Ящик Мандельброта', 'The Mandelbox'), category: 'exact', size: { w: 1.5, d: 1.5, h: 2.0 }, console: { x: 1.25, z: 0.85, rot: -0.4 }, view: { x: -0.1, z: 2.0, look: 1.24 }, spot: 0.8, sound: { kind: 'hum', gain: 0.2, pitch: 0.7 },
      card: {
        summary: L('Город в ящике, построенный складыванием. Пространство сгибают, как лист бумаги, по стенкам куба, выворачивают около центра и растягивают, и так раз за разом.', 'A city in a box, built by folding. Space is folded like paper along the walls of a cube, turned inside out near the centre and stretched, over and over again.'),
        change: L('Меняйте масштаб, сгиб и радиус выворачивания, крутите клетку рукой, тяните латунную ручку разреза. Клавиша V: полёт внутрь, мышь и клавиши ходьбы.', 'Change the scale, the fold and the turning radius, spin the cage by hand, pull the brass handle of the cut. V: fly inside with the mouse and the walking keys.'),
        observe: L('Одно правило даёт в разных местах залы, трубы, кружева и башни: каждое место похоже на множество Жюлиа для своей точки. При отрицательном масштабе город превращается в паутину.', 'One rule makes halls, pipes, lace and towers in different places: every spot resembles the Julia set of its own point. At a negative scale the city becomes a web.'),
        math: L('новое v = s·шар(куб(v)) + c\nкуб: |x| > f, тогда x′ = ±2f − x\nшар: r < m, тогда v/m²\n     r < 1, тогда v/r²\nд. до стены ≈ |v| / |v′|\nТом Лоу, 2010', 'next v = s·ball(box(v)) + c\nbox: |x| > f, then x′ = ±2f − x\nball: r < m, then v/m²\n      r < 1, then v/r²\nway to the wall ≈ |v| / |v′|\nTom Lowe, 2010'),
        limits: L('Деталей бесконечно много, а у 32-битных чисел видеокарты только 7 верных цифр. Примерно в сорока тысячных размера ящика соседние лучи уже не отличить, поэтому полёт останавливается раньше, чем стены рассыплются. Число сгибов конечно, самые тонкие щели сглажены. Между масштабами −1.3 и 1.6 фигура расплывается, эти значения пропущены. Цвета условны.', 'The detail is endless, but the 32-bit numbers of the graphics chip have only 7 correct digits. At about one forty-thousandth of the box neighbouring rays can no longer be told apart, so the flight stops before the walls crumble. The number of folds is finite and the finest cracks are smoothed. Between the scales −1.3 and 1.6 the figure dissolves, so those values are skipped. The colours are free.'),
      },
      params: {
        scale: { type: 'number', label: L('Масштаб s', 'Scale s'), min: -3, max: 3, default: 2.6, digits: 2 },
        fold: { type: 'number', label: L('Сгиб f', 'Fold f'), min: 0.6, max: 1.4, default: 1, digits: 2 },
        inner: { type: 'number', label: L('Радиус m', 'Radius m'), min: 0.05, max: 0.95, default: 0.5, digits: 2 },
        iter: { type: 'number', label: L('Сгибания', 'Foldings'), min: 1, max: 16, default: 10, step: 1, digits: 0 },
        cut: { type: 'number', label: L('Разрез', 'Cut'), min: 0, max: 1, default: 1, digits: 2 },
        spin: { type: 'number', label: L('Вращение', 'Rotation'), min: -0.6, max: 0.6, default: 0.08, unit: L('рад/с', 'rad/s'), digits: 2 },
        colours: WHEEL_PARAM('ember'),
        fly: { type: 'number', label: L('Ход полёта', 'Flight speed'), min: 0.2, max: 3, default: 1, unit: '×', digits: 1 },
      },
    });
  }
  private get folds(): BoxFolds { return { scale: this.s, min: this.num('inner'), fixed: 1, fold: this.num('fold') }; }
  private map(p: N): N {
    const z = p.toVar(), dr = float(1).toVar(), trap = vec3(1e3, 1e3, 1e3).toVar(), f = this.fold, m2 = this.minR.mul(this.minR), a = abs(this.scale);
    Loop({ start: int(0), end: this.it, type: 'int', condition: '<', name: 'k' }, () => {
      z.assign(z.clamp(f.negate(), f).mul(2).sub(z)); const r = dot(z, z).toVar(), k = select(r.lessThan(m2), float(1).div(m2), select(r.lessThan(1), float(1).div(r.max(1e-9)), float(1))).toVar();
      trap.assign(min(trap, vec3(r, abs(z.x).add(abs(z.y)), abs(z.z)))); z.assign(z.mul(k).mul(this.scale).add(p)); dr.assign(dr.mul(k).mul(a).add(1));
    });
    return vec4(length(z).div(dr), trap);
  }
  protected build(): void {
    const k = this.kit(), b = this.kit();
    // blackened steel base, stepped three times by the same ratio
    k.block('marbleBlack', 0.96, 0.09, 0.96, [0, 0, 0], { bevel: 0.012 }); k.block('iron', 0.62, 0.05, 0.62, [0, 0.09, 0], { bevel: 0.008 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) { k.block('steelDark', 0.075, 0.5, 0.075, [x * 0.2, 0.14, z * 0.2], { bevel: 0.008 }); k.block('brass', 0.09, 0.014, 0.09, [x * 0.2, 0.14, z * 0.2], { bevel: 0.004 }); k.block('brass', 0.09, 0.014, 0.09, [x * 0.2, 0.626, z * 0.2], { bevel: 0.004 }); k.hexBolt([x * 0.275, 0.14, z * 0.275], [0, 0, 0], 0.014); }
    k.block('iron', 0.62, 0.045, 0.62, [0, 0.64, 0], { bevel: 0.008 }); k.lathe('brass', [[0, 0.685], [0.28, 0.685], [0.3, 0.695], [0.3, 0.712], [0.28, 0.722], [0, 0.722]], [0, 0, 0], { seg: 96 }); for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; k.box('brassDark', 0.008, 0.02, 0.004, [Math.cos(a) * 0.301, 0.7035, Math.sin(a) * 0.301], { bevel: 0, r: [0, -a, 0] }); }
    k.label(L('СЛОЖИ, ВЫВЕРНИ, РАСТЯНИ', 'FOLD, INVERT, STRETCH'), [0, 0.045, 0.4815], 0.026, { font: 'serif', weight: 700 }); k.collider('box', [0, 0.36, 0], [0.96, 0.72, 0.96]); k.collider('cylinder', [0, CY, 0], [0.62, 1.1, 0.62]); this.addKit(k); this.contact(0, 0, 0.96, 0.96);
    // the cage turns together with the figure
    const E = H + 0.035; for (const x of [-1, 1]) for (const z of [-1, 1]) { b.box('steelDark', 0.02, 2 * E, 0.02, [x * E, 0, z * E], { bevel: 0.003 }); for (const y of [-1, 1]) { b.box('brass', 0.036, 0.036, 0.036, [x * E, y * E, z * E], { bevel: 0.005 }); b.screw([x * E, y * (E + 0.018), z * E], y > 0 ? [0, 0, 0] : [Math.PI, 0, 0], 0.007, 'steel'); } }
    for (const y of [-1, 1]) for (const s of [-1, 1]) { b.box('steelDark', 2 * E, 0.02, 0.02, [0, y * E, s * E], { bevel: 0.003 }); b.box('steelDark', 0.02, 0.02, 2 * E, [s * E, y * E, 0], { bevel: 0.003 }); }
    for (const s of [-1, 1]) { b.box('steelDark', 2 * E, 0.012, 0.03, [0, -E, s * 0.16], { bevel: 0.003 }); b.box('steelDark', 0.03, 0.012, 2 * E, [s * 0.16, -E - 0.004, 0], { bevel: 0.003 }); } for (const s of [-1, 1]) b.rod('brass', [s * 0.055, E + 0.004, -E], [s * 0.055, E + 0.004, E], 0.005, 12); b.cyl('brass', 0.07, 0.05, [0, -E - 0.05, 0], { seg: 40, bevel: 0.004 });
    this.body.position.set(0, CY, 0); this.body.rotation.y = 0.5; this.body.add(b.build('cage')); this.root.add(this.body);
    const W = this.wheel;
    this.solid = new FractalSolid({ box: [H * 1.015, H * 1.015, H * 1.015], unit: H / 6, map: (p) => this.map(p), relax: 1.1, ao: 0.4
, gloss: 0.5, albedo: (h) => {
      const t = h.trap.x.sqrt(), skin = mix(W.at(t.mul(0.42).add(0.12)), W.at(h.trap.y.mul(0.3).add(0.55)), smoothstep(0.1, 1.2, h.trap.z).mul(0.6)).mul(1.15).add(0.012); return mix(skin, skin.mul(vec3(1.25, 0.95, 0.7)).add(vec3(0.05, 0.025, 0.008)), h.cut); } });
    this.body.add(this.solid.mesh);
    const grip = new THREE.Object3D(); grip.position.y = CY; this.root.add(grip); this.hands.push(this.turnable(grip, 0.6, L('Повернуть клетку', 'Turn the cage'), (a) => { this.body.rotation.y += a * 0.6; this.swing = a * 8; }, { reach: 3.2 }));
    this.plate = new THREE.Group(); const q = this.kit(); q.box('brass', 0.12, 0.016, 0.016, [0, 0, 0], { bevel: 0.004 }); q.box('brass', 0.016, 0.05, 0.04, [-0.055, 0, 0.02], { bevel: 0.004 }); q.box('brass', 0.016, 0.05, 0.04, [0.055, 0, 0.02], { bevel: 0.004 }); q.knob('brassDark', 0.018, 0.04, [0, 0, 0.008], [Math.PI / 2, 0, 0]); this.plate.add(q.build('cut')); this.body.add(this.plate);
    // the cut runs along the diagonal of the cage
    this.hands.push(this.handle(this.plate, 'xz', 0.1, L('Сдвинуть разрез', 'Move the cut'), (p) => { const a = this.body.rotation.y, z = p.x * Math.sin(a) + p.z * Math.cos(a); this.params.set('cut', THREE.MathUtils.clamp(z / (2 * H) + 0.5, 0, 1)); }, { onWheel: (n, f) => this.params.set('cut', this.num('cut') + n * (f ? 0.004 : 0.025)) }));
    const m = new THREE.Matrix4(), u = new THREE.Vector3();
    this.flight = new Flight(this.ctx, this.root, { matrix: () => m.copy(this.body.matrixWorld).scale(u.setScalar(this.solid.unit.value)), distance: (p) => mandelbox([p.x, p.y, p.z], this.folds, 14), start: () => hall((p) => mandelbox([p.x, p.y, p.z], this.folds, 14), this.ext * 0.86),
      min: 0.0003, bound: 13, span: 12, speed: () => this.num('fly') * 1.1, cruise: (p, dt, free) => { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.ctx.camera.quaternion).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.body.rotation.y); if (free > this.ext * 0.02) p.addScaledVector(d, Math.min(free, this.ext * 0.1) * 0.22 * dt * this.num('fly')); } });
    this.insideView = { label: L('Полёт внутри ящика', 'Flight inside the box'), fov: 80, update: (cam, dt) => this.flight.update(cam, dt) };
    this.s = this.goal(); this.apply();
  }
  private goal(): number { const s = this.num('scale'); return s >= 0 ? Math.max(1.6, s) : Math.min(-1.3, s); }
  private apply(): void {
    this.it.value = this.num('iter'); this.wheel.set(this.params.str('colours')); this.fold.value = this.num('fold'); this.minR.value = this.num('inner'); this.scale.value = this.s;
    const key = `${this.s.toFixed(3)},${this.num('fold')},${this.num('inner')}`; if (key !== this.shown) { this.shown = key; const e = boxExtent(this.folds); if (Number.isFinite(e) && e > 0.3) this.ext = e; this.solid.unit.value = (H * 0.985) / this.ext; }
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'scale') { const g = this.goal(); if (g * this.s < 0) this.s = g; } this.apply(); }
  protected onReset(): void { this.swing = 0; this.body.rotation.y = 0.5; this.s = this.goal(); this.apply(); }
  protected getState(): unknown { return { a: +this.body.rotation.y.toFixed(3) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.a)) this.body.rotation.y = s.a; }
  protected tick(dt: number): void { this.swing *= Math.exp(-dt * 2); if (!this.flight.on) this.body.rotation.y += dt * (this.num('spin') + this.swing); }
  protected frame(dt: number, info: FrameInfo): void {
    const inside = this.flight.settle(), g = this.goal(); for (const h of this.hands) h.enabled = !inside; if (Math.abs(g - this.s) > 1e-3) { this.s += (g - this.s) * Math.min(1, dt * 5); if (Math.abs(g - this.s) < 2e-3) this.s = g; this.apply(); }
    this.cut += (this.num('cut') - this.cut) * Math.min(1, dt * 9); const z = (this.cut * 2 - 1) * H; (this.solid.plane.value as THREE.Vector4).set(0, 0, 1, inside || this.cut > 0.995 ? 1e3 : z / this.solid.unit.value); this.plate.position.set(0, H + 0.035 + 0.018, (this.num('cut') * 2 - 1) * H);
    this.solid.lamp.value = inside ? 1 : 0; this.solid.reach.value += (Math.min(this.ext * 0.5, this.flight.free * 30 + 0.004) - this.solid.reach.value) * Math.min(1, dt * 2);
 this.solid.budget(this.ctx.quality.raySteps, info.distance, 90, inside);
  }
  protected onDispose(): void { this.solid.dispose(); this.wheel.dispose(); this.flight.dispose(); }
}
