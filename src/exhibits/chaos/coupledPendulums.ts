import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Metronomes, SpringRow } from '../../science/coupled';
import { Balls, Rods } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { Gate, loose } from './common';

const BEAM = 2.52, ROD = 1.18, SPAN = 2.5, MAX = 16, H = 1 / 600, COILS = 9, SEG = 7, NM = 5, DESK = 0.8, MR = 0.2, MX = 0.39, RB = 0.052;

/** A walnut beam with a row of pendulums joined by springs; below it five metronomes on a board that rolls. */
export class CoupledPendulums extends Experiment {
  private row!: SpringRow; private met!: Metronomes; private balls!: Balls; private rods!: Rods; private springs!: Rods; private grips: { enabled?: boolean }[] = []; private anchors: THREE.Object3D[] = [];
  private board = new THREE.Group(); private hands: THREE.Group[] = []; private needle!: THREE.Group; private rollers: THREE.Object3D[] = []; private acc = 0; private acc2 = 0; private old = new Float64Array(NM); private screen!: Screen; private hist = new Float32Array(2 * 400); private hN = 0; private hT = 0; private gate = new Gate(14, 6); private sync = 0; private V = new THREE.Vector3(); private clock = 0;
  constructor() {
    super({
      id: 'coupled-pendulums', wing: 'chaos', title: L('Связанные маятники и часы Гюйгенса', "Coupled pendulums and Huygens' clocks"), category: 'simplified', size: { w: 3.2, d: 1.9, h: 2.7 }, console: { x: 1.95, z: 1.05, rot: -0.5 }, view: { x: 0.6, z: 2.7, look: 1.4 },
      card: {
        summary: L('Качните один маятник: через пружины он отдаст всё движение соседу, а потом получит обратно. Внизу пять метронома спорят о ритме, пока общая доска их не примирит.', 'Swing one pendulum: through the springs it gives all its motion to the neighbour and then gets it back. Below, five metronomes argue about the rhythm until a shared board makes peace.'),
        change: L('Потяните любой шар на себя или качните стрелку метронома. Меняйте число маятников, жёсткость пружин, разнобой метрономов. Доску можно закрепить.', 'Pull any ball towards you or push the hand of a metronome. Change the number of pendulums, the stiffness of the springs, how badly the metronomes disagree. The board can be locked.'),
        observe: L('С двумя маятниками видны биения: один замирает, когда второй качается сильнее всего. С длинным рядом по нему бежит волна. Метрономы через полминуты тикают в один голос, но только на свободной доске.', 'With two pendulums you see beats: one stands still while the other swings widest. Along a long row a wave runs. After half a minute the metronomes tick with one voice, but only if the board is free.'),
        math: L('θᵢ″ = −(g/l)·sin θᵢ + κ(θᵢ₋₁ − 2θᵢ + θᵢ₊₁)\nБиения двух: T = 2π/(√(g/l+2κ) − √(g/l))\nМетрономы на доске:\nθ″ = −ω²sin θ − x″cos θ\n     − μω((θ/θ₀)² − 1)·θ′\nx = −β·Σ sin θ  (общий центр масс стоит)', 'θᵢ″ = −(g/l)·sin θᵢ + κ(θᵢ₋₁ − 2θᵢ + θᵢ₊₁)\nBeats of two: T = 2π/(√(g/l+2κ) − √(g/l))\nMetronomes on the board:\nθ″ = −ω²sin θ − x″cos θ\n     − μω((θ/θ₀)² − 1)·θ′\nx = −β·Σ sin θ  (centre of mass stays)'),
        limits: L('Пружины действуют только вдоль качания и всегда пропорционально отклонению. Ход метронома описан гладким трением Ван дер Поля вместо зубчатого спуска, доска катится с небольшим трением.', 'The springs act only along the swing and always in proportion to it. The escapement of a metronome is modelled by smooth van der Pol friction instead of a toothed wheel, and the board rolls with a little friction.'),
      },
      params: {
        n: { type: 'number', label: L('Маятников', 'Pendulums'), min: 2, max: MAX, default: 11, step: 1, digits: 0 },
        spring: { type: 'number', label: L('Пружины', 'Springs'), min: 0, max: 30, default: 3, unit: '1/s²', digits: 1 },
        damp: { type: 'number', label: L('Трение', 'Friction'), min: 0, max: 0.6, default: 0.008, digits: 3 },
        first: { type: 'action', label: L('Качнуть край', 'Swing the end') },
        beats: { type: 'action', label: L('Биения', 'Beats') },
        free: { type: 'bool', label: L('Доска свободна', 'Board is free'), default: true },
        spread: { type: 'number', label: L('Разнобой', 'Disagreement'), min: 0, max: 8, default: 1, unit: '%', digits: 1 },
        beta: { type: 'number', label: L('Лёгкость доски', 'Light board'), min: 0.002, max: 0.05, default: 0.022, digits: 3 },
        mess: { type: 'action', label: L('Сбить ритм', 'Scramble') },
      },
    });
  }
  private px(i: number): number { return this.row.n === 2 ? (i - 0.5) * 0.62 : (i / (this.row.n - 1) - 0.5) * SPAN; }
  protected build(): void {
    const k = this.kit();
    for (const s of [-1, 1]) {
      const x = s * 1.46; k.block('iron', 0.2, 0.06, 1.16, [x, 0, 0], { bevel: 0.016 }); k.collider('box', [x, 0.06, 0], [0.22, 0.12, 1.16]); k.collider('cylinder', [x, 1.3, 0], [0.08, 2.5, 0.08]);
      k.lathe('walnutGloss', [[0.085, 0.06], [0.09, 0.14], [0.058, 0.2], [0.05, 0.26], [0.062, 0.6], [0.056, 1.3], [0.044, 1.95], [0.052, 2.12], [0.07, 2.2], [0.05, 2.26], [0.05, 2.45]], [x, 0, 0], { seg: 32 }); for (const y of [0.165, 2.2]) k.torus('brass', y < 1 ? 0.084 : 0.07, 0.008, [x, y, 0], { seg: 32 });
      for (const q of [-1, 1]) { k.tube('iron', [[x, 0.06, q * 0.5], [x, 0.16, q * 0.42], [x, 0.4, q * 0.14], [x, 0.62, q * 0.05]], 0.016, { smooth: 18, sides: 10 }); k.sphere('brass', 0.03, [x, 0.075, q * 0.53], 14); } k.sphere('brass', 0.055, [x, BEAM + 0.13, 0], 20); k.cyl('brass', 0.03, 0.05, [x, BEAM + 0.075, 0]);
    }
    k.box('walnut', 3.12, 0.11, 0.13, [0, BEAM, 0], { bevel: 0.016, grain: 'x' }); k.box('brass', 2.8, 0.012, 0.135, [0, BEAM - 0.05, 0], { bevel: 0.003 }); k.box('brassDark', 2.72, 0.03, 0.002, [0, BEAM + 0.005, 0.066], { bevel: 0 });
    for (let i = 0; i <= 54; i++) k.box('ivory', 0.0016, i % 6 ? 0.01 : 0.02, 0.001, [-1.35 + (i / 54) * 2.7, BEAM + 0.005, 0.0676], { bevel: 0 }); k.label(L('ХРИСТИАН ГЮЙГЕНС, 1665: «СИМПАТИЯ ЧАСОВ»', 'CHRISTIAAN HUYGENS, 1665: “THE SYMPATHY OF CLOCKS”'), [0, BEAM + 0.036, 0.0665], 0.026, { font: 'serif', weight: 700 });
    // cabinet with the metronomes
    k.cabinet(2.1, DESK, 0.52, [0, 0, 0], { top: 'marbleBlack' }); for (const z of [-0.12, 0.12]) k.box('steel', 1.7, 0.006, 0.016, [0, DESK + 0.003, z], { bevel: 0.001 }); for (const s of [-1, 1]) k.block('brass', 0.02, 0.03, 0.34, [s * 0.98, DESK, 0], { bevel: 0.004 });
    screenCase(k, 0.5, 0.2, [-0.5, 0.45, 0.285], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); const G = k.at(0.52, 0.45, 0.29); G.gaugeCase(0.12, [0, 0, 0]); for (let i = 0; i <= 10; i++) { const a = ((i / 10) * 1.5 - 0.75) * Math.PI; G.box('black', 0.0022, i % 5 ? 0.009 : 0.016, 0.0008, [Math.sin(a) * 0.1, Math.cos(a) * 0.1, 0.0035], { bevel: 0, r: [0, 0, -a] }); } G.label(L('СОГЛАСИЕ', 'UNISON'), [0, -0.05, 0.004], 0.018, { color: '#2a2018', weight: 700 }); G.label('0', [-0.058, -0.075, 0.004], 0.018, { color: '#2a2018' }); G.label('1', [0.058, -0.075, 0.004], 0.018, { color: '#2a2018' });
    this.addKit(k);
    this.screen = new Screen(0.5, 0.2, 1400, 15); this.screen.mesh.position.set(-0.5, 0.45, 0.285); this.add(this.screen.mesh);
    const nk = this.kit(); nk.extrude('enamelRed', [[-0.0035, -0.02], [0.0035, -0.02], [0.001, 0.088], [-0.001, 0.088]], 0.0016, [0, 0, 0], { bevel: 0.0003 }); nk.cyl('brass', 0.009, 0.006, [0, 0, 0.001], { r: [Math.PI / 2, 0, 0] }); this.needle = nk.build('needle'); this.needle.position.set(0.52, 0.45, 0.296); this.root.add(this.needle);
    // board and five metronomes
    this.board.position.set(0, DESK, 0); this.root.add(this.board); const b = this.kit(); b.box('walnutGloss', 1.72, 0.022, 0.36, [0, 0.067, 0], { bevel: 0.006, grain: 'x' }); for (const s of [-1, 1]) b.box('brass', 0.012, 0.026, 0.37, [s * 0.866, 0.067, 0], { bevel: 0.003 });
    for (let i = 0; i < NM; i++) {
      const m = b.at((i - 2) * 0.34, 0.078, 0), h = 0.235, w0 = 0.062, w1 = 0.026; for (const [z, d] of [[-0.02, 0.085]]) { void d; m.raw(i % 2 ? 'enamelBlack' : 'walnut', pyramid(w0, 0.052, w1, 0.022, h), { p: [0, 0.008, z] }); } m.box('brass', 0.14, 0.008, 0.12, [0, 0.004, -0.02], { bevel: 0.002 });
      m.box('ivory', 0.04, h * 0.82, 0.002, [0, h * 0.5 + 0.004, 0.0185], { bevel: 0, r: [-0.126, 0, 0] }); for (let j = 0; j < 9; j++) m.box('black', j % 2 ? 0.014 : 0.026, 0.001, 0.0006, [0, 0.05 + j * 0.018, 0.0254 - j * 0.0023], { bevel: 0, r: [-0.126, 0, 0] }); m.cyl('brass', 0.011, 0.012, [0, 0.03, 0.034], { r: [Math.PI / 2, 0, 0], seg: 18 }); m.sphere('brass', 0.008, [0, h + 0.014, -0.02], 12);
      const a = this.kit(); a.box('steel', 0.0032, MR + 0.035, 0.0016, [0, (MR + 0.035) / 2, 0], { bevel: 0 }); a.lathe('brass', [[0, -0.005], [0.016, -0.005], [0.019, 0], [0.016, 0.005], [0, 0.005]], [0, MR * 0.72, 0.001], { r: [Math.PI / 2, 0, 0], seg: 6 }); a.cyl('brass', 0.006, 0.008, [0, 0, 0.002], { r: [Math.PI / 2, 0, 0], seg: 14 }); const arm = a.build('hand'); arm.position.set((i - 2) * 0.34, 0.108, 0.044); this.board.add(arm); this.hands.push(arm);
      const o = new THREE.Object3D(); o.position.set((i - 2) * 0.34, 0.108 + MR * 0.8, 0.044); this.board.add(o); loose(this.handle(o, 'xy', 0.075, L('сбить с ритма', 'push off the beat'), (p) => { this.met.held = i; this.met.heldAngle = Math.max(-0.8, Math.min(0.8, Math.atan2((i - 2) * 0.34 - p.x, MR * 0.8))); }, { onRelease: () => { this.met.held = -1; o.position.x = (i - 2) * 0.34; } }));
    }
    this.addKit(b, 'board', this.board); for (const s of [-1, 1]) { const r = this.kit(); r.cyl('steel', 0.025, 0.32, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); for (const z of [-0.163, 0.163]) { r.cyl('brass', 0.018, 0.006, [0, 0, z], { r: [Math.PI / 2, 0, 0] }); r.box('enamelRed', 0.004, 0.034, 0.002, [0, 0, z * 1.022], { bevel: 0 }); } const g = r.build('roller'); g.position.set(s * 0.5, DESK + 0.031, 0); this.root.add(g); this.rollers.push(g); }
    // pendulums
    this.balls = new Balls(MAX * 2, { metal: 1, rough: 0.16, detail: 40 }); this.add(this.balls.mesh); this.rods = new Rods(MAX * 2, { metal: 1, rough: 0.3, detail: 10 }); this.add(this.rods.mesh); this.springs = new Rods((MAX - 1) * COILS * SEG, { metal: 1, rough: 0.28, detail: 5, shadow: false }); this.add(this.springs.mesh); for (let i = 0; i < this.springs.capacity; i++) this.springs.color(i, 0xd98a55);
    for (let i = 0; i < MAX; i++) { const o = new THREE.Object3D(); this.root.add(o); this.anchors.push(o); const pull = (p: THREE.Vector3) => { if (i < this.row.n) { this.row.held = i; this.row.heldAngle = Math.max(-0.8, Math.min(0.8, Math.atan2(p.z, Math.max(0.2, BEAM - 0.06 - p.y)))); } }; this.grips.push(loose(this.handle(o, 'zy', 0.075, L('потянуть', 'pull'), pull, { reach: 3.6, onPress: () => pull(o.position), onRelease: () => { this.row.held = -1; } }))); }
    this.makeRow(); this.makeMet();
  }
  private makeRow(): void { const n = this.num('n'); this.row = new SpringRow(n); this.row.w2 = 9.81 / ROD; this.phys(); this.grips.forEach((g, i) => { g.enabled = i < n; }); const c = new THREE.Color(), a = new THREE.Color(0xf0bd5c), b = new THREE.Color(0xb5542e); for (let i = 0; i < n; i++) { this.balls.color(i, c.copy(a).lerp(b, i / (n - 1))); this.balls.color(i + n, 0x9a9ea4); this.rods.color(i, 0xc9ced2); this.rods.color(i + n, 0x8c6a30); } this.balls.count = this.rods.count = n * 2; this.springs.count = (n - 1) * COILS * SEG; this.hN = 0; this.swing(); }
  private swing(): void { const r = this.row; r.a.fill(0); r.v.fill(0); r.held = -1; r.a[0] = 0.62; if (r.n > 5) { r.a[1] = 0.34; r.a[2] = 0.1; } this.hN = 0; this.clock = 0; }
  private makeMet(): void { const s = this.num('spread') / 100, w = 2 * Math.PI * 0.92, off = [0.4, -0.9, 0.15, 1, -0.65]; const a = this.met?.a.slice(), v = this.met?.v.slice(); this.met = new Metronomes(NM, off.map((o) => w * (1 + o * s))); if (a && v) { this.met.a.set(a); this.met.v.set(v); } else this.scramble(); this.phys(); }
  private scramble(): void { const p = [0.2, 2.1, 3.9, 5.2, 1.2]; p.forEach((q, i) => { const f = q + Math.random() * 0.5; this.met.a[i] = MX * 1.6 * Math.cos(f); this.met.v[i] = -MX * 1.6 * this.met.w[i] * Math.sin(f); }); }
  private phys(): void { this.row.kappa = this.num('spring'); this.row.damp = this.num('damp'); if (this.met) { this.met.locked = !this.params.bool('free'); this.met.beta = this.num('beta'); this.met.amp = 0.3; this.met.mu = 0.3; } }
  protected onParam(k: string): void { if (k === 'n') this.makeRow(); else if (k === 'spread') this.makeMet(); else this.phys(); }
  protected onAction(k: string): void { if (k === 'first') this.swing(); else if (k === 'mess') this.scramble(); else { this.params.set('n', 2); this.params.set('spring', 0.6); this.swing(); } }
  protected onReset(): void { this.makeRow(); this.met.x = this.met.u = 0; this.makeMet(); this.scramble(); }
  protected getState(): unknown { return { a: Array.from(this.row.a, (v) => +v.toFixed(4)), v: Array.from(this.row.v, (v) => +v.toFixed(4)) }; }
  protected setState(s: any): void { if (s?.a?.length === this.row.n && s?.v?.length === this.row.n && [...s.a, ...s.v].every(Number.isFinite)) { this.row.a.set(s.a); this.row.v.set(s.v); } }
  protected tick(dt: number): void {
    this.gate.tick(dt); this.acc += dt; this.acc2 += dt; while (this.acc >= H) { this.acc -= H; this.row.step(H); } const M = this.met; this.old.set(M.a); while (this.acc2 >= H) { this.acc2 -= H; M.step(H); }
    for (let i = 0; i < NM; i++) if (this.old[i] > 0 !== M.a[i] > 0 && this.gate.ok()) { this.hands[i].getWorldPosition(this.V); this.ctx.audio.blip(this.V, { freq: 2100 + i * 160, dur: 0.02, gain: 0.16, noise: true, q: 6 }); this.ctx.audio.blip(this.V, { freq: 900 + i * 60, dur: 0.03, gain: 0.05, type: 'triangle' }); }
    this.sync += (M.order() - this.sync) * Math.min(1, dt * 0.8); this.hT += dt; this.clock += dt; if (this.hT > 0.06) { this.hT = 0; const o = (this.hN++ % 400) * 2; this.hist[o] = this.row.own(0); this.hist[o + 1] = this.row.own(this.row.n === 2 ? 1 : this.row.n - 1); }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const r = this.row, n = r.n, top = BEAM - 0.06; if (this.paused && r.held >= 0) for (let i = 0; i < 8; i++) r.step(Math.min(0.004, dt / 8));
    const py: number[] = [], pz: number[] = [], at = 0.62, rs = n === 2 ? 0.04 : Math.min(0.034, 0.13 * (SPAN / (n - 1))), big = Math.min(RB, (this.px(1) - this.px(0)) * 0.36);
    for (let i = 0; i < n; i++) { const x = this.px(i), s = Math.sin(r.a[i]), c = Math.cos(r.a[i]), y = top - ROD * c, z = ROD * s; py.push(top - ROD * at * c); pz.push(ROD * at * s); this.balls.set(i, x, y, z, big); this.balls.set(i + n, x, top, 0, 0.014); this.rods.set(i, x, top, 0, x, y - (big + 0.02) * c, z + (big + 0.02) * s, 0.0052); this.rods.set(i + n, x - 0.012, py[i], pz[i], x + 0.012, py[i], pz[i], 0.0115); this.anchors[i].position.set(x, y, z); }
    let q = 0; const N = COILS * SEG; for (let i = 0; i + 1 < n; i++) { const x0 = this.px(i) + 0.012, x1 = this.px(i + 1) - 0.012; let a = x0, b = py[i], c = pz[i]; for (let j = 1; j <= N; j++) { const u = j / N, th = u * COILS * 6.2832, e = Math.min(1, Math.min(u, 1 - u) * 9) * rs, x = x0 + (x1 - x0) * u, y = py[i] + (py[i + 1] - py[i]) * u + Math.sin(th) * e, z = pz[i] + (pz[i + 1] - pz[i]) * u + (1 - Math.cos(th)) * e - e; this.springs.set(q++, a, b, c, x, y, z, 0.0029); a = x; b = y; c = z; } }
    this.balls.flush(); this.rods.flush(); this.springs.flush();
    const M = this.met, shift = Math.max(-0.1, Math.min(0.1, M.x * 0.55)); this.board.position.x = shift; for (const g of this.rollers) { g.position.x = Math.sign(g.position.x) * 0.5 + shift / 2; g.rotation.z = -shift / 2 / 0.025; } for (let i = 0; i < NM; i++) this.hands[i].rotation.z = Math.max(-0.85, Math.min(0.85, M.a[i]));
    this.needle.rotation.z = -(this.sync * 1.5 - 0.75) * Math.PI;
    this.screen.draw(dt, (g, W, Hh) => {
      const f = Hh / 100, tot = Math.min(this.hN, 400), at2 = (i: number) => ((this.hN - tot + i) % 400) * 2, e = 0.9, p = new Plot(g, { x: 8 * f, y: 22 * f, w: W - 16 * f, h: 56 * f }, { min: 0, max: 24, ticks: 4, format: () => '' }, { min: 0, max: Math.max(e, ...Array.from(this.hist.subarray(0, Math.min(this.hN, 400) * 2))) * 1.1, ticks: 2, format: () => '' }).frame(t(L('энергия крайних маятников', 'energy of the two end pendulums')), 9 * f); p.line(tot, (i) => [i * 0.06, this.hist[at2(i)]], INK.amber, 1.6 * f); p.line(tot, (i) => [i * 0.06, this.hist[at2(i) + 1]], INK.red, 1.6 * f);
      g.font = `600 ${11 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.textAlign = 'left'; if (n === 2 && r.kappa > 0.01) g.fillText(`${t(L('период биений', 'beat period'))} ${r.beat.toFixed(1)} ${t(L('с', 's'))}`, 8 * f, 91 * f); else g.fillText(t(L('24 секунды', '24 seconds')), 8 * f, 91 * f);
    }, info.distance < 5);
  }
  protected onDispose(): void { this.balls.dispose(); this.rods.dispose(); this.springs.dispose(); this.screen.dispose(); }
}
/** Truncated pyramid standing on y = 0, half sizes at the bottom and the top. */
function pyramid(wx: number, wz: number, tx: number, tz: number, h: number) {
  const g = { pos: [] as number[], nor: [] as number[], uv: [] as number[], idx: [] as number[] }, v = (s: number, q: number, up: number): [number, number, number] => [s * (up ? tx : wx), up * h, q * (up ? tz : wz)];
  const face = (a: number[], b: number[], c: number[], d: number[]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), o = g.pos.length / 3; for (const p of [a, b, c, d]) { g.pos.push(...p); g.nor.push(n[0] / l, n[1] / l, n[2] / l); g.uv.push(p[0] + p[2], p[1]); } g.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  face(v(-1, 1, 0), v(1, 1, 0), v(1, 1, 1), v(-1, 1, 1)); face(v(1, -1, 0), v(-1, -1, 0), v(-1, -1, 1), v(1, -1, 1)); face(v(1, 1, 0), v(1, -1, 0), v(1, -1, 1), v(1, 1, 1)); face(v(-1, -1, 0), v(-1, 1, 0), v(-1, 1, 1), v(-1, -1, 1)); face(v(-1, 1, 1), v(1, 1, 1), v(1, -1, 1), v(-1, -1, 1)); return g;
}
