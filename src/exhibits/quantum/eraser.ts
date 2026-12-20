import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { poisson, Sampler } from '../../science/doubleSlit';
import { joint } from '../../science/singlePhoton';
import { Lines, Sparks } from '../../visual/lines';
import { INK, type Screen, screenCase } from '../../visual/screen';
import { clearGlass, coil, HitPlate, Lab, lampMaterial, phosphor, whole, write } from './parts';

const { uniform } = TSL;
const W = 1.36, H = 0.35, Y = [1.96, 1.5, 1.08], R = 7.5, BINS = 80, AMBER = 0xff8a1e, TEAL = 0x18cdb8, FLY = 0.55, DX = -1.02, AX = 1.06, AY = 1.32;
interface Pair { x: number; y: number; t: number; ans?: 0 | 1 }

/** Quantum eraser as a sorting frame: the upper plate never changes, stripes appear only after sorting by the partner's answer. */
export class Eraser extends Lab {
  private plates = [0, 1, 2].map(() => new HitPlate(420, 108)); private bins = [0, 1, 2].map(() => new Float64Array(BINS)); private wait: Pair[] = []; private fly: { x: number; y0: number; y1: number; to: 1 | 2; t: number }[] = []; private total!: Sampler; private cond: Sampler[] = [];
  private sparks!: Sparks; private lines!: Lines; private chart!: Screen; private lamps = [lampMaterial(AMBER, 0), lampMaterial(TEAL, 0)]; private analyser = new THREE.Group(); private ringPhase = new THREE.Group(); private click = 0; private tints = [uniform(new THREE.Color(0.55, 0.74, 1)), uniform(new THREE.Color(AMBER)), uniform(new THREE.Color(TEAL))]; private drumGlow = lampMaterial(0x7fd0ff, 0.6);
  constructor() {
    super({
      id: 'eraser', wing: 'quantum', title: L('Квантовый ластик', 'The quantum eraser'), category: 'exact', size: { w: 2.5, d: 0.9, h: 2.45 }, spot: 0.2, console: { x: 1.72, z: 0.95, rot: -0.55 }, view: { x: 0.0, z: 2.05, look: 1.42 }, sound: { kind: 'hum', gain: 0.1, pitch: 1.5 },
      card: {
        summary: L('Частицы рождаются парами. Одна летит через две щели на верхнюю пластину, вторую ловят позже и спрашивают о первой. Иногда из отсортированных точек проступают полосы, но верхняя картина при этом не меняется ни на точку.', 'Particles are born in pairs. One flies through two slits onto the upper plate, its partner is caught later and asked about the first. Sometimes the sorted dots show stripes, yet the upper picture does not change by a single dot.'),
        change: L('Поверните анализатор справа: при 0° напарника спрашивают «через какую щель?», при 90° этот вопрос стирают. Малое кольцо сдвигает полосы. Задержите вопрос или задайте его заранее.', 'Turn the analyser on the right: at 0° the partner is asked “which slit?”, at 90° that question is erased. The small ring shifts the stripes. Delay the question, or ask it beforehand.'),
        observe: L('Полосы на средней пластине и антиполосы на нижней точно дополняют друг друга: вместе это снова ровное пятно. Без списка ответов напарника полос не увидит никто, поэтому сигнал в прошлое так не послать. Прошлое не меняется, меняется способ сортировки.', 'Stripes on the middle plate and anti-stripes on the lower one complete each other: together they are a plain smear again. Without the list of the partner’s answers nobody can see stripes, so no signal goes to the past. The past is not altered, only the way of sorting is.'),
        math: L('(|Л⟩|л⟩ + |П⟩|п⟩)/√2\nP(x, A) = ½|cos(θ/2)ψ_Л\n        + e^(−iχ)sin(θ/2)ψ_П|²\nP(x, A) + P(x, Б) =\n  ½(|ψ_Л|² + |ψ_П|²)\nСумма не зависит от θ и χ', '(|L⟩|l⟩ + |R⟩|r⟩)/√2\nP(x, A) = ½|cos(θ/2)ψ_L\n        + e^(−iχ)sin(θ/2)ψ_R|²\nP(x, A) + P(x, B) =\n  ½(|ψ_L|² + |ψ_R|²)\nThe sum does not depend on θ, χ'),
        limits: L('Вероятности точные, приборы идеальные: ни одна частица не теряется. В настоящих опытах напарник ждёт в катушке световода доли микросекунды, здесь секунды. Точки, падающие вниз, изображают сортировку по списку, сами частицы никуда не летят.', 'The probabilities are exact, the instruments ideal: no particle is lost. In real experiments the partner waits in a fibre coil for a fraction of a microsecond, here for seconds. The dots falling down picture the sorting by a list, the particles themselves do not move.'),
      },
      params: {
        theta: { type: 'number', label: L('Анализатор', 'Analyser'), min: 0, max: 90, default: 90, step: 1, unit: '°', digits: 0 },
        chi: { type: 'number', label: L('Сдвиг полос', 'Fringe shift'), min: 0, max: 360, default: 0, step: 1, unit: '°', digits: 0 },
        order: { type: 'enum', label: L('Вопрос задан', 'Asked'), default: 'after', options: [{ value: 'after', label: L('после', 'afterwards') }, { value: 'before', label: L('заранее', 'beforehand') }] },
        delay: { type: 'number', label: L('Задержка', 'Delay'), min: 0.2, max: 8, default: 1.6, unit: L('с', 's'), digits: 1 },
        rate: { type: 'number', label: L('Пар в сек.', 'Pairs / s'), min: 1, max: 1500, default: 150, log: true, digits: 0 },
        sort: { type: 'bool', label: L('Сортировать', 'Sort'), default: true },
        clear: { type: 'action', label: L('Обнулить', 'New plates'), color: 0x2f7f86 },
      },
    });
  }
  private get th(): number { return (this.num('theta') * Math.PI) / 180; } private get chi(): number { return (this.num('chi') * Math.PI) / 180; }
  protected build(): void {
    const k = this.kit(), front: [number, number, number] = [Math.PI / 2, 0, 0]; // walnut frame with three brass-edged plates
    for (const s of [-1, 1]) { k.box('walnutGloss', 0.06, 2.28, 0.1, [s * (W / 2 + 0.06), 1.14, 0], { bevel: 0.012, grain: 'y' }); k.block('walnut', 0.12, 0.08, 0.56, [s * (W / 2 + 0.06), 0, 0], { bevel: 0.02, grain: 'z' }); k.lathe('brass', [[0.03, 0], [0.036, 0.012], [0.02, 0.03], [0.032, 0.055], [0.018, 0.08], [0, 0.085]], [s * (W / 2 + 0.06), 2.28, 0], { seg: 28 }); }
    k.box('walnutGloss', W + 0.2, 0.09, 0.11, [0, 2.235, 0], { bevel: 0.014, grain: 'x' }); k.box('walnut', W + 0.1, 0.07, 0.06, [0, 0.28, 0], { bevel: 0.01, grain: 'x' }); k.collider('box', [0, 1.1, 0], [W + 0.2, 2.2, 0.3]); k.label(L('СУММА НЕ МЕНЯЕТСЯ НИКОГДА', 'THE SUM NEVER CHANGES'), [0, 2.235, 0.0565], 0.05, { font: 'serif', weight: 700 }); const names = [null, L('ОТВЕТ А', 'ANSWER A'), L('ОТВЕТ Б', 'ANSWER B')];
    Y.forEach((y, i) => { for (const s of [-1, 1]) { k.box('brass', W + 0.03, 0.014, 0.035, [0, y + s * (H / 2 + 0.007), 0.012], { bevel: 0.003 }); k.box('brass', 0.014, H, 0.035, [s * (W / 2 + 0.007), y, 0.012], { bevel: 0.003 }); } k.box('enamelBlack', W, H, 0.02, [0, y, -0.012], { bevel: 0 }); if (names[i]) { k.box('brassDark', 0.3, 0.05, 0.01, [0, y + H / 2 + 0.041, 0.02], { bevel: 0.002 }); k.label(names[i]!, [0, y + H / 2 + 0.041, 0.0256], 0.036, { font: 'serif', color: i === 1 ? '#ffb765' : '#7ff0e0', weight: 700 }); } });
    for (const x of [-0.45, 0.45]) for (let i = 0; i < 2; i++) k.rod('brassDark', [x, Y[i] - H / 2, -0.005], [x, Y[i + 1] + H / 2, -0.005], 0.004); this.memory(k); this.analyserStand(k);
    const cw = 1.3, ch = 0.4; screenCase(k, cw, ch, [0, 0.6, 0.12], [-0.34, 0, 0], { mat: 'walnut' }); for (const s of [-1, 1]) k.box('walnut', 0.05, 0.34, 0.1, [s * 0.6, 0.53, 0.0], { bevel: 0.01, grain: 'y' }); this.addKit(k); this.chart = this.display(cw, ch, 1000, 10, [0, 0.6, 0.12], [-0.34, 0, 0]);
    const a = this.kit(); a.box('brass', 0.3, 0.018, 0.012, [0, 0, 0.004], { bevel: 0.004 }); a.box('enamelRed', 0.05, 0.026, 0.014, [0.13, 0, 0.004], { bevel: 0.005 }); a.cyl('brass', 0.07, 0.016, [0, 0, 0.004], { r: front, seg: 40 }); this.analyser.add(a.build('analyser')); this.analyser.position.set(AX, AY, 0.004); this.add(this.analyser); this.turnable(this.analyser, 0.2, L('что спросить у напарника', 'what to ask the partner'), (r) => this.put('theta', this.num('theta') + (r * 180) / Math.PI * 0.6));
    const b = this.kit(); b.knob('brassDark', 0.036, 0.03, [0, 0, 0], front); b.box('ivory', 0.004, 0.02, 0.002, [0, 0.022, 0.031], { bevel: 0 }); this.ringPhase.add(b.build('phase')); this.ringPhase.position.set(AX, AY, 0.016); this.add(this.ringPhase); this.turnable(this.ringPhase, 0.05, L('сдвинуть полосы', 'shift the stripes'), (r) => this.put('chi', (this.num('chi') + (r * 180) / Math.PI + 360) % 360));
    this.plates.forEach((p, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), phosphor(p, this.tints[i])); m.position.set(0, Y[i], 0.0005); this.add(m); this.defer(() => p.dispose()); }); this.sparks = new Sparks(420); this.add(this.sparks.mesh); this.lines = new Lines(8, { width: 0.004 }); this.add(this.lines.mesh); this.defer(() => { this.sparks.dispose(); this.lines.dispose(); }); this.retune();
  }
  /** Left column: the crystal that makes pairs and the fibre drums that keep the partners. */
  private memory(k: ReturnType<Eraser['kit']>): void {
    const front: [number, number, number] = [Math.PI / 2, 0, 0]; k.lathe('steelDark', [[0.2, 0], [0.2, 0.02], [0.07, 0.04], [0.035, 0.08], [0.03, 0.82]], [DX, 0, 0.02], { seg: 36 }); k.collider('cylinder', [DX, 0.7, 0.02], [0.2, 1.4, 0.2]); k.cyl('steelDark', 0.022, 0.9, [DX, 1.15, -0.04], { seg: 18 });
    for (const y of [0.98, 1.34]) { coil(k.at(DX, y, 0.02, Math.PI / 2, 0, 0), 0.05, 0.155, 0.11, { turns: 9, mat: 'ivory', flange: 'brass' }); k.cyl('brass', 0.05, 0.17, [DX, y, 0.02], { r: front, seg: 28 }); k.torus(this.drumGlow.m, 0.1, 0.0035, [DX, y, 0.083], { r: front, seg: 48, sides: 6 }); }
    k.box('walnut', 0.36, 0.06, 0.04, [DX, 0.76, 0.05], { bevel: 0.006 }); k.label(L('ПАМЯТЬ НАПАРНИКОВ', 'PARTNERS IN STORE'), [DX, 0.76, 0.0708], 0.03, { weight: 700, font: 'serif' }); k.box('enamelGreen', 0.2, 0.15, 0.17, [DX, 1.7, 0.0], { bevel: 0.012 }); k.box(clearGlass(0xb088ff, { body: 0.35, rim: 0.6 }), 0.05, 0.05, 0.05, [DX, 1.81, 0], { r: [0.2, 0.6, 0.3], bevel: 0.002 }); k.lathe('brass', [[0.045, 0], [0.05, 0.004], [0.042, 0.012], [0, 0.012]], [DX, 1.775, 0], { seg: 28 }); k.label(L('ПАРЫ', 'PAIRS'), [DX, 1.7, 0.0865], 0.04, { weight: 700, font: 'serif' }); k.cyl('brass', 0.03, 0.05, [DX, 1.61, -0.02], { seg: 20 });
  }
  /** Right column: the question put to the partner. */
  private analyserStand(k: ReturnType<Eraser['kit']>): void {
    const front: [number, number, number] = [Math.PI / 2, 0, 0]; k.lathe('steelDark', [[0.2, 0], [0.2, 0.02], [0.07, 0.04], [0.035, 0.08], [0.03, 1.06]], [AX, 0, 0], { seg: 36 }); k.collider('cylinder', [AX, 0.7, 0], [0.2, 1.4, 0.2]); k.lathe('brass', [[0.17, -0.02], [0.215, -0.02], [0.22, 0], [0.215, 0.02], [0.17, 0.02], [0.17, -0.02]], [AX, AY, 0], { r: front, seg: 64 }); k.cyl('enamelCream', 0.2, 0.01, [AX, AY, -0.012], { r: front, seg: 56 }); const G = k.at(AX, AY, -0.006);
    for (let i = 0; i <= 18; i++) { const a = Math.PI - (i / 18) * Math.PI, big = i % 9 === 0; G.box('black', big ? 0.026 : 0.014, big ? 0.003 : 0.0016, 0.0006, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0], { r: [0, 0, a], bevel: 0 }); } G.label(L('щель?', 'slit?'), [-0.07, -0.08, 0.0008], 0.034, { color: '#2a1808', font: 'serif', weight: 700 }); G.label(L('стёрто', 'erased'), [0.075, -0.08, 0.0008], 0.034, { color: '#2a1808', font: 'serif', weight: 700 });
    k.box('walnut', 0.44, 0.06, 0.05, [AX, AY - 0.265, 0.005], { bevel: 0.008 }); k.label(L('ВОПРОС НАПАРНИКУ', 'ASK THE PARTNER'), [AX, AY - 0.265, 0.0308], 0.034, { font: 'serif', weight: 700 }); k.box('walnut', 0.3, 0.05, 0.04, [AX, AY + 0.245, -0.005], { bevel: 0.008 }); k.rod('steelDark', [AX, AY + 0.2, -0.02], [AX, AY + 0.3, -0.02], 0.014);
    for (const s of [0, 1]) { const x = AX - 0.1 + s * 0.2, y = AY + 0.3; k.cyl('brass', 0.038, 0.03, [x, y, 0], { r: front, seg: 30 }); k.sphere(this.lamps[s].m, 0.027, [x, y, 0.015], 20); k.label(s ? L('Б', 'B') : L('А', 'A'), [x, y - 0.0535, 0.0158], 0.044, { font: 'serif', color: s ? '#7ff0e0' : '#ffb765', weight: 700 }); } k.tube('rubber', [[DX + 0.02, 0.86, -0.05], [-0.8, 0.4, -0.2], [0, 0.2, -0.24], [0.8, 0.4, -0.2], [AX, 1.0, -0.06]], 0.008, { smooth: 40 });
  }
  private retune(): void { this.total = new Sampler(-R, R, (x) => { const p = joint(x, 0); return p.A + p.B; }, 900); this.cond = [new Sampler(-R, R, (x) => joint(x, this.th, this.chi).A, 900), new Sampler(-R, R, (x) => joint(x, this.th, this.chi).B, 900)]; }
  private clear(from = 0): void { for (let i = from; i < 3; i++) { this.plates[i].clear(); this.bins[i].fill(0); } this.fly.length = 0; if (!from) this.wait.length = 0; this.chart?.invalidate(); }
  protected onParam(k: string): void { if (k === 'theta' || k === 'chi') { this.retune(); this.clear(1); if (this.params.str('order') === 'before') this.wait.length = 0; } if (k === 'order') { this.wait.length = 0; this.clear(1); } }
  protected onAction(): void { this.clear(); }
  protected onReset(): void { this.retune(); this.clear(); }
  private mark(i: number, x: number, y: number): void { const u = x / (2 * R) + 0.5; this.plates[i].hit(u, y); this.bins[i][Math.min(BINS - 1, Math.max(0, Math.floor(u * BINS)))]++; }
  /** The partner answers: the chance depends on where the first particle has landed. */
  private ask(p: Pair): 0 | 1 { if (p.ans !== undefined) return p.ans; const q = joint(p.x, this.th, this.chi); return Math.random() * (q.A + q.B) < q.A ? 0 : 1; }
  private blink(a: 0 | 1): void { this.lamps[a].level.value = Math.min(6, this.lamps[a].level.value + 2.5); }
  private send(p: Pair, a: 0 | 1): void { if (!this.params.bool('sort')) return; if (this.fly.length < 260) this.fly.push({ x: (p.x / (2 * R)) * W, y0: Y[0] + (p.y - 0.5) * H, y1: Y[a + 1] + (p.y - 0.5) * H, to: (a + 1) as 1 | 2, t: 0 }); this.mark(a + 1, p.x, p.y); }
  protected tick(dt: number): void {
    for (const l of this.lamps) l.level.value *= Math.exp(-dt * 7); const n = poisson(this.num('rate') * dt), before = this.params.str('order') === 'before', d = this.num('delay');
    for (let i = 0; i < n; i++) { const y = 0.07 + 0.86 * Math.random(); if (before) { const a = Math.random() * (this.cond[0].total + this.cond[1].total) < this.cond[0].total ? 0 : 1; this.wait.push({ x: this.cond[a].draw(Math.random()), y, t: this.time + d, ans: a }); this.blink(a); } else { const p = { x: this.total.draw(Math.random()), y, t: this.time + d }; this.mark(0, p.x, y); this.wait.push(p); } }
    if (n && this.time - this.click > 0.07) { this.click = this.time; this.ctx.audio.blip(this.at(0, Y[0], 0), { freq: 2300, dur: 0.012, gain: 0.07, noise: true, q: 5 }); }
    let q = 0; while (q < this.wait.length && this.wait[q].t <= this.time) { const p = this.wait[q++], a = this.ask(p); if (before) this.mark(0, p.x, p.y); else this.blink(a); this.send(p, a); } if (q) this.wait.splice(0, q); if (this.wait.length > 14000) this.wait.splice(0, this.wait.length - 14000);
    for (const f of this.fly) f.t += dt / FLY; this.fly = this.fly.filter((f) => f.t < 1);
  }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-8 * dt); this.analyser.rotation.z += (Math.PI - 2 * this.th - this.analyser.rotation.z) * k; this.ringPhase.rotation.z = -this.chi; this.drumGlow.level.value = 0.25 + Math.min(1.6, this.wait.length / 120); if (i.tier === 'far' && i.distance > 14) return; this.plates.forEach((p, j) => p.flush(dt, j ? 3 : 1.8));
    const before = this.params.str('order') === 'before', white = new THREE.Color(0.8, 0.9, 1), c = [null, new THREE.Color(AMBER), new THREE.Color(TEAL)]; let n = 0; // dots still waiting for an answer shine white on the upper plate
    for (let j = this.wait.length - 1; j >= 0 && n < 150 && !before; j--) { const p = this.wait[j]; this.sparks.set(n, (p.x / (2 * R)) * W, Y[0] + (p.y - 0.5) * H, 0.004, 0.0075); this.sparks.color(n++, white, 1.3); }
    for (const f of this.fly) { if (n >= 420) break; const e = f.t * f.t * (3 - 2 * f.t); this.sparks.set(n, f.x, f.y0 + (f.y1 - f.y0) * e, 0.04 + 0.04 * Math.sin(Math.PI * e), 0.0085); this.sparks.color(n++, c[f.to]!, 2.2); } this.sparks.count = n; this.sparks.flush();
    this.lines.begin().color(0xa070ff, 1.1).move(DX, 1.82, 0.03).to(-W / 2, Y[0], 0.02).end(); if (i.distance < 9) this.chart.draw(dt, (g, w, h) => this.paint(g, w, h), i.distance < 7);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const [, A, B] = this.bins, nA = this.plates[1].total, nB = this.plates[2].total, n = nA + nB, s = h * 0.092, y0 = h * 0.86, top = h * 0.6, x0 = w * 0.015, ww = w * 0.97, peak = 2.15, mean = Math.max(1, n) / BINS, bw = ww / BINS, f = (v: number) => (v / mean / peak) * top;
    write(g, L('столбики: А и Б, поставленные друг на друга', 'bars: A and B, stacked'), x0, h * 0.09, s); write(g, `${t(L('А', 'A'))} ${whole(nA)}   ${t(L('Б', 'B'))} ${whole(nB)}`, w * 0.985, h * 0.09, s, INK.amber, 'right', 'mono', 500); write(g, `${t(L('наверху всего', 'all on top'))}: ${whole(this.plates[0].total)}`, w * 0.985, h * 0.205, s * 0.95, '#cfe0ff', 'right');
    if (n) for (let i = 0; i < BINS; i++) { const a = f(A[i]), b = f(B[i]); g.globalAlpha = 0.85; g.fillStyle = '#ff8a1e'; g.fillRect(x0 + i * bw + 1, y0 - a, bw - 2, a); g.fillStyle = '#18cdb8'; g.fillRect(x0 + i * bw + 1, y0 - a - b, bw - 2, b); g.globalAlpha = 1; }
    const all = this.total.total, dens = (x: number, j: number) => { const p = joint(x, this.th, this.chi); return ((j ? p.A + p.B : p.A) * 2 * R) / all; };
    for (const j of [0, 1]) { g.strokeStyle = j ? '#ffffff' : '#fff2dc'; g.lineWidth = j ? 3.2 : 1.8; g.beginPath(); for (let i = 0; i <= 260; i++) { const y = y0 - (dens(-R + (2 * R * i) / 260, j) / peak) * top; if (i) g.lineTo(x0 + (ww * i) / 260, y); else g.moveTo(x0, y); } g.stroke(); }
    g.strokeStyle = INK.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + ww, y0); g.stroke(); const th = this.num('theta'); write(g, th > 60 ? L('внутри полосы, снаружи ровный холм', 'stripes inside, a plain hill outside') : th < 20 ? L('ответ называет щель: полос нет', 'the answer names the slit: no stripes') : L('узнано наполовину: полосы бледные', 'half known: pale stripes'), w / 2, h * 0.935, s * 0.95, INK.teal, 'center');
  }
}
