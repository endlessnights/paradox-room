import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { WorkerClient } from '../../workers/call';
import type { PlateRequest } from '../../workers/waves.worker';
import { plateFrequency, response, type PlateModes, type PlateShape } from '../../science/plate';
import { num, Tone } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { attribute, varying, vec3, float, hash, sin, cos, positionLocal, normalLocal, normalize, transformNormalToView, uv, mix, length, instanceIndex } = TSL;
/** Half side of the plate, its height, real side and thickness for the pitch, grid of the mode pictures, number of modes. */
const A = 0.31, Y = 1.05, SIDE = 0.6, THICK = 0.003, GN = 96, MODES = 78, LOSS = 0.011, PILE = 170, RAD = 0.0019;
const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** Sand on a singing plate: it gathers where the plate stands still. */
export class Chladni extends Experiment {
  private worker = new WorkerClient<PlateRequest, PlateModes>(() => new Worker(new URL('../../workers/waves.worker.ts', import.meta.url), { type: 'module' })); private modes: PlateModes | null = null; private cache = new Map<string, PlateModes>(); private freq = new Float64Array(0); private at = new Float64Array(0);
  private re = new Float32Array(GN * GN); private im = new Float32Array(GN * GN); private amp = new Float32Array(GN * GN); private stale = true; private n = 0; private px!: Float32Array; private py!: Float32Array; private seed!: Float32Array; private grains!: THREE.InstancedBufferAttribute; private pile = new Uint8Array(PILE * PILE);
  private plates: Record<string, THREE.Mesh> = {}; private rest: Record<string, Float32Array> = {}; private bent = false; private pin = new THREE.Group(); private drive = { x: 0, y: 0 }; private screen!: Screen; private curve = new Float32Array(320); private dial!: THREE.Group; private bow!: THREE.Group; private stroke = 0; private bowLevel = 0; private tone!: Tone; private level = 0; private wait = 0;

  constructor() {
    super({
      id: 'chladni', wing: 'waves', title: L('Поющая пластинка', 'The singing plate'), category: 'simplified', size: { w: 1.5, d: 1.1, h: 1.9 }, spot: 0.45, console: { x: 1.12, z: 0.72, rot: -0.45 }, view: { x: -0.02, z: 1.08, look: 1.08 },
      card: {
        summary: L('Латунная пластинка дрожит, песок подпрыгивает и убегает туда, где металл стоит на месте: звук рисует сам себя. Эрнст Хладни показывал этот опыт Наполеону.', 'A brass plate trembles, the sand hops away and settles where the metal stands still: the sound draws itself. Ernst Chladni showed it to Napoleon.'),
        change: L('Крутите частоту или жмите «Следующий тон», чтобы прыгать по резонансам. Передвиньте штырь, который толкает пластинку. Проведите смычком по краю.', 'Turn the frequency, or press “Next tone” to jump from resonance to resonance. Move the pin that shakes the plate. Draw the bow along the edge.'),
        observe: L('Между резонансами песок почти спит, на резонансе узор собирается за секунды. Чем выше тон, тем мельче рисунок. Штырь, стоящий на линии покоя, эту фигуру разбудить не может.', 'Between resonances the sand is half asleep, at a resonance the figure forms in seconds. The higher the tone, the finer the drawing. A pin that stands on a line of rest cannot wake that figure.'),
        math: L('D·∇⁴w = ρh·ω²·w,   D = Eh³/12(1 − ν²)\nКрая свободны: нет ни сил, ни изгиба\nОтклик: w = Σ φₙ(x)·φₙ(x₀) /\n        (ωₙ² − ω² + iηωωₙ)\nПесок лежит там, где w = 0', 'D·∇⁴w = ρh·ω²·w,   D = Eh³/12(1 − ν²)\nFree edges: no force, no bending\nResponse: w = Σ φₙ(x)·φₙ(x₀) /\n        (ωₙ² − ω² + iηωωₙ)\nThe sand lies where w = 0'),
        limits: L('Собственные формы и частоты посчитаны для настоящей латуни толщиной 3 мм. Прыжки песчинок случайны и упрощены: они не сталкиваются и не падают с края. Штырь не мешает пластинке изгибаться.', 'Shapes and frequencies are computed for real brass 3 mm thick. The hops of the grains are random and simplified: they neither collide nor fall off the edge. The pin does not hinder the bending.'),
      },
      params: {
        freq: { type: 'number', label: L('Частота', 'Frequency'), min: 40, max: 1100, default: 381, log: true, unit: L('Гц', 'Hz'), digits: 0 },
        next: { type: 'action', label: L('Следующий тон', 'Next tone'), color: 0xc98b2a },
        gain: { type: 'number', label: L('Сила толчков', 'Strength'), min: 0, max: 2, default: 1, digits: 2 },
        shape: { type: 'enum', label: L('Пластинка', 'Plate'), default: 'square', options: [{ value: 'square', label: L('квадрат', 'square') }, { value: 'disc', label: L('круг', 'disc') }, { value: 'triangle', label: L('треугольник', 'triangle') }] },
        slow: { type: 'bool', label: L('Видеть изгиб', 'See bending'), default: false },
        bow: { type: 'action', label: L('Смычок', 'Bow') },
        sand: { type: 'action', label: L('Посыпать', 'Strew sand') },
        sound: { type: 'number', label: L('Громкость', 'Volume'), min: 0, max: 1, default: 0.35, digits: 2 },
      },
    });
  }

  protected async build(): Promise<void> {
    const k = this.kit(); this.frameOf(k); this.addKit(k); const brass = this.plateMaterial(); for (const s of ['square', 'disc', 'triangle'] as PlateShape[]) { const m = new THREE.Mesh(this.plateGeo(s), brass); m.position.y = Y; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.plates[s] = m; this.rest[s] = (m.geometry.attributes.position.array as Float32Array).slice(); this.add(m); }
    this.n = Math.round(15000 * Math.min(1.25, this.ctx.quality.simScale)); this.px = new Float32Array(this.n); this.py = new Float32Array(this.n); this.seed = new Float32Array(this.n); this.sandMesh(); this.parts(); this.screen = new Screen(0.5, 0.26, 1300, 12); this.screen.mesh.position.set(0, 1.52, -0.36); this.screen.mesh.rotation.x = -0.08; this.add(this.screen.mesh); this.tone = new Tone(this.ctx.audio, this.pin, 3); this.defer(() => { this.screen.dispose(); this.tone.stop(); this.worker.dispose(); });
    await this.load(); this.strew(); for (let i = 0; i < 260; i++) this.hop(1 / 60); this.place();
  }
  private async load(): Promise<void> {
    const s = this.params.str('shape') as PlateShape; for (const q in this.plates) this.plates[q].visible = q === s; let m = this.cache.get(s); if (!m) { m = await this.worker.run({ shape: s, grid: GN, count: MODES }); this.cache.set(s, m); } if (this.params.str('shape') !== s) return; this.modes = m;
    const f0 = 2 * SIDE * 0.5; this.freq = m.lambda.map((l) => plateFrequency(l, f0, THICK)); this.at = new Float64Array(m.lambda.length); this.aim();
  }
  private mode(k: number, x: number, y: number): number { const m = this.modes!, i = Math.min(GN - 1, Math.max(0, Math.floor((x / A + 1) * 0.5 * GN))), j = Math.min(GN - 1, Math.max(0, Math.floor((y / A + 1) * 0.5 * GN))); return m.shape[(k * GN + j) * GN + i]; }
  /** Strength of every mode at the pin, and the resonance curve. */
  private aim(): void { if (!this.modes) return; for (let k = 0; k < this.at.length; k++) this.at[k] = this.mode(k, this.drive.x, this.drive.y); for (let i = 0; i < this.curve.length; i++) { const r = response(this.fAt(i / (this.curve.length - 1)), this.freq, this.at, LOSS); let s = 0; for (let k = 0; k < this.at.length; k++) s += r.re[k] ** 2 + r.im[k] ** 2; this.curve[i] = Math.sqrt(s); } this.stale = true; }
  private fAt(u: number): number { return 40 * (1100 / 40) ** u; }
  /** Shape of the vibration for the present frequency. */
  private solve(): void {
    const m = this.modes; if (!m) return; this.stale = false; const r = response(this.num('freq'), this.freq, this.at, LOSS), N = GN * GN; let top = 0; for (let k = 0; k < this.at.length; k++) top = Math.max(top, Math.hypot(r.re[k], r.im[k])); this.re.fill(0); this.im.fill(0);
    for (let k = 0; k < this.at.length; k++) { if (Math.hypot(r.re[k], r.im[k]) < top * 0.02) continue; const a = r.re[k] * 0.034, b = r.im[k] * 0.034, o = k * N; for (let i = 0; i < N; i++) { const v = m.shape[o + i]; this.re[i] += a * v; this.im[i] += b * v; } } for (let i = 0; i < N; i++) this.amp[i] = Math.hypot(this.re[i], this.im[i]);
  }

  // ------------------------------------------------------------ sand
  private inside(x: number, y: number): boolean { const s = this.params.str('shape'), u = x / A, v = y / A; return s === 'square' ? Math.abs(u) < 0.985 && Math.abs(v) < 0.985 : s === 'disc' ? u * u + v * v < 0.97 : v > -0.485 && Math.abs(u) * 1.7320508 + v < 0.97; }
  private strew(): void { for (let i = 0; i < this.n; i++) { let x = 0, y = 0; for (let k = 0; k < 40; k++) { x = (Math.random() * 2 - 1) * A; y = (Math.random() * 2 - 1) * A; if (this.inside(x, y)) break; } this.px[i] = x; this.py[i] = y; this.seed[i] = Math.random(); } }
  private hop(dt: number): void {
    if (this.stale) this.solve(); const g = this.num('gain') * (1 + this.bowLevel * 2), { px, py, amp } = this, c = GN / (2 * A), s = Math.sqrt(dt * 60);
    for (let i = 0; i < this.n; i++) {
      const x = px[i], y = py[i], u = (x + A) * c - 0.5, v = (y + A) * c - 0.5, a = u < 0 ? 0 : u > GN - 2 ? GN - 2 : u | 0, b = v < 0 ? 0 : v > GN - 2 ? GN - 2 : v | 0, o = b * GN + a, fu = u - a, fv = v - b, p = amp[o], q = amp[o + 1], r = amp[o + GN], w = amp[o + GN + 1], z = ((p * (1 - fu) + q * fu) * (1 - fv) + (r * (1 - fu) + w * fu) * fv) * g; if (z < 0.085) continue; // below this the grain is not thrown off the metal
      const e = (z > 1.6 ? 1.6 : z) * 0.0036 * s, gx = (q + w - p - r) * g, gy = (r + w - p - q) * g, l = 0.0014 * s / (0.12 + Math.hypot(gx, gy)), nx = x + (Math.random() + Math.random() - 1) * e * 1.7 - gx * l * Math.min(1, z * 1.5), ny = y + (Math.random() + Math.random() - 1) * e * 1.7 - gy * l * Math.min(1, z * 1.5); if (this.inside(nx, ny)) { px[i] = nx; py[i] = ny; }
    }
  }
  private place(): void {
    const P = this.grains.array as Float32Array, g = this.pile, c = PILE / (2 * A); g.fill(0); const slow = this.params.bool('slow'), w = this.time * 5, C = Math.cos(w), S = Math.sin(w), live = Math.min(1.6, this.num('gain')) * (this.paused ? 0 : 1);
    for (let i = 0; i < this.n; i++) { const x = this.px[i], y = this.py[i], o = Math.min(PILE - 1, ((y + A) * c) | 0) * PILE + Math.min(PILE - 1, ((x + A) * c) | 0), h = g[o] < 9 ? g[o]++ : 9, k = Math.min(GN - 1, ((y / A + 1) * 0.5 * GN) | 0) * GN + Math.min(GN - 1, ((x / A + 1) * 0.5 * GN) | 0), a = this.amp[k] * live; P[i * 4] = x; P[i * 4 + 1] = RAD * 0.7 + h * RAD * 0.55 + (a > 0.1 ? Math.random() * Math.min(0.011, a * 0.005) : 0) + (slow ? this.bend(k, C, S) : 0); P[i * 4 + 2] = -y; P[i * 4 + 3] = this.seed[i]; }
    this.grains.needsUpdate = true;
  }
  private bend(k: number, C: number, S: number): number { const v = (this.re[k] * C - this.im[k] * S) * this.num('gain'); return (0.03 * v) / (1 + Math.abs(v)); }
  private sandMesh(): void {
    const g = new THREE.InstancedBufferGeometry(), s = new THREE.TetrahedronGeometry(1.35); g.setAttribute('position', s.attributes.position); g.setAttribute('normal', s.attributes.normal); this.grains = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); this.grains.setUsage(THREE.DynamicDrawUsage); g.setAttribute('gP', this.grains); g.instanceCount = this.n;
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }), G = attribute('gP', 'vec4'), a = G.w.mul(61.3), b = G.w.mul(173.1), rot = (v: any) => { const x = v.x.mul(cos(a)).sub(v.z.mul(sin(a))), z = v.x.mul(sin(a)).add(v.z.mul(cos(a))); return vec3(x, v.y.mul(cos(b)).sub(z.mul(sin(b))), v.y.mul(sin(b)).add(z.mul(cos(b)))); };
    m.positionNode = G.xyz.add(rot(positionLocal).mul(hash(instanceIndex).mul(0.6).add(0.7)).mul(RAD)); m.normalNode = normalize(varying(transformNormalToView(rot(normalLocal)))); m.colorNode = varying(mix(vec3(0.92, 0.8, 0.58), vec3(0.99, 0.95, 0.86), hash(instanceIndex.add(77)))); m.name = 'sand'; const o = new THREE.Mesh(g, m); o.position.y = Y + 0.0025; o.frustumCulled = false; o.receiveShadow = true; this.add(o);
  }

  // ------------------------------------------------------------ construction
  private plateMaterial(): THREE.MeshPhysicalNodeMaterial { const m = new THREE.MeshPhysicalNodeMaterial(), p = uv(), r = length(p), a = hash(r.mul(900).floor()).sub(0.5); m.colorNode = mix(vec3(0.42, 0.225, 0.05), vec3(0.27, 0.14, 0.03), hash(p.mul(60).floor().x.add(p.mul(60).floor().y.mul(91))).mul(0.25).add(a.mul(0.5).add(0.3))); m.metalness = 1; m.roughnessNode = float(0.36).add(a.mul(0.12)); m.clearcoat = 0.1; m.clearcoatRoughness = 0.25; m.name = 'chladni-brass'; return m; }
  /** Disc-like net stretched to the outline, with a rim; uv = position relative to the half side. */
  private plateGeo(s: PlateShape): THREE.BufferGeometry {
    const nr = 30, na = 120, pos: number[] = [], uvs: number[] = [], idx: number[] = [], R = (a: number) => { if (s === 'disc') return 1; if (s === 'square') return 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const b = ((((a - Math.PI / 2) % (2.0943951)) + 2.0943951) % 2.0943951) - 1.04719755; return 0.5 / Math.cos(b); };
    const row = (r: number, y: number) => { for (let i = 0; i <= na; i++) { const a = (i / na) * Math.PI * 2, d = R(a) * r; pos.push(Math.cos(a) * d * A, y, -Math.sin(a) * d * A); uvs.push(Math.cos(a) * d, Math.sin(a) * d); } }; for (let j = 0; j <= nr; j++) row(j / nr, 0); row(1.004, -0.0012); row(1.004, -0.005); row(0.99, -0.006);
    for (let j = 0; j < nr + 3; j++) for (let i = 0; i < na; i++) { const o = j * (na + 1) + i; idx.push(o, o + na + 1, o + 1, o + 1, o + na + 1, o + na + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  private frameOf(k: ModelKit): void {
    k.cabinet(1.06, 0.84, 0.78, [0, 0, -0.02], { body: 'walnutGloss', top: 'marbleBlack' }); k.lathe('brass', [[0.13, 0.84], [0.135, 0.85], [0.1, 0.865], [0.05, 0.88], [0.03, 0.9], [0.026, 0.98], [0.04, 0.99], [0.04, 1.0], [0, 1.0]], [0, 0, 0], { seg: 48 }); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.785; k.tube('brass', [[0.03 * Math.cos(a), 0.97, 0.03 * Math.sin(a)], [0.14 * Math.cos(a), 0.985, 0.14 * Math.sin(a)], [0.2 * Math.cos(a), 1.02, 0.2 * Math.sin(a)]], 0.006, { smooth: 14 }); k.cyl('rubber', 0.009, 0.016, [0.2 * Math.cos(a), 1.033, 0.2 * Math.sin(a)]); }
    for (const s of [-1, 1]) { k.lathe('brass', [[0.03, 0.84], [0.032, 0.85], [0.014, 0.87], [0.011, 0.9], [0.011, 1.36]], [s * 0.2, 0, -0.36], { seg: 24 }); } screenCase(k, 0.5, 0.26, [0, 1.52, -0.362], [-0.08, 0, 0], { mat: 'walnut', depth: 0.05 });
    k.label(L('ЗВУК РИСУЕТ', 'SOUND IS DRAWING'), [-0.24, 0.5, 0.391], 0.034, { font: 'serif', weight: 700, color: '#e8c987' }); k.lathe('brass', [[0.0, 0], [0.085, 0], [0.085, 0.008], [0.075, 0.014], [0, 0.014]], [0.28, 0.5, 0.372], { r: [Math.PI / 2, 0, 0], seg: 48 }); for (let i = 0; i <= 20; i++) { const a = (-135 + i * 13.5) * (Math.PI / 180), big = i % 5 === 0; k.box('black', 0.002, big ? 0.012 : 0.007, 0.001, [0.28 + Math.sin(a) * 0.072, 0.5 + Math.cos(a) * 0.072, 0.3866], { r: [0, 0, -a], bevel: 0 }); }
    for (const s of [-1, 1]) k.box('brassDark', 0.012, 0.05, 0.03, [0.44, 0.862, s * 0.18 - 0.02], { bevel: 0.003 });
  }
  private parts(): void {
    const k = this.kit(); k.cyl('enamelRed', 0.011, 0.012, [0, 0.007, 0], { seg: 24 }); k.torus('brass', 0.0115, 0.0018, [0, 0.003, 0], { seg: 24, sides: 6 }); k.cyl('steel', 0.005, 0.07, [0, -0.04, 0], { seg: 14 }); k.cyl('brassDark', 0.016, 0.05, [0, -0.085, 0], { seg: 24 }); k.lathe('steelDark', [[0.034, -0.2], [0.034, -0.14], [0.026, -0.13], [0.012, -0.11]], [0, 0, 0], { seg: 32 }); this.pin.add(k.build('pin')); this.pin.position.set(0, Y, 0); this.add(this.pin);
    this.handle(this.pin, 'xz', 0.05, L('штырь: двигать под пластинкой', 'the pin: move it under the plate'), (p) => { let x = THREE.MathUtils.clamp(p.x, -A * 0.96, A * 0.96), y = THREE.MathUtils.clamp(-p.z, -A * 0.96, A * 0.96); for (let i = 0; i < 30 && !this.inside(x * 1.02, y * 1.02); i++) { x *= 0.96; y *= 0.96; } if (Math.hypot(x, y) < 0.012) x = y = 0; this.drive = { x, y }; this.pin.position.set(x, Y, -y); this.aim(); });
    const d = this.kit(); d.knob('enamelBlack', 0.045, 0.03, [0, 0, 0], [Math.PI / 2, 0, 0]); d.box('ivory', 0.004, 0.03, 0.002, [0, 0.022, 0.0305], { bevel: 0 }); this.dial = d.build('dial'); const h = new THREE.Group(); h.position.set(0.28, 0.5, 0.386); h.add(this.dial); this.add(h); this.turnable(h, 0.09, L('частота', 'frequency'), (r) => { this.params.set('freq', this.num('freq') * Math.exp(r * 0.35)); this.ctx.consoles.markDirty(this); }, { step: 0.03 });
    const b = this.kit(); b.tube('walnutGloss', [[0, 0.035, -0.34], [0, 0.026, -0.2], [0, 0.022, 0], [0, 0.026, 0.2], [0, 0.03, 0.33]], 0.0045, { smooth: 30 }); b.box('ivory', 0.009, 0.0015, 0.62, [0, 0.0, 0.0], { bevel: 0 }); b.box('enamelBlack', 0.012, 0.03, 0.045, [0, 0.013, 0.29], { bevel: 0.003 }); b.box('ivory', 0.01, 0.035, 0.014, [0, 0.017, -0.325], { bevel: 0.003 }); this.bow = b.build('bow'); this.bow.position.copy(this.bowHome); this.add(this.bow); this.touch({ object: this.bow, box: new THREE.Box3(new THREE.Vector3(-0.04, -0.03, -0.35), new THREE.Vector3(0.04, 0.06, 0.35)), cursor: 'press', hint: L('провести смычком', 'draw the bow'), reach: 3, onPress: () => this.onAction('bow') });
  }
  private bowHome = new THREE.Vector3(0.44, 0.895, -0.02);

  // ------------------------------------------------------------ life
  protected onParam(key: string): void { if (key === 'freq') this.stale = true; if (key === 'shape') { this.modes = null; this.drive = { x: 0, y: 0 }; this.pin.position.set(0, Y, 0); this.strew(); void this.load(); } if (key === 'slow') this.flat(); }
  protected onAction(key: string): void {
    if (key === 'sand') this.strew(); else if (key === 'next' && this.modes) { const f = this.num('freq'); let best = 0, n = this.curve.length, i = Math.min(n - 2, Math.max(1, Math.ceil((Math.log(f / 40) / Math.log(1100 / 40)) * (n - 1)) + 2)); for (let c = 0; c < n && !best; c++, i++) { if (i >= n - 1) i = 1; if (this.curve[i] > this.curve[i - 1] && this.curve[i] >= this.curve[i + 1] && this.curve[i] > 10) best = this.fAt(i / (n - 1)); } let k = 0; for (let j = 0; j < this.freq.length; j++) if (Math.abs(this.freq[j] / best - 1) < Math.abs(this.freq[k] / best - 1)) k = j; if (best) this.params.set('freq', this.freq[k]); this.ctx.consoles.markDirty(this); }
    else if (key === 'bow' && this.modes) { let k = -1, d = 9; for (let j = 0; j < this.freq.length; j++) { const e = Math.abs(Math.log(this.freq[j] / this.num('freq'))); if (Math.abs(this.mode(j, A * 0.96, 0)) > 0.6 && Math.abs(this.at[j]) > 0.15 && e < d) { d = e; k = j; } } if (k >= 0) this.params.set('freq', this.freq[k]); this.stroke = 2.4; this.ctx.consoles.markDirty(this); }
  }
  protected onReset(): void { this.drive = { x: 0, y: 0 }; this.pin.position.set(0, Y, 0); this.stroke = this.bowLevel = 0; this.strew(); this.aim(); this.flat(); }
  protected getState(): unknown { return [+this.drive.x.toFixed(3), +this.drive.y.toFixed(3)]; }
  protected setState(v: any): void { if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && this.inside(v[0], v[1])) { this.drive = { x: v[0], y: v[1] }; this.pin.position.set(v[0], Y, -v[1]); this.aim(); } }
  private flat(): void { if (!this.bent || this.params.bool('slow')) return; this.bent = false; for (const s in this.plates) { const g = this.plates[s].geometry; (g.attributes.position.array as Float32Array).set(this.rest[s]); g.attributes.position.needsUpdate = true; g.computeVertexNormals(); } }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12 || !this.modes) return; this.stroke = Math.max(0, this.stroke - dt); this.bowLevel += ((this.stroke > 0.2 ? 1 : 0) - this.bowLevel) * (1 - Math.exp(-5 * dt)); this.hop(dt); this.place();
    if (this.params.bool('slow')) { this.bent = true; const s = this.params.str('shape'), g = this.plates[s].geometry, P = g.attributes.position.array as Float32Array, Q = this.rest[s], w = this.time * 5, C = Math.cos(w), S = Math.sin(w); for (let j = 0; j < P.length; j += 3) { const k = Math.min(GN - 1, Math.max(0, Math.floor((Q[j] / A + 1) * 0.5 * GN))) + Math.min(GN - 1, Math.max(0, Math.floor((-Q[j + 2] / A + 1) * 0.5 * GN))) * GN; P[j + 1] = Q[j + 1] + this.bend(k, C, S); } g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
  }
  protected frame(dt: number, i: FrameInfo): void {
    const f = this.num('freq'), u = Math.log(f / 40) / Math.log(1100 / 40); this.dial.rotation.z = -(-135 + 270 * u) * (Math.PI / 180); const q = this.bowHome, s = this.stroke, on = Math.min(1, Math.min((2.4 - s) * 5, s * 5)); if (s > 0) { this.bow.position.set(q.x + (A + 0.004 - q.x) * on, q.y + (Y + 0.002 - q.y) * on, Math.sin((2.4 - s) * 5.2) * 0.24 * on + q.z * (1 - on)); this.bow.rotation.z = -1.1 * on; } else { this.bow.position.copy(q); this.bow.rotation.z = 0; }
    const r = this.curve[Math.round(u * (this.curve.length - 1))] ?? 0, loud = (this.paused ? 0 : 1) * this.num('sound') * this.num('gain') * Math.min(1, 0.12 + r / 70) * (i.distance < 9 ? 1 : 0); this.level += (loud - this.level) * Math.min(1, dt * 12); this.tone.set([f, 2 * f, 3 * f], [0.8, 0.06 + 0.3 * this.bowLevel, 0.02 + 0.25 * this.bowLevel], this.level * 0.16);
    this.wait = 0; this.screen.draw(dt, (g, W, H) => {
      const P = new Plot(g, { x: W * 0.05, y: H * 0.36, w: W * 0.9, h: H * 0.42 }, { min: 40, max: 1100, log: true }, { min: 0, max: 1, log: false, ticks: 1, format: () => '' }).frame('', H * 0.06), n = this.curve.length; P.line(n, (j) => [this.fAt(j / (n - 1)), Math.min(1, Math.sqrt(this.curve[j] / 160))], INK.teal, 3); g.fillStyle = INK.amber; g.fillRect(P.X(f) - 1.5, H * 0.36, 3, H * 0.42); g.font = `500 ${H * 0.062}px ${FONTS.mono}`; g.textAlign = 'center'; g.fillStyle = 'rgba(223,233,220,.75)'; for (const v of [50, 100, 200, 500, 1000]) g.fillText(String(v), P.X(v), H * 0.85);
      const m = 69 + 12 * Math.log2(f / 440), o = Math.round(m); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK.amber; g.font = `700 ${H * 0.19}px ${FONTS.mono}`; g.fillText(`${f.toFixed(0)} ${tr(L('Гц', 'Hz'))}`, W * 0.05, H * 0.17); g.fillStyle = INK.text; g.font = `700 ${H * 0.1}px ${FONTS.sans}`; g.textAlign = 'right'; g.fillText(`${NOTES[((o % 12) + 12) % 12]}${Math.floor(o / 12) - 1}`, W * 0.95, H * 0.12); let k = 0; for (let j = 1; j < this.freq.length; j++) if (Math.abs(this.freq[j] - f) < Math.abs(this.freq[k] - f)) k = j; g.font = `600 ${H * 0.07}px ${FONTS.sans}`; if (this.freq.length) g.fillText(tr(L(`ближайший тон: ${num(this.freq[k], 0).ru} Гц`, `nearest mode: ${this.freq[k].toFixed(0)} Hz`)), W * 0.95, H * 0.25); g.textAlign = 'left'; g.fillText(tr(L('отклик пластинки', 'response of the plate')), W * 0.05, H * 0.93);
    }, i.distance < 5);
  }
}
