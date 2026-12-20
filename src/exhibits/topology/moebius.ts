import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { Arrows, Rods, Trails } from '../../visual/lines';

const { uniform, vec3, sin, cos, float, abs, mix, select } = TSL;
const TILT = 0.36, TAU = Math.PI * 2, R = 0.92, Y = 0, GAUGE = 0.034;

/** The one-sided strip with a tram that needs two laps to come home. */
export class Moebius extends Experiment {
  private twist = uniform(1); private width = uniform(0.46); private cut = uniform(0); private cutTo = uniform(0); private oneColour = uniform(1);
  private strip!: ParamSurface; private rails!: Rods; private arrows!: Arrows; private trail!: Trails;
  private ring = new THREE.Group(); private tram!: THREE.Group; private s = 0; private lap = 0; private cutNow = 0; private twistNow = 1; private built = NaN;
  private P = new THREE.Vector3(); private T = new THREE.Vector3(); private N = new THREE.Vector3(); private B = new THREE.Vector3();

  constructor() {
    super({
      id: 'moebius', wing: 'topology', title: L('Лента Мёбиуса', 'The Möbius strip'), category: 'exact', size: { w: 2.5, d: 2.5, h: 2.3 }, sound: { kind: 'motor', gain: 0.25, pitch: 1.6 }, console: { x: 1.3, z: 1.3, rot: -0.4 }, view: { x: -0.1, z: 2.55, look: 1.2 },
      card: {
        summary: L('У этой ленты одна сторона и один край. Трамвай едет всё время вперёд, но домой попадает только после двух кругов: первый круг приводит его на изнанку.', 'This strip has one side and one edge. The tram always drives forward, yet it comes home only after two laps: the first lap brings it to the underside.'),
        change: L('Число полуоборотов, ширину, скорость трамвая. Разрежьте ленту вдоль. Клавиша V сажает вас в кабину.', 'The number of half twists, the width, the speed of the tram. Cut the strip lengthwise. Press V to sit in the cab.'),
        observe: L('Следите за светящимся следом: он закрасит «обе» стороны, ни разу не перейдя через край. При чётном числе полуоборотов этого не случится. Разрез посередине даст не две ленты, а одну.', 'Watch the glowing trail: it paints “both” sides without ever crossing the edge. With an even number of half twists this fails. A cut along the middle gives one strip, not two.'),
        math: L('p(a, s) = ((R + s·cos(na/2))·cos a,\n           s·sin(na/2),\n          (R + s·cos(na/2))·sin a)\na ∈ [0, 2π),  s ∈ [−w/2, w/2]\nn нечётное: p(a + 2π, s) = p(a, −s)\nНормаль после круга меняет знак: N(a + 2π) = −N(a)', 'p(a, s) = ((R + s·cos(na/2))·cos a,\n           s·sin(na/2),\n          (R + s·cos(na/2))·sin a)\na ∈ [0, 2π),  s ∈ [−w/2, w/2]\nn odd: p(a + 2π, s) = p(a, −s)\nAfter one lap the normal flips: N(a + 2π) = −N(a)'),
        limits: L('Форма задана формулой. Настоящая бумажная лента изогнулась бы чуть иначе: бумага не растягивается. Притяжение для трамвая отключено.', 'The shape comes from a formula. A real paper strip would bend a little differently, because paper does not stretch. Gravity is switched off for the tram.'),
      },
      params: {
        twist: { type: 'number', label: L('Полуобороты', 'Half twists'), min: 0, max: 5, default: 1, step: 1, digits: 0 },
        width: { type: 'number', label: L('Ширина', 'Width'), min: 0.2, max: 0.7, default: 0.46, unit: L('м', 'm'), digits: 2 },
        speed: { type: 'number', label: L('Трамвай', 'Tram speed'), min: -1.5, max: 1.5, default: 0.45, unit: L('м/с', 'm/s'), digits: 2 },
        cut: { type: 'enum', label: L('Разрез', 'Cut'), default: 'none', options: [{ value: 'none', label: L('целая', 'whole') }, { value: 'half', label: L('пополам', 'in half') }, { value: 'third', label: L('на трети', 'in thirds') }] },
        sides: { type: 'bool', label: L('Два цвета', 'Two colours'), default: false },
        normals: { type: 'bool', label: L('Нормали', 'Normals'), default: false },
        trail: { type: 'bool', label: L('След', 'Trail'), default: true },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }

  private at(a: number, s: number, out: THREE.Vector3): THREE.Vector3 { const h = (this.twistNow * a) / 2, r = R + s * Math.cos(h); return out.set(r * Math.cos(a), Y + s * Math.sin(h), r * Math.sin(a)); }
  /** Moving frame on the centre line: T along, B across, N away from the surface. Angle runs past 2π on purpose. */
  private frameAt(a: number): void {
    const h = (this.twistNow * a) / 2, c = Math.cos(h), s = Math.sin(h); this.P.set(R * Math.cos(a), Y, R * Math.sin(a)); this.T.set(-Math.sin(a), 0, Math.cos(a));
    this.B.set(c * Math.cos(a), s, c * Math.sin(a)); this.N.crossVectors(this.T, this.B).normalize().negate();
  }

  protected build(): void {
    const k = this.kit(); k.plinth(0.72, 0.5, [0, 0, 0], { body: 'marbleGreen', top: 'marbleBlack' });
    k.label(L('ОДНА СТОРОНА · ОДИН КРАЙ', 'ONE SIDE · ONE EDGE'), [0, 0.3, 0.69], 0.04, { font: 'serif', weight: 700 });
    k.lathe('brass', [[0.2, 0.5], [0.2, 0.515], [0.1, 0.55], [0.045, 0.62], [0.034, 0.72], [0.034, 0.92], [0.06, 0.95], [0.06, 0.98], [0, 1.0]], [0, 0, 0], { seg: 40 });
    const g = k.at(0, 1.28, 0, TILT); // the ring leans towards the visitor
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.35, c = Math.cos(a), s = Math.sin(a); g.tube('brass', [[c * 0.03, -0.3, s * 0.03], [c * 0.35, -0.3, s * 0.35], [c * 0.7, -0.26, s * 0.7], [c * R, -0.085, s * R]], 0.0115, { smooth: 24, sides: 10 }); g.sphere('brass', 0.02, [c * R, -0.08, s * R], 14); }
    this.addKit(k);
    this.ring.position.set(0, 1.28, 0); this.ring.rotation.x = TILT; this.root.add(this.ring);
    // the strip itself
    const tw = this.twist, w = this.width, fn = (u: N, v: N) => { const a = u.mul(TAU), s = v.sub(0.5).mul(w), h = a.mul(tw).mul(0.5), r = s.mul(cos(h)).add(R); return vec3(r.mul(cos(a)), s.mul(sin(h)).add(Y), r.mul(sin(a))); };
    const inCut = (u: N, v: N) => { const d = mix(abs(v.sub(0.5)), abs(abs(v.sub(0.5)).sub(1 / 6)), this.cut.sub(1).clamp(0, 1)); return d.lessThan(float(0.008)).and(this.cut.greaterThan(0.5)).and(u.lessThan(this.cutTo)); };
    this.strip = new ParamSurface({ nu: 320, nv: 24, fn, front: 0xc9822f, back: 0x1c6f7c, metal: 0.55, rough: 0.3, clearcoat: 0.5, grid: [48, 8], gridColor: 0x3a1f0a, cut: inCut, paint: (_u, v, base, side) => { const mid = abs(v.sub(0.5)).lessThan(1 / 6).and(this.cut.greaterThan(1.5)); const one = select(mid, vec3(0.08, 0.36, 0.4), base); return mix(select(side.greaterThan(0), one, one), one, 1); } });
    this.add(this.strip.mesh, this.ring);
    this.rails = new Rods(1400, { metal: 1, rough: 0.25, detail: 6 }); this.add(this.rails.mesh, this.ring);
    this.arrows = new Arrows(60, { metal: 0.2, rough: 0.4, emissive: 0.5 }); this.add(this.arrows.mesh, this.ring); this.arrows.mesh.visible = false;
    this.trail = new Trails(2, 900, { width: 0.012, life: 60, color: (c) => c }); this.trail.paint(0, 0xff8a3a); this.trail.paint(1, 0x49c8ff); this.add(this.trail.mesh, this.ring);
    this.buildTram();
    this.insideView = { label: L('Кабина трамвая', 'The tram cab'), fov: 82, update: (cam) => {
      const d = Math.sign(this.num('speed')) || 1; this.frameAt(this.s); const m = new THREE.Matrix4().makeBasis(this.B.clone().multiplyScalar(d), this.N, this.T.clone().multiplyScalar(-d));
      cam.position.copy(this.P).addScaledVector(this.N, 0.13).addScaledVector(this.T, d * 0.115).applyMatrix4(this.ring.matrixWorld); cam.quaternion.setFromRotationMatrix(m).premultiply(this.ring.getWorldQuaternion(new THREE.Quaternion()));
    } };
    this.twistNow = this.num('twist'); this.apply();
  }
  private buildTram(): void {
    const k = this.kit(), l = 0.15, w = 0.062, y = 0.028;
    k.box('enamelRed', l, 0.03, w, [0, y + 0.015, 0], { bevel: 0.006 }); k.box('enamelCream', l - 0.006, 0.006, w + 0.002, [0, y + 0.033, 0], { bevel: 0.001 });
    for (const x of [-0.07, -0.035, 0, 0.035, 0.07]) for (const z of [-1, 1]) k.box('enamelCream', 0.005, 0.034, 0.005, [x, y + 0.052, (z * (w - 0.006)) / 2], { bevel: 0.001 });
    k.box('glassDark', l - 0.012, 0.03, w - 0.008, [0, y + 0.052, 0], { bevel: 0 }); k.box('enamelRed', l + 0.004, 0.007, w + 0.004, [0, y + 0.072, 0], { bevel: 0.003 }); k.box('enamelCream', l - 0.04, 0.008, w - 0.02, [0, y + 0.079, 0], { bevel: 0.003 });
    for (const x of [-0.045, 0.045]) { k.box('iron', 0.05, 0.012, 0.04, [x, y - 0.006, 0], { bevel: 0.002 }); for (const q of [-1, 1]) for (const z of [-1, 1]) k.cyl('steel', 0.011, 0.005, [x + q * 0.015, 0.0155, (z * GAUGE) / 1.35], { r: [Math.PI / 2, 0, 0], seg: 18 }); }
    for (const q of [-1, 1]) { k.sphere(this.ctx.lib.glow(0xffd9a0, 5), 0.0065, [q * (l / 2 + 0.001), y + 0.018, 0], 12); k.cyl('brass', 0.009, 0.004, [q * (l / 2), y + 0.018, 0], { r: [0, 0, Math.PI / 2], seg: 16 }); }
    k.tube('brass', [[0, y + 0.082, 0], [0.02, y + 0.1, 0], [-0.012, y + 0.12, 0]], 0.0018, { sides: 6 }); k.rod('brass', [-0.012, y + 0.12, -0.022], [-0.012, y + 0.12, 0.022], 0.0022, 6);
    this.tram = k.build('tram'); this.tram.scale.setScalar(1.35); this.ring.add(this.tram);
  }
  /** Rails and arrows follow the shape; rebuilt only when it changes. */
  private apply(): void {
    const n = this.twistNow, odd = Math.round(this.num('twist')) % 2 === 1, laps = odd ? 2 : 1, seg = laps * 170; let i = 0; const A = new THREE.Vector3(), prev = [new THREE.Vector3(), new THREE.Vector3()];
    this.twist.value = n; const steel = new THREE.Color(0x9aa3ab), wood = new THREE.Color(0x3a2416);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * laps * TAU; this.frameAt(a);
      for (const q of [0, 1]) { A.copy(this.P).addScaledVector(this.B, (q ? 1 : -1) * GAUGE).addScaledVector(this.N, 0.0035); if (j) { this.rails.set(i, prev[q].x, prev[q].y, prev[q].z, A.x, A.y, A.z, 0.0024); this.rails.color(i++, steel); } prev[q].copy(A); }
      if (j < seg && i < 1398) for (const f of [0.25, 0.75]) { this.frameAt(((j + f) / seg) * laps * TAU); const b = this.B, p = this.P, m = this.N; this.rails.set(i, p.x - b.x * 0.052 + m.x * 0.001, p.y - b.y * 0.052 + m.y * 0.001, p.z - b.z * 0.052 + m.z * 0.001, p.x + b.x * 0.052 + m.x * 0.001, p.y + b.y * 0.052 + m.y * 0.001, p.z + b.z * 0.052 + m.z * 0.001, 0.0021); this.rails.color(i++, wood); }
    }
    this.rails.count = i; this.rails.flush();
    const c = new THREE.Color(); for (let j = 0; j < 48; j++) { const u = j / 47; this.frameAt(u * TAU); const p = this.P, m = this.N; this.arrows.set(j, p.x, p.y, p.z, m.x * 0.2, m.y * 0.2, m.z * 0.2, 0.0042); this.arrows.color(j, c.setHSL(0.09 + u * 0.46, 0.85, 0.5)); } this.arrows.count = 48; this.arrows.flush(); this.arrows.mesh.visible = this.params.bool('normals');
    this.built = n;
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'twist') { this.trail.clear(); this.lap = 0; } if (key === 'trail') this.trail.mesh.visible = this.params.bool('trail'); if (key === 'normals') this.arrows.mesh.visible = this.params.bool('normals'); if (key === 'cut') { this.cutNow = 0; } }
  protected onReset(): void { this.s = 0; this.lap = 0; this.trail.clear(); this.trail.mesh.visible = true; this.arrows.mesh.visible = false; this.cutNow = 0; }
  protected getState(): unknown { return { s: +this.s.toFixed(3) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.s = v.s; }

  protected tick(dt: number): void {
    const v = this.num('speed'), odd = Math.round(this.num('twist')) % 2 === 1, max = (odd ? 2 : 1) * TAU; this.s += (v / R) * dt;
    if (this.s >= max || this.s < 0) { this.s = (this.s + max) % max; this.ctx.audio.blip(this.ring.localToWorld(this.P.clone()), { freq: 1320, dur: 0.9, gain: 0.12 }); }
    this.lap = this.s >= TAU ? 1 : 0;
    if (Math.abs(v) > 0.01) { this.frameAt(this.s - Math.sign(v) * 0.09); this.trail.push(0, this.P.x + this.N.x * 0.007, this.P.y + this.N.y * 0.007, this.P.z + this.N.z * 0.007, this.time); }
    this.trail.flush(this.time);
    if (this.params.str('cut') !== 'none') this.cutNow = Math.min(1.001, this.cutNow + dt * 0.3);
  }
  protected frame(dt: number, _i: FrameInfo): void {
    const k = 1 - Math.exp(-4 * dt), goal = this.num('twist'); this.twistNow += (goal - this.twistNow) * k; if (Math.abs(goal - this.twistNow) < 0.002) this.twistNow = goal;
    if (this.twistNow !== this.built) this.apply();
    this.width.value += (this.num('width') - this.width.value) * k; this.cut.value = ['none', 'half', 'third'].indexOf(this.params.str('cut')); this.cutTo.value = this.cutNow;
    (this.strip.back.value as THREE.Color).set(this.params.bool('sides') ? 0x1c6f7c : 0xc9822f); this.strip.gridMix.value = this.params.bool('grid') ? 1 : 0;
    this.frameAt(this.s); this.tram.position.copy(this.P).addScaledVector(this.N, 0.0005); this.tram.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.T, this.N, this.B.clone().negate()));
    this.voice?.setLevel(this.paused ? 0 : Math.min(1, Math.abs(this.num('speed'))));
  }
}
