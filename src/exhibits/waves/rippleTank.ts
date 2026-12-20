import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { rayPlane } from '../../interaction/interaction';
import { G } from '../../science/ripples';
import { hallLight, WaterLight } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, attribute, varying, vec2, vec3, vec4, float, length, dot, max, min, abs, exp, sqrt, normalize, reflect, refract, smoothstep, select, mix, fract, fwidth, positionLocal, cameraPosition, modelWorldMatrix, modelWorldMatrixInverse, Fn } = TSL;
/** Tank, water level, drop from the glass bottom to the screen, distance that sets the sharpness of the light, depth of water that is drawn, steps per second. */
const W = 2.3, D = 1.3, WY = 0.9, DROP = 0.13, FOCUS = 0.42, WD = 0.035, RATE = 240, TH = 0.026, SX = 0.5, SLANT = 0.5;
const SRC = ['one', 'two', 'bar'], BAR = ['none', 'one', 'two', 'post'];

/** A glass-bottomed tank of water under a lamp: every wave is drawn in light on a screen below. */
export class RippleTank extends Experiment {
  private field!: Field2D; private stepPass!: Pass; private clearPass!: Pass; private snapPass!: Pass; private light!: WaterLight; private due = 0; private phase = 0; private env = 0; private finger: THREE.Vector3 | null = null; private was = new THREE.Vector3();
  private u = { c2: uniform(0.3), ratio: uniform(1), damp: uniform(0.999), a: uniform(new THREE.Vector4(-0.4, 0.2, 0, 0)), b: uniform(new THREE.Vector4(0.4, 0.2, 0, 0)), bar: uniform(0), wall: uniform(new THREE.Vector4(0, 0, 0.1, 0.3)), post: uniform(new THREE.Vector3(0.2, 0, 0)), push: uniform(new THREE.Vector4(0, 0, 1, 0)), rim: uniform(1), strobe: uniform(0), amp: uniform(0.003) };
  private dippers: THREE.Group[] = []; private heads: THREE.Object3D[] = []; private beam = new THREE.Group(); private wall = new THREE.Group(); private bars: THREE.Mesh[] = []; private post = new THREE.Group(); private touches: { enabled?: boolean }[] = [];

  constructor() {
    super({
      id: 'ripple-tank', wing: 'waves', title: L('Волновая ванна', 'The ripple tank'), category: 'simplified', size: { w: 2.6, d: 1.6, h: 2.2 }, spot: 0.12, console: { x: 1.62, z: 1.02, rot: -0.45 }, view: { x: 0, z: 1.62, look: 0.72 }, sound: { kind: 'water', gain: 0.12, pitch: 0.9 },
      card: {
        summary: L('Вода на стеклянном дне, сверху лампа, снизу экран. Каждый гребень собирает свет, как линза, и волны сами рисуют себя полосами.', 'Water on a glass bottom, a lamp above, a screen below. Every crest gathers light like a lens, so the waves draw themselves in bright lines.'),
        change: L('Ведите пальцем по воде. Двигайте вибраторы, стенку и столбик. Меняйте частоту, фазу, глубину, число щелей, подложите под воду стекло.', 'Run a finger through the water. Drag the dippers, the wall and the post. Change the frequency, phase, depth and slits, put a sheet of glass under the water.'),
        observe: L('Между двумя вибраторами лежат тихие дорожки: там гребень всегда встречает впадину. Над стеклом мельче, волна медленнее, и её фронт ломается. Пробки качаются, но никуда не плывут.', 'Between two dippers lie quiet lanes, where a crest always meets a trough. Over the glass the water is shallower, the wave slower, and its front bends. The corks bob but travel nowhere.'),
        math: L('∂²h/∂t² = ∂/∂x(c²·∂h/∂x) + ∂/∂y(c²·∂h/∂y)\nМелкая вода: c = √(g·H)\nУсиление: r₁ − r₂ = mλ\nТишина: r₁ − r₂ = (m + ½)λ\nНад стеклом: sin β / sin α = c₂ / c₁', '∂²h/∂t² = ∂/∂x(c²·∂h/∂x) + ∂/∂y(c²·∂h/∂y)\nShallow water: c = √(g·H)\nLoud: r₁ − r₂ = mλ\nQuiet: r₁ − r₂ = (m + ½)λ\nOver the glass: sin β / sin α = c₂ / c₁'),
        limits: L('Все волны бегут с одной скоростью, как на очень мелкой воде. В настоящей ванне короткая рябь обгоняет длинную, а поверхностное натяжение меняет её ход. Брызг нет, а фокус волн-линз нарочно усилен втрое, чтобы узор читался.', 'All waves run at one speed, as on very shallow water. In a real tank short ripples overtake longer ones and surface tension changes their pace. There is no splashing, and the focusing of the waves is made three times stronger on purpose, so that the pattern reads well.'),
      },
      params: {
        freq: { type: 'number', label: L('Частота', 'Frequency'), min: 1, max: 7, default: 3.6, unit: L('Гц', 'Hz'), digits: 1 },
        phase: { type: 'number', label: L('Сдвиг фазы', 'Phase shift'), min: 0, max: 360, default: 0, unit: '°', digits: 0 },
        height: { type: 'number', label: L('Размах', 'Wave height'), min: 0, max: 7, default: 4, unit: L('мм', 'mm'), digits: 1 },
        depth: { type: 'number', label: L('Глубина', 'Water depth'), min: 5, max: 50, default: 14, unit: L('мм', 'mm'), digits: 0 },
        source: { type: 'enum', label: L('Источник', 'Source'), default: 'two', options: [{ value: 'one', label: L('один', 'one') }, { value: 'two', label: L('два', 'two') }, { value: 'bar', label: L('планка', 'bar') }] },
        wall: { type: 'enum', label: L('Преграда', 'Barrier'), default: 'none', options: [{ value: 'none', label: L('нет', 'none') }, { value: 'one', label: L('щель', 'one slit') }, { value: 'two', label: L('две щели', 'two slits') }, { value: 'post', label: L('столбик', 'post') }] },
        slit: { type: 'number', label: L('Ширина щели', 'Slit width'), min: 3, max: 40, default: 8, unit: L('см', 'cm'), digits: 0 },
        shelf: { type: 'bool', label: L('Стекло на дне', 'Glass below'), default: false },
        rim: { type: 'bool', label: L('Берега гасят', 'Soft banks'), default: true },
        strobe: { type: 'bool', label: L('Стробоскоп', 'Strobe'), default: false },
      },
    });
  }

  // ------------------------------------------------------------ simulation; p = (x, z)
  /** 1 where water may be: outside the wall and the post. */
  private open(p: N): N {
    const w = this.u.wall, k = this.u.post, y = p.y.add(w.x.sub(1).mul(0.5).mul(w.w)).toVar(), near = abs(y.sub(y.div(w.w).round().clamp(0, w.x.sub(1).max(0)).mul(w.w))), wall = w.x.greaterThan(0.5).and(abs(p.x.sub(w.y)).lessThan(TH / 2)).and(near.greaterThan(w.z.mul(0.5)));
    return select(wall.or(k.z.greaterThan(0.5).and(length(p.sub(k.xy)).lessThan(0.09))), float(0), float(1));
  }
  /** 1 over the sheet of glass, with a soft edge of `e` metres. */
  private over(p: N, e: number): N { return smoothstep(-e, e, p.x.sub(SX).add(p.y.mul(SLANT))); }
  private rule(s: CellAccess): N {
    const U = this.u, cx = W / this.field.w, cz = D / this.field.h, p = s.uv.sub(0.5).mul(vec2(W, D)).toVar(), me = s.at(0, 0).toVar(), k = (dx: number, dy: number) => mix(float(1), U.ratio, this.over(p.add(vec2((dx * cx) / 2, (dy * cz) / 2)), 0.006));
    const flux = (dx: number, dy: number) => s.at(dx, dy).x.sub(me.x).mul(this.open(p.add(vec2(dx * cx, dy * cz)))).mul(k(dx, dy)), lap = flux(1, 0).add(flux(-1, 0)).add(flux(0, 1)).add(flux(0, -1)).mul(4).add(flux(1, 1)).add(flux(-1, 1)).add(flux(1, -1)).add(flux(-1, -1)).div(6);
    const e = max(abs(p.x).sub(W / 2 - 0.16), abs(p.y).sub(D / 2 - 0.16)).div(0.16).clamp(0, 1), sg = e.mul(e).mul(0.11).mul(U.rim).add(U.damp).toVar(), g = (q: N, r: number) => exp(dot(q, q).div(-2 * r * r));
    const src = g(p.sub(U.a.xy), 0.013).mul(U.a.z).add(g(p.sub(U.b.xy), 0.013).mul(U.b.z)).add(exp(p.x.sub(U.a.x).mul(p.x.sub(U.a.x)).div(-2 * 0.012 * 0.012)).mul(U.bar).mul(smoothstep(D / 2 - 0.02, D / 2 - 0.12, abs(p.y)))), hand = dot(p.sub(U.push.xy), p.sub(U.push.xy)).div(U.push.z.mul(U.push.z)).toVar();
    const next = me.x.mul(2).sub(me.y.mul(sg.oneMinus())).add(lap.mul(U.c2)).add(src).div(sg.add(1)).add(U.push.w.mul(hand.oneMinus()).mul(exp(hand.negate()))); return vec4(next.clamp(-9, 9).mul(this.open(p)), me.x, me.z, 1);
  }
  /** Surface height in metres: the live one or the one caught by the strobe. */
  private h(p: N): N { const s = this.field.sample(p.div(vec2(W, D)).add(0.5)).level(0); return mix(s.x, s.z, this.u.strobe).mul(0.001); }
  private slope(p: N): N { const e = (W / this.field.w) * 1.2; return vec2(this.h(p.add(vec2(e, 0))).sub(this.h(p.sub(vec2(e, 0)))), this.h(p.add(vec2(0, e))).sub(this.h(p.sub(vec2(0, e))))).div(2 * e); }

  // ------------------------------------------------------------ pictures
  private waterMaterial(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial(), p = positionLocal.xz; m.positionNode = vec3(positionLocal.x, this.h(p).mul(smoothstep(0, 0.01, min(float(W / 2).sub(abs(p.x)), float(D / 2).sub(abs(p.y))))), positionLocal.z);
    m.colorNode = Fn(() => {
      const q = varying(positionLocal.xz).toVar(), eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz), v = normalize(vec3(q.x, 0, q.y).sub(eye)).toVar(), s = this.slope(q).toVar(), n = normalize(vec3(s.x.negate(), 1, s.y.negate())).toVar(), t = refract(v, n, float(1 / 1.333)).toVar();
      const P0 = q.add(t.xz.div(t.y.negate().max(0.2)).mul(WD)).toVar(), o = t.xz.mul(1.333).toVar(), oy = sqrt(float(1).sub(dot(o, o)).max(0.02)).toVar(), dir = vec3(o.x, oy.negate(), o.y).toVar(), hx = W / 2 + 0.01, hz = D / 2 + 0.01; // through the glass into the box below
      const side = vec2(select(dir.x.greaterThan(0), float(hx).sub(P0.x), P0.x.add(hx)).div(abs(dir.x).max(1e-4)), select(dir.z.greaterThan(0), float(hz).sub(P0.y), P0.y.add(hz)).div(abs(dir.z).max(1e-4))).toVar(), tw = min(side.x, side.y), tf = float(DROP).div(oy), hitWall = tw.lessThan(tf).toVar(), P = P0.add(dir.xz.mul(min(tw, tf))).toVar(), y = oy.mul(min(tw, tf)).toVar();
      const lit = this.light.at(P).toVar(), e = min(float(W / 2).sub(abs(P.x)), float(D / 2).sub(abs(P.y))), g = P.div(0.1), gl = abs(fract(g.sub(0.5)).sub(0.5)).div(fwidth(g).max(1e-4)), grid = smoothstep(1.3, 0.3, min(gl.x, gl.y)).mul(0.1), fall = exp(dot(P, P).mul(-0.42)), k = lit.sub(1).mul(1.25).add(1).max(0.03).toVar();
      const deep = vec3(0.012, 0.11, 0.2), mid = vec3(0.045, 0.33, 0.44), hot = vec3(0.95, 0.96, 0.86), x = k.mul(0.46).clamp(0, 1.4).toVar(), tone = mix(mix(deep, mid, smoothstep(0, 0.48, x)), hot, smoothstep(0.44, 1.2, x)).mul(k.mul(0.45).add(0.5)), screen = tone.mul(fall).mul(float(1).sub(grid)).mul(smoothstep(0, 0.03, e).mul(0.7).add(0.3));
      const walls = vec3(0.05, 0.16, 0.2).mul(exp(float(DROP).sub(y).mul(-7))).mul(fall.mul(0.9).add(0.1)), over = this.over(P0, 0.004).mul(this.u.ratio.lessThan(0.999).select(1, 0)), edge = exp(abs(P0.x.sub(SX).add(P0.y.mul(SLANT))).mul(-260)).mul(this.u.ratio.lessThan(0.999).select(1, 0));
      const body = select(hitWall, walls, screen).mul(mix(vec3(1), vec3(0.78, 1.0, 0.9), over)).add(vec3(0.5, 0.95, 0.8).mul(edge).mul(0.35)), c = dot(v, n).negate().clamp(0, 1), F = float(0.02).add(float(0.98).mul(float(1).sub(c).pow(5))).toVar(), r = reflect(v, n).toVar();
      const lamp = vec3(0, 1.22, 0).sub(vec3(q.x, 0, q.y)), gl2 = dot(r, normalize(lamp)).max(0), glint = gl2.pow(1600).mul(14).add(gl2.pow(90).mul(0.1)); // the lamp above mirrors itself in every facet
      return body.mul(1.0).mul(GLOW).mul(F.oneMinus()).add(hallLight(normalize(modelWorldMatrix.mul(vec4(r.x, abs(r.y), r.z, 0)).xyz), 0.04).mul(F)).add(vec3(1, 0.94, 0.82).mul(glint).mul(GLOW));
    })(); m.name = 'ripple-water'; return m;
  }
  /** Corks that ride on the waves; moved by the graphics card. */
  private corks(): void {
    const n = 7, g = new THREE.InstancedBufferGeometry(), s = new THREE.CylinderGeometry(0.013, 0.011, 0.016, 18).toNonIndexed(), at = new Float32Array(n * 2); const spots = [[-0.75, 0.34], [-0.2, 0.42], [0.36, 0.46], [0.86, 0.12], [-0.9, -0.28], [0.06, -0.12], [0.7, -0.4]]; spots.forEach((q, i) => at.set(q, i * 2));
    g.setAttribute('position', s.attributes.position); g.setAttribute('normal', s.attributes.normal); g.setAttribute('cP', new THREE.InstancedBufferAttribute(at, 2)); g.instanceCount = n; const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 }), p = attribute('cP', 'vec2'), k = this.slope(p).mul(2.5), l = positionLocal;
    m.positionNode = vec3(p.x.add(l.x).sub(k.x.mul(l.y)), this.h(p).mul(1.6).add(l.y).add(k.x.mul(l.x)).add(k.y.mul(l.z)).add(0.003), p.y.add(l.z).sub(k.y.mul(l.y))); m.colorNode = mix(vec3(0.62, 0.36, 0.17), vec3(0.75, 0.07, 0.04), smoothstep(0.0045, 0.0055, l.y)); m.name = 'cork';
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.position.y = WY; this.add(o);
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    const q = this.ctx.quality.simScale, w = q < 0.75 ? 288 : q > 1.2 ? 512 : 416, h = Math.round((w * D) / W / 2) * 2; this.field = new Field2D(this.ctx.renderer, w, h); this.defer(() => this.field.dispose()); this.stepPass = this.field.pass((s) => this.rule(s)); this.clearPass = this.field.pass(() => vec4(0)); this.snapPass = this.field.pass((s) => { const v = s.at(0, 0); return vec4(v.x, v.y, v.x, 1); }); this.field.run(this.clearPass, 2);
    this.light = new WaterLight(this.ctx.renderer, [W / 2 + 0.02, D / 2 + 0.02], [W, D], Math.round(640 * Math.min(1.2, Math.max(0.6, q))), (p) => this.slope(p), float(FOCUS), (p) => this.open(p)); this.defer(() => this.light.dispose());
    const k = this.kit(); this.frameOf(k); this.addKit(k); const g = new THREE.PlaneGeometry(W, D, 180, 100); g.rotateX(-Math.PI / 2); const water = new THREE.Mesh(g, this.waterMaterial()); water.position.y = WY; water.frustumCulled = false; this.add(water); this.corks(); this.parts(); this.glow(0x7fd0e0, 0.5, 2.4, [0, WY + 0.5, -0.2]);
    const at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), point = (ray: THREE.Ray) => { const r = rayPlane(ray, water.getWorldPosition(at), up, new THREE.Vector3()); if (!r) return null; water.worldToLocal(r); return Math.abs(r.x) < W / 2 && Math.abs(r.z) < D / 2 ? r : null; };
    this.touch({ object: water, box: new THREE.Box3(new THREE.Vector3(-W / 2, -0.01, -D / 2), new THREE.Vector3(W / 2, 0.005, D / 2)), cursor: 'press', hint: L('тронуть воду', 'touch the water'), reach: 3.4, onPress: (i) => { const p = point(i.ray); if (!p) return; this.finger = p; this.was.copy(p); this.poke(p, 0.035, -5); this.ctx.audio.blip(water.localToWorld(p.clone()), { freq: 560 + Math.random() * 300, dur: 0.09, gain: 0.14, slide: 1.6 }); }, onDrag: (i) => { this.finger = point(i.ray); }, onRelease: () => { this.finger = null; } }); this.apply();
  }
  private poke(p: THREE.Vector3, r: number, a: number): void { (this.u.push.value as THREE.Vector4).set(p.x, p.z, r, a); }
  private frameOf(k: ModelKit): void {
    const b = 0.06, x = W / 2 + b / 2, z = D / 2 + b / 2, y0 = WY - WD - DROP - 0.02, H = WY + 0.035 - y0; // the light box with its water tray
    for (const s of [-1, 1]) { k.box('walnutGloss', W + 2 * b, H, b, [0, y0 + H / 2, s * z], { bevel: 0.012, grain: 'x' }); k.box('walnutGloss', b, H, D, [s * x, y0 + H / 2, 0], { bevel: 0.012, grain: 'z' }); k.box('brass', W + 0.02, 0.006, 0.012, [0, WY + 0.035, s * (D / 2 + 0.006)], { bevel: 0.002 }); k.box('brass', 0.012, 0.006, D + 0.02, [s * (W / 2 + 0.006), WY + 0.035, 0], { bevel: 0.002 }); k.box('brass', W + 2 * b + 0.004, 0.008, b * 0.2, [0, y0 + 0.05, s * (z + b * 0.42)], { bevel: 0.002 }); for (const t of [-1, 1]) { k.box('brass', 0.09, H + 0.012, 0.012, [s * (x - 0.012), y0 + H / 2, t * (z + b / 2)], { bevel: 0.003 }); k.box('brass', 0.012, H + 0.012, 0.09, [s * (x + b / 2), y0 + H / 2, t * (z - 0.012)], { bevel: 0.003 }); for (const yy of [0.05, H - 0.05]) k.screw([s * (x - 0.012), y0 + yy, t * (z + b / 2 + 0.006)], [(t * Math.PI) / 2, 0, 0], 0.009, 'steel'); } }
    k.box('steelDark', W + b, 0.02, D + b, [0, y0 + 0.01, 0]); for (const s of [-1, 1]) k.box('rubber', 0.004, 0.03, D, [s * (W / 2 - 0.002), WY + 0.012, 0], { bevel: 0 });
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.lathe('steelDark', [[0.05, 0], [0.055, 0.012], [0.04, 0.03], [0.026, 0.05], [0.024, y0 * 0.5], [0.034, y0 * 0.86], [0.05, y0]], [s * (W / 2 - 0.12), 0, t * (D / 2 - 0.1)], { seg: 24 }); for (const t of [-1, 1]) k.rod('brass', [-(W / 2 - 0.12), 0.13, t * (D / 2 - 0.1)], [W / 2 - 0.12, 0.13, t * (D / 2 - 0.1)], 0.01); for (const s of [-1, 1]) k.rod('brass', [s * (W / 2 - 0.12), 0.13, -(D / 2 - 0.1)], [s * (W / 2 - 0.12), 0.13, D / 2 - 0.1], 0.01);
    k.box('enamelBlack', 0.72, 0.075, 0.008, [0, y0 + H * 0.46, z + b / 2 + 0.002], { bevel: 0.003 }); k.label(L('ГДЕ ГРЕБЕНЬ ВСТРЕЧАЕТ ВПАДИНУ, ТАМ ТИШИНА', 'WHERE CREST MEETS TROUGH, THERE IS CALM'), [0, y0 + H * 0.46, z + b / 2 + 0.0068], 0.026, { font: 'serif', weight: 700, color: '#e8c987' });
    for (let i = 0; i <= 22; i++) k.box('ivory', 0.0016, 0.0008, i % 5 ? 0.012 : 0.024, [-1.1 + i * 0.1, WY + 0.0353, z + 0.014], { bevel: 0 });
    // lamp on a swan neck
    const bz = -z - b / 2; const nx = -W / 2 + 0.06; k.box('brassDark', 0.1, 0.14, 0.03, [nx, WY - 0.09, bz - 0.014], { bevel: 0.006 }); k.lathe('brass', [[0.02, 0], [0.03, 0.01], [0.03, 0.05], [0.02, 0.06]], [nx, WY - 0.14, bz - 0.045], { seg: 24 }); k.tube('brass', [[nx, WY - 0.16, bz - 0.045], [nx, WY + 0.4, bz - 0.045], [nx + 0.02, WY + 0.95, bz - 0.03], [nx + 0.25, WY + 1.32, bz + 0.12], [-0.45, WY + 1.46, -0.28], [-0.08, WY + 1.44, -0.05], [0, WY + 1.35, 0]], 0.015, { smooth: 40, sides: 12 });
    k.lathe('brassDark', [[0, 0.13], [0.026, 0.13], [0.03, 0.06], [0.05, 0.04], [0.085, 0], [0.12, -0.05], [0.124, -0.056], [0.114, -0.055], [0.08, -0.006], [0, 0.02]], [0, WY + 1.24, 0], { seg: 44 }); k.sphere(this.ctx.lib.glow(0xfff0d0, 5), 0.026, [0, WY + 1.22, 0], 20); k.torus('brass', 0.122, 0.004, [0, WY + 1.186, 0], { seg: 44 }); k.collider('box', [0, WY / 2, 0], [W + 2 * b, WY, D + 2 * b]);
  }
  private parts(): void {
    const keep = (o: THREE.Object3D, p: THREE.Vector3) => { o.position.x = THREE.MathUtils.clamp(p.x, -1.02, 1.02); o.position.z = THREE.MathUtils.clamp(p.z, -0.52, 0.52); this.sync(); };
    [0, 1].forEach((i) => { const g = new THREE.Group(), k = this.kit(); k.lathe('brass', [[0, 0], [0.03, 0], [0.03, 0.006], [0.02, 0.01], [0.006, 0.014]], [0, -WD, 0], { seg: 28 }); k.cyl('steel', 0.0035, 0.15, [0.026, 0.03, 0], { seg: 10 }); k.cyl('steel', 0.0035, 0.15, [-0.026, 0.03, 0], { seg: 10 }); k.lathe(i ? 'enamelBlue' : 'enamelRed', [[0, 0.09], [0.034, 0.09], [0.037, 0.096], [0.037, 0.13], [0.03, 0.142], [0, 0.145]], [0, 0, 0], { seg: 32 }); k.torus('brass', 0.037, 0.003, [0, 0.1, 0], { seg: 32, sides: 6 }); g.add(k.build('dipper')); const h = this.kit(); h.sphere('chrome', 0.014, [0, 0.002, 0], 20); h.cyl('chrome', 0.004, 0.09, [0, 0.05, 0], { seg: 12 }); const head = h.build('head'); g.add(head); this.heads.push(head); g.position.set(i ? 0.19 : -0.19, WY, -0.3); this.dippers.push(g); this.add(g); this.touches.push(this.handle(g, 'xz', 0.085, L('вибратор: тянуть', 'dipper: drag it'), (p) => keep(g, p))); });
    const k = this.kit(); k.box('brass', 0.024, 0.02, D - 0.06, [0, 0.004, 0], { bevel: 0.004 }); k.box('brassDark', 0.034, 0.02, D + 0.16, [0, 0.11, 0], { bevel: 0.004 }); for (const s of [-1, -0.33, 0.33, 1]) k.cyl('steel', 0.005, 0.1, [0, 0.06, s * (D / 2 - 0.1)], { seg: 10 }); for (const s of [-1, 1]) k.box('brassDark', 0.05, 0.1, 0.03, [0, 0.07, s * (D / 2 + 0.05)], { bevel: 0.005 }); this.beam.add(k.build('beam')); this.beam.position.set(-0.98, WY, 0); this.add(this.beam);
    const plate = new THREE.BoxGeometry(TH, 0.07, 1); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(plate, this.ctx.lib.get('brass')); b.position.y = 0.0; b.castShadow = true; this.bars.push(b); this.wall.add(b); } const r = this.kit(); r.box('brassDark', 0.014, 0.012, D + 0.1, [0, 0.042, 0], { bevel: 0.002 }); for (const s of [-1, 1]) r.box('brassDark', 0.06, 0.04, 0.034, [0, 0.055, s * (D / 2 + 0.03)], { bevel: 0.004 }); r.knob('enamelBlack', 0.022, 0.026, [0, 0.075, D / 2 + 0.03]); this.wall.add(r.build('rail')); this.wall.position.set(0, WY, 0); this.add(this.wall);
    const grip = new THREE.Object3D(); grip.position.set(0, 0.07, D / 2 + 0.03); this.wall.add(grip); const slide = (d: number) => { this.wall.position.x = THREE.MathUtils.clamp(this.wall.position.x + d, -0.7, 0.75); this.sync(); }; this.touches.push(this.touch({ object: grip, radius: 0.08, cursor: 'grab', hint: L('двигать стенку', 'slide the wall'), reach: 3.2, onDrag: (i) => slide(i.dx * (i.fine ? 0.0006 : 0.0022)), onWheel: (s, f) => slide(s * (f ? 0.004 : 0.02)) }));
    const c = this.kit(); c.lathe('copper', [[0.09, -WD], [0.09, 0.05], [0.084, 0.06], [0.03, 0.062], [0, 0.062]], [0, 0, 0], { seg: 48 }); c.knob('enamelBlack', 0.016, 0.024, [0, 0.062, 0]); this.post.add(c.build('post')); this.post.position.set(0.1, WY, 0.12); this.add(this.post); this.touches.push(this.handle(this.post, 'xz', 0.11, L('столбик: тянуть', 'post: drag it'), (p) => keep(this.post, p)));
  }
  private apply(): void {
    const src = SRC.indexOf(this.params.str('source')), b = BAR.indexOf(this.params.str('wall')), H = this.num('depth') / 1000, U = this.u, n = b === 1 ? 1 : b === 2 ? 2 : 0, w = this.num('slit') / 100, gap = n === 2 ? Math.max(0.3, w + 0.08) : 0.5;
    U.c2.value = (G * H * 1) / RATE ** 2 / (W / this.field.w) ** 2; U.ratio.value = this.params.bool('shelf') ? Math.max(0.22, 1 - 0.0085 / Math.max(0.0109, H)) : 1; U.damp.value = 0.0007; U.rim.value = this.params.bool('rim') ? 1 : 0; U.strobe.value = this.params.bool('strobe') ? 1 : 0;
    this.dippers[0].visible = src < 2; this.dippers[1].visible = src === 1; this.beam.visible = src === 2; this.touches[0].enabled = src < 2; this.touches[1].enabled = src === 1; this.wall.visible = n > 0; this.touches[2].enabled = n > 0; this.post.visible = b === 3; this.touches[3].enabled = b === 3;
    (U.wall.value as THREE.Vector4).set(n, this.wall.position.x, w, gap); let z = -D / 2; this.bars.forEach((o, i) => { const c = (i - (n - 1) / 2) * gap, e = i < n ? c - w / 2 : D / 2, l = i <= n ? e - z : 0; o.visible = l > 0.002; o.position.z = z + l / 2; o.scale.z = Math.max(0.001, l); z = c + w / 2; }); this.sync();
  }
  private sync(): void { const U = this.u, [a, b] = this.dippers, bar = this.params.str('source') === 'bar'; U.a.value.x = bar ? this.beam.position.x : a.position.x; U.a.value.y = a.position.z; U.b.value.x = b.position.x; U.b.value.y = b.position.z; U.wall.value.y = this.wall.position.x; U.post.value.set(this.post.position.x, this.post.position.z, this.post.visible ? 1 : 0); }

  // ------------------------------------------------------------ life
  protected onParam(key: string): void { if (key === 'source' || key === 'wall') { this.env = 0; this.field.run(this.clearPass, 2); } this.apply(); }
  private home(): void { this.dippers[0].position.set(-0.19, WY, -0.3); this.dippers[1].position.set(0.19, WY, -0.3); this.wall.position.x = 0; this.post.position.set(0.1, WY, 0.12); }
  protected onReset(): void { this.home(); this.phase = this.env = this.due = 0; this.field.run(this.clearPass, 2); this.apply(); }
  protected getState(): unknown { return [...this.dippers, this.wall, this.post].map((o) => [+o.position.x.toFixed(3), +o.position.z.toFixed(3)]); }
  protected setState(v: any): void { if (!Array.isArray(v)) return; [...this.dippers, this.wall, this.post].forEach((o, i) => { const q = v[i]; if (Array.isArray(q) && q.every(Number.isFinite)) { o.position.x = THREE.MathUtils.clamp(q[0], -1.02, 1.02); o.position.z = THREE.MathUtils.clamp(q[1], -0.52, 0.52); } }); this.apply(); }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; const U = this.u, f = this.num('freq'), H = this.num('depth') / 1000, c = Math.sqrt(G * H), a = this.num('height') / 2, src = this.params.str('source'), sh = (this.num('phase') * Math.PI) / 180, cell = W / this.field.w;
    const point = (9 * c * c * a) / RATE ** 2 / (2 * Math.PI * 0.013 ** 2), line = (2 * c * 2 * Math.PI * f * a) / RATE ** 2 / (Math.sqrt(2 * Math.PI) * 0.012); void cell;
    if (this.finger) { const d = this.finger.distanceTo(this.was); if (d > 0.008) { this.poke(this.finger, 0.032, -Math.min(2.4, d * 60)); this.was.copy(this.finger); } }
    this.due = Math.min(26, this.due + dt * RATE); while (this.due >= 1) { this.due--; const p0 = this.phase; this.phase += (2 * Math.PI * f) / RATE; this.env += (1 - this.env) * 0.008; const s = Math.sin(this.phase) * this.env, s2 = Math.sin(this.phase + sh) * this.env; U.a.value.z = src === 'bar' ? 0 : s * point; U.b.value.z = src === 'two' ? s2 * point : 0; U.bar.value = src === 'bar' ? s * line : 0; this.field.run(this.stepPass); U.push.value.w = 0; if (Math.floor(p0 / (2 * Math.PI)) !== Math.floor(this.phase / (2 * Math.PI)) && this.params.bool('strobe')) this.field.run(this.snapPass); }
    if (this.phase > 1e4) this.phase %= 2 * Math.PI; const m = a * 0.0022; this.heads[0].position.y = Math.sin(this.phase) * m; this.heads[1].position.y = Math.sin(this.phase + sh) * m; this.beam.children[0].position.y = Math.sin(this.phase) * m;
  }
  protected frame(_dt: number, i: FrameInfo): void { if (i.distance < 12) this.light.render(); }
}
