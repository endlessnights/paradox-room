import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { BLOCK, PASS, polariser, type Stokes } from '../../science/polarisation';
import { dialTicks, solidGlass, whiteSet } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uniformArray, positionWorld, cameraPosition, vec2, vec3, vec4, float, int, length, dot, cos, sin, sqrt, abs, max, min, mix, select, smoothstep, fract, fwidth, Fn, Loop, sign } = TSL;
const CY = 1.5, TOP = 0.78, LR = 0.56, ZL = -0.4, RING = [0.4, 0.215, 0.305], ZR = [-0.24, 0.04, 0.2], ZS = -0.1, RS = 0.232, OUT = 0.74, NW = 7, NM = 560, RAD = Math.PI / 180;
const KINDS = ['none', 'disc', 'beam', 'rose'], PETALS = 12;

/** Three polarisers in a row and a sample between them. Every sheet multiplies what is behind it by its exact Mueller factor. */
export class Polarisation extends Experiment {
  private u = { inv: uniform(new THREE.Matrix4()), ang: uniform(new THREE.Vector3()), bx: uniform(0), kind: uniform(0), load: uniform(1), turn: uniform(0) };
  private rings = [new THREE.Group(), new THREE.Group(), new THREE.Group()]; private slide = new THREE.Group(); private holder = new THREE.Group(); private samples: THREE.Object3D[] = []; private screw: THREE.Object3D[] = []; private needle = new THREE.Group(); private bx = 0; private spun = 0; private reading = 0; private grips: { enabled?: boolean }[] = [];

  constructor() {
    super({
      id: 'polarisation', wing: 'optics', title: L('Три поляризатора', 'Three polarisers'), category: 'exact', size: { w: 1.85, d: 1.1, h: 2.25 }, spot: 0.16, console: { x: 1.4, z: 0.85, rot: -0.45 }, view: { x: 0, z: 1.5, look: 1.42 }, sound: { kind: 'crystal', gain: 0.07, pitch: 0.8 },
      card: {
        summary: L('Два скрещённых поляризатора не пропускают свет. Поставьте между ними третий, который тоже только поглощает, и станет светлее.', 'Two crossed polarisers stop the light. Put a third one between them, which can only absorb as well, and it becomes brighter.'),
        change: L('Поворачивайте кольца рукой. Нажмите на ползунок, чтобы убрать средний поляризатор. Вставьте образец и затяните винт пресса.', 'Turn the rings by hand. Press the slider to take the middle polariser out. Put in a sample and tighten the screw of the press.'),
        observe: L('Средний диск под 45° открывает светлое окно в темноте. Сжатый прозрачный диск покрывается цветными полосами: каждая отмечает одинаковое напряжение. Роза из бесцветного целлофана расцветает красками.', 'The middle disc at 45° opens a bright window in the dark. A squeezed clear disc is covered with coloured bands, each marking equal stress. A rose of colourless cellophane bursts into colour.'),
        math: L('Малюс: I = I₀·cos²α\nТри: I = ½·cos²α·cos²(90° − α) ≤ ⅛\nПластинка: I = sin²2φ·sin²(πΓ/λ)\nНапряжение: Γ = C·t·(σ₁ − σ₂)\nСчёт: векторы Стокса, матрицы Мюллера', 'Malus: I = I₀·cos²α\nThree: I = ½·cos²α·cos²(90° − α) ≤ ⅛\nPlate: I = sin²2φ·sin²(πΓ/λ)\nStress: Γ = C·t·(σ₁ − σ₂)\nMethod: Stokes vectors, Mueller matrices'),
        limits: L('Плёнки пропускают 90% света вдоль оси и 0,1% поперёк, как хорошие настоящие. Напряжения взяты из точных формул для диска Герца и балки на двух опорах. Отражения между дисками не учтены.', 'The sheets pass 90% of the light along the axis and 0.1% across it, like good real ones. The stresses come from the exact formulas for the Hertz disc and beam theory. Reflections between the discs are left out.'),
      },
      params: {
        a: { type: 'number', label: L('Задний', 'Back'), min: -90, max: 90, default: 0, unit: '°', digits: 0 },
        b: { type: 'number', label: L('Средний', 'Middle'), min: -90, max: 90, default: 45, unit: '°', digits: 0 },
        c: { type: 'number', label: L('Передний', 'Front'), min: -90, max: 90, default: 90, unit: '°', digits: 0 },
        middle: { type: 'bool', label: L('Средний стоит', 'Middle in'), default: true },
        sample: { type: 'enum', label: L('Образец', 'Sample'), default: 'none', options: [{ value: 'none', label: L('нет', 'none') }, { value: 'disc', label: L('диск', 'disc') }, { value: 'beam', label: L('балка', 'beam') }, { value: 'rose', label: L('роза', 'rose') }] },
        load: { type: 'number', label: L('Нагрузка', 'Load'), min: 0, max: 4, default: 1.6, unit: L('кН', 'kN'), digits: 2 },
        turn: { type: 'number', label: L('Поворот', 'Sample turn'), min: -90, max: 90, default: 45, unit: '°', digits: 0 },
        spin: { type: 'number', label: L('Мотор', 'Motor'), min: 0, max: 40, default: 0, unit: L('°/с', '°/s'), digits: 0 },
      },
    });
  }

  // ------------------------------------------------------------ light
  /** Polariser applied to a Stokes vector; `on` = 0 leaves it unchanged. */
  private pol(s: N, a: N, on: N): N {
    const c = cos(a.mul(2)).toVar(), n = sin(a.mul(2)).toVar(), k1 = mix(float(1), float(PASS), on), k2 = mix(float(1), float(BLOCK), on), p = k1.add(k2).div(2).toVar(), q = k1.sub(k2).div(2).toVar(), r = sqrt(k1.mul(k2)).toVar(), m = p.sub(r).mul(c).mul(n);
    return vec4(p.mul(s.x).add(q.mul(c.mul(s.y).add(n.mul(s.z)))), q.mul(c).mul(s.x).add(p.mul(c).mul(c).add(r.mul(n).mul(n)).mul(s.y)).add(m.mul(s.z)), q.mul(n).mul(s.x).add(m.mul(s.y)).add(p.mul(n).mul(n).add(r.mul(c).mul(c)).mul(s.z)), r.mul(s.w));
  }
  /** Retarder with axis direction (cos 2a, sin 2a) and phase d. */
  private plate(s: N, c: N, n: N, d: N): N {
    const C = cos(d).toVar(), S = sin(d).toVar(), k = float(1).sub(C).mul(c).mul(n);
    return vec4(s.x, s.y.mul(c.mul(c).add(n.mul(n).mul(C))).add(s.z.mul(k)).sub(s.w.mul(n).mul(S)), s.y.mul(k).add(s.z.mul(n.mul(n).add(c.mul(c).mul(C)))).add(s.w.mul(c).mul(S)), s.y.mul(n).mul(S).sub(s.z.mul(c).mul(S)).add(s.w.mul(C)));
  }
  /** What ring `k` does to the light arriving from behind it, per colour. Multiplied into the picture. */
  private factor(k: number): THREE.MeshBasicNodeMaterial {
    const U = this.u, waves = uniformArray(whiteSet(NW, 415, 670).map((q) => new THREE.Vector4(q.c.r, q.c.g, q.c.b, q.nm)), 'vec4'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation });
    m.colorNode = Fn(() => {
      const p = U.inv.mul(vec4(positionWorld, 1)).xyz.toVar(), o = U.inv.mul(vec4(cameraPosition, 1)).xyz.toVar(), d = p.sub(o).toVar(), at = (z: number) => p.xy.add(d.xy.mul(float(z).sub(p.z).div(min(d.z, -1e-3)))).sub(vec2(0, CY)), inside = (q: N, r: number) => { const v = length(q).toVar(), f = fwidth(v).min(0.02); return smoothstep(float(r).add(f), float(r).sub(f), v); };
      const me = p.xy.sub(vec2(k === 1 ? U.bx : 0, CY)).toVar(), theta = (i: number) => float(Math.PI / 2).sub(i === 0 ? U.ang.x : i === 1 ? U.ang.y : U.ang.z), through = vec3(0).toVar(), before = vec3(0).toVar();
      const ta = theta(k), along = me.x.mul(sin(ta)).sub(me.y.mul(cos(ta))).div(0.011), w = fwidth(along).max(0.02), r = length(me), engraved = smoothstep(float(0.06).add(w), float(0.06), abs(fract(along).sub(0.5))).mul(smoothstep(RING[k] * 0.84, RING[k] * 0.86, r)).mul(0.5).mul(smoothstep(0.8, 0.3, w));
      if (k === 0) return vec3(0.5 * (PASS + BLOCK)).mul(engraved.oneMinus());
      const qa = at(ZR[0]).toVar(), ia = inside(qa, RING[0]).toVar(), qs = at(ZS).toVar(), cs = cos(U.turn), sn = sin(U.turn), l = vec2(qs.x.mul(cs).sub(qs.y.mul(sn)), qs.x.mul(sn).add(qs.y.mul(cs))).div(RS).toVar(), qb = at(ZR[1]).sub(vec2(U.bx, 0)).toVar(), ib = inside(qb, RING[1]).toVar();
      // stress in the sample: (sigma_x - sigma_y, 2 tau) in its own axes
      const x = l.x, y = l.y, a = float(1).sub(y), b = y.add(1), r1 = x.mul(x).add(a.mul(a)).pow(2).add(2e-4), r2 = x.mul(x).add(b.mul(b)).pow(2).add(2e-4), hertz = vec2(a.pow(3).sub(a.mul(x).mul(x)).div(r1).add(b.pow(3).sub(b.mul(x).mul(x)).div(r2)).div(2), a.mul(a).mul(x).div(r1).sub(b.mul(b).mul(x).div(r2)));
      const H = 0.28, span = 0.9, beam = vec2(float(span).sub(abs(x)).max(0).mul(y).negate().mul(1.6), float(H * H).sub(y.mul(y)).mul(sign(x)).mul(0.8)).div(span * H), str = select(U.kind.lessThan(1.5), hertz, beam).toVar(), on = select(U.kind.lessThan(0.5), float(0), select(U.kind.lessThan(1.5), inside(l, 1), select(U.kind.lessThan(2.5), select(abs(x).lessThan(0.97).and(abs(y).lessThan(H)), float(1), float(0)), float(0)))).toVar();
      const mag = length(str).add(1e-6).toVar(), c0 = str.x.div(mag).toVar(), s0 = str.y.div(mag).toVar(), t2 = U.turn.mul(-2).toVar(), cT = cos(t2).toVar(), sT = sin(t2).toVar(), c2 = c0.mul(cT).sub(s0.mul(sT)).toVar(), s2 = c0.mul(sT).add(s0.mul(cT)).toVar(), px = length(fwidth(l)).min(0.05).toVar(), gamma = mag.mul(U.load).mul(NM).mul(on).toVar();
      const first = this.pol(vec4(1, 0, 0, 0), theta(0), ia).toVar();
      Loop({ start: int(0), end: int(NW), type: 'int', condition: '<', name: 'iw' }, ({ iw }: any) => {
        const q = waves.element(iw).toVar(), K = float(Math.PI * 2).div(q.w).toVar(), s = this.plate(first, c2, s2, gamma.mul(K)).toVar();
        TSL.If(U.kind.greaterThan(2.5).and(length(l).lessThan(1)), () => {
          Loop({ start: int(0), end: int(PETALS), type: 'int', condition: '<', name: 'ip' }, ({ ip }: any) => {
            const f = float(ip).toVar(), big = select(f.lessThan(6), float(1), float(0)), an = f.mul(Math.PI / 3).add(big.oneMinus().mul(Math.PI / 6)).toVar(), ca = cos(an), sa = sin(an), e = vec2(l.x.mul(ca).add(l.y.mul(sa)), l.y.mul(ca).sub(l.x.mul(sa))), g = e.sub(vec2(mix(float(0.36), float(0.56), big), 0)).div(mix(vec2(0.28, 0.2), vec2(0.4, 0.25), big));
            TSL.If(dot(g, g).lessThan(1.1), () => { const a2 = f.mod(3).sub(1).mul(0.5).add(t2), nm = mix(f.sub(6).mul(50).add(230), f.mul(105).add(430), big); s.assign(this.plate(s, cos(a2), sin(a2), K.mul(nm).mul(smoothstep(px.mul(4).add(1), px.mul(-4).add(1), dot(g, g))))); });
          });
        });
        if (k === 2) s.assign(this.pol(s, theta(1), ib));
        before.addAssign(q.rgb.mul(s.x)); through.addAssign(q.rgb.mul(this.pol(s, theta(k), float(1)).x));
      });
      const ratio = through.max(0).div(max(before, vec3(1e-5))).clamp(0, 1);
      return select(d.z.lessThan(-1e-3), ratio, vec3(0.45)).mul(engraved.oneMinus());
    })(); m.name = `polariser-${k}`; m.fog = false; return m;
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    this.root.updateWorldMatrix(true, false); this.u.inv.value.copy(this.root.matrixWorld).invert(); const k = this.kit(); this.bench(k); this.lamp(k); this.addKit(k);
    const opal = new THREE.MeshPhysicalNodeMaterial({ color: 0x2a2a28, roughness: 0.4 }), r = length(TSL.uv().sub(0.5)).mul(2); opal.emissiveNode = vec3(1, 0.955, 0.88).mul(smoothstep(1.25, 0.2, r).mul(0.5).add(0.5)).mul(1.1).mul(GLOW); opal.name = 'opal'; const lamp = new THREE.Mesh(new THREE.CircleGeometry(LR, 72), opal); lamp.position.set(0, CY, ZL); this.add(lamp);
    for (let i = 0; i < 3; i++) this.ring(i);
    this.add(this.holder); this.holder.position.set(0, CY, ZS); this.makeSamples();
    const n = this.kit(); n.box('enamelRed', 0.0028, 0.05, 0.0014, [0, 0.02, 0], { bevel: 0 }); n.cyl('brass', 0.006, 0.004, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); this.needle.add(n.build('needle')); this.needle.position.set(-0.5, TOP + 0.16, 0.222); this.needle.rotation.order = 'YXZ'; this.needle.rotation.x = -0.25; this.add(this.needle); this.apply();
  }
  private bench(k: ModelKit): void {
    k.cabinet(1.74, TOP, 0.86, [0.08, 0, -0.12], { body: 'walnut', top: 'marbleBlack' }); for (const s of [-1, 1]) { k.rod('steel', [s * 0.09, TOP + 0.034, -0.34], [s * 0.09, TOP + 0.034, 0.27], 0.009); for (const z of [-0.335, 0.265]) k.box('brass', 0.034, 0.048, 0.022, [s * 0.09, TOP + 0.024, z], { bevel: 0.003 }); }
    for (const z of [-0.035, 0.035]) { k.rod('steel', [-0.14, TOP + 0.066, ZR[1] + z], [OUT + 0.12, TOP + 0.066, ZR[1] + z], 0.007); } for (const x of [-0.14, OUT + 0.12]) k.box('brass', 0.02, 0.08, 0.1, [x, TOP + 0.04, ZR[1]], { bevel: 0.003 });
    for (const i of [0, 2]) { const R = RING[i] * 1.12; k.box('brass', 0.23, 0.03, 0.05, [0, TOP + 0.034, ZR[i]], { bevel: 0.004 }); k.lathe('brass', [[0.026, TOP + 0.049], [0.024, TOP + 0.06], [0.013, TOP + 0.075], [0.012, CY - R - 0.03], [0.02, CY - R - 0.015], [0.02, CY - R + 0.004]], [0, 0, ZR[i]], { seg: 24 }); }
    const g = k.at(-0.5, TOP + 0.16, 0.2, -0.25, 0, 0); g.gaugeCase(0.085); dialTicks(g, 0.074, 11, [0, 0, 0.0025], { arc: 4.2, mat: 'black', len: 0.008 }); [0, 10, 20, 30, 40, 50].forEach((v, i) => { const a = Math.PI / 2 + 2.1 - (i / 5) * 4.2; g.label(String(v), [Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0.0025], 0.013, { color: '#1c1c1c' }); }); g.label(L('% СВЕТА', '% OF LIGHT'), [0, -0.034, 0.0025], 0.011, { color: '#1c1c1c', weight: 700 }); k.lathe('brass', [[0.05, TOP], [0.05, TOP + 0.01], [0.016, TOP + 0.026], [0.012, TOP + 0.08]], [-0.5, 0, 0.18], { seg: 28 }); k.cable([-0.5, TOP + 0.12, 0.17], [-0.1, TOP + 0.012, 0.21], 0.06, 0.004);
    k.box('brass', 0.5, 0.05, 0.004, [0.06, TOP - 0.1, 0.325], { bevel: 0.001 }); k.box('enamelBlack', 0.485, 0.037, 0.005, [0.06, TOP - 0.1, 0.326], { bevel: 0.001 }); k.label(L('ТЬМА ПЛЮС ТЬМА ПЛЮС ФИЛЬТР = СВЕТ', 'DARK PLUS A FILTER MAKES LIGHT'), [0.06, TOP - 0.1, 0.3292], 0.022, { font: 'serif', weight: 700 });
  }
  private lamp(k: ModelKit): void {
    k.lathe('brassDark', [[0, -0.15], [LR * 0.7, -0.15], [LR + 0.01, -0.11], [LR + 0.03, -0.06], [LR + 0.03, -0.01]], [0, CY, ZL], { r: [Math.PI / 2, 0, 0], seg: 72 }); k.lathe('brass', [[LR + 0.03, -0.012], [LR + 0.05, -0.004], [LR + 0.05, 0.014], [LR + 0.03, 0.024], [LR, 0.02], [LR - 0.005, 0.002]], [0, CY, ZL], { r: [Math.PI / 2, 0, 0], seg: 72 });
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; k.screw([Math.cos(a) * (LR + 0.036), CY + Math.sin(a) * (LR + 0.036), ZL + 0.02], [Math.PI / 2, 0, 0], 0.008, 'steel'); }
    k.lathe('brassDark', [[0.05, 0], [0.05, 0.06], [0.062, 0.065], [0.062, 0.075], [0.075, 0.08], [0.045, 0.11], [0, 0.115]], [0, CY + LR + 0.015, ZL - 0.07], { seg: 32 }); for (const s of [-1, 1]) { k.box('brass', 0.05, 0.12, 0.09, [s * 0.16, TOP + 0.06, ZL - 0.06], { bevel: 0.006 }); k.rod('brass', [s * 0.16, TOP + 0.1, ZL - 0.06], [s * 0.2, CY - LR + 0.04, ZL - 0.06], 0.016); }
  }
  private ring(i: number): void {
    const R = RING[i], g = this.rings[i], k = this.kit(), q: { r: [number, number, number] } = { r: [Math.PI / 2, 0, 0] }; k.lathe('brass', [[R, -0.012], [R * 1.1, -0.012], [R * 1.12, -0.006], [R * 1.12, 0.004], [R * 1.1, 0.009], [R * 1.015, 0.009], [R, 0.004], [R, -0.012]], [0, 0, 0], { ...q, seg: 72 });
    dialTicks(k, R * 1.1, 72, [0, 0, 0.0094], { mat: 'black', len: R * 0.026, major: 9 }); for (const a of [0, Math.PI]) { const c = Math.cos(a), s = k.at(0, c * R * 1.16, 0); s.knob('enamelBlack', 0.015, 0.03, [0, a ? -0.005 : 0.005, 0], [a, 0, 0]); k.box('enamelRed', R * 0.03, R * 0.085, 0.002, [0, c * R * 1.055, 0.0098], { bevel: 0 }); }
    g.add(k.build(`ring-${i}`)); const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 1.004, 64), this.factor(i)); disc.renderOrder = 2 + i * 2; g.add(disc);
    if (i === 1) { const f = this.kit(), b = TOP + 0.066 - CY, e = R * 1.12; f.box('brassDark', 0.09, 0.034, 0.11, [0, b, 0], { bevel: 0.005 }); f.lathe('brass', [[0.022, b + 0.016], [0.011, b + 0.03], [0.01, -e - 0.03], [0.018, -e - 0.015], [0.018, -e + 0.003]], [0, 0, 0], { seg: 24 }); f.knob('enamelRed', 0.022, 0.026, [0, b, 0.055], [Math.PI / 2, 0, 0]); this.slide.add(f.build('slide')); this.slide.position.set(0, CY, ZR[1]); this.slide.add(g); this.add(this.slide); const grip = new THREE.Object3D(); grip.position.set(0, b, 0.06); this.slide.add(grip); this.touch({ object: grip, radius: 0.07, cursor: 'press', hint: L('вставить или убрать', 'slide in or out'), onPress: () => { this.params.set('middle', !this.params.bool('middle')); this.ctx.consoles.markDirty(this); } }); }
    else { g.position.set(0, CY, ZR[i]); this.add(g); }
    const key = 'abc'[i]; this.turnable(g, i === 0 ? R * 1.2 : R * 1.18, i === 0 ? L('задний поляризатор', 'back polariser') : i === 1 ? L('средний поляризатор', 'middle polariser') : L('передний поляризатор', 'front polariser'), (r) => { const v = this.num(key) + r / RAD; this.params.set(key, v > 90 ? v - 180 : v < -90 ? v + 180 : v); this.ctx.consoles.markDirty(this); });
  }
  private makeSamples(): void {
    const clear = solidGlass(0x1a2c30, { body: 0.05, rim: 0.3, name: 'sample' }), q: { r: [number, number, number] } = { r: [Math.PI / 2, 0, 0] }, P = RS * 1.16, press = (k: ModelKit, low: number, high: number, feet: number[]) => { for (const s of [-1, 1]) k.rod('steel', [s * P, -RS * 1.2, 0], [s * P, RS * 1.28, 0], 0.0075); k.box('steelDark', P * 2 + 0.04, 0.03, 0.04, [0, -RS * 1.2, 0], { bevel: 0.004 }); k.box('steelDark', P * 2 + 0.04, 0.026, 0.036, [0, RS * 1.22, 0], { bevel: 0.004 }); for (const x of feet) k.lathe('steel', [[0.01, -RS * 1.2 + 0.012], [0.01, low - 0.01], [0.004, low]], [x, 0, 0], { seg: 18 }); const g = new THREE.Group(), s = this.kit(); s.lathe('steel', [[0.003, high], [0.0075, high + 0.008], [0.0075, RS * 1.36]], [0, 0, 0], { seg: 18 }); s.torus('steel', 0.0075, 0.0012, [0, RS * 1.3, 0]); s.knob('brass', 0.026, 0.022, [0, RS * 1.36, 0]); s.box('brass', 0.1, 0.008, 0.008, [0, RS * 1.42, 0], { bevel: 0.002 }); g.add(s.build('screw')); this.screw.push(g); return g; };
    const arm = (k: ModelKit) => { k.rod('brass', [P + 0.005, 0, 0], [P + 0.06, 0, 0], 0.005); };
    let k = this.kit(); k.cyl(clear, RS, 0.012, [0, 0, 0], { ...q, seg: 64 }); const s1 = press(k, -RS, RS, [0]); arm(k); const a = k.build('disc'); a.add(s1);
    k = this.kit(); k.box(clear, RS * 1.94, RS * 0.56, 0.012, [0, 0, 0], { bevel: 0.001 }); const s2 = press(k, -RS * 0.28, RS * 0.28, [-RS * 0.9, RS * 0.9]); const b = k.build('beam'); b.add(s2);
    k = this.kit(); k.cyl(clear, RS, 0.005, [0, 0, 0], { ...q, seg: 64 }); k.torus('brass', RS * 1.015, 0.006, [0, 0, 0], { ...q, seg: 64, sides: 10 }); const c = k.build('rose'); this.samples = [a, b, c]; this.holder.add(a, b, c);
    const st = this.kit(), z = ZS; st.box('steelDark', 0.22, 0.024, 0.04, [0, TOP + 0.034, z], { bevel: 0.004 }); for (const s of [-1, 1]) st.rod('steel', [s * 0.1, TOP + 0.04, z - 0.02], [s * 0.1, CY - RS * 1.5, z - 0.02], 0.005); this.holderPost = this.add(st.build('holder'));
    this.grips.push(this.turnable(this.holder, RS * 1.45, L('образец: вращать', 'sample: turn'), (r) => { const v = this.num('turn') + r / RAD; this.params.set('turn', v > 90 ? v - 180 : v < -90 ? v + 180 : v); this.ctx.consoles.markDirty(this); }));
  }
  private holderPost!: THREE.Object3D;

  // ------------------------------------------------------------ life
  private apply(): void { const k = KINDS.indexOf(this.params.str('sample')), U = this.u; U.kind.value = k; U.load.value = this.num('load'); U.turn.value = this.num('turn') * RAD; this.samples.forEach((s, i) => (s.visible = i === k - 1)); this.holderPost.visible = k > 0; this.grips[0].enabled = k > 0; this.holder.rotation.z = -this.num('turn') * RAD; for (const s of this.screw) s.rotation.y = this.num('load') * 4; }
  protected onParam(key: string, v: ParamValue): void { if (key === 'sample' && v !== 'none' && this.params.bool('middle')) { this.params.set('middle', false); this.ctx.consoles.markDirty(this); } this.apply(); }
  protected onReset(): void { this.spun = 0; this.apply(); }
  protected getState(): unknown { return { r: +this.spun.toFixed(2), m: this.params.bool('middle') }; }
  protected setState(v: any): void { if (Number.isFinite(v?.r)) this.spun = v.r; if (typeof v?.m === 'boolean') this.params.set('middle', v.m); }
  protected tick(dt: number): void { this.spun = (this.spun + this.num('spin') * dt) % 180; }
  protected frame(dt: number, _i: FrameInfo): void {
    const k = 1 - Math.exp(-6 * dt), goal = this.params.bool('middle') ? 0 : OUT; this.bx += (goal - this.bx) * k; if (Math.abs(goal - this.bx) < 1e-4) this.bx = goal; this.slide.position.x = this.bx; this.u.bx.value = this.bx;
    const out = !this.params.bool('middle'), a = this.num('a'), b = this.num('b') + (out ? 0 : this.spun), c = this.num('c') + (out ? this.spun : 0); this.u.ang.value.set(a * RAD, b * RAD, c * RAD); [a, b, c].forEach((v, i) => (this.rings[i].rotation.z = -v * RAD));
    let s: Stokes = polariser([1, 0, 0, 0], a * RAD, PASS, BLOCK); if (Math.abs(this.bx) < RING[1]) s = polariser(s, b * RAD, PASS, BLOCK); s = polariser(s, c * RAD, PASS, BLOCK); this.reading += (s[0] * 100 - this.reading) * (1 - Math.exp(-5 * dt)); this.needle.rotation.z = 2.1 - (Math.min(50, this.reading) / 50) * 4.2;
  }
}
