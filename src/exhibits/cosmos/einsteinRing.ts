import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { lensImages, shootGain, type LensModel } from '../../science/relativity';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { bake, rng } from './sky';

const { Fn, Loop, uniform, uniformArray, uv, vec2, vec3, vec4, float, int, length, exp, cos, sin, atan, log, mix, smoothstep, select, abs, fract, fwidth, dFdx, dFdy, texture, positionLocal, positionWorld, cameraPosition, modelWorldMatrixInverse, normalize, max, mx_fractal_noise_float } = TSL;
/** Window radius, centre height, half size of the baked sky, one arcsecond in metres. */
const RW = 0.94, CY = 1.56, FIELD = 1.5, SEC = 0.088, COUNT = 230, SRC = 0.052;
/** Einstein radius in arcseconds of 10^12 solar masses; lens at 1 Gpc, sources at 1.7 Gpc. */
const THETA1 = 2.3;

/** Gravitational lens on a round window: the fragment shader sends every ray back through the exact lens equation. */
export class EinsteinRing extends Experiment {
  private lens = uniform(new THREE.Vector2()); private src = uniform(new THREE.Vector2()); private E = uniform(0.2); private q = uniform(0.2); private model = uniform(1, 'int'); private on = uniform(1); private net = uniform(0); private crit = uniform(0); private mark = uniform(1);
  private puck!: THREE.Group; private target = new THREE.Object3D(); private base = new THREE.Vector2(0.12, 0.02); private phase = 0; private held = false; private screen!: Screen; private curve: number[] = []; private gain = 1; private wait = 0;
  constructor() {
    super({
      id: 'einstein-ring', wing: 'cosmos', title: L('Кольцо Эйнштейна', 'The Einstein ring'), category: 'exact', size: { w: 2.5, d: 0.9, h: 2.6 }, console: { x: -1.45, z: 0.75, rot: 0.35 }, view: { x: 0, z: 1.75, look: 1.55 }, spot: 0, sound: { kind: 'air', gain: 0.15, pitch: 0.8 },
      card: {
        summary: L('За этим окном целое поле далёких галактик, а перед ними висит невидимая масса. Двигайте её рукой: она гнёт свет, и галактики растягиваются в дуги, двоятся и смыкаются в кольцо.', 'Behind this window lies a field of distant galaxies, and in front of them hangs an unseen mass. Push it with your hand: it bends light, and galaxies stretch into arcs, split in two and close into a ring.'),
        change: L('Тяните латунный ободок: это линза. Голубую галактику в пунктирном кружке тоже можно двигать: кружок стоит на её настоящем месте. Меняйте массу и форму линзы.', 'Drag the brass hoop: that is the lens. The blue galaxy in the dashed circle moves too: the circle shows its true place. Change the mass and the shape of the lens.'),
        observe: L('Поставьте ободок точно на кружок: получится кольцо. Сплюснутая линза вместо кольца даёт четыре отдельных изображения, крест Эйнштейна. Чем длиннее дуга, тем больше света: линза работает как телескоп.', 'Put the hoop exactly on the circle: a ring appears. A flattened lens gives four separate images instead, the Einstein cross. The longer the arc, the more light: the lens works as a telescope.'),
        math: L('Уравнение линзы:  β = θ − α(θ)\nТочка:  α = θE² / θ\nТёмное гало:  α = θE\nθE = √(4GM·D₁₂ / (c²·D₁·D₂))\nЯркость точечного источника:\n  μ = (u² + 2) / (u·√(u² + 4)),  u = β/θE', 'Lens equation:  β = θ − α(θ)\nPoint:  α = θE² / θ\nDark halo:  α = θE\nθE = √(4GM·D₁₂ / (c²·D₁·D₂))\nBrightness of a point source:\n  μ = (u² + 2) / (u·√(u² + 4)),  u = β/θE'),
        limits: L('Галактики нарисованы программой и все стоят на одном расстоянии. Углы увеличены примерно в десять тысяч раз: окно показывает кусочек неба в 20 угловых секунд.', 'The galaxies are painted by a program and all stand at one distance. Angles are enlarged about ten thousand times: the window shows a patch of sky 20 arcseconds across.'),
      },
      params: {
        mass: { type: 'number', label: L('Масса', 'Mass'), min: 0.05, max: 6, default: 1.3, unit: L('×10¹² Солнц', '×10¹² Suns'), digits: 2, log: true },
        model: { type: 'enum', label: L('Линза', 'Lens'), default: 'halo', options: [{ value: 'point', label: L('Точка', 'Point') }, { value: 'halo', label: L('Гало', 'Halo') }, { value: 'oval', label: L('Овал', 'Oval') }, { value: 'pair', label: L('Пара', 'Pair') }] },
        shape: { type: 'number', label: L('Форма', 'Shape'), min: 0, max: 0.4, default: 0.18, digits: 2 },
        drift: { type: 'bool', label: L('Плывёт', 'Drifting'), default: true },
        lens: { type: 'bool', label: L('Гравитация', 'Gravity'), default: true },
        net: { type: 'bool', label: L('Сетка', 'Grid'), default: false },
        crit: { type: 'bool', label: L('Критические', 'Critical lines'), default: false },
        align: { type: 'action', label: L('Совместить', 'Align') },
      },
    });
  }
  /** A field of spirals, ellipticals and edge-on disks. */
  private galaxies(): THREE.RenderTarget {
    const rnd = rng(77), A: THREE.Vector4[] = [], B: THREE.Vector4[] = [];
    for (let i = 0; i < COUNT; i++) {
      const big = i < 10, x = (rnd() * 2 - 1) * 1.42, y = (rnd() * 2 - 1) * 1.42, size = big ? 0.026 + rnd() * 0.03 : 0.0035 + 0.016 * rnd() ** 2, kind = rnd() < 0.62 ? 0 : 1;
      A.push(new THREE.Vector4(x, y, size, rnd() * Math.PI)); B.push(new THREE.Vector4(kind ? 0.5 + 0.5 * rnd() : 0.12 + 0.88 * rnd(), kind, rnd() * 50, (big ? 0.55 : 0.25) + rnd() * 0.5));
    }
    const a = uniformArray(A, 'vec4'), b = uniformArray(B, 'vec4');
    const node = Fn(() => {
      const p = uv().sub(0.5).mul(2 * FIELD).toVar(), c = vec3(0.0035, 0.005, 0.0095).toVar();
      Loop({ start: int(0), end: int(COUNT), type: 'int', condition: '<' }, ({ i }: N) => {
        const g = a.element(i), h = b.element(i), d = p.sub(g.xy).toVar();
        TSL.If(length(d).lessThan(g.z.mul(5.5)), () => {
          const s = sin(g.w), k = cos(g.w), e = vec2(d.x.mul(k).add(d.y.mul(s)), d.y.mul(k).sub(d.x.mul(s)).div(h.x)).div(g.z).toVar(); c.addAssign(this.galaxy(e, h.y, h.z, h.x).mul(h.w).mul(smoothstep(5.5, 4, length(d).div(g.z))));
        });
      });
      return vec4(c, 1);
    })();
    return bake(this.ctx.renderer, 2048, 2048, node, { mips: true });
  }
  /** Light of one galaxy; `e` in units of its disk scale, already deprojected. */
  private galaxy(e: N, kind: N, seed: N, tilt: N): N {
    const r = length(e).toVar(), f = atan(e.y, e.x), n = mx_fractal_noise_float(vec3(e.mul(2.1), seed), 4, 2.2, 0.6, 1).toVar(), wind = log(r.add(0.12)).mul(3.1), arm = cos(f.sub(wind).add(n.mul(1.1)).mul(2)).mul(0.5).add(0.5).pow(2).mul(smoothstep(0.25, 0.9, r));
    const disk = exp(r.mul(-1.15)).mul(float(0.22).add(arm.mul(1.5)).add(n.mul(0.25))).max(0), knots = smoothstep(0.35, 0.75, n).mul(arm).mul(exp(r.mul(-0.7))).mul(0.9), bulge = exp(r.mul(-5.2)).mul(1.5);
    const spiral = mix(vec3(0.95, 0.75, 0.52), vec3(0.42, 0.62, 1), smoothstep(0.25, 1.3, r)).mul(disk).add(vec3(1, 0.42, 0.55).mul(knots).mul(0.5)).add(vec3(0.6, 0.75, 1).mul(knots)).add(vec3(1, 0.78, 0.45).mul(bulge)).mul(mix(float(1.35), float(1), tilt));
    const ellip = vec3(1, 0.72, 0.42).mul(exp(r.mul(0.9).add(0.002).pow(0.25).mul(-7.67).add(4.3))).mul(0.5).min(2.2);
    return mix(spiral, ellip, kind);
  }
  protected build(): void {
    const field = this.galaxies(); this.defer(() => field.dispose());
    const k = this.kit(), ring = k.at(0, CY, 0, Math.PI / 2, 0, 0);
    k.block('marbleBlack', 2.36, 0.1, 0.5, [0, 0, 0], { bevel: 0.014 }); k.block('brass', 2.3, 0.014, 0.44, [0, 0.1, 0], { bevel: 0.004 }); k.block('marbleBlack', 1.16, 0.16, 0.36, [0, 0.114, 0], { bevel: 0.014 });
    ring.lathe('steelDark', [[RW - 0.004, -0.05], [RW + 0.075, -0.05], [RW + 0.085, -0.04], [RW + 0.085, 0.03], [RW + 0.07, 0.04], [RW - 0.004, 0.02]], [0, 0, 0], { seg: 144 }); ring.lathe('brass', [[RW - 0.012, 0.01], [RW - 0.012, 0.03], [RW + 0.0, 0.044], [RW + 0.032, 0.052], [RW + 0.066, 0.046], [RW + 0.07, 0.03]], [0, 0, 0], { seg: 180 }); ring.cyl('steelDark', RW, 0.01, [0, -0.045, 0], { seg: 96 });
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; k.hexBolt([Math.cos(a) * (RW + 0.078), CY + Math.sin(a) * (RW + 0.078), 0.036], [Math.PI / 2, 0, 0], 0.0065, 'brass'); }
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, l = i % 10 ? 0.012 : 0.026; k.box('black', l, 0.0016, 0.0006, [Math.cos(a) * (RW + 0.034), CY + Math.sin(a) * (RW + 0.034), 0.0525], { bevel: 0, r: [0, 0, a] }); }
    for (const s of [-1, 1]) {
      k.lathe('brass', [[0.09, 0], [0.092, 0.012], [0.062, 0.03], [0.045, 0.06], [0.038, 0.1]], [s * 1.07, 0.112, 0], { seg: 32 }); k.lathe('steelDark', [[0.034, 0.1], [0.03, 0.6], [0.028, 1.2], [0.034, CY - 0.18]], [s * 1.07, 0.112, 0], { seg: 24 }); k.cyl('brass', 0.055, 0.12, [s * 1.07, CY, 0], { seg: 28 }); k.sphere('brass', 0.044, [s * 1.07, CY + 0.085, 0], 24); k.cyl('steel', 0.021, 0.09, [s * 1.035, CY, 0], { r: [0, 0, Math.PI / 2] }); k.torus('brass', 0.034, 0.008, [s * 1.07, 0.75, 0], { seg: 24 });
      k.tube('brass', [[s * 1.07, 0.3, 0], [s * 0.82, 0.36, 0], [s * 0.6, 0.27, 0]], 0.013, { smooth: 20 }); k.knob('brassDark', 0.034, 0.03, [s * 1.07, CY, 0.05], [Math.PI / 2, 0, 0]);
    }
    k.collider('box', [0, 1.3, 0], [2.36, 2.6, 0.5]); this.contact(0, 0, 2.5, 0.65);
    const W = 0.86, H = 0.31; screenCase(k, W, H, [0, 0.42, 0.24], [-0.5, 0, 0], { mat: 'brassDark' }); k.tube('brass', [[-0.2, 0.27, 0.05], [-0.2, 0.36, 0.14]], 0.011, {}); k.tube('brass', [[0.2, 0.27, 0.05], [0.2, 0.36, 0.14]], 0.011, {});
    this.addKit(k); this.screen = new Screen(W, H, 1150, 15); this.screen.mesh.position.set(0, 0.42, 0.24); this.screen.mesh.rotation.x = -0.5; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());

    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x010102, roughness: 0.6, specularIntensity: 0 }); m.userData.noRoomEnv = true;
    const shift = (p: N): N => { // the same four models as lensShift() in science/relativity
      const r2 = p.dot(p).max(1e-8), E2 = this.E.mul(this.E), a = p.sub(vec2(this.q, 0)).toVar(), b = p.add(vec2(this.q, 0)).toVar(), point = p.mul(E2.div(r2)), pair = a.div(a.dot(a).max(1e-8)).add(b.div(b.dot(b).max(1e-8))).mul(E2.mul(0.5));
      const e = select(this.model.equal(2), this.q, float(0)), k2 = vec2(float(1).sub(e), float(1).add(e)), halo = p.mul(k2).mul(this.E).div(p.mul(p).dot(k2).add(1e-6).sqrt());
      return select(this.model.equal(0), point, select(this.model.equal(3), pair, halo)).mul(this.on);
    };
    m.emissiveNode = Fn(() => {
      const th = positionLocal.xy.toVar(), p = th.sub(this.lens).toVar(), be = th.sub(shift(p)).toVar(), sky = texture(field.texture, be.div(2 * FIELD).add(0.5).clamp(0.002, 0.998)).rgb.mul(smoothstep(FIELD * 1.02, FIELD * 0.95, max(abs(be.x), abs(be.y)))).toVar();
      const s = be.sub(this.src).toVar(), e = vec2(s.x.mul(0.8).add(s.y.mul(0.6)), s.y.mul(0.8).sub(s.x.mul(0.6)).div(0.72)).div(SRC * 0.52), own = this.galaxy(e, float(0), float(3.7), float(0.7)).mul(vec3(0.55, 0.9, 1.35)).mul(1.25).mul(smoothstep(4.6, 3, length(e))); sky.addAssign(own);
      // the lens itself, where it is luminous, in front and therefore not bent
      const soft = vec3(1, 0.66, 0.36), glow = (d: N, k: number) => exp(d.div(0.05).add(0.001).pow(0.3).mul(-5.2).add(3.1)).mul(k), ov = length(p.mul(vec2(1, 1.25))), lit = select(this.model.equal(1), glow(length(p), 0.5), select(this.model.equal(2), glow(ov, 0.5), float(0)));
      const hole = select(this.model.equal(0), smoothstep(0.006, 0.0085, length(p)), select(this.model.equal(3), smoothstep(0.005, 0.0075, length(p.sub(vec2(this.q, 0)))).mul(smoothstep(0.005, 0.0075, length(p.add(vec2(this.q, 0))))), float(1)));
      // a few foreground stars of our own galaxy
      const spike = (x: number, y: number, k: number, c: [number, number, number]) => { const d = th.sub(vec2(x, y)), r = length(d), cr = exp(abs(d.x).mul(-900)).mul(exp(abs(d.y).mul(-55))).add(exp(abs(d.y).mul(-900)).mul(exp(abs(d.x).mul(-55)))); return vec3(...c).mul(exp(r.mul(r).mul(-60000)).mul(3).add(cr.mul(0.55)).add(exp(r.mul(-70)).mul(0.06))).mul(k); };
      const c = sky.mul(1.15).add(soft.mul(lit)).mul(hole).add(spike(-0.61, 0.42, 1, [1, 0.8, 0.6])).add(spike(0.52, -0.6, 0.7, [0.7, 0.85, 1])).add(spike(0.33, 0.71, 0.45, [1, 0.9, 0.8])).toVar();
      const line = (d: N, w: N) => smoothstep(w.mul(1.4), w.mul(0.4), d), g = be.div(0.15), fw = fwidth(g), ld = abs(fract(g.sub(0.5)).sub(0.5)); c.addAssign(vec3(0.16, 0.5, 0.62).mul(line(ld.x, fw.x).mul(smoothstep(0.6, 0.2, fw.x)).add(line(ld.y, fw.y).mul(smoothstep(0.6, 0.2, fw.y))).clamp(0, 1)).mul(this.net).mul(0.7));
      const jx = dFdx(be), jy = dFdy(be), tx = dFdx(th), ty = dFdy(th), det = jx.x.mul(jy.y).sub(jx.y.mul(jy.x)).div(tx.x.mul(ty.y).sub(tx.y.mul(ty.x))).clamp(-4, 4).toVar(); c.addAssign(vec3(1, 0.2, 0.08).mul(line(abs(det), fwidth(det).max(1e-4).mul(1.6))).mul(this.crit).mul(smoothstep(0.012, 0.03, length(p))).mul(0.9));
      const d = th.sub(this.src), rd = length(d), dash = smoothstep(0.1, 0.2, abs(fract(atan(d.y, d.x).mul(12 / (2 * Math.PI))).sub(0.5))); c.addAssign(vec3(0.5, 0.85, 1).mul(line(abs(rd.sub(SRC * 1.25)), fwidth(rd).max(0.0009))).mul(dash).mul(this.mark).mul(0.5));
      const eye = normalize(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(positionLocal)), vign = smoothstep(RW, RW * 0.86, length(th)).mul(0.75).add(0.25); return c.mul(vign).mul(smoothstep(0.03, 0.2, eye.z)).mul(GLOW).mul(1.55);
    })();
    const win = new THREE.Mesh(new THREE.CircleGeometry(RW, 128), m); win.position.set(0, CY, 0.012); win.name = 'window'; this.add(win); void positionWorld;
    const h = this.kit(); h.torus('brass', 0.036, 0.0042, [0, 0, 0.012], { r: [Math.PI / 2, 0, 0], seg: 48 }); h.torus('steelDark', 0.036, 0.006, [0, 0, 0.004], { r: [Math.PI / 2, 0, 0], seg: 48, sides: 6 }); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 4; h.sphere('brass', 0.007, [Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.013], 12); }
    this.puck = h.build('puck'); this.puck.position.set(0, CY, 0.014); this.root.add(this.puck); this.target.position.set(0, CY, 0.014); this.root.add(this.target);
    const round = (v: THREE.Vector3): [number, number] => { const x = v.x, y = v.y - CY, l = Math.hypot(x, y), q = l > RW * 0.9 ? (RW * 0.9) / l : 1; return [x * q, y * q]; };
    this.handle(this.puck, 'xy', 0.1, L('двигать линзу', 'move the lens'), (v) => { this.base.set(...round(v)); }, { onPress: () => { this.held = true; this.base.copy(this.lens.value as THREE.Vector2); this.phase = 0; }, onRelease: () => { this.held = false; }, onWheel: (s) => this.params.set('mass', this.num('mass') * 1.06 ** s) });
    this.handle(this.target, 'xy', 0.07, L('двигать галактику', 'move the galaxy'), (v) => { (this.src.value as THREE.Vector2).set(...round(v)); });
    this.glow(0x8fb4ff, 1.5, 3, [1.25, 2.3, 0.7]); this.home();
  }
  private home(): void { (this.src.value as THREE.Vector2).set(-0.08, 0.06); this.base.set(0.02, 0.0); this.phase = 0; this.curve = []; this.sync(0); }
  private sync(dt: number): void {
    const a = this.phase, k = this.params.bool('drift') && !this.held ? 1 : 0, x = this.base.x + (0.3 * Math.sin(a * 0.31)) * k, y = this.base.y + 0.17 * Math.sin(a * 0.43) * k, l = Math.hypot(x, y), q = l > RW * 0.9 ? (RW * 0.9) / l : 1, P = this.lens.value as THREE.Vector2; const s = this.held || !dt ? 1 : 1 - Math.exp(-7 * dt); P.x += (x * q - P.x) * s; P.y += (y * q - P.y) * s; this.puck.position.x = P.x; this.puck.position.y = CY + P.y;
    const S = this.src.value as THREE.Vector2; this.target.position.x = S.x; this.target.position.y = CY + S.y; const id = this.params.str('model') as LensModel; this.model.value = { point: 0, halo: 1, oval: 2, pair: 3 }[id]; this.E.value = THETA1 * Math.sqrt(this.num('mass')) * SEC; this.q.value = id === 'pair' ? this.num('shape') * 0.9 : this.num('shape');
  }
  protected onAction(): void { const S = this.src.value as THREE.Vector2; this.params.set('drift', false); this.base.copy(S); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'drift') { this.base.copy(this.lens.value as THREE.Vector2); this.phase = 0; } if (k === 'lens' || k === 'net' || k === 'crit') this[k === 'lens' ? 'on' : k].value = v ? 1 : 0; }
  protected onReset(): void { this.home(); }
  protected getState(): unknown { const S = this.src.value as THREE.Vector2; return { b: this.base.toArray(), s: S.toArray(), p: this.phase }; }
  protected setState(v: any): void { const ok = (a: any) => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite); if (ok(v?.b)) this.base.set(v.b[0], v.b[1]); if (ok(v?.s)) (this.src.value as THREE.Vector2).set(v.s[0], v.s[1]); if (Number.isFinite(v?.p)) this.phase = v.p; }
  protected tick(dt: number): void { if (!this.held) this.phase += dt; this.wait -= dt; if (this.wait <= 0) { this.wait = 0.1; this.measure(); this.curve.push(this.gain); if (this.curve.length > 240) this.curve.shift(); } }
  private measure(): void { const S = this.src.value as THREE.Vector2, P = this.lens.value as THREE.Vector2, E = this.E.value as number, u = Math.hypot(S.x - P.x, S.y - P.y); this.gain = this.params.bool('lens') ? shootGain(this.params.str('model') as LensModel, S.x - P.x, S.y - P.y, SRC * 0.6, E, this.q.value as number, u + 1.3 * E + SRC + (this.q.value as number), 130) : 1; }
  protected frame(dt: number, i: FrameInfo): void { this.sync(dt); if (i.tier !== 'far') this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), i.distance < 5); }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const top = Math.max(8, Math.ceil(Math.max(...this.curve, 1) / 4) * 4), P = new Plot(g, { x: W * 0.085, y: H * 0.2, w: W * 0.55, h: H * 0.62 }, { min: -24, max: 0, ticks: 4, label: t(L('секунды', 'seconds')) }, { min: 0, max: top, ticks: 4, format: (v) => `${v}×` }).frame(t(L('яркость голубой галактики', 'brightness of the blue galaxy')), H * 0.075), n = this.curve.length;
    P.line(n, (i) => [(i - n + 1) * 0.1, this.curve[i]], INK.blue, 3); if (n) P.dot(0, this.curve[n - 1], INK.white, 6);
    const E = (this.E.value as number) / SEC, S = this.src.value as THREE.Vector2, Q = this.lens.value as THREE.Vector2, b = Math.hypot(S.x - Q.x, S.y - Q.y) / SEC, x = W * 0.68, row = (y: number, a: string, v: string, c: string): void => { g.textAlign = 'left'; g.fillStyle = INK.text; g.font = `500 ${H * 0.078}px ${FONTS.sans}`; g.fillText(a, x, H * y); g.textAlign = 'right'; g.fillStyle = c; g.font = `700 ${H * 0.1}px ${FONTS.mono}`; g.fillText(v, W * 0.975, H * y); };
    g.textBaseline = 'middle'; row(0.2, t(L('усиление', 'gain')), `${this.gain.toFixed(1)}×`, INK.blue); row(0.36, 'θE', `${E.toFixed(2)}″`, INK.amber); row(0.52, t(L('промах β', 'offset β')), `${b.toFixed(2)}″`, INK.teal); const im = lensImages(b, E); row(0.68, t(L('образы', 'images')), this.params.str('model') === 'point' ? `${im[0].toFixed(1)}″ ${im[1].toFixed(1)}″` : this.params.str('model') === 'halo' ? (b < E ? '2' : '1') : '-', INK.text); row(0.84, t(L('масса', 'mass')), `${this.num('mass').toFixed(2)}·10¹²`, INK.text);
  }
}
