import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { density, fringe, poisson, Sampler, visibility, type Slits } from '../../science/doubleSlit';
import { Sparks } from '../../visual/lines';
import { wavelengthColor } from '../../visual/color';
import { INK, Plot, type Screen } from '../../visual/screen';
import type { ModelKit } from '../../geometry/kit';
import { coil, HitPlate, lampMaterial, Lab, num, phosphor, porthole, rack, TAU, ticks, valve, whole, write } from './parts';

const { Fn, uniform, uv, vec2, vec3, float, abs, sin, cos, sign, exp, fwidth, smoothstep, dot } = TSL;
/** Plane of the slits, height of the beam, width of the picture (metres and the millimetres it stands for), enlargement of the slit plate. */
const ZS = 1.0, BY = 1.0, W = 2.8, MM = 60, ZOOM = W / (MM * 1e-3), PLATE = 2000, H = 0.96, CY = 1.43, BINS = 120;

/** The double slit at full length: source, slits, the amplitude in between and a wall on which single hits build up the pattern. */
export class DoubleSlit extends Lab {
  private u = { Ds: uniform(0.3), As: uniform(0.08), lam: uniform(0.04), dist: uniform(2.2), V: uniform(1), D: uniform(0), o: uniform(new THREE.Vector2(1, 1)), tint: uniform(new THREE.Color()), phase: uniform(0), on: uniform(1) };
  private plate = new HitPlate(704, 244); private bins = new Float64Array(BINS); private sampler!: Sampler; private flashes!: Sparks; private ring: { x: number; y: number; t: number }[] = []; private chart!: Screen;
  private carriage = new THREE.Group(); private jaws: THREE.Mesh[] = []; private sheet!: THREE.Mesh; private needle!: THREE.Group; private gate = lampMaterial(0xffc46a, 0); private bulb = lampMaterial(0x66ffcc, 2); private L = 2.2; private rest = 0; private count = 0; private click = 0; private dirty = true;
  constructor() {
    super({
      id: 'double-slit', wing: 'quantum', title: L('Две щели', 'The double slit'), category: 'exact', size: { w: 3.0, d: 5.0, h: 2.5 }, spot: 0.18, console: { x: 1.72, z: 0.75, rot: -0.85 }, view: { x: 0.78, z: 2.05, look: 1.2 }, sound: { kind: 'hum', gain: 0.16, pitch: 1 },
      card: {
        summary: L('Свет слаб настолько, что частицы летят по одной. Каждая оставляет одну точку в случайном месте, но точки складываются в полосы, будто каждая частица знала про обе щели.', 'The light is so faint that particles come one at a time. Each leaves a single dot at a random place, yet the dots add up to stripes, as if every particle knew about both slits.'),
        change: L('Длину волны, ширину щелей и расстояние между ними. Экран катается по рельсам рукой. Латунная стрелка у щелей включает датчик пути: от «не знаю» до «знаю точно».', 'The wavelength, the width of the slits and the gap between them. The screen rolls on its rails by hand. The brass pointer at the slits turns on a path detector, from “no idea” to “certain”.'),
        observe: L('При одной частице в секунду картины нет, есть только случай. После тысячи точек видны полосы. Чем больше датчик узнаёт о пути, тем бледнее полосы: V² + D² = 1. Закройте одну щель, и в тёмных местах станет светлее.', 'At one particle per second there is no picture, only chance. After a thousand dots the stripes appear. The more the detector learns about the path, the paler they get: V² + D² = 1. Close one slit and the dark places become brighter.'),
        math: L('ψ = ψ₁ + ψ₂ (интегралы Френеля)\nP(x) = |ψ₁|² + |ψ₂|² + 2V·Re(ψ₁*ψ₂)\nВдали: P ~ sinc²(πax/λL)·\n     (1 + V·cos(2πdx/λL))\nШаг полос: λL/d\nV² + D² = 1', 'ψ = ψ₁ + ψ₂ (Fresnel integrals)\nP(x) = |ψ₁|² + |ψ₂|² + 2V·Re(ψ₁*ψ₂)\nFar away: P ~ sinc²(πax/λL)·\n     (1 + V·cos(2πdx/λL))\nFringe spacing: λL/d\nV² + D² = 1'),
        limits: L('Точки разбросаны точно по формуле. Светящаяся плоскость показывает амплитуду вероятности: в настоящем зале её не увидеть, видны только попадания. Поперёк луча всё увеличено: картина в 47 раз, щели в 2000, гребни волны нарисованы крупнее и медленнее.', 'The dots follow the formula exactly. The glowing sheet shows the probability amplitude: in a real laboratory nobody sees it, only the hits are visible. Across the beam everything is enlarged: the picture 47 times, the slits 2000 times, and the crests are drawn larger and slower.'),
      },
      params: {
        nm: { type: 'number', label: L('Длина волны', 'Wavelength'), min: 420, max: 680, default: 520, step: 1, unit: L('нм', 'nm'), digits: 0 },
        a: { type: 'number', label: L('Ширина щели', 'Slit width'), min: 10, max: 80, default: 36, step: 1, unit: L('мкм', 'µm'), digits: 0 },
        d: { type: 'number', label: L('Между щелями', 'Slit gap'), min: 90, max: 260, default: 150, step: 1, unit: L('мкм', 'µm'), digits: 0 },
        L: { type: 'number', label: L('До экрана', 'To the screen'), min: 1, max: 2.9, default: 2.4, unit: L('м', 'm'), digits: 2 },
        rate: { type: 'number', label: L('Частиц в сек.', 'Particles / s'), min: 1, max: 5000, default: 160, log: true, digits: 0 },
        D: { type: 'number', label: L('Датчик пути D', 'Path detector'), min: 0, max: 1, default: 0, digits: 2 },
        open: { type: 'enum', label: L('Открыты', 'Open'), default: 'both', options: [{ value: 'both', label: L('обе', 'both') }, { value: 'left', label: L('левая', 'left') }, { value: 'right', label: L('правая', 'right') }] },
        wave: { type: 'bool', label: L('Амплитуда', 'Amplitude'), default: true },
        clear: { type: 'action', label: L('Новый экран', 'New screen'), color: 0x2f7f86 },
      },
    });
  }
  private get slits(): Slits { return { nm: this.num('nm'), a: this.num('a'), d: this.num('d'), L: this.num('L'), open: this.params.str('open') as Slits['open'] }; }

  /** |psi|^2 between the plate and the screen with slow crests, from Fresnel integrals evaluated per pixel. */
  private waveMaterial(): THREE.MeshBasicNodeMaterial {
    const { Ds, As, lam, dist, V, D, o, tint, phase, on } = this.u, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const F = Fn(([w]: N[]) => { const a = abs(w).toVar(), f = a.mul(0.926).add(1).div(a.mul(1.792).add(2).add(a.mul(a).mul(3.104))), g = float(1).div(a.mul(4.142).add(2).add(a.mul(a).mul(3.492)).add(a.mul(a).mul(a).mul(6.67))), p = a.mul(a).mul(Math.PI / 2).toVar(); return vec2(float(0.5).add(f.mul(sin(p))).sub(g.mul(cos(p))), float(0.5).sub(f.mul(cos(p))).sub(g.mul(sin(p)))).mul(sign(w)); });
    m.colorNode = Fn(() => {
      const x = uv().x.sub(0.5).mul(W).toVar(), z = uv().y.mul(dist).max(0.004).toVar(), k = float(2).div(lam.mul(z)).sqrt().toVar(), h = As.mul(0.5), c = Ds.mul(0.5), q = z.div(lam).sub(phase).mul(TAU).sub(Math.PI / 4).toVar(), cs = vec2(cos(q), sin(q)).toVar();
      const slit = (x0: N): N => { const r = F(k.mul(x0.add(h).sub(x))).sub(F(k.mul(x0.sub(h).sub(x)))).mul(Math.SQRT1_2).toVar(); return vec2(r.x.mul(cs.x).sub(r.y.mul(cs.y)), r.x.mul(cs.y).add(r.y.mul(cs.x))); };
      const p = slit(c.negate()).mul(o.x).toVar(), s = slit(c).mul(o.y).toVar(), A = p.add(s.mul(V)).toVar(), B = s.mul(D).toVar(), rho = dot(A, A).add(dot(B, B)).toVar(), crest = A.x.mul(A.x).add(B.x.mul(B.x)).div(rho.max(1e-6)), fade = smoothstep(0.55, 0.2, fwidth(z).div(lam)), b = float(1).sub(exp(rho.mul(z.mul(11).add(0.6)).negate())).toVar();
      const side = smoothstep(0, 0.05, uv().x).mul(smoothstep(1, 0.95, uv().x)); return tint.mul(b.mul(TSL.mix(float(0.5), crest, fade.mul(0.9))).mul(1.25).add(b.mul(0.05))).add(vec3(1).mul(b.mul(b).mul(crest).mul(0.06))).mul(side).mul(on).mul(GLOW);
    })(); m.name = 'amplitude'; return m;
  }
  protected build(): void {
    const k = this.kit(), lib = this.ctx.lib; this.bench(k); this.source(k); this.plateStand(k); this.addKit(k);
    const g = new THREE.PlaneGeometry(W, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.5); this.sheet = new THREE.Mesh(g, this.waveMaterial()); this.sheet.position.set(0, BY, ZS - 0.02); this.sheet.renderOrder = 6; this.add(this.sheet);
    // short plane wave between the nozzle and the slits
    const pm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); pm.colorNode = Fn(() => { const r = uv().toVar(), w = r.y.mul(0.42).add(0.06), x = abs(r.x.sub(0.5)), e = smoothstep(w, w.mul(0.75), x), c = sin(r.y.mul(0.42).div(this.u.lam).sub(this.u.phase).mul(TAU).sub(x.mul(x).mul(6))).mul(0.5).add(0.5); return this.u.tint.mul(e).mul(c.mul(0.5).add(0.12)).mul(this.u.on).mul(GLOW).mul(0.8); })(); const pre = new THREE.PlaneGeometry(1, 0.42); pre.rotateX(-Math.PI / 2); const pmsh = new THREE.Mesh(pre, pm); pmsh.position.set(0, BY, ZS + 0.23); pmsh.renderOrder = 6; this.add(pmsh);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.44, 0.012), lib.get('steelDark')); m.castShadow = true; m.position.set(0, BY + 0.04, ZS); this.add(m); this.jaws.push(m); }
    this.buildScreen(); this.needle = this.pointer(0.205, [0.665, 1.035, ZS + 0.075]); const hold = new THREE.Object3D(); hold.position.set(0.77, 1.14, ZS + 0.08); this.add(hold);
    this.turnable(hold, 0.15, L('датчик пути: сколько он знает', 'path detector: how much it knows'), (r) => this.put('D', this.num('D') + r * 0.35)); this.defer(() => { this.plate.dispose(); this.flashes.dispose(); });
    this.glow(0x66d8c8, 0.5, 2.2, [0, 1.35, 0.1]); this.retune(); this.L = this.num('L');
  }
  private bench(k: ModelKit): void {
    for (const s of [-1, 1]) { k.box('steelDark', 0.07, 0.11, 4.9, [s * 0.25, 0.665, 0.05], { bevel: 0.006 }); k.box('steel', 0.03, 0.018, 4.9, [s * 0.25, 0.729, 0.05], { bevel: 0.004 }); k.box('brass', 0.004, 0.02, 4.6, [s * 0.287, 0.69, 0.05], { bevel: 0.001 }); for (let i = 0; i < 12; i++) k.hexBolt([s * 0.2855, 0.64, -2.2 + i * 0.41], [0, 0, (-s * Math.PI) / 2], 0.009); }
    for (let i = 0; i <= 40; i++) { const z = ZS - i * 0.1; if (z < -2.3) break; k.box('black', 0.001, i % 5 ? 0.008 : 0.016, 0.0016, [0.2895, 0.69, z], { bevel: 0 }); if (i % 10 === 0 && i) k.label(`${i / 10}`, [0.2905, 0.665, z], 0.022, { r: [0, Math.PI / 2, 0], color: '#e9d7a8' }); }
    for (const z of [2.2, 0.35, -1.95]) { for (const s of [-1, 1]) { k.extrude('iron', [[0, 0], [0.16, 0], [0.16, 0.04], [0.085, 0.09], [0.06, 0.3], [0.075, 0.55], [0.12, 0.61], [0, 0.61]], 0.07, [s * 0.21, 0, z + (s > 0 ? -0.035 : 0.035)], { bevel: 0.006, r: [0, s > 0 ? 0 : Math.PI, 0] }); k.box('iron', 0.2, 0.025, 0.16, [s * 0.29, 0.0125, z], { bevel: 0.006 }); for (const q of [-1, 1]) k.hexBolt([s * 0.35, 0.025, z + q * 0.055], [0, 0, 0], 0.011); } k.box('iron', 0.46, 0.06, 0.05, [0, 0.35, z], { bevel: 0.008 }); k.collider('box', [0, 0.36, z], [0.78, 0.72, 0.2]); }
    k.collider('box', [0, 0.62, 0.05], [0.6, 0.22, 4.9]);
  }
  private source(k: ModelKit): void {
    const z = 1.98, a = k.at(0, BY, z, Math.PI / 2, 0, 0); // axis along the beam, local +Y towards the visitor
    a.lathe('enamelGreen', [[0, -0.36], [0.03, -0.36], [0.115, -0.31], [0.115, 0.2], [0.1, 0.235], [0, 0.24]], [0, 0, 0], { seg: 56 }); for (const y of [-0.3, 0.2]) a.lathe('brass', [[0.11, y - 0.015], [0.145, y - 0.015], [0.148, y], [0.145, y + 0.015], [0.11, y + 0.015]], [0, 0, 0], { seg: 56 }); for (const y of [-0.3, 0.2]) for (let i = 0; i < 10; i++) { const q = (i / 10) * TAU; a.hexBolt([Math.cos(q) * 0.131, y + 0.015, Math.sin(q) * 0.131], [0, 0, 0], 0.008); }
    for (const y of [-0.21, -0.08]) coil(a.at(0, y, 0), 0.115, 0.168, 0.085, { turns: 8 }); a.lathe('brass', [[0.03, -0.37], [0.042, -0.37], [0.042, -0.45], [0.05, -0.46], [0.05, -0.5], [0.028, -0.52], [0.02, -0.52], [0.02, -0.37]], [0, 0, 0], { seg: 36 }); a.cyl(this.bulb.m, 0.02, 0.002, [0, -0.512, 0]);
    porthole(k, 0.052, [0.109, BY, z + 0.075], [0, Math.PI / 2, 0]); k.sphere(this.bulb.m, 0.026, [0.085, BY, z + 0.075], 16); k.cyl('brass', 0.07, 0.03, [0, BY, z + 0.25], { r: [Math.PI / 2, 0, 0], seg: 40 }); k.knob('brassDark', 0.035, 0.03, [0, BY, z + 0.262], [Math.PI / 2, 0, 0]); k.label(L('ИСТОЧНИК', 'SOURCE'), [0, BY + 0.052, z + 0.266], 0.014, { font: 'serif' });
    for (const q of [-0.26, 0.17]) { k.box('steelDark', 0.5, 0.03, 0.09, [0, 0.752, z + q], { bevel: 0.005 }); k.extrude('steelDark', [[-0.13, 0], [0.13, 0], [0.11, 0.17], [0.09, 0.13], [0, 0.1], [-0.09, 0.13], [-0.11, 0.17]], 0.05, [0, 0.765, z + q - 0.025], { bevel: 0.004 }); }
    const R = k.at(-0.62, 0, 1.62); rack(R, 0.42, 0.74, 0.56, [0, 0, 0], 'enamelGreen'); for (let i = 0; i < 6; i++) valve(R, this.ctx.lib, [-0.13 + (i % 3) * 0.13, 0.74, -0.14 + Math.floor(i / 3) * 0.16], 1.25); R.box('brassDark', 0.36, 0.008, 0.42, [0, 0.743, -0.04], { bevel: 0.002 });
    for (const x of [-0.09, 0.09]) { R.gaugeCase(0.062, [x, 0.52, 0.31]); ticks(R, 0.054, 21, [x, 0.52, 0.3125], { arc: 3.6, mat: 'black' }); R.extrude('enamelRed', [[-0.002, -0.01], [0.002, -0.01], [0.0006, 0.046], [-0.0006, 0.046]], 0.001, [x, 0.52, 0.3135], { bevel: 0, r: [0, 0, x > 0 ? -0.6 : 0.3] }); } for (let i = 0; i < 4; i++) R.knob('enamelBlack', 0.017, 0.02, [-0.12 + i * 0.08, 0.34, 0.285], [Math.PI / 2, 0, 0]); R.label(L('ПИТАНИЕ ЛАМПЫ', 'LAMP SUPPLY'), [0, 0.24, 0.2865], 0.022, { weight: 700 });
    k.tube('rubber', [[-0.5, 0.76, 1.8], [-0.44, 0.95, 1.95], [-0.25, 1.12, 2.1], [-0.09, 1.07, 2.12]], 0.009, { smooth: 24 }); k.tube('leatherRed', [[-0.55, 0.76, 1.85], [-0.5, 1.02, 2.02], [-0.25, 1.2, 2.14], [-0.06, 1.1, 2.15]], 0.007, { smooth: 24 });
  }
  private plateStand(k: ModelKit): void {
    const y = BY + 0.04; for (const s of [-1, 1]) { k.box('brass', 0.035, 0.52, 0.045, [s * 0.5, y, ZS], { bevel: 0.006 }); k.box('brass', 1.035, 0.035, 0.045, [0, y + s * 0.2425, ZS], { bevel: 0.006 }); for (const q of [-1, 1]) k.screw([s * 0.5, y + q * 0.2425, ZS + 0.023], [Math.PI / 2, 0, 0], 0.008, 'steel'); }
    k.box('steelDark', 0.5, 0.03, 0.12, [0, 0.752, ZS], { bevel: 0.005 }); k.label(L('ДВЕ ЩЕЛИ', 'TWO SLITS'), [0, y + 0.2425, ZS + 0.0235], 0.024, { font: 'serif', color: '#2a1c0a' });
    // path detector: a lamp at each slit and the quarter circle of D and V
    for (const s of [-1, 1]) { k.cyl('brass', 0.016, 0.05, [s * 0.15, y + 0.28, ZS - 0.03], { seg: 20 }); k.sphere(this.gate.m, 0.0155, [s * 0.15, y + 0.312, ZS - 0.03], 16); }
    const x = 0.63, b = 1.0, z = ZS + 0.06; k.box('brass', 0.3, 0.3, 0.012, [x + 0.14, b + 0.14, z], { bevel: 0.006 }); k.box('enamelCream', 0.276, 0.276, 0.004, [x + 0.14, b + 0.14, z + 0.006], { bevel: 0.001 }); k.box('brass', 0.13, 0.03, 0.03, [0.56, y, ZS + 0.02], { bevel: 0.004 });
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * (Math.PI / 2); k.box('black', i % 3 ? 0.01 : 0.02, 0.0016, 0.0006, [x + 0.035 + Math.cos(a) * 0.215, b + 0.035 + Math.sin(a) * 0.215, z + 0.0085], { r: [0, 0, a], bevel: 0 }); }
    for (const v of [0, 1]) k.box('black', v ? 0.0014 : 0.22, v ? 0.22 : 0.0014, 0.0006, [x + 0.035 + (v ? 0 : 0.11), b + 0.035 + (v ? 0.11 : 0), z + 0.0085], { bevel: 0 }); k.label(L('D, знание пути', 'D, path known'), [x + 0.155, b + 0.018, z + 0.0088], 0.026, { color: '#2a1c0a' }); k.label(L('V, полосы', 'V, fringes'), [x + 0.019, b + 0.15, z + 0.0088], 0.026, { color: '#2a1c0a', r: [0, 0, Math.PI / 2] }); k.label('V² + D² = 1', [x + 0.2, b + 0.255, z + 0.0088], 0.028, { color: '#7a2416', font: 'serif' });
    k.label(L('Светящаяся плоскость: амплитуда вероятности, а не след частицы', 'The glowing sheet is a probability amplitude, not the track of a particle'), [0.2905, 0.62, -0.35], 0.034, { r: [0, Math.PI / 2, 0], font: 'serif', italic: true });
  }
  private buildScreen(): void {
    const k = this.kit(), y0 = CY - H / 2, h2 = 0.42, y2 = CY + H / 2 + 0.05 + h2 / 2, top = y2 + h2 / 2 + 0.03; for (const s of [-1, 1]) { k.box('brass', 0.045, top - 0.83, 0.06, [s * (W / 2 + 0.028), (top + 0.83) / 2, -0.01], { bevel: 0.008 }); k.sphere('brass', 0.03, [s * (W / 2 + 0.028), top + 0.03, -0.01], 18); k.lathe('brass', [[0.02, 0], [0.026, 0.01], [0.02, 0.02]], [s * (W / 2 + 0.028), top, -0.01], { seg: 24 }); }
    for (const y of [y0 - 0.022, CY + H / 2 + 0.025, top - 0.008]) k.box('brass', W + 0.06, 0.04, 0.05, [0, y, -0.01], { bevel: 0.006 }); k.box('enamelBlack', W, H, 0.03, [0, CY, -0.03], { bevel: 0 }); k.box('enamelBlack', W, h2, 0.03, [0, y2, -0.03], { bevel: 0 });
    for (const s of [-1, 1]) { k.rod('steelDark', [s * 0.25, 0.79, 0], [s * 0.95, y0 - 0.02, -0.02], 0.014); k.box('steelDark', 0.1, 0.07, 0.34, [s * 0.25, 0.79, -0.05], { bevel: 0.008 }); for (const z of [-0.16, 0.06]) k.cyl('steel', 0.03, 0.028, [s * 0.25, 0.765, z], { r: [0, 0, Math.PI / 2], seg: 24 }); k.rod('steelDark', [s * 0.25, 0.8, -0.18], [s * 0.6, CY + 0.2, -0.05], 0.011); } k.box('steelDark', 0.5, 0.04, 0.05, [0, 0.8, -0.05], { bevel: 0.006 });
    k.lathe('brass', [[0.012, -0.05], [0.02, -0.04], [0.013, 0], [0.02, 0.04], [0.012, 0.05]], [W / 2 + 0.09, 1.12, 0.02], { seg: 20 }); for (const y of [1.07, 1.17]) k.rod('brass', [W / 2 + 0.04, y, 0], [W / 2 + 0.09, y, 0.02], 0.006); this.carriage.add(k.build('carriage')); this.add(this.carriage);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(W, H), phosphor(this.plate, this.u.tint)); s.position.y = CY; this.carriage.add(s); this.chart = this.display(W, h2, 560, 12, [0, y2, 0], [0, 0, 0], this.carriage); this.flashes = new Sparks(72); this.flashes.mesh.position.set(0, 0, 0.012); this.carriage.add(this.flashes.mesh);
    const grip = new THREE.Object3D(); grip.position.set(W / 2 + 0.09, 1.12, 0.02); this.carriage.add(grip);     this.touch({ object: grip, radius: 0.16, cursor: 'drag', hint: L('катить экран', 'roll the screen'), reach: 4, onDrag: (i) => { this.put('L', this.num('L') - i.dy * 0.006); }, onWheel: (n) => this.put('L', this.num('L') + n * 0.05) });
  }
  /** New slits mean a new plate: old dots belong to another experiment. */
  private retune(): void {
    const s = this.slits, D = this.num('D'), V = visibility(D), U = this.u; this.sampler = new Sampler(-MM / 2, MM / 2, (x) => density(s, x, V), 1400); U.lam.value = PLATE * ZOOM * s.nm * 1e-9; U.Ds.value = PLATE * s.d * 1e-6; U.As.value = PLATE * s.a * 1e-6; U.V.value = V; U.D.value = D; U.o.value.set(s.open === 'right' ? 0 : 1, s.open === 'left' ? 0 : 1); const c = wavelengthColor(s.nm); c.setRGB(c.r ** 1.5, c.g ** 1.5, c.b ** 1.5); U.tint.value.copy(c); this.bulb.tint.value.copy(c);
    const d = U.Ds.value, a = U.As.value, E = 0.485, seg = (m: THREE.Mesh, x0: number, x1: number) => { m.scale.x = Math.max(0.002, x1 - x0); m.position.x = (x0 + x1) / 2; }; const l = s.open !== 'right', r = s.open !== 'left'; seg(this.jaws[0], -E, l ? -d / 2 - a / 2 : -d / 2 + a / 2); seg(this.jaws[1], l ? -d / 2 + a / 2 : -d / 2, r ? d / 2 - a / 2 : d / 2); seg(this.jaws[2], r ? d / 2 + a / 2 : d / 2 - a / 2, E); this.clear();
  }
  private clear(): void { this.plate.clear(); this.bins.fill(0); this.count = 0; this.rest = 0; this.ring.length = 0; this.dirty = true; this.chart?.invalidate(); }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'rate' || k === 'wave') return; this.retune(); }
  protected onAction(): void { this.clear(); this.ctx.audio.blip(this.at(0, 1.3, ZS - this.L), { freq: 420, dur: 0.12, gain: 0.2, noise: true }); }
  protected onReset(): void { this.retune(); }
  protected tick(dt: number): void {
    this.u.phase.value = (this.u.phase.value + dt * 0.9) % 1; const rate = this.num('rate') * Math.min(1, this.sampler.total); let n: number;
    if (rate < 12) { this.rest -= dt * rate; n = 0; while (this.rest <= 0) { n++; this.rest += -Math.log(1 - Math.random()); } if (this.count === 0 && n === 0 && this.rest > 1.2) this.rest = 1.2; } else n = poisson(rate * dt);
    for (let i = 0; i < n; i++) { const x = this.sampler.draw(Math.random()) / MM + 0.5, y = 0.06 + 0.88 * Math.random(); this.plate.hit(x, y); this.bins[Math.min(BINS - 1, Math.max(0, Math.floor(x * BINS)))]++; this.count++; if (n < 24 || i < 10) { this.ring.push({ x: (x - 0.5) * W, y: CY + (y - 0.5) * H, t: this.time }); if (this.ring.length > 72) this.ring.shift(); } }
    if (n) { this.dirty = true; if (this.time - this.click > 0.045) { this.click = this.time; this.ctx.audio.blip(this.at(0, 1.3, ZS - this.L), { freq: 2600, dur: 0.012, gain: 0.05 + 0.12 / Math.max(1, rate / 10), noise: true, q: 5 }); } }
  }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-7 * dt), U = this.u; this.L += (this.num('L') - this.L) * k; this.carriage.position.z = ZS - this.L; U.dist.value = this.L; this.sheet.scale.z = this.L - 0.02; U.on.value += ((this.params.bool('wave') ? 1 : 0) - U.on.value) * k; this.sheet.visible = U.on.value > 0.01;
    const D = this.num('D'); this.needle.rotation.z += (-Math.PI / 2 + Math.acos(Math.min(1, D)) - this.needle.rotation.z) * k; this.gate.level.value += (D * 5 - this.gate.level.value) * k; this.bulb.level.value = 0.6 + 0.35 * Math.log10(this.num('rate') + 1); this.buttonsFrame(dt);
    if (i.tier === 'far' && i.distance > 16) return; const s = this.slits, env = this.sampler, peak = s.open === 'both' ? (env.total ? (density(s, 0, U.V.value) * MM) / env.total : 2) : 2; this.plate.flush(dt, Math.max(1, peak));
    const c = U.tint.value as THREE.Color, slow = this.num('rate') < 30 ? 1.2 : 0.4; let n = 0; for (const f of this.ring) { const a = (this.time - f.t) / slow; if (a < 0 || a > 1) continue; this.flashes.set(n, f.x, f.y, 0, 0.01 + (slow > 1 ? 0.03 : 0.018) * (1 - a) ** 3); this.flashes.color(n++, c, 3.5 * (1 - a) ** 2); } this.flashes.count = n; this.flashes.flush();
    if (this.dirty || i.distance < 4) this.chart.draw(dt, (g, w, h) => this.paint(g, w, h), i.distance < 14); this.voice?.setLevel(this.paused ? 0.2 : 0.8);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const s = this.slits, V = this.u.V.value, col = `#${(this.u.tint.value as THREE.Color).getHexString()}`, mean = this.count / BINS, top = Math.max(0.0001, ...Array.from({ length: 41 }, (_, i) => density(s, -MM / 2 + (i / 40) * MM, V)), density(s, 0, V), density(s, fringe(s) / 2, V)), scale = (top * MM) / this.sampler.total; // peak in units of the mean
    const P = new Plot(g, { x: 0, y: h * 0.17, w, h: h * 0.68 }, { min: -MM / 2, max: MM / 2 }, { min: 0, max: scale * 1.18 }); if (mean > 0) { g.fillStyle = col; g.globalAlpha = 0.55; for (let i = 0; i < BINS; i++) { const v = this.bins[i] / mean, x = (i / BINS) * w, y = P.Y(Math.min(scale * 1.18, v)); g.fillRect(x + 1, y, w / BINS - 2, P.r.y + P.r.h - y); } g.globalAlpha = 1; }
    P.fn((x) => (density(s, x, V) * MM) / this.sampler.total, INK.white, h * 0.012, 420); g.strokeStyle = INK.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(0, h * 0.85); g.lineTo(w, h * 0.85); g.stroke(); for (let mm = -25; mm <= 25; mm += 5) { const x = P.X(mm); g.beginPath(); g.moveTo(x, h * 0.85); g.lineTo(x, h * 0.88); g.stroke(); if (mm % 10 === 0) write(g, `${mm}`.replace('-', '−'), x, h * 0.935, h * 0.085, INK.text, 'center', 'mono', 500); }
    write(g, L('столбики: попадания, линия: теория', 'bars: hits, line: theory'), w * 0.012, h * 0.085, h * 0.1); write(g, `${t(L('попаданий', 'hits'))} ${whole(this.count)}`, w * 0.5, h * 0.085, h * 0.12, INK.amber, 'center'); write(g, `V = ${num(s.open === 'both' ? V : 0)}   ${t(L('шаг', 'spacing'))} ${num(fringe(s), 1)} ${t(L('мм', 'mm'))}`, w * 0.988, h * 0.085, h * 0.1, INK.teal, 'right'); this.dirty = false;
  }
}
