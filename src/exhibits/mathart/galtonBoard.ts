import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { bins, mean, spread, walk } from '../../science/galton';
import { Balls, Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write } from './common';

const ROWS = 16, PITCH = 0.074, DY = 0.046, TOP = 2.2, R = 0.0086, MAX = 640, W = PITCH * (ROWS + 1), FLOOR = 0.82, WALLS = 0.56, PER = 4, LAYER = 0.0152, STEP = 0.125;
interface Ball { turns: boolean[]; age: number; bin: number; slot: number; y: number; v: number; done: boolean; jitter: number }

/** Every ball decides by chance, and together they always draw the same hill. */
export class GaltonBoard extends Experiment {
  private board = new THREE.Group(); private balls: Ball[] = []; private heap: number[] = []; private mesh!: Balls; private curve!: Lines; private screen!: Screen; private wait = 0; private rest = 0; private lean = 0; private tint: THREE.Color[] = [];

  constructor() {
    super({
      id: 'galton-board', wing: 'mathart', title: L('Холм из случайностей', 'A hill made of chance'), category: 'exact', size: { w: 1.8, d: 0.9, h: 2.6 }, console: { x: 1.35, z: 0.85, rot: -0.42 }, view: { x: -0.1, z: 2.1, look: 1.48 }, spot: 0.5,
      card: {
        summary: L('Шарик падает на гвоздь и отскакивает влево или вправо, как повезёт. И так шестнадцать раз. Куда упадёт один шарик, не знает никто. Какую форму сложат пятьсот, известно заранее.', 'A ball hits a pin and bounces left or right as luck has it. And so sixteen times. Nobody knows where a single ball will land. The shape that five hundred of them build is known in advance.'),
        change: L('Наклоните доску рукой. Сделайте шарики упрямыми: такой чаще повторяет свой прошлый поворот. Высыпьте всё и начните снова.', 'Lean the board by hand. Make the balls stubborn: such a ball tends to repeat its last turn. Pour everything out and begin again.'),
        observe: L('Золотая линия посчитана до начала. В крайний ящик ведёт один путь из 65 536, в средний 12 870. Немного упрямства делает холм шире, но не портит. Полное упрямство рвёт его на две кучи по краям.', 'The golden line is computed beforehand. One path out of 65,536 leads to the outermost box, 12,870 lead to the middle one. A little stubbornness widens the hill but does not spoil it. Complete stubbornness tears it into two heaps at the edges.'),
        math: L('P(k) = C(16, k)·pᵏ·(1−p)¹⁶⁻ᵏ\nСредний ящик: 16·p\nШирина: σ = √(16·p·(1−p))\nМного рядов: кривая Гаусса\ne^(−(k−16p)²/2σ²)', 'P(k) = C(16, k)·pᵏ·(1−p)¹⁶⁻ᵏ\nMiddle box: 16·p\nWidth: σ = √(16·p·(1−p))\nMany rows: Gauss curve\ne^(−(k−16p)²/2σ²)'),
        limits: L('Каждый поворот разыгран честно, но отскоки нарисованы: у настоящих шариков соседние удары слегка связаны. Шарики здесь не сталкиваются на лету.', 'Every turn is a fair draw, but the bounces are drawn: with real balls neighbouring hits are slightly linked. Balls do not collide in flight here.'),
      },
      params: {
        rate: { type: 'number', label: L('Шариков в сек.', 'Balls per sec.'), min: 1, max: 60, default: 14, log: true, digits: 0 },
        lean: { type: 'number', label: L('Наклон', 'Lean'), min: -1, max: 1, default: 0, digits: 2 },
        stubborn: { type: 'number', label: L('Упрямство', 'Stubbornness'), min: 0, max: 1, default: 0, digits: 2 },
        total: { type: 'number', label: L('Всего', 'In total'), min: 50, max: MAX, default: 500, step: 10, digits: 0 },
        curve: { type: 'bool', label: L('Расчёт', 'Prediction'), default: true },
        again: { type: 'action', label: L('Высыпать', 'Pour out') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), y1 = TOP + 0.1, H = y1 - FLOOR, cy = (y1 + FLOOR) / 2; k.block('marbleBlack', 1.75, 0.07, 0.62, [0, 0, 0], { bevel: 0.012 }); k.block('walnut', 1.5, 0.45, 0.4, [0, 0.07, 0], { bevel: 0.014 }); k.block('walnutGloss', 1.56, 0.03, 0.46, [0, 0.52, 0], { bevel: 0.008 }); for (const s of [-1, 1]) { k.lathe('brass', [[0.06, 0.55], [0.06, 0.56], [0.03, 0.58], [0.022, 0.64], [0.03, 0.9], [0.02, 0.94], [0.02, 1.44], [0.03, 1.46]], [s * (W / 2 + 0.12), 0, 0], { seg: 28 }); k.cyl('brass', 0.034, 0.05, [s * (W / 2 + 0.12), 1.49, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); } k.collider('box', [0, 1.2, 0], [1.6, 2.4, 0.46]); screenCase(k, 0.9, 0.24, [0, 0.3, 0.212], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(0.9, 0.24, 1200, 12); this.screen.mesh.position.set(0, 0.3, 0.2145); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // the board leans about its middle
    this.board.position.set(0, 1.49, 0); this.root.add(this.board); const b = this.kit(), q = b.at(0, -1.49, 0); q.box('walnut', W + 0.14, H + 0.06, 0.03, [0, cy, -0.035], { bevel: 0.004 }); q.box('paper', W, H, 0.004, [0, cy, -0.018], { bevel: 0 }); for (const s of [-1, 1]) { q.block('walnutGloss', 0.05, H + 0.1, 0.075, [s * (W / 2 + 0.028), FLOOR - 0.05, -0.005], { bevel: 0.01 }); q.cyl('brass', 0.018, 0.09, [s * (W / 2 + 0.09), 1.49, 0], { r: [0, 0, Math.PI / 2] }); } q.block('walnutGloss', W + 0.1, 0.05, 0.075, [0, FLOOR - 0.05, -0.005], { bevel: 0.01 }); q.block('walnutGloss', W + 0.1, 0.05, 0.075, [0, y1, -0.005], { bevel: 0.01 });
    for (let i = 0; i < ROWS; i++) for (let j = 0; j <= i; j++) { const x = (j - i / 2) * PITCH, y = TOP - 0.06 - i * DY; q.lathe('brass', [[0.0045, 0], [0.0045, 0.018], [0.007, 0.02], [0.006, 0.024], [0, 0.0255]], [x, y, -0.016], { r: [Math.PI / 2, 0, 0], seg: 12 }); } for (let i = 1; i <= ROWS; i++) q.box('brass', 0.0028, WALLS, 0.022, [(i - (ROWS + 1) / 2) * PITCH, FLOOR + WALLS / 2, -0.005], { bevel: 0 }); for (let i = 0; i <= ROWS; i++) q.label(String(i), [(i - ROWS / 2) * PITCH, FLOOR - 0.025, 0.0335], 0.026, { font: 'serif', weight: 700, color: '#e2bf7a' }); for (const s of [-1, 1]) q.extrude('walnutGloss', (s > 0 ? [[0.018, TOP - 0.02], [0.2, TOP + 0.09], [0.02, TOP + 0.09]] : [[-0.018, TOP - 0.02], [-0.02, TOP + 0.09], [-0.2, TOP + 0.09]]) as [number, number][], 0.028, [0, 0, -0.016], { bevel: 0.002 });
    const g = b.build('board'); this.board.add(g); const pane = this.kit(); pane.box('glass', W, H, 0.004, [0, cy - 1.49, 0.024], { bevel: 0 }); this.board.add(pane.build('pane')); this.mesh = new Balls(MAX, { metal: 0.2, rough: 0.25, detail: 9 }); this.board.add(this.mesh.mesh); this.curve = new Lines(260, { width: 0.0075, additive: false, minPx: 1.8 }); this.curve.mesh.position.z = 0.0275; this.board.add(this.curve.mesh); this.tint = [0x8c1c16, 0x14506e, 0xb06c14, 0x1c5a3c].map((c) => new THREE.Color(c));
    const top = new THREE.Object3D(); this.board.add(top); this.touch({ object: top, box: new THREE.Box3(new THREE.Vector3(-W / 2, -0.7, -0.03), new THREE.Vector3(W / 2, 0.85, 0.05)), cursor: 'turn', hint: L('Наклонить доску', 'Lean the board'), reach: 3.6, onDrag: (i) => this.params.set('lean', this.num('lean') + i.dx * (i.fine ? 0.001 : 0.005)), onWheel: (s) => this.params.set('lean', this.num('lean') + s * 0.05) }); this.empty();
  }
  private p(): number { return 0.5 + 0.3 * this.num('lean'); }
  private empty(): void { this.balls = []; this.heap = new Array(ROWS + 1).fill(0); this.rest = 0; }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'lean' || key === 'stubborn') { this.empty(); this.wait = 0.4; } if (key === 'total') this.rest = 0; }
  protected onAction(): void { this.empty(); this.wait = 0.5; }
  protected onReset(): void { this.empty(); }
  protected tick(dt: number, info: FrameInfo): void {
    if (info.distance > 16) return; const total = this.num('total'); this.wait -= dt; while (this.wait <= 0 && this.balls.length < total) { this.wait += 1 / this.num('rate'); const w = walk(ROWS, this.p(), this.num('stubborn'), Math.random); this.balls.push({ turns: w, age: 0, bin: w.filter(Boolean).length, slot: -1, y: 0, v: 0, done: false, jitter: Math.random() }); } if (this.wait < 0) this.wait = 0; let moving = 0;
    for (const b of this.balls) { if (b.done) continue; moving++; const was = Math.floor(b.age / STEP); b.age += dt; const now = Math.floor(b.age / STEP); if (now !== was && now <= ROWS && info.distance < 4 && Math.random() < 0.05) this.ctx.audio.blip(this.board.getWorldPosition(new THREE.Vector3()), { freq: 3000 + Math.random() * 1500, dur: 0.03, gain: 0.03 }); if (b.age > STEP * (ROWS + 1)) { if (b.slot < 0) { b.slot = this.heap[b.bin]++; b.y = TOP - 0.06 - ROWS * DY; b.v = 0.35; } b.v += 9.8 * dt * 0.6; b.y -= b.v * dt; const y = this.level(b.slot); if (b.y <= y) { b.y = y; b.done = true; } } }
    if (!moving && this.balls.length >= total) { this.rest += dt; if (this.rest > 12) this.empty(); }
  }
  private level(slot: number): number { return FLOOR + R + Math.floor(slot / PER) * LAYER; }
  protected frame(dt: number, info: FrameInfo): void {
    this.lean += (this.num('lean') - this.lean) * Math.min(1, dt * 6); this.board.rotation.z = -this.lean * 0.12; const M = this.mesh; this.balls.forEach((b, i) => {
      let x: number, y: number; if (b.slot >= 0) { x = (b.bin - ROWS / 2) * PITCH + (((b.slot % PER) + 0.5) / PER - 0.5) * PITCH * 0.94 + (Math.floor(b.slot / PER) % 2 ? 0.0035 : -0.0035); y = b.y; } else { const s = b.age / STEP, n = Math.min(ROWS, Math.floor(s)), u = s - n, turn = (k: number) => (b.turns[k] ? 0.5 : -0.5) * PITCH; x = 0; for (let k = 0; k < n; k++) x += turn(k); const h = TOP - 0.06 - n * DY + 0.019; if (n >= ROWS) y = h - DY * u; else { x += turn(n) * u; y = h - DY * (1.7 * u * u - 0.7 * u); } if (s < 1) { y = h; x = 0; } if (b.age < STEP) y = TOP + 0.05 - (0.05 + 0.041) * (b.age / STEP) ** 2; }
      M.set(i, x, y - 1.49, 0.0015 + (b.jitter - 0.5) * 0.008, R); M.color(i, this.tint[Math.floor(b.jitter * 4) % 4]);
    }); M.count = this.balls.length; M.flush();
    const q = bins(ROWS, this.p(), this.num('stubborn')), N = this.num('total'), C = this.curve.begin(); if (this.params.bool('curve')) { C.color(0xc98a1c, 0.9); const h = (k: number) => FLOOR + Math.min(((q[k] ?? 0) * N) / PER * LAYER, 1.25) - 1.49; for (let j = 0; j <= ROWS * 12; j++) { const f = j / 12, k = Math.floor(f), u = f - k, a = h(Math.max(0, k - 1)), b = h(k), c = h(Math.min(ROWS, k + 1)), d = h(Math.min(ROWS, k + 2)), y = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u), x = (f - ROWS / 2) * PITCH; if (j) C.to(x, Math.max(y, FLOOR - 1.49), 0); else C.move(x, y, 0); } } C.end();
    this.screen.draw(dt, (g, w, h) => {
      const n = this.heap.reduce((a, b) => a + b, 0), m = n ? this.heap.reduce((a, b, k) => a + b * k, 0) / n : 0, sd = n ? Math.sqrt(this.heap.reduce((a, b, k) => a + b * (k - m) ** 2, 0) / n) : 0, row = (y: number, name: string, a: string, b: string) => { write(g, name, w * 0.31, h * y, h * 0.16, INK.text); write(g, a, w * 0.8, h * y, h * 0.2, INK.white, { align: 'right', weight: 700 }); write(g, b, w * 0.97, h * y, h * 0.2, INK.amber, { align: 'right', weight: 700 }); }; write(g, String(this.balls.length), w * 0.16, h * 0.42, h * 0.44, INK.white, { align: 'center', weight: 700 }); write(g, t(L('шариков', 'balls')), w * 0.16, h * 0.84, h * 0.16, INK.text, { align: 'center' }); write(g, t(L('вышло', 'result')), w * 0.8, h * 0.13, h * 0.14, INK.text, { align: 'right' }); write(g, t(L('расчёт', 'predicted')), w * 0.97, h * 0.13, h * 0.14, INK.text, { align: 'right' }); row(0.42, t(L('средний ящик', 'mean box')), n ? m.toFixed(2) : '…', mean(q).toFixed(2)); row(0.76, t(L('ширина холма', 'width of the hill')), n ? sd.toFixed(2) : '…', spread(q).toFixed(2));
    }, info.distance < 6);
  }
  protected onDispose(): void { this.mesh.dispose(); this.curve.dispose(); }
}
