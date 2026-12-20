import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import type { QualityProfile } from '../../settings/settings';
import { TO_EQ, bake, hotColor, milkyWay, starField } from './sky';

const { Fn, If, Loop, Break, uniform, texture, vec2, vec3, vec4, float, int, normalize, cross, dot, length, sqrt, mix, smoothstep, select, max, abs, fract, fwidth, atan, asin, uv, sin, cos, varying, positionLocal, modelWorldMatrixInverse, cameraPosition, mx_fractal_noise_float, time } = TSL;
/** Centre height, radius of the traced sphere, radius of the meridian ring, floor inlay. */
const CY = 5.05, RV = 2.42, RING = 2.62, POOL = 2.25, POOL_Y = 0.005, HALF = 1.05, RUN = 10.3, TAU = Math.PI * 2;
/** Schwarzschild radius of one Earth mass in metres. */
const RS_EARTH = 0.0088701;
type P3 = [number, number, number];

/** Ray-traced Schwarzschild black hole with a thin accretion disk, hung in an armillary frame above a black mirror pool. */
export class BlackHole extends Experiment {
  private rs = uniform(0.3); private normal = uniform(new THREE.Vector3(0, 1, 0)); private ax = uniform(new THREE.Vector3(1, 0, 0)); private bx = uniform(new THREE.Vector3(0, 0, 1));
  private temp = uniform(5200); private bright = uniform(1); private beam = uniform(1); private disk = uniform(1); private grid = uniform(0); private spin = uniform(0); private steps = uniform(60, 'int'); private poolSteps = uniform(34, 'int');
  private lod = uniform(0); /** Size of a screen pixel at the hole, metres; narrower rings are dimmed instead of flickering. */ private pixel = uniform(0.01); private noise!: THREE.RenderTarget; private tiltNow = 80; private massNow = 34; private wheel = new THREE.Group(); private orbit = 0; private lights: THREE.PointLight[] = []; private rings!: THREE.Group; private eye = new THREE.Vector3(); private mid = new THREE.Vector3();

  constructor() {
    super({
      id: 'black-hole', wing: 'cosmos', title: L('Чёрная дыра', 'The black hole'), category: 'exact', size: { w: 6.2, d: 5.2, h: 7.9 }, spot: 0, sound: { kind: 'deep', gain: 0.35, pitch: 0.7 }, console: { x: 2.35, z: 2.95, rot: -0.3 }, view: { x: -0.25, z: 7.3, look: 3.75 },
      card: {
        summary: L('Чёрная дыра в натуральную величину: виси она здесь на самом деле, она весила бы как 34 Земли. Путь каждого луча, который попадает вам в глаз, заново считается по уравнениям Эйнштейна.', 'A black hole at full size: if it really hung here, it would weigh as much as 34 Earths. The path of every ray that reaches your eye is computed afresh from Einstein’s equations.'),
        change: L('Массу, температуру и наклон диска, эффект Доплера. Сетка покажет, как искривляется картина неба. Диск наклоняет и штурвал на опоре, а клавиша V отправит вас к самой фотонной сфере.', 'The mass, the temperature and tilt of the disk, the Doppler effect. The grid shows how the picture of the sky is bent. The handwheel on the support tilts the disk too, and V takes you to the photon sphere.'),
        observe: L('Диск плоский, как грампластинка, а арка над чёрным кругом и есть его дальняя сторона: её свет обогнул дыру сверху. Нить у самой границы тени: лучи, обошедшие дыру кругом. Одна сторона диска ярче: там газ летит к вам.', 'The disk is as flat as a vinyl record, and the arch above the black circle is its far side: that light came over the top. The thread at the very edge of the shadow is light that went round the hole. One side of the disk is brighter because the gas there flies towards you.'),
        math: L('Световой луч (метрика Шварцшильда):\n  x″ = −(3/2)·rs·h²·x / r⁵,  h = |x × x′|\nТень:  b < (3√3/2)·rs ≈ 2,6·rs\nГаз на круговой орбите:\n  Ω = √(rs / 2r³),  r ≥ 3·rs\nСдвиг частоты:\n  g = √(1 − 3rs/2r) / (1 − Ω·Lz/E)\nT = g·T₀,  яркость ∝ g⁴', 'Light ray (Schwarzschild metric):\n  x″ = −(3/2)·rs·h²·x / r⁵,  h = |x × x′|\nShadow:  b < (3√3/2)·rs ≈ 2.6·rs\nGas on a circular orbit:\n  Ω = √(rs / 2r³),  r ≥ 3·rs\nFrequency shift:\n  g = √(1 − 3rs/2r) / (1 − Ω·Lz/E)\nT = g·T₀,  brightness ∝ g⁴'),
        limits: L('Дыра не вращается, а искривление обрывается на границе шара. Узор газа нарисован, его движение замедлено в миллионы раз, перепад яркости сжат, чтобы его вместил экран. Настоящий диск такого размера светил бы рентгеном.', 'The hole does not spin, and the bending stops at the edge of the sphere. The pattern in the gas is painted, its motion is slowed down millions of times, and the range of brightness is compressed to fit a screen. A real disk of this size would shine in X-rays.'),
      },
      params: {
        mass: { type: 'number', label: L('Масса', 'Mass'), min: 18, max: 41, default: 34, unit: L('Земель', 'Earths'), digits: 0 },
        tilt: { type: 'number', label: L('Наклон диска', 'Disk tilt'), min: 0, max: 180, default: 81, unit: '°', digits: 0 },
        temp: { type: 'number', label: L('Температура', 'Temperature'), min: 2200, max: 16000, default: 5000, unit: 'K', digits: 0, log: true },
        bright: { type: 'number', label: L('Яркость', 'Brightness'), min: 0.15, max: 2.5, default: 1, digits: 2 },
        rate: { type: 'number', label: L('Ход газа', 'Gas speed'), min: 0, max: 3, default: 1, unit: '×', digits: 1 },
        beaming: { type: 'bool', label: L('Доплер', 'Doppler'), default: true },
        disk: { type: 'bool', label: L('Диск', 'Disk'), default: true },
        grid: { type: 'bool', label: L('Сетка неба', 'Sky grid'), default: false },
      },
    });
  }

  // ---- the physics, per pixel ------------------------------------------------
  /** Colour of the gas at radius r (in rs) seen with photon angular momentum hn about the disk axis. Returns premultiplied rgb and opacity. */
  private gas(q: N, r: N, hn: N, order: N): N {
    const g = sqrt(float(1).sub(float(1.5).div(r)).max(0.02)).div(float(1).add(sqrt(float(0.5).div(r.mul(r).mul(r))).mul(hn)).max(0.05)), shift = mix(float(1), g, this.beam).toVar();
    const x = r.div(3), heat = x.pow(-0.75).mul(float(1).sub(x.pow(-0.5)).max(0).pow(0.25)).div(0.488).toVar(), T = heat.mul(shift).toVar();
    // gas pattern: two copies sheared by the Keplerian motion and exchanged before they wind up too tightly
    const a = atan(dot(q, this.bx), dot(q, this.ax)).div(TAU), om = sqrt(float(0.5).div(r.mul(r).mul(r))).mul(2.4), v = r.sub(3).div(5), lod = order.mul(1.5).add(this.lod);
    const layer = (o: number) => { const ph = fract(this.spin.div(34).add(o)), tau = ph.mul(34), w = float(1).sub(abs(ph.mul(2).sub(1))); return texture(this.noise.texture, vec2(a.sub(om.mul(tau).div(TAU)).add(o * 0.37), v)).level(lod).rg.mul(w); };
    const n = layer(0).add(layer(0.5)).toVar(), rim = this.rim(), soft = smoothstep(3.0, 3.35, r).mul(float(1).sub(smoothstep(rim.mul(0.62), rim, r)));
    const body = n.x.mul(1.5).add(0.12).mul(soft).toVar(), alpha = body.mul(1.15).clamp(0, 0.97).mul(smoothstep(0, 0.08, soft));
    const hue = hotColor(T.mul(this.temp)).rgb.toVar(), e = T.pow(4).mul(mix(0.35, 1.6, n.y)).toVar(), lum = e.mul(1.5).div(e.mul(0.55).add(1)).mul(this.bright);
    return vec4(hue.mul(hue).mul(lum).mul(1.35).mul(alpha), alpha);
  }
  /** Outer edge of the disk in rs: it has to fit into the traced sphere. */
  private rim(): N { return float(RV * 0.885).div(this.rs).min(9); }

  /** Follows one ray backwards; `ro`, `rd` in metres around the centre. Returns rgb and coverage. */
  private trace(ro: N, rd: N, steps: N, sky: boolean): N {
    const rs = this.rs, R = float(RV).div(rs).toVar(), o = ro.div(rs).toVar(), b = dot(o, rd).toVar(), disc = b.mul(b).sub(dot(o, o).sub(R.mul(R))).toVar(), t0 = b.negate().sub(sqrt(disc.max(0))).max(0).toVar();
    const p = o.add(rd.mul(t0)).toVar(), r0 = length(p).toVar(), e0 = p.div(r0).toVar(), nr = dot(e0, rd).toVar(), v = e0.mul(nr).add(rd.sub(e0.mul(nr)).div(sqrt(float(1).sub(float(1).div(r0)).max(0.02)))).toVar();
    const h = cross(p, v).toVar(), h2 = dot(h, h).toVar(), hn = dot(h, this.normal).toVar(), side = dot(p, this.normal).toVar(), col = vec3(0).toVar(), tr = float(1).toVar(), state = float(0).toVar(), order = float(0).toVar(), rim = this.rim();
    If(disc.greaterThan(0), () => {
      Loop({ start: int(0), end: steps, type: 'int', condition: '<' }, () => {
        const r = length(p).toVar(), k = mix(0.13, 0.2, smoothstep(2.4, 7, r)), dl = r.mul(k).div(length(v)).toVar(), a = p.mul(h2.mul(-1.5).div(r.mul(r).mul(r).mul(r).mul(r))).toVar();
        const q = p.add(v.mul(dl)).add(a.mul(dl.mul(dl).mul(0.5))).toVar(), rq = length(q).toVar(), a2 = q.mul(h2.mul(-1.5).div(rq.mul(rq).mul(rq).mul(rq).mul(rq))), s2 = dot(q, this.normal).toVar();
        If(side.mul(s2).lessThan(0).and(this.disk.greaterThan(0.5)), () => {
          const c = mix(p, q, side.div(side.sub(s2))).toVar(), rc = length(c).toVar();
          If(rc.greaterThan(3).and(rc.lessThan(rim)), () => { const s = this.gas(c, rc, hn, order).toVar(), thin = select(order.lessThan(1.5), float(1e3), TSL.exp(order.sub(1).mul(-Math.PI)).mul(rs.mul(0.3))).div(this.pixel).clamp(0, 1); col.addAssign(s.rgb.mul(tr).mul(thin)); tr.mulAssign(float(1).sub(s.a)); });
          order.addAssign(1);
        });
        const w = v.add(a.add(a2).mul(dl.mul(0.5))).toVar();
        If(rq.lessThan(1.02), () => { state.assign(1); Break(); });
        If(rq.greaterThan(R).and(dot(q, w).greaterThan(0)), () => { const c = R.sub(r).div(rq.sub(r).max(1e-5)).clamp(0, 1); v.assign(mix(v, w, c)); p.assign(mix(p, q, c)); state.assign(2); Break(); });
        v.assign(w); p.assign(q); side.assign(s2);
      });
    });
    const inside = r0.lessThan(R.mul(0.99)), u = length(cross(o, rd)).div(R), cover = select(inside, float(1), float(1).sub(smoothstep(0.86, 0.995, u))).mul(select(disc.greaterThan(0), float(1), float(0)));
    if (!sky) { const dim = state.greaterThan(1.5); return vec4(col.add(select(dim, vec3(0.004, 0.006, 0.012), vec3(0)).mul(tr)).mul(cover), cover); }
    const free = select(state.greaterThan(1.5), float(1), float(0)), er = normalize(p), vt = v.sub(er.mul(dot(er, v))), out = normalize(er.mul(dot(er, v)).add(vt.mul(sqrt(float(1).sub(float(1).div(R)))))), d = normalize(TO_EQ.mul(out)).toVar();
    const bg = milkyWay(this.ctx.renderer, d).mul(vec3(0.1, 0.105, 0.125)).mul(1.5).add(starField(d, 17, 0, 0.95).mul(0.95)).add(starField(d, 36, 4, 0.85).mul(0.6)).add(vec3(0.0016, 0.0024, 0.0055));
    // celestial grid, coloured by hemisphere, for judging the bending
    const ln = (x: N, n: number) => { const q = x.mul(n), w = max(fwidth(q), 1e-5); return smoothstep(w.mul(1.5), w.mul(0.5), abs(fract(q.sub(0.5)).sub(0.5))).mul(smoothstep(0.7, 0.25, w)); }, net = ln(atan(d.y, d.x).div(TAU), 24).mul(smoothstep(1.4, 1.3, abs(asin(d.z.clamp(-1, 1))))).add(ln(asin(d.z.clamp(-1, 1)).div(Math.PI), 12)).clamp(0, 1);
    // the armillary rings behind the hole, seen by the same bent light
    const e = p.mul(rs).toVar(), hoop = (t: N, r: (q: N) => N, at: number, half: number) => { const q = e.add(out.mul(t)), d = abs(r(q).sub(at)), w = max(fwidth(d), 1e-4); return smoothstep(w.add(half), float(half), d).mul(select(t.greaterThan(0), float(1), float(0))).mul(smoothstep(0.5, 0.1, w)); };
    const nz = (x: N) => select(abs(x).lessThan(1e-4), float(1e-4), x), par = Math.sqrt(RING * RING - 2.16 * 2.16), flat = (q: N) => length(q.xz), brass = hoop(e.z.negate().div(nz(out.z)), (q) => length(q.xy), RING + 0.015, 0.045).add(hoop(float(2.16).sub(e.y).div(nz(out.y)), flat, par + 0.01, 0.03)).add(hoop(float(-2.16).sub(e.y).div(nz(out.y)), flat, par + 0.01, 0.03)).clamp(0, 1);
    const tint = mix(vec3(0.95, 0.42, 0.1), vec3(0.14, 0.55, 0.8), smoothstep(-0.5, 0.5, out.x));
    return vec4(col.add(mix(bg.add(tint.mul(net).mul(this.grid)), vec3(0.42, 0.2, 0.07), brass).mul(tr).mul(free)).mul(cover), cover);
  }

  protected build(): void {
    const R = this.ctx.renderer;
    // streaky turbulence wrapped around the disk: r = density, g = brightness
    this.noise = bake(R, 1024, 512, Fn(() => {
      const a = uv().x.mul(TAU), r = uv().y, c = vec3(cos(a), sin(a), 0), n = (f: number, g: number, o: number, s: number) => mx_fractal_noise_float(c.mul(f).add(vec3(0, 0, r.mul(g))).add(s), o, 2.1, 0.55, 1);
      const bands = n(0.7, 26, 5, 2.3).mul(0.8).add(0.5), streak = n(2.4, 34, 5, 7.7).mul(0.75).add(0.5), clump = n(1.5, 5, 4, 4.1).mul(0.9).add(0.55);
      return vec4(bands.mul(0.5).add(streak.mul(0.5)).mul(clump.mul(0.75).add(0.4)).clamp(0.02, 1), streak.mul(0.65).add(clump.mul(0.35)).clamp(0, 1), 0, 1);
    })(), { wrapS: true, mips: true }); this.defer(() => this.noise.dispose());
    this.frameWork(); this.pool();
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
    m.premultipliedAlpha = true; const ro = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz);
    m.outputNode = Fn(() => { const c = this.trace(ro, normalize(positionLocal.sub(ro)), this.steps, true).toVar(); return vec4(c.rgb.mul(GLOW), c.a); })();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(RV * 1.012, 64, 40), m); ball.position.y = CY; ball.renderOrder = 4; ball.name = 'black-hole'; this.add(ball);
    this.lights = [this.glow(0xff9a4a, 15, 10, [1.1, CY - 0.4, 3.0]), this.glow(0xffa860, 9, 7, [-1.4, 2.2, 1.6])];
    this.insideView = { label: L('Орбита у фотонной сферы', 'An orbit by the photon sphere'), fov: 78, update: (cam, dt) => {
      this.orbit += dt * 0.16; const r = this.rs.value * (2.35 + 0.75 * Math.cos(this.orbit * 0.37)), a = this.orbit, n = this.normal.value as THREE.Vector3, A = this.ax.value as THREE.Vector3, B = this.bx.value as THREE.Vector3, lift = 0.2 + 0.12 * Math.sin(this.orbit * 0.53);
      const p = new THREE.Vector3().addScaledVector(A, Math.cos(a) * Math.cos(lift)).addScaledVector(B, Math.sin(a) * Math.cos(lift)).addScaledVector(n, Math.sin(lift)), f = new THREE.Vector3().addScaledVector(A, -Math.sin(a)).addScaledVector(B, Math.cos(a)).multiplyScalar(0.72).addScaledVector(p, -0.62).addScaledVector(n, -0.06);
      const c = this.root.localToWorld(new THREE.Vector3(0, CY, 0)).addScaledVector(p, r); cam.position.copy(c); cam.up.copy(n); cam.lookAt(c.clone().add(f)); cam.updateMatrixWorld();
    } };
    this.onQuality(this.ctx.quality); this.apply(0);
  }

  /** Meridian ring with its scale, parallel circles, two slender towers with bearings and ceiling stays. */
  private frameWork(): void {
    const g = this.kit(), seg = 180;
    g.lathe('brass', [[RING - 0.03, -0.028], [RING + 0.05, -0.028], [RING + 0.06, -0.018], [RING + 0.06, 0.018], [RING + 0.05, 0.028], [RING - 0.03, 0.028], [RING - 0.03, -0.028]], [0, 0, 0], { seg, r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 180; i++) { const a = (i / 180) * TAU, l = i % 15 === 0 ? 0.062 : i % 5 === 0 ? 0.044 : 0.026; g.box('steelDark', l, i % 15 === 0 ? 0.008 : 0.004, 0.003, [Math.cos(a) * (RING + 0.054 - l / 2), Math.sin(a) * (RING + 0.054 - l / 2), 0.0285], { bevel: 0, r: [0, 0, a] }); }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.hexBolt([Math.cos(a + 0.066) * (RING + 0.012), Math.sin(a + 0.066) * (RING + 0.012), 0.028], [Math.PI / 2, 0, 0], 0.009, 'steel'); }
    // back half of the second meridian and the two parallels, all clear of the traced sphere
    g.torus('steel', RING - 0.005, 0.014, [0, 0, 0], { r: [0, Math.PI, Math.PI / 2], seg: 80, arc: Math.PI });
    for (const s of [-1, 1]) { const y = s * 2.16, q = Math.sqrt(RING * RING - y * y); g.torus('brass', q, 0.017, [0, y, 0], { seg: 120 }); g.torus('steel', q + 0.035, 0.007, [0, y, 0], { seg: 120 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.sphere('brass', i % 6 ? 0.016 : 0.028, [Math.cos(a) * (q + 0.018), y, Math.sin(a) * (q + 0.018)], 10); } }
    for (const s of [-1, 1]) { g.lathe('brass', [[0.0, 0], [0.05, 0], [0.05, 0.02], [0.028, 0.05], [0.022, 0.16], [0.04, 0.19], [0.015, 0.24], [0, 0.32]], [0, s * (RING + 0.055), 0], { seg: 24, r: s < 0 ? [Math.PI, 0, 0] : [0, 0, 0] }); }
    this.rings = g.build('armillary'); this.rings.position.y = CY; this.add(this.rings);

    const k = this.kit();
    for (const s of [-1, 1]) {
      const x = s * 3.0, n = 4, top = CY - 0.2, foot = 0.3, w = (t: number) => foot * (1 - t) ** 1.6 + 0.07, cor = (t: number, i: number): P3 => { const a = (i / n) * TAU + Math.PI / 4, r = w(t) * 1.15; return [x + Math.cos(a) * r, 0.16 + (top - 0.16) * t, Math.sin(a) * r]; };
      k.block('marbleBlack', 0.86, 0.12, 0.86, [x, 0, 0], { bevel: 0.015 }); k.block('brass', 0.8, 0.02, 0.8, [x, 0.12, 0], { bevel: 0.004 });
      for (let i = 0; i < n; i++) { k.tube('steelDark', Array.from({ length: 17 }, (_, j) => cor(j / 16, i)), 0.017, { sides: 8 }); k.lathe('brass', [[0.05, 0], [0.05, 0.015], [0.026, 0.035], [0.02, 0.06]], [cor(0, i)[0], 0.14, cor(0, i)[2]], { seg: 16 }); }
      const levels = 11; for (let j = 0; j < levels; j++) { const t0 = (j / levels) ** 0.92, t1 = ((j + 1) / levels) ** 0.92; for (let i = 0; i < n; i++) { const a = cor(t0, i), b = cor(t1, (i + 1) % n), c = cor(t0, (i + 1) % n), d = cor(t1, i); k.rod('steel', a, b, 0.0055, 6); k.rod('steel', c, d, 0.0055, 6); k.rod(j % 3 ? 'steelDark' : 'brass', d, b, j % 3 ? 0.007 : 0.011, 6); } }
      // bearing that carries the ring
      k.cyl('brassDark', 0.115, 0.2, [x, CY - 0.1, 0], { seg: 32, bevel: 0.01 }); k.lathe('brass', [[0.07, 0], [0.13, 0.01], [0.13, 0.05], [0.09, 0.07], [0.05, 0.1]], [x, CY, 0], { seg: 32 }); k.sphere('brass', 0.07, [x, CY + 0.16, 0], 24);
      k.rod('steel', [x - s * 0.05, CY, 0], [s * (RING + 0.02), CY, 0], 0.03, 18); for (const q of [0.1, 0.24]) k.cyl('brass', 0.055, 0.03, [x - s * q, CY, 0], { r: [0, 0, Math.PI / 2], seg: 24 });
      // stays to the ceiling
      for (const z of [-1, 1]) { k.rod('steel', [s * 2.2, CY + RING * 0.6, 0], [s * 4.6, 15.9, z * 2.4], 0.006, 6); k.cyl('brass', 0.05, 0.05, [s * 4.6, 15.9, z * 2.4], { seg: 16 }); }
      k.collider('cylinder', [x, 1.5, 0], [0.45, 3, 0.45]);
    }
    // gearbox of the handwheel on the right tower
    k.box('enamelBlack', 0.2, 0.26, 0.16, [3.0, 1.12, 0.26], { bevel: 0.012 }); k.box('brass', 0.21, 0.012, 0.17, [3.0, 1.24, 0.26]); k.cyl('steel', 0.016, 0.1, [3.0, 1.12, 0.38], { r: [Math.PI / 2, 0, 0] }); k.rod('brass', [3.0, 1.25, 0.2], [3.0, CY - 0.2, 0.06], 0.009, 8);
    k.label(L('НАКЛОН ДИСКА', 'DISK TILT'), [3.0, 1.205, 0.3425], 0.02);
    this.addKit(k);
    const h = this.kit(); h.torus('brass', 0.17, 0.011, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 48 }); h.cyl('brass', 0.035, 0.05, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 24 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; h.rod('brass', [0, 0, 0], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], 0.007, 8); } h.lathe('walnutGloss', [[0.008, 0], [0.016, 0.01], [0.018, 0.05], [0.01, 0.075], [0, 0.078]], [0.17, 0, 0.005], { r: [Math.PI / 2, 0, 0], seg: 16 });
    this.wheel.add(h.build('wheel')); this.wheel.position.set(3.0, 1.12, 0.43); this.root.add(this.wheel);
    this.turnable(this.wheel, 0.2, L('наклонить диск', 'tilt the disk'), (a) => this.params.set('tilt', this.num('tilt') + a * 14), { reach: 3 });
  }

  /** Black glass let into the floor, from the arch to the place under the hole. Its reflection is traced through the same curved space. */
  private pool(): void {
    const k = this.kit(), a0 = Math.asin(HALF / POOL), zc = Math.cos(a0) * POOL, shape = new THREE.Shape(); // shape y = exhibit -z
    shape.moveTo(-HALF, -RUN); shape.lineTo(HALF, -RUN); shape.lineTo(HALF, -zc); shape.absarc(0, 0, POOL, a0 - Math.PI / 2, 1.5 * Math.PI - a0, false); shape.lineTo(-HALF, -RUN);
    const edge = (r: number, w: number): void => { const g = [Math.sqrt(Math.max(0, r * r - w * w))]; k.lathe('brass', [[r, 0.0005], [r, 0.007], [r + 0.03, 0.007], [r + 0.032, 0.0005]], [0, 0, 0], { seg: 160 }); for (const s of [-1, 1]) k.box('brass', 0.032, 0.0065, RUN - g[0], [s * (w + 0.016), 0.0038, (RUN + g[0]) / 2], { bevel: 0.0015 }); };
    edge(POOL, HALF); k.box('brass', HALF * 2 + 0.064, 0.0065, 0.032, [0, 0.0038, RUN + 0.016], { bevel: 0.0015 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; k.box('brass', i % 6 ? 0.05 : 0.11, 0.004, 0.006, [Math.cos(a) * (POOL + 0.1), 0.002, Math.sin(a) * (POOL + 0.1)], { bevel: 0, r: [0, -a, 0] }); }
    // distance marks: where the eye of a standing visitor is 12, 20 and 30 rs from the centre
    for (const n of [12, 20, 30]) { const r = n * 34 * RS_EARTH, z = Math.sqrt(r * r - (CY - 1.66) ** 2), p = ((1 - Math.sqrt(1 - 1 / n)) * 100).toFixed(1); for (const s of [-1, 1]) k.box('brass', 0.36, 0.004, 0.012, [s * (HALF - 0.2), 0.0062, z], { bevel: 0 }); k.label(L(`${n} rs · здесь часы отставали бы на ${p.replace('.', ',')} %`, `${n} rs · clocks here would run ${p} % slow`), [0, 0.0075, z], 0.05, { font: 'serif', weight: 600, r: [-Math.PI / 2, 0, 0] }); }
    k.noShadow('brass'); this.addKit(k, 'inlay');
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x010102, roughness: 0.09, metalness: 0 }); m.userData.noRoomEnv = true; m.specularIntensity = 0; const p = positionLocal, t = time.mul(0.25);
    m.emissiveNode = Fn(() => {
      const wave = (s: number) => mx_fractal_noise_float(vec3(p.x.mul(1.6).add(s), p.z.mul(1.6), t), 2, 2, 0.5, 1), n = normalize(vec3(wave(0).mul(0.004), 1, wave(7.3).mul(0.004))).toVar(), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.toVar(), vd = normalize(p.sub(eye)).toVar(), r = vd.sub(n.mul(dot(vd, n).mul(2))).toVar();
      const fr = float(1).sub(dot(n, vd.negate()).max(0)).pow(3).mul(0.6).add(0.22), c = this.trace(p.sub(vec3(0, CY - POOL_Y, 0)), r, this.poolSteps, false).toVar();
      const d = normalize(TO_EQ.mul(r)).toVar(), sky = milkyWay(this.ctx.renderer, d).mul(vec3(0.1, 0.105, 0.125)).mul(2.2).add(starField(d, 20, 0, 1.2).mul(1.6)).add(starField(d, 34, 4, 1).mul(0.8)); // the painted sky of the hall, taken as infinitely far
      return c.rgb.mul(c.a).add(sky.mul(float(1).sub(c.a))).mul(fr).mul(GLOW);
    })();
    const g = new THREE.ShapeGeometry(shape, 64); g.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(g, m); mesh.position.y = POOL_Y; mesh.receiveShadow = true; mesh.name = 'pool'; this.add(mesh);
  }

  private apply(k: number): void {
    this.massNow += (this.num('mass') - this.massNow) * k; this.tiltNow += (this.num('tilt') - this.tiltNow) * k; if (!k) { this.massNow = this.num('mass'); this.tiltNow = this.num('tilt'); }
    this.rs.value = this.massNow * RS_EARTH; const i = (this.tiltNow * Math.PI) / 180, e = 0.43; // inclination is measured from the line to the viewing point on the inlay
    const los = new THREE.Vector3(0, -Math.sin(e), Math.cos(e)), up = new THREE.Vector3(0, Math.cos(e), Math.sin(e)), roll = new THREE.Vector3(1, 0, 0), n = los.multiplyScalar(Math.cos(i)).addScaledVector(up, Math.sin(i)).addScaledVector(roll, -0.17 * Math.sin(i)).normalize();
    (this.normal.value as THREE.Vector3).copy(n); const a = new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x).normalize(); (this.ax.value as THREE.Vector3).copy(a); (this.bx.value as THREE.Vector3).crossVectors(n, a);
    this.wheel.rotation.z = (-this.tiltNow * Math.PI) / 30;
  }
  protected onQuality(q: QualityProfile): void { this.steps.value = Math.round(62 * Math.min(1.4, q.raySteps)); this.poolSteps.value = Math.round(34 * Math.min(1.4, q.raySteps)); }
  protected onReset(): void { this.spin.value = 0; }
  protected getState(): unknown { return { s: +(this.spin.value % 3400).toFixed(2) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.spin.value = v.s; }
  /** The phase is exact for any length of time. */
  protected skip(seconds: number): boolean { this.tick(seconds); return true; }
  protected tick(dt: number): void { this.spin.value += dt * this.num('rate'); }
  protected frame(dt: number, i: FrameInfo): void {
    this.apply(1 - Math.exp(-5 * dt)); const cam = this.ctx.camera, eye = this.eye.setFromMatrixPosition(cam.matrixWorld).distanceTo(this.mid.set(0, CY, 0).applyMatrix4(this.root.matrixWorld)), px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(200, this.ctx.renderer.domElement.height);
    this.pixel.value = Math.max(0.0004, eye * px); this.lod.value = Math.max(0, Math.log2((Math.max(0.1, eye - 1) * px * 512) / (5 * this.rs.value)) + 0.6); const on = this.params.bool('disk') ? 1 : 0;
    this.temp.value = this.num('temp'); this.bright.value = this.num('bright'); this.beam.value += ((this.params.bool('beaming') ? 1 : 0) - this.beam.value) * (1 - Math.exp(-4 * dt)); this.disk.value = on; this.grid.value += ((this.params.bool('grid') ? 0.55 : 0) - this.grid.value) * (1 - Math.exp(-5 * dt));
    this.steps.value = Math.round((i.distance > 14 ? 48 : 62) * Math.min(1.4, this.ctx.quality.raySteps)); const b = Math.min(1.6, this.num('bright')) * on; this.lights[0].intensity = 15 * b; this.lights[1].intensity = 9 * b;
  }
}
