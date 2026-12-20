import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { FEIGENBAUM, R_INF, logistic, lyapunovLogistic, period, superstable } from '../../science/logistic';
import { Sparks } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { WorkerClient } from '../../workers/call';
import type { ChaosRequest } from '../../workers/chaos.worker';
import { Gate, loose } from './common';

const { texture, uniform, uv, vec2, vec3, mix, smoothstep, abs, fwidth, fract, step } = TSL;
/** Window of the drawing: r across, x upwards. */
type Win = [number, number, number, number];
const PW = 1.96, PH = 1.16, PX = -0.46, PY = 1.6, Z = 0.1, RAIL = PY - PH / 2 - 0.115, FULL: Win = [2.5, 4, 0, 1], ALPHA = 2.502907875;

/** A drawing machine for the logistic map: blueprint with a deep zoom, a brass carriage that sets r, and a cobweb beside it. */
export class Bifurcation extends Experiment {
  private worker = new WorkerClient<ChaosRequest, Float32Array>(() => new Worker(new URL('../../workers/chaos.worker.ts', import.meta.url), { type: 'module' }));
  private win: Win = [...FULL]; private goal: Win = [...FULL]; private texWin: Win = [...FULL]; private want = true; private dead = false; private data!: Float32Array; private tex!: THREE.DataTexture; private tw = 0; private th = 0; private level = 0;
  private uWin = uniform(new THREE.Vector4(...FULL)); private uTex = uniform(new THREE.Vector4(...FULL)); private uR = uniform(0); private plate!: THREE.Mesh; private carriage!: THREE.Group; private dots!: Sparks; private screen!: Screen; private table!: Screen; private strip!: Screen;
  private x = 0.5; private orbit: number[] = []; private wait = 0; private gate = new Gate(9, 3); private per = 0; private lam = 0; private known = -1; private drag: { x: number; y: number; win: Win } | null = null; private ratios: [number, number][] = [];
  constructor() {
    super({
      id: 'bifurcation', wing: 'chaos', title: L('Машина удвоений', 'The period-doubling machine'), category: 'exact', size: { w: 3.1, d: 0.5, h: 2.4 }, console: { x: 1.35, z: 1.25, rot: -0.5 }, view: { x: -0.05, z: 2.6, look: 1.5 }, spot: 0.25,
      card: {
        summary: L('Одна строчка школьной алгебры, повторяемая снова и снова. При малом r ответ один, потом два, четыре, восемь, и вдруг начинается хаос, а внутри хаоса прячутся уменьшенные копии всего чертежа.', 'One line of school algebra, repeated again and again. For small r there is one answer, then two, four, eight, and suddenly chaos, and inside the chaos hide smaller copies of the whole drawing.'),
        change: L('Катите латунную каретку по рельсу: она задаёт r. Крутите колёсико над чертежом, чтобы погрузиться в него, и тяните лист рукой. Кнопка «Глубже» ведёт точно к порогу хаоса.', 'Roll the brass carriage along its rail: it sets r. Turn the wheel over the drawing to dive into it, and pull the sheet by hand. The “Deeper” button leads exactly to the threshold of chaos.'),
        observe: L('С каждым нажатием «Глубже» лист увеличивается в 4.669 раза вширь и в 2.503 раза ввысь, а рисунок остаётся тем же. Эти числа одинаковы для множества разных систем, от тока до капающей воды.', 'With every press of “Deeper” the sheet grows 4.669 times in width and 2.503 times in height, and the drawing stays the same. These numbers are shared by many different systems, from electric circuits to dripping taps.'),
        math: L('xₙ₊₁ = r·xₙ·(1 − xₙ)\nδ = lim (rₙ − rₙ₋₁)/(rₙ₊₁ − rₙ) = 4.669201…\nα = 2.502907…  (Фейгенбаум, 1978)\nПорог хаоса: r∞ = 3.569945…\nλ = ⟨ln|r(1 − 2x)|⟩:  λ > 0 значит хаос', 'xₙ₊₁ = r·xₙ·(1 − xₙ)\nδ = lim (rₙ − rₙ₋₁)/(rₙ₊₁ − rₙ) = 4.669201…\nα = 2.502907…  (Feigenbaum, 1978)\nOnset of chaos: r∞ = 3.569945…\nλ = ⟨ln|r(1 − 2x)|⟩:  λ > 0 means chaos'),
        limits: L('Формула точна, но для настоящих популяций это лишь притча: там есть погода, болезни и соседи. На большой глубине чертёж упирается в 16 цифр машинного числа, поэтому погружение ограничено.', 'The formula is exact, but for real populations it is only a parable: they have weather, diseases and neighbours. At great depth the drawing runs into the 16 digits of a computer number, so the dive is limited.'),
      },
      params: {
        r: { type: 'number', label: L('Параметр r', 'Parameter r'), min: 2.5, max: 4, default: 3.5, digits: 5 },
        x0: { type: 'number', label: L('Начало x₀', 'Start x₀'), min: 0.01, max: 0.99, default: 0.3, digits: 2 },
        rate: { type: 'number', label: L('Шагов в с', 'Steps per s'), min: 0.5, max: 30, default: 5, log: true, digits: 1 },
        sound: { type: 'bool', label: L('Звук орбиты', 'Orbit sound'), default: true },
        fine: { type: 'number', label: L('Чёткость', 'Contrast'), min: 0.3, max: 3, default: 1, digits: 1 },
        deeper: { type: 'action', label: L('Глубже', 'Deeper') },
        back: { type: 'action', label: L('Назад', 'Back') },
        whole: { type: 'action', label: L('Весь лист', 'Whole sheet') },
        next: { type: 'action', label: L('Удвоение', 'Doubling') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), y0 = PY - PH / 2, y1 = PY + PH / 2, fw = PW + 0.16;
    // drawing board
    k.box('walnut', fw + 0.06, PH + 0.5, 0.05, [PX, PY - 0.1, 0.02], { bevel: 0.012, grain: 'x' }); for (const s of [-1, 1]) { k.box('walnutGloss', 0.06, PH + 0.1, 0.06, [PX + s * (PW / 2 + 0.035), PY, Z - 0.025], { bevel: 0.01, grain: 'y' }); k.box('walnutGloss', fw, 0.05, 0.06, [PX, s > 0 ? y1 + 0.03 : y0 - 0.065, Z - 0.025], { bevel: 0.01, grain: 'x' }); for (const q of [-1, 1]) k.screw([PX + s * (PW / 2 + 0.035), PY + q * (PH / 2 - 0.05), Z + 0.005], [Math.PI / 2, 0, 0], 0.008); }
    k.box('brass', PW + 0.012, 0.005, 0.004, [PX, y1 + 0.002, Z - 0.008], { bevel: 0.001 }); k.box('brass', PW + 0.012, 0.005, 0.004, [PX, y0 - 0.0365, Z - 0.008], { bevel: 0.001 });
    k.label(L('xₙ₊₁ = r · xₙ · (1 − xₙ)', 'xₙ₊₁ = r · xₙ · (1 − xₙ)'), [PX, y1 + 0.103, 0.0465], 0.05, { font: 'serif', weight: 700 });
    // rail with rack
    k.rod('steel', [PX - PW / 2 - 0.04, RAIL, 0.17], [PX + PW / 2 + 0.04, RAIL, 0.17], 0.013, 16); for (const s of [-1, 1]) { k.box('brass', 0.035, 0.09, 0.15, [PX + s * (PW / 2 + 0.05), RAIL, 0.115], { bevel: 0.008 }); k.knob('brassDark', 0.016, 0.014, [PX + s * (PW / 2 + 0.068), RAIL, 0.17], [0, 0, (-s * Math.PI) / 2]); } k.box('brassDark', PW, 0.018, 0.012, [PX, RAIL - 0.055, 0.052], { bevel: 0.001 }); for (let i = 0; i < 98; i++) k.box('brass', 0.008, 0.014, 0.008, [PX - PW / 2 + (i + 0.5) * 0.02, RAIL - 0.041, 0.052], { bevel: 0.001 });
    // cobweb instrument on the right
    const SX = 1.12, SW = 0.8, S1 = 0.72, S2 = 0.36; k.box('walnut', SW + 0.14, S1 + S2 + 0.24, 0.05, [SX, PY - 0.1, 0.02], { bevel: 0.012, grain: 'y' }); screenCase(k, SW, S1, [SX, PY + 0.14, 0.09], [0, 0, 0], { mat: 'brassDark', depth: 0.04 }); screenCase(k, SW, S2, [SX, PY - 0.48, 0.09], [0, 0, 0], { mat: 'brassDark', depth: 0.04 }); k.collider('box', [0, 1.5, 0.05], [3.1, 1.8, 0.22]); this.addKit(k);
    this.screen = new Screen(SW, S1, 1000, 15); this.screen.mesh.position.set(SX, PY + 0.14, 0.09); this.add(this.screen.mesh); this.table = new Screen(SW, S2, 1000, 4); this.table.mesh.position.set(SX, PY - 0.48, 0.09); this.add(this.table.mesh); this.strip = new Screen(PW, 0.032, 1100, 12); this.strip.mesh.position.set(PX, y0 - 0.018, Z - 0.004); this.add(this.strip.mesh);
    this.sheet(); this.cart();
    const a: number[] = []; for (let i = 0; i < 8; i++) a.push(superstable(i)); for (let i = 1; i < 7; i++) this.ratios.push([a[i], (a[i] - a[i - 1]) / (a[i + 1] - a[i])]);
    this.x = this.num('x0'); this.analyse();
  }
  private sheet(): void {
    const q = Math.max(0.5, Math.min(1, this.ctx.quality.simScale)); this.tw = Math.round(1280 * q); this.th = Math.round(760 * q); this.data = new Float32Array(this.tw * this.th); this.tex = new THREE.DataTexture(this.data, this.tw, this.th, THREE.RedFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true; this.defer(() => this.tex.dispose());
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), W = this.uWin, T = this.uTex, p = uv(), r = mix(W.x, W.y, p.x), x = mix(W.z, W.w, p.y), st = vec2(r.sub(T.x).div(T.y.sub(T.x)), x.sub(T.z).div(T.w.sub(T.z))), inside = step(0, st.x).mul(step(st.x, 1)).mul(step(0, st.y)).mul(step(st.y, 1));
    // bilinear by hand: float textures are not filterable everywhere
    const sz = vec2(this.tw, this.th), g = st.mul(sz).sub(0.5), i = g.floor(), f = fract(g), at = (a: number, b: number) => texture(this.tex, i.add(vec2(a + 0.5, b + 0.5)).div(sz)).r, ink = mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y).mul(inside);
    const lines = (step2: number, px: number) => { const c = p.mul(vec2(PW / step2, PH / step2)), d = TSL.min(abs(fract(c.x.sub(0.5)).sub(0.5)).div(fwidth(c.x)), abs(fract(c.y.sub(0.5)).sub(0.5)).div(fwidth(c.y))); return smoothstep(px, 0, d).mul(smoothstep(0.35, 0.08, fwidth(c.x))); }, gridInk = lines(0.0245, 0.9).mul(0.07).add(lines(0.245, 1.1).mul(0.14));
    const k = ink.mul(this.uContrast).clamp(0, 1), blue = mix(vec3(0.006, 0.026, 0.11), vec3(0.01, 0.045, 0.15), p.y), slit = smoothstep(0.0011, 0.0005, abs(p.x.sub(this.uR))), col = mix(blue.add(gridInk.mul(vec3(0.25, 0.45, 0.7))), vec3(0.86, 0.93, 1), k.mul(0.92));
    m.colorNode = col; m.emissiveNode = vec3(0.6, 0.8, 1).mul(k).mul(0.1).add(vec3(1, 0.55, 0.12).mul(slit).mul(0.8)).mul(GLOW);
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), m); this.plate.position.set(PX, PY, Z - 0.012); this.plate.receiveShadow = true; this.add(this.plate); this.dots = new Sparks(20); this.add(this.dots.mesh);
    const box = new THREE.Box3(new THREE.Vector3(-PW / 2, -PH / 2, -0.01), new THREE.Vector3(PW / 2, PH / 2, 0.01)), loc = new THREE.Vector3(), o = new THREE.Vector3(), n = new THREE.Vector3(), pl = new THREE.Plane(), hit = (ray: THREE.Ray): [number, number] | null => { this.plate.getWorldPosition(o); n.set(0, 0, 1).transformDirection(this.plate.matrixWorld); pl.setFromNormalAndCoplanarPoint(n, o); if (!ray.intersectPlane(pl, loc)) return null; this.plate.worldToLocal(loc); return [loc.x / PW + 0.5, loc.y / PH + 0.5]; };
    this.touch({ object: this.plate, box, cursor: 'drag', hint: L('тянуть; колёсико приближает', 'pull; the wheel zooms'), reach: 4, onPress: (i2) => { const h = hit(i2.ray); this.drag = h ? { x: h[0], y: h[1], win: [...this.goal] } : null; }, onDrag: (i2) => { const h = hit(i2.ray), d = this.drag; if (!h || !d) return; const w = d.win, a = (d.x - h[0]) * (w[1] - w[0]), b = (d.y - h[1]) * (w[3] - w[2]); this.aim([w[0] + a, w[1] + a, w[2] + b, w[3] + b]); this.win = [...this.goal]; }, onRelease: () => { this.drag = null; }, onWheel: (s, fine) => { const h = hit(this.ctx.interaction.ray); if (!h) return; const f = Math.exp(-s * (fine ? 0.06 : 0.22)), w = this.goal, R = w[0] + h[0] * (w[1] - w[0]), X = w[2] + h[1] * (w[3] - w[2]); this.aim([R - (R - w[0]) * f, R + (w[1] - R) * f, X - (X - w[2]) * f, X + (w[3] - X) * f]); this.level = 0; } });
  }
  private uContrast = uniform(1);
  private cart(): void {
    const k = this.kit(); k.box('brass', 0.11, 0.06, 0.05, [0, 0, 0], { bevel: 0.01 }); for (const s of [-1, 1]) { k.cyl('brassDark', 0.02, 0.014, [s * 0.036, 0.026, 0.03], { r: [Math.PI / 2, 0, 0], seg: 24 }); k.cyl('steel', 0.006, 0.02, [s * 0.036, 0.026, 0.032], { r: [Math.PI / 2, 0, 0], seg: 12 }); } k.knob('walnutGloss', 0.026, 0.036, [0, -0.006, 0.025], [Math.PI / 2, 0, 0]);
    const top = PY + PH / 2 - RAIL; for (const s of [-1, 1]) k.box('brass', 0.005, top, 0.003, [s * 0.012, top / 2 + 0.02, -0.052], { bevel: 0.001 }); k.box('brass', 0.04, 0.016, 0.02, [0, top + 0.02, -0.05], { bevel: 0.004 }); k.box('brass', 0.034, 0.05, 0.05, [0, 0.045, -0.03], { bevel: 0.004 });
    this.carriage = k.build('carriage'); this.carriage.position.set(PX, RAIL, 0.17); this.root.add(this.carriage); loose(this.handle(this.carriage, 'x', 0.1, L('катить каретку', 'roll the carriage'), (p) => { const u = Math.max(0, Math.min(1, (p.x - PX) / PW + 0.5)); this.params.set('r', Math.max(2.5, Math.min(4, this.win[0] + u * (this.win[1] - this.win[0])))); }, { reach: 4, onWheel: (s, fine) => this.params.set('r', Math.max(2.5, Math.min(4, this.num('r') + s * (fine ? 0.0002 : 0.004) * ((this.win[1] - this.win[0]) / 1.5)))) }));
  }
  private aim(w: Win): void { let [a, b, c, d] = w; const W = Math.max(3e-9, Math.min(1.5, b - a)), V = Math.max(3e-8, Math.min(1, d - c)), mr = (a + b) / 2, mx = (c + d) / 2; a = Math.max(2.5, Math.min(4 - W, mr - W / 2)); c = Math.max(0, Math.min(1 - V, mx - V / 2)); this.goal = [a, a + W, c, c + V]; this.want = true; }
  /** Windows that show the same picture at every depth: around the point where all doublings accumulate. */
  private depth(n: number): void { this.level = Math.max(0, Math.min(11, n)); if (!this.level) { this.aim([...FULL]); return; } const w = 1.5 / FEIGENBAUM ** this.level, v = 1 / ALPHA ** this.level; const s = this.level % 2 ? 0.46 : 0.54; this.aim([R_INF - w * 0.62, R_INF + w * 0.38, 0.5 - v * s, 0.5 + v * (1 - s)]); }
  private render(): void {
    if (!this.want || this.worker.busy || this.dead) return; this.want = false; const w: Win = [...this.goal], span = w[1] - w[0], deep = Math.max(0, Math.log10(1.5 / span)), settle = Math.round(400 + deep * 900), plot = Math.round(4200 * Math.min(14, 1 / Math.max(0.02, w[3] - w[2])) ** 0.75);
    this.worker.run({ op: 'diagram', r0: w[0], r1: w[1], x0: w[2], x1: w[3], w: this.tw, h: this.th, settle, plot }).then((d) => { if (this.dead) return; this.data.set(d); this.tex.needsUpdate = true; this.texWin = w; (this.uTex.value as THREE.Vector4).set(...w); }).catch(() => { this.want = false; });
  }
  private analyse(): void { const r = this.num('r'); if (r === this.known) return; this.known = r; this.per = period(r, 64, 1e-7, 4000); this.lam = lyapunovLogistic(r, 1500, 400); }
  private restart(): void { this.x = this.num('x0'); this.orbit.length = 0; this.wait = 0; }
  protected onParam(k: string, v: ParamValue): void { if (k === 'x0') this.restart(); else if (k === 'fine') this.uContrast.value = v; }
  protected onAction(k: string): void { if (k === 'deeper') { if (this.level < 5) this.params.set('r', R_INF); this.depth(this.level + 1); } else if (k === 'back') this.depth(this.level - 1); else if (k === 'whole') this.depth(0); else { const r = this.num('r'), n = this.ratios.find(([q]) => q > r + 1e-5); this.params.set('r', n ? n[0] : this.ratios[0][0]); } }
  protected onReset(): void { this.depth(0); this.restart(); }
  protected getState(): unknown { return { w: this.goal }; }
  protected setState(v: any): void { if (Array.isArray(v?.w) && v.w.length === 4 && v.w.every(Number.isFinite)) { this.aim(v.w as Win); this.win = [...this.goal]; } }
  protected tick(dt: number): void {
    this.gate.tick(dt); const rate = this.num('rate'); this.wait += dt * rate; const r = this.num('r');
    while (this.wait >= 1) { this.wait -= 1; this.x = logistic(r, this.x); if (!(this.x >= 0 && this.x <= 1)) this.x = this.num('x0'); this.orbit.push(this.x); if (this.orbit.length > 90) this.orbit.shift(); if (this.params.bool('sound') && this.gate.ok()) this.ctx.audio.blip(this.carriage.getWorldPosition(new THREE.Vector3()), { freq: 180 * 2 ** (this.x * 2.4), dur: Math.min(0.35, 0.8 / rate), gain: 0.09, type: 'triangle' }); }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const w = this.win, g = this.goal, f = 1 - Math.exp(-dt * 5); let moving = false;
    { const s0 = w[1] - w[0], s1 = g[1] - g[0], v0 = w[3] - w[2], v1 = g[3] - g[2], s = s0 * (s1 / s0) ** f, v = v0 * (v1 / v0) ** f, kr = Math.abs(s1 - s0) > 1e-12 * s0 ? (s0 - s) / (s0 - s1) : f, kx = Math.abs(v1 - v0) > 1e-12 * v0 ? (v0 - v) / (v0 - v1) : f, a = w[0] + (g[0] - w[0]) * kr, c = w[2] + (g[2] - w[2]) * kx; if (Math.abs(s / s1 - 1) > 1e-3 || Math.abs(a - g[0]) > 1e-3 * s1) moving = true; this.win = moving ? [a, a + s, c, c + v] : [...g]; }
    // in the shader the windows are taken relative to the texture window: 32 bit numbers are too coarse for deep dives
    const T = this.texWin, W = this.win, A = T[1] - T[0], B = T[3] - T[2]; (this.uTex.value as THREE.Vector4).set(0, 1, 0, 1); (this.uWin.value as THREE.Vector4).set((W[0] - T[0]) / A, (W[1] - T[0]) / A, (W[2] - T[2]) / B, (W[3] - T[2]) / B);
    this.render(); this.analyse(); const r = this.num('r'), u = (r - W[0]) / (W[1] - W[0]), on = u >= 0 && u <= 1, uc = Math.max(0, Math.min(1, u)); this.uR.value = on ? uc : -1; this.carriage.position.x = PX + (uc - 0.5) * PW;
    const c = new THREE.Color(), O = this.orbit, n = Math.min(20, O.length); this.dots.count = Math.max(1, n); for (let i = 0; i < n; i++) { const v = (O[O.length - 1 - i] - W[2]) / (W[3] - W[2]), ok = on && v > 0 && v < 1; this.dots.set(i, PX + (uc - 0.5) * PW, PY + (v - 0.5) * PH, Z + 0.004, ok ? (i ? 0.011 : 0.026) : 0); this.dots.color(i, c.set(i ? 0xff8a2c : 0xffe0a8), i ? 0.5 * (1 - i / 20) : 1); } this.dots.flush();
    const near = info.distance < 6; this.strip.draw(dt, (q, w2, h) => { q.font = `600 ${h * 0.68}px "IBM Plex Mono", monospace`; q.textBaseline = 'middle'; q.fillStyle = INK.text; const span = W[1] - W[0], p10 = 10 ** Math.floor(Math.log10(span / 5)), st = [1, 2, 5, 10].map((m) => m * p10).find((m) => span / m <= 7)!, dg = Math.max(1, Math.min(11, -Math.floor(Math.log10(st) + 1e-9))); for (let v = Math.ceil(W[0] / st) * st; v < W[1]; v += st) { const x = ((v - W[0]) / span) * w2; q.fillRect(x, 0, 2, h * 0.3); q.textAlign = x < w2 * 0.06 ? 'left' : x > w2 * 0.94 ? 'right' : 'center'; q.fillText(v.toFixed(dg), x, h * 0.62); } q.textAlign = 'left'; }, near);
    this.screen.draw(dt, (q, w2, h) => this.web(q, w2, h, r), near); this.table.draw(dt, (q, w2, h) => this.numbers(q, w2, h, r), near);
  }
  private web(g: CanvasRenderingContext2D, W: number, H: number, r: number): void {
    const f = H / 100, p = new Plot(g, { x: 9 * f, y: 11 * f, w: W - 14 * f, h: 81 * f }, { min: 0, max: 1, ticks: 4 }, { min: 0, max: 1, ticks: 4 }).frame('', 3.6 * f); g.font = `700 ${5 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK.text; g.fillText(t(L('паутина: каждый ответ снова становится вопросом', 'cobweb: every answer becomes the next question')), 9 * f, 5.4 * f);
    p.fn((x) => x, INK.axis, 0.5 * f); p.fn((x) => logistic(r, x), INK.blue, 1 * f); const o = this.orbit, n = o.length; for (let i = Math.max(1, n - 60); i < n; i++) { const a = o[i - 1], b = o[i], k = (i - (n - 60)) / 60; g.globalAlpha = 0.12 + 0.88 * Math.max(0, k) ** 2; p.line(3, (j) => (j === 0 ? [a, a] : j === 1 ? [a, b] : [b, b]), INK.amber, 0.65 * f, false); } g.globalAlpha = 1; if (n) p.dot(o[n - 1], o[n - 1], INK.amber, 1.3 * f);
  }
  private numbers(g: CanvasRenderingContext2D, W: number, H: number, r: number): void {
    const f = H / 100; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${11 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = this.lam > 0 ? INK.red : INK.teal; g.fillText(this.per ? `${t(L('цикл из', 'cycle of'))} ${this.per}` : this.lam > 0 ? t(L('хаос', 'chaos')) : t(L('порог хаоса', 'edge of chaos')), 8 * f, 13 * f); g.font = `500 ${9 * f}px "IBM Plex Mono", monospace`; g.fillStyle = INK.text; g.fillText(`r = ${r.toFixed(6)}`, 8 * f, 31 * f); g.fillText(`λ = ${this.lam.toFixed(3)}`, 8 * f, 45 * f); const z = 1.5 / (this.win[1] - this.win[0]); g.fillStyle = INK.amber; g.fillText(`× ${z < 1e4 ? z.toFixed(z < 10 ? 1 : 0) : z.toExponential(1)}`, 8 * f, 62 * f);
    g.fillStyle = INK.text; g.font = `700 ${8.6 * f}px "PT Sans Narrow", sans-serif`; g.fillText(t(L('отношение соседних шагов', 'ratio of successive steps')), W * 0.46, 11 * f); g.font = `500 ${8.2 * f}px "IBM Plex Mono", monospace`; this.ratios.slice(0, 5).forEach(([, d], i) => { g.fillStyle = INK.teal; g.fillText(`${2 ** (i + 1)}`.padStart(2), W * 0.46, (25 + i * 12) * f); g.fillStyle = INK.text; g.fillText(d.toFixed(6), W * 0.58, (25 + i * 12) * f); }); g.fillStyle = INK.amber; g.fillText('δ', W * 0.48, 88 * f); g.fillText(FEIGENBAUM.toFixed(6), W * 0.58, 88 * f);
  }
  protected onDispose(): void { this.dead = true; this.worker.dispose(); this.screen.dispose(); this.table.dispose(); this.strip.dispose(); this.dots.dispose(); }
}
