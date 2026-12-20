import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { arms, captured, contour, type Arm, type P2 } from '../../science/epicycles';
import { PICTURES } from '../../science/visualHull';
import { Lines, Rods } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { onPlane, write } from './common';

const CY = 1.62, HALF = 0.92, SIZE = 0.72, MAX = 120, STEPS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 120], TAU = Math.PI * 2, N = 720;

/** Wheels upon wheels: each turns steadily, the last one carries a light that draws any outline. */
export class Epicycles extends Experiment {
  private stage = new THREE.Group(); private a: Arm[] = []; private rings!: THREE.InstancedMesh; private rods!: Rods; private trail!: Lines; private goal!: Lines; private beam!: Lines; private screen!: Screen; private lap = 0; private shape: P2[] = []; private hand: P2[] | null = null; private mine: P2[] = []; private self = false; private path = new Float32Array(N * 2); private stamp = new Float32Array(N).fill(-9); private spread = 0; private clock = 0;

  constructor() {
    super({
      id: 'epicycles', wing: 'mathart', title: L('Кот из одних кругов', 'A cat made of circles'), category: 'exact', size: { w: 2.5, d: 1.4, h: 2.8 }, console: { x: 1.7, z: 0.95, rot: -0.42 }, view: { x: -0.25, z: 2.35, look: 1.55 }, spot: 0.5,
      card: {
        summary: L('Колесо едет на ободе другого колеса, то на третьем, и каждое крутится ровно. Птолемей так описывал планеты. Фурье понял, что этим способом можно обвести вообще всё: кота, подпись, карту страны.', 'A wheel rides on the rim of another wheel, that one on a third, and each turns at a steady pace. Ptolemy described planets this way. Fourier understood that it can trace anything at all: a cat, a signature, the map of a country.'),
        change: L('Нарисуйте на доске что угодно одной линией, и башня повторит ваш рисунок. Меняйте число колёс.', 'Draw anything on the slate in one stroke, and the tower will repeat your drawing. Change the number of wheels.'),
        observe: L('Одно колесо даёт круг, пять уже намекают на кота. Плавные места появляются первыми, острые уши последними: для угла нужно бесконечно много колёс. Самые большие колёса крутятся медленно.', 'One wheel gives a circle, five already hint at a cat. Smooth parts appear first, pointed ears last: a corner needs infinitely many wheels. The largest wheels turn slowly.'),
        math: L('z(t) = Σ cₖ · e^(2πi·k·t)\nk = …, −2, −1, 0, 1, 2, …\ncₖ = ∫₀¹ z(t)·e^(−2πi·k·t) dt\n|cₖ|: радиус колеса\narg cₖ: начальный поворот', 'z(t) = Σ cₖ · e^(2πi·k·t)\nk = …, −2, −1, 0, 1, 2, …\ncₖ = ∫₀¹ z(t)·e^(−2πi·k·t) dt\n|cₖ|: radius of the wheel\narg cₖ: starting angle'),
        limits: L('Контур разбит на 512 точек, этого с запасом хватает для 120 колёс. Колёса выстроены от больших к малым, порядок на рисунок не влияет. Настоящая башня такого роста прогнулась бы под своим весом.', 'The outline is split into 512 points, more than enough for 120 wheels. Wheels are ordered from large to small; the order does not affect the drawing. A real tower of this kind would sag under its weight.'),
      },
      params: {
        picture: { type: 'enum', label: L('Рисунок', 'Picture'), default: 'cat', options: [{ value: 'cat', label: L('кот', 'cat') }, { value: 'duck', label: L('утка', 'duck') }, { value: 'fish', label: L('рыба', 'fish') }, { value: 'heart', label: L('сердце', 'heart') }, { value: 'star', label: L('звезда', 'star') }, { value: 'tree', label: L('ёлка', 'fir tree') }, { value: 'hand', label: L('ваш', 'yours') }] },
        terms: { type: 'number', label: L('Колёса', 'Wheels'), min: 1, max: MAX, default: 34, step: 1, log: true, digits: 0 },
        grow: { type: 'bool', label: L('Прибавлять', 'Keep adding'), default: true },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 3, default: 1, digits: 2 },
        depth: { type: 'number', label: L('Башня', 'Tower'), min: 0, max: 1, default: 0.55, digits: 2 },
        ghost: { type: 'bool', label: L('Образец', 'Template'), default: true },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), w = HALF + 0.12; k.block('marbleBlack', 2.36, 0.09, 0.62, [0, 0, 0], { bevel: 0.014 }); k.block('walnut', 2.2, 0.4, 0.4, [0, 0.09, -0.04], { bevel: 0.012 }); k.box('brass', 2.18, 0.008, 0.008, [0, 0.47, 0.162], { bevel: 0.001 });
    k.box('steelDark', 2 * HALF + 0.06, 2 * HALF + 0.06, 0.03, [0, CY, -0.06], { bevel: 0.002 }); k.box('enamelBlack', 2 * HALF, 2 * HALF, 0.006, [0, CY, -0.042], { bevel: 0 }); for (const s of [-1, 1]) { k.block('walnut', 0.11, 2 * w + 0.02, 0.1, [s * (HALF + 0.055), CY - w - 0.01 + 0.0, -0.05], { bevel: 0.014 }); k.block('walnut', 2 * HALF, 0.11, 0.1, [0, CY + s * (HALF + 0.055) - 0.055, -0.05], { bevel: 0.014 }); k.box('brass', 0.006, 2 * HALF, 0.006, [s * (HALF - 0.002), CY, -0.036], { bevel: 0 }); k.box('brass', 2 * HALF, 0.006, 0.006, [0, CY + s * (HALF - 0.002), -0.036], { bevel: 0 }); k.sphere('brass', 0.04, [s * (HALF + 0.055), CY + w + 0.055, -0.05]); }
    k.collider('box', [0, 1.4, -0.05], [2.3, 2.8, 0.34]); screenCase(k, 1.1, 0.25, [0, 0.285, 0.178], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(1.1, 0.25, 1150, 12); this.screen.mesh.position.set(0, 0.285, 0.1805); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.stage.position.set(0, CY, -0.035); this.root.add(this.stage); this.trail = new Lines(N + 4, { width: 0.013, minPx: 2, bright: 0.95 }); this.goal = new Lines(700, { width: 0.005, bright: 0.5 }); this.beam = new Lines(80, { width: 0.007, bright: 1 }); for (const l of [this.trail, this.goal, this.beam]) this.stage.add(l.mesh);
    const hub = this.kit(); hub.lathe('brass', [[0.05, 0], [0.05, 0.008], [0.022, 0.016], [0.012, 0.05]], [0, 0, 0.004], { r: [Math.PI / 2, 0, 0], seg: 36 }); const h = hub.build('hub'); this.stage.add(h); this.hub = h;
    const g = new THREE.TorusGeometry(1, 0.022, 8, 72); this.rings = new THREE.InstancedMesh(g, this.ctx.lib.get('brass'), MAX); this.rings.frustumCulled = false; this.rings.castShadow = true; this.stage.add(this.rings); this.rods = new Rods(MAX * 2, { metal: 1, rough: 0.22, detail: 8 }); this.stage.add(this.rods.mesh); this.defer(() => g.dispose());
    const slate = new THREE.Object3D(); this.stage.add(slate); this.touch({ object: slate, box: new THREE.Box3(new THREE.Vector3(-HALF, -HALF, -0.03), new THREE.Vector3(HALF, HALF, 0.02)), cursor: 'drag', hint: L('Нарисовать одной линией', 'Draw in one stroke'), reach: 4, onPress: () => { this.hand = []; }, onDrag: (i) => { const p = onPlane(this.stage, i.ray); if (!p || !this.hand || Math.abs(p[0]) > HALF || Math.abs(p[1]) > HALF) return; const q = this.hand[this.hand.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.008) this.hand.push(p); }, onRelease: () => { const h = this.hand; this.hand = null; if (!h || h.length < 12) return; this.mine = h.map((p) => [p[0], p[1]]); if (this.params.str('picture') === 'hand') this.load(); else this.params.set('picture', 'hand'); this.ctx.audio.blip(this.stage.getWorldPosition(new THREE.Vector3()), { freq: 660, dur: 0.4, gain: 0.1 }); } });
    this.load();
  }
  private hub!: THREE.Object3D;
  private load(): void {
    const key = this.params.str('picture'); this.shape = key === 'hand' ? (this.mine.length ? this.mine : this.signature()) : contour(PICTURES[key], 180).map(([x, y]) => [x * SIZE, y * SIZE] as P2); this.a = arms(this.shape, 512); this.lap = 0; this.stamp.fill(-9); this.goal.begin().color(0x3f8f98).poly(this.shape.filter((_, i) => i % Math.ceil(this.shape.length / 600) === 0).map((p) => [p[0], p[1], 0.002]), true).end(); if (this.params.bool('grow')) { this.self = true; this.params.set('terms', 1); this.self = false; }
  }
  /** Something to show before anybody has drawn: a treble-like flourish. */
  private signature(): P2[] { return Array.from({ length: 400 }, (_, i) => { const q = (i / 400) * TAU; return [0.42 * Math.sin(q) + 0.24 * Math.sin(3 * q + 0.6), 0.5 * Math.cos(q) * Math.sin(q * 2 + 0.4) + 0.16 * Math.cos(5 * q)] as P2; }); }
  protected onParam(key: string, v: ParamValue): void { if (key === 'picture') this.load(); if (key === 'terms' && !this.self) { this.self = true; this.params.set('grow', false); this.self = false; } if (key === 'grow' && v && !this.self) { this.self = true; this.params.set('terms', 1); this.lap = 0; this.self = false; } }
  protected onReset(): void { this.mine = []; this.load(); }
  protected getState(): unknown { return this.mine.length ? { mine: this.mine.map((p) => p.map((x) => +x.toFixed(3))) } : null; }
  protected setState(s: any): void { if (Array.isArray(s?.mine) && s.mine.length > 11 && s.mine.flat().every(Number.isFinite)) { this.mine = s.mine; if (this.params.str('picture') === 'hand') this.load(); } }
  protected tick(dt: number): void {
    if (this.hand) return; this.clock += dt; const was = this.lap; this.lap += dt * this.num('speed') * 0.115; const n = this.num('terms'), i0 = Math.floor(was * N), i1 = Math.floor(this.lap * N); for (let i = i0 + 1; i <= i1; i++) { const p = this.tip(i / N, n), j = ((i % N) + N) % N; this.path[j * 2] = p[0]; this.path[j * 2 + 1] = p[1]; this.stamp[j] = i; }
    if (Math.floor(this.lap) > Math.floor(was) && this.params.bool('grow')) { const k = STEPS.findIndex((s) => s > n); this.self = true; this.params.set('terms', k < 0 ? 1 : STEPS[k]); this.self = false; }
  }
  private tip(q: number, n: number): P2 { let x = 0, y = 0; for (let i = 0; i <= n && i < this.a.length; i++) { const A = this.a[i], w = A.a + A.k * TAU * q; x += A.r * Math.cos(w); y += A.r * Math.sin(w); } return [x, y]; }
  protected frame(dt: number, info: FrameInfo): void {
    const n = Math.min(this.num('terms'), this.a.length - 1); this.spread += (this.num('depth') - this.spread) * Math.min(1, dt * 5); const Z = (i: number) => 0.03 + 0.62 * this.spread * (1 - 0.86 ** i) + 0.0006 * i, M = new THREE.Matrix4(), gold = new THREE.Color(0xe0b050); let x = this.a[0].r * Math.cos(this.a[0].a), y = this.a[0].r * Math.sin(this.a[0].a), r = 0, m = 0; this.hub.position.set(x, y, 0); const hx = x, hy = y, off = this.hand !== null;
    for (let i = 1; i <= n; i++) { const A = this.a[i], w = A.a + A.k * TAU * this.lap, z = Z(i), q = x + A.r * Math.cos(w), v = y + A.r * Math.sin(w); if (A.r > 0.0015) { const T = Math.min(1, 0.1 / A.r) * 0.7 + 0.3; M.makeScale(A.r, A.r, A.r * T); M.setPosition(x, y, z); this.rings.setMatrixAt(m++, M); } const th = Math.max(0.0016, Math.min(0.006, A.r * 0.05)); this.rods.set(r, x, y, z, q, v, z, th); this.rods.color(r++, gold); this.rods.set(r, q, v, z, q, v, Z(i + 1), th * 1.15); this.rods.color(r++, gold); x = q; y = v; }
    this.rings.count = off ? 0 : m; this.rings.instanceMatrix.needsUpdate = true; this.rods.count = off ? 0 : r; this.rods.flush(); this.hub.visible = !off; void hx; void hy;
    const T = this.trail; T.begin(); if (this.hand) { T.color(0x58c8d8); this.hand.forEach((p, i) => (i ? T.to(p[0], p[1], 0.006) : T.move(p[0], p[1], 0.006))); } else { const now = Math.floor(this.lap * N), c = new THREE.Color(), hot = new THREE.Color(0xffc45e), cold = new THREE.Color(0xc2582a); let open = false; for (let j = now - N + 2; j <= now; j++) { const q = ((j % N) + N) % N; if (this.stamp[q] !== j) { open = false; continue; } const age = (now - j) / N; c.lerpColors(hot, cold, Math.min(1, age * 1.5)).multiplyScalar(1 - 0.7 * age * age); T.color(c); if (open) T.to(this.path[q * 2], this.path[q * 2 + 1], 0.006); else T.move(this.path[q * 2], this.path[q * 2 + 1], 0.006); open = true; } if (open) T.to(x, y, 0.006); } T.end();
    this.beam.begin(); if (!off) { this.beam.color(0xffd890, 0.6).move(x, y, Z(n + 1)).to(x, y, 0.004); } this.beam.end(); this.goal.mesh.visible = this.params.bool('ghost') && !off;
    this.screen.draw(dt, (g, W, H) => {
      const K = 24, X = W * 0.36, B = W * 0.61, top = this.a.slice(1).reduce((s, q) => Math.max(s, q.r), 1e-6), on = new Set(this.a.slice(1, n + 1).map((q) => q.k)); write(g, String(n), W * 0.03, H * 0.38, H * 0.46, INK.amber, { weight: 700 }); write(g, t(L('колёс', 'wheels')), W * 0.03, H * 0.8, H * 0.15, INK.text); const s = Math.sqrt(Math.max(0, 1 - captured(this.a, n))) * 100; write(g, `${s < 10 ? s.toFixed(1) : s.toFixed(0)} %`, W * 0.33, H * 0.38, H * 0.26, INK.white, { align: 'right', weight: 700 }); write(g, t(L('отклонение', 'deviation')), W * 0.33, H * 0.8, H * 0.15, INK.text, { align: 'right' });
      for (const q of this.a) { if (!q.k || Math.abs(q.k) > K) continue; const cx = X + (B * (q.k + K + 0.5)) / (2 * K + 1), h = H * 0.68 * (q.r / top) ** 0.4; g.fillStyle = on.has(q.k) ? (q.k > 0 ? INK.amber : INK.teal) : 'rgba(160,170,160,.28)'; g.fillRect(cx - (B / (2 * K + 1)) * 0.36, H * 0.8 - h, (B / (2 * K + 1)) * 0.72, h); } for (const k of [-20, -10, 0, 10, 20]) write(g, String(k).replace('-', '−'), X + (B * (k + K + 0.5)) / (2 * K + 1), H * 0.9, H * 0.11, INK.text, { align: 'center' });
    }, info.distance < 6);
  }
  protected onDispose(): void { this.rods.dispose(); this.trail.dispose(); this.goal.dispose(); this.beam.dispose(); }
}
