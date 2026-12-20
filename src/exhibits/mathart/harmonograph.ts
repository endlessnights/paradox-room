import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { INTERVALS, swing } from '../../science/roulette';
import { INK, Screen, screenCase } from '../../visual/screen';
import { INKS, Ink, Tones, write } from './common';

const TOP = 0.78, PEN = 1.16, ARM = PEN - TOP, A = 0.2, KEYS = ['1:1', '2:1', '3:2', '4:3', '5:4', '5:3', '6:5'], HZ = 2.1, SIDE = 0.58;

/** Two pendulums share one pen, a third one carries the paper. */
export class Harmonograph extends Experiment {
  private arms: THREE.Group[] = []; private bobs: THREE.Group[] = []; private sheet = new THREE.Group(); private pen!: THREE.Group; private links: THREE.Mesh[] = []; private ink!: Ink; private copy = new THREE.Group(); private screen!: Screen; private tones!: Tones; private t = 0; private rest = 0; private tint = 0; private self = false; private spot: [number, number] = [0, 0];

  constructor() {
    super({
      id: 'harmonograph', wing: 'mathart', title: L('Машина, рисующая созвучия', 'The machine that draws harmony'), category: 'exact', size: { w: 1.9, d: 1.5, h: 2.3 }, console: { x: 1.4, z: 0.75, rot: -0.42 }, view: { x: 0, z: 1.5, look: 1.3 }, spot: 0.5,
      card: {
        summary: L('Один маятник качает перо влево и вправо, второй вперёд и назад, третий под столом покачивает саму бумагу. Если частоты относятся как ноты красивого созвучия, получается ясная фигура. Если чуть мимо, она медленно поворачивается и сплетает сеть.', 'One pendulum swings the pen left and right, another back and forth, and a third under the table rocks the paper itself. If their frequencies stand in the ratio of a pleasant chord, a clear figure appears. If they are slightly off, it turns slowly and weaves a net.'),
        change: L('Выберите интервал и послушайте его. Расстройте его на волос. Толкните любой груз, чтобы начать новый лист.', 'Choose an interval and listen to it. Detune it by a hair. Push any of the weights to start a new sheet.'),
        observe: L('Посчитайте касания у верхнего и у бокового края: это и есть отношение частот, 3 к 2 для квинты. Чем проще дробь, тем приятнее звук и тем спокойнее рисунок. Расстройка слышна как биения и видна как поворот.', 'Count how often the line touches the top edge and the side edge: that is the ratio of frequencies, 3 to 2 for a fifth. The simpler the fraction, the sweeter the sound and the calmer the drawing. Detuning is heard as beating and seen as turning.'),
        math: L('x = A·sin(n·ωt + φ)·e^(−δt)\ny = A·sin(m·ωt)·e^(−δt)\nбумага: круг радиуса B, частота m\nn : m = 2:1 октава, 3:2 квинта…\nПериод маятника T = 2π·√(l/g)', 'x = A·sin(n·ωt + φ)·e^(−δt)\ny = A·sin(m·ωt)·e^(−δt)\npaper: circle of radius B, frequency m\nn : m = 2:1 octave, 3:2 fifth…\nPendulum period T = 2π·√(l/g)'),
        limits: L('Размах считается малым, иначе период зависел бы от него. Показанные длины верны по отношению друг к другу: груз вдвое более быстрого маятника висит вчетверо выше. Звук в сотни раз выше настоящих качаний.', 'Swings are treated as small, otherwise the period would depend on them. The lengths shown are right relative to each other: the weight of a pendulum twice as fast hangs four times higher. The sound is hundreds of times higher than the real swinging.'),
      },
      params: {
        interval: { type: 'enum', label: L('Интервал', 'Interval'), default: '3:2', options: KEYS.map((q) => { const i = INTERVALS.find((v) => `${v.n}:${v.m}` === q)!; return { value: q, label: L(q === '5:4' ? 'б. терция' : q === '6:5' ? 'м. терция' : q === '5:3' ? 'б. секста' : i.ru, q === '5:4' ? 'maj. third' : q === '6:5' ? 'min. third' : q === '5:3' ? 'maj. sixth' : i.en) }; }) },
        detune: { type: 'number', label: L('Расстройка', 'Detuning'), min: -2, max: 2, default: 0.35, unit: '%', digits: 2 },
        phase: { type: 'number', label: L('Фаза', 'Phase'), min: 0, max: 180, default: 50, unit: '°', digits: 0 },
        damp: { type: 'number', label: L('Затухание', 'Damping'), min: 0.2, max: 4, default: 1, log: true, digits: 2 },
        rotary: { type: 'number', label: L('Качать бумагу', 'Rock the paper'), min: 0, max: 1, default: 0, digits: 2 },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0.3, max: 6, default: 2, log: true, digits: 1 },
        sound: { type: 'number', label: L('Звук', 'Sound'), min: 0, max: 1, default: 0.35, digits: 2 },
        auto: { type: 'bool', label: L('Меняет листы', 'New sheets'), default: true },
        push: { type: 'action', label: L('Толкнуть', 'Push') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), W = 1.5, D = 1.02, z0 = 0.06;
    // an open walnut frame, so that the weights can be seen
    for (const s of [-1, 1]) { k.block('walnut', W, 0.07, 0.11, [0, TOP - 0.07, z0 + s * (D / 2 - 0.055)], { bevel: 0.01 }); k.block('walnut', 0.11, 0.07, D - 0.22, [s * (W / 2 - 0.055), TOP - 0.07, z0], { bevel: 0.01 }); for (const q of [-1, 1]) { k.lathe('walnut', [[0.03, 0.02], [0.034, 0.04], [0.026, 0.1], [0.03, 0.4], [0.042, 0.6], [0.034, 0.64], [0.045, TOP - 0.07]], [s * (W / 2 - 0.06), 0, z0 + q * (D / 2 - 0.06)], { seg: 24 }); k.sphere('brass', 0.03, [s * (W / 2 - 0.06), 0.028, z0 + q * (D / 2 - 0.06)], 18); } k.rod('brass', [s * (W / 2 - 0.06), 0.17, z0 - D / 2 + 0.06], [s * (W / 2 - 0.06), 0.17, z0 + D / 2 - 0.06], 0.009); } k.block('walnut', W - 0.2, 0.05, 0.12, [0, TOP - 0.06, z0], { bevel: 0.008 }); k.collider('box', [0, 0.55, z0], [W, 1.1, D]);
    const pivots: [number, number][] = [[-0.6, z0], [0, z0 - 0.47], [0, z0]]; pivots.forEach(([x, z]) => { k.torus('brass', 0.045, 0.008, [x, TOP, z], { r: [Math.PI / 2, 0, 0], seg: 40 }); for (const s of [-1, 1]) k.cyl('brassDark', 0.012, 0.024, [x + s * 0.045, TOP - 0.008, z], { seg: 16 }); });
    // the same drawing upright
    const fy = 1.83, fz = -0.66, F = 0.47; for (const s of [-1, 1]) { k.rod('brass', [s * 0.42, TOP - 0.02, z0 - D / 2 + 0.04], [s * 0.42, fy - 0.2, fz - 0.028], 0.011); k.block('walnutGloss', 2 * F + 0.07, 0.05, 0.035, [0, fy + s * F - 0.025, fz], { bevel: 0.008 }); k.block('walnutGloss', 0.05, 2 * F, 0.035, [s * F, fy - F, fz], { bevel: 0.008 }); } k.box('walnut', 2 * F, 2 * F, 0.012, [0, fy, fz - 0.016], { bevel: 0.001 }); k.box('paper', 2 * F - 0.05, 2 * F - 0.05, 0.004, [0, fy, fz - 0.008], { bevel: 0 });
    screenCase(k, 0.7, 0.13, [0, 0.6, z0 + D / 2 - 0.015], [-0.3, 0, 0], { mat: 'brassDark', depth: 0.025 }); for (const s of [-1, 1]) k.rod('brassDark', [s * 0.3, TOP - 0.06, z0 + D / 2 - 0.05], [s * 0.3, 0.64, z0 + D / 2 - 0.04], 0.006); this.addKit(k); this.screen = new Screen(0.7, 0.13, 1500, 20); this.screen.mesh.position.set(0, 0.601, z0 + D / 2 - 0.0115); this.screen.mesh.rotation.x = -0.3; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // pendulums: arm above, weight below
    pivots.forEach(([x, z], i) => {
      const g = this.kit(); g.rod('steel', [0, -0.66, 0], [0, i < 2 ? ARM : ARM - 0.055, 0], 0.0062); g.sphere('brass', 0.017, [0, 0, 0], 20); g.lathe('brassDark', [[0, -0.672], [0.01, -0.668], [0.01, -0.655], [0, -0.65]], [0, 0, 0], { seg: 14 }); if (i < 2) g.sphere('brass', 0.013, [0, ARM, 0], 16); const o = g.build('arm'); o.position.set(x, TOP, z); this.root.add(o); this.arms.push(o);
      const b = this.kit(); b.lathe('brass', [[0.008, -0.055], [0.05, -0.052], [0.062, -0.04], [0.065, -0.01], [0.065, 0.03], [0.056, 0.045], [0.02, 0.052], [0.016, 0.066], [0.007, 0.068]], [0, 0, 0], { seg: 48 }); b.torus('brassDark', 0.0655, 0.002, [0, 0.01, 0], { r: [Math.PI / 2, 0, 0], seg: 50 }); const w = b.build('bob'); o.add(w); this.bobs.push(w); this.touch({ object: w, radius: 0.09, cursor: 'press', hint: L('Толкнуть и взять новый лист', 'Push it and take a new sheet'), reach: 3.2, onPress: () => { this.start(); } });
    });
    const s = this.kit(); s.block('walnutGloss', SIDE + 0.04, 0.016, SIDE + 0.04, [0, -0.018, 0], { bevel: 0.004 }); s.box('paper', SIDE, 0.0016, SIDE, [0, -0.0012, 0], { bevel: 0 }); for (const a of [-1, 1]) s.box('brass', 0.05, 0.004, 0.016, [a * 0.25, 0.001, -SIDE / 2 + 0.004], { bevel: 0.001 }); s.lathe('brass', [[0.05, -0.018], [0.03, -0.03], [0.012, -0.05]], [0, 0, 0], { seg: 28 }); this.sheet = s.build('sheet'); this.root.add(this.sheet); this.ink = new Ink(0.0022, 6000, 3); this.ink.group.rotation.x = -Math.PI / 2; this.sheet.add(this.ink.group);
    this.copy.position.set(0, fy, fz - 0.005); this.copy.scale.setScalar(1.5); this.root.add(this.copy); for (const c of this.ink.group.children as THREE.Mesh[]) { const m = new THREE.Mesh(c.geometry, c.material); m.frustumCulled = false; m.renderOrder = 2; m.position.z = 0.0008; this.copy.add(m); }
    const q = this.kit(); q.lathe('brass', [[0.0008, 0], [0.003, 0.014], [0.0062, 0.024], [0.0062, 0.07], [0.009, 0.075], [0.009, 0.085], [0, 0.09]], [0, -0.006, 0], { seg: 20 }); this.pen = q.build('pen'); this.root.add(this.pen); const rod = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 10); for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(rod, this.ctx.lib.get('brass')); m.castShadow = true; this.root.add(m); this.links.push(m); } this.defer(() => rod.dispose());
    this.tones = new Tones(this.ctx, this.root, 2); this.defer(() => this.tones.mute()); this.ink.color(INKS[0]);
  }
  private ratio(): [number, number] { return this.params.str('interval').split(':').map(Number) as [number, number]; }
  /** Pen and paper at time t, metres. */
  private at(q: number): { x: number; y: number; px: number; py: number } {
    const [n, m] = this.ratio(), d = 0.013 * this.num('damp'), w = HZ * Math.sqrt(2 / (n * m)) , b = this.num('rotary') * 0.085, f1 = n * w * (1 + this.num('detune') / 100), ph = (this.num('phase') * Math.PI) / 180, a = A * (1 - 0.35 * this.num('rotary')); return { x: swing({ f: f1, amp: a, phase: ph, damp: d }, q), y: swing({ f: m * w, amp: a, phase: 0, damp: d }, q), px: swing({ f: m * w * 1.004, amp: b, phase: Math.PI / 2, damp: d * 0.7 }, q), py: swing({ f: m * w * 1.004, amp: b, phase: 0, damp: d * 0.7 }, q) };
  }
  private start(): void { this.t = 0; this.rest = 0; this.ink.clear(); this.ink.color(INKS[this.tint++ % INKS.length]); this.ctx.audio.blip(this.sheet.getWorldPosition(new THREE.Vector3()), { freq: 900, dur: 0.12, gain: 0.1, noise: true, q: 1 }); }
  protected onParam(key: string, _v: ParamValue): void { if (!this.self && ['interval', 'detune', 'phase', 'damp', 'rotary'].includes(key)) { this.tint = Math.max(0, this.tint - (this.t < 1 ? 1 : 0)); this.start(); } }
  protected onAction(): void { this.start(); }
  protected onReset(): void { this.tint = 0; this.start(); }
  protected tick(dt: number): void {
    if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0 && this.params.bool('auto')) { this.self = true; this.params.set('interval', KEYS[(KEYS.indexOf(this.params.str('interval')) + 1) % KEYS.length]); this.params.set('phase', Math.round(20 + Math.random() * 120)); this.params.set('detune', +(Math.random() * 1.2 - 0.6).toFixed(2)); this.params.set('rotary', Math.random() < 0.5 ? 0 : +(0.3 + Math.random() * 0.6).toFixed(2)); this.self = false; this.start(); } return; }
    const h = dt * this.num('speed'), n = Math.ceil(h / 0.022); for (let i = 1; i <= n; i++) { const q = this.at(this.t + (h * i) / n); this.ink.to(q.x - q.px, q.y - q.py); } this.t += h; if (Math.exp(-0.013 * this.num('damp') * this.t) < 0.09 || this.ink.full) this.rest = 8;
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.ink.flush(); const q = this.at(this.t), [n, m] = this.ratio(), z0 = 0.06, set = (i: number, x: number, z: number) => { const o = this.arms[i]; o.rotation.set(Math.asin(THREE.MathUtils.clamp(z / ARM, -0.8, 0.8)), 0, -Math.asin(THREE.MathUtils.clamp(x / ARM, -0.8, 0.8))); }; set(0, q.x, 0); set(1, 0, -q.y); set(2, q.px, -q.py); this.spot = [q.x, q.y];
    const len = (f: number) => -THREE.MathUtils.clamp(0.62 * (1 / f) ** 2, 0.1, 0.62), lo = Math.min(n, m); this.bobs[0].position.y = len(n / lo); this.bobs[1].position.y = len(m / lo); this.bobs[2].position.y = len(m / lo); this.sheet.position.set(q.px, PEN - 0.02, z0 - q.py); this.pen.position.set(q.x, PEN - 0.018, z0 - q.y);
    const P = new THREE.Vector3(q.x, PEN, z0 - q.y); this.arms.slice(0, 2).forEach((o, i) => { o.updateMatrix(); const a = new THREE.Vector3(0, ARM, 0).applyMatrix4(o.matrix), l = this.links[i]; l.position.copy(a).add(P).multiplyScalar(0.5); l.scale.y = a.distanceTo(P); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), P.clone().sub(a).normalize()); });
    const e = this.rest > 0 ? 0 : Math.exp(-0.013 * this.num('damp') * this.t), near = THREE.MathUtils.clamp(1.7 - info.distance / 3.2, 0, 1); this.tones.play(!this.paused && info.tier === 'active' ? this.num('sound') * near * 0.16 : 0, [{ f: 110 * m, a: e * 0.5 }, { f: 110 * n * (1 + this.num('detune') / 100), a: e * 0.5 }].map((x) => ({ f: x.f * (lo > 3 ? 0.5 : 1), a: x.a })));
    this.screen.draw(dt, (g, w, h) => {
      const i = INTERVALS.find((v) => v.n === n && v.m === m)!; write(g, `${n} : ${m}`, w * 0.03, h * 0.38, h * 0.44, INK.amber, { weight: 700 }); write(g, t({ ru: i.ru, en: i.en }), w * 0.03, h * 0.8, h * 0.21, INK.text);
      const X = w * 0.34, Y = w * 0.97, S = 3.2; for (const [c, y, f] of [[INK.teal, 0.28, (v: number) => this.at(v).x], [INK.white, 0.72, (v: number) => this.at(v).y]] as [string, number, (v: number) => number][]) { g.strokeStyle = c; g.lineWidth = h * 0.02; g.beginPath(); for (let j = 0; j <= 220; j++) { const v = this.t - S * 2 * (1 - j / 220); g.lineTo(X + ((Y - X) * j) / 220, h * y - (v < 0 ? 0 : f(v) / A) * h * 0.19); } g.stroke(); }
    }, info.distance < 5);
  }
  protected onDispose(): void { this.ink.dispose(); }
}
