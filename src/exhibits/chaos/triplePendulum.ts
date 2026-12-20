import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { PendulumChain, wrapAngle } from '../../science/pendulumChain';
import { Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { loose } from './common';

const PIVOT = 1.98, REACH = 0.8, H = 1 / 960, MAX = 5, PAPER = -0.33, CX = -0.36, PEN_DT = 1 / 130, KEEP = 1500;
const COLORS = ['enamelBlack', 'enamelBlue', 'enamelGreen', 'ivory', 'enamelRed'] as const;

/** Wall drawing machine: a chain of one to five arms with a pen at its end, and a phase portrait beside it. */
export class TriplePendulum extends Experiment {
  private chain!: PendulumChain; private s = new Float64Array(2 * MAX); private n = 0; private arms: THREE.Group[] = []; private bars: THREE.Group[] = []; private bobs: THREE.Group[] = []; private grips: { enabled?: boolean }[] = [];
  private ink!: Trails; private screen!: Screen; private ph = new Float32Array(KEEP * 2); private phN = 0; private acc = 0; private pen = 0; private q: number[] = new Array(2 * MAX).fill(0); private lastA = 0;
  constructor() {
    super({
      id: 'triple-pendulum', wing: 'chaos', title: L('Тройной маятник, который пишет', 'The triple pendulum that writes'), category: 'simplified', size: { w: 2.6, d: 0.9, h: 3.1 }, console: { x: 1.1, z: 0.95, rot: -0.35 }, view: { x: -0.15, z: 2.45, look: 1.72 },
      card: {
        summary: L('Цепочка рычагов с пером на конце. Одним рычагом перо рисует дугу, двумя уже невозможно повторить рисунок, тремя хаос становится ещё резче.', 'A chain of arms with a pen at the end. With one arm the pen draws an arc; with two no drawing can be repeated; with three the chaos gets wilder still.'),
        change: L('Потяните за любой груз и отпустите. Меняйте число рычагов от одного до пяти, трение, тяжесть и то, долго ли сохнут чернила.', 'Pull any weight and let go. Change the number of arms from one to five, the friction, the gravity and how long the ink lasts.'),
        observe: L('На экране угол отложен по горизонтали, скорость по вертикали. Один маятник обводит замкнутую кривую, а цепочка заполняет всю доступную область и никогда не попадает на старый след.', 'On the screen the angle runs across and the speed runs up. A single pendulum traces a closed curve, while the chain fills all the space its energy allows and never closes the loop.'),
        math: L('Σⱼ M(i,j)·lᵢlⱼ·cos(θᵢ−θⱼ)·θⱼ″ =\n  −Σⱼ M(i,j)·lᵢlⱼ·sin(θᵢ−θⱼ)·θⱼ′²\n  − M(i,i)·g·lᵢ·sin θᵢ − трение\nM(i,j): масса ниже звена max(i,j)\nМетод: Рунге-Кутта 4, шаг 1/960 с', 'Σⱼ M(i,j)·lᵢlⱼ·cos(θᵢ−θⱼ)·θⱼ″ =\n  −Σⱼ M(i,j)·lᵢlⱼ·sin(θᵢ−θⱼ)·θⱼ′²\n  − M(i,i)·g·lᵢ·sin θᵢ − friction\nM(i,j): mass below link max(i,j)\nMethod: Runge-Kutta 4, step 1/960 s'),
        limits: L('Рычаги невесомы, грузы точечные и могут проходить друг сквозь друга. Перо не трётся о бумагу, а настоящее тёрлось бы и быстро успокоило маятник.', 'The arms have no weight, the bobs are points and may pass through each other. The pen does not rub on the paper; a real one would and would soon calm the pendulum.'),
      },
      params: {
        n: { type: 'number', label: L('Рычагов', 'Arms'), min: 1, max: MAX, default: 3, step: 1, digits: 0 },
        taper: { type: 'number', label: L('Убывание', 'Taper'), min: 0.5, max: 1.3, default: 0.82, digits: 2 },
        g: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 0, max: 25, default: 9.81, unit: L('м/с²', 'm/s²'), digits: 1 },
        damp: { type: 'number', label: L('Трение', 'Friction'), min: 0, max: 0.05, default: 0.0006, digits: 4 },
        ink: { type: 'number', label: L('Чернила', 'Ink'), min: 1, max: 24, default: 16, unit: L('с', 's'), digits: 0 },
        link: { type: 'number', label: L('Какое звено', 'Link shown'), min: 1, max: MAX, default: 1, step: 1, digits: 0 },
        kick: { type: 'action', label: L('Толкнуть', 'Push') },
        sheet: { type: 'action', label: L('Новый лист', 'New sheet') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), W = 1.82, Hh = 2.06, cy = PIVOT - 0.16;
    // walnut board with a cream sheet clamped to it
    k.box('walnut', W + 0.2, Hh + 0.2, 0.05, [CX, cy, -0.4], { bevel: 0.014, grain: 'y' }); k.collider('box', [CX, cy, -0.36], [W + 0.2, Hh + 0.2, 0.14]);
    for (const s of [-1, 1]) { k.box('walnutGloss', W + 0.2, 0.075, 0.05, [CX, cy + s * (Hh / 2 + 0.065), -0.36], { bevel: 0.012 }); k.box('walnutGloss', 0.075, Hh + 0.06, 0.05, [CX + s * (W / 2 + 0.063), cy, -0.36], { bevel: 0.012, grain: 'y' }); }
    k.box('paper', W, Hh, 0.012, [CX, cy, PAPER - 0.028], { bevel: 0.001 }); k.box('brassDark', W + 0.012, Hh + 0.012, 0.008, [CX, cy, PAPER - 0.034], { bevel: 0.001 });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = CX + sx * (W / 2 - 0.05), y = cy + sy * (Hh / 2 - 0.05); k.box('brass', 0.05, 0.05, 0.012, [x, y, PAPER - 0.016], { r: [0, 0, Math.PI / 4], bevel: 0.003 }); k.screw([x, y, PAPER - 0.01], [Math.PI / 2, 0, 0], 0.009, 'steel'); }
    for (const r of [0.2, 0.4, 0.6, 0.8]) k.torus('brassDark', r, 0.0008, [CX, PIVOT, PAPER - 0.0215], { r: [Math.PI / 2, 0, 0], seg: 90, sides: 4 }); k.box('brassDark', 0.0016, Hh - 0.16, 0.0012, [CX, cy, PAPER - 0.0215], { bevel: 0 }); k.box('brassDark', W - 0.16, 0.0016, 0.0012, [CX, PIVOT, PAPER - 0.0215], { bevel: 0 });
    // bracket reaching over the sheet from above
    k.box('iron', 0.2, 0.1, 0.05, [CX, cy + Hh / 2 + 0.08, -0.31], { bevel: 0.01 }); k.tube('iron', [[CX, cy + Hh / 2 + 0.08, -0.3], [CX, cy + Hh / 2 + 0.06, -0.12], [CX, PIVOT + 0.6, -0.035], [CX, PIVOT + 0.2, -0.03], [CX, PIVOT, -0.03]], 0.017, { smooth: 26, sides: 12 });
    k.lathe('brass', [[0.036, 0], [0.04, 0.008], [0.04, 0.035], [0.03, 0.045], [0, 0.048]], [CX, PIVOT, -0.06], { r: [Math.PI / 2, 0, 0], seg: 30 }); for (const s of [-1, 1]) k.hexBolt([CX + s * 0.07, cy + Hh / 2 + 0.08, -0.285], [Math.PI / 2, 0, 0], 0.012, 'brass');
    // phase portrait in a slim brass housing on the right
    const SX = 0.93, SY = 1.72, S = 0.48; k.box('walnut', S + 0.2, 1.06, 0.05, [SX, SY - 0.06, -0.4], { bevel: 0.014, grain: 'y' }); screenCase(k, S, S, [SX, SY + 0.1, -0.3], [0, 0, 0], { mat: 'brassDark', depth: 0.06 });
    k.label(L('ФАЗОВЫЙ ПОРТРЕТ', 'PHASE PORTRAIT'), [SX, SY - 0.24, -0.372], 0.03, { font: 'serif', weight: 700 }); k.label(L('угол и скорость\nодного звена', 'angle and speed\nof one link'), [SX, SY - 0.33, -0.372], 0.024, { font: 'serif', italic: true }); for (const s of [-1, 1]) for (const q of [-1, 1]) k.screw([SX + s * 0.3, SY - 0.06 + q * 0.49, -0.375], [Math.PI / 2, 0, 0], 0.008);
    k.cable([SX - 0.3, SY - 0.2, -0.39], [CX + W / 2 + 0.11, SY - 0.2, -0.39], 0.05, 0.005); this.addKit(k);
    this.screen = new Screen(S, S, 1300, 24); this.screen.mesh.position.set(SX, SY + 0.1, -0.3); this.add(this.screen.mesh);
    this.ink = new Trails(2, 3200, { width: 0.0068, additive: false, life: 16, minPx: 1.5 }); this.ink.paint(0, 0x0a1440); this.ink.paint(1, 0x7a1a12); this.ink.mesh.position.set(CX, PIVOT, PAPER - 0.018); this.add(this.ink.mesh);
    const g = new THREE.Group(); g.position.set(CX, PIVOT, 0); this.root.add(g);
    for (let i = 0; i < MAX; i++) {
      const z = -0.085 - i * 0.034, w = 0.034 - i * 0.004, arm = new THREE.Group(), b = this.kit(); b.box('steelDark', w, 1, 0.009, [0, -0.5, 0], { bevel: 0.0025 }); b.box('brass', w * 0.22, 0.9, 0.0102, [0, -0.5, 0], { bevel: 0 }); const bar = b.build('bar'); bar.position.z = z; arm.add(bar); this.bars.push(bar); this.arms.push(arm); g.add(arm);
      const r = 0.058 * 0.86 ** i, m = this.kit(); m.lathe('brass', [[0, -0.42], [0.85, -0.42], [1, -0.3], [1, 0.3], [0.85, 0.42], [0, 0.42]].map(([a, y]) => [a * r, y * r * 0.62]), [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); m.cyl(COLORS[i], r * 0.74, 0.003, [0, 0, r * 0.265], { r: [Math.PI / 2, 0, 0], seg: 36 }); m.cyl('steel', r * 0.2, 0.06, [0, 0, -0.012], { r: [Math.PI / 2, 0, 0], seg: 12 }); const bob = m.build('bob'); bob.position.z = z; g.add(bob); this.bobs.push(bob);
      this.grips.push(loose(this.handle(bob, 'xy', Math.max(0.065, r * 1.3), L('потянуть', 'pull'), (p) => this.aim(i, p.x, p.y), { reach: 4, onPress: () => this.aim(i, bob.position.x, bob.position.y), onRelease: () => { this.chain.hold = -1; } })));
    }
    this.rebuild(true);
  }
  private aim(i: number, x: number, y: number): void { const c = this.chain; if (i >= c.n) return; let m = 0, M = 0; for (let j = 0; j <= i; j++) m += c.l[j]; for (let j = 0; j < c.n; j++) M += c.m[j]; const l = Math.hypot(x, y); if (l > m) { x *= m / l; y *= m / l; } c.hold = i; c.hx = x; c.hy = y; c.holdK = 700 * M; c.holdC = 42 * M; }
  /** New chain with the chosen number of links; `home` also lifts it to the starting pose. */
  private rebuild(home: boolean): void {
    const n = this.num('n'), q = this.num('taper'), l = Array.from({ length: n }, (_, i) => q ** i), sum = l.reduce((a, b) => a + b, 0), old = this.chain, oldS = this.s.slice();
    this.chain = new PendulumChain(n, l.map((_, i) => 0.8 ** i), l.map((v) => (v / sum) * REACH)); this.chain.g = this.num('g'); this.chain.damp = this.num('damp');
    if (home || !old || old.n !== n) { this.s.fill(0); for (let i = 0; i < n; i++) this.s[i] = 1.9 + 0.35 * i; this.ink?.clear(); this.phN = 0; } else this.s.set(oldS);
    this.n = n; this.arms.forEach((a, i) => { a.visible = this.bobs[i].visible = i < n; this.grips[i].enabled = i < n; if (i < n) this.bars[i].scale.y = this.chain.l[i]; });
  }
  protected onParam(k: string): void { if (k === 'n') this.rebuild(true); else if (k === 'taper') this.rebuild(false); else if (k === 'g') this.chain.g = this.num('g'); else if (k === 'damp') this.chain.damp = this.num('damp'); else if (k === 'ink') this.ink.setLife(this.num('ink')); else if (k === 'link') this.phN = 0; }
  protected onAction(k: string): void { if (k === 'kick') for (let i = 0; i < this.n; i++) this.s[this.n + i] += (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 4); else { this.ink.clear(); this.phN = 0; } }
  protected onReset(): void { this.chain.hold = -1; this.rebuild(true); }
  protected getState(): unknown { return { s: Array.from(this.s.subarray(0, this.n * 2), (v) => +v.toFixed(4)) }; }
  protected setState(v: any): void { if (Array.isArray(v?.s) && v.s.length === this.n * 2 && v.s.every(Number.isFinite)) this.s.set(v.s); }
  private advance(dt: number): void {
    this.acc += dt; const n = this.n; while (this.acc >= H) { this.acc -= H; this.chain.step(this.s, H); }
    for (let i = 0; i < n; i++) { const w = this.s[n + i]; if (!(Math.abs(w) < 90)) this.s[n + i] = Math.sign(w || 0) * 90; if (!Number.isFinite(this.s[i])) { this.rebuild(true); break; } }
  }
  protected tick(dt: number): void {
    this.advance(dt); this.pen += dt; const n = this.n, j = Math.min(n, this.num('link')) - 1;
    if (this.pen >= PEN_DT) {
      this.pen = Math.min(PEN_DT, this.pen - PEN_DT); this.chain.positions(this.s, this.q); this.ink.push(0, this.q[2 * n - 2], this.q[2 * n - 1], 0, this.time); if (n > 2) this.ink.push(1, this.q[2 * n - 4], this.q[2 * n - 3], -0.0005, this.time); else this.ink.push(1, NaN, 0, 0, 0);
      const a = wrapAngle(this.s[j]), o = (this.phN++ % KEEP) * 2; if (Math.abs(a - this.lastA) > 3) this.ph[o] = NaN; else { this.ph[o] = a; this.ph[o + 1] = this.s[n + j]; } this.lastA = a;
    }
    this.ink.flush(this.time);
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.paused && this.chain.hold >= 0) this.advance(Math.min(0.05, dt));
    const { s, q, n } = this; this.chain.positions(s, q); for (let i = 0; i < n; i++) { const a = this.arms[i], b = this.bobs[i]; a.position.x = i ? q[2 * i - 2] : 0; a.position.y = i ? q[2 * i - 1] : 0; a.rotation.z = b.rotation.z = s[i]; b.position.x = q[2 * i]; b.position.y = q[2 * i + 1]; }
    this.screen.draw(dt, (g, W, Hh) => {
      const f = Hh / 100, tot = Math.min(this.phN, KEEP), v = Math.max(6, Math.sqrt((4 * this.num('g')) / (REACH / n)) * 1.5), p = new Plot(g, { x: 13 * f, y: 10 * f, w: W - 19 * f, h: 73 * f }, { min: -Math.PI, max: Math.PI, ticks: 4, format: (x) => `${Math.round((x * 180) / Math.PI)}°`, label: t(L('угол', 'angle')) }, { min: -v, max: v, ticks: 4, format: (x) => String(Math.round(x)) }).frame(`${t(L('Звено', 'Link'))} ${Math.min(n, this.num('link'))}`, 4.4 * f), at = (i: number) => ((this.phN - tot + i) % KEEP) * 2;
      const old = Math.max(0, tot - 320); p.line(old, (i) => [this.ph[at(i)], this.ph[at(i) + 1]], 'rgba(87,214,194,.38)', 0.6 * f, false); p.line(tot - old, (i) => [this.ph[at(old + i)], this.ph[at(old + i) + 1]], INK.teal, 0.8 * f); const j = Math.min(n, this.num('link')) - 1; p.dot(wrapAngle(s[j]), Math.max(-v, Math.min(v, s[n + j])), INK.amber, 1.5 * f);
    }, info.distance < 7);
  }
  protected onDispose(): void { this.ink.dispose(); this.screen.dispose(); }
}
