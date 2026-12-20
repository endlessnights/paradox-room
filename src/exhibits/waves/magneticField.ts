import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import { fieldLine, poleField } from '../../science/poles';
import type { ModelKit } from '../../geometry/kit';

const { attribute, uniformArray, uniform, varying, vec3, vec2, float, int, hash, instanceIndex, positionLocal, normalLocal, normalize, transformNormalToView, sin, cos, Loop, Fn, If, mix, smoothstep, length, abs, sqrt } = TSL;
/** Half size of the tray, its height, number of poles, half length and section of a bar, coil radius and half length, needles in a row and rows. */
const HX = 0.78, HZ = 0.46, Y = 0.93, POLES = 18, BAR = 0.12, BW = 0.034, CR = 0.075, CL = 0.1, NX = 19, NZ = 11;
interface Magnet { g: THREE.Group; x: number; z: number; a: number; home: [number, number, number] }

/** Iron filings, compass needles and glowing lines around magnets that the visitor moves. */
export class MagneticField extends Experiment {
  private poles = Array.from({ length: POLES }, () => new THREE.Vector4()); private uP = uniformArray(this.poles); private flat = new Float64Array(POLES * 4); private coilU = uniform(new THREE.Vector4()); private coilB = uniform(0); private earth = uniform(0); private shake = uniform(0);
  private mags: Magnet[] = []; private filings!: THREE.Mesh; private needles!: THREE.Mesh; private nA!: THREE.InstancedBufferAttribute; private ang = new Float32Array(NX * NZ); private om = new Float32Array(NX * NZ); private lines = new Lines(5200, { width: 0.0024, bright: 0.55 }); private dirty = true; private wait = 0; private buf = new Float32Array(3 * 130); private f = new Float64Array(3); private big!: THREE.Group; private bigPos = new THREE.Vector2(0.5, 0.3); private bigA = 0; private bigW = 0; private now = 1;

  constructor() {
    super({
      id: 'magnetic-field', wing: 'waves', title: L('Железный узор', 'The iron pattern'), category: 'simplified', size: { w: 1.9, d: 1.15, h: 1.5 }, spot: 1, console: { x: 1.2, z: 0.95, rot: -0.42 }, view: { x: 0, z: 1.2, look: 0.95 },
      card: {
        summary: L('Магнит действует на расстоянии, но пространство вокруг него не пустое: там есть поле. Железные опилки становятся крошечными магнитами и выстраиваются вдоль него, как трава под ветром.', 'A magnet acts at a distance, but the space around it is not empty: there is a field. Iron filings become tiny magnets and line up along it like grass in the wind.'),
        change: L('Двигайте магниты и катушку, вращайте их колёсиком. Меняйте ток, включите переменный. Смените опилки на стрелки, поднимите линии в воздух.', 'Move the magnets and the coil, turn them with the wheel. Change the current or make it alternate. Swap the filings for needles, raise the lines into the air.'),
        observe: L('Сведите одинаковые полюса: линии расступаются, между ними появляется пустая точка. Катушка с током снаружи неотличима от магнита, а внутри неё поле ровное. Стрелки качаются, прежде чем успокоиться.', 'Bring like poles together: the lines give way and an empty point appears between them. From outside, the coil with current cannot be told from a magnet, and inside it the field is even. The needles swing before they settle.'),
        math: L('∇·B = 0: линии не имеют концов\nB полюса: q·r / r³ (модель зарядов)\nСоленоид внутри: B = μ₀·n·I\nСтрелка: J·φ″ = −m·B·sin φ − γ·φ′', '∇·B = 0: lines have no ends\nB of a pole: q·r / r³ (charge model)\nInside a solenoid: B = μ₀·n·I\nNeedle: J·φ″ = −m·B·sin φ − γ·φ′'),
        limits: L('Магнит заменён полюсами на торцах: снаружи это верно, у самых углов приблизительно. Опилки поворачиваются сразу и не сползаются в цепочки, а железо не меняет поле.', 'Each magnet is replaced by poles on its ends: right outside, approximate close to the corners. The filings turn at once and do not creep into chains, and the iron does not change the field.'),
      },
      params: {
        show: { type: 'enum', label: L('На столе', 'On the tray'), default: 'filings', options: [{ value: 'filings', label: L('опилки', 'filings') }, { value: 'needles', label: L('стрелки', 'needles') }] },
        lines: { type: 'bool', label: L('Линии в 3D', 'Lines in 3D'), default: true },
        current: { type: 'number', label: L('Ток катушки', 'Coil current'), min: -5, max: 5, default: 3, unit: 'A', digits: 1 },
        ac: { type: 'bool', label: L('Переменный', 'Alternating'), default: false },
        power: { type: 'number', label: L('Сила магнитов', 'Magnets'), min: 0, max: 2, default: 1, digits: 2 },
        earth: { type: 'bool', label: L('Поле Земли', 'Earth field'), default: false },
        tap: { type: 'action', label: L('Постучать', 'Tap the tray') },
        flip: { type: 'action', label: L('Перевернуть', 'Flip a magnet') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.tray(k); this.addKit(k); this.grains(); this.compasses(); this.add(this.lines.mesh); this.magnets(); this.defer(() => this.lines.dispose()); this.sync();
    for (let i = 0; i < 200; i++) this.turn(1 / 60);
  }
  private tray(k: ModelKit): void {
    k.table(1.74, Y - 0.035, 1.08, [0, 0, 0], { top: 'walnutGloss', legs: 'brass' }); k.box(this.ctx.lib.solid(0x8e897b, 0.75), HX * 2, 0.012, HZ * 2, [0, Y - 0.007, 0], { bevel: 0.001 }); for (const s of [-1, 1]) { k.box('brass', HX * 2 + 0.05, 0.034, 0.024, [0, Y - 0.018, s * (HZ + 0.012)], { bevel: 0.005 }); k.box('brass', 0.024, 0.034, HZ * 2, [s * (HX + 0.012), Y - 0.018, 0], { bevel: 0.005 }); }
    k.label(L('N КРАСНЫЙ   S СИНИЙ', 'N RED   S BLUE'), [0, Y - 0.018, HZ + 0.0245], 0.014, { font: 'serif', weight: 700, color: '#2b1c0c' });
  }
  /** Field in the plane of the tray for shaders; p = (x, z). Includes the even field inside the coil. */
  private field(p: N): N {
    return Fn(() => { const b = vec3(0).toVar(); Loop({ start: int(0), end: int(POLES), type: 'int', condition: '<' }, ({ i }: any) => { const q = this.uP.element(i), d = vec3(p.x, 0, p.y).sub(q.xyz), r2 = d.dot(d).add(0.00008); b.addAssign(d.mul(q.w).div(r2.mul(sqrt(r2)))); }); const c = this.coilU, e = p.sub(c.xy), u = e.x.mul(c.z).add(e.y.mul(c.w)), v = e.y.mul(c.z).sub(e.x.mul(c.w)); If(abs(u).lessThan(CL).and(abs(v).lessThan(CR)), () => { b.addAssign(vec3(c.z, 0, c.w).mul(this.coilB)); }); b.z.subAssign(this.earth); return b; })();
  }
  private grains(): void {
    const n = Math.round(27000 * Math.min(1.3, this.ctx.quality.simScale)), g = new THREE.InstancedBufferGeometry(), s = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); g.setAttribute('position', s.attributes.position); g.setAttribute('normal', s.attributes.normal); g.setIndex(s.index); const a = new Float32Array(n * 4), nx = Math.ceil(Math.sqrt((n * HX) / HZ)), nz = Math.ceil(n / nx); for (let i = 0; i < n; i++) { const u = (i % nx) + Math.random() * 1.6 - 0.3, v = Math.floor(i / nx) + Math.random() * 1.6 - 0.3; a[i * 4] = THREE.MathUtils.clamp((u / nx) * 2 - 1, -1, 1) * (HX - 0.006); a[i * 4 + 1] = THREE.MathUtils.clamp((v / nz) * 2 - 1, -1, 1) * (HZ - 0.006); a[i * 4 + 2] = Math.random() * Math.PI; a[i * 4 + 3] = Math.random(); }
    g.setAttribute('gA', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.7 }), A = attribute('gA', 'vec4'), jit = sin(this.shake.mul(90).add(A.w.mul(40))).mul(this.shake).mul(0.004), at = A.xy.add(vec2(jit, jit.negate())), b = this.field(at).toVar(), h = vec2(b.x, b.z), s1 = length(h), k = smoothstep(0.04, 0.9, s1), rnd = vec2(cos(A.z), sin(A.z)), al = h.div(s1.max(1e-4)), dir = normalize(mix(rnd, al.mul(al.dot(rnd).sign()), k.mul(0.97)).add(vec2(1e-4, 0))).toVar(), len = mix(float(0.005), float(0.0155), smoothstep(0.1, 7, s1)).mul(A.w.mul(0.5).add(0.75)), up = b.y.div(s1.add(abs(b.y)).add(0.5)).mul(0.5).mul(k), th = float(0.0016).mul(A.w.mul(0.6).add(0.8));
    let row: N = float(0); for (let j = -3; j <= 3; j++) row = row.add(TSL.mx_noise_float(vec3(at.add(dir.mul(j * 0.0085)).mul(170), 3.3)).div(7)); const chain = mix(float(0.85), smoothstep(-0.06, 0.16, row).mul(1.25), k.mul(0.92)); const turn = (v: N) => vec3(dir.x.mul(v.x).sub(dir.y.mul(v.z)), v.y, dir.y.mul(v.x).add(dir.x.mul(v.z))), q = positionLocal.mul(vec3(len.mul(chain), th, th.mul(chain))); m.positionNode = turn(q).add(vec3(at.x, float(Y).add(0.001).add(abs(up).mul(q.x.add(len.mul(0.5))).mul(0.8)).add(A.w.mul(0.0012)), at.y)); m.normalNode = normalize(varying(transformNormalToView(turn(normalLocal)))); m.colorNode = vec3(0.045).mul(varying(hash(instanceIndex)).add(0.6)); m.name = 'filings'; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; this.filings = o; this.add(o);
  }
  private needleGeo(len: number): THREE.BufferGeometry { const w = len * 0.17, h = len * 0.07, p = [[len / 2, 0, 0], [0, h, 0], [0, 0, w / 2], [0, 0, -w / 2], [-len / 2, 0, 0]], t = [[0, 1, 2], [0, 3, 1], [4, 2, 1], [4, 1, 3]], pos: number[] = []; for (const q of t) for (const i of q) pos.push(...p[i]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
  private needleMaterial(len: number, inst: boolean): THREE.MeshPhysicalNodeMaterial {
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, metalness: 0.35, clearcoat: 0.7, side: THREE.DoubleSide }); m.colorNode = mix(vec3(0.03, 0.1, 0.42), vec3(0.62, 0.03, 0.02), smoothstep(-0.0002, 0.0002, varying(attribute('position', 'vec3').x))); if (inst) { const A = attribute('nA', 'vec4'), c = A.z, s = A.w, t = (v: N) => vec3(c.mul(v.x).sub(s.mul(v.z)), v.y, s.mul(v.x).add(c.mul(v.z))); m.positionNode = t(positionLocal).add(vec3(A.x, Y + 0.012, A.y)); m.normalNode = normalize(varying(transformNormalToView(t(normalLocal)))); m.clearcoatNormalNode = m.normalNode; } return m;
  }
  private compasses(): void {
    const L0 = 0.07, src = this.needleGeo(L0), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); this.nA = new THREE.InstancedBufferAttribute(new Float32Array(NX * NZ * 4), 4); this.nA.setUsage(THREE.DynamicDrawUsage); g.setAttribute('nA', this.nA); g.instanceCount = NX * NZ; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const o = (j * NX + i) * 4, A = this.nA.array as Float32Array; A[o] = ((i + 0.5) / NX - 0.5) * 2 * (HX - 0.01); A[o + 1] = ((j + 0.5) / NZ - 0.5) * 2 * (HZ - 0.01); this.ang[j * NX + i] = Math.random() * 6.28; }
    this.needles = new THREE.Mesh(g, this.needleMaterial(L0, true)); this.needles.frustumCulled = false; this.needles.castShadow = true; this.needles.visible = false; this.add(this.needles);
    const k = this.kit(); k.lathe('brass', [[0, 0], [0.06, 0], [0.062, 0.004], [0.062, 0.02], [0.057, 0.022], [0.055, 0.006], [0, 0.006]], [0, 0, 0], { seg: 48 }); k.cyl('ivory', 0.0545, 0.001, [0, 0.0068, 0], { seg: 40 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 6 ? 0.049 : 0.046; k.box('black', i % 6 ? 0.006 : 0.011, 0.0005, 0.0012, [Math.cos(a) * r, 0.0076, Math.sin(a) * r], { r: [0, -a, 0], bevel: 0 }); } k.cyl('brass', 0.0025, 0.012, [0, 0.012, 0], { seg: 10 }); this.big = k.build('compass'); const n = new THREE.Mesh(this.needleGeo(0.088), this.needleMaterial(0.088, false)); n.position.y = 0.016; n.name = 'needle'; this.big.add(n); this.add(this.big); this.handle(this.big, 'xz', 0.065, L('компас', 'compass'), (p) => { this.bigPos.set(THREE.MathUtils.clamp(p.x, -HX + 0.07, HX - 0.07), THREE.MathUtils.clamp(p.z, -HZ + 0.07, HZ - 0.07)); });
  }
  private magnets(): void {
    const home: [number, number, number][] = [[-0.42, -0.1, 0.25], [0.44, -0.14, 2.75], [0.02, 0.2, 0]];
    for (let i = 0; i < 3; i++) {
      const k = this.kit(); if (i < 2) { k.box('enamelRed', BAR, 0.036, BW * 2, [BAR / 2, 0.018, 0], { bevel: 0.003 }); k.box('enamelBlue', BAR, 0.036, BW * 2, [-BAR / 2, 0.018, 0], { bevel: 0.003 }); k.box('brass', 0.005, 0.0375, BW * 2 + 0.002, [0, 0.018, 0], { bevel: 0.0005 }); k.label('N', [BAR * 0.62, 0.0365, 0], 0.036, { r: [-Math.PI / 2, 0, 0], weight: 700, color: '#f6ecd4' }); k.label('S', [-BAR * 0.62, 0.0365, 0], 0.036, { r: [-Math.PI / 2, 0, 0], weight: 700, color: '#f6ecd4' }); }
      else { const pts: [number, number, number][] = [], T = 9; for (let j = 0; j <= T * 24; j++) { const a = (j / 24) * Math.PI * 2; pts.push([-CL + (j / (T * 24)) * 2 * CL, 0.004 + Math.sin(a) * CR, Math.cos(a) * CR]); } k.tube('copper', pts, 0.0052, { smooth: T * 30, sides: 8 }); for (const s of [-1, 1]) { k.cyl('brass', 0.011, 0.03, [s * (CL + 0.02), 0.015, CR + 0.004], { seg: 18 }); k.sphere('brass', 0.011, [s * (CL + 0.02), 0.034, CR + 0.004], 14); } }
      const g = k.build('magnet'), m: Magnet = { g, x: home[i][0], z: home[i][1], a: home[i][2], home: home[i] }; this.mags.push(m); g.position.y = Y; this.add(g); const spin = (d: number) => { m.a += d; this.dirty = true; };
      this.handle(g, 'xz', i < 2 ? 0.1 : 0.095, i < 2 ? L('магнит: тянуть, колёсико вращает', 'magnet: drag it, the wheel turns it') : L('катушка: тянуть, колёсико вращает', 'coil: drag it, the wheel turns it'), (p) => { m.x = THREE.MathUtils.clamp(p.x, -HX + 0.1, HX - 0.1); m.z = THREE.MathUtils.clamp(p.z, -HZ + 0.07, HZ - 0.07); this.dirty = true; }, { onWheel: (s, f) => spin(s * (f ? 0.03 : 0.14)) });
    }
  }

  // ------------------------------------------------------------ physics
  /** Writes the poles: three on every end face. Strengths make the field about 10 units a hand's breadth from a magnet. */
  private sync(): void {
    const pw = this.num('power') * 0.075, cur = this.num('current') * this.now * 0.011; let o = 0; this.mags.forEach((m, i) => { const c = Math.cos(m.a), s = Math.sin(m.a), q = i < 2 ? pw : cur, l = i < 2 ? BAR - 0.006 : CL, w = i < 2 ? BW * 0.68 : CR * 0.62, y = Y + (i < 2 ? 0.018 : 0.004); m.g.position.set(m.x, Y, m.z); m.g.rotation.y = -m.a; for (const e of [1, -1]) for (const t of [-1, 0, 1]) { const u = l * e, v = w * t; this.poles[o++].set(m.x + u * c - v * s, y, m.z + u * s + v * c, (q * e) / 3); } });
    this.poles.forEach((p, i) => { this.flat[i * 4] = p.x; this.flat[i * 4 + 1] = p.y - Y; this.flat[i * 4 + 2] = p.z; this.flat[i * 4 + 3] = p.w; }); for (const p of this.poles) p.y -= Y; const m = this.mags[2]; (this.coilU.value as THREE.Vector4).set(m.x, m.z, Math.cos(m.a), Math.sin(m.a)); this.coilB.value = (4 * cur) / (CR * CR); this.earth.value = this.params.bool('earth') ? 2.2 : 0;
  }
  private at(x: number, z: number): Float64Array { const f = poleField(this.flat, POLES, x, 0.012, z, this.f, 0.00008), m = this.mags[2], c = Math.cos(m.a), s = Math.sin(m.a), dx = x - m.x, dz = z - m.z; if (Math.abs(dx * c + dz * s) < CL && Math.abs(dz * c - dx * s) < CR) { f[0] += c * (this.coilB.value as number); f[2] += s * (this.coilB.value as number); } f[2] -= this.earth.value as number; return f; }
  /** Needles are small magnets with inertia and a little friction. */
  private turn(dt: number): void {
    const A = this.nA.array as Float32Array, h = dt / 2, show = this.params.str('show') === 'needles'; for (let k = 0; k < 2; k++) { if (show) for (let i = 0; i < NX * NZ; i++) { const f = this.at(A[i * 4], A[i * 4 + 1]), a = this.ang[i], b = Math.min(60, Math.hypot(f[0], f[2])), t = Math.atan2(f[2], f[0]); this.om[i] += h * (9 * (b + 0.15) * Math.sin(t - a) - 2.6 * this.om[i]); this.ang[i] = a + h * this.om[i]; } const f = this.at(this.bigPos.x, this.bigPos.y), b = Math.min(40, Math.hypot(f[0], f[2])); this.bigW += h * (7 * (b + 0.1) * Math.sin(Math.atan2(f[2], f[0]) - this.bigA) - 2.2 * this.bigW); this.bigA += h * this.bigW; }
    for (let i = 0; i < NX * NZ; i++) { A[i * 4 + 2] = Math.cos(this.ang[i]); A[i * 4 + 3] = Math.sin(this.ang[i]); }
  }
  /** Lines leave every north face in a fan and rise above the tray. */
  private trace(): void {
    const G = this.lines.begin(), b = this.buf, box = (x: number, y: number, z: number) => Math.abs(x) < HX + 0.06 && Math.abs(z) < HZ + 0.06 && y > -0.004 && y < 0.62; if (this.params.bool('lines')) this.mags.forEach((m, i) => { const s = i < 2 ? this.num('power') : this.num('current') * this.now; if (Math.abs(s) < 0.05) return; const e = s > 0 ? 1 : -1, l = (i < 2 ? BAR + 0.004 : CL + 0.006) * e, r = i < 2 ? 0.02 : CR * 0.55, c = Math.cos(m.a), n = Math.sin(m.a), col = new THREE.Color(i < 2 ? 0xffb35c : 0x6fd0ff);
      for (let q = 0; q < 13; q++) { const a = (q / 12) * Math.PI, v = Math.cos(a) * r, y = 0.008 + Math.sin(a) * r * 0.9, x = m.x + l * c - v * n, z = m.z + l * n + v * c, cnt = fieldLine(this.flat, POLES, x, y, z, 1, 0.014, 125, 0.026, box, b); for (let j = 0; j < cnt; j++) { const w = Math.min(1, j / 5) * (0.55 + 0.45 * Math.cos((j / 125) * 2.2)); G.color(col, 0.9 * w); if (j) G.to(b[j * 3], Y + b[j * 3 + 1], b[j * 3 + 2], j / 125); else G.move(b[0], Y + b[1], b[2], 0); } } }); G.end();
  }
  protected onParam(): void { this.dirty = true; }
  protected onAction(key: string): void { if (key === 'tap') { this.shake.value = 1; for (let i = 0; i < this.om.length; i++) this.om[i] += (Math.random() - 0.5) * 30; this.ctx.audio.blip(this.big.getWorldPosition(new THREE.Vector3()), { freq: 180, dur: 0.06, gain: 0.12, noise: true }); } else { this.mags[0].a += Math.PI; this.dirty = true; } }
  protected onReset(): void { for (const m of this.mags) [m.x, m.z, m.a] = m.home; this.bigPos.set(0.5, 0.3); this.dirty = true; }
  protected getState(): unknown { return [...this.mags.flatMap((m) => [m.x, m.z, m.a]), this.bigPos.x, this.bigPos.y].map((v) => +v.toFixed(3)); }
  protected setState(v: any): void { if (!Array.isArray(v) || v.length !== 11 || !v.every(Number.isFinite)) return; this.mags.forEach((m, i) => { m.x = THREE.MathUtils.clamp(v[i * 3], -HX, HX); m.z = THREE.MathUtils.clamp(v[i * 3 + 1], -HZ, HZ); m.a = v[i * 3 + 2]; }); this.bigPos.set(THREE.MathUtils.clamp(v[9], -HX, HX), THREE.MathUtils.clamp(v[10], -HZ, HZ)); this.dirty = true; }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; const ac = this.params.bool('ac'); this.now = ac ? Math.cos(this.time * 2.2) : 1; if (ac) this.dirty = true; this.wait -= dt; if (this.dirty) { this.sync(); if (this.wait <= 0) { this.trace(); this.wait = 0.033; this.dirty = false; } } this.turn(Math.min(dt, 1 / 30)); this.shake.value *= Math.exp(-7 * dt);
  }
  protected frame(_dt: number, i: FrameInfo): void { const n = this.params.str('show') === 'needles'; this.filings.visible = !n; this.needles.visible = n; if (n && i.distance < 12) this.nA.needsUpdate = true; this.big.position.set(this.bigPos.x, Y, this.bigPos.y); this.big.getObjectByName('needle')!.rotation.y = -this.bigA; }
}
