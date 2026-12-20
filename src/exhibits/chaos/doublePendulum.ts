import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { PendulumChain, type Method } from '../../science/pendulumChain';
import { Lines, Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { dialRing, family, sci, loose } from './common';

const PIVOT = 1.72, REACH = 0.98, H = 1 / 960, MAX = 48, FRONT = 0.12, TRAIL_DT = 1 / 110;
const HOME = [2.35, 2.75, 0, 0];

/** A large brass double pendulum in front of a slate disc, followed by dozens of almost equal ghosts. */
export class DoublePendulum extends Experiment {
  private chain = new PendulumChain(2, [1, 1], [0.5, 0.48]); private s = Float64Array.from(HOME); private ghosts = Array.from({ length: MAX }, () => new Float64Array(4));
  private arms: THREE.Group[] = []; private bars: THREE.Group[] = []; private bobs: THREE.Group[] = [];
  private lines!: Lines; private sparks!: Sparks; private trails!: Trails; private screen!: Screen;
  private acc = 0; private trailAcc = 0; private e0 = 0; private since = 0; private apart = 0; private log: number[] = []; private logAcc = 0; private q: number[] = [0, 0, 0, 0]; private hand = new THREE.Vector3();

  constructor() {
    super({
      id: 'double-pendulum', wing: 'chaos', title: L('Двойной маятник', 'The double pendulum'), category: 'simplified', size: { w: 2.5, d: 1.5, h: 3 }, sound: { kind: 'air', gain: 0.35, pitch: 1.2 }, console: { x: 1.5, z: 1.05, rot: -0.4 }, view: { x: -0.1, z: 2.95, look: 1.62 }, spot: 0.5,
      card: {
        summary: L('Два рычага на шарнирах, никакой случайности, и всё же предсказать его невозможно. За латунным маятником летит стая призраков: они стартуют почти из той же точки.', 'Two arms on hinges and no chance anywhere, yet nobody can predict it. A flock of ghosts follows the brass pendulum: they start from almost the same point.'),
        change: L('Возьмите любой груз, поднимите и бросьте. Задайте, насколько призраки отличаются на старте: «3» значит тысячную долю радиана, «12» меньше размера атома.', 'Take either weight, lift it and throw. Choose how much the ghosts differ at the start: “3” means a thousandth of a radian, “12” less than the size of an atom.'),
        observe: L('Сначала стая летит как одно целое, потом за пару секунд рассыпается. Уменьшите разницу в тысячу раз: единство продлится лишь на несколько секунд дольше. На экране это прямая линия.', 'At first the flock flies as one, then it falls apart within seconds. Make the difference a thousand times smaller and the unity lasts only a few seconds longer. On the screen this is a straight line.'),
        math: L('L = ½(m₁+m₂)l₁²a′² + ½m₂l₂²b′²\n  + m₂l₁l₂a′b′cos(a−b)\n  + (m₁+m₂)g l₁cos a + m₂g l₂cos b\nРазница растёт как d(t) ≈ d₀·e^(λt)\nМетод: Рунге-Кутта 4, шаг 1/960 с', 'L = ½(m₁+m₂)l₁²a′² + ½m₂l₂²b′²\n  + m₂l₁l₂a′b′cos(a−b)\n  + (m₁+m₂)g l₁cos a + m₂g l₂cos b\nThe gap grows as d(t) ≈ d₀·e^(λt)\nMethod: Runge-Kutta 4, step 1/960 s'),
        limits: L('Рычаги невесомы, грузы считаются точками, воздуха нет. Ошибка счёта тоже растёт, поэтому после десятка секунд это одно из возможных движений, а не прогноз для настоящего маятника.', 'The arms have no weight, the bobs are points and there is no air. Numerical error grows as well, so after some ten seconds this is one possible motion, not a forecast for a real pendulum.'),
      },
      params: {
        copies: { type: 'number', label: L('Призраки', 'Ghosts'), min: 0, max: MAX, default: 36, step: 1, digits: 0 },
        digits: { type: 'number', label: L('Разница 10⁻ⁿ', 'Gap 10⁻ⁿ'), min: 1, max: 12, default: 4, step: 1, digits: 0 },
        l1: { type: 'number', label: L('Верхний рычаг', 'Upper arm'), min: 0.25, max: 0.7, default: 0.5, unit: L('м', 'm'), digits: 2 },
        m2: { type: 'number', label: L('Нижний груз', 'Lower weight'), min: 0.1, max: 5, default: 1, log: true, unit: L('кг', 'kg'), digits: 2 },
        g: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 0, max: 25, default: 9.81, unit: L('м/с²', 'm/s²'), digits: 1 },
        damp: { type: 'number', label: L('Трение', 'Friction'), min: 0, max: 0.2, default: 0, digits: 3 },
        tail: { type: 'number', label: L('Длина следа', 'Trail'), min: 0.1, max: 1.7, default: 0.9, unit: L('с', 's'), digits: 1 },
        method: { type: 'enum', label: L('Метод счёта', 'Method'), default: 'rk4', options: [{ value: 'rk4', label: L('точный', 'precise') }, { value: 'euler', label: L('грубый', 'crude') }] },
        lift: { type: 'action', label: L('Поднять', 'Lift') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), slate = this.ctx.lib.solid(0x0b0e13, 0.62, 0.05);
    // stand: a marble foot, two cast legs and the slate disc with its brass rim
    k.block('marbleBlack', 1.5, 0.12, 0.78, [0, 0, -0.12], { bevel: 0.016 }); k.block('brass', 1.42, 0.012, 0.7, [0, 0.12, -0.12]); k.block('marbleGreen', 1.36, 0.1, 0.62, [0, 0.13, -0.12], { bevel: 0.012 }); k.collider('box', [0, 0.12, -0.12], [1.5, 0.24, 0.78]);
    k.collider('cylinder', [0, PIVOT, -0.12], [1.14, 0.12, 1.14], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      k.tube('iron', [[s * 0.52, 0.23, -0.12], [s * 0.5, 0.42, -0.13], [s * 0.62, 0.66, -0.14], [s * 0.86, 0.98, -0.14], [s * 1.02, 1.3, -0.13]], 0.034, { smooth: 30, sides: 12 });
      k.tube('iron', [[s * 0.52, 0.24, -0.14], [s * 0.36, 0.5, -0.16], [s * 0.16, 1.0, -0.17], [s * 0.06, PIVOT, -0.17]], 0.024, { smooth: 24, sides: 10 });
      k.lathe('brass', [[0.07, 0], [0.072, 0.012], [0.05, 0.026], [0.046, 0.05], [0.038, 0.06]], [s * 0.52, 0.23, -0.12], { seg: 28 }); k.sphere('brass', 0.044, [s * 1.02, 1.32, -0.13], 18);
      for (const z of [0.1, -0.34]) k.hexBolt([s * 0.66, 0.12, z], [0, 0, 0], 0.013, 'brass');
    }
    const d = k.at(0, PIVOT, -0.1);
    d.cyl(slate, 1.1, 0.026, [0, 0, -0.016], { r: [Math.PI / 2, 0, 0], seg: 96, bevel: 0.002 });
    d.torus('brass', 1.105, 0.022, [0, 0, -0.012], { r: [Math.PI / 2, 0, 0], seg: 140, sides: 12 }); d.torus('brassDark', 1.0, 0.0022, [0, 0, -0.002], { r: [Math.PI / 2, 0, 0], seg: 120, sides: 5 });
    dialRing(d, 1.076, 120, { main: 10, len: 0.05, size: 0.042, label: (i) => `${Math.abs(i <= 60 ? 180 - i * 3 : i * 3 - 180)}°`, z: -0.0022 });
    for (const r of [0.25, 0.5, 0.75]) d.torus('brassDark', r, 0.0012, [0, 0, -0.0025], { r: [Math.PI / 2, 0, 0], seg: 96, sides: 4 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + Math.PI / 8; d.box('iron', 2.1, 0.05, 0.02, [0, 0, -0.045], { r: [0, 0, a] }); } d.cyl('iron', 0.16, 0.05, [0, 0, -0.05], { r: [Math.PI / 2, 0, 0], seg: 32 });
    // bearing
    d.lathe('brass', [[0.07, 0], [0.072, 0.01], [0.05, 0.022], [0.034, 0.03], [0.03, 0.1], [0, 0.1]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 }); d.cyl('steel', 0.016, 0.16, [0, 0, 0.14], { r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; d.screw([Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.016], [Math.PI / 2, 0, 0], 0.006, 'steel'); }
    // little instrument at the foot
    const SW = 0.56, SH = 0.27; screenCase(k, SW, SH, [0, 0.43, 0.2], [-0.42, 0, 0], { mat: 'brassDark', depth: 0.05 }); k.tube('brass', [[0, 0.23, 0.1], [0, 0.3, 0.12], [0, 0.4, 0.14]], 0.018, { smooth: 10 });
    this.addKit(k);
    this.screen = new Screen(SW, SH, 1500, 12); this.screen.mesh.position.set(0, 0.43, 0.2); this.screen.mesh.rotation.x = -0.42; this.add(this.screen.mesh);
    // ghosts and trails live in front of the slate
    const back = new THREE.Group(); back.position.set(0, PIVOT, 0); this.root.add(back);
    this.trails = new Trails(MAX + 1, 190, { width: 0.0062, life: 0.9, bright: 0.5 }); const c = new THREE.Color(); for (let i = 0; i <= MAX; i++) this.trails.paint(i, i ? family((i - 1) / (MAX - 1), c) : c.set(0xfff0cf)); this.add(this.trails.mesh, back); this.trails.mesh.position.z = 0.02;
    this.lines = new Lines(MAX * 2, { width: 0.0075, bright: 0.5 }); this.add(this.lines.mesh, back); this.lines.mesh.position.z = 0.035; this.sparks = new Sparks(MAX * 2); this.sparks.bright.value = 0.8; this.add(this.sparks.mesh, back); this.sparks.mesh.position.z = 0.04;
    this.buildArms();
    this.sizes(); this.gather();
  }
  private buildArms(): void {
    const bar = (z: number, w: number): THREE.Group => { const k = this.kit(); k.box('brass', w, 1, 0.013, [0, -0.5, 0], { bevel: 0.003 }); k.box('brassDark', w * 0.36, 0.82, 0.0145, [0, -0.5, 0], { bevel: 0.001 }); const g = k.build('bar'); g.position.z = z; return g; };
    for (let i = 0; i < 2; i++) {
      const arm = new THREE.Group(), b = bar(i ? FRONT + 0.028 : FRONT, i ? 0.034 : 0.044); arm.add(b); this.bars.push(b); this.arms.push(arm);
      const hub = this.kit(), z = i ? FRONT + 0.028 : FRONT; hub.cyl('brass', i ? 0.028 : 0.036, 0.022, [0, 0, z], { r: [Math.PI / 2, 0, 0], seg: 28 }); hub.cyl('steel', i ? 0.012 : 0.017, 0.032, [0, 0, z], { r: [Math.PI / 2, 0, 0], seg: 6 }); arm.add(hub.build('hub')); this.root.add(arm);
      const w = this.kit(); w.lathe('brass', [[0, -0.36], [0.82, -0.36], [0.97, -0.24], [1, 0], [0.97, 0.24], [0.82, 0.36], [0.6, 0.36], [0.56, 0.3], [0, 0.3]].map(([r, y]) => [r * 0.07, y * 0.07]), [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 48 }); w.cyl(i ? 'enamelRed' : 'enamelBlack', 0.038, 0.004, [0, 0, 0.0222], { r: [Math.PI / 2, 0, 0], seg: 36 }); w.screw([0, 0, 0.024], [Math.PI / 2, 0, 0], 0.01, 'steel');
      const bob = w.build('bob'); bob.position.z = z + 0.004; this.bobs.push(bob); this.root.add(bob);
      loose(this.handle(bob, 'xy', 0.1, L('взять и бросить', 'take and throw'), (p) => { this.hand.copy(p); this.aim(i); }, { reach: 4.2, onPress: () => { this.hand.copy(bob.position); this.aim(i); }, onRelease: () => { this.chain.hold = -1; this.gather(); } }));
    }
    this.root.updateMatrixWorld(true); this.arms.forEach((a) => this.defer(() => a.removeFromParent()));
  }
  private aim(i: number): void { let x = this.hand.x, y = this.hand.y - PIVOT; const l = Math.hypot(x, y), m = this.chain.l[0] + (i ? this.chain.l[1] : 0); if (l > m) { x *= m / l; y *= m / l; } const c = this.chain; c.hold = i; c.hx = x; c.hy = y; const M = c.m[0] + c.m[1]; c.holdK = 900 * M; c.holdC = 50 * M; }
  private sizes(): void { const c = this.chain, l1 = this.num('l1'); c.l[0] = l1; c.l[1] = REACH - l1; c.m[1] = this.num('m2'); c.g = this.num('g'); c.damp = this.num('damp'); this.bars.forEach((b, i) => b.scale.set(1, c.l[i], 1)); this.bobs.forEach((b, i) => { const r = Math.cbrt(c.m[i]); b.scale.set(r, r, Math.min(1.25, r)); }); this.e0 = c.energy(this.s); }
  /** All ghosts start again next to the brass pendulum. */
  private gather(): void { const eps = 10 ** -this.num('digits'), n = Math.max(1, this.num('copies')); this.ghosts.forEach((g, i) => { g.set(this.s); g[0] += (eps * (i + 1)) / n; }); this.since = this.apart = 0; this.log.length = 0; this.logAcc = 0; this.e0 = this.chain.energy(this.s); }
  protected onParam(k: string): void { if (k === 'l1' || k === 'm2' || k === 'g' || k === 'damp') { this.sizes(); this.gather(); } else if (k === 'digits' || k === 'copies') this.gather(); else if (k === 'tail') this.trails.setLife(this.num('tail')); else if (k === 'method') this.e0 = this.chain.energy(this.s); }
  protected onAction(k: string): void { if (k === 'lift') { this.s.set([2.2 + Math.random() * 0.8, 2.4 + Math.random() * 1.2, 0, 0]); this.trails.clear(); } this.gather(); }
  protected onReset(): void { this.s.set(HOME); this.chain.hold = -1; this.trails.clear(); this.sizes(); this.gather(); }
  protected getState(): unknown { return { s: [...this.s].map((v) => +v.toFixed(4)) }; }
  protected setState(v: any): void { if (Array.isArray(v?.s) && v.s.length === 4 && v.s.every(Number.isFinite)) { this.s.set(v.s); this.sizes(); this.gather(); } }

  private advance(dt: number): void {
    const c = this.chain, n = this.num('copies'), m = this.params.str('method') as Method, held = c.hold >= 0;
    this.acc += dt; const h = m === 'euler' ? H * 4 : H;
    while (this.acc >= h) { this.acc -= h; c.step(this.s, h, held ? 'rk4' : m); if (!held) for (let i = 0; i < n; i++) c.step(this.ghosts[i], h, m); }
    const lim = 60; for (const s of [this.s, ...this.ghosts]) if (!(Math.abs(s[2]) + Math.abs(s[3]) < lim * 2)) { s[2] = Math.max(-lim, Math.min(lim, s[2] || 0)); s[3] = Math.max(-lim, Math.min(lim, s[3] || 0)); if (!Number.isFinite(s[0] + s[1])) s.set(HOME); }
    if (held) for (const g of this.ghosts) g.set(this.s);
  }
  private spread(): number { const n = this.num('copies'); if (!n) return 0; let d = 0; const a: number[] = [0, 0, 0, 0]; this.chain.positions(this.s, a); for (let i = 0; i < n; i++) { this.chain.positions(this.ghosts[i], this.q); d += Math.hypot(this.q[2] - a[2], this.q[3] - a[3]); } return d / n; }
  protected tick(dt: number): void {
    this.advance(dt);
    this.trailAcc += dt; if (this.trailAcc >= TRAIL_DT) { this.trailAcc = Math.min(TRAIL_DT, this.trailAcc - TRAIL_DT); const n = this.num('copies'), q = this.q; this.chain.positions(this.s, q); this.trails.push(0, q[2], q[3], 0.012, this.time); if (this.chain.hold < 0) for (let i = 0; i < n; i++) { this.chain.positions(this.ghosts[i], q); this.trails.push(i + 1, q[2], q[3], 0, this.time); } else for (let i = 0; i < n; i++) this.trails.push(i + 1, NaN, 0, 0, 0); }
    this.trails.flush(this.time);
    if (this.chain.hold >= 0) return;
    this.since += dt; this.logAcc += dt; const d = this.spread(); if (this.logAcc > 0.05 && this.log.length < 800) { this.logAcc -= 0.05; this.log.push(d); }
    const b = 0.5 * (0.12 + 0.88 * Math.min(1, d / 0.06)); this.trails.bright.value = this.lines.bright.value = b; this.sparks.bright.value = 0.2 + 1.2 * b; // dozens of copies on top of each other must not burn out
    if (d > 0.3) this.apart += dt; if (this.apart > 11) this.gather(); // the flock gathers again by itself
  }
  protected frame(dt: number, i: FrameInfo): void {
    if (this.paused && this.chain.hold >= 0) this.advance(Math.min(dt, 0.05));
    const { s, q, chain: c } = this; c.positions(s, q); this.arms[0].position.set(0, PIVOT, 0); this.arms[0].rotation.z = s[0]; this.arms[1].position.set(q[0], PIVOT + q[1], 0); this.arms[1].rotation.z = s[1];
    this.bobs[0].position.x = q[0]; this.bobs[0].position.y = PIVOT + q[1]; this.bobs[1].position.x = q[2]; this.bobs[1].position.y = PIVOT + q[3]; this.bobs[0].rotation.z = s[0]; this.bobs[1].rotation.z = s[1];
    this.voice?.setLevel(this.paused ? 0 : Math.min(1, (Math.abs(s[2]) + Math.abs(s[3])) / 14));
    const n = this.num('copies'), col = new THREE.Color(); this.lines.begin(); this.sparks.count = n * 2;
    for (let j = 0; j < n; j++) { c.positions(this.ghosts[j], q); family(j / Math.max(1, n - 1), col); this.lines.color(col, 0.5).move(0, 0, 0).to(q[0], q[1], 0).to(q[2], q[3], 0); this.sparks.set(j * 2, q[0], q[1], 0, 0.018); this.sparks.color(j * 2, col, 0.6); this.sparks.set(j * 2 + 1, q[2], q[3], 0, 0.034); this.sparks.color(j * 2 + 1, col, 1.1); }
    this.lines.end(); this.sparks.flush();
    this.screen.draw(dt, (g, W, Hh) => {
      const f = Hh / 100, p = new Plot(g, { x: 34 * f, y: 18 * f, w: W - 40 * f, h: 50 * f }, { min: 0, max: Math.max(12, Math.ceil(this.since / 6) * 6), ticks: 4, label: t(L('секунды', 'seconds')) }, { min: -13, max: 0, ticks: 4, format: (v) => (v ? `10${sci(10 ** v).split('10')[1]}` : '1') }).frame('', 8.2 * f);
      g.font = `700 ${9 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.fillStyle = INK.text; g.fillText(t(L('расстояние между копиями, м', 'distance between the copies, m')), 34 * f, 9 * f);
      p.line(this.log.length, (k2) => [k2 * 0.05, Math.log10(Math.max(1e-13, this.log[k2]))], INK.amber, 1.6 * f);
      const e = (c.energy(s) - this.e0) / Math.max(1e-9, Math.abs(this.e0 - c.floorEnergy)); g.font = `500 ${8.6 * f}px "IBM Plex Mono", monospace`; g.fillStyle = Math.abs(e) > 1e-3 ? INK.red : INK.teal; g.fillText(`${t(c.damp ? L('энергия отдана трению', 'energy lost to friction') : L('ошибка энергии', 'energy error'))} ${c.hold >= 0 ? '...' : sci(Math.abs(e) < 1e-12 ? 0 : Math.abs(e))}`, 34 * f, 93 * f);
    }, i.distance < 6);
  }
  protected onDispose(): void { this.lines.dispose(); this.trails.dispose(); this.sparks.dispose(); this.screen.dispose(); }
}
