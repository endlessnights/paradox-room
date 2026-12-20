import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { ATTRACTORS, orbit, rk4 } from '../../science/attractors';
import { Lines, Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { ramp } from '../../visual/color';
import { sci } from './common';

const D = ATTRACTORS.lorenz, S = 0.0415, BASE = 0.6, CY = BASE + 0.12, NICHE = 1.42, TALL = 3.3, MAXP = 60, ORBIT = 15000, DT = 0.004, TRAIL = 190;

/** The Lorenz butterfly, two metres tall, in a dark apse; one can ride on it. */
export class Lorenz extends Experiment {
  private spin = new THREE.Group(); private body!: Lines; private swarm!: Trails; private pair!: Trails; private dots!: Sparks; private p = [10, 28, 8 / 3]; private pts = Array.from({ length: MAXP }, () => new Float64Array(3)); private a = new Float64Array(3); private b = new Float64Array(3);
  private acc = 0; private pushT = 0; private angle = 0.5; private fly = 0; private dirty = true; private screen!: Screen; private log: number[] = []; private logT = 0; private since = 0; private apart = 0; private o = new Float64Array(3); private at = new THREE.Vector3(); private dir = new THREE.Vector3(0, 0, 1); private up = new THREE.Vector3(0, 1, 0);
  constructor() {
    super({
      id: 'lorenz', wing: 'chaos', title: L('Аттрактор Лоренца', 'The Lorenz attractor'), category: 'exact', size: { w: 3, d: 2.9, h: 3.5 }, console: { x: 1.55, z: 1.55, rot: -0.45 }, view: { x: -0.1, z: 3.3, look: 1.72 }, spot: 0.1, sound: { kind: 'deep', gain: 0.35, pitch: 1.1 },
      card: {
        summary: L('В 1963 году метеоролог Эдвард Лоренц упростил погоду до трёх чисел и обнаружил, что прогноз всё равно невозможен. Траектория вечно кружит между двумя крыльями и нигде не повторяется.', 'In 1963 the meteorologist Edward Lorenz reduced the weather to three numbers and found that a forecast was still impossible. The path circles between two wings for ever and never repeats itself.'),
        change: L('Поверните скульптуру рукой. Меняйте нагрев ρ: ниже 24 крылья гаснут, и всё успокаивается в одной точке. Клавиша V сажает вас верхом на траекторию.', 'Turn the sculpture by hand. Change the heating ρ: below 24 the wings die and everything settles in one point. Press V to ride along a trajectory.'),
        observe: L('Белая и голубая искры стартуют почти из одной точки. Они летят вместе, пока вдруг не выберут разные крылья. Форма при этом остаётся прежней: погоду предсказать нельзя, а климат можно.', 'The white and the blue spark start from almost the same point. They fly together until they suddenly choose different wings. The shape stays the same all the while: the weather cannot be foretold, the climate can.'),
        math: L('x′ = σ(y − x)\ny′ = x(ρ − z) − y\nz′ = xy − βz\nКлассика: σ = 10, ρ = 28, β = 8/3\nПоказатель Ляпунова λ ≈ 0.906:\nошибка ×10 за 2.5 единицы времени', 'x′ = σ(y − x)\ny′ = x(ρ − z) − y\nz′ = xy − βz\nClassic: σ = 10, ρ = 28, β = 8/3\nLyapunov exponent λ ≈ 0.906:\nthe error grows tenfold in 2.5 time units'),
        limits: L('Уравнения решаются точно в пределах машинных чисел (Рунге-Кутта 4). Но это не модель настоящей атмосферы: так ведёт себя тонкий слой жидкости, подогретый снизу, и то лишь при слабом нагреве.', 'The equations are solved as precisely as computer numbers allow (Runge-Kutta 4). But this is no model of the real atmosphere: it describes a thin layer of fluid heated from below, and only for weak heating.'),
      },
      params: {
        sigma: { type: 'number', label: L('σ вязкость', 'σ viscosity'), min: 1, max: 20, default: 10, digits: 1 },
        rho: { type: 'number', label: L('ρ нагрев', 'ρ heating'), min: 0.5, max: 60, default: 28, digits: 1 },
        beta: { type: 'number', label: L('β форма', 'β shape'), min: 0.5, max: 5, default: 2.667, digits: 2 },
        count: { type: 'number', label: L('Траекторий', 'Trajectories'), min: 0, max: MAXP, default: 34, step: 1, digits: 0 },
        digits: { type: 'number', label: L('Разница 10⁻ⁿ', 'Gap 10⁻ⁿ'), min: 1, max: 12, default: 4, step: 1, digits: 0 },
        spin: { type: 'number', label: L('Вращение', 'Rotation'), min: -0.6, max: 0.6, default: 0.07, unit: L('рад/с', 'rad/s'), digits: 2 },
        body: { type: 'bool', label: L('Полная форма', 'Whole shape'), default: true },
        pair: { type: 'action', label: L('Пара заново', 'Restart pair') },
        burst: { type: 'action', label: L('Из точки', 'From a point') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), dark = this.ctx.lib.solid(0x07080c, 0.55, 0.1);
    // round base and the apse behind it
    k.lathe('steelDark', [[1.3, 0], [1.3, 0.03]], [0, 0, 0], { seg: 96 }); k.lathe('marbleBlack', [[0, 0.03], [1.36, 0.03], [1.38, 0.05], [1.38, 0.12], [1.33, 0.15], [1.28, 0.17], [1.28, 0.26], [1.3, 0.29], [1.3, 0.32], [1.27, 0.335], [0, 0.335]], [0, 0, 0], { seg: 110 }); k.torus('brass', 1.285, 0.008, [0, 0.275, 0], { seg: 120 }); k.torus('brass', 1.12, 0.004, [0, 0.336, 0], { seg: 120, sides: 6 }); k.collider('cylinder', [0, 0.17, 0], [1.36, 0.34, 1.36]);
    const a0 = Math.PI * 0.97, a1 = Math.PI * 2.03, seg = 14, wall = (r: number, flip: boolean, mat: any) => k.surface(mat, (u, v) => { const a = a0 + (a1 - a0) * (flip ? 1 - u : u); return [Math.cos(a) * r, 0.02 + v * (TALL - 0.02), Math.sin(a) * r]; }, 64, 1, [4.6, 3.2]); wall(NICHE, false, dark); wall(NICHE + 0.045, true, 'walnut');
    for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a), edge = i === 0 || i === seg; k.box(edge ? 'brass' : 'brassDark', edge ? 0.075 : 0.02, TALL, edge ? 0.03 : 0.012, [c * (NICHE + (edge ? 0.022 : 0.05)), TALL / 2, s * (NICHE + (edge ? 0.022 : 0.05))], { r: [0, -a, 0], bevel: 0.003 }); if (!edge) k.box('brassDark', 0.004, TALL - 0.12, 0.005, [c * (NICHE - 0.003), TALL / 2, s * (NICHE - 0.003)], { r: [0, -a, 0], bevel: 0 }); if (i < seg) { const b = a0 + ((a1 - a0) * (i + 0.5)) / seg; k.collider('box', [Math.cos(b) * (NICHE + 0.03), TALL / 2, Math.sin(b) * (NICHE + 0.03)], [0.08, TALL, 0.35], [0, -b, 0]); } }
    for (const [y, r] of [[TALL, 0.02], [0.05, 0.02]]) k.torus('brass', NICHE + 0.022, r, [0, y, 0], { r: [0, -a0, 0], arc: a1 - a0, seg: 90, sides: 10 });
    k.label(L('E. N. LORENZ · 1963 · ДЕТЕРМИНИРОВАННОЕ НЕПЕРИОДИЧЕСКОЕ ТЕЧЕНИЕ', 'E. N. LORENZ · 1963 · DETERMINISTIC NONPERIODIC FLOW'), [0, 0.215, 1.2825], 0.036, { font: 'serif', weight: 700 });
    // stem with a crown that "holds" the attractor
    k.lathe('brass', [[0.2, 0.335], [0.2, 0.35], [0.12, 0.37], [0.05, 0.42], [0.032, 0.5], [0.03, 0.56], [0.05, 0.59], [0.045, 0.61], [0, 0.62]], [0, 0, 0], { seg: 40 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.tube('brass', [[Math.cos(a) * 0.04, 0.59, Math.sin(a) * 0.04], [Math.cos(a) * 0.1, 0.6, Math.sin(a) * 0.1], [Math.cos(a) * 0.14, 0.64, Math.sin(a) * 0.14], [Math.cos(a) * 0.125, 0.7, Math.sin(a) * 0.125]], 0.004, { smooth: 12, sides: 7 }); }
    const SW = 0.62, SH = 0.27; k.tube('brass', [[-0.5, 0.33, 0.95], [-0.5, 0.46, 1.0], [-0.5, 0.56, 1.02]], 0.016, { smooth: 8 }); screenCase(k, SW, SH, [-0.5, 0.66, 1.08], [-0.5, 0.25, 0], { mat: 'brassDark', depth: 0.045 }); this.addKit(k);
    this.screen = new Screen(SW, SH, 1400, 12); this.screen.mesh.position.set(-0.5, 0.66, 1.08); this.screen.mesh.rotation.set(-0.5, 0.25, 0); this.add(this.screen.mesh);
    this.spin.position.y = CY; this.root.add(this.spin); const inner = new THREE.Group(); this.spin.add(inner);
    this.body = new Lines(ORBIT, { width: 0.0032, bright: 0.42, minPx: 1.1 }); this.add(this.body.mesh, inner); this.swarm = new Trails(MAXP, TRAIL, { width: 0.0075, life: 0.85, bright: 0.62 }); const c = new THREE.Color(); for (let i = 0; i < MAXP; i++) this.swarm.paint(i, ramp('ember', 0.55 + 0.35 * ((i * 0.618) % 1), c)); this.add(this.swarm.mesh, inner);
    this.pair = new Trails(2, 900, { width: 0.013, life: 3.6, bright: 0.8 }); this.pair.paint(0, 0xfff4dc); this.pair.paint(1, 0x3aa4ff); this.add(this.pair.mesh, inner); this.dots = new Sparks(MAXP + 2); this.add(this.dots.mesh, inner); this.glow(0xff8a3c, 2.2, 3.2, [0, 1.5, 0.25]);
    const grip = new THREE.Object3D(); grip.position.y = CY + 1.05; this.root.add(grip); this.turnable(grip, 0.85, L('повернуть', 'turn'), (r) => { this.angle += r * 0.6; }, { reach: 4 });
    this.insideView = { label: L('Верхом на траектории', 'Riding a trajectory'), fov: 84, update: (cam, dt) => { const s = this.a, q = this.o; D.flow(s, this.p, q); const v = new THREE.Vector3(q[1], q[2], q[0]).normalize(); this.dir.lerp(v, 1 - Math.exp(-dt * 7)).normalize(); this.place(s, this.at); const m = this.spin.matrixWorld; this.at.addScaledVector(this.dir, -0.13).addScaledVector(this.up, 0.045).applyMatrix4(m); cam.position.copy(this.at); cam.up.set(0, 1, 0); cam.lookAt(this.at.clone().add(this.dir.clone().transformDirection(m))); } };
    this.seed(); this.twin(); this.fly = 0;
  }
  /** Model coordinates to the local frame of the rotating group: y across, z up, x towards the visitor. */
  private place(s: ArrayLike<number>, out: THREE.Vector3): THREE.Vector3 { return out.set(s[1] * S, s[2] * S, s[0] * S); }
  private seed(): void { const { points, n } = orbit(D, this.p, 4000, 3); for (let i = 0; i < MAXP; i++) { const j = n ? Math.floor(((i + 0.5) / MAXP) * n) * 3 : 0; this.pts[i].set(n ? [points[j], points[j + 1], points[j + 2]] : [1, 1, 1]); } this.swarm.clear(); }
  private twin(): void { const s = Float64Array.from([2, 3, 21]); for (let i = 0; i < 900 + Math.random() * 900; i++) rk4(D.flow, s, this.p, DT); this.a.set(s); this.b.set(s); this.b[0] += 10 ** -this.num('digits'); this.log.length = 0; this.logT = this.since = this.apart = 0; this.pair.clear(); }
  private draw(): void { const { points: P, n } = orbit(D, this.p, ORBIT, 1, 1500); const c = new THREE.Color(), q = this.o; this.body.begin(); for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (i % 4 === 0) { D.flow([x, y, z], this.p, q); ramp('ember', 0.3 + Math.min(0.55, Math.hypot(q[0], q[1], q[2]) / 420), c); this.body.color(c); } if (i) this.body.to(y * S, z * S, x * S); else this.body.move(y * S, z * S, x * S); } this.body.end(); this.body.mesh.visible = this.params.bool('body') && n > 1; }
  protected onParam(k: string): void { if (k === 'sigma' || k === 'rho' || k === 'beta') { this.p = [this.num('sigma'), this.num('rho'), Math.abs(this.num('beta') - 2.667) < 0.002 ? 8 / 3 : this.num('beta')]; this.dirty = true; } else if (k === 'digits') this.twin(); else if (k === 'body') this.body.mesh.visible = this.params.bool('body'); else if (k === 'count') this.swarm.clear(); }
  protected onAction(k: string): void { if (k === 'pair') this.twin(); else { const b = [this.pts[0][0], this.pts[0][1], this.pts[0][2]]; this.pts.forEach((p) => p.set(b.map((v) => v + (Math.random() - 0.5) * 0.02))); this.swarm.clear(); } }
  protected onReset(): void { this.p = [10, 28, 8 / 3]; this.angle = 0.5; this.dirty = true; this.seed(); this.twin(); }
  protected getState(): unknown { return { a: +this.angle.toFixed(3) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.a)) this.angle = v.a; }
  protected tick(dt: number): void {
    this.angle += dt * this.num('spin'); this.acc += dt * D.pace; const n = this.num('count'); while (this.acc >= DT) { this.acc -= DT; for (let i = 0; i < n; i++) rk4(D.flow, this.pts[i], this.p, DT); rk4(D.flow, this.a, this.p, DT); rk4(D.flow, this.b, this.p, DT); }
    for (const s of [...this.pts, this.a, this.b]) if (!(Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) < 1e4)) s.set([1 + Math.random(), 1, 15]);
    this.pushT += dt; if (this.pushT > 1 / 160) { this.pushT = 0; for (let i = 0; i < n; i++) { const s = this.pts[i]; this.swarm.push(i, s[1] * S, s[2] * S, s[0] * S, this.time); } [this.a, this.b].forEach((s, i) => this.pair.push(i, s[1] * S, s[2] * S, s[0] * S, this.time)); } this.swarm.flush(this.time); this.pair.flush(this.time);
    const d = Math.hypot(this.a[0] - this.b[0], this.a[1] - this.b[1], this.a[2] - this.b[2]); this.since += dt; this.logT += dt; if (this.logT > 0.08 && this.log.length < 900) { this.logT -= 0.08; this.log.push(d); } if (d > 8) this.apart += dt; if (this.apart > 16 || this.since > 70) this.twin();
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty) { this.dirty = false; this.draw(); } this.spin.rotation.y = this.angle; const n = this.num('count'); this.dots.count = n + 2; const c = new THREE.Color(); for (let i = 0; i < n; i++) { const s = this.pts[i]; this.dots.set(i, s[1] * S, s[2] * S, s[0] * S, 0.013); this.dots.color(i, ramp('ember', 0.8, c)); } [this.a, this.b].forEach((s, i) => { this.dots.set(n + i, s[1] * S, s[2] * S, s[0] * S, 0.04); this.dots.color(n + i, c.set(i ? 0x4ab0ff : 0xfff0d4), 1.4); }); this.dots.flush();
    this.screen.draw(dt, (g, W, H) => { const f = H / 100, p = new Plot(g, { x: 30 * f, y: 18 * f, w: W - 37 * f, h: 55 * f }, { min: 0, max: Math.max(20, Math.ceil(this.since / 10) * 10), ticks: 5 }, { min: -12, max: 2, ticks: 4, format: (v) => (v ? `10${sci(10 ** v).split('10')[1] ?? ''}` : '1').replace('10', '10') }).frame('', 7.6 * f); g.font = `700 ${8.6 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.fillStyle = INK.text; g.fillText(t(L('расстояние между двумя искрами', 'distance between the two sparks')), 30 * f, 8 * f); p.line(this.log.length, (i) => [i * 0.08, Math.log10(Math.max(1e-13, this.log[i]))], INK.blue, 1.6 * f); p.line(2, (i) => [i ? 60 : 0, -this.num('digits') + (i ? (60 * 0.906) / Math.LN10 : 0)], 'rgba(255,180,74,.55)', f, false); g.fillStyle = INK.amber; g.fillText(t(L('наклон: показатель Ляпунова 0.906', 'slope: Lyapunov exponent 0.906')), 30 * f, 92 * f); }, info.distance < 6);
    void this.fly;
  }
  protected onDispose(): void { this.body.dispose(); this.swarm.dispose(); this.pair.dispose(); this.dots.dispose(); this.screen.dispose(); }
}
