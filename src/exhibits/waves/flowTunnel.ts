import { breath } from '../../rendering/views';
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type Pass } from '../../visual/field2d';
import { rampTSL } from '../../visual/color';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { regime, reynolds, strouhal, wingOutline } from '../../science/flow';
import { Fluid } from './fluid';
import { num } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec2, vec3, vec4, float, int, length, max, min, abs, sqrt, smoothstep, select, mix, floor, sin, hash, Loop, Fn } = TSL;
/** Window, its centre, steps per second, thickness of the wing. */
const W = 2.5, H = 0.86, CY = 1.42, RATE = 60, WING = 0.16;
const SHAPES = ['cylinder', 'plate', 'wing', 'square'], VIEWS = ['dye', 'spin', 'speed', 'pressure'];

/** A water channel behind glass: threads of dye show how the stream goes round an obstacle. */
export class FlowTunnel extends Experiment {
  private fluid!: Fluid; private dye!: Field2D; private dyeStep!: Pass; private dyeClear!: Pass; private view!: Field2D; private viewPass!: Pass; private sum!: Field2D; private sumPass!: Pass; private due = 0; private reading = false; private readWait = 0; private push = [0, 0];
  private u = { at: uniform(new THREE.Vector4(0, 0, 1, 0)), kind: uniform(0), size: uniform(20), speed: uniform(new THREE.Vector2()), flow: uniform(50), time: uniform(0), mode: uniform(0), threads: uniform(15) };
  private body = new THREE.Group(); private shapes: THREE.Object3D[] = []; private want = new THREE.Vector2(-0.62, 0.0); private angle = 0; private screen!: Screen; private needles: THREE.Object3D[] = []; private trace: number[] = []; private fan!: THREE.Group; private cpm = 150;

  constructor() {
    super({
      id: 'flow-tunnel', wing: 'waves', title: L('Река за стеклом', 'The river behind glass'), category: 'simplified', size: { w: 3.1, d: 0.8, h: 2.3 }, spot: 0.25, console: { x: 1.2, z: 1.0, rot: -0.35 }, view: { x: -0.25, z: 1.95, look: 1.32 }, sound: { kind: 'water', gain: 0.3, pitch: 0.8 },
      card: {
        summary: L('Вода течёт слева направо, красные и синие нити показывают её путь. Поставьте в поток столбик, и за ним сама собой начнёт маятником качаться дорожка вихрей.', 'Water runs from left to right, red and blue threads show its path. Put a post in the stream, and a street of vortices starts swinging behind it like a pendulum.'),
        change: L('Тяните тело мышью, крутите колёсиком. Меняйте форму, размер, скорость и вязкость: от мёда до воды. Переключите вид, чтобы увидеть вращение или давление.', 'Drag the body with the mouse, turn it with the wheel. Change its shape, size, the speed and the viscosity: from honey to water. Switch the view to see spin or pressure.'),
        observe: L('Медленный или вязкий поток смыкается за телом без следа. Чуть быстрее, и вихри срываются по очереди, а боковая сила дрожит им в такт: так поют провода на ветру. Наклоните крыло сильнее 15°, и подъёмная сила сломается.', 'A slow or sticky stream closes behind the body without a trace. A little faster, and vortices break away in turn while the side force trembles with them: that is how wires sing in the wind. Tilt the wing beyond 15° and the lift breaks.'),
        math: L('∂v/∂t + (v·∇)v = −∇p/ρ + ν∇²v\n∇·v = 0\nRe = U·D/ν\nДорожка Кармана: Re > 47\nЧастота вихрей: f = St·U/D, St ≈ 0,2', '∂v/∂t + (v·∇)v = −∇p/ρ + ν∇²v\n∇·v = 0\nRe = U·D/ν\nKármán street: Re > 47\nShedding rate: f = St·U/D, St ≈ 0.2'),
        limits: L('Уравнения Навье и Стокса решаются честно, но на плоскости и на сетке в несколько сантиметров на тело. Настоящая турбулентность объёмна и мельче, поэтому при больших Re картина лишь похожа. Сила считается по давлению, без трения.', 'The Navier–Stokes equations are truly solved, but in a plane and on a fairly coarse grid. Real turbulence is three-dimensional and finer, so at large Re the picture is only a likeness. The force is taken from pressure alone, without friction.'),
      },
      params: {
        speed: { type: 'number', label: L('Скорость', 'Stream speed'), min: 0.05, max: 0.6, default: 0.36, unit: L('м/с', 'm/s'), digits: 2 },
        visc: { type: 'number', label: L('Вязкость', 'Viscosity'), min: 0.02, max: 1.2, default: 0.2, log: true, unit: L('×10⁻³', '×10⁻³'), digits: 2 },
        shape: { type: 'enum', label: L('Тело', 'Body'), default: 'cylinder', options: [{ value: 'cylinder', label: L('цилиндр', 'cylinder') }, { value: 'plate', label: L('пластина', 'plate') }, { value: 'wing', label: L('крыло', 'wing') }, { value: 'square', label: L('брус', 'square') }] },
        size: { type: 'number', label: L('Размер', 'Size'), min: 6, max: 40, default: 14, unit: L('см', 'cm'), digits: 0 },
        tilt: { type: 'number', label: L('Наклон', 'Tilt'), min: -90, max: 90, default: 0, unit: '°', digits: 0 },
        view: { type: 'enum', label: L('Показать', 'Show'), default: 'dye', options: [{ value: 'dye', label: L('краску', 'dye') }, { value: 'spin', label: L('вращение', 'spin') }, { value: 'speed', label: L('скорость', 'speed') }, { value: 'pressure', label: L('давление', 'pressure') }] },
        threads: { type: 'number', label: L('Нитей', 'Threads'), min: 4, max: 30, default: 15, step: 1, digits: 0 },
      },
    });
  }

  // ------------------------------------------------------------ simulation, everything in cells
  private sdf(p: N): N {
    const U = this.u, q = p.sub(U.at.xy).toVar(), l = vec2(q.x.mul(U.at.z).sub(q.y.mul(U.at.w)), q.x.mul(U.at.w).add(q.y.mul(U.at.z))).toVar(), s = U.size, box = (bx: N, by: N) => { const d = abs(l).sub(vec2(bx, by)); return length(max(d, 0)).add(min(max(d.x, d.y), 0)); };
    const x = l.x.div(s).add(0.35).toVar(), c = x.clamp(0, 1), t = sqrt(c).mul(0.2969).sub(c.mul(0.126)).sub(c.mul(c).mul(0.3516)).add(c.mul(c).mul(c).mul(0.2843)).sub(c.mul(c).mul(c).mul(c).mul(0.1036)).mul(5 * WING), wing = length(vec2(x.sub(c), max(abs(l.y).div(s).sub(t), 0))).mul(s).sub(max(t.sub(abs(l.y).div(s)), 0).mul(s)).sub(0.4);
    return select(U.kind.lessThan(0.5), length(q).sub(s.mul(0.5)), select(U.kind.lessThan(1.5), box(s.mul(0.06).max(1.1), s.mul(0.5)), select(U.kind.lessThan(2.5), wing, box(s.mul(0.5), s.mul(0.5)))));
  }
  private solid(p: N): N { return smoothstep(0.75, -0.75, this.sdf(p)); }
  private stripe(y: N, h: number): N { const a = y.div(h).mul(this.u.threads).toVar(), k = floor(a), f = abs(a.sub(k).sub(0.5)), on = smoothstep(0.3, 0.17, f), t = y.div(h); return mix(vec3(1, 0.16, 0.05), mix(vec3(1, 0.9, 0.62), vec3(0.05, 0.3, 1), smoothstep(0.5, 0.52, t)), smoothstep(0.46, 0.5, t)).mul(on); }
  protected async build(): Promise<void> {
    const r = this.ctx.renderer, q = this.ctx.quality.simScale, w = Math.round((q < 0.75 ? 288 : q > 1.2 ? 448 : 384) / 16) * 16, h = Math.round((w * H) / W / 8) * 8, U = this.u; this.cpm = w / W;
    this.fluid = new Fluid(r, { w, h, sweeps: q < 0.75 ? 9 : 12, solid: (p) => this.solid(p), solidSpeed: U.speed, inflow: (y) => U.flow.mul(sin(U.time.mul(1.7)).mul(0.006).mul(sin(y.mul(6.283 / h))).add(1)), stick: float(0), start: (p) => vec4(U.flow.mul(float(1).sub(this.solid(p))), hash(p.x.add(p.y.mul(517))).sub(0.5).mul(U.flow).mul(0.05), 0, 0) });
    const dw = w * 2, dh = h * 2, d = (this.dye = new Field2D(r, dw, dh)); const vel = (p: N) => this.fluid.velocity(this.fluid.field.access(this.fluid.field.tex), p);
    this.dyeStep = d.pass((s) => { const p = s.xy, a = vel(p.mul(0.5)).toVar(), m = p.mul(0.5).sub(a.mul(this.fluid.dt).mul(0.5)), b = p.sub(vel(m).mul(this.fluid.dt).mul(2)).toVar(); const t = b.sub(0.5).toVar(), i = floor(t).toVar(), f = t.sub(i).toVar(), f2 = f.mul(f), w0 = f.mul(f2.mul(-0.5).add(f).sub(0.5)), w1 = f2.mul(f.mul(1.5).sub(2.5)).add(1), w3 = f2.mul(f.sub(1)).mul(0.5), w2 = float(1).sub(w0).sub(w1).sub(w3), w12 = w1.add(w2), g = vec2(dw, dh), c0 = i.sub(0.5).div(g), c12 = i.add(0.5).add(w2.div(w12)).div(g), c3 = i.add(2.5).div(g), at = (x: N, y: N) => this.dyeAt(x, y); // cubic lookup with five fetches
      const c = at(c12.x, c0.y).mul(w12.x.mul(w0.y)).add(at(c0.x, c12.y).mul(w0.x.mul(w12.y))).add(at(c12.x, c12.y).mul(w12.x.mul(w12.y))).add(at(c3.x, c12.y).mul(w3.x.mul(w12.y))).add(at(c12.x, c3.y).mul(w12.x.mul(w3.y))), sum = w12.x.mul(w0.y).add(w0.x.mul(w12.y)).add(w12.x.mul(w12.y)).add(w3.x.mul(w12.y)).add(w12.x.mul(w3.y)); const v = c.div(sum).clamp(0, 1.2).mul(0.9994); return vec4(select(p.x.lessThan(6), this.stripe(p.y, dh), v.rgb).mul(float(1).sub(this.solid(p.mul(0.5)))), 1); });
    this.dyeClear = d.pass(() => vec4(0)); d.run(this.dyeClear, 2);
    this.view = new Field2D(r, w, h); this.viewPass = this.view.pass((s) => { const f = this.fluid.field.access(this.fluid.field.tex, s.uv), a = f.at(0, 0), b = f.at(1, 0), c = f.at(0, 1), spin = a.y.sub(f.at(-1, 0).y).sub(a.x).add(f.at(0, -1).x), v = vec2(a.x.add(b.x), a.y.add(c.y)).mul(0.5); return vec4(spin, length(v), a.z, 1); });
    const sw = 16, sh = 8, bx = w / sw, by = Math.ceil(h / sh); this.sum = new Field2D(r, sw, sh, { type: 'float' }); this.sumPass = this.sum.pass((s) => Fn(() => { const t = this.fluid.field.tex, o = TSL.ivec2(s.ij.x.mul(int(bx)), s.ij.y.mul(int(by))).toVar(), a = vec2(0).toVar(), n = int(bx * by); Loop({ start: int(0), end: n, type: 'int', condition: '<' }, ({ i }: any) => { const c = TSL.ivec2(i.mod(int(bx)), i.div(int(bx))).add(o).min(TSL.ivec2(w - 1, h - 1)).toVar(), p = vec2(c).add(0.5).toVar(), k = t.load(c).z, g = vec2(this.solid(p.add(vec2(0.5, 0))).sub(this.solid(p.sub(vec2(0.5, 0)))), this.solid(p.add(vec2(0, 0.5))).sub(this.solid(p.sub(vec2(0, 0.5))))); a.addAssign(g.mul(k)); }); return vec4(a, 0, 1); })());
    this.defer(() => { this.fluid.dispose(); this.dye.dispose(); this.view.dispose(); this.sum.dispose(); });
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.pane(); this.bodies(); this.screen = new Screen(0.74, 0.25, 1200, 12); this.screen.mesh.position.set(-0.15, 0.62, 0.302); this.screen.mesh.rotation.x = -0.12; this.add(this.screen.mesh); this.defer(() => this.screen.dispose()); this.home();
    for (let i = 0; i < 240; i++) { this.advance(); if (i % 6 === 5) await breath(); }
  }
  private dyeAt(x: N, y: N): N { return (this.dye as any).src.sample(vec2(x, y)).level(0); }
  private pane(): void {
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x010204, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.03 }), p = uv(), U = this.u, d = this.dye.sample(p).rgb, v = this.view.sample(p).toVar(), s = this.view, e = 1 / this.view.w, flow = U.flow;
    const spin = v.x.div(flow).mul(U.size).mul(0.16), slope = s.sample(p.add(vec2(e, 0))).x.sub(s.sample(p.sub(vec2(e, 0))).x).div(flow).mul(U.size).mul(0.05), water = vec3(0.004, 0.016, 0.034).mul(p.y.mul(0.9).add(0.5)), c1 = water.add(d.mul(float(0.85).add(slope.clamp(-0.4, 0.8)))).add(vec3(0.05, 0.16, 0.3).mul(abs(spin).min(1)).mul(0.22));
    const c2 = rampTSL('signed', spin.div(abs(spin).mul(0.55).add(1)).mul(0.62).add(0.5)), c3 = rampTSL('sea', v.y.div(flow).mul(0.46)), pr = v.z.mul(60).div(flow.mul(flow)), c4 = rampTSL('signed', pr.mul(0.45).add(0.5)), iso = smoothstep(0.1, 0.02, abs(TSL.fract(pr.mul(6)).sub(0.5)).div(TSL.fwidth(pr.mul(6)).mul(1.6).add(0.2))).mul(0.12);
    m.emissiveNode = select(U.mode.lessThan(0.5), c1, select(U.mode.lessThan(1.5), c2, select(U.mode.lessThan(2.5), c3, c4.add(iso)))).mul(0.42).mul(smoothstep(0, 0.012, min(min(p.x, p.x.oneMinus()).mul(W / H), min(p.y, p.y.oneMinus())))).mul(GLOW); m.name = 'flow-window'; const o = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); o.position.set(0, CY, 0.16); this.add(o);
  }
  private bodies(): void {
    const mk = (f: (k: ModelKit) => void) => { const k = this.kit(); f(k); const g = k.build('body'); this.shapes.push(g); this.body.add(g); }; const z = 0.03; mk((k) => { k.lathe('brass', [[0.5, 0], [0.5, z - 0.004], [0.49, z], [0.475, z], [0.46, z], [0.001, z]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 72 }); k.torus('brassDark', 0.4, 0.012, [0, 0, z + 0.001], { r: [Math.PI / 2, 0, 0], seg: 48, sides: 8 }); }); mk((k) => k.box('brass', 0.12, 1, z, [0, 0, z / 2], { bevel: 0.01 })); mk((k) => { k.extrude('brass', wingOutline(WING * 1.04).map(([x, y]) => [x - 0.35, y] as [number, number]), z, [0, 0, 0], { bevel: 0.004 }); k.cyl('brassDark', 0.022, 0.01, [0, 0, z], { r: [Math.PI / 2, 0, 0], seg: 20 }); }); mk((k) => k.box('brass', 1, 1, z, [0, 0, z / 2], { bevel: 0.014 }));
    this.body.position.set(0, CY, 0.163); this.add(this.body); this.handle(this.body, 'xy', 0.14, L('тянуть тело, колёсико поворачивает', 'drag the body, the wheel turns it'), (p) => { this.want.set(THREE.MathUtils.clamp(p.x, -W / 2 + 0.3, W / 2 - 0.45), THREE.MathUtils.clamp(p.y - CY, -H / 2 + 0.1, H / 2 - 0.1)); }, { onWheel: (s, f) => { this.params.set('tilt', this.num('tilt') + s * (f ? 1 : 4)); this.ctx.consoles.markDirty(this); } });
  }
  private frameOf(k: ModelKit): void {
    k.cabinet(2.96, 0.86, 0.5, [0, 0, 0], { body: 'walnut', top: 'marbleBlack' }); const y0 = CY - H / 2, b = 0.07; k.box('enamelBlack', W + 0.1, H + 0.1, 0.1, [0, CY, 0.1], { bevel: 0.004 });
    for (const s of [-1, 1]) { k.box('brass', W + 2 * b, b, 0.14, [0, CY + s * (H / 2 + b / 2), 0.12], { bevel: 0.012 }); k.box('brass', b, H, 0.14, [s * (W / 2 + b / 2), CY, 0.12], { bevel: 0.012 }); } for (let i = 0; i < 13; i++) for (const s of [-1, 1]) k.hexBolt([-1.2 + i * 0.2, CY + s * (H / 2 + b / 2), 0.19], [Math.PI / 2, 0, 0], 0.0085, 'brass');
    // inlet chest with dye bottles, outlet with a propeller
    for (const s of [-1, 1]) { k.box('brassDark', 0.16, H + 0.1, 0.24, [s * (W / 2 + 0.15), CY, 0.06], { bevel: 0.02 }); for (const t of [-1, 1]) k.box('brass', 0.175, 0.02, 0.25, [s * (W / 2 + 0.15), CY + t * (H / 2 - 0.02), 0.06], { bevel: 0.004 }); k.lathe('brass', [[0.07, 0.86], [0.07, 0.875], [0.045, 0.89], [0.045, y0 - 0.03]], [s * (W / 2 + 0.15), 0, 0.06], { seg: 28 }); }
    k.tube('brass', [[-W / 2 - 0.15, CY + H / 2 + 0.05, 0.02], [-W / 2 - 0.15, CY + H / 2 + 0.2, 0.0], [-W / 2 + 0.1, CY + H / 2 + 0.26, -0.02], [W / 2 - 0.1, CY + H / 2 + 0.26, -0.02], [W / 2 + 0.15, CY + H / 2 + 0.2, 0], [W / 2 + 0.15, CY + H / 2 + 0.05, 0.02]], 0.032, { smooth: 60, sides: 16 }); for (const x of [-0.8, 0, 0.8]) k.torus('brassDark', 0.034, 0.007, [x, CY + H / 2 + 0.26, -0.02], { r: [0, 0, Math.PI / 2], seg: 24 });
    for (const [x, c] of [[-1.13, 0xd8220c], [-0.99, 0x0c3fd0]] as const) { k.cyl(this.ctx.lib.solid(c, 0.2, 0, 0.12), 0.04, 0.1, [x, CY + H / 2 + 0.135, 0.14], { seg: 28 }); k.lathe('glass', [[0.046, 0], [0.046, 0.13], [0.02, 0.16], [0.02, 0.18]], [x, CY + H / 2 + 0.075, 0.14], { seg: 28 }); k.cyl('brass', 0.024, 0.02, [x, CY + H / 2 + 0.262, 0.14], { seg: 20 }); }
    screenCase(k, 0.74, 0.25, [-0.15, 0.62, 0.3], [-0.12, 0, 0], { mat: 'brassDark', depth: 0.05 }); const g = (x: number, t: ReturnType<typeof L>) => { k.gaugeCase(0.1, [x, 0.63, 0.3]); for (let i = 0; i <= 10; i++) { const a = (-60 + i * 12) * (Math.PI / 180), big = i % 5 === 0; k.box('black', 0.0018, big ? 0.014 : 0.008, 0.0008, [x + Math.sin(a) * 0.08, 0.6 + Math.cos(a) * 0.08, 0.3026], { r: [0, 0, -a], bevel: 0 }); } k.label(t, [x, 0.57, 0.3028], 0.016, { font: 'serif', weight: 700, color: '#1a1410' }); }; g(0.46, L('ПОДЪЁМ', 'LIFT')); g(0.74, L('НАПОР', 'DRAG'));
    k.box('brass', 0.5, 0.06, 0.006, [-0.95, 0.62, 0.237], { bevel: 0.002 }); k.label(L('НИТЬ ИДЁТ, КУДА ИДЁТ ВОДА', 'THE THREAD GOES WHERE WATER GOES'), [-0.95, 0.62, 0.2408], 0.019, { font: 'serif', weight: 700, color: '#2a1c0c' }); k.collider('box', [0, 1.3, 0.02], [2.96, 1.2, 0.36]);
    for (const x of [0.46, 0.74]) { const n = this.kit(); n.box('enamelRed', 0.003, 0.082, 0.0015, [0, 0.036, 0], { bevel: 0 }); n.cyl('brass', 0.008, 0.006, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 16 }); const o = n.build('needle'); o.position.set(x, 0.6, 0.306); this.needles.push(o); this.add(o); }
    const f = this.kit(); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; f.box('brass', 0.085, 0.03, 0.004, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], { r: [0.5, 0, a], bevel: 0.001 }); } f.cyl('brassDark', 0.018, 0.03, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.fan = f.build('fan'); this.fan.position.set(W / 2 + 0.15, CY, 0.196); this.add(this.fan); k.torus('brass', 0.1, 0.008, [W / 2 + 0.15, CY, 0.185], { r: [Math.PI / 2, 0, 0], seg: 36 }); k.cyl('black', 0.098, 0.004, [W / 2 + 0.15, CY, 0.182], { r: [Math.PI / 2, 0, 0], seg: 36 });
  }

  // ------------------------------------------------------------ life
  private home(): void { this.want.set(-0.62, 0); this.angle = 0; (this.u.at.value as THREE.Vector4).set((this.want.x + W / 2) * this.cpm, (this.want.y + H / 2) * this.cpm, 1, 0); this.apply(); }
  private apply(): void { const U = this.u, s = SHAPES.indexOf(this.params.str('shape')); U.kind.value = s; U.size.value = (this.num('size') / 100) * this.cpm; U.flow.value = this.num('speed') * this.cpm; U.mode.value = VIEWS.indexOf(this.params.str('view')); U.threads.value = this.num('threads'); this.shapes.forEach((o, i) => { o.visible = i === s; o.scale.set(this.num('size') / 100, this.num('size') / 100, 1); }); }
  protected onParam(): void { this.apply(); }
  protected onReset(): void { this.home(); this.trace.length = 0; this.push = [0, 0]; this.fluid.reset(); this.dye.run(this.dyeClear, 2); }
  protected getState(): unknown { return [+this.want.x.toFixed(3), +this.want.y.toFixed(3)]; }
  protected setState(v: any): void { if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) this.want.set(THREE.MathUtils.clamp(v[0], -W / 2 + 0.3, W / 2 - 0.45), THREE.MathUtils.clamp(v[1], -H / 2 + 0.1, H / 2 - 0.1)); }
  private advance(): void {
    const U = this.u, at = U.at.value as THREE.Vector4, f = this.fluid, nu = this.num('visc') * 1e-3 * this.cpm ** 2, sub = Math.min(3, Math.ceil(nu / RATE / 0.21)), tx = (this.want.x + W / 2) * this.cpm, ty = (this.want.y + H / 2) * this.cpm, lim = 0.9, dx = THREE.MathUtils.clamp((tx - at.x) * 0.2, -lim, lim), dy = THREE.MathUtils.clamp((ty - at.y) * 0.2, -lim, lim); f.nu.value = Math.min(nu, 0.21 * sub * RATE); f.dt.value = 1 / RATE / sub;
    at.x += dx; at.y += dy; (U.speed.value as THREE.Vector2).set(dx * RATE, dy * RATE); this.angle += ((this.num('tilt') * Math.PI) / 180 - this.angle) * 0.12; at.z = Math.cos(this.angle); at.w = Math.sin(this.angle); U.time.value += 1 / RATE; for (let i = 0; i < sub; i++) f.step(); f.dt.value = 1 / RATE; this.dye.run(this.dyeStep);
  }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; this.due = Math.min(2.5, this.due + dt * RATE); while (this.due >= 1) { this.due--; this.advance(); }
    this.readWait -= dt; if (!this.reading && this.readWait <= 0 && i.distance < 5) { this.readWait = 0.06; this.reading = true; this.sum.run(this.sumPass); this.sum.read().then((d) => { let x = 0, y = 0; for (let j = 0; j < d.length; j += 4) { x += d[j]; y += d[j + 1]; } const q = 0.5 * this.u.flow.value ** 2 * this.u.size.value; if (Number.isFinite(x + y)) { this.push[0] += ((x * RATE) / q - this.push[0]) * 0.5; this.push[1] += ((y * RATE) / q - this.push[1]) * 0.5; this.trace.push(this.push[1]); if (this.trace.length > 130) this.trace.shift(); } this.reading = false; }).catch(() => { this.reading = false; }); }
  }
  protected frame(dt: number, i: FrameInfo): void {
    if (i.distance < 12) this.view.run(this.viewPass); const at = this.u.at.value as THREE.Vector4; this.body.position.set(at.x / this.cpm - W / 2, CY + at.y / this.cpm - H / 2, 0.163); this.body.rotation.z = -this.angle; if (!this.paused) this.fan.rotation.z -= dt * this.num('speed') * 22; const arc = Math.PI / 3; this.needles[0].rotation.z = -THREE.MathUtils.clamp(this.push[1] / 2, -1, 1) * arc; this.needles[1].rotation.z = -THREE.MathUtils.clamp(this.push[0] / 1.75 - 1, -1, 1) * arc; this.voice?.setLevel(this.paused ? 0 : 0.2 + this.num('speed'));
    this.screen.draw(dt, (g, w, h) => {
      const D = this.params.str('shape') === 'wing' ? (this.num('size') / 100) * Math.max(WING, Math.abs(Math.sin(this.angle))) : this.num('size') / 100, re = reynolds(this.num('speed'), D, this.num('visc') * 1e-3), st = strouhal(re), f = (st * this.num('speed')) / D, txt = { creeping: L('поток смыкается без следа', 'closes without a trace'), twin: L('два стоячих вихря', 'two standing eddies'), street: L('дорожка Кармана', 'Kármán street'), irregular: L('вихри сбиваются с такта', 'the street grows ragged') }[regime(re)];
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `700 ${h * 0.2}px ${FONTS.mono}`; g.fillText(`Re ${re < 10 ? tr(num(re, 1)) : re.toFixed(0)}`, w * 0.03, h * 0.18); g.fillStyle = INK.text; g.font = `600 ${h * 0.09}px ${FONTS.sans}`; g.fillText(tr(txt), w * 0.03, h * 0.4); g.fillText(st ? tr(L(`вихрей в секунду: ${num(2 * f, 1).ru}`, `vortices per second: ${(2 * f).toFixed(1)}`)) : tr(L('вихри не срываются', 'no vortices break away')), w * 0.03, h * 0.56); g.fillStyle = 'rgba(223,233,220,.6)'; g.fillText(tr(L('(для круглого цилиндра)', '(for a round cylinder)')), w * 0.03, h * 0.71);
      const P = new Plot(g, { x: w * 0.5, y: h * 0.2, w: w * 0.47, h: h * 0.62 }, { min: 0, max: 130, ticks: 4, format: () => '' }, { min: -2.2, max: 2.2, ticks: 4 }).frame(tr(L('боковая сила', 'side force')), h * 0.09); P.line(this.trace.length, (j) => [130 - this.trace.length + j, this.trace[j]], INK.teal, 3);
    }, i.distance < 5);
  }
}
