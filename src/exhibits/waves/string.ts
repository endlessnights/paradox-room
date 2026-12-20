import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import { LiveTube } from '../../visual/tube';
import { GLOW } from '../../rendering/adapt';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { harmonic, String1D, stringSpeed, type End } from '../../science/string1d';
import { num, onPane, pluckSound, Tone } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { vec3, abs, smoothstep, uv } = TSL;
/** Length of the string, its height, nodes, how many times slower than life, number of bars, largest pull, time step. */
const LEN = 2.2, Y = 1.3, N = 220, SLOW = 100, BARS = 12, AMP = 0.19, H = 1 / 1200;
const _v = new THREE.Vector3();

/** One string under a slow-motion glass: pulses, reflections, overtones. */
export class StringLab extends Experiment {
  private s = new String1D(N, LEN); private tube = new LiveTube(160, 8, { color: 0xd9a441, rough: 0.28, metal: 0.85, emissive: () => vec3(1, 0.62, 0.22).mul(0.3).mul(GLOW) }); private pts = new Float32Array((N / 2 + 1) * 3); private env = new Float32Array(N + 1); private ghost = new Lines(N * 2 + 20, { width: 0.004, bright: 0.55 });
  private hold = -1; private at = 0; private drive = 0; private shake = 0; private bars = new Float64Array(BARS); private screen!: Screen; private ring = new THREE.Group(); private post!: THREE.Group; private weights!: THREE.Group; private motor = new THREE.Group(); private finger = new THREE.Group(); private fx = 0.25; private tone!: Tone; private due = 0; private level = 0; private pane!: THREE.Mesh;

  constructor() {
    super({
      id: 'string', wing: 'waves', title: L('Струна под лупой времени', 'A string under a lens of time'), category: 'simplified', size: { w: 2.75, d: 0.65, h: 2.1 }, spot: 0.5, console: { x: 1.15, z: 0.95, rot: -0.35 }, view: { x: -0.2, z: 1.5, look: 1.22 },
      card: {
        summary: L('Струна гитары дрожит слишком быстро для глаза. Здесь время замедлено в сто раз, и видно, как по ней бегут волны, отражаются от концов и складываются в стоячий узор.', 'A guitar string trembles too fast for the eye. Here time runs a hundred times slower, and you see waves run along it, bounce off the ends and add up to a standing pattern.'),
        change: L('Оттяните струну мышью в любом месте и отпустите. Пустите импульс, смените конец на свободный, включите вибратор и ищите резонансы. Положите на струну войлочный палец.', 'Pull the string anywhere with the mouse and let go. Send a pulse, free the end, start the shaker and hunt for resonances. Put the felt finger on the string.'),
        observe: L('От зажатого конца горб возвращается перевёрнутым, от свободного таким же. Щипок у края даёт много обертонов и звонкий звук, щипок посередине гасит чётные. Палец на половине струны поднимает тон на октаву.', 'From a clamped end a hump returns upside down, from a free end upright. A pluck near the end gives many overtones and a bright sound, a pluck in the middle kills the even ones. The finger at half length raises the tone by an octave.'),
        math: L('∂²y/∂t² = c²·∂²y/∂x²,   c = √(F/μ)\nЗажаты оба конца: fₙ = n·c/2L\nОдин конец свободен: fₙ = (n − ½)·c/2L\nЩипок в точке a: Aₙ ~ sin(πna/L)/n²', '∂²y/∂t² = c²·∂²y/∂x²,   c = √(F/μ)\nBoth ends clamped: fₙ = n·c/2L\nOne end free: fₙ = (n − ½)·c/2L\nPlucked at a: Aₙ ~ sin(πna/L)/n²'),
        limits: L('Струна гибкая, без жёсткости, а отклонения считаются малыми. Показанный размах сильно преувеличен: настоящая струна ушла бы всего на миллиметры.', 'The string is perfectly flexible and deflections count as small. The swing you see is greatly exaggerated: a real string would move by mere millimetres.'),
      },
      params: {
        pluck: { type: 'action', label: L('Щипок', 'Pluck'), color: 0xc98b2a },
        pulse: { type: 'action', label: L('Импульс', 'Pulse') },
        shaker: { type: 'bool', label: L('Вибратор', 'Shaker'), default: false },
        freq: { type: 'number', label: L('Частота', 'Frequency'), min: 20, max: 420, default: 136.4, log: true, unit: L('Гц', 'Hz'), digits: 1 },
        force: { type: 'number', label: L('Натяжение', 'Tension'), min: 10, max: 160, default: 80, unit: L('Н', 'N'), digits: 0 },
        mass: { type: 'number', label: L('Вес метра', 'Mass per m'), min: 0.8, max: 8, default: 2, log: true, unit: L('г/м', 'g/m'), digits: 1 },
        end: { type: 'enum', label: L('Правый конец', 'Right end'), default: 'fixed', options: [{ value: 'fixed', label: L('зажат', 'clamped') }, { value: 'free', label: L('свободен', 'free') }, { value: 'open', label: L('бесконечен', 'endless') }] },
        finger: { type: 'bool', label: L('Палец', 'Felt finger'), default: false },
        loss: { type: 'number', label: L('Затухание', 'Damping'), min: 0, max: 1, default: 0.14, digits: 2 },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.add(this.tube.mesh); this.add(this.ghost.mesh); this.moving(); this.screen = new Screen(0.8, 0.2, 1300, 15); this.screen.mesh.position.set(0, 0.6, 0.272); this.screen.mesh.rotation.x = -0.1; this.add(this.screen.mesh); this.tone = new Tone(this.ctx.audio, this.motor, 2); this.defer(() => { this.screen.dispose(); this.tone.stop(); this.ghost.dispose(); this.tube.mesh.geometry.dispose(); });
    const p = (this.pane = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 0.5), new THREE.MeshBasicNodeMaterial({ visible: false }))); p.position.set(0, Y, 0.06); this.add(p); this.touch({ object: p, box: new THREE.Box3(new THREE.Vector3(-LEN / 2 + 0.05, -0.17, -0.02), new THREE.Vector3(LEN / 2 - 0.05, 0.17, 0.02)), cursor: 'grab', hint: L('оттянуть струну', 'pull the string'), reach: 3, onPress: (i) => this.pull(i.ray, true), onDrag: (i) => this.pull(i.ray, false), onRelease: () => this.letGo() }); this.hump(0.35, 0.06, 0.13); for (let i = 0; i < 900; i++) this.advance();
  }
  private frameOf(k: ModelKit): void {
    k.cabinet(2.62, 0.82, 0.46, [0, 0, 0], { body: 'walnut', top: 'walnutGloss' }); screenCase(k, 0.8, 0.2, [0, 0.6, 0.27], [-0.1, 0, 0], { mat: 'brassDark', depth: 0.05 });
    // dark board behind the string with a scale
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), q = uv(), fine = smoothstep(0.49, 0.5, abs(q.x.mul(12).fract().sub(0.5))), mid = smoothstep(0.004, 0.002, abs(q.y.sub(0.5))); m.colorNode = vec3(0.012, 0.016, 0.026).add(vec3(0.5, 0.36, 0.16).mul(fine.mul(0.22).add(mid.mul(0.3)))); m.name = 'string-board'; const b = new THREE.Mesh(new THREE.BoxGeometry(LEN + 0.12, 0.54, 0.02), m); b.position.set(0, Y, -0.03); b.receiveShadow = true; this.add(b);
    for (const s of [-1, 1]) { const x = s * (LEN / 2 + 0.1); k.box('brass', LEN + 0.16, 0.012, 0.03, [0, Y + s * 0.275, -0.02], { bevel: 0.003 }); k.box('walnutGloss', 0.1, 0.82, 0.16, [x, 1.23, 0], { bevel: 0.016 }); k.box('brass', 0.112, 0.016, 0.172, [x, 0.834, 0], { bevel: 0.004 }); k.box('brass', 0.112, 0.016, 0.172, [x, 1.635, 0], { bevel: 0.004 }); k.sphere('brass', 0.032, [x, 1.672, 0], 24); k.screw([x, 1.02, 0.081], [Math.PI / 2, 0, 0], 0.008); }
    // a wheel with weights gives the tension
    const wx = LEN / 2 + 0.2; k.torus('brass', 0.05, 0.008, [wx, Y, 0.06], { seg: 36 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; k.rod('brass', [wx - Math.cos(a) * 0.05, Y - Math.sin(a) * 0.05, 0.06], [wx + Math.cos(a) * 0.05, Y + Math.sin(a) * 0.05, 0.06], 0.004); } k.rod('steel', [wx, Y, 0.0], [wx, Y, 0.08], 0.007); k.box('brass', 0.06, 0.03, 0.02, [wx - 0.03, Y, 0.0], { bevel: 0.004 }); k.collider('box', [0, 1.25, -0.02], [2.5, 0.9, 0.2]);
  }
  private moving(): void {
    const b = this.kit(); b.lathe('brass', [[0.045, -0.06], [0.047, -0.055], [0.047, 0.055], [0.045, 0.06]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 32 }); b.cyl('steelDark', 0.04, 0.125, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); this.motor.add(b.build('motor')); this.motor.position.set(-LEN / 2 - 0.1, Y, 0.13); this.add(this.motor);
    const r = this.kit(); r.torus('steel', 0.016, 0.004, [0, 0, 0], { r: [0, Math.PI / 2, 0], seg: 24, sides: 8 }); this.ring.add(r.build('ring')); this.add(this.ring); const post = this.kit(); post.rod('steel', [LEN / 2 + 0.004, Y - 0.25, 0.06], [LEN / 2 + 0.004, Y + 0.25, 0.06], 0.005, 14); this.post = post.build('post'); this.add(this.post);
    const w = this.kit(); for (let i = 0; i < 5; i++) w.cyl(i % 2 ? 'brassDark' : 'brass', 0.035 - i * 0.002, 0.022, [0, -i * 0.023, 0], { seg: 28, bevel: 0.002 }); w.torus('brass', 0.01, 0.002, [0, 0.022, 0], { seg: 16 }); this.weights = w.build('weights'); this.add(this.weights); const wx = LEN / 2 + 0.25, cord = new Lines(2, { width: 0.004, additive: false }); cord.begin().color(0x8a6a34).move(LEN / 2, Y, 0.06).to(wx - 0.05, Y + 0.053, 0.06).move(wx, Y, 0.06).to(wx, Y - 0.17, 0.06); cord.end(); this.add(cord.mesh); this.defer(() => cord.dispose());
    const f = this.kit(); f.sphere(this.ctx.lib.solid(0xb0341f, 0.95), 0.02, [0, 0, 0], 20); f.rod('brass', [0, 0.012, 0], [0, 0.31, 0], 0.005, 12); f.box('brass', 0.04, 0.03, 0.04, [0, 0.32, -0.03], { bevel: 0.005 }); f.box('brass', 0.02, 0.015, 0.08, [0, 0.32, -0.05], { bevel: 0.002 }); this.finger.add(f.build('finger')); this.add(this.finger);
    this.handle(this.finger, 'x', 0.05, L('палец: двигать вдоль струны', 'finger: move it along the string'), (p) => { let u = THREE.MathUtils.clamp(p.x / LEN + 0.5, 0.06, 0.94); for (const q of [1 / 2, 1 / 3, 2 / 3, 1 / 4, 3 / 4, 1 / 5]) if (Math.abs(u - q) < 0.012) u = q; this.fx = u; if (!this.params.bool('finger')) { this.params.set('finger', true); this.ctx.consoles.markDirty(this); } });
    this.touch({ object: this.motor, radius: 0.08, cursor: 'press', hint: L('вибратор', 'shaker'), reach: 3, onPress: () => { this.params.set('shaker', !this.params.bool('shaker')); this.ctx.consoles.markDirty(this); }, onWheel: (s, fine) => { this.params.set('freq', this.num('freq') * Math.exp(s * (fine ? 0.004 : 0.03))); this.ctx.consoles.markDirty(this); } });
  }

  // ------------------------------------------------------------ physics
  private get c(): number { return stringSpeed(this.num('force'), this.num('mass') * 1e-3); }
  private hump(at: number, w: number, a: number): void { const s = this.s, c = this.c / SLOW; for (let i = 1; i < N; i++) { const x = (i / N - at) / w, e = a * Math.exp(-x * x); s.y[i] += e; s.v[i] += ((2 * x) / (w * LEN)) * c * e; } }
  private pull(ray: THREE.Ray, first: boolean): void { const p = onPane(this.pane, ray); if (!p) return; if (first) this.hold = Math.round(THREE.MathUtils.clamp(p.x / LEN + 0.5, 0.03, 0.97) * N); this.at = THREE.MathUtils.clamp(p.y, -AMP, AMP); }
  private letGo(): void {
    if (this.hold < 0) return; const a = this.hold / N, d = this.params.bool('finger') ? this.fx : 0, amps: number[] = []; for (let n = 1; n <= 14; n++) { let v = Math.sin(Math.PI * n * a) / (n * n * a * (1 - a)); if (d) v *= Math.abs(Math.sin(Math.PI * n * d)) < 0.08 ? 1 : 0.02; amps.push(v); }
    pluckSound(this.ctx.audio, this.motor.getWorldPosition(_v), harmonic(1, this.c, LEN, this.s.end), amps, 0.28 * Math.min(1, Math.abs(this.at) / 0.1 + 0.1), 2.6); this.hold = -1;
  }
  private advance(): void {
    const s = this.s, c = this.c / SLOW, on = this.params.bool('shaker') ? 1 : 0, f = this.num('freq') / SLOW, sub = Math.max(1, Math.ceil((c * H) / (0.8 * (LEN / N)))), h = H / sub; s.loss = this.num('loss') * 1.6; s.fine = 0.00025 + this.num('loss') * 0.0007; s.end = this.params.str('end') as End; this.shake += (on - this.shake) * 0.004;
    for (let q = 0; q < sub; q++) { this.drive += h * f * 2 * Math.PI; s.step(h, c, Math.sin(this.drive) * 0.012 * this.shake, this.hold, this.at, this.params.bool('finger') ? Math.round(this.fx * N) : -1); }
  }
  protected onAction(key: string): void {
    if (key === 'pulse') { this.hump(0.12, 0.035, 0.13); return; } const s = this.s, a = Math.round(N * 0.17), free = this.params.str('end') === 'free'; s.v.fill(0); for (let i = 0; i <= N; i++) s.y[i] = 0.13 * (i < a ? i / a : free ? 1 : (N - i) / (N - a)); this.hold = a; this.at = 0.13; this.letGo();
  }
  protected onReset(): void { this.s.y.fill(0); this.s.v.fill(0); this.env.fill(0); this.hold = -1; this.fx = 0.25; this.hump(0.35, 0.06, 0.13); }
  protected getState(): unknown { return +this.fx.toFixed(4); }
  protected setState(v: any): void { if (Number.isFinite(v)) this.fx = THREE.MathUtils.clamp(v, 0.06, 0.94); }
  protected tick(dt: number, i: FrameInfo): void { if (i.distance > 14) return; this.due = Math.min(0.1, this.due + dt); while (this.due >= H) { this.due -= H; this.advance(); } for (let n = 0; n <= N; n++) { const a = Math.abs(this.s.y[n]); this.env[n] = a > this.env[n] ? a : this.env[n] + (a - this.env[n]) * Math.min(1, dt * 0.9); } }
  protected frame(dt: number, i: FrameInfo): void {
    const s = this.s, P = this.pts, M = N / 2; for (let n = 0; n <= M; n++) { P[n * 3] = (n / M - 0.5) * LEN; P[n * 3 + 1] = Y + THREE.MathUtils.clamp(s.y[n * 2], -0.24, 0.24); P[n * 3 + 2] = 0.06; } this.tube.update(P, 0.0075 * (this.num('mass') / 2) ** 0.3, false);
    const G = this.ghost.begin().color(0x4aa8ff, 0.5); if (this.env.some((v) => v > 0.012)) for (const d of [-1, 1]) for (let n = 0; n <= N; n += 2) { const x = (n / N - 0.5) * LEN, y = Y + d * Math.min(0.24, this.env[n]); if (n) G.to(x, y, 0.05); else G.move(x, y, 0.05); } G.end();
    this.motor.position.y = Y + s.y[0]; this.ring.position.set(LEN / 2, P[M * 3 + 1], 0.06); this.post.visible = s.end === 'free'; this.weights.position.set(LEN / 2 + 0.25, Y - 0.19, 0.06); this.weights.scale.setScalar(0.6 + this.num('force') / 200); this.finger.position.set((this.fx - 0.5) * LEN, this.params.bool('finger') ? Y + s.y[Math.round(this.fx * N)] + 0.018 : Y + 0.13, 0.06);
    const f1 = harmonic(1, this.c, LEN, s.end), fr = this.num('freq'), half = s.end === 'free' ? 0.5 : 0; s.modes(BARS, this.bars, this.c / SLOW); const loud = this.paused || i.distance > 9 ? 0 : this.shake * (0.15 + Math.min(1, Math.max(...this.bars) / 0.1)); this.level += (loud - this.level) * Math.min(1, dt * 8); this.tone.set([fr, fr * 2], [0.8, 0.15], this.level * 0.07);
    this.screen.draw(dt, (g, w, h) => {
      const mode = half ? fr / f1 / 2 + 0.5 : fr / f1; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `700 ${h * 0.2}px ${FONTS.mono}`; g.fillText(s.end === 'open' ? tr(L('нет тонов', 'no tones')) : `f₁ = ${tr(num(f1, 1))} ${tr(L('Гц', 'Hz'))}`, w * 0.03, h * 0.2); g.font = `600 ${h * 0.105}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(tr(L(`волна бежит ${num(this.c, 0).ru} м/с`, `waves run at ${this.c.toFixed(0)} m/s`)), w * 0.03, h * 0.45); g.fillText(tr(L(`показано в ${SLOW} раз медленнее`, `shown ${SLOW} times slower`)), w * 0.03, h * 0.62); if (this.params.bool('shaker') && s.end !== 'open') g.fillText(tr(L(`вибратор: тон номер ${num(mode, 2).ru}`, `shaker at mode ${mode.toFixed(2)}`)), w * 0.03, h * 0.8);
      const x0 = w * 0.42, bw = (w * 0.55) / BARS; for (let n = 0; n < BARS; n++) { const v = Math.min(1, Math.sqrt(this.bars[n] / 0.13)), x = x0 + n * bw; g.fillStyle = 'rgba(223,233,220,.1)'; g.fillRect(x + 4, h * 0.1, bw - 8, h * 0.7); g.fillStyle = n % 2 ? INK.teal : INK.amber; g.fillRect(x + 4, h * (0.8 - 0.7 * v), bw - 8, h * 0.7 * v); g.fillStyle = INK.text; g.font = `600 ${h * 0.1}px ${FONTS.mono}`; g.textAlign = 'center'; g.fillText(String(n + 1), x + bw / 2, h * 0.9); }
    }, i.distance < 5);
  }
}
