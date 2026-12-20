import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { drive, hexAmplitude, hexRate, QUAD, tallness, TOP } from '../../science/ferro';
import { hallLight } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, varying, vec2, vec3, vec4, float, length, dot, max, min, abs, exp, sqrt, floor, fract, normalize, reflect, smoothstep, select, mix, positionLocal, cameraPosition, modelWorldMatrix, modelWorldMatrixInverse, hash, tanh, sin, atan, Fn } = TSL;
/** Radius of the dish, side of the simulated square, liquid level, cells, height of the ring lamp above the liquid, its radius. */
const R = 0.34, S = 0.7, Y = 0.985, NC = 112, LAMP = 0.62, LR = 0.34;
/** Depth of the pole of the electromagnet below the liquid; critical field in millitesla (typical value). */
const DEEP = 0.33, BC = 12;

/** Black magnetic liquid that grows a forest of spikes. */
export class Ferrofluid extends Experiment {
  private sh!: Field2D; private grow!: Pass; private clear!: Pass; private hmap!: Field2D; private shape!: Pass; private due = 0; private screen!: Screen; private loop: [number, number][] = []; private A = 0.001; private needle!: THREE.Group;
  private u = { coil: uniform(0), mag: uniform(new THREE.Vector4(0, 0.2, 0, 0)), dx: uniform(0.9), dt: uniform(0.02), seed: uniform(0), tall: uniform(0.055) };
  private arm = new THREE.Group(); private rod!: THREE.Mesh; private magnet = new THREE.Group(); private stem!: THREE.Mesh; private coilNow = 0; private at = new THREE.Vector3(0.1, 0.24, 0.06); private magNow = 0; private B0 = 0;

  constructor() {
    super({
      id: 'ferrofluid', wing: 'waves', title: L('Магнитный ёж', 'The magnetic hedgehog'), category: 'artistic', size: { w: 1.2, d: 1.2, h: 1.8 }, spot: 0.35, console: { x: 1.1, z: 0.72, rot: -0.45 }, view: { x: -0.05, z: 1.08, look: 1.0 }, sound: { kind: 'hum', gain: 0.14, pitch: 0.5 },
      card: {
        summary: L('Чёрное масло с магнитной пылью. Поле тянет его вверх, тяжесть и поверхностное натяжение держат внизу, и при некоторой силе поля гладкая поверхность вдруг встаёт шипами.', 'Black oil with magnetic dust in it. The field pulls it up, gravity and surface tension hold it down, and at a certain strength the smooth surface suddenly stands up in spikes.'),
        change: L('Прибавляйте поле катушки. Водите магнитом над чашей, колёсико поднимает и опускает его. Переверните магнит: поля начнут спорить.', 'Turn up the field of the coil. Lead the magnet over the dish, the wheel raises and lowers it. Flip the magnet and the two fields will quarrel.'),
        observe: L('Шипы встают сотами: так им теснее всего стоять на равных расстояниях. Теперь убавляйте поле медленно: ёж держится дольше, чем появлялся. Эту петлю рисует экран.', 'The spikes stand in a honeycomb, the tightest way to keep equal distances. Now lower the field slowly: the hedgehog lives on below the field that raised it. The screen draws this loop.'),
        math: L('∂u/∂t = εu − (1 + ∇²)²u + gu² − u³\nε = (B/Bc)² − 1\nШаг шипов: λ = 2π·√(σ/ρg), около 1 см\nШипы появляются при B > Bc,\nисчезают при B < Bc·√(1 − g²/15)', '∂u/∂t = εu − (1 + ∇²)²u + gu² − u³\nε = (B/Bc)² − 1\nSpacing: λ = 2π·√(σ/ρg), about 1 cm\nSpikes appear at B > Bc,\nvanish at B < Bc·√(1 − g²/15)'),
        limits: L('Рост, соты и петля следуют модельному уравнению Свифта и Хоэнберга. Острая форма шипа и наклон вдоль поля дорисованы по фотографиям, а размеры увеличены примерно вчетверо. Жидкость не прыгает на магнит.', 'Growth, honeycomb and loop follow the Swift–Hohenberg model equation. The sharp profile of a spike and its lean along the field are drawn after photographs, and everything is about four times larger than life. The liquid never leaps onto the magnet.'),
      },
      params: {
        field: { type: 'number', label: L('Поле катушки', 'Coil field'), min: 0, max: 30, default: 20, unit: L('мТл', 'mT'), digits: 1 },
        magnet: { type: 'number', label: L('Сила магнита', 'Magnet'), min: 0, max: 30, default: 12, unit: L('мТл', 'mT'), digits: 1 },
        flip: { type: 'bool', label: L('Перевернуть', 'Flip magnet'), default: false },
        spacing: { type: 'number', label: L('Шаг шипов', 'Spike spacing'), min: 3.2, max: 5.4, default: 4.6, unit: L('см', 'cm'), digits: 1 },
        pulse: { type: 'number', label: L('Пульс', 'Pulse'), min: 0, max: 3, default: 0, unit: L('Гц', 'Hz'), digits: 1 },
        depth: { type: 'number', label: L('Размах пульса', 'Pulse depth'), min: 0, max: 1, default: 0.5, digits: 2 },
        melt: { type: 'action', label: L('Разгладить', 'Smooth out') },
      },
    });
  }

  // ------------------------------------------------------------ field and pattern; p = (x, z) in metres
  /** Magnetic field at the surface in units of Bc: the end of the coil below and the end of the magnet above, each taken as a pole. */
  private B(p: N): N {
    const U = this.u, d = DEEP, r = dot(p, p).add(d * d), a = U.coil.mul(d * d).div(r.mul(sqrt(r))), q = p.sub(U.mag.xz), h = U.mag.y, s = dot(q, q).add(h.mul(h)), b = U.mag.w.mul(0.026).div(s.mul(sqrt(s)));
    return vec3(p.x.mul(a), a.mul(d), p.y.mul(a)).add(vec3(q.x.negate().mul(b), h.mul(b), q.y.negate().mul(b)));
  }
  private eps(p: N): N { const b = this.B(p), e = dot(b, b).sub(1); return select(e.greaterThan(0), tanh(e.div(TOP)).mul(TOP), e.max(-1)).sub(smoothstep(R - 0.03, R + 0.004, length(p)).mul(2)); }
  private top(e: N): N { return e.mul(15).add(QUAD * QUAD).max(0).sqrt().add(QUAD).mul(6 / 15); }
  private rule(s: CellAccess): N {
    const U = this.u, p = s.uv.sub(0.5).mul(S), v = s.at(0, 0).x.toVar(), i = U.dx.mul(U.dx).reciprocal(), g = (x: number, y: number) => s.at(x, y).x, n1 = g(1, 0).add(g(-1, 0)).add(g(0, 1)).add(g(0, -1)).toVar(), dg = g(1, 1).add(g(-1, 1)).add(g(1, -1)).add(g(-1, -1)), n2 = g(2, 0).add(g(-2, 0)).add(g(0, 2)).add(g(0, -2));
    const lap = n1.sub(v.mul(4)).mul(i), bi = v.mul(20).sub(n1.mul(8)).add(dg.mul(2)).add(n2).mul(i).mul(i), grain = hash(dot(vec2(s.ij), vec2(1, 157)).add(3)).sub(0.5), e = this.eps(p);
    const du = e.mul(v).sub(v).sub(lap.mul(2)).sub(bi).add(v.mul(v).mul(QUAD)).sub(v.mul(v).mul(v)).add(grain.mul(0.02).mul(smoothstep(-0.12, 0.05, e))); return vec4(v.add(du.mul(U.dt)).clamp(-2, 3), 0, 0, 1);
  }
  /** Smooth lookup with cubic splines. */
  private spline(f: Field2D, p: N): N {
    const q = p.mul(f.w).sub(0.5).toVar(), i = floor(q).toVar(), t = q.sub(i).toVar(), o = t.oneMinus().toVar(), t2 = t.mul(t), t3 = t2.mul(t), w0 = o.mul(o).mul(o).div(6), w1 = t3.mul(3).sub(t2.mul(6)).add(4).div(6), w3 = t3.div(6), w2 = float(1).sub(w0).sub(w1).sub(w3), g0 = w0.add(w1).toVar(), g1 = w2.add(w3).toVar(), a = i.sub(0.5).add(w1.div(g0)).div(f.w).toVar(), b = i.add(1.5).add(w3.div(g1)).div(f.w).toVar(), at = (x: N, y: N) => f.sample(vec2(x, y)).level(0).x;
    return at(a.x, a.y).mul(g0.x).add(at(b.x, a.y).mul(g1.x)).mul(g0.y).add(at(a.x, b.y).mul(g0.x).add(at(b.x, b.y).mul(g1.x)).mul(g1.y));
  }
  /** From the pattern to the height of the liquid in metres: cones with rounded tips and hollow sides on a gentle mound. */
  private profile(c: N): N {
    const p = c.sub(0.5).mul(S), b = this.B(p).toVar(), e = this.eps(p).toVar(), q = this.spline(this.sh, c).mul(0.98).div(this.top(e).max(0.4)).toVar(), x = q.oneMinus(), soft = x.add(sqrt(x.mul(x).add(0.0009))).mul(0.5), cone = float(1).sub(sqrt(soft).mul(0.8165)).max(0).pow(1.5), flat = 0.0786;
    const r = length(p), mound = dot(b, b).min(5).mul(0.0022), rim = smoothstep(R, R - 0.02, r), meniscus = exp(r.sub(R).div(0.006)).mul(0.004); return vec4(cone.sub(flat).mul(this.u.tall).mul(sqrt(dot(b, b).sub(0.7).div(3.2).clamp(0.02, 1))).mul(rim).add(mound.mul(rim)).add(meniscus), q, e, 1);
  }
  private h(p: N): N { return this.hmap.sample(p.div(S).add(0.5)).level(0).x; }
  private lean(p: N): N { const b = this.B(p).toVar(), l = b.xz.div(b.y.max(0.25)).toVar(); return l.div(length(l).mul(0.9).add(1)).mul(0.75); }

  private liquid(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial(), p = positionLocal.xz, H = this.h(p).toVar(), l = this.lean(p); m.positionNode = vec3(positionLocal.x.add(l.x.mul(H)), H, positionLocal.z.add(l.y.mul(H)));
    m.colorNode = Fn(() => {
      const q = varying(positionLocal.xz).toVar(), e = S / this.hmap.w, hh = this.h(q).toVar(), g = vec2(this.h(q.add(vec2(e, 0))).sub(this.h(q.sub(vec2(e, 0)))), this.h(q.add(vec2(0, e))).sub(this.h(q.sub(vec2(0, e))))).div(2 * e).toVar(), k = this.lean(q).toVar(), n = normalize(vec3(g.x.negate(), float(1).add(dot(k, g)).max(0.05), g.y.negate())).toVar();
      const P = vec3(q.x.add(k.x.mul(hh)), hh, q.y.add(k.y.mul(hh))).toVar(), eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz), v = normalize(P.sub(eye)).toVar(), c = dot(v, n).negate().clamp(0, 1).toVar(), r = reflect(v, n).toVar();
      const mirror = (P1: N, d: N) => { // what the polished liquid sees in direction d: the ring lamp, the hall
        const f = float(LAMP).sub(P1.y).div(max(d.y, 0.02)), a = P1.xz.add(d.xz.mul(f)).toVar(), w = length(a).toVar(), far = f.mul(0.02).add(0.004), ring = smoothstep(float(0.06).add(far), float(0.034).sub(far.mul(0.4)), abs(w.sub(LR))), disc = smoothstep(LR, 0, w).mul(0.05), up = smoothstep(0, 0.1, d.y);
        const strip = smoothstep(0.9, 0.97, sin(atan(d.z, d.x).mul(2).add(0.35))).mul(smoothstep(-0.5, -0.2, d.y)).mul(smoothstep(0.8, 0.5, d.y)).mul(1.5); return vec3(1, 0.97, 0.92).mul(ring.mul(7).add(disc.mul(2.5))).mul(up).add(vec3(0.55, 0.78, 1).mul(strip)).mul(GLOW).add(hallLight(normalize(modelWorldMatrix.mul(vec4(d, 0)).xyz), 0.12).mul(1.5)); };
      let open: N = float(1); for (let i = 1; i <= 6; i++) { const s = 0.0055 * i * (1 + i * 0.22), a = P.add(r.mul(s)), b = a.xz.sub(k.mul(a.y)); open = min(open, smoothstep(-0.004, 0.003, a.y.sub(this.h(b)))); }
      const F = float(0.075).add(float(0.95).mul(float(1).sub(c).pow(5))), deep = smoothstep(-0.006, 0.03, hh).mul(0.75).add(0.25), near = mirror(P, r).mul(open.mul(0.92).add(0.08)).mul(F.mul(1.1).add(0.035)).mul(deep);
      const edge = smoothstep(R - 0.006, R - 0.001, length(q)); return near.add(vec3(0.0035, 0.0032, 0.004)).add(vec3(0.09, 0.03, 0.008).mul(edge).mul(0.25));
    })(); m.name = 'ferrofluid'; return m;
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    const r = this.ctx.renderer, q = this.ctx.quality.simScale, M = q < 0.75 ? 288 : q > 1.2 ? 512 : 400; this.sh = new Field2D(r, NC, NC); this.hmap = new Field2D(r, M, M); this.defer(() => { this.sh.dispose(); this.hmap.dispose(); }); this.grow = this.sh.pass((s) => this.rule(s)); this.clear = this.sh.pass(() => vec4(0, 0, 0, 1)); this.sh.run(this.clear, 2); this.shape = this.hmap.pass((s) => this.profile(s.uv));
    const k = this.kit(); this.frameOf(k); this.addKit(k);
    const n = q < 0.75 ? 150 : 216, pos: number[] = [], nor: number[] = [], idx: number[] = [], id = new Int32Array((n + 1) ** 2).fill(-1); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { let x = ((i / n) * 2 - 1) * R * 1.02, z = ((j / n) * 2 - 1) * R * 1.02; const d = Math.hypot(x, z); if (d > R * 1.02) continue; if (d > R) { x *= R / d; z *= R / d; } id[j * (n + 1) + i] = pos.length / 3; pos.push(x, 0, z); nor.push(0, 1, 0); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = id[j * (n + 1) + i], b = id[j * (n + 1) + i + 1], c = id[(j + 1) * (n + 1) + i], d = id[(j + 1) * (n + 1) + i + 1]; if (a >= 0 && b >= 0 && c >= 0) idx.push(a, c, b); if (b >= 0 && c >= 0 && d >= 0) idx.push(b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); const o = new THREE.Mesh(g, this.liquid()); o.position.y = Y; o.frustumCulled = false; this.add(o);
    this.makeMagnet(); this.glow(0xfff0dc, 0.3, 1.8, [0.3, Y + LAMP + 0.1, 0.5]); this.screen = new Screen(0.3, 0.17, 1500, 12); this.screen.mesh.position.set(0, 0.645, 0.492); this.screen.mesh.rotation.x = -0.22; this.add(this.screen.mesh); this.defer(() => this.screen.dispose()); this.apply();
  }
  private frameOf(k: ModelKit): void {
    k.plinth(0.52, 0.5, [0, 0, 0], { body: 'marbleBlack', top: 'marbleBlack' }); k.cyl('steelDark', 0.47, 0.025, [0, 0.512, 0], { seg: 72 });
    for (const y of [0.54, 0.875]) { k.lathe('enamelBlack', [[0.1, y], [R + 0.035, y], [R + 0.045, y + 0.005], [R + 0.045, y + 0.025], [R + 0.035, y + 0.03], [0.1, y + 0.03]], [0, 0, 0], { seg: 80 }); k.torus('brass', R + 0.046, 0.003, [0, y + 0.015, 0], { seg: 88, sides: 6 }); } // bobbin of the coil
    for (let i = 0; i < 13; i++) k.torus('copper', R + 0.006, 0.0125, [0, 0.583 + i * 0.0236, 0], { seg: 88, sides: 12 }); k.cyl('copper', R - 0.004, 0.3, [0, 0.722, 0], { seg: 64 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.52; k.rod('brass', [Math.cos(a) * (R + 0.03), 0.54, Math.sin(a) * (R + 0.03)], [Math.cos(a) * (R + 0.03), 0.9, Math.sin(a) * (R + 0.03)], 0.006); k.hexBolt([Math.cos(a) * (R + 0.03), 0.905, Math.sin(a) * (R + 0.03)], [0, 0, 0], 0.009, 'brass'); }
    k.cyl('iron', R - 0.06, 0.03, [0, 0.918, 0], { seg: 56 }); k.lathe('steelDark', [[0, 0.934], [R - 0.06, 0.934], [R + 0.0, 0.95], [R + 0.016, 0.975], [R + 0.02, 1.004], [R + 0.016, 1.01], [R + 0.004, 1.004], [R, 0.985], [R, 0.96]], [0, 0, 0], { seg: 96 }); k.cable([R + 0.04, 0.56, -0.1], [R + 0.08, 0.52, -0.26], 0.01, 0.008); k.cable([R + 0.02, 0.6, -0.12], [R + 0.03, 0.52, -0.32], 0.01, 0.008, 'leatherRed');
    // column with the ring lamp and the arm of the magnet
    const c = k.at(0, 0, -0.47); c.lathe('brassDark', [[0.05, 0.5], [0.055, 0.51], [0.05, 0.53], [0.024, 0.55], [0.018, 0.58]], [0, 0, 0], { seg: 32 }); c.cyl('brass', 0.0155, 1.2, [0, 1.12, 0], { seg: 24 }); c.lathe('brass', [[0.0155, 1.72], [0.022, 1.725], [0.022, 1.74], [0.01, 1.76], [0, 1.775]], [0, 0, 0], { seg: 24 }); c.cyl('brassDark', 0.027, 0.045, [0, Y + LAMP + 0.02, 0], { seg: 24 }); c.knob('enamelBlack', 0.014, 0.02, [0.027, Y + LAMP + 0.02, 0], [0, 0, -Math.PI / 2]);
    const lamp = k.at(0, Y + LAMP, 0); lamp.lathe('enamelBlack', [[LR - 0.034, 0], [LR - 0.036, 0.02], [LR - 0.028, 0.032], [LR + 0.028, 0.032], [LR + 0.036, 0.02], [LR + 0.034, 0]], [0, 0, 0], { seg: 88 }); lamp.torus('brass', LR + 0.036, 0.003, [0, 0.012, 0], { seg: 88, sides: 6 }); lamp.lathe(this.ctx.lib.glow(0xfff4e4, 3.2), [[LR + 0.03, 0.003], [LR, 0.0005], [LR - 0.03, 0.003]], [0, 0, 0], { seg: 88, crease: 80 }); for (const s of [-1, 1]) lamp.rod('brass', [0, 0.02, -0.455], [s * 0.17, 0.024, -0.3], 0.006);
    screenCase(k, 0.3, 0.17, [0, 0.645, 0.49], [-0.22, 0, 0], { mat: 'brassDark', depth: 0.04 }); for (const s of [-1, 1]) k.rod('brassDark', [s * 0.1, 0.515, 0.42], [s * 0.1, 0.6, 0.48], 0.007); k.label(L('ЖЕЛЕЗО, КОТОРОЕ ТЕЧЁТ', 'IRON THAT FLOWS'), [0, 0.31, 0.497], 0.036, { font: 'serif', weight: 700, color: '#e8c987' }); k.collider('cylinder', [0, 0.75, 0], [0.46, 0.6, 0.46]);
  }
  private makeMagnet(): void {
    const lib = this.ctx.lib, k = this.kit(); k.cyl('enamelRed', 0.026, 0.055, [0, 0.0825, 0], { seg: 32 }); k.cyl('steel', 0.026, 0.055, [0, 0.0275, 0], { seg: 32 }); k.torus('brass', 0.0265, 0.0025, [0, 0.055, 0], { seg: 32, sides: 6 }); k.lathe('brassDark', [[0.026, 0.11], [0.03, 0.112], [0.03, 0.122], [0.012, 0.135], [0.008, 0.15]], [0, 0, 0], { seg: 28 }); this.needle = k.build('magnet'); this.magnet.add(this.needle); this.add(this.magnet);
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 14).translate(0, 0.5, 0), lib.get('brass')); this.magnet.add(this.stem); this.stem.position.y = 0.14;
    const a = this.kit(); a.cyl('brassDark', 0.028, 0.05, [0, 0, 0], { seg: 28 }); a.knob('enamelBlack', 0.015, 0.022, [0, 0, -0.028], [-Math.PI / 2, 0, 0]); this.arm.add(a.build('arm')); this.arm.position.set(0, Y + 0.43, -0.47); this.add(this.arm); this.rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 16).rotateX(Math.PI / 2).translate(0, 0, 0.5), lib.get('brass')); this.arm.add(this.rod);
    const sl = this.kit(); sl.box('brassDark', 0.034, 0.032, 0.034, [0, 0, 0], { bevel: 0.005 }); this.slider = sl.build('slider'); this.add(this.slider); for (const o of [this.stem, this.rod]) o.castShadow = true;
    this.handle(this.magnet, 'xz', 0.09, L('магнит: вести над чашей, колёсико меняет высоту', 'magnet: lead it over the dish, wheel sets the height'), (p) => { const d = Math.hypot(p.x, p.z), f = d > 0.31 ? 0.31 / d : 1; this.at.x = p.x * f; this.at.z = p.z * f; }, { onWheel: (s, f) => { this.at.y = THREE.MathUtils.clamp(this.at.y + s * (f ? 0.004 : 0.018), 0.13, 0.34); } });
  }
  private slider!: THREE.Group;
  private apply(): void { const l = this.num('spacing') / 100, dx = (2 * Math.PI * (S / NC)) / l, e = (8 / (dx * dx) - 1) ** 2; this.u.dx.value = dx; this.u.dt.value = Math.min(0.05, 1.75 / e); this.u.tall.value = 0.078 * (l / 0.046); }

  // ------------------------------------------------------------ life
  protected onParam(): void { this.apply(); }
  protected onAction(): void { this.sh.run(this.clear, 2); this.A = 0.001; this.loop.length = 0; }
  protected onReset(): void { this.at.set(0.1, 0.24, 0.06); this.onAction(); }
  protected getState(): unknown { return this.at.toArray().map((v) => +v.toFixed(3)); }
  protected setState(v: any): void { if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) this.at.set(THREE.MathUtils.clamp(v[0], -0.31, 0.31), THREE.MathUtils.clamp(v[1], 0.13, 0.34), THREE.MathUtils.clamp(v[2], -0.31, 0.31)); }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 10) return; const f = this.num('pulse'), k = 1 - Math.exp(-5 * dt), beat = f > 0 ? 1 - this.num('depth') * (0.5 - 0.5 * Math.cos(2 * Math.PI * f * this.time)) : 1, U = this.u; this.coilNow += (this.num('field') - this.coilNow) * k; this.magNow += (this.num('magnet') * (this.params.bool('flip') ? -1 : 1) - this.magNow) * k; U.coil.value = (this.coilNow / BC) * beat;
    const m = U.mag.value as THREE.Vector4; m.x += (this.at.x - m.x) * k; m.y += (this.at.y - m.y) * k; m.z += (this.at.z - m.z) * k; m.w = this.magNow / BC;
    const s = m.x * m.x + m.z * m.z + m.y * m.y, bm = (m.w * 0.026) / s ** 1.5, B = Math.hypot(-0 + m.x * bm, U.coil.value + m.y * bm, m.z * bm), e = drive(B); this.B0 = B; // field and amplitude in the middle of the dish, for the screen
    const speed = 16, step = U.dt.value; this.due = Math.min(26 * step, this.due + dt * speed); let n = 0; while (this.due >= step && n < 26) { this.due -= step; n++; this.A = THREE.MathUtils.clamp(this.A + step * hexRate(this.A, e), 0.002, 1); } if (n) this.sh.run(this.grow, n);
    const y = (this.A / hexAmplitude(TOP)!) * tallness(B), q = this.loop[this.loop.length - 1]; if (!q || Math.abs(q[0] - B * BC) > 0.15 || Math.abs(q[1] - y) > 0.01) { this.loop.push([B * BC, y]); if (this.loop.length > 500) this.loop.shift(); }
    this.voice?.setLevel(Math.min(1, U.coil.value / 2.5));
  }
  protected frame(dt: number, i: FrameInfo): void {
    if (i.distance < 10) this.hmap.run(this.shape); const m = this.u.mag.value as THREE.Vector4, top = Y + 0.43; this.magnet.position.set(m.x, Y + m.y, m.z); this.stem.scale.y = 0.5 + 0.0; this.slider.position.set(m.x, top, m.z); const dx = m.x, dz = m.z + 0.47; this.arm.rotation.y = Math.atan2(dx, dz); this.rod.scale.z = 0.85; this.rod.position.z = Math.hypot(dx, dz) - 0.83; this.needle.rotation.x += ((this.params.bool('flip') ? Math.PI : 0) - this.needle.rotation.x) * (1 - Math.exp(-6 * dt)); this.needle.position.y = 0.055 * (1 - Math.cos(this.needle.rotation.x));
    this.screen.draw(dt, (g, W, H) => { const P = new Plot(g, { x: W * 0.12, y: H * 0.17, w: W * 0.84, h: H * 0.58 }, { min: 0, max: 45, ticks: 5, label: tr(L('поле в центре, мТл', 'field in the middle, mT')) }, { min: 0, max: 1.1, ticks: 2, format: () => '' }).frame(tr(L('высота шипов', 'height of the spikes')), H * 0.085), top1 = hexAmplitude(TOP)!; P.line(90, (j) => { const b = 0.82 + j * 0.033, a = hexAmplitude(drive(b)); return [b * BC, a === null ? NaN : (a / top1) * tallness(b)]; }, 'rgba(223,233,220,.35)', 2, false); P.line(this.loop.length, (j) => this.loop[j], INK.amber, 3); P.dot(this.B0 * BC, (this.A / top1) * tallness(this.B0), INK.white, 7); }, i.distance < 4);
  }
}
