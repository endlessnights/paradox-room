import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { Sparks, Trails } from '../../visual/lines';
import { kleinBottle, kleinEight, klein4d } from '../../science/surfaces';

const { uniform, vec3, vec4, sin, cos, float, mix, select, smoothstep } = TSL;
const TAU = Math.PI * 2, Y = 1.63, S = 0.335;

/** The bottle without an inside, in glass; the fourth coordinate frees the neck from the wall. */
export class Klein extends Experiment {
  private kind = uniform(new THREE.Vector3(1, 0, 0)); private xw = uniform(0); private zw = uniform(0); private cutAt = uniform(2); private tint = uniform(0);
  private skin!: ParamSurface; private dots!: Sparks; private walk!: Trails; private body = new THREE.Group(); private seeds: number[][] = []; private k = [1, 0, 0]; private a = 0; private b = 0; private ant = 0; private cutNow = 2; private spin = 0;

  constructor() {
    super({
      id: 'klein', wing: 'topology', title: L('Бутылка Клейна', 'The Klein bottle'), category: 'exact', size: { w: 1.8, d: 1.8, h: 2.4 }, sound: { kind: 'crystal', gain: 0.3, pitch: 1.2 }, console: { x: 1.15, z: 1.2, rot: -0.4 }, view: { x: -0.1, z: 2.3, look: 1.5 }, spot: 1.1,
      card: {
        summary: L('У этой бутылки нет внутренней стороны: горлышко вошло в бок и стало дном. Муравей, ползущий по стеклу, побывает «внутри» и «снаружи», ни разу не переступив край.', 'This bottle has no inside: the neck enters the side and becomes the bottom. An ant walking on the glass visits the “inside” and the “outside” without ever crossing an edge.'),
        change: L('Поверните фигуру в четвёртом измерении: горлышко выйдет из стенки. Выберите другую форму той же поверхности. Разрежьте бутылку вдоль.', 'Turn the figure in the fourth dimension and the neck leaves the wall. Choose another shape of the same surface. Cut the bottle lengthwise.'),
        observe: L('В трёх измерениях стекло вынуждено пройти сквозь себя. Цвет показывает четвёртую координату: там, где стенки «пересекаются», цвета разные, значит, точки на самом деле далеко друг от друга. Половинки разреза оказываются лентами Мёбиуса.', 'In three dimensions the glass has to pass through itself. Colour shows the fourth coordinate: where the walls “cross”, the colours differ, so the points are really far apart. The two halves of the cut are Möbius strips.'),
        math: L('Склейка квадрата: (0, v) ~ (1, 1 − v), (u, 0) ~ (u, 1)\nЭйлерова характеристика χ = 0\nВложение в R⁴ без самопересечений:\n((R + r cos v) cos u, (R + r cos v) sin u,\n  r sin v cos(u/2), r sin v sin(u/2))\nВ R³ возможно только погружение.', 'Glue a square: (0, v) ~ (1, 1 − v), (u, 0) ~ (u, 1)\nEuler characteristic χ = 0\nEmbedded in R⁴ without crossing itself:\n((R + r cos v) cos u, (R + r cos v) sin u,\n  r sin v cos(u/2), r sin v sin(u/2))\nIn R³ only an immersion is possible.'),
        limits: L('Стеклянная бутылка это трёхмерная тень четырёхмерной поверхности. Четвёртая координата для классической формы выбрана нами, для вложения она следует из формулы.', 'The glass bottle is a three-dimensional shadow of a four-dimensional surface. For the classic shape we chose the fourth coordinate, for the embedding it follows from the formula.'),
      },
      params: {
        shape: { type: 'enum', label: L('Форма', 'Shape'), default: 'bottle', options: [{ value: 'bottle', label: L('бутылка', 'bottle') }, { value: 'eight', label: L('восьмёрка', 'figure eight') }, { value: 'embed', label: L('вложение 4D', '4D embedding') }] },
        xw: { type: 'number', label: L('Поворот XW', 'Turn XW'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        zw: { type: 'number', label: L('Поворот ZW', 'Turn ZW'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        auto: { type: 'bool', label: L('Вращать в 4D', 'Turn in 4D'), default: false },
        colour: { type: 'bool', label: L('Цвет = W', 'Colour = W'), default: false },
        cut: { type: 'bool', label: L('Разрез', 'Cut'), default: false },
        flow: { type: 'bool', label: L('Поток точек', 'Flow'), default: true },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.cabinet(1.06, 0.62, 1.06, [0, 0, 0], { top: 'marbleGreen' });
    k.label(L('ВНУТРИ = СНАРУЖИ', 'INSIDE = OUTSIDE'), [0, 0.5, 0.53], 0.034, { font: 'serif', weight: 700 });
    k.lathe('brass', [[0.3, 0.62], [0.3, 0.636], [0.26, 0.65], [0.1, 0.66], [0.05, 0.69], [0.03, 0.74], [0.022, 0.8], [0.022, 0.86]], [0, 0, 0], { seg: 56 });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.52, c = Math.cos(a), s = Math.sin(a); k.tube('brass', [[c * 0.02, 0.83, s * 0.02], [c * 0.16, 0.84, s * 0.16], [c * 0.26, 0.9, s * 0.26], [c * 0.285, 0.97, s * 0.285]], 0.009, { smooth: 18, sides: 10 }); k.sphere('leather', 0.018, [c * 0.285, 0.975, s * 0.285], 12); }
    // two arched posts with clamps, as in a glass blower's workshop
    for (const s of [-1, 1]) { k.at(s * 0.44, 0.62, -0.3).lathe('steelDark', [[0.06, 0], [0.06, 0.012], [0.02, 0.025], [0.013, 0.05]], [0, 0, 0], { seg: 24 }); k.cyl('steel', 0.011, 1.78, [s * 0.44, 1.51, -0.3], { seg: 16 }); k.sphere('brass', 0.02, [s * 0.44, 2.41, -0.3], 14); k.cyl('brass', 0.022, 0.05, [s * 0.44, 1.98, -0.3], { seg: 18 }); k.knob('brassDark', 0.013, 0.025, [s * 0.464, 1.98, -0.3], [0, 0, (-s * Math.PI) / 2]); }
    k.rod('steel', [-0.44, 1.98, -0.3], [0.44, 1.98, -0.3], 0.009); this.addKit(k);
    const ka = this.kind, rot4 = (p: N) => { const c = cos(this.xw), s = sin(this.xw), C = cos(this.zw), Z = sin(this.zw), x = p.x.mul(c).sub(p.w.mul(s)), w = p.x.mul(s).add(p.w.mul(c)); return vec4(x, p.y, p.z.mul(C).sub(w.mul(Z)), p.z.mul(Z).add(w.mul(C))); };
    const T = { sin, cos, f: (x: number) => float(x) }, p4 = (u: N, v: N) => { const a = u.mul(Math.PI), q = v.mul(TAU); const A = bottleN(T, a, q), B = eightN(T, u.mul(TAU), q), C = embedN(T, u.mul(TAU), q); return rot4(A.mul(ka.x).add(B.mul(ka.y)).add(C.mul(ka.z))); };
    const raw = (u: N, v: N) => { const a = u.mul(Math.PI), q = v.mul(TAU); return bottleN(T, a, q).w.mul(ka.x).add(eightN(T, u.mul(TAU), q).w.mul(ka.y)).add(embedN(T, u.mul(TAU), q).w.mul(ka.z)); };
    this.skin = new ParamSurface({ nu: 220, nv: 64, film: true, fn: (u, v) => p4(u, v).xyz.mul(S), front: 0x1d6a66, back: 0x9a4f12, rough: 0.08, metal: 0, clearcoat: 1, iridescence: 0.5, grid: [24, 16], gridColor: 0x7fb8b0, cut: (_u, v) => sin(v.mul(TAU)).greaterThan(this.cutAt),
      paint: (u, v, base) => { const w = raw(u, v).mul(0.6).clamp(-1, 1), hot = mix(vec3(0.9, 0.25, 0.08), vec3(0.95, 0.8, 0.5), smoothstep(0.6, 0, w)), cold = mix(vec3(0.07, 0.25, 0.9), vec3(0.5, 0.85, 0.9), smoothstep(-0.6, 0, w)); return mix(base, select(w.greaterThan(0), hot, cold), this.tint); } });
    this.skin.opacity.value = 0.7; this.skin.gridMix.value = 0.35; this.body.position.y = Y; this.root.add(this.body); this.add(this.skin.mesh, this.body);
    const rnd = Math.random; this.dots = new Sparks(260); this.add(this.dots.mesh, this.body); for (let i = 0; i < 260; i++) this.seeds.push([rnd(), rnd(), 0.5 + rnd()]);
    this.walk = new Trails(1, 700, { width: 0.013, life: 24 }); this.walk.paint(0, 0xffb050); this.add(this.walk.mesh, this.body);
    const grip = new THREE.Object3D(); grip.position.set(0, Y, 0); this.root.add(grip); this.turnable(grip, 0.6, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.body.rotation.y += a; });
  }
  /** Point of the current shape on the CPU, for particles. */
  private at(u: number, v: number, o: number[]): number[] {
    const [a, b, c] = this.k, A = a > 0.001 ? kleinBottle(u * Math.PI, v * TAU) : [0, 0, 0, 0], B = b > 0.001 ? kleinEight(u * TAU, v * TAU) : [0, 0, 0, 0], C = c > 0.001 ? klein4d(u * TAU, v * TAU) : [0, 0, 0, 0], p = [0, 1, 2, 3].map((i) => A[i] * a + B[i] * b + C[i] * c);
    const x = p[0] * Math.cos(this.a) - p[3] * Math.sin(this.a), w = p[0] * Math.sin(this.a) + p[3] * Math.cos(this.a); o[0] = x * S; o[1] = p[1] * S; o[2] = (p[2] * Math.cos(this.b) - w * Math.sin(this.b)) * S; o[3] = p[3]; return o;
  }
  protected onParam(key: string, _v: ParamValue): void { if (['shape', 'xw', 'zw'].includes(key)) this.walk.clear(); }
  protected onReset(): void { this.ant = 0; this.walk.clear(); this.spin = 0; this.body.rotation.y = 0; }
  protected tick(dt: number): void {
    if (this.params.bool('auto')) { let z = this.num('xw') + dt * 22; if (z > 180) z -= 360; this.params.set('xw', z); this.walk.clear(); }
    this.ant += dt * 0.09; const q = [0, 0, 0, 0], u = this.ant % 1, lap = Math.floor(this.ant) % 2, o = this.params.str('shape') === 'bottle' ? (lap ? 0.5 - 0.09 : 0.09) : lap ? 1 - 0.09 : 0.09;
    if (!this.params.bool('auto')) { this.at(u, o, q); this.walk.push(0, q[0], q[1], q[2], this.time); } this.walk.flush(this.time);
    if (this.params.bool('flow')) for (const s of this.seeds) { s[0] += dt * 0.035 * s[2]; if (s[0] >= 1) { s[0] -= 1; s[1] = this.params.str('shape') === 'bottle' ? (1.5 - s[1]) % 1 : (1 - s[1]) % 1; } }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 2.6), n = ['bottle', 'eight', 'embed'].indexOf(this.params.str('shape')); for (let i = 0; i < 3; i++) this.k[i] += ((i === n ? 1 : 0) - this.k[i]) * e; this.kind.value.set(this.k[0], this.k[1], this.k[2]);
    const near = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, e * 3); this.a = near(this.a, (this.num('xw') * Math.PI) / 180); this.b = near(this.b, (this.num('zw') * Math.PI) / 180); this.xw.value = this.a; this.zw.value = this.b;
    this.tint.value += ((this.params.bool('colour') ? 1 : 0) - this.tint.value) * e; this.cutNow += ((this.params.bool('cut') ? 0 : 1.05) - this.cutNow) * e; this.cutAt.value = this.cutNow;
    this.spin *= Math.exp(-dt * 1.4); this.body.rotation.y += (this.spin * 0.5 + (this.paused ? 0 : 0.1)) * dt;
    const on = this.params.bool('flow') && info.distance < 12; this.dots.count = on ? this.seeds.length : 0; if (!on) return;
    const q = [0, 0, 0, 0], c = new THREE.Color(); this.seeds.forEach((s, i) => { this.at(s[0], s[1], q); this.dots.set(i, q[0], q[1], q[2], Math.sin(s[1] * TAU) > this.cutNow ? 0 : 0.0065); this.dots.color(i, c.setHSL(q[3] > 0 ? 0.07 : 0.52, 0.85, 0.5), 1.2); }); this.dots.flush();
  }
}
type Math4 = { sin: (x: N) => N; cos: (x: N) => N; f: (x: number) => N };
const bottleN = (m: Math4, u: N, v: N): N => { const c = m.cos(u).toVar(), s = m.sin(u).toVar(), k = m.cos(v).toVar(), c2 = c.mul(c).toVar(), c3 = c2.mul(c), c4 = c2.mul(c2).toVar(), c5 = c4.mul(c), c6 = c4.mul(c2).toVar(), c7 = c6.mul(c);
  const x = c.mul(-2 / 15).mul(k.mul(3).sub(s.mul(30)).add(c4.mul(s).mul(90)).sub(c6.mul(s).mul(60)).add(c.mul(k).mul(s).mul(5)));
  const y = s.mul(-1 / 15).mul(k.mul(3).sub(c2.mul(k).mul(3)).sub(c4.mul(k).mul(48)).add(c6.mul(k).mul(48)).sub(s.mul(60)).add(c.mul(k).mul(s).mul(5)).sub(c3.mul(k).mul(s).mul(5)).sub(c5.mul(k).mul(s).mul(80)).add(c7.mul(k).mul(s).mul(80)));
  return vec4(x, y.sub(2), m.f(2 / 15).mul(m.f(3).add(c.mul(s).mul(5))).mul(m.sin(v)), m.sin(u.mul(2)).mul(1.3)); };
const eightN = (m: Math4, u: N, v: N): N => { const h = u.mul(0.5), a = m.cos(h).mul(m.sin(v)).sub(m.sin(h).mul(m.sin(v.mul(2)))).mul(0.75), r = a.add(1.45); return vec4(r.mul(m.cos(u)), m.sin(h).mul(m.sin(v)).add(m.cos(h).mul(m.sin(v.mul(2)))).mul(0.85), r.mul(m.sin(u)), m.cos(v).mul(0.75)); };
const embedN = (m: Math4, u: N, v: N): N => { const r = m.cos(v).mul(0.75).add(1.35), s = m.sin(v).mul(0.9); return vec4(r.mul(m.cos(u)), s.mul(m.cos(u.mul(0.5))), r.mul(m.sin(u)), s.mul(m.sin(u.mul(0.5)))); };
