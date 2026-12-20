import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Cradle } from '../../science/cradle';
import { Balls, Rods } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { Gate, loose } from './common';

const R = 0.066, LEN = 0.66, TOP = 1.72, MAX = 7, HALF = 0.2, STEP = 1 / 500;
/** Metals by mass: light to heavy. */
const METAL: [number, number][] = [[0.3, 0xc9d3da], [1, 0xe6e8ea], [1.6, 0xd98a55], [2.6, 0xe8b04a], [4, 0xffc040], [6, 0x55585f]];

/** Seven polished balls at most, on fine threads, over a black marble slab. */
export class NewtonCradle extends Experiment {
  private c!: Cradle; private balls!: Balls; private threads!: Rods; private grips: THREE.Object3D[] = []; private hits: { enabled?: boolean }[] = []; private acc = 0; private gate = new Gate(24, 8); private screen!: Screen; private e0 = 1; private clicks = 0; private V = new THREE.Vector3();
  constructor() {
    super({
      id: 'newton-cradle', wing: 'chaos', title: L('Колыбель Ньютона', "Newton's cradle"), category: 'simplified', size: { w: 2.1, d: 1.1, h: 1.95 }, console: { x: 1.35, z: 0.95, rot: -0.4 }, view: { x: -0.12, z: 2.15, look: 1.2 },
      card: {
        summary: L('Отведите два шара, и с другой стороны отскочат ровно два. Ударная волна проходит сквозь ряд, а средние шары почти не шевелятся.', 'Pull two balls aside and exactly two fly off at the other end. The blow runs through the row while the balls in the middle hardly move.'),
        change: L('Отведите рукой один или несколько шаров: потянется и всё, что висит с той же стороны. Меняйте число шаров, их массы и упругость.', 'Pull one ball or several by hand: everything on the same side comes along. Change the number of balls, their masses and how elastic they are.'),
        observe: L('При равных массах ряд в точности передаёт скорость дальше. Сделайте массы разными, и порядок исчезнет: каждый удар делит движение по-новому. С мягкими шарами все в конце качаются вместе.', 'With equal masses the row passes the speed on exactly. Make the masses unequal and order is gone: every hit shares the motion anew. With soft balls everybody ends up swinging together.'),
        math: L('Удар соседей i и j = i+1:\nvᵢ′ = vᵢ − (1+e)·mⱼ/(mᵢ+mⱼ)·(vᵢ−vⱼ)\nvⱼ′ = vⱼ + (1+e)·mᵢ/(mᵢ+mⱼ)·(vᵢ−vⱼ)\ne = 1, mᵢ = mⱼ: шары меняются скоростью\nМежду ударами: θ″ = −(g/l)·sin θ', 'Hit of neighbours i and j = i+1:\nvᵢ′ = vᵢ − (1+e)·mⱼ/(mᵢ+mⱼ)·(vᵢ−vⱼ)\nvⱼ′ = vⱼ + (1+e)·mᵢ/(mᵢ+mⱼ)·(vᵢ−vⱼ)\ne = 1, mᵢ = mⱼ: the balls swap speeds\nBetween hits: θ″ = −(g/l)·sin θ'),
        limits: L('Шары ударяются строго по очереди, через зазор в сотую долю миллиметра. Настоящие стальные шары сжимаются и касаются одновременно, поэтому реальная колыбель чуть шевелит и середину.', 'The balls hit strictly one after another, across a gap of a hundredth of a millimetre. Real steel balls squeeze and touch at the same time, so a real cradle moves its middle a little too.'),
      },
      params: {
        n: { type: 'number', label: L('Шаров', 'Balls'), min: 2, max: MAX, default: 5, step: 1, digits: 0 },
        pull: { type: 'number', label: L('Отвести', 'Pull'), min: 1, max: MAX - 1, default: 2, step: 1, digits: 0 },
        masses: { type: 'enum', label: L('Массы', 'Masses'), default: 'equal', options: [{ value: 'equal', label: L('равные', 'equal') }, { value: 'first', label: L('тяжёлый', 'one heavy') }, { value: 'light', label: L('лёгкий', 'one light') }, { value: 'grow', label: L('растут', 'growing') }, { value: 'alt', label: L('через один', 'every other') }] },
        e: { type: 'number', label: L('Упругость', 'Elasticity'), min: 0, max: 1, default: 0.995, digits: 3 },
        air: { type: 'number', label: L('Воздух', 'Air drag'), min: 0, max: 0.5, default: 0.006, digits: 3 },
        g: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 1, max: 25, default: 9.81, unit: L('м/с²', 'm/s²'), digits: 1 },
        go: { type: 'action', label: L('Отпустить', 'Release') },
        both: { type: 'action', label: L('С двух сторон', 'Both ends') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), ty = 0.82, X = 0.72; k.table(1.72, ty, 0.82, [0, 0, 0], { top: 'walnutGloss', legs: 'iron' });
    k.block('marbleBlack', 1.56, 0.055, 0.6, [0, ty, 0], { bevel: 0.012 }); k.block('brass', 1.6, 0.008, 0.64, [0, ty, 0], { bevel: 0.002 });
    const y0 = ty + 0.055; // frame: four columns, two rails, curved ends
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.lathe('brass', [[0.036, 0], [0.037, 0.008], [0.026, 0.018], [0.02, 0.034], [0.0135, 0.05]], [sx * X, y0, sz * HALF], { seg: 28 }); k.cyl('brass', 0.0125, TOP - y0 - 0.03, [sx * X, (TOP + y0) / 2, sz * HALF], { seg: 20 }); k.torus('brassDark', 0.0135, 0.004, [sx * X, y0 + 0.25, sz * HALF], { seg: 20, sides: 6 }); k.sphere('brass', 0.021, [sx * X, TOP, sz * HALF], 20);
    }
    for (const sz of [-1, 1]) { k.rod('brass', [-X, TOP, sz * HALF], [X, TOP, sz * HALF], 0.011, 18); for (let i = 0; i <= 10; i++) k.torus('brassDark', 0.0112, 0.0012, [-X + (i / 10) * 2 * X, TOP, sz * HALF], { r: [0, 0, Math.PI / 2], seg: 16, sides: 5 }); }
    for (const sx of [-1, 1]) { k.tube('brass', [[sx * X, TOP, -HALF], [sx * X, TOP + 0.035, -HALF * 0.5], [sx * X, TOP + 0.045, 0], [sx * X, TOP + 0.035, HALF * 0.5], [sx * X, TOP, HALF]], 0.008, { smooth: 20, sides: 10 }); k.rod('brass', [sx * X, y0 + 0.25, -HALF], [sx * X, y0 + 0.25, HALF], 0.006); }
    // arc scale under the balls
    for (let i = -8; i <= 8; i++) { const a = (i * 5 * Math.PI) / 180, r = LEN + R + 0.035, big = i % 2 === 0; if (Math.abs(i) > 8) continue; k.box('brass', big ? 0.004 : 0.0025, 0.0012, big ? 0.07 : 0.04, [Math.sin(a) * r * 1.05, y0 + 0.0012, 0.2], { bevel: 0 }); if (big && i) k.label(`${Math.abs(i * 5)}°`, [Math.sin(a) * r * 1.05, y0 + 0.002, 0.255], 0.022, { r: [-Math.PI / 2, 0, 0], font: 'serif', weight: 700 }); }
    screenCase(k, 0.34, 0.13, [0, ty - 0.17, 0.4], [-0.18, 0, 0], { mat: 'walnut', depth: 0.04 }); for (const s of [-1, 1]) k.rod('iron', [s * 0.14, ty - 0.03, 0.34], [s * 0.14, ty - 0.17, 0.37], 0.006); this.addKit(k);
    this.screen = new Screen(0.34, 0.13, 1600, 10); this.screen.mesh.position.set(0, ty - 0.17, 0.4); this.screen.mesh.rotation.x = -0.18; this.add(this.screen.mesh);
    this.balls = new Balls(MAX * 2, { metal: 1, rough: 0.045, detail: 56 }); this.add(this.balls.mesh); this.threads = new Rods(MAX * 2, { metal: 0.3, rough: 0.5, detail: 5, shadow: false }); this.add(this.threads.mesh);
    for (let i = 0; i < MAX; i++) { const o = new THREE.Object3D(); this.root.add(o); this.grips.push(o); this.hits.push(loose(this.handle(o, 'xy', R * 1.25, L('отвести и отпустить', 'pull and let go'), (p) => this.drag(i, p.x), { onPress: () => this.drag(i, o.position.x), onRelease: () => { this.c.grabLo = this.c.grabHi = -1; this.e0 = this.c.energy(); } }))); }
    this.make(); this.pull(this.num('pull'), 0);
  }
  private drag(i: number, x: number): void { const c = this.c; if (i >= c.n) return; if (c.grabLo < 0) { const d = x - c.rest(i); if (Math.abs(d) < 0.006) return; c.grabLo = d < 0 ? 0 : i; c.grabHi = d < 0 ? i : c.n - 1; } c.handAngle = Math.asin(Math.max(-0.94, Math.min(0.94, (x - c.rest(i)) / c.L))); if (c.grabLo === 0 && c.grabHi < c.n - 1) c.handAngle = Math.min(0, c.handAngle); else if (c.grabHi === c.n - 1 && c.grabLo > 0) c.handAngle = Math.max(0, c.handAngle); }
  private make(): void {
    const n = this.num('n'), c = (this.c = new Cradle(n, R, LEN)), m = this.params.str('masses'); for (let i = 0; i < n; i++) c.m[i] = m === 'first' ? (i ? 1 : 4) : m === 'light' ? (i ? 1 : 0.3) : m === 'grow' ? 1 + i * 0.8 : m === 'alt' ? (i % 2 ? 2.6 : 1) : 1;
    this.phys(); const col = new THREE.Color(), b = new THREE.Color(); this.hits.forEach((h, i) => { h.enabled = i < n; });
    for (let i = 0; i < n; i++) { let j = 0; while (j < METAL.length - 2 && METAL[j + 1][0] < c.m[i]) j++; const [m0, a] = METAL[j], [m1, d] = METAL[j + 1]; col.set(a).lerp(b.set(d), Math.max(0, Math.min(1, (c.m[i] - m0) / (m1 - m0)))); this.balls.color(i, col); this.balls.color(i + n, 0x8c6a30); } for (let i = 0; i < n * 2; i++) this.threads.color(i, 0xcfc6b0); this.balls.count = n * 2; this.threads.count = n * 2; this.clicks = 0;
  }
  private phys(): void { this.c.g = this.num('g'); this.c.e = this.num('e'); this.c.air = this.num('air'); }
  private pull(left: number, right: number, a = 0.72): void { const c = this.c; c.grabLo = c.grabHi = -1; for (let i = 0; i < c.n; i++) { c.v[i] = 0; c.a[i] = i < left ? -a : i >= c.n - right ? a : 0; } this.e0 = c.energy(); this.clicks = 0; }
  protected onParam(k: string): void { if (k === 'n' || k === 'masses') { this.make(); this.pull(Math.min(this.num('pull'), this.num('n') - 1), 0); } else if (k === 'pull') this.pull(Math.min(this.num('pull'), this.c.n - 1), 0); else { this.phys(); this.e0 = this.c.energy(); } }
  protected onAction(k: string): void { if (k === 'both') this.pull(1, 1); else this.pull(Math.min(this.num('pull'), this.c.n - 1), 0); }
  protected onReset(): void { this.make(); this.pull(this.num('pull'), 0); }
  protected getState(): unknown { return { a: Array.from(this.c.a, (v) => +v.toFixed(5)), v: Array.from(this.c.v, (v) => +v.toFixed(5)) }; }
  protected setState(s: any): void { if (s?.a?.length === this.c.n && s?.v?.length === this.c.n && [...s.a, ...s.v].every(Number.isFinite)) { this.c.a.set(s.a); this.c.v.set(s.v); this.e0 = this.c.energy(); } }
  protected tick(dt: number): void {
    const c = this.c; this.gate.tick(dt); this.acc += dt; while (this.acc >= STEP) { this.acc -= STEP; c.step(STEP); }
    let top = 0, at = 0; for (const h of c.hits) { this.clicks++; if (h.speed > top) { top = h.speed; at = h.i; } } c.hits.length = 0;
    if (top > 0.03 && this.gate.ok()) { const p = this.root.localToWorld(this.V.set((c.x(at) + c.x(at + 1)) / 2, TOP - LEN, 0)), g = Math.min(0.5, 0.1 + top * 0.16), m = Math.cbrt(c.m[at]); this.ctx.audio.blip(p, { freq: 3900 / m, dur: 0.03, gain: g, noise: true, q: 6 }); this.ctx.audio.blip(p, { freq: 2350 / m, dur: 0.16, gain: g * 0.35, type: 'triangle' }); this.ctx.audio.blip(p, { freq: 5170 / m, dur: 0.1, gain: g * 0.14 }); }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const c = this.c, n = c.n; if (this.paused && c.grabLo >= 0) for (let i = 0; i < 4; i++) c.step(Math.min(0.0125, dt / 4));
    for (let i = 0; i < n; i++) { const x0 = c.rest(i), x = c.x(i), y = TOP - LEN * Math.cos(c.a[i]), s = Math.sin(c.a[i]), co = Math.cos(c.a[i]), hx = x - s * (R + 0.008), hy = y + co * (R + 0.008); this.balls.set(i, x, y, 0, R); this.balls.set(i + n, hx, hy, 0, 0.0095); this.grips[i].position.set(x, y, 0); for (const q of [0, 1]) this.threads.set(i * 2 + q, x0, TOP, q ? HALF : -HALF, hx, hy, 0, 0.0011); } this.balls.flush(); this.threads.flush();
    this.screen.draw(dt, (g, W, H) => { const f = H / 100, e = Math.max(0, Math.min(1, c.energy() / Math.max(1e-6, this.e0))), row = (y: number, name: string, v: number, color: string) => { g.font = `600 ${17 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK.text; g.fillText(name, 10 * f, y * f); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(96 * f, (y - 7) * f, W - 106 * f, 14 * f); g.fillStyle = color; if (v >= 0) g.fillRect(96 * f, (y - 7) * f, (W - 106 * f) * v, 14 * f); else g.fillRect(96 * f, (y - 7) * f, (W - 106 * f) * -v, 14 * f); }; row(22, t(L('энергия', 'energy')), e, INK.amber); let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, c.m[i]); const pm = Math.sqrt(2 * this.e0 * c.m.reduce((a, b) => a + b, 0)) || 1; row(50, t(L('импульс', 'momentum')), Math.min(1, Math.abs(c.momentum()) / pm), INK.teal); g.fillStyle = INK.text; g.font = `600 ${17 * f}px "PT Sans Narrow", sans-serif`; g.fillText(`${t(L('ударов', 'hits'))} ${this.clicks}`, 10 * f, 79 * f); }, info.distance < 4);
  }
  protected onDispose(): void { this.balls.dispose(); this.threads.dispose(); this.screen.dispose(); }
}
