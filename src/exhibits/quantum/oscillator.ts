import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { toHalf } from '../../science/diffraction';
import { amplitude, type Fock, gaussian, hermite, LEVELS, meanEnergy, means, number, pair, twoPlaces, wigner } from '../../science/oscillator';
import { phaseColor } from '../../visual/color';
import { Lines, Sparks } from '../../visual/lines';
import { INK, type Screen, screenCase } from '../../visual/screen';
import { Lab, lampMaterial, num, TAU, ticks, write } from './parts';

const { Fn, vec2, vec3, float, texture, positionLocal, normalize, cross, transformNormalToView, varying, mix, smoothstep, length, abs, fract, fwidth } = TSL;
/** Half width of the picture in natural units, metres per unit, height of the disc, metres per unit of W, board: depth, foot, metres per level. */
const R = 5, MU = 0.1, YD = 0.9, HW = 0.5, ZB = -0.66, YB = 1.16, EL = 0.066, GRID = 112, NX = 121, XS = Float64Array.from({ length: NX }, (_, i) => -R + (2 * R * i) / (NX - 1));

/** Oscillator as a turning table: the Wigner relief only rotates, its shadow on the board is the probability, a pendulum follows the mean. */
export class Oscillator extends Lab {
  private s: Fock = gaussian(2.6); private h = XS.reduce<Float64Array[]>((a, x) => (a.push(hermite(x, LEVELS)), a), []); private phase = 0; private half = new Uint16Array(GRID * GRID); private tex!: THREE.DataTexture; private disc = new THREE.Group(); private bob = new THREE.Group(); private lines!: Lines; private fill!: Lines; private sparks!: Sparks; private screen!: Screen; private c = new THREE.Color(); private stale = true; private lamp = lampMaterial(0xffc46a, 0.7);
  constructor() {
    super({
      id: 'oscillator', wing: 'quantum', title: L('Вертушка осциллятора', 'The oscillator turntable'), category: 'exact', size: { w: 1.5, d: 1.5, h: 2.5 }, spot: 0.4, console: { x: 1.15, z: 0.75, rot: -0.55 }, view: { x: -0.05, z: 1.6, look: 1.18 }, sound: { kind: 'motor', gain: 0.1, pitch: 0.6 },
      card: {
        summary: L('Шарик на пружине, волна света в резонаторе, дрожь молекулы: всё это один и тот же квантовый осциллятор. Его состояние можно положить на диск, и вся механика сведётся к тому, что диск вращается.', 'A ball on a spring, light in a cavity, the trembling of a molecule: all of them are one and the same quantum oscillator. Its state can be laid on a disc, and all its mechanics comes down to the turning of that disc.'),
        change: L('Выберите состояние и поверните диск рукой. Отводите когерентное состояние дальше от центра, сжимайте его, берите два места сразу.', 'Choose a state and turn the disc by hand. Pull the coherent state farther from the centre, squeeze it, take two places at once.'),
        observe: L('Когерентное состояние качается точно под маятником, не расплываясь. Сжатое дышит: то узкое, то широкое. Чистый уровень не движется вовсе, хоть диск и крутится. Синие ямы на диске: здесь «вероятность» отрицательна, ни одна обычная статистика так не умеет.', 'The coherent state swings exactly below the pendulum without spreading. The squeezed one breathes, now narrow, now wide. A pure level does not move at all although the disc turns. Blue pits on the disc: here the “probability” is negative, no ordinary statistics can do that.'),
        math: L('E_n = ħω(n + ½)\nW(x,p) = (1/πħ)∫ψ*(x+y)ψ(x−y)·\n          e^(2ipy/ħ) dy\nСо временем W поворачивается: ωt\n∫W dp = |ψ(x)|²\n⟨x⟩ = x₀ cos ωt, как у маятника', 'E_n = ħω(n + ½)\nW(x,p) = (1/πħ)∫ψ*(x+y)ψ(x−y)·\n          e^(2ipy/ħ) dy\nIn time W only turns: angle ωt\n∫W dp = |ψ(x)|²\n⟨x⟩ = x₀ cos ωt, like a pendulum'),
        limits: L('Без трения. Взяты 44 нижних уровня. Маятник здесь показывает среднее положение и сделан с тем же периодом, настоящий гармоничен лишь при малых углах. Вода, воздух и всякое окружение стёрли бы синие ямы первыми.', 'No friction. The lowest 44 levels are used. The pendulum shows the mean position and is given the same period, a real one is harmonic only for small swings. Air or any other surroundings would wipe out the blue pits first.'),
      },
      params: {
        state: { type: 'enum', label: L('Состояние', 'State'), default: 'coherent', options: [{ value: 'coherent', label: L('когерентное', 'coherent') }, { value: 'squeezed', label: L('сжатое', 'squeezed') }, { value: 'level', label: L('уровень', 'level') }, { value: 'pair', label: L('два уровня', 'two levels') }, { value: 'places', label: L('два места', 'two places') }] },
        x0: { type: 'number', label: L('Сдвиг', 'Shift'), min: 0, max: 3.2, default: 2.6, digits: 2 },
        n: { type: 'number', label: L('Уровень n', 'Level n'), min: 0, max: 8, default: 2, step: 1, digits: 0 },
        q: { type: 'number', label: L('Сжатие', 'Squeezing'), min: 0.45, max: 1.8, default: 0.55, digits: 2 },
        T: { type: 'number', label: L('Период', 'Period'), min: 2, max: 20, default: 5, unit: L('с', 's'), digits: 1 },
        turn: { type: 'bool', label: L('Вращение', 'Rotation'), default: true },
      },
    });
  }
  private make(): void { const st = this.params.str('state'), x0 = this.num('x0'), n = this.num('n'); this.s = st === 'coherent' ? gaussian(x0) : st === 'squeezed' ? gaussian(x0 * 0.6, this.num('q')) : st === 'level' ? number(n) : st === 'pair' ? pair(n) : twoPlaces(Math.max(0.6, x0)); this.stale = true; this.screen?.invalidate(); }
  protected build(): void {
    this.tex = new THREE.DataTexture(this.half, GRID, GRID, THREE.RedFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.defer(() => this.tex.dispose()); const k = this.kit(), RD = R * MU;
    k.lathe('walnutGloss', [[0.36, 0], [0.36, 0.05], [0.31, 0.08], [0.16, 0.14], [0.13, 0.24], [0.13, 0.5], [0.2, 0.62], [0.46, 0.74], [0.6, 0.78], [0.615, 0.8], [0.615, 0.86], [0.6, 0.875]], [0, 0, 0], { seg: 88 }); for (const [r, y] of [[0.133, 0.25], [0.133, 0.49], [0.617, 0.83]]) k.torus('brass', r, 0.007, [0, y, 0], { seg: 88 }); k.lathe('brass', [[RD + 0.016, 0.872], [0.602, 0.872], [0.602, 0.884], [RD + 0.03, 0.898], [RD + 0.016, 0.898]], [0, 0, 0], { seg: 96 }); k.collider('cylinder', [0, 0.44, 0], [0.6, 0.88, 0.6]);
    // board behind the table and the pendulum arm
    const W = 2 * R * MU + 0.14; for (const s of [-1, 1]) { k.box('brass', 0.03, 2.44, 0.03, [s * (W / 2 + 0.02), 1.22, ZB - 0.02], { bevel: 0.004 }); k.box('iron', 0.1, 0.03, 0.34, [s * (W / 2 + 0.02), 0.015, ZB - 0.02], { bevel: 0.008 }); k.sphere('brass', 0.026, [s * (W / 2 + 0.02), 2.46, ZB - 0.02], 20); } k.box('brass', W + 0.04, 0.024, 0.024, [0, 2.4, ZB - 0.02], { bevel: 0.004 }); k.box('walnut', W + 0.01, 1.12, 0.03, [0, YB + 0.43, ZB - 0.025], { bevel: 0.005 }); k.box('enamelBlack', W - 0.05, 1.06, 0.006, [0, YB + 0.43, ZB - 0.008], { bevel: 0.001 }); k.collider('box', [0, 1.2, ZB - 0.02], [W, 2.4, 0.08]); k.tube('brass', [[0, 2.4, ZB - 0.02], [0, 2.47, ZB + 0.2], [0, 2.47, -0.1], [0, 2.42, 0]], 0.011, { smooth: 26 });
    for (let x = -4; x <= 4; x++) k.label(`${x}`.replace('-', '−'), [x * MU, YB - 0.068, ZB - 0.0045], 0.026, {}); k.label(L('положение x', 'position x'), [0.0, YB - 0.1, ZB - 0.0045], 0.026, {}); for (const n of [0, 2, 4, 6, 8, 10]) k.label(`${n}`, [-0.54, YB + (n + 0.5) * EL, ZB - 0.0045], 0.026, {}); k.label(L('тень диска: |ψ(x)|²', 'shadow of the disc: |ψ(x)|²'), [0, YB + 0.925, ZB - 0.0045], 0.034, { font: 'serif', weight: 700 });
    const SW = 0.8, SH = 0.2, sp: [number, number, number] = [0, 0.72, 0.665], sr: [number, number, number] = [-0.42, 0, 0]; screenCase(k, SW, SH, sp, sr, { mat: 'brassDark', depth: 0.03 }); for (const s of [-1, 1]) k.rod('brass', [s * 0.25, 0.72, 0.62], [s * 0.25, 0.79, 0.5], 0.01); this.addKit(k); this.screen = this.display(SW, SH, 1300, 10, sp, sr);
    // the disc
    const g = new THREE.RingGeometry(0.0005, RD, 160, 80).rotateX(-Math.PI / 2), m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), W0 = (p: N): N => texture(this.tex, p.div(2 * RD).mul(vec2(1, -1)).add(0.5), 0).r.mul(smoothstep(RD, RD * 0.93, length(p))), P = Fn(([p]: N[]) => vec3(p.x, W0(p).mul(HW), p.y)), q = positionLocal.xz, e = 0.006; m.positionNode = P(q); m.normalNode = normalize(varying(transformNormalToView(normalize(cross(P(q.add(vec2(0, e))).sub(P(q.sub(vec2(0, e)))), P(q.add(vec2(e, 0))).sub(P(q.sub(vec2(e, 0))))))))); const vq = varying(q), w = W0(vq).mul(Math.PI), warm = vec3(0.95, 0.42, 0.08), cold = vec3(0.04, 0.16, 0.95), col = mix(mix(vec3(0.016, 0.02, 0.028), warm, smoothstep(0.01, 0.6, w)), cold, smoothstep(0.01, 0.45, w.negate())), cell = fract(vq.div(MU)).sub(0.5), gl = abs(cell).sub(0.5).abs(), ln = float(1).sub(smoothstep(0, 1.4, gl.x.div(fwidth(vq.x.div(MU))).min(gl.y.div(fwidth(vq.y.div(MU)))))), iso = abs(fract(w.mul(8)).sub(0.5)).mul(2); m.colorNode = col.add(vec3(0.5, 0.42, 0.28).mul(ln).mul(0.09)); m.emissiveNode = col.mul(abs(w)).mul(smoothstep(0.9, 1, iso).mul(0.4).add(0.18)).mul(GLOW); m.roughnessNode = float(0.32); m.metalnessNode = float(0.2); m.clearcoat = 0.3; m.clearcoatRoughness = 0.12; m.userData.noRoomEnv = true;
    const mesh = new THREE.Mesh(g, m); mesh.name = 'wigner'; mesh.frustumCulled = false; mesh.receiveShadow = true; this.disc.add(mesh); const r = this.kit(); r.lathe('brass', [[RD, -0.022], [RD + 0.013, -0.022], [RD + 0.013, 0.008], [RD + 0.009, 0.012], [RD, 0.008]], [0, 0, 0], { seg: 120 }); ticks(r.at(0, 0.0125, 0, -Math.PI / 2, 0, 0), RD + 0.011, 72, [0, 0, 0], { mat: 'black', len: 0.008, major: 6 }); r.sphere('enamelRed', 0.018, [RD + 0.004, 0.024, 0], 18); this.disc.add(r.build('rim')); this.disc.position.y = YD; this.add(this.disc); this.turnable(this.disc, RD, L('повернуть диск', 'turn the disc'), (d) => { this.phase -= d; });
    const b = this.kit(); b.lathe('brass', [[0, -0.055], [0.012, -0.045], [0.036, -0.012], [0.04, 0.004], [0.03, 0.028], [0.008, 0.042], [0, 0.044]], [0, 0, 0], { seg: 36 }); b.sphere(this.lamp.m, 0.008, [0, -0.058, 0], 12); this.bob.add(b.build('bob')); this.add(this.bob);
    this.lines = new Lines(330, { width: 0.0045, minPx: 1.4 }); this.fill = new Lines(NX + 4, { width: 0.0075, minPx: 1.6 }); this.sparks = new Sparks(2); this.add(this.lines.mesh); this.add(this.fill.mesh); this.add(this.sparks.mesh); this.defer(() => { this.lines.dispose(); this.fill.dispose(); this.sparks.dispose(); }); this.make();
  }
  protected onParam(k: string): void { if (k !== 'T' && k !== 'turn') this.make(); }
  protected onReset(): void { this.phase = 0; this.make(); }
  protected getState(): unknown { return { phase: this.phase }; }
  protected setState(s: any): void { if (Number.isFinite(s?.phase)) this.phase = s.phase; }
  protected tick(dt: number): void { if (this.params.bool('turn')) this.phase += (dt * TAU) / this.num('T'); }
  protected frame(dt: number, i: FrameInfo): void {
    if (this.stale) { this.stale = false; const w = wigner(this.s, GRID, R); for (let j = 0; j < w.length; j++) this.half[j] = toHalf(w[j]); this.tex.needsUpdate = true; } this.disc.rotation.y = -this.phase; const [x] = means(this.s, this.phase), L0 = 1.25, bx = x * MU, by = 2.42 - Math.sqrt(L0 * L0 - bx * bx); this.bob.position.set(bx, by, 0); this.bob.rotation.z = Math.asin(bx / L0); if (i.tier === 'far' && i.distance > 12) return;
    const K = this.lines.begin(), z = ZB + 0.006; K.color(0xd9a95a, 0.5).move(0, 2.42, 0).to(bx, by + 0.04, 0); K.color(0xffc46a, 0.14).move(bx, by - 0.06, 0).to(bx, YD + 0.02, 0); K.color(0xd9a95a, 0.75); const top = 12.4; for (let q = 0; q <= 60; q++) { const u = -Math.sqrt(2 * top) + (2 * Math.sqrt(2 * top) * q) / 60, y = YB + (u * u) / 2 * EL; if (q) K.to(u * MU, y, z); else K.move(u * MU, y, z); }
    for (let n = 0; n < 12; n++) { const p = this.s.re[n] ** 2 + this.s.im[n] ** 2, a = Math.sqrt(2 * n + 1) * MU, y = YB + (n + 0.5) * EL; K.color(0x6ab8d8, 0.1 + 1.2 * Math.sqrt(p)).move(-a, y, z).to(a, y, z); } const E = meanEnergy(this.s), y0 = YB + Math.min(8.5, E) * EL; K.color(0xff6a4a, 0.5).move(-0.5, y0, z).to(0.5, y0, z); K.color(0xffc46a, 0.4).move(bx, YB - 0.03, z).to(bx, YB + 0.9, z); K.end();
    const F = this.fill.begin(); for (let q = 0; q < NX; q++) { const [a, b] = amplitude(this.s, XS[q], this.phase, this.h[q]), r = a * a + b * b; if (r < 0.002) continue; F.color(phaseColor(Math.atan2(b, a), this.c), 0.75).move(XS[q] * MU, y0, z + 0.002).to(XS[q] * MU, y0 + r * 0.34, z + 0.002); } F.end(); this.sparks.set(0, bx, by - 0.058, 0, 0.05); this.sparks.color(0, this.c.set(0xffc46a), 0.7); this.sparks.count = 1; this.sparks.flush(); if (i.distance < 8) this.screen.draw(dt, (g, w, h) => this.paint(g, w, h), i.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const s = h * 0.145, E = meanEnergy(this.s), [x, p] = means(this.s, this.phase); let x2 = 0, d = 0; for (let q = 0; q < NX; q++) { const [a, b] = amplitude(this.s, XS[q], this.phase, this.h[q]), r = a * a + b * b; x2 += r * XS[q] ** 2; d += r; } const dx = Math.sqrt(Math.max(0, x2 / d - x * x)), dp = Math.sqrt(Math.max(0, 2 * E - x2 / d - p * p));
    write(g, `⟨E⟩ = ${num(E)} ħω`, w * 0.03, h * 0.18, s * 1.15, INK.white); write(g, `⟨x⟩ = ${num(x)}   ⟨p⟩ = ${num(p)}`, w * 0.03, h * 0.42, s); write(g, `Δx = ${num(dx)}   Δp = ${num(dp)}`, w * 0.03, h * 0.64, s); write(g, `Δx·Δp = ${num(dx * dp)} ħ  (≥ ½)`, w * 0.03, h * 0.86, s, dx * dp < 0.52 ? INK.teal : INK.amber);
    const X = w * 0.56, W = w * 0.42; write(g, L('доли уровней', 'shares of the levels'), X, h * 0.14, s * 0.85, INK.teal); for (let n = 0; n < 16; n++) { const q = this.s.re[n] ** 2 + this.s.im[n] ** 2, bw = W / 16; g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(X + n * bw, h * 0.26, bw * 0.8, h * 0.5); g.fillStyle = '#6ab8d8'; g.fillRect(X + n * bw, h * (0.26 + 0.5 * (1 - q)), bw * 0.8, h * 0.5 * q); if (n % 5 === 0) write(g, `${n}`, X + (n + 0.4) * bw, h * 0.87, s * 0.85, INK.text, 'center'); }
  }
}
