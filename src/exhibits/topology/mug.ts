import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { RaySolid, studio } from '../../visual/raymarch';
import type { QualityProfile } from '../../settings/settings';

const { uniform, vec2, vec3, float, length, abs, max, min, mix, smoothstep, sin, cos, select, atan, dot } = TSL;
const Y = 1.2;
/** The famous mug that is a doughnut: one continuous deformation without cutting or gluing. */
export class Mug extends Experiment {
  private s = uniform(0); private glaze = uniform(0); private solid!: RaySolid; private body = new THREE.Group(); private lever!: THREE.Group; private wheel!: THREE.Group; private at = 0; private dir = 1; private hold = 2; private spin = 0;
  constructor() {
    super({
      id: 'mug', wing: 'topology', title: L('Кружка или бублик?', 'Mug or doughnut?'), category: 'exact', size: { w: 1.2, d: 1.1, h: 1.7 }, console: { x: 0.95, z: 0.85, rot: -0.4 }, view: { x: -0.05, z: 1.5, look: 1.1 }, spot: 0.8, sound: { kind: 'motor', gain: 0.12, pitch: 0.8 },
      card: {
        summary: L('Тополог не отличит кофейную кружку от бублика: у обоих ровно одна дырка. Здесь одно лепится из другого, без разрезов и склеек.', 'A topologist cannot tell a coffee mug from a doughnut: each has exactly one hole. Here one is kneaded into the other without cutting or gluing.'),
        change: L('Двигайте рычаг: он месит глину. Гончарный круг крутится рукой.', 'Move the lever to knead the clay. Turn the potter’s wheel by hand.'),
        observe: L('Углубление кружки исчезает, потому что это не дырка, а вмятина. Отверстие в ручке остаётся всегда: им бублик и становится.', 'The hollow of the mug vanishes, because it is only a dent and not a hole. The opening in the handle always stays: it becomes the hole of the doughnut.'),
        math: L('Гомеоморфизм: непрерывное взаимно\nоднозначное отображение с непрерывным\nобратным. Не меняется:\nрод g = 1,  χ = 2 − 2g = 0\nТело задано полем расстояний d(p, s),\ns от 0 до 1; топология уровня d = 0\nпри всех s одна и та же.', 'Homeomorphism: a continuous one-to-one\nmap with a continuous inverse.\nUnchanged by it:\ngenus g = 1,  χ = 2 − 2g = 0\nThe body is a distance field d(p, s),\ns from 0 to 1; the topology of the level\nset d = 0 is the same for every s.'),
        limits: L('Это идеальная глина: она не рвётся и не имеет веса. Настоящую кружку пришлось бы обжигать заново.', 'This is ideal clay: it never tears and has no weight. A real mug would have to be fired again.'),
      },
      params: {
        knead: { type: 'number', label: L('Лепка', 'Knead'), min: 0, max: 1, default: 0, digits: 2 },
        auto: { type: 'bool', label: L('Само', 'Automatic'), default: true },
        turn: { type: 'number', label: L('Круг', 'Wheel'), min: 0, max: 3, default: 0.5, digits: 1 },
        glaze: { type: 'enum', label: L('Глазурь', 'Glaze'), default: 'blue', options: [{ value: 'blue', label: L('кобальт', 'cobalt') }, { value: 'clay', label: L('глина', 'clay') }, { value: 'icing', label: L('сахарная', 'icing') }] },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(0.86, 0.72, 0.72, [0, 0, 0], { top: 'walnutGloss' }); k.lathe('steelDark', [[0.1, 0.72], [0.1, 0.74], [0.05, 0.76], [0.035, 0.8], [0, 0.8]], [0, 0, 0], { seg: 32 });
    k.box('brassDark', 0.1, 0.035, 0.24, [0.33, 0.737, 0.2], { bevel: 0.006 }); k.box('black', 0.018, 0.004, 0.2, [0.33, 0.7555, 0.2], { bevel: 0 }); for (let i = 0; i <= 8; i++) k.box('ivory', 0.02, 0.0015, 0.0025, [0.36, 0.7555, 0.11 + i * 0.0225], { bevel: 0 });
    for (const [x, r] of [[-0.34, 0.2], [-0.3, 0.5]] as const) { k.at(x, 0.722, 0.24, 0, r, 0).cyl('walnut', 0.007, 0.17, [0, 0.008, 0], { r: [Math.PI / 2, 0, 0], seg: 10 }); k.at(x, 0.722, 0.24, 0, r, 0).box('steel', 0.014, 0.003, 0.05, [0, 0.008, -0.1], { bevel: 0.001 }); } k.torus('brass', 0.018, 0.0016, [-0.2, 0.7235, 0.28], { seg: 24, sides: 6 }); this.addKit(k);
    const w = this.kit(); w.lathe('steel', [[0, 0.8], [0.27, 0.8], [0.275, 0.805], [0.275, 0.828], [0.27, 0.832], [0, 0.832]], [0, 0, 0], { seg: 72 }); for (let i = 1; i < 6; i++) w.torus('steelDark', i * 0.044, 0.0012, [0, 0.832, 0], { seg: 64, sides: 5 }); for (let i = 0; i < 4; i++) w.hexBolt([Math.cos(i * 1.5708) * 0.245, 0.834, Math.sin(i * 1.5708) * 0.245], [0, 0, 0], 0.008); this.wheel = w.build('wheel'); this.root.add(this.wheel);
    const l = this.kit(); l.cyl('steel', 0.005, 0.1, [0, 0.05, 0], { seg: 12 }); l.sphere('enamelRed', 0.02, [0, 0.108, 0], 18); this.lever = l.build('lever'); this.lever.position.set(0.33, 0.755, 0.29); this.root.add(this.lever);
    this.handle(this.lever, 'z', 0.07, L('Месить глину', 'Knead the clay'), (p) => { this.params.set('auto', false); this.params.set('knead', THREE.MathUtils.clamp((0.29 - p.z) / 0.18, 0, 1)); });
    const smin = (a: N, b: N, q: N | number): N => { const h = max(float(q).sub(abs(a.sub(b))), 0).div(q); return min(a, b).sub(h.mul(h).mul(h).mul(q).div(6)); }, s = this.s, stage = (a: number, b: number): N => smoothstep(a, b, s);
    const map = (p0: N): N => { // x points to the handle, y up; metres
      const cup = stage(0.02, 0.34), melt = stage(0.28, 0.72), round = stage(0.55, 1), R = 0.115, q = p0.add(vec3(mix(float(0.045), float(0), melt), 0, 0)).toVar(); // the torus centre travels to the axis
      const H = mix(float(0.108), float(0.05), melt), RB = mix(float(0.085), float(0.05), melt), bx = q.sub(vec3(mix(float(-0.01), float(-0.112), melt), 0, 0)).toVar(), rad = length(bx.xz), d2 = vec2(rad.sub(RB.sub(0.012)), abs(bx.y).sub(H.sub(0.012))), outer = min(max(d2.x, d2.y), 0).add(length(max(d2, 0))).sub(0.012);
      const floorY = mix(H.negate().add(0.014), H.add(0.02), cup), i2 = vec2(rad.sub(RB.sub(0.0165)), floorY.sub(bx.y)), inner = min(max(i2.x, i2.y), 0).add(length(max(i2, 0))), hollow = max(outer, inner.negate().sub(0.0)).toVar();
      const hc = vec3(mix(float(0.083), float(0), melt), 0, 0), hp = q.sub(hc), e = vec3(hp.x.div(mix(float(0.82), float(1), melt)), hp.y, hp.z), HR = mix(float(0.062), float(R), melt), TR = mix(float(0.0135), float(0.05), stage(0.3, 0.85)), upright = length(vec2(length(e.xy).sub(HR), e.z)).sub(TR).toVar(); // the handle is a ring already
      const inside = max(upright, RB.sub(0.006).sub(rad)), ring = mix(inside, upright, melt); const blob = mix(hollow, length(bx).sub(RB), round.mul(0.999)), k = smin(blob.add(round.mul(round).mul(0.03)), ring, mix(float(0.014), float(0.05), melt)); return vec2(k, q.y); };
    const shade = (h: { p: N; n: N; v: N; trap: N; ao: N; shadow: N }): N => { const p = h.p, a = atan(p.z, p.x), drip = p.y.sub(0.01).sub(sin(a.mul(5)).mul(0.012)).sub(sin(a.mul(11).add(1)).mul(0.005)), g = this.glaze, clay = vec3(0.42, 0.17, 0.075), cob = mix(vec3(0.72, 0.68, 0.58), vec3(0.015, 0.06, 0.28), smoothstep(-0.002, 0.004, drip)), dough = mix(vec3(0.5, 0.24, 0.07), vec3(0.85, 0.16, 0.24), smoothstep(-0.002, 0.004, p.z.add(sin(atan(p.y, p.x).mul(7)).mul(0.008)))); const al = select(g.lessThan(0.5), cob, select(g.lessThan(1.5), clay, dough)); return studio(h.n, h.v, al, { ao: h.ao, shadow: h.shadow, gloss: 0.8 }); };
    this.solid = new RaySolid({ size: [0.46, 0.4, 0.3], map, shade, steps: 80, relax: 0.8, aoScale: 0.02 }); this.body.position.set(0, 0.832, 0); this.body.scale.setScalar(1.75); this.root.add(this.body); this.solid.mesh.position.set(0, 0.2, 0); this.add(this.solid.mesh, this.body); this.defer(() => this.solid.dispose()); void cos; void dot; void Y;
    const g = new THREE.Object3D(); g.position.set(0, 1.05, 0); this.root.add(g); this.turnable(g, 0.3, L('Крутить круг', 'Spin the wheel'), (a) => { this.spin = a * 16; }); this.onQuality(this.ctx.quality);
  }
  protected onQuality(q: QualityProfile): void { if (this.solid) this.solid.steps.value = Math.round(Math.min(96, 44 + q.raySteps * 0.4)); }
  protected onParam(key: string, v: ParamValue): void { if (key === 'glaze') this.glaze.value = ['blue', 'clay', 'icing'].indexOf(String(v)); }
  protected onReset(): void { this.at = 0; this.dir = 1; this.hold = 2; this.spin = 0; }
  protected tick(dt: number): void { if (!this.params.bool('auto')) return; if (this.hold > 0) { this.hold -= dt; return; } let k = this.num('knead') + this.dir * dt * 0.16; if (k >= 1 || k <= 0) { this.dir = k >= 1 ? -1 : 1; this.hold = 2.4; k = THREE.MathUtils.clamp(k, 0, 1); } this.params.set('knead', k); }
  protected frame(dt: number, _i: FrameInfo): void {
    this.at += (this.num('knead') - this.at) * (1 - Math.exp(-dt * 7)); this.s.value = this.at; this.lever.position.z = 0.29 - this.at * 0.18; this.lever.rotation.x = (this.at - 0.5) * -0.5; this.spin *= Math.exp(-dt * 0.8); const w = (this.paused ? 0 : this.num('turn')) + this.spin; this.body.rotation.y += w * dt; this.wheel.rotation.y = this.body.rotation.y; this.voice?.setLevel(Math.min(1, Math.abs(w) / 2)); const h = this.at; this.solid.mesh.position.y = 0.118 + (0.166 - 0.118) * THREE.MathUtils.smoothstep(h, 0.28, 0.85);
  }
}
