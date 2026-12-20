import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { rampTSL } from '../../visual/color';
import { solidGlass } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec2, vec3, vec4, float, length, max, abs, smoothstep, select, fwidth, mix, fract } = TSL;
const W = 1.74, D = 1.16, TY = 0.9, TILT = 0.12, C2 = 0.25, RATE = 110, LH = 0.27, LT = 0.17, LR = (LH * LH + (LT * LT) / 4) / LT, GR = 0.27, POST = 0.06, MH = 0.27, MF = 0.24;
type Piece = 'lens' | 'concave' | 'prism' | 'slab' | 'disc' | 'luneburg' | 'none';
const PIECES: Piece[] = ['none', 'lens', 'concave', 'prism', 'slab', 'disc', 'luneburg'], BARRIER = ['none', 'one', 'two', 'many'], SLITS = [0, 1, 2, 5], BLOCKS = ['none', 'post', 'mirror'];

/** Waves on a glowing table: the wave equation with a different speed inside every piece of glass. */
export class WaveTable extends Experiment {
  private top = new THREE.Group(); private field!: Field2D; private stepPass!: Pass; private clearPass!: Pass; private due = 0; private phase = 0; private env = 0;
  private u = { piece: uniform(1), at: uniform(new THREE.Vector4(-0.3, 0, 1, 0)), n: uniform(1.6), wall: uniform(new THREE.Vector4(0, 0.2, 0.07, 0.2)), block: uniform(new THREE.Vector4(0, 0, 1, 0)), kind: uniform(0), src: uniform(new THREE.Vector3(-0.74, 0, 0)), drive: uniform(0), view: uniform(0) };
  private glass = new THREE.Group(); private shapes: Record<string, THREE.Object3D> = {}; private wall = new THREE.Group(); private bars: THREE.Mesh[] = []; private block = new THREE.Group(); private blocks: THREE.Object3D[] = []; private source = new THREE.Group(); private paddle!: THREE.Object3D; private dipper!: THREE.Object3D; private touches: { enabled?: boolean }[] = [];

  constructor() {
    super({
      id: 'wave-optics', wing: 'optics', title: L('Стол волновой оптики', 'The wave table'), category: 'exact', size: { w: 2.0, d: 1.4, h: 1.2 }, spot: 0.12, console: { x: 1.3, z: 0.98, rot: -0.4 }, view: { x: 0, z: 1.3, look: 0.8 }, sound: { kind: 'water', gain: 0.1, pitch: 0.7 },
      card: {
        summary: L('Линза не знает законов геометрии. Она просто задерживает середину волны сильнее, чем края, и волна сама сходится в точку.', 'A lens knows nothing of geometry. It merely holds back the middle of a wave more than its edges, and the wave folds itself into a point.'),
        change: L('Двигайте стекло, преграду и столбик прямо по столу, колёсиком поворачивайте. Меняйте показатель преломления, длину волны и форму стекла.', 'Drag the glass, the barrier and the post across the table, turn them with the wheel. Change the refractive index, the wavelength and the shape of the glass.'),
        observe: L('Внутри стекла гребни идут теснее: волна там медленнее, а частота та же. Узкая щель превращает плоскую волну в круговую, две щели рисуют веер полос. Светящаяся рейка справа показывает среднюю яркость.', 'Inside glass the crests crowd together: the wave is slower there, its frequency the same. A narrow slit turns a flat wave into a round one, two slits draw a fan of stripes. The glowing bar on the right shows the average brightness.'),
        math: L('∂²u/∂t² = (c/n)²·(∂²u/∂x² + ∂²u/∂y²)\nВ стекле: λ′ = λ/n, v = c/n\nЛинза: 1/f = (n − 1)·(1/R₁ + 1/R₂)\nДве щели: d·sin θ = mλ\nЛинза Люнеберга: n = √(2 − r²/R²)', '∂²u/∂t² = (c/n)²·(∂²u/∂x² + ∂²u/∂y²)\nIn glass: λ′ = λ/n, v = c/n\nLens: 1/f = (n − 1)·(1/R₁ + 1/R₂)\nTwo slits: d·sin θ = mλ\nLuneburg lens: n = √(2 − r²/R²)'),
        limits: L('Настоящее волновое уравнение на сетке, но в двух измерениях и без поляризации. Длина волны здесь несколько сантиметров: световая в сто тысяч раз короче. Края стола и передняя сторона преграды поглощают волны.', 'The true wave equation on a grid, but in two dimensions and without polarisation. The wavelength is a few centimetres here: that of light is a hundred thousand times shorter. The table edges and the front of the barrier absorb waves.'),
      },
      params: {
        piece: { type: 'enum', label: L('Стекло', 'Glass'), default: 'lens', options: [{ value: 'lens', label: L('линза', 'lens') }, { value: 'concave', label: L('вогнутая', 'concave') }, { value: 'prism', label: L('призма', 'prism') }, { value: 'slab', label: L('пластина', 'slab') }, { value: 'disc', label: L('диск', 'disc') }, { value: 'luneburg', label: L('Люнеберг', 'Luneburg') }, { value: 'none', label: L('нет', 'none') }] },
        n: { type: 'number', label: L('Показатель n', 'Index n'), min: 1, max: 2.5, default: 1.6, digits: 2 },
        lambda: { type: 'number', label: L('Длина волны', 'Wavelength'), min: 4.5, max: 16, default: 6.5, unit: L('см', 'cm'), digits: 1 },
        wall: { type: 'enum', label: L('Преграда', 'Barrier'), default: 'none', options: [{ value: 'none', label: L('нет', 'none') }, { value: 'one', label: L('щель', 'one slit') }, { value: 'two', label: L('две щели', 'two slits') }, { value: 'many', label: L('пять щелей', 'five slits') }] },
        slit: { type: 'number', label: L('Ширина щели', 'Slit width'), min: 2, max: 40, default: 6, unit: L('см', 'cm'), digits: 0 },
        gap: { type: 'number', label: L('Шаг щелей', 'Slit spacing'), min: 8, max: 45, default: 20, unit: L('см', 'cm'), digits: 0 },
        block: { type: 'enum', label: L('Металл', 'Metal'), default: 'none', options: [{ value: 'none', label: L('нет', 'none') }, { value: 'post', label: L('столбик', 'post') }, { value: 'mirror', label: L('зеркало', 'mirror') }] },
        point: { type: 'bool', label: L('Точечный', 'Point source'), default: false },
        view: { type: 'enum', label: L('Показать', 'Show'), default: 'waves', options: [{ value: 'waves', label: L('волны', 'waves') }, { value: 'light', label: L('яркость', 'brightness') }, { value: 'both', label: L('вместе', 'both') }] },
      },
    });
  }

  // ------------------------------------------------------------ simulation
  private local(p: N, at: N): N { const q = p.sub(at.xy).toVar(); return vec2(q.x.mul(at.z).sub(q.y.mul(at.w)), q.x.mul(at.w).add(q.y.mul(at.z))); }
  /** Signed distance to the chosen piece of glass in metres, negative inside. */
  private sdf(p: N): N {
    const k = this.u.piece, a = LR - LT / 2, lens = max(length(p.add(vec2(a, 0))), length(p.sub(vec2(a, 0)))).sub(LR), c = LR + 0.02, conc = max(max(abs(p.x).sub(0.12), abs(p.y).sub(LH)), float(LR).sub(length(vec2(abs(p.x).sub(c), p.y)))), tri = max(abs(p.x).mul(0.8660254).sub(p.y.mul(0.5)), p.y).sub(0.135), slab = max(abs(p.x).sub(0.13), abs(p.y).sub(0.3)), disc = length(p).sub(0.17), lun = length(p).sub(GR);
    return select(k.lessThan(0.5), float(1), select(k.lessThan(1.5), lens, select(k.lessThan(2.5), conc, select(k.lessThan(3.5), tri, select(k.lessThan(4.5), slab, select(k.lessThan(5.5), disc, lun))))));
  }
  private rule(s: CellAccess, cell: number): N {
    const U = this.u, p = vec2(s.uv.x.sub(0.5).mul(W), float(0.5).sub(s.uv.y).mul(D)).toVar(), me = s.at(0, 0).toVar(), q = this.local(p, U.at).toVar(), d = this.sdf(q).toVar();
    const n2 = mix(float(1), select(U.piece.greaterThan(5.5), float(2).sub(q.dot(q).div(GR * GR)).max(1), U.n.mul(U.n)), smoothstep(cell * 0.75, -cell * 0.75, d));
    const lap = s.at(1, 0).x.add(s.at(-1, 0).x).add(s.at(0, 1).x).add(s.at(0, -1).x).mul(4).add(s.at(1, 1).x).add(s.at(-1, 1).x).add(s.at(1, -1).x).add(s.at(-1, -1).x).sub(me.x.mul(20)).div(6);
    // absorbing rim, and an absorbing coat on the source side of the barrier
    const e = max(abs(p.x).sub(W / 2 - 0.13), abs(p.y).sub(D / 2 - 0.13)).div(0.13).clamp(0, 1), N0 = U.wall.x, y = p.y.add(N0.sub(1).mul(0.5).mul(U.wall.w)).toVar(), near = y.sub(y.div(U.wall.w).round().clamp(0, N0.sub(1).max(0)).mul(U.wall.w)), solid = select(N0.greaterThan(0.5).and(abs(near).greaterThan(U.wall.z.mul(0.5))), float(1), float(0)).toVar(), dx = p.x.sub(U.wall.y).toVar();
    const coat = solid.mul(smoothstep(-0.07, -0.005, dx)).mul(select(dx.lessThan(0.01), float(1), float(0))).mul(0.22), sg = e.mul(e).mul(0.14).add(coat).add(0.00012).toVar();
    const drive = select(U.src.z.lessThan(0.5), select(abs(p.x.sub(U.src.x)).lessThan(cell / 2), smoothstep(D / 2 - 0.1, D / 2 - 0.2, abs(p.y)), float(0)), TSL.exp(p.sub(U.src.xy).dot(p.sub(U.src.xy)).div(-cell * cell * 2.4)).mul(1.5)).mul(U.drive);
    const free = me.x.mul(2).sub(me.y.mul(sg.oneMinus())).add(lap.mul(C2).div(n2)).add(drive).div(sg.add(1)).toVar();
    const m = this.local(p, U.block), metal = select(U.kind.lessThan(0.5), float(1), select(U.kind.lessThan(1.5), length(m).sub(POST), max(abs(m.x.add(m.y.mul(m.y).div(4 * MF))).sub(0.011), abs(m.y).sub(MH)))), bar = solid.mul(select(abs(dx).lessThan(cell * 1.6), float(1), float(0)));
    const next = free.mul(select(metal.lessThan(0).or(bar.greaterThan(0.5)), float(0), float(1))).toVar();
    return vec4(next.clamp(-6, 6), me.x, me.z.add(next.mul(next).sub(me.z).mul(0.012)), 1);
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    const q = this.ctx.quality.simScale, w = Math.round((q < 0.75 ? 288 : q > 1.3 ? 512 : 384) / 2) * 2, h = Math.round((w * D) / W / 2) * 2; this.field = new Field2D(this.ctx.renderer, w, h); this.defer(() => this.field.dispose()); this.stepPass = this.field.pass((s) => this.rule(s, W / w)); this.clearPass = this.field.pass(() => vec4(0)); this.field.run(this.clearPass, 2);
    this.top.position.set(0, TY, 0); this.top.rotation.x = TILT; this.add(this.top); const k = this.kit(); this.frameOf(k); this.addKit(k);
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x05070a, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 }), p = uv(), s = this.field.sample(p), v = this.u.view, g = p.mul(vec2(W, D)).div(0.1), line = abs(fract(g.sub(0.5)).sub(0.5)), grid = smoothstep(0.02, 0, line.x.min(line.y)).mul(0.012);
    const waves = rampTSL('signed', s.x.mul(0.33).add(0.5)), lum = s.z.mul(2), light = rampTSL('ember', lum.div(lum.add(1.1)).mul(1.05)), amp = lum.max(0.0001).sqrt(), both = light.mul(s.x.div(amp).mul(0.42).add(0.6).clamp(0.05, 1.2));
    m.emissiveNode = select(v.lessThan(0.5), waves, select(v.lessThan(1.5), light, both)).mul(0.95).add(vec3(0.3, 0.6, 0.8).mul(grid)).mul(GLOW); m.name = 'wave-glass';
    const t = new THREE.Mesh(new THREE.PlaneGeometry(W, D), m); t.rotation.x = -Math.PI / 2; t.position.y = 0.002; t.receiveShadow = true; this.top.add(t);
    // detector: average brightness along the right edge drawn as a glowing graph
    const r = new THREE.MeshStandardNodeMaterial({ color: 0x050505, roughness: 0.5 }), I = this.field.sample(vec2(0.905, p.x.mul(0.94).add(0.03))).z.mul(2), hgt = I.div(I.add(0.4)).mul(1.02), f = fwidth(p.y).max(0.004), seg = smoothstep(0.1, 0.22, fract(p.y.mul(16))).mul(smoothstep(0.08, 0.2, fract(p.x.mul(80))));
    r.emissiveNode = mix(vec3(0.012, 0.016, 0.018), rampTSL('ember', p.y.mul(0.5).add(0.42)), smoothstep(hgt.add(f), hgt.sub(f), p.y)).mul(seg.mul(0.85).add(0.15)).mul(GLOW); r.name = 'detector';
    const b = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.07, 0.2), r); b.position.set(W / 2 + 0.018, 0.125, 0); b.rotation.set(0, -Math.PI / 2, 0); this.top.add(b);
    this.pieces(); this.apply();
  }
  private frameOf(k: ModelKit): void {
    const t = k.at(0, TY, 0, TILT, 0, 0), b = 0.07, w = W / 2 + b / 2, d = D / 2 + b / 2; t.box('steelDark', W + 0.04, 0.03, D + 0.04, [0, -0.035, 0]); for (const s of [-1, 1]) { t.box('walnutGloss', W + 2 * b, 0.075, b, [0, -0.02, s * d], { bevel: 0.012, grain: 'x' }); t.box('walnutGloss', b, 0.075, D, [s * w, -0.02, 0], { bevel: 0.012, grain: 'z' }); t.box('brass', W + 0.012, 0.004, 0.007, [0, 0.0185, s * (D / 2 + 0.003)], { bevel: 0.001 }); t.box('brass', 0.007, 0.004, D + 0.012, [s * (W / 2 + 0.003), 0.0185, 0], { bevel: 0.001 }); for (const z of [-1, 1]) t.box('brass', 0.1, 0.08, 0.1, [s * (w - 0.012), -0.02, z * (d - 0.012)], { bevel: 0.008 }); }
    t.box('enamelBlack', 0.03, 0.22, D - 0.04, [W / 2 + 0.036, 0.125, 0], { bevel: 0.006 }); t.box('brass', 0.034, 0.012, D - 0.03, [W / 2 + 0.036, 0.238, 0], { bevel: 0.003 });
    for (let i = 0; i <= 16; i++) t.box('ivory', 0.0016, 0.0008, i % 5 ? 0.012 : 0.022, [-0.8 + i * 0.1, 0.0182, d - 0.012], { bevel: 0 });
    t.label(L('МЕДЛЕННЕЕ ЗНАЧИТ ПРЕЛОМЛЁННЕЕ', 'SLOWER MEANS BENT'), [0, -0.02, d + b / 2 + 0.0008], 0.03, { font: 'serif', weight: 700, color: '#e8c987' });
    for (const s of [-1, 1]) { const x = s * 0.66; k.box('walnut', 0.12, 0.1, 1.0, [x, TY - 0.14, 0], { bevel: 0.014, grain: 'z', r: [TILT, 0, 0] }); for (const z of [-0.36, 0.36]) { const h = TY - 0.17 - z * Math.tan(TILT); k.lathe('walnutGloss', [[0.034, 0.02], [0.036, 0.06], [0.05, 0.1], [0.042, 0.14], [0.034, 0.18], [0.052, h * 0.62], [0.056, h * 0.8], [0.04, h * 0.86], [0.055, h * 0.9], [0.055, h]], [x, 0, z], { seg: 28 }); k.lathe('brass', [[0, 0], [0.032, 0], [0.04, 0.012], [0.04, 0.03], [0.036, 0.04]], [x, 0, z], { seg: 24 }); } k.rod('brass', [x, 0.12, -0.36], [x, 0.12, 0.36], 0.011); }
    k.rod('brass', [-0.66, 0.12, 0], [0.66, 0.12, 0], 0.011); k.sphere('brass', 0.025, [0, 0.12, 0], 18); k.collider('box', [0, TY / 2, 0], [W + 0.14, TY, D + 0.08]);
  }
  private outline(p: Piece): [number, number][] {
    const o: [number, number][] = [], n = 28, a = Math.asin(LH / LR);
    if (p === 'lens') { for (let i = 0; i < n; i++) { const t = -a + (2 * a * i) / n; o.push([Math.cos(t) * LR - LR + LT / 2, Math.sin(t) * LR]); } for (let i = 0; i < n; i++) { const t = a - (2 * a * i) / n; o.push([-Math.cos(t) * LR + LR - LT / 2, Math.sin(t) * LR]); } }
    else if (p === 'concave') { const c = LR + 0.02, m = Math.asin(LH / LR), x = (t: number) => Math.min(0.12, c - Math.cos(t) * LR); for (let i = 0; i <= n; i++) { const t = -m + (2 * m * i) / n; o.push([x(t), Math.sin(t) * LR]); } for (let i = 0; i <= n; i++) { const t = m - (2 * m * i) / n; o.push([-x(t), Math.sin(t) * LR]); } }
    else if (p === 'prism') for (const [x, z] of [[0, -0.27], [-0.2338, 0.135], [0.2338, 0.135]]) o.push([x, -z]);
    else if (p === 'slab') o.push([-0.13, -0.3], [0.13, -0.3], [0.13, 0.3], [-0.13, 0.3]); else { const r = p === 'disc' ? 0.17 : GR; for (let i = 0; i < 64; i++) o.push([Math.cos((i / 64) * Math.PI * 2) * r, Math.sin((i / 64) * Math.PI * 2) * r]); }
    return o;
  }
  private pieces(): void {
    const mat = solidGlass(0x10252a, { body: 0.1, rim: 0.45, name: 'wave-piece' }), rim = new THREE.MeshBasicNodeMaterial(); rim.colorNode = vec3(0.55, 0.85, 0.9).mul(0.85).mul(GLOW); rim.name = 'glass-edge';
    for (const p of PIECES.slice(1)) { const k = this.kit(), o = this.outline(p); k.extrude(mat, o, 0.024, [0, 0.004, 0], { r: [-Math.PI / 2, 0, 0], bevel: 0.002 }); const ring = (y: number, s: number) => k.tube(rim, o.map(([x, z]) => [x * s, y, -z * s] as [number, number, number]), 0.0011, { closed: true, smooth: 0 }); ring(0.028, 1); if (p === 'luneburg') for (const s of [0.25, 0.5, 0.72, 0.88]) ring(0.0285, s); k.cyl('brass', 0.007, 0.012, [0, 0.034, 0], { seg: 18 }); const g = k.build(p); this.shapes[p] = g; this.glass.add(g); }
    this.glass.position.set(-0.3, 0.002, 0); this.top.add(this.glass); const clampTo = (o: THREE.Object3D, p: THREE.Vector3, mx = 0.72, mz = 0.44) => { o.position.x = THREE.MathUtils.clamp(p.x, -mx, mx); o.position.z = THREE.MathUtils.clamp(p.z, -mz, mz); this.sync(); }, turn = (o: THREE.Object3D) => (s: number, fine: boolean) => { o.rotation.y += s * (fine ? 0.02 : 0.1); this.sync(); };
    this.touches.push(this.handle(this.glass, 'xz', 0.15, L('стекло: тянуть, колёсико вращает', 'glass: drag, wheel turns it'), (p) => clampTo(this.glass, p), { onWheel: turn(this.glass) }));
    // barrier made of six sliding plates
    const plate = new THREE.BoxGeometry(0.018, 0.055, 1), felt = new THREE.BoxGeometry(0.03, 0.04, 1); for (let i = 0; i < 6; i++) { const a = new THREE.Mesh(plate, this.ctx.lib.get('brass')), b = new THREE.Mesh(felt, this.ctx.lib.get('rubber')); a.position.y = 0.03; b.position.set(-0.023, 0.022, 0); a.castShadow = true; const g = new THREE.Group() as any; g.add(a, b); this.wall.add(g); this.bars.push(g); }
    this.wall.position.set(0.02, 0.002, 0); this.top.add(this.wall); const kn = this.kit(); kn.box('brass', 0.012, 0.012, D + 0.02, [0, 0.064, 0], { bevel: 0.002 }); for (const s of [-1, 1]) kn.box('brassDark', 0.05, 0.05, 0.03, [0, 0.045, s * (D / 2 + 0.018)], { bevel: 0.004 }); kn.knob('enamelBlack', 0.022, 0.024, [0, 0.07, D / 2 + 0.018], [0, 0, 0]); this.wall.add(kn.build('rail'));
    const grip = new THREE.Object3D(); grip.position.set(0, 0.07, D / 2 + 0.018); this.wall.add(grip);
    this.touches.push(this.touch({ object: grip, radius: 0.07, cursor: 'grab', hint: L('двигать преграду', 'slide the barrier'), reach: 3.2, onDrag: (i) => { this.wall.position.x = THREE.MathUtils.clamp(this.wall.position.x + i.dx * (i.fine ? 0.0006 : 0.0022), -0.6, 0.65); this.sync(); }, onWheel: (s, f) => { this.wall.position.x = THREE.MathUtils.clamp(this.wall.position.x + s * (f ? 0.004 : 0.02), -0.6, 0.65); this.sync(); } }));
    const k1 = this.kit(); k1.lathe('brass', [[0, 0.07], [POST * 0.8, 0.07], [POST, 0.06], [POST, 0.006], [POST * 1.04, 0.002], [POST * 1.04, 0]], [0, 0, 0], { seg: 40 }); k1.knob('enamelBlack', 0.018, 0.02, [0, 0.07, 0]);
    const k2 = this.kit(), arc: [number, number][] = []; for (let i = 0; i <= 20; i++) { const y = -MH + (2 * MH * i) / 20; arc.push([-(y * y) / (4 * MF) - 0.01, y]); } for (let i = 20; i >= 0; i--) { const y = -MH + (2 * MH * i) / 20; arc.push([-(y * y) / (4 * MF) + 0.012, y]); } k2.extrude('chrome', arc, 0.055, [0, 0.002, 0], { r: [-Math.PI / 2, 0, 0], bevel: 0.001 }); k2.box('brass', 0.05, 0.01, 0.12, [0.03, 0.008, 0]); k2.knob('enamelBlack', 0.014, 0.02, [0.035, 0.013, 0]);
    this.blocks = [k1.build('post'), k2.build('mirror')]; this.block.add(...this.blocks); this.block.position.set(0.3, 0.002, 0); this.top.add(this.block); this.touches.push(this.handle(this.block, 'xz', 0.1, L('металл: тянуть, колёсико вращает', 'metal: drag, wheel turns it'), (p) => clampTo(this.block, p), { onWheel: turn(this.block) }));
    // sources
    const a = this.kit(); a.box('brass', 0.014, 0.03, D - 0.2, [0, 0.02, 0], { bevel: 0.003 }); for (const s of [-1, 0, 1]) { a.cyl('steel', 0.006, 0.05, [0, 0.055, s * 0.36]); a.cyl('brassDark', 0.02, 0.03, [0, 0.09, s * 0.36]); } a.box('steelDark', 0.03, 0.014, D - 0.1, [0, 0.11, 0]); for (const s of [-1, 1]) a.box('steelDark', 0.03, 0.12, 0.02, [0, 0.055, s * (D / 2 - 0.045)]); this.paddle = a.build('paddle');
    const c = this.kit(); c.lathe('brass', [[0, 0.004], [0.012, 0.01], [0.018, 0.022], [0.012, 0.034], [0.006, 0.04], [0.006, 0.07]], [0, 0, 0], { seg: 28 }); c.lathe('enamelRed', [[0.006, 0.066], [0.022, 0.07], [0.026, 0.085], [0.02, 0.1], [0, 0.104]], [0, 0, 0], { seg: 28 }); this.dipper = c.build('dipper'); this.source.add(this.paddle, this.dipper); this.source.position.set(-0.74, 0.002, 0); this.top.add(this.source);
    this.touches.push(this.handle(this.source, 'xz', 0.07, L('источник волн', 'source of the waves'), (p) => clampTo(this.source, p)));
  }
  private apply(): void {
    const p = this.params.str('piece') as Piece, U = this.u; U.piece.value = PIECES.indexOf(p); U.n.value = this.num('n'); for (const q in this.shapes) this.shapes[q].visible = q === p; this.touches[0].enabled = p !== 'none';
    const n = SLITS[BARRIER.indexOf(this.params.str('wall'))], gap = Math.min(this.num('gap') / 100, n > 1 ? 1.0 / (n - 1) : 1), w = Math.min(this.num('slit') / 100, n > 1 ? gap * 0.85 : 1); U.wall.value.set(n, this.wall.position.x, w, gap); this.wall.visible = n > 0; this.touches[1].enabled = n > 0;
    let z = -D / 2; this.bars.forEach((b, i) => { const c = (i - (n - 1) / 2) * gap, e = i < n ? Math.min(D / 2, c - w / 2) : D / 2, l = i <= n ? e - z : 0; b.visible = l > 0.002; b.position.z = z + l / 2; b.scale.z = Math.max(0.001, l); if (i < n) z = c + w / 2; });
    const b = BLOCKS.indexOf(this.params.str('block')); U.kind.value = b; this.blocks.forEach((o, i) => (o.visible = i === b - 1)); this.touches[2].enabled = b > 0;
    const pt = this.params.bool('point'); this.paddle.visible = !pt; this.dipper.visible = pt; this.touches[3].enabled = pt; U.view.value = ['waves', 'light', 'both'].indexOf(this.params.str('view')); this.sync();
  }
  private sync(): void {
    const set = (u: any, o: THREE.Object3D) => u.value.set(o.position.x, o.position.z, Math.cos(o.rotation.y), Math.sin(o.rotation.y)), U = this.u; set(U.at, this.glass); set(U.block, this.block); U.wall.value.y = this.wall.position.x; const pt = this.params.bool('point'); if (!pt) this.source.position.set(-0.71, 0.002, 0); U.src.value.set(this.source.position.x, this.source.position.z, pt ? 1 : 0);
  }

  // ------------------------------------------------------------ life
  protected onParam(key: string, _v: ParamValue): void { if (key === 'point' && this.params.bool('point')) this.source.position.set(-0.55, 0.002, 0); if (key === 'point') { this.env = 0; this.field.run(this.clearPass, 2); } this.apply(); }
  protected onReset(): void { this.glass.position.set(-0.3, 0.002, 0); this.block.position.set(0.3, 0.002, 0); this.wall.position.x = 0.02; this.glass.rotation.y = this.block.rotation.y = 0; this.source.position.set(-0.71, 0.002, 0); this.phase = this.due = this.env = 0; this.field.run(this.clearPass, 2); this.apply(); }
  protected getState(): unknown { return [this.glass, this.block, this.source, this.wall].map((o) => [o.position.x, o.position.z, o.rotation.y].map((v) => +v.toFixed(3))); }
  protected setState(v: any): void { if (!Array.isArray(v)) return; [this.glass, this.block, this.source, this.wall].forEach((o, i) => { const q = v[i]; if (Array.isArray(q) && q.every(Number.isFinite)) { o.position.x = THREE.MathUtils.clamp(q[0], -0.72, 0.72); o.position.z = THREE.MathUtils.clamp(q[1], -0.44, 0.44); o.rotation.y = q[2]; } }); this.apply(); }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; const f = this.field, k = f.w / 384, cells = (this.num('lambda') / 100 / W) * f.w, om = (2 * Math.PI * Math.sqrt(C2)) / cells, pt = this.params.bool('point'), A = pt ? 4.2 * C2 * Math.sqrt(40 / cells) * 0.42 : 2 * Math.sqrt(C2) * om;
    this.due = Math.min(8, this.due + dt * RATE * k); while (this.due >= 1) { this.due--; this.phase = (this.phase + om) % (Math.PI * 2); this.env += (1 - this.env) * 0.012; this.u.drive.value = Math.sin(this.phase) * A * this.env; f.run(this.stepPass); }
    this.paddle.position.y = Math.sin(this.phase) * 0.004; this.dipper.position.y = Math.sin(this.phase) * 0.006 + 0.004;
  }
}
