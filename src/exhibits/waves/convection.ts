import { breath } from '../../rendering/views';
import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type Pass } from '../../visual/field2d';
import { rampTSL } from '../../visual/color';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { RA_CRITICAL, rayleigh } from '../../science/flow';
import { Fluid } from './fluid';
import { Flames, onPane } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec2, vec3, vec4, float, length, exp, smoothstep, select, mix, hash, min, sin, normalize } = TSL;
/** Window, its centre, real depth of the oil layer it magnifies (m), steps per second. */
const W = 1.6, H = 0.62, CY = 1.36, LAYER = 0.02, RATE = 60; const VIEWS = ['heat', 'flow', 'shadow'];

/** Oil between a hot and a cold plate: it overturns in rolls, plumes and mushrooms. */
export class Convection extends Experiment {
  private fluid!: Fluid; private streak!: Field2D; private streakPass!: Pass; private view!: Field2D; private viewPass!: Pass; private due = 0; private ra = 0; private flames = new Flames(9, 0.012, 0.2, 0.75);
  private u = { b: uniform(10), flame: uniform(0), at: uniform(0), stir: uniform(new THREE.Vector4(0, 0, 0, 0)), mode: uniform(0), time: uniform(0), coil: uniform(0), rate: uniform(0.1) }; private burner = new THREE.Group(); private x = 0; private screen!: Screen; private cells = 200; private last: THREE.Vector3 | null = null;

  constructor() {
    super({
      id: 'convection', wing: 'waves', title: L('Огонь под маслом', 'Fire under the oil'), category: 'simplified', size: { w: 2.1, d: 0.75, h: 2.1 }, spot: 0.25, console: { x: 1.1, z: 0.95, rot: -0.4 }, view: { x: -0.2, z: 1.55, look: 1.3 },
      card: {
        summary: L('Снизу масло греют, сверху охлаждают. Пока разница мала, жидкость стоит и просто проводит тепло, но за неким порогом сама выстраивается во вращающиеся валы.', 'The oil is heated from below and cooled from above. While the difference is small, the liquid stands still and merely conducts heat, but beyond a certain threshold it arranges itself into turning rolls.'),
        change: L('Меняйте нагрев, вязкость и силу тяжести, даже до невесомости. Включите горелку и водите её под стеклом. Мешайте масло мышью.', 'Change the heating, the viscosity and gravity, even down to weightlessness. Switch to the burner and move it along the tank. Stir the oil with the mouse.'),
        observe: L('Чуть выше порога стоят ровные валы, сильнее нагрев, и от плит отрываются грибы горячего масла. Без тяжести всё замирает: тёплое больше не знает, где верх.', 'Just beyond the threshold there are steady rolls; with more heat, mushrooms of hot oil break off the plate. Without gravity all motion dies: the warm oil no longer knows where up is.'),
        math: L('Ra = g·α·ΔT·h³ / (ν·κ)\nПорог для двух твёрдых плит: Ra ≈ 1708\nШирина пары валов у порога: 2,02·h\n∂T/∂t + (v·∇)T = κ∇²T', 'Ra = g·α·ΔT·h³ / (ν·κ)\nOnset between rigid plates: Ra ≈ 1708\nWidth of a pair of rolls there: 2.02·h\n∂T/∂t + (v·∇)T = κ∇²T'),
        limits: L('Показан слой силиконового масла высотой 2 см, увеличенный в тридцать раз и ускоренный. Расчёт плоский, а вязкость и теплопроводность взяты равными, поэтому число Ra верно, а инерция масла завышена.', 'You see a layer of silicone oil 2 cm high, magnified thirty times and sped up. The computation is flat, and viscosity and heat conduction are taken as equal, so Ra is right while the inertia of the oil is overstated.'),
      },
      params: {
        heat: { type: 'number', label: L('Разница', 'Difference'), min: 0, max: 40, default: 20, unit: '°C', digits: 1 },
        visc: { type: 'number', label: L('Вязкость', 'Viscosity'), min: 20, max: 2000, default: 60, log: true, unit: L('мм²/с', 'mm²/s'), digits: 0 },
        gravity: { type: 'number', label: L('Тяжесть', 'Gravity'), min: -1, max: 2.5, default: 1, unit: 'g', digits: 2 },
        source: { type: 'enum', label: L('Греть', 'Heat by'), default: 'plate', options: [{ value: 'plate', label: L('плитой', 'plate') }, { value: 'flame', label: L('горелкой', 'burner') }] },
        view: { type: 'enum', label: L('Показать', 'Show'), default: 'heat', options: [{ value: 'heat', label: L('тепло', 'heat') }, { value: 'flow', label: L('течение', 'flow') }, { value: 'shadow', label: L('тени', 'shadows') }] },
        speed: { type: 'number', label: L('Время', 'Time'), min: 0.25, max: 2, default: 1, unit: '×', digits: 2 },
        calm: { type: 'action', label: L('Успокоить', 'Let it rest') },
      },
    });
  }
  protected async build(): Promise<void> {
    const r = this.ctx.renderer, q = this.ctx.quality.simScale, w = q < 0.75 ? 224 : q > 1.2 ? 352 : 288, h = Math.round((w * H) / W / 8) * 8, U = this.u; this.cells = h;
    this.fluid = new Fluid(r, { w, h, sweeps: q < 0.75 ? 11 : 15, start: (p) => { const X = p.x.div(h), Yy = p.y.div(h); return vec4(0, 0, 0, float(0.5).sub(Yy).add(sin(X.mul(3.02)).add(sin(X.mul(5.3).add(1.7)).mul(0.6)).add(sin(X.mul(8.9).add(0.4)).mul(0.5)).mul(sin(Yy.mul(3.1416))).mul(0.02)).add(hash(p.x.add(p.y.mul(711))).sub(0.5).mul(0.02))); },
      force: (p, c) => { const d = p.sub(U.stir.xy), k = exp(d.dot(d).div(-90)); return vec2(U.stir.z.mul(k), c.mul(U.b).add(U.stir.w.mul(k))); },
      carry: (c, p) => { const fl = U.flame.greaterThan(0.5), near = exp(p.x.sub(U.at).div(h * 0.11).pow(2).negate()), hot = select(fl, near.mul(1.4), float(1)); return select(p.y.lessThan(1), mix(c, select(fl, float(0.75), float(0.5)), U.rate.mul(hot).min(0.9)), select(p.y.greaterThan(h - 1), mix(c, float(-0.5), U.rate.min(0.9)), c)); } });
    const sw = w * 2, sh = h * 2, st = (this.streak = new Field2D(r, sw, sh)), flu = this.fluid; this.streakPass = st.pass((s) => { const f = flu.field.access(flu.field.tex), p = s.xy, v = flu.velocity(f, p.mul(0.5)), b = p.sub(v.mul(flu.dt).mul(4)), n = hash(s.ij.x.add(s.ij.y.mul(1999)).add(U.time.mul(60).floor().mod(64).mul(7919))); return vec4(mix((st as any).src.sample(b.div(vec2(sw, sh))).x, n, 0.1), 0, 0, 1); });
    this.view = new Field2D(r, w, h); this.viewPass = this.view.pass((s) => { const f = flu.field.access(flu.field.tex, s.uv), a = f.at(0, 0), lap = f.at(1, 0).w.add(f.at(-1, 0).w).add(f.at(0, 1).w).add(f.at(0, -1).w).sub(a.w.mul(4)); return vec4(a.w, length(vec2(a.x.add(f.at(1, 0).x), a.y.add(f.at(0, 1).y)).mul(0.5)), lap, 1); });
    this.defer(() => { this.fluid.dispose(); this.streak.dispose(); this.view.dispose(); this.flames.dispose(); this.screen.dispose(); });
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.pane(); this.stove(); this.screen = new Screen(0.62, 0.17, 1100, 10); this.screen.mesh.position.set(0, 0.6, 0.312); this.screen.mesh.rotation.x = -0.1; this.add(this.screen.mesh); this.glow(0xff8a3c, 0.5, 1.8, [0, 0.86, 0.42]); this.apply(); for (let i = 0; i < 900; i++) { this.advance(); if (i % 12 === 11) await breath(); }
  }
  private pane(): void {
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x010204, roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.12 }), p = uv(), U = this.u, s = this.view, e = vec2(1 / this.view.w, 1 / this.view.h), v = s.sample(p).toVar(), gx = s.sample(p.add(vec2(e.x, 0))).x.sub(s.sample(p.sub(vec2(e.x, 0))).x), gy = s.sample(p.add(vec2(0, e.y))).x.sub(s.sample(p.sub(vec2(0, e.y))).x), n = normalize(vec3(gx.mul(-7), gy.mul(-7), 1)), lit = n.dot(normalize(vec3(-0.5, 0.75, 0.75))).mul(0.5).add(0.62), T = v.x.add(0.5);
    const heat = rampTSL('ember', T.mul(0.95).add(0.03)).mul(lit).add(vec3(0.01, 0.035, 0.09).mul(T.oneMinus())).add(vec3(1, 0.8, 0.5).mul(n.dot(normalize(vec3(-0.4, 0.7, 0.45))).max(0).pow(18)).mul(0.1)), g = this.streak.sample(p).x.sub(0.5).mul(5.5).add(0.5).clamp(0, 1), flow = rampTSL('ember', T.mul(0.75).add(0.12)).mul(g.mul(1.25).add(0.1)).add(vec3(0.02, 0.06, 0.12).mul(g)), shade = vec3(0.75, 0.82, 0.8).mul(float(0.55).sub(v.z.mul(7)).clamp(0.02, 1.8));
    m.emissiveNode = select(U.mode.lessThan(0.5), heat, select(U.mode.lessThan(1.5), flow, shade)).mul(0.62).mul(smoothstep(0, 0.012, min(min(p.x, p.x.oneMinus()).mul(W / H), min(p.y, p.y.oneMinus())))).mul(GLOW); m.name = 'convection-window'; const o = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); o.position.set(0, CY, 0.1); this.add(o);
    this.touch({ object: o, box: new THREE.Box3(new THREE.Vector3(-W / 2, -H / 2, -0.02), new THREE.Vector3(W / 2, H / 2, 0.02)), cursor: 'press', hint: L('мешать масло', 'stir the oil'), reach: 3, onPress: (i) => { this.last = onPane(o, i.ray); }, onDrag: (i) => { const a = onPane(o, i.ray), b = this.last; this.last = a; if (!a || !b) return; const c = this.cells / H, f = (x: number) => THREE.MathUtils.clamp(x * c * 130, -900, 900); (this.u.stir.value as THREE.Vector4).set((a.x + W / 2) * c, (a.y + H / 2) * c, f(a.x - b.x), f(a.y - b.y)); }, onRelease: () => { this.last = null; } });
  }
  private frameOf(k: ModelKit): void {
    k.cabinet(1.96, 0.8, 0.6, [0, 0, 0], { body: 'walnutGloss', top: 'marbleBlack' }); const yb = CY - H / 2, yt = CY + H / 2; screenCase(k, 0.62, 0.17, [0, 0.6, 0.31], [-0.1, 0, 0], { mat: 'brassDark', depth: 0.04 });
    k.box('copper', W + 0.14, 0.05, 0.24, [0, yb - 0.027, 0], { bevel: 0.008 }); k.box('copper', W + 0.14, 0.05, 0.24, [0, yt + 0.027, 0], { bevel: 0.008 }); k.box('black', W + 0.02, H, 0.16, [0, CY, 0.01], { bevel: 0 });
    for (const s of [-1, 1]) { const x = s * (W / 2 + 0.03); k.box('brass', 0.06, H + 0.004, 0.22, [x, CY, 0], { bevel: 0.006 }); for (const z of [-0.08, 0.08]) k.lathe('brass', [[0.032, 0.8], [0.032, 0.812], [0.014, 0.83], [0.012, yb - 0.05]], [x, 0, z], { seg: 20 }); for (let i = 0; i < 4; i++) k.hexBolt([x, yb + 0.08 + (i * (H - 0.16)) / 3, 0.11], [Math.PI / 2, 0, 0], 0.008, 'brass'); }
    // cooling pipe on top
    const pts: [number, number, number][] = []; for (let i = 0; i <= 60; i++) pts.push([-0.72 + (i / 60) * 1.44, yt + 0.077, Math.sin((i / 60) * Math.PI * 12) * 0.07]); k.tube('copper', pts, 0.016, { smooth: 260, sides: 10 });
    for (const s of [-1, 1]) { k.tube('copper', [[s * 0.72, yt + 0.077, 0], [s * 0.77, yt + 0.1, 0], [s * 0.78, yt + 0.2, 0]], 0.016, { smooth: 14, sides: 10 }); k.lathe('enamelBlue', [[0.03, 0], [0.036, 0.01], [0.036, 0.07], [0.02, 0.085], [0, 0.085]], [s * 0.78, yt + 0.2, 0], { seg: 24 }); }
    k.label(L('ХОЛОД', 'COLD'), [0, yt + 0.027, 0.1205], 0.024, { font: 'serif', weight: 700, color: '#2b140a' }); k.label(L('ТЕПЛО', 'HEAT'), [0, yb - 0.027, 0.1205], 0.024, { font: 'serif', weight: 700, color: '#2b140a' }); k.collider('box', [0, 1.3, 0], [1.85, 1.0, 0.26]); k.box('steelDark', 1.5, 0.006, 0.02, [0, 0.803, 0], { bevel: 0.001 });
  }
  /** Coil for the whole plate and a burner on a rail. */
  private stove(): void {
    const yb = CY - H / 2 - 0.055, path = new THREE.CatmullRomCurve3(Array.from({ length: 90 }, (_, i) => new THREE.Vector3(-0.76 + (i / 89) * 1.52, yb - 0.014 + Math.cos((i / 89) * Math.PI * 44) * 0.009, Math.sin((i / 89) * Math.PI * 44) * 0.045))), m = new THREE.MeshStandardNodeMaterial({ color: 0x1a1210, roughness: 0.7 }); m.emissiveNode = vec3(1, 0.17, 0.02).mul(this.u.coil).mul(sin(this.u.time.mul(2)).mul(0.04).add(0.9)).mul(1.3).mul(GLOW); this.add(new THREE.Mesh(new THREE.TubeGeometry(path, 700, 0.0045, 6), m));
    const k = this.kit(); k.lathe('brass', [[0.05, 0], [0.052, 0.008], [0.04, 0.02], [0.014, 0.03], [0.012, 0.06], [0.026, 0.075], [0.03, 0.09], [0.02, 0.095]], [0, 0, 0], { seg: 32 }); k.cyl('enamelRed', 0.012, 0.03, [0.045, 0.045, 0], { r: [0, 0, Math.PI / 2], seg: 16 }); this.burner.add(k.build('burner'), this.flames.mesh); this.burner.position.set(0, 0.805, 0); this.add(this.burner);
    this.handle(this.burner, 'x', 0.09, L('горелка: двигать вдоль стекла', 'burner: move it along the glass'), (p) => { this.x = THREE.MathUtils.clamp(p.x, -0.68, 0.68); if (this.params.str('source') !== 'flame') { this.params.set('source', 'flame'); this.ctx.consoles.markDirty(this); } });
  }
  private apply(): void {
    const Ra = (this.ra = rayleigh(9.81 * this.num('gravity'), 1e-3, this.num('heat'), LAYER, this.num('visc') * 1e-6, 1e-7)), h = this.cells, nu = Math.min(24, Math.sqrt((34 * h ** 3) / Math.max(60, Math.abs(Ra)))), flame = this.params.str('source') === 'flame';
    this.u.b.value = (nu * nu * Ra) / h ** 3; this.fluid.nu.value = this.fluid.kappa.value = nu; this.u.flame.value = flame ? 1 : 0; this.u.mode.value = VIEWS.indexOf(this.params.str('view')); this.u.coil.value = flame ? 0 : Math.min(1, this.num('heat') / 22);
  }
  protected onParam(): void { this.apply(); }
  protected onAction(): void { this.fluid.reset(); }
  protected onReset(): void { this.x = 0; this.fluid.reset(); this.apply(); }
  protected getState(): unknown { return +this.x.toFixed(3); }
  protected setState(v: any): void { if (Number.isFinite(v)) this.x = THREE.MathUtils.clamp(v, -0.68, 0.68); }
  private advance(): void {
    const nu = this.fluid.nu.value as number, sub = Math.max(1, Math.ceil(nu / RATE / 0.22)), U = this.u; this.fluid.dt.value = 1 / RATE / sub; U.rate.value = (2 * nu) / RATE / sub; U.at.value = (this.x + W / 2) * (this.cells / H); U.time.value += 1 / RATE; for (let i = 0; i < sub; i++) this.fluid.step(); this.fluid.dt.value = 1 / RATE; const s = U.stir.value as THREE.Vector4; s.z *= 0.8; s.w *= 0.8; if (U.mode.value === 1) this.streak.run(this.streakPass);
  }
  protected tick(dt: number, i: FrameInfo): void { if (i.distance > 12) return; this.due = Math.min(3, this.due + dt * RATE * this.num('speed')); while (this.due >= 1) { this.due--; this.advance(); } }
  protected frame(dt: number, i: FrameInfo): void {
    if (i.distance < 12) this.view.run(this.viewPass); this.burner.position.x = this.x; const on = this.params.str('source') === 'flame' ? Math.min(1, this.num('heat') / 25 + 0.12) : 0; this.flames.time.value = this.time; for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; this.flames.set(k, Math.cos(a) * 0.022, 0.092, Math.sin(a) * 0.022, on * 0.11); } this.flames.flush();
    this.screen.draw(dt, (g, w, h) => {
      const R = this.ra, a = Math.max(1, Math.abs(R)), X = (v: number) => w * 0.05 + (w * 0.9 * Math.log10(Math.max(100, v) / 100)) / 5, txt = R <= 0 ? L('тёплое масло внизу не всплывает', 'the warm oil does not rise') : R < RA_CRITICAL ? L('покой: тепло идёт без движения', 'rest: heat passes without motion') : R < 6e4 ? L('ровные валы', 'steady rolls') : R < 6e5 ? L('валы качаются', 'the rolls sway') : L('грибы и вихри', 'mushrooms and eddies');
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `700 ${h * 0.26}px ${FONTS.mono}`; g.fillText(`Ra ${R < 0 ? '−' : ''}${a < 1e4 ? a.toFixed(0) : `${(a / 1000).toFixed(0)} 000`}`, w * 0.05, h * 0.24); g.fillStyle = INK.text; g.font = `600 ${h * 0.13}px ${FONTS.sans}`; g.textAlign = 'right'; g.fillText(tr(txt), w * 0.95, h * 0.24);
      g.fillStyle = 'rgba(223,233,220,.16)'; g.fillRect(X(100), h * 0.55, X(1e7) - X(100), h * 0.1); g.fillStyle = R > RA_CRITICAL ? INK.amber : INK.teal; if (R > 0) g.fillRect(X(100), h * 0.55, X(a) - X(100), h * 0.1); g.fillStyle = INK.text; g.fillRect(X(RA_CRITICAL) - 2, h * 0.48, 4, h * 0.24); g.font = `500 ${h * 0.115}px ${FONTS.mono}`; g.textAlign = 'center'; g.fillText('1708', X(RA_CRITICAL), h * 0.83); for (const [v, s] of [[100, '10²'], [1e4, '10⁴'], [1e6, '10⁶']] as [number, string][]) g.fillText(s, X(v) + (v === 100 ? w * 0.02 : 0), h * 0.83);
    }, i.distance < 5);
  }
}
