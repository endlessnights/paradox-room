import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { applyMap, dice, frameOf, moran, stretch, SYSTEMS, weights, type Affine } from '../../science/selfSimilar';
import { big } from './common';

const { Fn, If, Loop, uniform, vec2, vec3, vec4, float, int, uint, hash, vertexIndex, mix, log, max, varying, texture } = TSL;
const W = 1.16, H = 1.46, CY = 1.72, Z = -0.17, MAX = 6, ROUNDS = 26;
/** Inks of the parts: leaf greens first, then warm autumn colours. */
const INKS = [0x1d5a2c, 0x7a2f12, 0x0f4a5c, 0x8a6410, 0x5a1f4a, 0x2f3f80];
interface Frame { x: number; y: number; w: number; h: number }

/** A herbarium sheet: plants grown from a few affine maps by a chaos game on the graphics chip. Every map is a frame that can be dragged. */
export class Herbarium extends Experiment {
  private maps: Affine[] = []; private goal: Affine[] = []; private box: Frame = { x: 0, y: 0, w: 1, h: 1 }; private lin = Array.from({ length: MAX }, () => new THREE.Vector4()); private off = Array.from({ length: MAX }, () => new THREE.Vector4()); private linU!: N; private offU!: N; private win = uniform(new THREE.Vector4()); private seed = uniform(0, 'uint'); private count = uniform(MAX, 'int'); private rt!: THREE.RenderTarget; private cloud!: THREE.Points; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private sum!: Field2D; private add1!: Pass; private keep = uniform(1); private total = uniform(1); private dark = uniform(1); private tint = uniform(1);
  private frames!: Lines; private pins: { g: THREE.Group; map: number; kind: 0 | 1 | 2 }[] = []; private sel = 0; private morph = 1; private start: Affine[] = []; private dots = 0; private per = 0; private info!: Screen; private rnd = dice(2024); private n = 1; private edit = false;

  constructor() {
    super({
      id: 'ifs', wing: 'fractals', title: L('Гербарий хаоса', 'The herbarium of chaos'), category: 'exact', size: { w: 1.9, d: 0.8, h: 2.8 }, console: { x: 1.2, z: 1.15, rot: -0.45 }, view: { x: -0.05, z: 2.05, look: 1.58 }, spot: 0.45, sound: { kind: 'air', gain: 0.2, pitch: 1.1 },
      card: {
        summary: L('Этот папоротник никто не рисовал. Он собран из четырёх уменьшенных и повёрнутых копий самого себя: весь «генетический код» это 24 числа.', 'Nobody drew this fern. It is put together from four shrunken and turned copies of itself: the whole “genetic code” is 24 numbers.'),
        change: L('Каждая рамка на листе это одна копия. Тяните её за среднюю булавку, чтобы сдвинуть, за крайние, чтобы повернуть, сжать или скосить. Меняйте растение в списке или пусть случай придумает новое.', 'Every frame on the sheet is one copy. Pull the middle pin to move it, the outer pins to turn, squeeze or slant it. Choose another plant from the list or let chance invent a new one.'),
        observe: L('Стоит чуть повернуть одну рамку, и меняется всё растение сразу, до самых мелких листочков. Точки падают наугад, но сумма миллионов случайностей всегда одна и та же картина.', 'Turn one frame a little and the whole plant changes at once, down to the tiniest leaflets. The dots fall at random, yet the sum of millions of accidents is always the same picture.'),
        math: L('A = f₁(A) ∪ f₂(A) ∪ … ∪ fₙ(A)\nf(x, y) = (ax + by + e, cx + dy + f)\nРовно одно такое A, если каждая\nкопия меньше целого\n(Хатчинсон 1981, Барнсли 1988)', 'A = f₁(A) ∪ f₂(A) ∪ … ∪ fₙ(A)\nf(x, y) = (ax + by + e, cx + dy + f)\nExactly one such A exists if every\ncopy is smaller than the whole\n(Hutchinson 1981, Barnsley 1988)'),
        limits: L('Точек конечное число, зерно на тонких местах это они и есть. Настоящий папоротник растёт не по этим формулам: сходство говорит о самоподобии, а не о биологии. Рамка, которая не сжимает, немного уменьшается сама, иначе точки улетели бы.', 'The number of dots is finite, and the grain in thin places is exactly that. A real fern does not grow by these formulas: the likeness speaks of self-similarity, not of biology. A frame that does not shrink is made a little smaller, otherwise the dots would fly away.'),
      },
      params: {
        plant: { type: 'enum', label: L('Лист', 'Sheet'), default: 'fern', options: [{ value: 'fern', label: L('папоротник', 'fern') }, { value: 'cyclosorus', label: L('щитовник', 'wood fern') }, { value: 'maple', label: L('клён', 'maple') }, { value: 'tree', label: L('дерево', 'tree') }, { value: 'spiral', label: L('спираль', 'spiral') }, { value: 'dragon', label: L('дракон', 'dragon') }, { value: 'levy', label: L('кружево', 'lace') }, { value: 'gasket', label: L('треугольник', 'triangle') }] },
        frames: { type: 'number', label: L('Рамки', 'Frames'), min: 0, max: 1, default: 0.55, digits: 2 },
        ink: { type: 'number', label: L('Чернила', 'Ink'), min: 0.2, max: 3, default: 1, unit: '×', digits: 2 },
        tint: { type: 'number', label: L('Цвет частей', 'Part colours'), min: 0, max: 1, default: 0.75, digits: 2 },
        wind: { type: 'number', label: L('Ветер', 'Wind'), min: 0, max: 1, default: 0, digits: 2 },
        chance: { type: 'action', label: L('Случайное', 'By chance') },
        restore: { type: 'action', label: L('Как было', 'Restore') },
      },
    });
  }
  protected build(): void {
    const k = this.kit();
    // light box with a mitred oak frame, herbarium label and a shelf
    k.box('walnut', W + 0.2, H + 0.2, 0.05, [0, CY, Z - 0.06], { bevel: 0.004 }); for (const s of [-1, 1]) { for (const [a, w, d, mat] of [[0, 0.014, 0.035, 'brass'], [0.014, 0.07, 0.07, 'walnutGloss'], [0.084, 0.018, 0.05, 'brassDark']] as const) { k.box(mat, W + 2 * (a + w), w, d, [0, CY + s * (H / 2 + a + w / 2), Z - 0.04 + d / 2], { bevel: 0.005 }); k.box(mat, w, H + 2 * a, d, [s * (W / 2 + a + w / 2), CY, Z - 0.04 + d / 2], { bevel: 0.005 }); } }
    k.cabinet(1.3, 0.62, 0.36, [0, 0, -0.04], { body: 'walnut', top: 'walnutGloss', trim: 'brass' }); this.contact(0, -0.04, 1.4, 0.46);
    screenCase(k.at(-0.05, 0.725, 0.04, -0.6), 0.8, 0.12, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.info = new Screen(0.8, 0.12, 1400, 8); this.info.mesh.material.clearcoat = 0; this.info.mesh.material.specularIntensity = 0; this.info.mesh.position.set(-0.05, 0.725, 0.04); this.info.mesh.rotation.x = -0.6; this.add(this.info.mesh);
    // an ink bottle and a pair of tweezers
    k.lathe('glassDark', [[0, 0.645], [0.035, 0.645], [0.04, 0.655], [0.04, 0.69], [0.02, 0.7], [0.016, 0.715], [0.02, 0.72], [0.02, 0.727], [0, 0.727]], [0.5, 0, 0.05], { seg: 32 }); k.lathe('brass', [[0, 0.727], [0.018, 0.727], [0.018, 0.742], [0.006, 0.75], [0, 0.752]], [0.5, 0, 0.05], { seg: 24 }); this.addKit(k);
    // accumulation
    const q = Math.min(1.2, Math.max(0.6, this.ctx.quality.simScale)), w = Math.round((W * 720 * q) / 4) * 4, h = Math.round((H * 720 * q) / 4) * 4; this.per = Math.round(90000 * Math.min(1.2, this.ctx.quality.simScale));
    this.rt = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); this.sum = new Field2D(this.ctx.renderer, w, h, { type: 'half' });
    this.linU = TSL.uniformArray(this.lin, 'vec4'); this.offU = TSL.uniformArray(this.off, 'vec4');
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.per * 3), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const m = new THREE.PointsNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    const run = Fn(() => {
      const s = uint(vertexIndex).mul(uint(64)).add(this.seed).toVar(), p = vec2(hash(s), hash(s.add(uint(1)))).toVar(), id = int(0).toVar(), last = int(0).toVar();
      Loop({ start: int(0), end: int(ROUNDS), type: 'int', condition: '<' }, ({ i }: any) => {
        const r = hash(s.add(uint(2)).add(uint(i))).toVar(); id.assign(0); for (let j = 0; j < MAX - 1; j++) If(r.greaterThan(this.offU.element(int(j)).z), () => { id.assign(j + 1); });
        const A = this.linU.element(id).toVar(), B = this.offU.element(id).toVar(); p.assign(vec2(A.x.mul(p.x).add(A.y.mul(p.y)).add(B.x), A.z.mul(p.x).add(A.w.mul(p.y)).add(B.y))); If(int(i).equal(int(ROUNDS - 2)), () => { last.assign(id); });
      });
      const u = p.sub(this.win.xy).div(this.win.zw); return vec4(u, float(id), float(last));
    })().toVar();
    m.vertexNode = vec4(run.xy, 0, 1); const part = varying(run.z.add(0.5)), sub = varying(run.w.add(0.5)); const ink = (v: N) => { let c: N = vec3(...new THREE.Color(INKS[0]).toArray()); for (let j = 1; j < MAX; j++) c = mix(c, vec3(...new THREE.Color(INKS[j]).toArray()), TSL.step(float(j), v)); return c; };
    m.colorNode = vec4(mix(vec3(0.02, 0.07, 0.03), mix(ink(part), ink(sub), 0.25), this.tint).mul(1), 1); m.opacityNode = float(1); (m as any).fog = false; (m as any).lights = false;
    this.cloud = new THREE.Points(g, m); this.cloud.frustumCulled = false; this.scene.add(this.cloud); const src = texture(this.rt.texture);
    this.add1 = this.sum.pass((s: CellAccess) => Fn(() => { const o = s.at(0, 0), y = int(h - 1).sub(s.ij.y), a = src.load(TSL.ivec2(s.ij.x, y)); return o.mul(this.keep).add(a.mul(this.total)); })());
    // paper
    const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 }), uv = TSL.uv(), px = TSL.fwidth(uv).mul(0.3); let d: N = vec4(0); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) d = d.add(this.sum.sample(uv.add(px.mul(vec2(a, b))))); d = d.mul(0.25).toVar();
    const amount = log(d.a.mul(26).add(1)).mul(0.24).mul(this.dark).clamp(0, 1).toVar(), inkC = d.rgb.div(max(d.a, 1e-6)), grain = TSL.mx_noise_float(uv.mul(vec2(W * 260, H * 260))).mul(0.03).add(TSL.mx_fractal_noise_float(uv.mul(vec2(5, 6)), 3).mul(0.05)).add(1), edge = TSL.smoothstep(0.5, 0.42, TSL.abs(uv.x.sub(0.5))).mul(TSL.smoothstep(0.5, 0.43, TSL.abs(uv.y.sub(0.5)))).mul(0.25).add(0.75);
    pm.colorNode = mix(vec3(0.5, 0.42, 0.285).mul(grain).mul(edge), inkC.mul(mix(float(1), float(0.45), amount)), amount.mul(0.97)); const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W, H), pm); sheet.position.set(0, CY, Z); sheet.receiveShadow = true; this.add(sheet);
    this.frames = new Lines(MAX * 5 + 8, { width: 0.003, additive: false, minPx: 1.2 }); this.frames.mesh.position.set(0, CY, Z + 0.006); this.add(this.frames.mesh);
    for (let i = 0; i < MAX; i++) for (const kind of [0, 1, 2] as const) { const o = new THREE.Group(), q2 = this.kit(); q2.lathe(kind ? 'brass' : 'steel', [[0, 0.03], [0.008, 0.027], [kind ? 0.009 : 0.013, 0.019], [0.004, 0.01], [0.0015, 0.006], [0.001, 0]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 18 }); o.add(q2.build('pin')); this.add(o); this.pins.push({ g: o, map: i, kind });
      this.handle(o, 'xy', 0.035, kind ? L('Повернуть и растянуть', 'Turn and stretch') : L('Сдвинуть копию', 'Move the copy'), (p) => { this.drag(i, kind, p); }, { reach: 3.2, onPress: () => { this.sel = i; this.morph = 1; this.edit = true; }, onRelease: () => { this.edit = false; } }); }
    this.load(this.params.str('plant'), false);
  }
  private load(name: string, smooth: boolean): void {
    const src = (SYSTEMS[name] ?? SYSTEMS.fern).map((m) => ({ ...m })); this.start = smooth ? this.pad(this.maps, src.length) : []; this.goal = src; this.n = src.length; this.morph = smooth ? 0 : 1; if (!smooth) this.maps = src.map((m) => ({ ...m })); this.sel = 0; const f = frameOf(src), a = W / H, hh = Math.max(f.h, f.w / a) * 0.56; this.box = { x: f.x - f.w / 2, y: f.y - f.h / 2, w: f.w, h: f.h }; this.target = { x: f.x, y: f.y, h: hh }; if (!smooth) this.at = { ...this.target }; this.restart(0);
  }
  private target = { x: 0, y: 0, h: 1 }; private at = { x: 0, y: 0, h: 1 };
  private pad(m: Affine[], n: number): Affine[] { const o = m.map((q) => ({ ...q })); while (o.length < n) o.push({ ...o[o.length - 1] }); return o; }
  private restart(keep: number): void { this.keep.value = keep; this.dots = Math.max(0, this.dots * keep); }
  /** Plane to panel. */
  private put(x: number, y: number): [number, number] { return [((x - this.at.x) / (this.at.h * (W / H))) * (W / 2), ((y - this.at.y) / this.at.h) * (H / 2)]; }
  /** Centre and the two half axes of a copy of the base frame. */
  private corner(m: Affine): { c: [number, number]; u: [number, number]; v: [number, number] } { const b = this.box, cx = b.x + b.w / 2, cy = b.y + b.h / 2, c = applyMap(m, cx, cy); return { c: [c[0], c[1]], u: [(m.a * b.w) / 2, (m.c * b.w) / 2], v: [(m.b * b.h) / 2, (m.d * b.h) / 2] }; }
  private drag(i: number, kind: 0 | 1 | 2, p: THREE.Vector3): void {
    const m = this.maps[i]; if (!m) return; const k = this.at.h / (H / 2), x = this.at.x + THREE.MathUtils.clamp(p.x, -W / 2, W / 2) * k, y = this.at.y + THREE.MathUtils.clamp(p.y - CY, -H / 2, H / 2) * k, b = this.box, cx = b.x + b.w / 2, cy = b.y + b.h / 2, c = applyMap(m, cx, cy); let tx = c[0], ty = c[1];
    if (kind === 0) { tx = x; ty = y; } else if (kind === 1) { m.a = ((x - c[0]) * 2) / b.w; m.c = ((y - c[1]) * 2) / b.w; } else { m.b = ((x - c[0]) * 2) / b.h; m.d = ((y - c[1]) * 2) / b.h; }
    const s = stretch(m); if (s > 0.96) { const f = 0.96 / s; m.a *= f; m.b *= f; m.c *= f; m.d *= f; } m.e = tx - m.a * cx - m.b * cy; m.f = ty - m.c * cx - m.d * cy; const w = weights(this.maps); this.maps.forEach((q, j) => { q.p = w[j]; }); this.restart(0.8);
  }
  private chance(): void {
    const r = this.rnd, n = 2 + Math.floor(r() * 3), ms: Affine[] = []; for (let i = 0; i < n; i++) { const s = 0.35 + r() * 0.45, a = (r() - 0.5) * (i ? 4.5 : 1), q = s * (0.7 + r() * 0.5) * (r() < 0.3 ? -1 : 1), b = a + (r() - 0.5) * 0.6; ms.push({ a: s * Math.cos(a), b: -q * Math.sin(b), c: s * Math.sin(a), d: q * Math.cos(b), e: (r() - 0.5) * 1.2, f: (r() - 0.2) * 1.1, p: 1 }); }
    for (const m of ms) { const s = stretch(m); if (s > 0.88) for (const k of ['a', 'b', 'c', 'd'] as const) m[k] *= 0.88 / s; } const w = weights(ms); ms.forEach((m, i) => { m.p = w[i]; }); this.start = this.pad(this.maps, n); this.goal = ms; this.n = n; this.morph = 0; this.sel = 0; const f = frameOf(ms); this.box = { x: f.x - f.w / 2, y: f.y - f.h / 2, w: f.w, h: f.h }; this.target = { x: f.x, y: f.y, h: Math.max(f.h, f.w / (W / H)) * 0.56 };
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'plant') this.load(this.params.str('plant'), true); else if (k === 'tint') this.restart(0); }
  protected onAction(k: string): void { if (k === 'chance') this.chance(); else this.load(this.params.str('plant'), true); }
  protected onReset(): void { this.rnd = dice(2024); this.load(this.params.str('plant'), false); }
  protected getState(): unknown { return { m: this.goal.length === this.maps.length && this.morph < 1 ? this.goal : this.maps, b: this.box, t: this.target }; }
  protected setState(s: any): void {
    const ok = (o: any, k: string[]) => o && k.every((q) => Number.isFinite(o[q])); if (!Array.isArray(s?.m) || s.m.length < 1 || s.m.length > MAX || !s.m.every((m: any) => ok(m, ['a', 'b', 'c', 'd', 'e', 'f', 'p']) && stretch(m) < 1.6) || !ok(s.b, ['x', 'y', 'w', 'h']) || !ok(s.t, ['x', 'y', 'h'])) return;
    this.maps = s.m.map((m: Affine) => ({ ...m })); this.goal = this.maps.map((m) => ({ ...m })); this.n = this.maps.length; this.box = { ...s.b }; this.target = { ...s.t }; this.at = { ...s.t }; this.morph = 1; this.restart(0);
  }
  protected tick(dt: number): void {
    if (this.morph < 1) { this.morph = Math.min(1, this.morph + dt * 0.8); const e = THREE.MathUtils.smootherstep(this.morph, 0, 1), from = this.pad(this.start, Math.max(this.n, this.start.length)), to = this.pad(this.goal, from.length); this.maps = from.map((f, i) => { const g = to[i], o = {} as Affine; for (const k of ['a', 'b', 'c', 'd', 'e', 'f', 'p'] as const) o[k] = f[k] + (g[k] - f[k]) * e; if (i >= this.n) o.p = f.p * (1 - e); return o; }); if (this.morph === 1) this.maps = this.goal.map((m) => ({ ...m })); this.restart(0.8); }
    for (const k of ['x', 'y', 'h'] as const) { const d = this.target[k] - this.at[k]; if (Math.abs(d) > 1e-4 * this.target.h) { this.at[k] += d * Math.min(1, dt * 4); this.restart(0.8); } else this.at[k] = this.target[k]; }
    if (this.num('wind') > 0) this.restart(0.86);
  }
  protected frame(dt: number, info: FrameInfo): void {
    const wind = this.num('wind') * 0.06 * (Math.sin(this.time * 1.3) + 0.5 * Math.sin(this.time * 2.9 + 1)), c = Math.cos(wind), s = Math.sin(wind), sumP = this.maps.reduce((a, m) => a + Math.max(0, m.p), 0) || 1; let cum = 0; const b = this.box, hx = b.x + b.w / 2, hy = b.y;
    for (let i = 0; i < MAX; i++) { const m = this.maps[Math.min(i, this.maps.length - 1)]; if (i < this.maps.length) cum += Math.max(0, m.p) / sumP; const e = applyMap(m, hx, hy); // the wind turns every copy a little about its own foot
      const A = c * m.a - s * m.c, B = c * m.b - s * m.d, C = s * m.a + c * m.c, D = s * m.b + c * m.d; this.lin[i].set(A, B, C, D); this.off[i].set(e[0] - A * hx - B * hy, e[1] - C * hx - D * hy, i >= this.maps.length - 1 ? 2 : cum, 0); }
    (this.win.value as THREE.Vector4).set(this.at.x, this.at.y, this.at.h * (W / H), this.at.h); this.dark.value = this.num('ink'); this.tint.value = this.num('tint');
    if (info.distance < 45 && (this.dots < 9e6 || this.keep.value < 1)) {
      const r = this.ctx.renderer, old = r.getRenderTarget(), mrt = r.getMRT(), auto = r.autoClear, cc = r.getClearColor(new THREE.Color() as any), ca = r.getClearAlpha(); r.setMRT(null); r.setRenderTarget(this.rt); r.autoClear = true; r.setClearColor(0, 0); this.seed.value = Math.floor(this.rnd() * 4e9); const near = info.distance < 5 ? 1 : 0.4; this.cloud.geometry.setDrawRange(0, Math.round(this.per * near)); r.render(this.scene, this.cam); r.setClearColor(cc, ca); r.autoClear = auto; r.setRenderTarget(old); r.setMRT(mrt);
      // the sum is kept as an average density: 1 = the dots spread evenly over the sheet
      const add = this.per * near, K = this.keep.value as number, before = this.dots; this.dots = before * 1 + add; this.keep.value = before / this.dots; this.total.value = (this.rt.width * this.rt.height) / this.dots; this.sum.run(this.add1); if (K < 1) this.keep.value = 1;
    }
    const f = this.num('frames'); this.frames.begin(); const paint = new THREE.Color(); this.maps.slice(0, this.n).forEach((m, i) => { const q = this.corner(m), P = (a: number, e: number) => this.put(q.c[0] + a * q.u[0] + e * q.v[0], q.c[1] + a * q.u[1] + e * q.v[1]); paint.set(INKS[i]); this.frames.color(paint, i === this.sel ? 1 : 0.7); const pts = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)]; if (f > 0.01) { this.frames.move(pts[0][0], pts[0][1], 0); for (const p of [pts[1], pts[2], pts[3], pts[0]]) this.frames.to(p[0], p[1], 0); } }); this.frames.end(); this.frames.width.value = 0.008 * f + 0.0002; this.frames.mesh.visible = f > 0.01;
    for (const p of this.pins) { const m = this.maps[p.map], on = !!m && p.map < this.n && f > 0.01 && (p.kind === 0 || p.map === this.sel); p.g.visible = on; if (!on) continue; const q = this.corner(m), a = p.kind === 1 ? q.u : p.kind === 2 ? q.v : [0, 0], [x, y] = this.put(q.c[0] + a[0], q.c[1] + a[1]); p.g.position.set(THREE.MathUtils.clamp(x, -W / 2, W / 2), CY + THREE.MathUtils.clamp(y, -H / 2, H / 2), Z); }
    this.info.draw(dt, (g, GW, GH) => {
      const u = GH / 100, m = this.maps[this.sel] ?? this.maps[0]; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `500 ${20 * u}px "PT Mono", Consolas, monospace`; g.fillStyle = INK.teal; const z = (v: number) => (v < 0 ? '−' : ' ') + Math.abs(v).toFixed(2); g.fillText(`f${'₁₂₃₄₅₆'[this.sel]}: x = ${z(m.a)}x ${z(m.b)}y ${z(m.e)}`, 14 * u, 28 * u); g.fillText(`    y = ${z(m.c)}x ${z(m.d)}y ${z(m.f)}`, 14 * u, 70 * u);
      g.textAlign = 'right'; g.font = `700 ${22 * u}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.amber; g.fillText(`${big(this.dots, 2)} ${t(L('точек', 'dots'))}`, GW - 14 * u, 28 * u); const D = moran(this.maps.slice(0, this.n).map((q) => Math.min(0.97, Math.sqrt(Math.abs(q.a * q.d - q.b * q.c))))); g.fillStyle = INK.text; g.fillText(`${t(L('размерность около', 'dimension about'))} ${Math.min(2, D).toFixed(2)}`, GW - 14 * u, 70 * u);
    }, info.distance < 6);
  }
  protected onDispose(): void { this.rt.dispose(); this.sum.dispose(); this.cloud.geometry.dispose(); (this.cloud.material as THREE.Material).dispose(); this.frames.dispose(); this.info.dispose(); }
}
