import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { fallHeight, flamm, flammStep, photonPath } from '../../science/relativity';
import { Lines } from '../../visual/lines';
import { ParamSurface } from '../../visual/surface';

const { uniform, vec3, float, cos, sin, sqrt, log, exp, mix, select, smoothstep } = TSL;
/** Table top; funnel centre x, rim height and radius; horn centre x, base height, radius at the floor, height shown; pole x. */
const TY = 0.84, FX = -0.72, RIM = 1.36, RM = 0.6, HX = 0.62, HY = 0.885, RHO = 0.27, HMAX = 0.8, PX = 1.2, TAU = Math.PI * 2;
type P3 = [number, number, number];

/** Two honest models of curvature: Flamm's paraboloid for space, a rolled-up strip of space-time for falling. */
export class Spacetime extends Experiment {
  private rs = uniform(0.09); private body = uniform(0.09); private g = uniform(1.5); private now = uniform(0); private rays!: Lines; private mesh!: Lines; private horn!: Lines; private path!: Lines; private lamp!: THREE.Group; private ball!: THREE.Group; private real!: THREE.Group; private star!: THREE.Mesh; private hole!: THREE.Mesh; private throat!: THREE.Mesh; private axle!: THREE.Group;
  private tau = 0; private end = 1; private wait = 0; private held = false; private dirtyA = true; private dirtyB = true;
  constructor() {
    super({
      id: 'spacetime', wing: 'cosmos', title: L('Почему всё падает', 'Why things fall'), category: 'simplified', size: { w: 2.9, d: 1.35, h: 1.8 }, console: { x: 1.72, z: 0.75, rot: -0.35 }, view: { x: 0, z: 1.7, look: 1.15 }, spot: 0.35, sound: { kind: 'tick', gain: 0.12, pitch: 0.8 },
      card: {
        summary: L('Знакомая картинка с резиновой плёнкой, которую продавил шар, объясняет тяжесть тяжестью, то есть ничем. Здесь две честные модели: слева искривлено пространство, справа время.', 'The well-known picture of a ball pressing into a rubber sheet explains gravity by gravity, that is, by nothing. Here are two honest models: space is curved on the left, time on the right.'),
        change: L('Слева двигайте лампу по краю воронки. Справа поднимите шарик на шесте и отпустите, меняйте бросок и тяготение.', 'On the left slide the lamp along the rim of the funnel. On the right lift the ball on the pole and let go; change the throw and the gravity.'),
        observe: L('Нити на обеих моделях идут прямо, без единого поворота руля. Воронка гнёт луч света лишь наполовину: янтарная нить, вторую половину добавляет время, голубая. Справа шарик просто движется в будущее, но на роге времени прямой путь загибается к полу.', 'The threads on both models run straight, with no steering at all. The funnel bends a light ray only by half: the amber thread; time adds the other half, the blue one. On the right the ball merely moves into the future, but on the horn of time a straight path bends back to the floor.'),
        math: L('Воронка Фламма (только пространство):\n  z = 2·√(rs·(r − rs))\nСвет: rs/b от пространства,\n      rs/b от времени, вместе 2·rs/b\nРог: dt² = (dh² + dτ²) / (1 + gh)²\nПрямая на роге и есть бросок:\n  h ≈ h₀ + v·τ − g·τ²/2', 'Flamm’s funnel (space only):\n  z = 2·√(rs·(r − rs))\nLight: rs/b from space,\n       rs/b from time, 2·rs/b in all\nHorn: dt² = (dh² + dτ²) / (1 + gh)²\nA straight line on it is a throw:\n  h ≈ h₀ + v·τ − g·τ²/2'),
        limits: L('Воронка показывает только пространство в один миг: положенный на неё шарик не покатится. На роге высота и собственное время, а кривизна преувеличена: у Земли рог сузился бы вдвое через световой год высоты. Свёрнут он для наглядности, время по кругу не ходит.', 'The funnel shows space alone at one instant: a ball laid on it would not roll. The horn shows height and proper time with the curvature exaggerated: for the Earth it would narrow to a half after a light year of height. It is rolled up for convenience, time does not run in circles.'),
      },
      params: {
        kind: { type: 'enum', label: L('Тело', 'Body'), default: 'hole', options: [{ value: 'hole', label: L('Чёрная дыра', 'Black hole') }, { value: 'star', label: L('Звезда', 'Star') }] },
        mass: { type: 'number', label: L('Масса', 'Mass'), min: 0.02, max: 0.15, default: 0.09, unit: 'rs, m', digits: 3 },
        aim: { type: 'number', label: L('Прицел', 'Aim'), min: -0.45, max: 0.45, default: -0.29, unit: L('м', 'm'), digits: 3 },
        g: { type: 'number', label: L('Тяготение g', 'Gravity g'), min: 0, max: 3, default: 1.5, digits: 2 },
        v: { type: 'number', label: L('Бросок вверх', 'Throw up'), min: -0.5, max: 1.5, default: 1, unit: 'c', digits: 2 },
        h0: { type: 'number', label: L('Высота', 'Height'), min: 0, max: 0.75, default: 0.05, unit: L('м', 'm'), digits: 2 },
        light: { type: 'bool', label: L('Весь изгиб', 'Full bending'), default: true },
        drop: { type: 'action', label: L('Отпустить', 'Let go') },
      },
    });
  }
  private edge(): number { return this.params.str('kind') === 'star' ? Math.max(0.2, 1.35 * this.num('mass')) : this.num('mass'); }
  private depth(r: number): number { return RIM + flamm(r, this.num('mass'), this.edge()) - flamm(RM, this.num('mass'), this.edge()); }
  /** Point of the horn for height h and proper time tau. Its radius falls as 1/(1 + g h). */
  private spot(h: number, tau: number, lift = 0): P3 { const g = Math.max(0.02, this.num('g')), k = 1 + g * h, r = RHO / k, F = (s: number) => { const w = Math.sqrt(Math.max(0, 1 - s * s)); return w + Math.log(s / (1 + w)); }, y = (F(g * RHO) - F(g * r)) / g, a = tau / RHO; return [HX + Math.sin(a) * (r + lift), HY + y, Math.cos(a) * (r + lift)]; }
  protected build(): void {
    const k = this.kit(); k.table(2.75, TY, 1.28, [0, 0, 0], { top: 'walnutGloss', legs: 'brassDark' });
    // rim of the funnel on four posts
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4, x = FX + Math.cos(a) * (RM + 0.012), z = Math.sin(a) * (RM + 0.012); k.lathe('brass', [[0.032, 0], [0.033, 0.008], [0.014, 0.022], [0.0095, 0.05], [0.0095, RIM - TY - 0.06], [0.016, RIM - TY - 0.035], [0.016, RIM - TY - 0.012]], [x, TY, z], { seg: 20 }); }
    k.lathe('brass', [[RM - 0.004, -0.012], [RM + 0.026, -0.012], [RM + 0.03, -0.004], [RM + 0.026, 0.006], [RM - 0.004, 0.006], [RM - 0.004, -0.012]], [FX, RIM, 0], { seg: 144 }); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; k.box('black', i % 6 ? 0.008 : 0.018, 0.0006, 0.0012, [FX + Math.cos(a) * (RM + 0.012), RIM + 0.0063, Math.sin(a) * (RM + 0.012)], { bevel: 0, r: [0, -a, 0] }); }
    k.lathe('marbleBlack', [[0.38, 0], [0.39, 0.01], [0.39, 0.03], [0.38, 0.04], [0, 0.04]], [HX, TY, 0], { seg: 96 }); k.lathe('brass', [[RHO + 0.004, 0.04], [RHO + 0.03, 0.04], [RHO + 0.026, 0.052], [RHO + 0.004, 0.056]], [HX, TY, 0], { seg: 96 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.box('brass', 0.005, 0.0012, 0.032, [HX + Math.sin(a) * 0.345, TY + 0.0405, Math.cos(a) * 0.345], { bevel: 0, r: [0, a, 0] }); }
    // the pole: the same throw as everybody sees it
    k.lathe('brass', [[0.05, 0], [0.052, 0.01], [0.02, 0.024], [0.012, 0.045]], [PX, TY, 0], { seg: 28 }); k.cyl('steel', 0.006, HMAX + 0.06, [PX, HY + HMAX / 2 - 0.01, 0], { seg: 14 }); k.sphere('brass', 0.013, [PX, HY + HMAX + 0.025, 0]); k.box('ivory', 0.034, HMAX, 0.004, [PX + 0.038, HY + HMAX / 2, -0.004], { bevel: 0.001 }); for (const y of [0.02, HMAX - 0.02]) k.rod('brass', [PX, HY + y, -0.004], [PX + 0.03, HY + y, -0.004], 0.004, 8);
    for (let i = 0; i <= 40; i++) k.box('black', i % 5 ? 0.008 : 0.016, 0.0012, 0.0005, [PX + 0.0215 + (i % 5 ? 0.004 : 0.008), HY + (i * HMAX) / 40, -0.0018], { bevel: 0 });
    k.label(L('КРИВИЗНА ПРОСТРАНСТВА', 'CURVED SPACE'), [FX, TY - 0.0235, 0.6415], 0.026, { font: 'serif', weight: 700 }); k.label(L('КРИВИЗНА ВРЕМЕНИ', 'CURVED TIME'), [HX + 0.1, TY - 0.0235, 0.6415], 0.026, { font: 'serif', weight: 700 }); k.label(L('будущее', 'future'), [HX, TY + 0.0405, 0.345], 0.028, { font: 'serif', italic: true, r: [-Math.PI / 2, 0, 0], align: 'left' }); this.addKit(k);

    const fl = (r: N): N => { const a = this.body.mul(this.body).mul(this.body).div(this.rs), out = (q: N) => sqrt(this.rs.mul(q.sub(this.rs).max(0))).mul(2), cap = (q: N) => sqrt(a.sub(q.mul(q)).max(0)).negate(); return select(r.greaterThanEqual(this.body).or(this.body.lessThan(this.rs.mul(1.001))), out(r), out(this.body).add(cap(r)).sub(cap(this.body))); };
    const r0 = select(this.body.greaterThan(this.rs.mul(1.001)), float(0.002), this.rs), funnel = new ParamSurface({ nu: 60, nv: 120, film: true, front: 0x2c5f78, back: 0x2c5f78, metal: 0, rough: 0.15, fn: (u, v) => { const r = mix(r0, float(RM), u.mul(u)), a = v.mul(TAU); return vec3(cos(a).mul(r), fl(r).sub(fl(float(RM))), sin(a).mul(r)); } });
    funnel.opacity.value = 0.5; funnel.mesh.position.set(FX, RIM, 0); this.add(funnel.mesh);
    const horn = new ParamSurface({ nu: 48, nv: 96, film: true, front: 0x7a4a24, back: 0x7a4a24, metal: 0, rough: 0.15, fn: (u, v) => { const g = this.g.max(0.02), h = u.mul(HMAX), r = float(RHO).div(g.mul(h).add(1)), F = (s: N) => { const w = sqrt(float(1).sub(s.mul(s)).max(0)); return w.add(log(s.div(w.add(1)))); }, y = F(g.mul(RHO)).sub(F(g.mul(r))).div(g), a = v.mul(TAU); return vec3(sin(a).mul(r), y, cos(a).mul(r)); } });
    horn.opacity.value = 0.5; horn.mesh.position.set(HX, HY, 0); this.add(horn.mesh);
    this.mesh = new Lines(6200, { width: 0.0019, additive: false, minPx: 1.1 }); this.add(this.mesh.mesh); this.horn = new Lines(3600, { width: 0.0019, additive: false, minPx: 1.1 }); this.add(this.horn.mesh);
    this.rays = new Lines(9000, { width: 0.0075, color: (c, _a, w) => c.mul(smoothstep(0.93, 1, sin(w.mul(34).sub(this.now.mul(2)))).mul(1.1).add(0.75)) }); this.add(this.rays.mesh);
    this.path = new Lines(900, { width: 0.009, color: (c, _a, w) => c.mul(select(w.lessThan(this.now), exp(w.sub(this.now).mul(1.6)).mul(1.1).add(0.55), float(0.16))) }); this.add(this.path.mesh); this.defer(() => { for (const l of [this.mesh, this.horn, this.rays, this.path]) l.dispose(); funnel.dispose(); horn.dispose(); });
    const lib = this.ctx.lib, unit = new THREE.SphereGeometry(1, 48, 32); this.star = new THREE.Mesh(unit, lib.glow(0xffb45a, 0.9)); this.hole = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), lib.get('black')); this.throat = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 10, 72).rotateX(Math.PI / 2), lib.get('brass')); this.add(this.star); this.add(this.hole); this.add(this.throat);
    const l = this.kit(); l.box('brassDark', 0.05, 0.016, 0.034, [0, 0.014, 0]); l.cyl('brass', 0.014, 0.05, [0.005, 0.034, 0], { r: [0, 0, Math.PI / 2], seg: 24 }); l.cyl('lampWarm', 0.009, 0.004, [0.031, 0.034, 0], { r: [0, 0, Math.PI / 2] }); l.sphere('walnutGloss', 0.013, [-0.018, 0.058, 0], 16); l.cyl('brass', 0.004, 0.02, [-0.018, 0.045, 0]); this.lamp = l.build('lamp'); this.root.add(this.lamp);
    this.handle(this.lamp, 'z', 0.07, L('двигать лампу', 'move the lamp'), (v) => this.params.set('aim', THREE.MathUtils.clamp(v.z, -0.45, 0.45)), { onWheel: (s, f) => this.params.set('aim', this.num('aim') + s * (f ? 0.001 : 0.01)) });
    const red = lib.solid(0xc2261c, 0.22), b = this.kit(); b.sphere(red, 0.015, [0, 0, 0], 24); this.ball = b.build('ball'); this.root.add(this.ball); const q = this.kit(); q.sphere(red, 0.022, [0, 0, 0], 28); this.real = q.build('real'); this.real.position.set(PX, HY, 0); this.root.add(this.real);
    this.handle(this.real, 'y', 0.06, L('поднять и отпустить', 'lift and let go'), (v) => { this.params.set('h0', THREE.MathUtils.clamp(v.y - HY, 0, 0.75)); }, { onPress: () => { this.held = true; this.params.set('v', 0); }, onRelease: () => { this.held = false; this.start(); } });
    const x = this.kit(); x.cyl('steel', 0.0035, 1, [0, 0.5, 0], { seg: 10 }); this.axle = x.build('axle'); this.axle.position.set(HX, HY - 0.02, 0); this.root.add(this.axle);
    this.turnable(horn.mesh, 0.3, L('тяготение', 'gravity'), (a) => this.params.set('g', this.num('g') + a * 0.4)); this.glow(0xffc890, 1.0, 2, [0, 1.75, 0.5]); this.start();
  }
  private start(): void { this.tau = 0; this.wait = 0; this.dirtyB = true; }
  private drawFunnel(): void {
    const rs = this.num('mass'), R = this.edge(), star = this.params.str('kind') === 'star', r0 = star ? 0 : rs, m = this.mesh.begin(), P = (r: number, a: number): P3 => [FX + Math.cos(a) * r, this.depth(r) + 0.0015, Math.sin(a) * r]; this.rs.value = rs; this.body.value = R;
    m.color(0xc08a3c, 0.34); for (let i = Math.ceil((r0 + 0.004) / 0.04); i * 0.04 < RM - 0.01; i++) { const n = 72; for (let j = 0; j <= n; j++) { const q = P(i * 0.04, (j / n) * TAU); if (j) m.to(...q); else m.move(...q); } }
    for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU, n = 30, from = star ? (i % 3 ? 0.08 : 0.002) : rs; for (let j = 0; j <= n; j++) { const q = P(from + (RM - from) * (j / n) ** 2, a); if (j) m.to(...q); else m.move(...q); } } m.end();
    this.star.visible = star; this.hole.visible = this.throat.visible = !star; const yb = this.depth(star ? 0.001 : rs); this.star.scale.setScalar(0.05 + rs * 0.25); this.star.position.set(FX, yb + 0.05 + rs * 0.25, 0); this.hole.scale.setScalar(rs); this.hole.position.set(FX, yb, 0); this.throat.scale.setScalar(rs); this.throat.position.set(FX, yb, 0);
    // amber: straightest lines of the surface; blue: light with the curvature of time added
    const b = this.num('aim'), K = this.rays.begin(), x0 = -Math.sqrt(RM * RM - b * b); this.lamp.position.set(FX + x0 - 0.03, RIM + 0.006, b);
    const walk = (z0: number, c: number, kk: number): void => { const X = -Math.sqrt(RM * RM - z0 * z0), J = -z0, s: [number, number, number] = [RM - 1e-4, X / RM, Math.atan2(z0, X)]; K.color(c, kk); K.move(FX + X, RIM + 0.004, z0, 0); let len = 0; for (let i = 0; i < 1500; i++) { flammStep(s, J, rs, R, 0.004); len += 0.004; if (s[0] >= RM || s[0] < r0 * 1.0005 + 1e-4) break; if (i % 3 === 0) K.to(FX + Math.cos(s[2]) * s[0], this.depth(s[0]) + 0.005, Math.sin(s[2]) * s[0], len); } };
    for (const d of [-0.12, -0.08, -0.04, 0.04, 0.08, 0.12]) if (Math.abs(b + d) < 0.56) walk(b + d, 0xff9a3c, 0.2); walk(b, 0xffa040, 1);
    if (this.params.bool('light')) { const p = photonPath(x0, b, 1, 0, rs, RM, { step: 0.03, max: 1400 }); K.color(0x48c8ff, 0.95); let len = 0; for (let i = 0; i < p.n; i++) { const X = p.pts[i * 2], Z = p.pts[i * 2 + 1], r = Math.hypot(X, Z); if (r < (star ? R : rs) || r > RM * 1.01) { if (i > 3) break; } if (i) len += Math.hypot(X - p.pts[i * 2 - 2], Z - p.pts[i * 2 - 1]); const q: P3 = [FX + X, this.depth(Math.min(RM, r)) + 0.008, Z]; if (i) K.to(...q, len); else K.move(...q, 0); } }
    K.end(); this.dirtyA = false;
  }
  private height(tau: number): number { return fallHeight(this.num('h0'), this.num('v'), this.num('g'), tau); }
  private drawHorn(): void {
    const g = this.num('g'); this.g.value = g; const m = this.horn.begin().color(0xd09a48, 0.42); for (let i = 0; i <= 16; i++) { const n = 64; for (let j = 0; j <= n; j++) { const q = this.spot(i * 0.05, (j / n) * TAU * RHO, 0.001); if (j) m.to(...q); else m.move(...q); } } for (let i = 0; i < 24; i++) for (let j = 0; j <= 20; j++) { const q = this.spot((j / 20) * HMAX, (i / 24) * TAU * RHO, 0.001); if (j) m.to(...q); else m.move(...q); } m.end();
    this.end = 0; const st = 0.008, K = this.path.begin().color(0xff5a30); K.move(...this.spot(this.num('h0'), 0, 0.003), 0); for (let i = 1; i < 800; i++) { const t = i * st, h = this.height(t); if (h < 0 || h > HMAX || t > 5) break; this.end = t; K.to(...this.spot(h, t, 0.003), t); } K.end(); this.axle.scale.y = this.spot(HMAX, 0)[1] - HY + 0.035; this.dirtyB = false;
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'g' || k === 'v' || k === 'h0') this.start(); else this.dirtyA = true; }
  protected onAction(): void { this.params.set('v', 0); if (this.num('h0') < 0.2) this.params.set('h0', 0.55); this.start(); }
  protected onReset(): void { this.dirtyA = true; this.start(); }
  protected tick(dt: number): void { if (this.held) return; if (this.tau < this.end) { this.tau = Math.min(this.end, this.tau + dt * 0.42); if (this.tau >= this.end && this.height(this.end + 0.02) <= 0.01) this.ctx.audio.blip(this.real.getWorldPosition(new THREE.Vector3()), { freq: 190, dur: 0.08, gain: 0.12 }); } else if ((this.wait += dt) > 1.3) { this.tau = 0; this.wait = 0; } }
  protected frame(_dt: number, _i: FrameInfo): void {
    if (this.dirtyA) this.drawFunnel(); if (this.dirtyB) this.drawHorn(); this.now.value = this.tau; const h = this.held ? this.num('h0') : THREE.MathUtils.clamp(this.height(this.tau), 0, HMAX); this.real.position.y = HY + h + 0.004; this.ball.position.set(...this.spot(h, this.tau, 0.012));
  }
}
