import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { bulb } from '../../science/fractalSolids';
import type { Interactable } from '../../interaction/interaction';
import { WHEEL_PARAM
, Wheel } from './common';
import { Flight, FractalSolid } from './solid';

const { uniform, vec3, vec4, float, int, If, Loop, Break, length, acos, atan, sin, cos, log, min, abs, mix, smoothstep, select } = TSL;
const U = 0.49, CY = 1.4, R = 0.63, MER = 0.72, HOR = 0.78, HY = 1.02;

/** The Mandelbulb in the mounting of a library globe. */
export class Mandelbulb extends Experiment {
  private solid!: FractalSolid; private body = new THREE.Group(); private power = uniform(8); private wheel = new Wheel('night'); private flight!: Flight; private phase = 0; private p = 8; private cut = 1.3; private pointer!: THREE.Group; private swing = 0; private hands: Interactable[] = [];

  constructor() {
    super({
      id: 'mandelbulb', wing: 'fractals', title: L('Мандельбульба', 'The Mandelbulb'), category: 'exact', size: { w: 1.8, d: 1.8, h: 2.25 }, console: { x: 1.3, z: 1.0, rot: -0.4 }, view: { x: -0.1, z: 2.2, look: 1.34 }, spot: 0.9, sound: { kind: 'deep', gain: 0.25, pitch: 1.2 },
      card: {
        summary: L('Планета, целиком заданная одной строчкой формулы. Каждая точка пространства много раз возводится в степень, и поверхность проходит там, где «остаются» граничит с «улетают».', 'A planet given entirely by one line of a formula. Every point of space is raised to a power again and again, and the surface lies where the points that stay meet the points that fly away.'),
        change: L('Крутите глобус рукой. Меняйте степень и число повторений. Латунная стрелка на меридиане ведёт разрез. Клавиша V превращает вас в пылинку над поверхностью: летите мышью и клавишами ходьбы.', 'Turn the globe by hand. Change the power and the number of repeats. The brass pointer on the meridian moves the cut. V turns you into a speck of dust above the surface: fly with the mouse and the walking keys.'),
        observe: L('При степени 2 это гладкая картофелина, при степени 8 распускаются ряды «брокколи»: на каждом бутоне сидит кольцо бутонов поменьше. На разрезе видно, что внутри фигура сплошная, а узор живёт только у кожи.', 'At power 2 it is a smooth potato; at power 8 rows of “broccoli” open, every bud wearing a ring of smaller buds. The cut shows that the inside is solid and the pattern lives only near the skin.'),
        math: L('новое v = vⁿ + c\nvⁿ = rⁿ·(sin nθ·cos nφ, cos nθ,\n        sin nθ·sin nφ)\nРасстояние до поверхности:\nd ≈ ½·r·ln r / |v′|\nУайт и Ниландер, 2009', 'next v = vⁿ + c\nvⁿ = rⁿ·(sin nθ·cos nφ, cos nθ,\n        sin nθ·sin nφ)\nDistance to the surface:\nd ≈ ½·r·ln r / |v′|\nWhite and Nylander, 2009'),
        limits: L('В пространстве нет настоящего умножения, как у комплексных чисел, поэтому формула придумана людьми, а не продолжает множество Мандельброта единственным образом. Цвета условны. Видеокарта считает с 7 верными цифрами: ближе одной десятитысячной размера картинка рассыпалась бы, там полёт останавливается.', 'Space has no true multiplication like that of complex numbers, so the formula was invented by people and is not the only possible heir of the Mandelbrot set. The colours are free. The graphics chip works with 7 correct digits: nearer than about a ten-thousandth of the size the picture would crumble, and there the flight stops.'),
      },
      params: {
        power: { type: 'number', label: L('Степень n', 'Power n'), min: 2, max: 16, default: 8, digits: 1 },
        breath: { type: 'number', label: L('Дыхание', 'Breathing'), min: 0, max: 3, default: 0.5, digits: 2 },
        iter: { type: 'number', label: L('Повторения', 'Repeats'), min: 1, max: 14, default: 7, step: 1, digits: 0 },
        cut: { type: 'number', label: L('Разрез', 'Cut'), min: -1, max: 1, default: 1, digits: 2 },
        tilt: { type: 'number', label: L('Наклон среза', 'Cut tilt'), min: 0, max: 90, default: 90, unit: '°', digits: 0 },
        spin: { type: 'number', label: L('Вращение', 'Rotation'), min: -0.6, max: 0.6, default: 0.06, unit: L('рад/с', 'rad/s'), digits: 2 },
        colours: WHEEL_PARAM('night'),
        fly: { type: 'number', label: L('Ход полёта', 'Flight speed'), min: 0.2, max: 3, default: 1, unit: '×', digits: 1 },
      },
    });
  }
  private map(p: N): N {
    const z = p.toVar(), dr = float(1).toVar(), r = length(z).toVar(), trap = vec3(10, 10, 10).toVar(), n = this.power;
    Loop({ start: int(0), end: this.it, type: 'int', condition: '<', name: 'k' }, () => {
      r.assign(length(z)); If(r.greaterThan(4), () => { Break(); });
      const th = acos(z.y.div(r.max(1e-6)).clamp(-1, 1)).mul(n), ph = atan(z.z, z.x).mul(n), k = r.max(1e-6).pow(n.sub(1)).toVar(), s = sin(th).toVar(); dr.assign(k.mul(n).mul(dr).add(1)); k.mulAssign(r);
      z.assign(vec3(s.mul(cos(ph)), cos(th), s.mul(sin(ph))).mul(k).add(p)); trap.assign(min(trap, vec3(TSL.dot(z, z), abs(z.y), abs(z.x))));
    });
    r.assign(length(z)); const far = length(p).toVar(), d = select(r.lessThanEqual(1), float(0), log(r.max(1)).mul(r).mul(0.5).div(dr)); return vec4(select(far.greaterThan(1.6), far.sub(1.3), d), trap);
  }
  private it = uniform(7, 'int');

  protected build(): void {
    const k = this.kit();
    // three turned legs, a stretcher and the horizon ring of a floor globe
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a), g = k.at(c * HOR, 0, s * HOR);
      g.lathe('walnutGloss', [[0.02, 0.05], [0.034, 0.07], [0.042, 0.1], [0.026, 0.14], [0.024, 0.2], [0.034, 0.26], [0.034, 0.3], [0.022, 0.34], [0.026, 0.45], [0.036, 0.58], [0.026, 0.7], [0.04, 0.76], [0.04, 0.82], [0.028, 0.86], [0.034, 0.9], [0.034, HY]], [0, 0, 0], { seg: 28 });
      g.lathe('brass', [[0, 0], [0.03, 0.004], [0.034, 0.02], [0.026, 0.045], [0.02, 0.055]], [0, 0, 0], { seg: 24 }); g.torus('brass', 0.036, 0.004, [0, 0.28, 0], { seg: 24, sides: 6 }); g.torus('brass', 0.041, 0.004, [0, 0.79, 0], { seg: 24, sides: 6 });
      k.tube('walnutGloss', [[c * HOR * 0.98, 0.28, s * HOR * 0.98], [c * 0.42, 0.235, s * 0.42], [c * 0.14, 0.27, s * 0.14]], 0.018, { smooth: 14, sides: 10 });
    }
    k.lathe('brass', [[0, 0.2], [0.07, 0.2], [0.15, 0.235], [0.16, 0.26], [0.15, 0.285], [0.06, 0.3], [0.035, 0.34], [0.028, 0.46], [0.05, 0.5], [0.05, 0.56], [0.03, 0.585], [0.02, CY - MER - 0.01]], [0, 0, 0], { seg: 48 });
    k.lathe('walnutGloss', [[HOR - 0.055, HY], [HOR + 0.055, HY], [HOR + 0.07, HY + 0.01], [HOR + 0.07, HY + 0.03], [HOR + 0.05, HY + 0.042], [HOR - 0.05, HY + 0.042], [HOR - 0.055, HY + 0.03], [HOR - 0.055, HY]], [0, 0, 0], { seg: 140 }); k.lathe(this.ctx.lib.solid(0x4a3a26, 0.6), [[HOR + 0.04, HY + 0.0425], [HOR - 0.035, HY + 0.0425]], [0, 0, 0], { seg: 140 }); k.torus('brass', HOR + 0.045, 0.004, [0, HY + 0.043, 0], { seg: 140, sides: 6 }); k.torus('brass', HOR - 0.046, 0.004, [0, HY + 0.043, 0], { seg: 140, sides: 6 });
    for (let i = 0; i < 180; i++) { const a = (i / 180) * Math.PI * 2, l = i % 15 ? (i % 5 ? 0.012 : 0.02) : 0.034; k.box('iron', l, 0.0005, i % 15 ? 0.0012 : 0.0022, [Math.cos(a) * (HOR + 0.036 - l / 2), HY + 0.0432, Math.sin(a) * (HOR + 0.036 - l / 2)], { bevel: 0, r: [0, -a, 0] }); }
    // meridian ring in the plane facing the visitor
    k.lathe('brass', [[MER - 0.012, -0.011], [MER + 0.018, -0.011], [MER + 0.02, 0], [MER + 0.018, 0.011], [MER - 0.012, 0.011], [MER - 0.012, -0.011]], [0, CY, 0], { r: [Math.PI / 2, 0, 0], seg: 160 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, l = i % 6 ? 0.01 : 0.02; k.box('steelDark', l, i % 6 ? 0.0014 : 0.0026, 0.001, [Math.cos(a) * (MER + 0.016 - l / 2), CY + Math.sin(a) * (MER + 0.016 - l / 2), 0.0115], { bevel: 0, r: [0, 0, a] }); }
    for (const s of [-1, 1]) { k.cyl('brassDark', 0.014, 0.06, [0, CY + s * (MER - 0.03), 0], { seg: 20 }); k.lathe('brass', [[0.02, 0], [0.028, 0.01], [0.02, 0.03], [0.012, 0.045], [0.016, 0.06], [0, 0.075]], [0, CY + s * (MER + 0.016), 0], { seg: 24, r: s < 0 ? [Math.PI, 0, 0] : [0, 0, 0] }); }
    k.label(L('Z = Zⁿ + C', 'Z = Zⁿ + C'), [0, 0.53, 0.0525], 0.026, { font: 'serif', weight: 700 });
    k.collider('cylinder', [0, 0.95, 0], [HOR + 0.05, 1.9, HOR + 0.05]); this.addKit(k);
    this.contact(0, 0, 1.5, 1.5, true);
    this.body.position.set(0, CY, 0); this.root.add(this.body);
    const W = this.wheel;
    this.solid = new FractalSolid({ ball: R, unit: U, map: (p) => this.map(p), relax: 0.92, ao: 0.16, gloss: 0.55, albedo: (h) => {
      // buds have come near the origin, valleys never have
      const bud = smoothstep(0.66, 1.06, h.trap.x.sqrt()), skin = mix(W.at(mix(float(0.13), float(0.6), bud)), W.at(0.72), smoothstep(0.12, 0.0, h.trap.y).mul(0.55)).mul(mix(float(0.7), float(1.15), smoothstep(0, 0.3, h.trap.z))).add(0.01), core = W.at(h.trap.x.max(1e-5).log().mul(0.09).add(h.trap.y.mul(0.35))).mul(0.85); return mix(skin, core, h.cut); } });
    this.body.add(this.solid.mesh);
    this.pointer = new THREE.Group(); const q = this.kit(); q.box('brass', 0.075, 0.022, 0.05, [0, 0, 0], { bevel: 0.005 }); q.lathe('steel', [[0.011, 0], [0, 0.09]], [-0.035, 0, 0], { r: [0, 0, Math.PI / 2], seg: 12 }); q.knob('brassDark', 0.016, 0.026, [0.012, 0, 0.025], [Math.PI / 2, 0, 0]); this.pointer.add(q.build('pointer')); this.root.add(this.pointer);
    const slide = this.handle(this.pointer, 'xy', 0.09, L('Сдвинуть разрез', 'Move the cut'), (g) => { this.params.set('cut', THREE.MathUtils.clamp((g.y - CY) / (R * 0.98), -1, 1)); }, { onWheel: (n, f) => this.params.set('cut', this.num('cut') + n * (f ? 0.005 : 0.03)) });
    const grip = new THREE.Object3D(); grip.position.y = CY; this.root.add(grip); const turn = this.turnable(grip, R * 0.96, L('Повернуть', 'Turn'), (a) => { this.body.rotation.y += a * 0.6; this.swing = a * 8; }, { reach: 3.4 });
    const m = new THREE.Matrix4(); this.flight = new Flight(this.ctx, this.root, { matrix: () => m.copy(this.body.matrixWorld).scale(new THREE.Vector3(U, U, U)), distance: (p) => bulb([p.x, p.y, p.z], this.p, Math.max(4, this.num('iter'))), start: () => ({ at: new THREE.Vector3(0.62, 0.78, 1.02), look: new THREE.Vector3(-0.35, 0.35, 0.35) }), min: 0.00012, bound: 2.4, span: 2.4, speed: () => this.num('fly') * 1.1,
      cruise: (p, dt, free) => { const w = dt * 0.045 * this.num('fly'); p.applyAxisAngle(new THREE.Vector3(0, 1, 0), w); this.ctx.player.yaw += w; p.multiplyScalar(1 + (0.13 - free) * dt * 0.22); } });
    this.hands = [turn, slide];
    this.insideView = { label: L('Полёт над поверхностью', 'Flight above the surface'), fov: 76, update: (cam, dt) => this.flight.update(cam, dt) };
    this.apply();
  }
  private apply(): void {
    this.it.value = this.num('iter'); this.wheel.set(this.params.str('colours'));
    const a = (this.num('tilt') * Math.PI) / 180, n = new THREE.Vector3(0, Math.cos(a), Math.sin(a)); (this.solid.plane.value as THREE.Vector4).set(n.x, n.y, n.z, this.cut);
  }
  protected onParam(_k: string, _v: ParamValue): void { this.apply(); }
  protected onReset(): void { this.phase = 0; this.swing = 0; this.body.rotation.y = 0; }
  protected getState(): unknown { return { a: +this.body.rotation.y.toFixed(3), f: +this.phase.toFixed(2) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.a)) this.body.rotation.y = s.a; if (Number.isFinite(s?.f)) this.phase = s.f; }
  protected tick(dt: number): void { this.phase += dt * 0.22; this.swing *= Math.exp(-dt * 2); if (!this.flight.on) this.body.rotation.y += dt * (this.num('spin') + this.swing); }
  protected frame(dt: number, info: FrameInfo): void {
    const inside = this.flight.settle(); for (const h of this.hands) h.enabled = !inside; const goal = THREE.MathUtils.clamp(this.num('power') + (Math.cos(this.phase) - 1) * 0.5 * this.num('breath') * (inside ? 0.15 : 1), 2, 16); this.p += (goal - this.p) * Math.min(1, dt * 4); this.power.value = this.p;
    const want = this.num('cut') >= 0.995 ? 1.35 : this.num('cut') * 1.25; this.cut += (want - this.cut) * Math.min(1, dt * 9); (this.solid.plane.value as THREE.Vector4).w = inside ? 9 : this.cut;
    // the plane stays still while the globe turns in it
    const a = (this.num('tilt') * Math.PI) / 180, n = new THREE.Vector3(0, Math.cos(a), Math.sin(a)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.body.rotation.y), v = this.solid.plane.value as THREE.Vector4; v.x = n.x; v.y = n.y; v.z = n.z;
    const c = THREE.MathUtils.clamp(this.num('cut'), -1, 1), y = c * R * 0.98, x = Math.sqrt(Math.max(0, MER * MER - y * y)); this.pointer.position.set(x + 0.012, CY + y, 0.012); this.pointer.rotation.z = Math.atan2(y, x);
    this.solid.lamp.value += ((inside ? 1 : 0) - this.solid.lamp.value) * (inside ? 1 : Math.min(1, dt * 8)); this.solid.reach.value = Math.max(0.02, this.flight.free * 3.2); this.solid.budget(this.ctx.quality.raySteps, info.distance, 84, inside);
  }
  protected onDispose(): void { this.solid.dispose(); this.wheel.dispose(); this.flight.dispose(); }
}
