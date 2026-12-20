import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, L10n, ParamValue } from '../../core/types';
import { at, bent, circle, cycloidPath, line, onCycloid, times, type P2 } from '../../science/descent';
import { Balls, Rods } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write } from './common';

const W = 2.3, X0 = -1.15, Y0 = 2.02, N = 72, ROLL = 5 / 7, RB = 0.034, BASE = 0.62, SLOTS = 4, Z = [-0.2, -0.06, 0.08, 0.22];
const NAMES: L10n[] = [L('прямая', 'straight'), L('окружность', 'circle'), L('циклоида', 'cycloid'), L('ваша', 'yours')], TINT = [0x8c8577, 0x2a7590, 0xd09a3a, 0xb0341f];

/** Four balls start together: the winner is neither the shortest way nor the steepest. */
export class Brachistochrone extends Experiment {
  private rails!: Rods; private balls!: Balls; private screen!: Screen; private grip!: THREE.Group; private c: P2 = [1.2, -0.95]; private paths: P2[][] = []; private clocks: number[][] = []; private from: number[] = [0, 0, 0, 0]; private now = -1.2; private dirty = true; private rung: boolean[] = []; private bells!: THREE.InstancedMesh; private swing = [0, 0, 0, 0];

  constructor() {
    super({
      id: 'brachistochrone', wing: 'mathart', title: L('Самый быстрый спуск', 'The fastest way down'), category: 'exact', size: { w: 2.9, d: 1.1, h: 2.3 }, console: { x: 1.95, z: 0.95, rot: -0.42 }, view: { x: -0.1, z: 2.35, look: 1.42 }, spot: 0.5,
      card: {
        summary: L('Четыре шарика стартуют вместе и катятся в одну и ту же точку. Прямая короче всех, но приходит последней. Побеждает кривая, которую рисует гвоздь на ободе катящегося колеса. Эту задачу Бернулли задал всей Европе в 1696 году, Ньютон решил её за ночь.', 'Four balls start together and roll to the same point. The straight way is the shortest, yet it arrives last. The winner is the curve drawn by a nail on the rim of a rolling wheel. Bernoulli set this problem to all of Europe in 1696, and Newton solved it overnight.'),
        change: L('Изогните красную дорожку за ручку и попробуйте обогнать золотую. Опустите финиш. В режиме «равное время» шарики стартуют с разной высоты.', 'Bend the red track by its handle and try to beat the golden one. Lower the finish. In the “equal time” mode the balls start from different heights.'),
        observe: L('Золотой шарик сначала почти падает, зато быстро набирает скорость и потом даже едет вверх. Обогнать его нельзя, можно лишь приблизиться. С разной высоты по золотой кривой до дна катятся ровно одинаковое время.', 'The golden ball almost falls at first, but it gains speed early and later even climbs. It cannot be beaten, only approached. From different heights on the golden curve the way to the bottom takes exactly the same time.'),
        math: L('v = √(2·g·h·5/7) для катящегося шара\nT = ∫ ds/v, ищем наименьшее\nОтвет: x = R(θ − sin θ)\n       y = −R(1 − cos θ)\nT = θ·√(7R/5g)\nДо дна с любой высоты: π·√(7R/5g)', 'v = √(2·g·h·5/7) for a rolling ball\nT = ∫ ds/v, find the smallest\nAnswer: x = R(θ − sin θ)\n        y = −R(1 − cos θ)\nT = θ·√(7R/5g)\nTo the bottom from any height: π·√(7R/5g)'),
        limits: L('Трения о воздух нет, шарик не проскальзывает, его размер мал по сравнению с изгибом дорожки. По умолчанию время замедлено втрое.', 'There is no air drag, the ball does not slip and its size is small compared with the bends of the track. By default time runs three times slower.'),
      },
      params: {
        mode: { type: 'enum', label: L('Опыт', 'Test'), default: 'race', options: [{ value: 'race', label: L('гонка', 'race') }, { value: 'equal', label: L('равное время', 'equal time') }] },
        drop: { type: 'number', label: L('Спуск', 'Drop'), min: 0.2, max: 1.1, default: 0.6, unit: L('м', 'm'), digits: 2 },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.1, max: 1, default: 0.33, log: true, digits: 2 },
        place: { type: 'enum', label: L('Где', 'Where'), default: 'earth', options: [{ value: 'earth', label: L('Земля', 'Earth') }, { value: 'moon', label: L('Луна', 'Moon') }, { value: 'jupiter', label: L('Юпитер', 'Jupiter') }] },
        go: { type: 'action', label: L('Старт', 'Start') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.block('marbleBlack', 2.85, 0.07, 0.82, [0, 0, 0], { bevel: 0.012 }); k.block('walnut', 2.65, 0.5, 0.6, [0, 0.07, 0], { bevel: 0.014 }); k.block('walnutGloss', 2.73, 0.05, 0.68, [0, 0.57, 0], { bevel: 0.01 }); k.collider('box', [0, 0.32, 0], [2.85, 0.64, 0.82]); k.collider('box', [0, 1.3, 0], [2.6, 1.5, 0.6]);
    for (const s of [-1, 1]) for (const z of [-0.27, 0.29]) { k.lathe('brass', [[0.032, BASE], [0.032, BASE + 0.01], [0.014, BASE + 0.03], [0.011, BASE + 0.06]], [s * (W / 2 + 0.07), 0, z], { seg: 24 }); k.rod('brass', [s * (W / 2 + 0.07), BASE, z], [s * (W / 2 + 0.07), 2.16, z], 0.011); k.sphere('brass', 0.02, [s * (W / 2 + 0.07), 2.175, z], 18); } k.block('walnutGloss', 0.07, 0.09, 0.62, [X0 - 0.07, Y0 - 0.05, 0.01], { bevel: 0.008 }); k.rod('brass', [W / 2 + 0.07, 2.14, -0.27], [W / 2 + 0.07, 2.14, 0.29], 0.008); k.rod('brass', [X0 - 0.07, 2.14, -0.27], [X0 - 0.07, 2.14, 0.29], 0.008);
    k.block('enamelBlack', W + 0.1, 1.36, 0.018, [0, BASE + 0.06, -0.3], { bevel: 0.004 }); for (const y of [BASE + 0.06, BASE + 1.42]) k.box('brass', W + 0.13, 0.014, 0.028, [0, y, -0.3], { bevel: 0.003 });
    screenCase(k, 1.5, 0.3, [0, 0.33, 0.312], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(1.5, 0.3, 950, 20); this.screen.mesh.position.set(0, 0.33, 0.3145); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.rails = new Rods(SLOTS * (2 * N + 40), { metal: 1, rough: 0.24, detail: 8 }); this.balls = new Balls(SLOTS, { metal: 0.9, rough: 0.12, detail: 32 }); this.root.add(this.rails.mesh, this.balls.mesh); const b = new THREE.LatheGeometry([[0, 0.03], [0.008, 0.03], [0.016, 0.024], [0.02, 0.006], [0.028, -0.012], [0.026, -0.012], [0.017, 0.006]].map((q) => new THREE.Vector2(...q)), 26); this.bells = new THREE.InstancedMesh(b, this.ctx.lib.get('gold'), SLOTS); this.bells.frustumCulled = false; this.root.add(this.bells); this.defer(() => b.dispose());
    const g = this.kit(); g.sphere('enamelRed', 0.03, [0, 0, 0.03], 22); g.torus('brass', 0.034, 0.005, [0, 0, 0.03], { r: [Math.PI / 2, 0, 0], seg: 34 }); this.grip = g.build('grip'); this.root.add(this.grip); this.handle(this.grip, 'xy', 0.07, L('Изогнуть красную дорожку', 'Bend the red track'), (p) => { const u: P2 = [p.x - X0, p.y - Y0]; this.c = [THREE.MathUtils.clamp(2 * (u[0] - W / 4), -0.1, W), THREE.MathUtils.clamp(2 * (u[1] + this.num('drop') / 4), -2.1, -0.06)]; this.dirty = true; this.now = -0.6; });
    const s = new THREE.Object3D(); s.position.set(X0, Y0, 0); this.root.add(s); this.touch({ object: s, radius: 0.22, cursor: 'press', hint: L('Отпустить шарики', 'Release the balls'), reach: 4, onPress: () => this.start() });
  }
  private g(): number { return { earth: 9.81, moon: 1.62, jupiter: 24.8 }[this.params.str('place')]! * ROLL; }
  private start(): void { this.now = -0.35; this.rung = []; this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(X0, Y0, 0)), { freq: 520, dur: 0.08, gain: 0.15, noise: true, q: 3 }); }
  private lay(): void {
    this.dirty = false; const d = this.num('drop'), equal = this.params.str('mode') === 'equal', G = this.g(); this.from = [0, 0, 0, 0];
    if (equal) { const R = Math.min(W / Math.PI, 0.62), p = Array.from({ length: N + 1 }, (_, i) => onCycloid(R, (Math.PI * i) / N)); this.paths = Z.map(() => p); this.from = [0, 18, 34, 50]; } else { const floor = (p: P2[]): P2[] => p.map(([x, y]) => [x, Math.max(y, -(Y0 - BASE - 0.1))]); this.paths = [line(W, d, N), circle(W, d, N), cycloidPath(W, d, N), bent(W, d, this.c, N)].map(floor); } this.clocks = this.paths.map((p, i) => times(p, G, this.from[i]));
    const c = new THREE.Color(), grey = new THREE.Color(0xb98f48); let n = 0; this.paths.forEach((p, i) => { c.set(equal ? TINT[2] : TINT[i]); for (const s of [-1, 1]) for (let j = 0; j < N; j++) { const a = p[j], b = p[j + 1]; this.rails.set(n, X0 + a[0], Y0 + a[1], Z[i] + s * 0.02, X0 + b[0], Y0 + b[1], Z[i] + s * 0.02, 0.0052); this.rails.color(n++, c); } for (let j = 0; j <= N; j += 12) { const a = p[j], x = X0 + a[0], y = Y0 + a[1]; this.rails.set(n, x, y, Z[i] - 0.02, x, y, Z[i] + 0.02, 0.004); this.rails.color(n++, grey); this.rails.set(n, x, BASE, Z[i], x, y, Z[i], 0.0034); this.rails.color(n++, grey); } }); this.rails.count = n; this.rails.flush(); const e = this.paths[3][Math.round(N / 2)]; this.grip.position.set(X0 + e[0], Y0 + e[1], Z[3] + 0.03); this.grip.visible = !equal; this.screen.invalidate();
  }
  protected onParam(key: string, _v: ParamValue): void { if (key !== 'pace') { this.dirty = true; this.now = -1; this.rung = []; } }
  protected onAction(): void { this.start(); }
  protected onReset(): void { this.c = [1.2, -0.95]; this.dirty = true; this.now = -1.2; this.rung = []; }
  protected getState(): unknown { return { c: this.c.map((x) => +x.toFixed(3)) }; }
  protected setState(s: any): void { if (Array.isArray(s?.c) && s.c.length === 2 && s.c.every(Number.isFinite) && s.c[1] < 0) { this.c = s.c; this.dirty = true; } }
  protected tick(dt: number): void {
    if (this.dirty) return; this.now += dt * (this.now < 0 ? 1 : this.num('pace')); const E = this.clocks.map((q) => q[N]); E.forEach((e, i) => { this.swing[i] *= Math.exp(-dt * 1.6); if (this.now >= e && !this.rung[i]) { this.rung[i] = true; this.swing[i] = 1; this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(X0 + W, 1.4, 0)), { freq: [1046, 1318, 1568, 2093][i], dur: 1.1, gain: 0.14 }); } }); const m = Math.max(...E.filter(Number.isFinite), 0.5); if (this.now > m + 4 * this.num('pace')) { this.now = -0.8; this.rung = []; }
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty) this.lay(); const c = new THREE.Color(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), equal = this.params.str('mode') === 'equal', X = new THREE.Vector3(1, 0, 0); this.paths.forEach((p, i) => {
      const s = this.now <= 0 ? { p: p[this.from[i]], i: this.from[i] } : at(p, this.clocks[i], this.now), j = Math.min(N - 1, Math.floor(s.i)), a = p[j], b = p[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, h = Math.sqrt(RB * RB - 0.02 * 0.02) + 0.004; this.balls.set(i, X0 + s.p[0] + nx * h, Y0 + s.p[1] + ny * h, Z[i], RB); this.balls.color(i, c.set(equal ? [0xd8c8a0, 0x2a7590, 0xb0341f, 0x2e7a4a][i] : TINT[i])); const e = p[N]; q.setFromAxisAngle(X, Math.sin(this.time * 24) * this.swing[i] * 0.7); M.compose(new THREE.Vector3(X0 + e[0] + 0.07, Y0 + e[1] + 0.1, Z[i]), q, new THREE.Vector3(1.2, 1.2, 1.2)); this.bells.setMatrixAt(i, M);
    }); this.balls.count = SLOTS; this.balls.flush(); this.bells.instanceMatrix.needsUpdate = true;
    this.screen.draw(dt, (g, w, h) => {
      const E = this.clocks.map((x) => x[N]), order = [0, 1, 2, 3].sort((a, b) => E[a] - E[b]); write(g, Math.max(0, Math.min(this.now, 99)).toFixed(2), w * 0.115, h * 0.42, h * 0.4, INK.white, { align: 'center', weight: 700 }); write(g, t(L('секунд', 'seconds')), w * 0.115, h * 0.82, h * 0.12, INK.text, { align: 'center' });
      const top = Math.max(...E.filter(Number.isFinite), 0.1), x0 = w * 0.43, ww = w * 0.43; E.forEach((e, i) => { const y = h * (0.16 + i * 0.23), hex = `#${c.set(equal ? [0xd8c8a0, 0x2a7590, 0xb0341f, 0x2e7a4a][i] : TINT[i]).multiplyScalar(1.4).getHexString()}`, done = this.now >= e; write(g, equal ? `${t(L('высота', 'height'))} ${((this.paths[i][this.from[i]][1] - this.paths[i][N][1]) * 100).toFixed(0)} ${t(L('см', 'cm'))}` : t(NAMES[i]), w * 0.41, y, h * 0.17, INK.text, { align: 'right' }); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x0, y - h * 0.06, ww, h * 0.12); g.fillStyle = hex; g.fillRect(x0, y - h * 0.06, ww * Math.max(0, Math.min(Number.isFinite(e) ? e : top, this.now)) / top, h * 0.12); write(g, Number.isFinite(e) ? (done ? e.toFixed(3) : '…') : t(L('застрял', 'stuck')), w * 0.975, y, h * 0.18, done && !equal && order[0] === i ? INK.amber : INK.white, { align: 'right', weight: 700 }); });
    }, info.distance < 7);
  }
  protected onDispose(): void { this.rails.dispose(); this.balls.dispose(); }
}
