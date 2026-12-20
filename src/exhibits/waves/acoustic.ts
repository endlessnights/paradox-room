import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { meanFlow, PROPANE, tubePressure, tubeResonance } from '../../science/rubens';
import { Flames, num, Tone } from './parts';
import type { ModelKit } from '../../geometry/kit';

/** Holes, distance between them, first hole, height of the tube, its radius, sound-free flame height. */
const N = 92, GAP = 0.03, X0 = -1.37, Y = 1.18, R = 0.055, TALL = 0.15, FMAX = 720; const LOUD = -1.4, ROD = 0.75;
/** Table of the mean flow for relative pressure swings 0..4. */
const FLOW = Float32Array.from({ length: 81 }, (_, i) => Math.max(0.03, meanFlow(i / 20))); const flow = (a: number) => { const x = Math.min(79.99, a * 20), i = Math.floor(x); return FLOW[i] + (FLOW[i + 1] - FLOW[i]) * (x - i); };
const TUNE = [2, 2, 3, 4, 3, 2, 5, 4, 3, 6, 5, 4, 3, 2];

/** Rubens tube: a row of flames that draws the standing wave of a tone. */
export class Acoustic extends Experiment {
  private flames = new Flames(N, 0.016, 0.13, 0.85); private h = new Float32Array(N); private a = new Float32Array(N); private piston = new THREE.Group(); private cone = new THREE.Group(); private px = 1.4; private screen!: Screen; private wave = new Lines(260, { width: 0.005, bright: 0.9 }); private tone!: Tone; private dirty = true; private resp = new Float32Array(260); private level = 0; private note = 0; private beat = 0; private light!: THREE.PointLight; private phase = 0;

  constructor() {
    super({
      id: 'acoustic', wing: 'waves', title: L('Огненный орган', 'The organ of fire'), category: 'simplified', size: { w: 3.5, d: 0.75, h: 2.0 }, spot: 0.12, console: { x: 1.2, z: 1.0, rot: -0.35 }, view: { x: -0.2, z: 1.85, look: 1.2 }, sound: { kind: 'air', gain: 0.12, pitch: 0.7 },
      card: {
        summary: L('Девяносто два огонька над газовой трубой показывают то, чего не видно: звук стоит в трубе неподвижными волнами. Опыт придумал Генрих Рубенс в 1905 году.', 'Ninety-two little flames above a gas pipe show what cannot be seen: the sound stands in the pipe in motionless waves. Heinrich Rubens invented this in 1905.'),
        change: L('Крутите частоту и ловите резонанс или нажмите «Следующий тон». Потяните поршень справа: труба станет короче. Включите аккорд или мелодию.', 'Turn the frequency and catch a resonance, or press “Next tone”. Pull the piston on the right to shorten the pipe. Switch on the chord or the tune.'),
        observe: L('На резонансе огонь вздымается холмами, между резонансами почти ровный. Высокие языки стоят там, где давление спокойно, низкие там, где оно дрожит сильнее всего. Чем выше тон, тем чаще холмы.', 'At a resonance the fire rises in hills, between resonances it is nearly level. Tall tongues stand where the pressure is calm, low ones where it trembles most. The higher the tone, the closer the hills.'),
        math: L('fₙ = n·c/2L,   c ≈ 257 м/с в пропане\np(x) ~ cos(k(L − x)) / sin(kL)\nРасход через дырочку: q ~ ⟨√(p₀ + p)⟩\nМалый звук: q/q₀ ≈ 1 − a²/16', 'fₙ = n·c/2L,   c ≈ 257 m/s in propane\np(x) ~ cos(k(L − x)) / sin(kL)\nFlow through a hole: q ~ ⟨√(p₀ + p)⟩\nFaint sound: q/q₀ ≈ 1 − a²/16'),
        limits: L('Волна в трубе и резонансы посчитаны, сами языки пламени нарисованы по модели: их высота зависит от среднего расхода газа, и разница усилена для наглядности. Потери звука взяты приближённо.', 'The wave in the pipe and its resonances are computed; the tongues of fire are drawn by a model: their height follows the mean gas flow, and the contrast is raised to be seen. The sound losses are approximate.'),
      },
      params: {
        freq: { type: 'number', label: L('Частота', 'Frequency'), min: 40, max: FMAX, default: 229.5, log: true, unit: L('Гц', 'Hz'), digits: 1 },
        next: { type: 'action', label: L('Следующий тон', 'Next tone'), color: 0xc98b2a },
        loud: { type: 'number', label: L('Сила звука', 'Loudness'), min: 0, max: 2, default: 1, digits: 2 },
        length: { type: 'number', label: L('Длина трубы', 'Pipe length'), min: 2.1, max: 2.8, default: 2.8, unit: L('м', 'm'), digits: 2 },
        gas: { type: 'number', label: L('Газ', 'Gas'), min: 0.4, max: 1.6, default: 1, digits: 2 },
        play: { type: 'enum', label: L('Играть', 'Play'), default: 'tone', options: [{ value: 'tone', label: L('тон', 'tone') }, { value: 'chord', label: L('аккорд', 'chord') }, { value: 'tune', label: L('мелодию', 'tune') }] },
        curve: { type: 'bool', label: L('Видеть волну', 'See the wave'), default: false },
        volume: { type: 'number', label: L('Громкость', 'Volume'), min: 0, max: 1, default: 0.3, digits: 2 },
      },
    });
  }
  private get len(): number { return this.num('length'); }
  protected build(): void {
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.add(this.flames.mesh); this.add(this.wave.mesh); this.moving(); this.light = this.glow(0xff7a2a, 1.1, 3.2, [0, Y + 0.25, 0.25]); this.screen = new Screen(0.74, 0.24, 1250, 12); this.screen.mesh.position.set(0, 0.66, 0.222); this.screen.mesh.rotation.x = -0.14; this.add(this.screen.mesh); this.tone = new Tone(this.ctx.audio, this.cone, 3, 'sine', 1.4); this.defer(() => { this.screen.dispose(); this.tone.stop(); this.flames.dispose(); this.wave.dispose(); }); this.solve(); for (let i = 0; i < N; i++) this.h[i] = this.want(i);
  }
  private frameOf(k: ModelKit): void {
    const len = N * GAP + 0.12; k.box('marbleBlack', 3.3, 0.1, 0.62, [0, 0.05, 0], { bevel: 0.012 }); k.box('brass', 3.31, 0.01, 0.63, [0, 0.102, 0], { bevel: 0.003 }); k.box('walnutGloss', 3.24, 0.012, 0.56, [0, 0.108, 0], { bevel: 0.003 }); k.collider('box', [0, 0.06, 0], [3.3, 0.12, 0.62]);
    k.lathe('brass', [[R, -len / 2], [R + 0.006, -len / 2], [R + 0.006, -len / 2 + 0.03], [R, -len / 2 + 0.034], [R, len / 2 - 0.034], [R + 0.006, len / 2 - 0.03], [R + 0.006, len / 2], [R, len / 2]], [0, Y, 0], { r: [0, 0, Math.PI / 2], seg: 56 }); for (let i = 0; i < N; i++) k.cyl('steelDark', 0.0045, 0.006, [X0 + i * GAP, Y + R + 0.001, 0], { seg: 8 });
    for (const x of [-1.05, 1.05]) { k.lathe('steelDark', [[0.14, 0.11], [0.145, 0.125], [0.1, 0.145], [0.045, 0.17], [0.028, 0.22], [0.024, 0.62], [0.034, 0.64], [0.034, 0.68], [0.024, 0.7], [0.022, Y - 0.14]], [x, 0, 0], { seg: 40 }); k.torus('brass', 0.034, 0.006, [x, 0.66, 0], { seg: 32 }); k.torus('brass', R + 0.012, 0.011, [x, Y, 0], { r: [0, 0, Math.PI / 2], seg: 44 }); k.box('brass', 0.03, 0.09, 0.05, [x, Y - 0.105, 0], { bevel: 0.006 }); k.collider('cylinder', [x, 0.6, 0], [0.08, 1.2, 0.08]); }
    k.rod('brass', [-1.05, 0.66, 0], [1.05, 0.66, 0], 0.014, 18); screenCase(k, 0.74, 0.24, [0, 0.66, 0.22], [-0.14, 0, 0], { mat: 'brassDark', depth: 0.06 }); for (const x of [-0.25, 0.25]) k.rod('brass', [x, 0.66, 0], [x, 0.66, 0.17], 0.011, 12); k.collider('box', [0, 0.95, 0.05], [3.0, 0.6, 0.3]);
    // loudspeaker box on the left, gas bottle behind
    k.lathe('walnutGloss', [[R + 0.02, 0], [0.12, 0.05], [0.15, 0.12], [0.155, 0.2], [0.14, 0.205]], [-1.42, Y, 0], { r: [0, 0, Math.PI / 2], seg: 56 }); k.torus('brass', 0.15, 0.009, [-1.62, Y, 0], { r: [0, 0, Math.PI / 2], seg: 56 }); k.lathe('steelDark', [[0.05, 0.11], [0.055, 0.125], [0.02, 0.15], [0.018, Y - 0.16]], [-1.54, 0, 0], { seg: 28 });
    k.lathe('enamelRed', [[0, 0.11], [0.085, 0.11], [0.1, 0.13], [0.1, 0.52], [0.085, 0.58], [0.04, 0.615], [0.03, 0.63]], [0.62, 0, -0.14], { seg: 40 }); k.lathe('brass', [[0.026, 0.62], [0.026, 0.66], [0.014, 0.665], [0.014, 0.7]], [0.62, 0, -0.14], { seg: 20 }); k.torus('enamelBlack', 0.03, 0.006, [0.62, 0.71, -0.14], { seg: 24 }); k.cable([0.64, 0.66, -0.13], [0.36, Y - R, 0], 0.13, 0.009, 'rubber'); k.label(L('ПРОПАН', 'PROPANE'), [0.62, 0.36, -0.0385], 0.024, { color: '#f4ead2', weight: 700 });
  }
  private moving(): void {
    const c = this.kit(); c.lathe('black', [[0.135, 0], [0.12, -0.012], [0.05, -0.05], [0.036, -0.052], [0.028, -0.036], [0, -0.03]], [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 48 }); this.cone.add(c.build('cone')); this.cone.position.set(-1.615, Y, 0); this.add(this.cone);
    const p = this.kit(); p.cyl('brassDark', R - 0.004, 0.02, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 36 }); p.rod('steel', [0, 0, 0], [ROD, 0, 0], 0.009, 16); this.piston.add(p.build('piston')); this.add(this.piston); const g = new THREE.Group(), q = this.kit(); q.lathe('enamelBlack', [[0, 0], [0.026, 0.002], [0.034, 0.016], [0.03, 0.032], [0.012, 0.04]], [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 32 }); g.add(q.build('grip')); this.add(g); this.grip = g;
    this.handle(g, 'x', 0.07, L('поршень: укоротить трубу', 'piston: shorten the pipe'), (v) => { this.params.set('length', THREE.MathUtils.clamp(v.x - ROD - LOUD, 2.1, 2.8)); this.ctx.consoles.markDirty(this); }); const lid = this.kit(); lid.lathe('brass', [[0.0095, 0], [R + 0.006, 0], [R + 0.006, 0.014], [0.02, 0.018], [0.018, 0.04], [0.0095, 0.04]], [1.441, Y, 0], { r: [0, 0, -Math.PI / 2], seg: 44 }); this.add(lid.build('lid'));
    this.touch({ object: this.cone, radius: 0.17, cursor: 'turn', hint: L('колёсико меняет тон', 'the wheel changes the tone'), reach: 3.2, onDrag: (i) => this.shift((i.dx - i.dy) * 0.0016), onWheel: (s, fine) => this.shift(s * (fine ? 0.003 : 0.02)) });
  }
  private grip!: THREE.Group;
  private shift(d: number): void { this.params.set('freq', this.num('freq') * Math.exp(d)); this.ctx.consoles.markDirty(this); }

  // ------------------------------------------------------------ physics
  private voices(): [number, number][] { const f = this.num('freq'), m = this.params.str('play'); if (m === 'chord') return [[f, 0.75], [tubeResonance(Math.max(1, Math.round((f * 1.5) / tubeResonance(1, this.len))), this.len), 0.6]]; if (m === 'tune') return [[tubeResonance(TUNE[this.note % TUNE.length] + 1, this.len), 0.95]]; return [[f, 1]]; }
  /** Pressure swing along the tube and the resonance curve. */
  private solve(): void {
    this.dirty = false; const v = this.voices(), len = this.len, S = 0.27 * this.num('loud'); for (let i = 0; i < N; i++) { const x = X0 + i * GAP - LOUD; let e = 0; if (x < len) for (const [f, g] of v) { const p = tubePressure(x, f, len); e += (g * Math.hypot(p[0], p[1])) ** 2; } this.a[i] = x < len ? S * Math.sqrt(e) : 0; }
    for (let i = 0; i < this.resp.length; i++) { const p = tubePressure(len, this.fAt(i / (this.resp.length - 1)), len); this.resp[i] = Math.hypot(p[0], p[1]); } let s = 0, c = 0; for (let i = 0; i < N; i++) if (X0 + i * GAP - LOUD < len) { s += flow(this.a[i]); c++; } this.share = c / Math.max(1, s); // the valve keeps the total gas flow
  }
  private share = 1; private fAt(u: number): number { return 40 * (FMAX / 40) ** u; }
  private want(i: number): number { if (X0 + i * GAP - LOUD > this.len - 0.01) return 0; return TALL * this.num('gas') * Math.min(3.2, (flow(this.a[i]) * this.share) ** 2.6); }
  protected onParam(key: string): void { this.dirty = true; if (key === 'play') this.note = this.beat = 0; }
  protected onAction(): void { const f1 = tubeResonance(1, this.len), n = Math.floor(this.num('freq') / f1 + 0.02) + 1; this.params.set('freq', n * f1 > FMAX ? f1 * Math.ceil(40 / f1) : n * f1); this.ctx.consoles.markDirty(this); }
  protected onReset(): void { this.note = this.beat = 0; this.dirty = true; }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 14) return; if (this.params.str('play') === 'tune') { this.beat += dt; if (this.beat > 0.62) { this.beat = 0; this.note++; this.dirty = true; } } if (this.dirty) this.solve(); const k = 1 - Math.exp(-9 * dt); for (let n = 0; n < N; n++) this.h[n] += (this.want(n) - this.h[n]) * k; this.phase += dt * 5;
  }
  protected frame(dt: number, i: FrameInfo): void {
    const t = this.time, len = this.len, end = LOUD + len; this.flames.time.value = t; let sum = 0; for (let n = 0; n < N; n++) { const f = 1 + 0.05 * Math.sin(t * 13 + n * 2.1) + 0.04 * Math.sin(t * 21.7 + n * 5.3); this.flames.set(n, X0 + n * GAP, Y + R + 0.003, 0, this.h[n] * f); sum += this.h[n]; } this.flames.flush(); this.light.intensity = 1.1 * (sum / N / TALL) * (1 + 0.05 * Math.sin(t * 11));
    this.px += (end - this.px) * Math.min(1, dt * 12); this.piston.position.set(this.px, Y, 0); this.grip.position.set(this.px + ROD, Y, 0); const v = this.voices(), f0 = v[0][0], shake = this.paused ? 0 : 0.004 * this.num('loud') * Math.sin(this.phase * 9); this.cone.position.x = -1.615 + shake;
    const W = this.wave.begin(); if (this.params.bool('curve')) { const c = new THREE.Color(0x5fd0ff); for (const s of [0, 1]) for (let j = 0; j <= 120; j++) { const x = (j / 120) * len; let y = 0; for (const [f, g] of v) { const p = tubePressure(x, f, len); y += g * (s ? Math.hypot(p[0], p[1]) : p[0] * Math.cos(this.phase * (f / f0)) - p[1] * Math.sin(this.phase * (f / f0))); } const yy = Y + R + 0.5 + 0.02 * this.num('loud') * THREE.MathUtils.clamp(y, -9, 9); W.color(c, s ? 0.25 : 1); if (j) W.to(LOUD + x, yy, 0); else W.move(LOUD + x, yy, 0); } } W.end();
    const r = Math.max(...this.a), loud = this.paused || i.distance > 10 ? 0 : this.num('volume') * this.num('loud') * Math.min(1, 0.2 + r / 3); this.level += (loud - this.level) * Math.min(1, dt * 10); this.tone.set(v.map((q) => q[0]).concat(f0 * 2), v.map((q) => q[1] * 0.7).concat(v.length > 1 ? 0 : 0.08), this.level * 0.16, 0.02); this.voice?.setLevel(this.num('gas') * 0.6);
    this.screen.draw(dt, (g, w, h) => {
      const f1 = tubeResonance(1, len), n = f0 / f1; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `700 ${h * 0.17}px ${FONTS.mono}`; g.fillText(`${tr(num(f0, 1))} ${tr(L('Гц', 'Hz'))}`, w * 0.04, h * 0.15); g.textAlign = 'right'; g.fillStyle = INK.text; g.font = `600 ${h * 0.095}px ${FONTS.sans}`; const near = Math.abs(n - Math.round(n)) < 0.05 && Math.round(n) > 0; g.fillText(near ? tr(L(`резонанс номер ${Math.round(n)}`, `resonance number ${Math.round(n)}`)) : tr(L(`между тонами: ${num(n, 2).ru}`, `between tones: ${n.toFixed(2)}`)), w * 0.96, h * 0.11); g.fillText(tr(L(`длина волны ${num(PROPANE / f0, 2).ru} м`, `wavelength ${(PROPANE / f0).toFixed(2)} m`)), w * 0.96, h * 0.23);
      const P = new Plot(g, { x: w * 0.04, y: h * 0.34, w: w * 0.92, h: h * 0.5 }, { min: 40, max: FMAX, log: true }, { min: 0, max: 1, ticks: 1, format: () => '' }).frame('', h * 0.05); P.line(this.resp.length, (j) => [this.fAt(j / (this.resp.length - 1)), Math.min(1, Math.sqrt(this.resp[j] / 32))], INK.teal, 3); g.fillStyle = INK.amber; for (const [f] of v) g.fillRect(P.X(f) - 1.5, h * 0.34, 3, h * 0.5); g.font = `500 ${h * 0.07}px ${FONTS.mono}`; g.textAlign = 'center'; g.fillStyle = 'rgba(223,233,220,.75)'; for (const q of [50, 100, 200, 400]) g.fillText(String(q), P.X(q), h * 0.92);
    }, i.distance < 5);
  }
}
