import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';

const Y0 = 0.92, Y1 = 2.82, S = 0.56, HT = Y1 - Y0, N = 3;

/** A shaft whose floor is its ceiling: a ball falls for ever and gains energy out of nothing. */
export class EndlessFall extends Experiment {
  private ball: THREE.Mesh[] = []; private y = [2.2, 1.6, 1.1]; private v = [0, 0, 0]; private laps = 0; private path = 0; private screen!: Screen; private log: number[] = []; private acc = 0; private trail!: Trails; private glowDots!: Sparks;

  constructor() {
    super({
      id: 'endless-fall', wing: 'noneuclid', title: L('Вечное падение', 'The endless fall'), category: 'simplified', size: { w: 1.5, d: 1.3, h: 3.3 }, console: { x: 1.15, z: 0.95, rot: -0.35 }, view: { x: -0.15, z: 2.7, look: 1.65 }, spot: 0.4, sound: { kind: 'air', gain: 0.3, pitch: 1 },
      card: {
        summary: L('Пол шахты сшит с её потолком. Шар проваливается в пол, тут же появляется сверху и падает дальше, всё быстрее.', 'The floor of the shaft is sewn to its ceiling. The ball drops through the floor, appears at the top at once and goes on falling, faster and faster.'),
        change: L('Тяжесть, воздух, число шаров. Остановите падение и бросьте снова. Поверните тяжесть вверх.', 'Gravity, air, the number of balls. Stop the fall and drop again. Turn gravity upwards.'),
        observe: L('Без воздуха скорость растёт без предела, с воздухом выходит на постоянную. Энергия при этом берётся ниоткуда, и это повод задуматься: в настоящем мире тяжесть так не работает. Загляните в шахту сверху и снизу.', 'Without air the speed grows without limit, with air it settles at a constant value. The energy comes from nowhere, which is worth a thought: gravity in the real world does not work like that. Look into the shaft from above and from below.'),
        math: L('dv/dt = g − k·v·|v|\nПредельная скорость: v = √(g/k)\nРабота тяжести за круг: A = m·g·H ≠ 0\nЗначит, у такой силы нет\nпотенциальной энергии', 'dv/dt = g − k·v·|v|\nTerminal speed: v = √(g/k)\nWork of gravity per lap: A = m·g·H ≠ 0\nSo such a force has no\npotential energy'),
        limits: L('Вечный двигатель получается только потому, что программа оставила тяжесть одинаковой у обоих проёмов. Настоящая гравитация сгладила бы разницу: поле проходило бы и сквозь проём.', 'The perpetual motion works only because the program keeps gravity equal at both openings. Real gravity would even out the difference, for the field would pass through the opening as well.'),
      },
      params: {
        g: { type: 'number', label: L('Тяжесть', 'Gravity'), min: -15, max: 25, default: 9.8, unit: L('м/с²', 'm/s²'), digits: 1 },
        air: { type: 'number', label: L('Воздух', 'Air'), min: 0, max: 1, default: 0.12, digits: 2 },
        balls: { type: 'number', label: L('Шары', 'Balls'), min: 1, max: 3, default: 1, step: 1, digits: 0 },
        stop: { type: 'action', label: L('Бросить снова', 'Drop again') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), h = S / 2; k.cabinet(0.96, Y0 - 0.03, 0.96, [0, 0, 0], { top: 'marbleBlack' });
    for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box('brass', 0.035, HT + 0.06, 0.035, [x * (h + 0.02), (Y0 + Y1) / 2, z * (h + 0.02)], { bevel: 0.006 }); }
    for (const y of [Y0 - 0.01, Y1 + 0.01]) for (const q of [-1, 1]) { k.box('brass', S + 0.08, 0.04, 0.035, [0, y, q * (h + 0.02)], { bevel: 0.006 }); k.box('brass', 0.035, 0.04, S + 0.08, [q * (h + 0.02), y, 0], { bevel: 0.006 }); }
    for (const q of [-1, 1]) { k.box('glass', S, HT, 0.006, [0, (Y0 + Y1) / 2, q * (h + 0.015)], { bevel: 0 }); k.box('glass', 0.006, HT, S, [q * (h + 0.015), (Y0 + Y1) / 2, 0], { bevel: 0 }); }
    k.box('walnutGloss', 0.82, 0.24, 0.82, [0, Y1 + 0.15, 0], { bevel: 0.02 }); k.box('brass', 0.88, 0.02, 0.88, [0, Y1 + 0.28, 0], { bevel: 0.006 }); k.lathe('brass', [[0.3, Y1 + 0.29], [0.22, Y1 + 0.33], [0.08, Y1 + 0.37], [0.05, Y1 + 0.42], [0, Y1 + 0.45]], [0, 0, 0], { seg: 40 });
    for (let i = 0; i <= 18; i++) { const y = Y0 + 0.05 + i * 0.1; k.box('brass', i % 5 ? 0.02 : 0.04, 0.003, 0.003, [-h + (i % 5 ? 0.01 : 0.02), y, h + 0.04], { bevel: 0 }); }
    k.noShadow('glass'); screenCase(k, 0.7, 0.42, [0, 0.5, 0.49], [0, 0, 0], { mat: 'brassDark', depth: 0.04 }); k.collider('box', [0, 2, 0], [0.7, 2.2, 0.7]); this.addKit(k);
    this.screen = new Screen(0.7, 0.42, 1000, 12); this.screen.mesh.position.set(0, 0.5, 0.515); this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    for (let i = 0; i < N * 3; i++) { const b = this.kit(); b.sphere((['copper', 'chrome', 'gold'] as const)[Math.floor(i / 3)], 0.075, [0, 0, 0], 32); b.torus('steelDark', 0.0752, 0.003, [0, 0, 0], { seg: 48 }); const g = b.build('ball').children[0] as THREE.Mesh, q = new THREE.Group(); q.add(g); this.root.add(q); this.ball.push(q as never); }
    this.trail = new Trails(N, 26, { width: 0.05, life: 0.16, color: (c) => c }); [0xff8a40, 0x9ac8ff, 0xffc860].forEach((c, i) => this.trail.paint(i, c)); this.add(this.trail.mesh); this.glowDots = new Sparks(1); this.glow(0xffd0a0, 0.7, 1.6, [0, Y1 - 0.2, 0.15]);
    const lo = new THREE.Object3D(), hi = new THREE.Object3D(); lo.rotation.x = -Math.PI / 2; lo.position.set(0, Y0, h); hi.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0))); hi.position.set(0, Y1, h); this.root.add(lo, hi); this.root.updateWorldMatrix(true, true);
    const P = this.ctx.portals, pair = P.pair(lo, hi, { width: S, height: S, walk: false, behindGlass: true, fog: 0x0c0a08, maxDepth: 4, range: 6 }); this.defer(() => { for (const p of pair) P.remove(p); });
    const o = new THREE.Object3D(); o.position.set(0, 1.9, 0); this.root.add(o); this.touch({ object: o, radius: 0.45, cursor: 'press', hint: L('Поймать и отпустить', 'Catch and let go'), reach: 3.2, onPress: () => this.onAction() } as never);
  }
  protected onAction(): void { this.v = [0, 0, 0]; this.laps = 0; this.path = 0; this.log = []; }
  protected onReset(): void { this.onAction(); this.y = [2.2, 1.6, 1.1]; }
  protected getState(): unknown { return { v: this.v.map((x) => +x.toFixed(2)), l: this.laps, p: +this.path.toFixed(1) }; }
  protected setState(s: any): void { if (s?.v?.length === N) { this.v = s.v; this.laps = s.l | 0; this.path = +s.p || 0; } }
  protected tick(dt: number, i: FrameInfo): void {
    const g = this.num('g'), kk = this.num('air') * 0.6, n = Math.round(this.num('balls')), sub = 4, h = dt / sub;
    for (let s = 0; s < sub; s++) for (let q = 0; q < n; q++) {
      this.v[q] = THREE.MathUtils.clamp(this.v[q] + (g - kk * (1 + q * 0.7) * this.v[q] * Math.abs(this.v[q])) * h, -300, 300); this.y[q] -= this.v[q] * h; if (!q) this.path += Math.abs(this.v[0]) * h;
      const was = this.y[q]; this.y[q] = Y0 + ((((was - Y0) % HT) + HT) % HT); if (was !== this.y[q] && Math.abs(was - this.y[q]) > HT / 2) { if (!q) this.laps++; this.trail.clear(q); if (Math.abs(this.v[q]) < 14 && i.distance < 5) this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(0, Y0, 0)), { freq: 180 + Math.abs(this.v[q]) * 40, dur: 0.07, gain: 0.05 }); }
      this.trail.push(q, 0.11 * (q - (n - 1) / 2) * 1.6, this.y[q], 0, this.time + (s / sub) * dt);
    }
    this.acc += dt; if (this.acc > 0.1) { this.acc = 0; this.log.push(Math.abs(this.v[0])); if (this.log.length > 240) this.log.shift(); }
    this.trail.flush(this.time); this.voice?.setLevel(Math.min(1, Math.abs(this.v[0]) / 25));
  }
  protected frame(dt: number, i: FrameInfo): void {
    const n = Math.round(this.num('balls')); this.ball.forEach((b, j) => { const q = Math.floor(j / 3); b.visible = q < n; b.position.set(0.11 * (q - (n - 1) / 2) * 1.6, this.y[q] + ((j % 3) - 1) * HT, 0); b.rotation.z = this.time * (1 + q); });
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); const top = Math.max(10, ...this.log) * 1.1, p = new Plot(g, { x: w * 0.12, y: h * 0.34, w: w * 0.82, h: h * 0.5 }, { min: 0, max: 24, ticks: 4 }, { min: 0, max: top, ticks: 3 }); p.frame('', h * 0.06); p.line(this.log.length, (j) => [j / 10, this.log[j]], INK.amber, 4);
      const k = this.num('air') * 0.6; if (k > 0.001) { const v = Math.sqrt(Math.abs(this.num('g')) / k); if (v < top) p.line(2, (j) => [j * 24, v], INK.teal, 2, false); }
      g.textAlign = 'left'; g.font = `600 ${h * 0.11}px Inter, sans-serif`; g.fillStyle = INK.text; g.fillText(`${Math.abs(this.v[0]).toFixed(1)} ${t(L('м/с', 'm/s'))}`, w * 0.06, h * 0.2); g.font = `500 ${h * 0.075}px Inter, sans-serif`; g.fillStyle = INK.amber; g.fillText(t(L(`кругов ${this.laps}`, `laps ${this.laps}`)), w * 0.42, h * 0.19); g.fillStyle = INK.teal; g.fillText(`${this.path.toFixed(0)} ${t(L('м вниз', 'm down'))}`, w * 0.7, h * 0.19);
    }, i.distance < 6);
  }
}
