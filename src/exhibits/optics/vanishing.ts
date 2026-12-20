import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { hallLight, solidGlass } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec2, vec3, vec4, float, int, length, dot, max, min, abs, sqrt, normalize, smoothstep, select, mix, refract, reflect, exp, cos, sin, fract, fwidth, Fn, If, Loop, Break, positionLocal, modelWorldMatrix, modelWorldMatrixInverse, cameraPosition, varying } = TSL;
/** Beaker: inner and outer radius, height, floor thickness; its origin stands on the cabinet at height Y0. */
const RI = 0.2, RO = 0.209, H = 0.52, FL = 0.016, Y0 = 0.9, NB = 1.474, CARD = { w: 0.9, h: 0.8, y: 0.4, z: -0.3, d: 0.56 }, KINDS = ['duck', 'tubes', 'gem'], TOPS = [0.155, 0.17, 0.13], LOW = [0.13, 0.135, 0.12];

/** Glass in a liquid of the same refractive index. Every ray is refracted at every surface it meets. */
export class Vanishing extends Experiment {
  private u = { nl: uniform(1.474), ng: uniform(1.474), level: uniform(0.2), lift: uniform(0.2), spin: uniform(0), kind: uniform(0), inv: uniform(new THREE.Matrix3()) };
  private hook = new THREE.Group(); private wheel = new THREE.Group(); private display!: Screen; private level = 0.24; private lift = 0.2; private spun = 0.5;

  constructor() {
    super({
      id: 'vanishing', wing: 'optics', title: L('Исчезающее стекло', 'The vanishing glass'), category: 'exact', size: { w: 1.55, d: 0.9, h: 2.0 }, spot: 0.3, console: { x: 1.22, z: 0.75, rot: -0.45 }, view: { x: 0, z: 1.1, look: 1.22 }, sound: { kind: 'water', gain: 0.06, pitch: 1.2 },
      card: {
        summary: L('Стекло видно только потому, что свет в нём идёт медленнее, чем снаружи. В масле с тем же показателем преломления оно исчезает.', 'You see glass only because light is slower inside it than outside. In an oil of the same refractive index it disappears.'),
        change: L('Поднимайте и опускайте фигуру за шток, крутите вентиль уровня. Подберите показатели жидкости и стекла.', 'Raise and lower the figure by its rod, turn the valve for the level. Match the index of the liquid to that of the glass.'),
        observe: L('Ниже уровня масла утки нет, хотя шток продолжает её держать. Стоит показателям разойтись на одну сотую, и контур проступает снова. Сама жидкость работает линзой и переворачивает сетку за стаканом.', 'Below the oil there is no duck, though the rod still holds it. Let the indices differ by one hundredth and the outline returns. The liquid itself is a lens that flips the grid behind the beaker.'),
        math: L('Снеллиус: n₁·sin θ₁ = n₂·sin θ₂\nОтражение: R = ((n₁ − n₂)/(n₁ + n₂))²\nn₁ = n₂: R = 0, луч не ломается\nВода 1,33 · масло 1,47 · стекло 1,47', 'Snell: n₁·sin θ₁ = n₂·sin θ₂\nReflection: R = ((n₁ − n₂)/(n₁ + n₂))²\nn₁ = n₂: R = 0, the ray goes straight\nWater 1.33 · oil 1.47 · glass 1.47'),
        limits: L('Каждый луч честно преломляется до 14 раз, но отражённые внутри лучи дальше не прослеживаются. Дисперсии нет: настоящее стекло исчезает точно лишь для одной длины волны, остальные дают слабую цветную кайму.', 'Each ray is truly refracted up to 14 times, but the rays reflected inside are not followed further. There is no dispersion: real glass vanishes exactly at one wavelength only, the others leave a faint coloured fringe.'),
      },
      params: {
        object: { type: 'enum', label: L('Фигура', 'Figure'), default: 'duck', options: [{ value: 'duck', label: L('утка', 'duck') }, { value: 'tubes', label: L('трубки', 'tubes') }, { value: 'gem', label: L('кристалл', 'crystal') }] },
        nl: { type: 'number', label: L('n жидкости', 'n of liquid'), min: 1, max: 1.8, default: 1.474, step: 0.001, digits: 3 },
        ng: { type: 'number', label: L('n стекла', 'n of glass'), min: 1.3, max: 1.9, default: 1.474, step: 0.001, digits: 3 },
        level: { type: 'number', label: L('Уровень', 'Level'), min: 0, max: 46, default: 24, unit: L('см', 'cm'), digits: 0 },
        lift: { type: 'number', label: L('Высота', 'Height'), min: 12, max: 60, default: 29, unit: L('см', 'cm'), digits: 0 },
        spin: { type: 'number', label: L('Вращение', 'Rotation'), min: 0, max: 1, default: 0.12, unit: L('об/с', 'rev/s'), digits: 2 },
        match: { type: 'action', label: L('Совпадение', 'Match'), color: 0x2f7f86 },
        water: { type: 'action', label: L('Вода', 'Water'), color: 0x9a6a1c },
      },
    });
  }

  // ------------------------------------------------------------ shader
  /** Backlit card behind the beaker, x and y in metres from its centre. The same function lights the real card. */
  private card = Fn(([p, soft]: N[]) => {
    const g = p.div(0.05).toVar(), w = soft.div(0.05), l = abs(fract(g.sub(0.5)).sub(0.5)), grid = max(smoothstep(w.add(0.018), 0.018, l.x), smoothstep(w.add(0.018), 0.018, l.y)).mul(float(1).div(w.mul(8).add(1))), b = abs(p.sub(vec2(0, 0.02))), r = length(p.sub(vec2(0, 0.02))), ring = smoothstep(0.004, 0.002, abs(r.sub(0.2))).add(smoothstep(0.003, 0.0015, abs(r.sub(0.1)))).clamp(0, 1), mark = smoothstep(0.004, 0.002, min(b.x, b.y)).mul(smoothstep(0.26, 0.255, r));
    const side = smoothstep(-0.01, 0.01, p.x), ink = mix(vec3(0.75, 0.2, 0.06), vec3(0.04, 0.22, 0.4), side), paper = mix(vec3(0.92, 0.74, 0.48), vec3(0.58, 0.78, 0.82), side).mul(smoothstep(0.62, 0.05, length(p.mul(vec2(0.9, 1)))).mul(0.6).add(0.35));
    return mix(paper, ink.mul(0.35), max(grid.mul(0.75), max(ring, mark))).mul(0.58);
  }).setLayout({ name: 'vanishCard', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'soft', type: 'float' }] });
  private figure = Fn(([p, kind, lift, spin]: N[]) => {
    const q0 = p.sub(vec3(0, lift, 0)).toVar(), c = cos(spin), s = sin(spin), q = vec3(q0.x.mul(c).sub(q0.z.mul(s)), q0.y, q0.x.mul(s).add(q0.z.mul(c))).toVar(), d = float(1).toVar();
    const ell = (v: N, r: [number, number, number]) => { const R = vec3(...r), a = length(v.div(R)), b = length(v.div(R.mul(R))); return a.mul(a.sub(1)).div(b.max(1e-4)); }, smin = (a: N, b: N, k: number) => { const h = max(float(k).sub(abs(a.sub(b))), 0).div(k); return min(a, b).sub(h.mul(h).mul(k / 4)); };
    If(kind.lessThan(0.5), () => {
      q.divAssign(1.25);
      const body = ell(q.sub(vec3(-0.012, -0.04, 0)), [0.102, 0.062, 0.07]), tail = ell(q.sub(vec3(-0.1, 0.002, 0)), [0.036, 0.02, 0.03]), neck = length(q.sub(vec3(0.05, 0.02, 0))).sub(0.034), head = length(q.sub(vec3(0.062, 0.072, 0))).sub(0.046), beak = ell(q.sub(vec3(0.112, 0.062, 0)), [0.034, 0.011, 0.024]), wing = ell(vec3(q.x.add(0.024), q.y.add(0.026), abs(q.z).sub(0.06)), [0.062, 0.03, 0.02]);
      d.assign(smin(smin(smin(smin(body, tail, 0.05), smin(neck, head, 0.03), 0.04), wing, 0.012), beak, 0.012).mul(1.25));
    }).ElseIf(kind.lessThan(1.5), () => {
      const cap = (v: N, r: number, w: number, h: number) => { const a = abs(length(v.xz).sub(r)).sub(w), b = abs(v.y).sub(h); return max(a, b).min(0).add(length(max(vec2(a, b), 0))).sub(0.0008); }, tilt = (v: N, a: number, z: number) => { const C = Math.cos(a), S = Math.sin(a); return vec3(v.x.mul(C).sub(v.y.mul(S)), v.x.mul(S).add(v.y.mul(C)), v.z.sub(z)); };
      const a = cap(q, 0.034, 0.005, 0.12), b = cap(tilt(q, 0.42, 0.072), 0, 0.016, 0.125), e = cap(tilt(q, -0.5, -0.068), 0.016, 0.0045, 0.12); d.assign(min(a, min(b, e)));
    }).Else(() => { const f = (1 + Math.sqrt(5)) / 2, n = 1 / Math.hypot(1, f), v = abs(q), k = vec3(0, n, n * f); d.assign(max(max(dot(v, k), dot(v, k.yzx)), dot(v, k.zxy)).sub(0.11)); });
    return d;
  }).setLayout({ name: 'vanishFigure', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'kind', type: 'float' }, { name: 'lift', type: 'float' }, { name: 'spin', type: 'float' }] });
  private glassMaterial(): THREE.MeshBasicNodeMaterial {
    const U = this.u, map = (p: N): N => this.figure(p, U.kind, U.lift, U.spin), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.FrontSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
    const world = (d: N) => modelWorldMatrix.mul(vec4(d, 0)).xyz;
    const medium = Fn(([p, nl, level]: N[]) => { const r = length(p.xz).toVar(), y = p.y, n = float(1).toVar(); If(r.lessThan(RO).and(y.greaterThan(0)).and(y.lessThan(H)), () => { If(r.greaterThan(RI).or(y.lessThan(FL)), () => { n.assign(NB); }).Else(() => { n.assign(select(y.lessThan(level.add(FL)), nl, float(1))); }); }); return n; }).setLayout({ name: 'vanishMedium', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'nl', type: 'float' }, { name: 'level', type: 'float' }] });
    /** Light from outside along a ray that has left the beaker. */
    const outside = Fn(([p, d]: N[]) => {
      const col = vec3(0).toVar(), dz = min(d.z, -1e-4), tz = float(CARD.z).sub(p.z).div(dz).toVar(), ty = p.y.negate().div(min(d.y, -1e-4)).toVar(), q = p.xy.add(d.xy.mul(tz)).sub(vec2(0, CARD.y)).toVar(), f = p.xz.add(d.xz.mul(ty)).toVar(), hit = float(0).toVar();
      If(d.z.lessThan(0).and(q.y.greaterThan(-CARD.h / 2)).and(q.y.lessThan(CARD.h / 2)).and(abs(q.x).lessThan(CARD.w / 2)), () => { hit.assign(1); }).ElseIf(d.y.lessThan(0).and(abs(f.x).lessThan(CARD.w / 2)).and(f.y.greaterThan(CARD.z)).and(f.y.lessThan(CARD.z + CARD.d)), () => { q.assign(vec2(f.x, f.y.sub(CARD.z).add(CARD.h / 2).negate())); hit.assign(1); });
      If(hit.greaterThan(0.5), () => { col.assign(this.card(q, float(0.0012)).mul(GLOW)); }).Else(() => { col.assign(hallLight(normalize(modelWorldMatrix.mul(vec4(d, 0)).xyz))); }); return col;
    });
    const trace = Fn(() => {
      const ro = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz), o = positionLocal.toVar(), d = normalize(positionLocal.sub(ro)).toVar(), d0 = d.toVar(), col = vec3(0).toVar(), T = vec3(1).toVar(), E = 2.5e-4, open = float(1).toVar(), p = o.sub(d.mul(E)).toVar(), n1 = float(1).toVar(), bent = float(0).toVar(), within = float(0).toVar(), state = int(0).toVar(), best = float(9).toVar(), N0 = vec3(0, 1, 0).toVar(), fig = float(0).toVar(), rod = float(0).toVar(), far = float(0).toVar(), tt = float(0).toVar();
      Loop({ start: int(0), end: this.hops, type: 'int', condition: '<', name: 'ev' }, () => {
       If(state.equal(int(0)), () => {
        // nearest cylinder or plane ahead; kind of normal: 0 wall, 1 level or floor
        best.assign(9); N0.assign(vec3(0, 1, 0)); fig.assign(0); rod.assign(0); state.assign(2); const A = dot(d.xz, d.xz).max(1e-8).toVar(), B = dot(p.xz, d.xz).toVar(), rr = dot(p.xz, p.xz).toVar();
        const cyl = (R: number, lo: number) => { const D = B.mul(B).sub(A.mul(rr.sub(R * R))).toVar(); If(D.greaterThan(0), () => { const s = sqrt(D).toVar(); for (const sg of [-1, 1]) { const tt = B.negate().add(s.mul(sg)).div(A).toVar(), y = p.y.add(d.y.mul(tt)); If(tt.greaterThan(1e-5).and(tt.lessThan(best)).and(y.greaterThan(lo)).and(y.lessThan(H)), () => { best.assign(tt); const h = p.add(d.mul(tt)); N0.assign(vec3(h.x, 0, h.z).div(R)); }); } }); };
        cyl(RO, 0); cyl(RI, FL);
        const flat = (y: N, r0: number, r1: number) => { const tt = y.sub(p.y).div(select(abs(d.y).lessThan(1e-6), float(1e-6), d.y)).toVar(), h = length(p.xz.add(d.xz.mul(tt))); If(tt.greaterThan(1e-5).and(tt.lessThan(best)).and(h.lessThan(r1)).and(h.greaterThanEqual(r0)), () => { best.assign(tt); N0.assign(vec3(0, 1, 0)); }); };
        flat(U.level.add(FL), 0, RI); flat(float(FL), 0, RI); flat(float(0), 0, RO); flat(float(H), RI, RO);
        // the figure and its rod, only when the ray passes near
        const oc = p.sub(vec3(0, U.lift, 0)), b = dot(oc, d), disc = b.mul(b).sub(dot(oc, oc)).add(0.2 * 0.2).toVar();
        // thin vertical rod, analytic and opaque
        const DR = B.mul(B).sub(A.mul(rr.sub(0.0032 * 0.0032))).toVar(); If(DR.greaterThan(0), () => { const tt = B.negate().sub(sqrt(DR)).div(A), y = p.y.add(d.y.mul(tt)); If(tt.greaterThan(0).and(tt.lessThan(best)).and(y.greaterThan(U.lift.add(this.topU))).and(y.lessThan(H + 0.02)), () => { best.assign(tt); rod.assign(1); N0.assign(vec3(p.x.add(d.x.mul(tt)), 0, p.z.add(d.z.mul(tt))).div(0.0032)); }); });
        If(disc.greaterThan(0), () => { tt.assign(b.negate().sub(sqrt(disc)).max(0).add(E * 0.5)); far.assign(min(best, b.negate().add(sqrt(disc)))); state.assign(1); });
       }).ElseIf(state.equal(int(1)), () => {
        If(tt.greaterThan(far), () => { state.assign(2); }).Else(() => { const s = abs(map(p.add(d.mul(tt)))).toVar(); If(s.lessThan(6e-5), () => { best.assign(tt); fig.assign(1); rod.assign(0); state.assign(2); }).Else(() => { tt.addAssign(s.mul(0.95).max(3e-5)); }); });
       });
       If(state.equal(int(2)), () => {
        state.assign(0);
        If(best.greaterThan(8), () => { Break(); });
        const h = p.add(d.mul(best)).toVar(); If(n1.sub(U.nl).abs().lessThan(1e-4).and(U.nl.greaterThan(1.001)), () => { T.mulAssign(exp(vec3(0.4, 0.3, 1.5).mul(best).negate())); });
        If(rod.greaterThan(0.5), () => { const rf = reflect(d, N0); col.addAssign(T.mul(hallLight(normalize(world(rf)), 0.2).mul(vec3(0.86, 0.66, 0.36)).add(vec3(0.04).mul(GLOW)))); open.assign(0); Break(); });
        If(fig.greaterThan(0.5), () => { const sum = vec3(0).toVar(); Loop({ start: int(0), end: this.four, type: 'int', condition: '<', name: 'ig' }, ({ ig }: any) => { const k = select(ig.equal(int(0)), vec3(1, -1, -1), select(ig.equal(int(1)), vec3(-1, -1, 1), select(ig.equal(int(2)), vec3(-1, 1, -1), vec3(1, 1, 1)))).toVar(); sum.addAssign(k.mul(map(h.add(k.mul(4e-4))))); }); N0.assign(normalize(sum)); });
        const other = select(fig.greaterThan(0.5), within.oneMinus(), within).toVar(), n2 = select(other.greaterThan(0.5), U.ng, medium(h.add(d.mul(E)), U.nl, U.level)).toVar(), N1 = select(dot(N0, d).greaterThan(0), N0.negate(), N0).toVar();
        If(abs(n2.sub(n1)).greaterThan(1e-4), () => {
          const ci = dot(N1, d).negate().clamp(0, 1).toVar(), eta = n1.div(n2).toVar(), k = float(1).sub(eta.mul(eta).mul(float(1).sub(ci.mul(ci)))).toVar();
          If(k.lessThan(0), () => { d.assign(reflect(d, N1)); p.assign(h.add(N1.mul(E))); bent.assign(1); }).Else(() => {
            const ct = sqrt(k), rs = n1.mul(ci).sub(n2.mul(ct)).div(n1.mul(ci).add(n2.mul(ct))), rp = n1.mul(ct).sub(n2.mul(ci)).div(n1.mul(ct).add(n2.mul(ci))), F = rs.mul(rs).add(rp.mul(rp)).mul(0.5).toVar();
            If(F.greaterThan(0.002), () => { col.addAssign(T.mul(F).mul(outside(h, reflect(d, N1)))); }); T.mulAssign(float(1).sub(F)); d.assign(normalize(refract(d, N1, eta))); p.assign(h.add(d.mul(E))); n1.assign(n2); within.assign(other);
          });
        }).Else(() => { p.assign(h.add(d.mul(E))); n1.assign(n2); within.assign(other); });
       });
      });
      const same = smoothstep(0.99996, 0.999995, dot(d, d0)).mul(bent.oneMinus()).mul(open).toVar(); col.addAssign(T.mul(outside(p, d)).mul(open).mul(same.oneMinus())); return vec4(col, same.oneMinus());
    })();
    const r = trace.toVar(); m.colorNode = r.rgb; m.opacityNode = r.a; m.premultipliedAlpha = true; m.name = 'beaker'; m.fog = false; return m;
  }
  private topU = uniform(TOPS[0]);
  /** Loop lengths as uniforms: the shader compiler would otherwise unroll them for many seconds. */
  private hops = uniform(170, 'int'); private four = uniform(4, 'int');

  // ------------------------------------------------------------ construction
  protected build(): void {
    const k = this.kit(); this.furniture(k); this.addKit(k);
    const g = new THREE.CylinderGeometry(RO + 0.0004, RO + 0.0004, H + 0.0008, 96, 1); g.translate(0, H / 2, 0); const beaker = new THREE.Mesh(g, this.glassMaterial()); beaker.position.y = Y0; beaker.renderOrder = 3; this.add(beaker);
    const cm = new THREE.MeshBasicNodeMaterial(); cm.colorNode = this.card(uv().sub(0.5).mul(vec2(CARD.w, CARD.h)), length(fwidth(uv().mul(CARD.w)))).mul(GLOW); cm.name = 'card'; const card = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w, CARD.h), cm); card.position.set(0, Y0 + CARD.y, CARD.z); this.add(card);
    const fm = new THREE.MeshBasicNodeMaterial(); fm.colorNode = this.card(vec2(uv().x.sub(0.5).mul(CARD.w), uv().y.oneMinus().mul(CARD.d).add(CARD.h / 2).negate()), length(fwidth(uv().mul(CARD.w)))).mul(GLOW); fm.name = 'card-floor'; const floor = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w, CARD.d), fm); floor.rotation.x = -Math.PI / 2; floor.position.set(0, Y0 + 0.0012, CARD.z + CARD.d / 2); this.add(floor);
    const gk = this.kit(), rim = solidGlass(0x9fc4c4, { body: 0.16, rim: 0.6, name: 'rim' }); gk.torus(rim, RO - 0.002, 0.0052, [0, Y0 + H, 0], { seg: 96, sides: 12 }); gk.torus(rim, RO - 0.004, 0.005, [0, Y0 + 0.005, 0], { seg: 96, sides: 10 }); const gg = gk.build('rim'); gg.traverse((o) => (o.renderOrder = 4)); this.add(gg);
    // moving hook with the visible part of the rod
    const h = this.kit(); h.cyl('brass', 0.0032, 0.74, [0, 0.37, 0], { seg: 14 }); h.box('brassDark', 0.07, 0.04, 0.05, [0, 0.73, 0], { bevel: 0.005 }); h.knob('enamelRed', 0.026, 0.03, [0, 0.75, 0]); this.hook.add(h.build('hook')); this.add(this.hook);
    const grip = new THREE.Object3D(); grip.position.y = 0.75; this.hook.add(grip); this.touch({ object: grip, radius: 0.09, cursor: 'drag', hint: L('поднять или опустить', 'raise or lower'), onDrag: (i) => this.nudge('lift', -i.dy * (i.fine ? 0.03 : 0.12)), onWheel: (s, f) => this.nudge('lift', s * (f ? 0.2 : 1)) });
    this.touch({ object: beaker, box: new THREE.Box3(new THREE.Vector3(-RO, 0, -RO), new THREE.Vector3(RO, H, RO)), cursor: 'turn', hint: L('фигура: вращать, колёсико поднимает', 'figure: turn it, the wheel lifts it'), onDrag: (i) => { this.spun += i.dx * 0.008; this.nudge('lift', -i.dy * 0.06); }, onWheel: (s, f) => this.nudge('lift', s * (f ? 0.2 : 1)) });
    const w = this.kit(); w.torus('enamelRed', 0.036, 0.0065, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 32 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; w.rod('brass', [0, 0, 0], [Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0], 0.003); } w.knob('brass', 0.011, 0.02, [0, 0, -0.006], [Math.PI / 2, 0, 0]); this.wheel.add(w.build('valve')); this.wheel.position.set(-0.56, Y0 + 0.1, 0.16); this.add(this.wheel); this.turnable(this.wheel, 0.06, L('вентиль: уровень', 'valve: level'), (r) => this.nudge('level', r * 4));
    const dw = 0.34, dh = 0.21, at: [number, number, number] = [0.56, Y0 + 0.115, 0.2], rot: [number, number, number] = [-0.42, -0.28, 0], c = this.kit(); screenCase(c, dw, dh, at, rot, { mat: 'walnut', depth: 0.05 }); this.addKit(c, 'display');
    this.display = new Screen(dw, dh, 1500, 12); this.display.mesh.position.set(...at); this.display.mesh.rotation.set(...rot); this.add(this.display.mesh); this.defer(() => this.display.dispose()); this.level = this.num('level') / 100; this.lift = this.num('lift') / 100; this.apply();
  }
  private nudge(key: string, v: number): void { this.params.set(key, this.num(key) + v); this.ctx.consoles.markDirty(this); }
  private furniture(k: ModelKit): void {
    k.cabinet(1.5, Y0, 0.74, [0, 0, -0.02], { body: 'walnut', top: 'marbleBlack' }); const w = CARD.w / 2 + 0.022, y0 = Y0 + CARD.y, hh = CARD.h / 2 + 0.018, zf = CARD.z + CARD.d; k.box('enamelBlack', CARD.w + 0.06, CARD.h + 0.05, 0.04, [0, y0, CARD.z - 0.024], { bevel: 0.006 });
    k.box('brass', CARD.w + 0.02, 0.008, 0.01, [0, Y0 + 0.003, zf + 0.005], { bevel: 0.002 }); for (const s of [-1, 1]) { k.box('brass', 0.01, 0.008, CARD.d, [s * (CARD.w / 2 + 0.005), Y0 + 0.003, CARD.z + CARD.d / 2], { bevel: 0.002 }); k.box('brass', 0.016, CARD.h + 0.05, 0.02, [s * w, y0, CARD.z + 0.003], { bevel: 0.003 }); if (s > 0) k.box('brass', CARD.w + 0.06, 0.016, 0.02, [0, y0 + s * hh, CARD.z + 0.003], { bevel: 0.003 }); }
    for (const s of [-1, 1]) { const x = s * 0.29; k.lathe('brass', [[0.032, Y0], [0.032, Y0 + 0.01], [0.016, Y0 + 0.022], [0.0095, Y0 + 0.03], [0.0095, Y0 + 1.02]], [x, 0, -0.17], { seg: 24 }); k.sphere('brass', 0.016, [x, Y0 + 1.03, -0.17], 16); } k.rod('brass', [-0.29, Y0 + 0.96, -0.17], [0.29, Y0 + 0.96, -0.17], 0.009); k.box('brassDark', 0.05, 0.05, 0.05, [0, Y0 + 0.96, -0.17], { bevel: 0.005 }); k.rod('brass', [0, Y0 + 0.96, -0.17], [0, Y0 + 0.96, 0], 0.008); k.lathe('brassDark', [[0.0045, -0.02], [0.013, -0.02], [0.013, 0.02], [0.0045, 0.02], [0.0045, -0.02]], [0, Y0 + 0.96, 0], { seg: 20 });
    for (let i = 1; i <= 9; i++) { const y = Y0 + FL + i * 0.05, a = -0.62, n = k.at(Math.sin(a) * (RO + 0.0008), y, Math.cos(a) * (RO + 0.0008), 0, a, 0); n.box('ivory', i % 2 ? 0.014 : 0.024, 0.0014, 0.0005, [0, 0, 0], { bevel: 0 }); if (i % 2 === 0) n.label(String(i * 5), [-0.024, 0, 0.0006], 0.013, { color: '#f2ead6' }); }
    k.tube('brass', [[-0.56, Y0 + 0.1, 0.13], [-0.56, Y0 + 0.1, 0.08], [-0.5, Y0 + 0.05, 0.03], [-0.3, Y0 + 0.024, 0.0], [-0.2, Y0 + 0.022, 0]], 0.009, { smooth: 24 }); k.lathe('brass', [[0.03, Y0], [0.03, Y0 + 0.008], [0.011, Y0 + 0.018], [0.011, Y0 + 0.08], [0.02, Y0 + 0.085], [0.02, Y0 + 0.118], [0.012, Y0 + 0.124]], [-0.56, 0, 0.115], { seg: 24 }); k.cyl('brass', 0.008, 0.05, [-0.56, Y0 + 0.1, 0.138], { r: [Math.PI / 2, 0, 0] });
    k.box('brass', 0.44, 0.046, 0.004, [0, Y0 - 0.1, 0.354], { bevel: 0.001 }); k.box('enamelBlack', 0.426, 0.034, 0.005, [0, Y0 - 0.1, 0.355], { bevel: 0.001 }); k.label(L('n₁ = n₂, И УТКИ НЕТ', 'n₁ = n₂ AND THE DUCK IS GONE'), [0, Y0 - 0.1, 0.3582], 0.021, { font: 'serif', weight: 700 }); k.collider('box', [0, Y0 + 0.5, -0.05], [1.0, 1.0, 0.6]);
  }

  // ------------------------------------------------------------ life
  private apply(): void { const U = this.u, k = KINDS.indexOf(this.params.str('object')); U.nl.value = this.num('nl'); U.ng.value = this.num('ng'); U.kind.value = k; this.topU.value = k === 0 ? 0.02 : k === 1 ? 0.12 : 0.08; this.display.invalidate(); }
  protected onParam(_k: string, _v: ParamValue): void { this.apply(); }
  protected onAction(key: string): void { this.params.set('nl', key === 'match' ? this.num('ng') : 1.333); this.ctx.consoles.markDirty(this); }
  protected onReset(): void { this.spun = 0.5; this.apply(); }
  protected getState(): unknown { return { a: +(this.spun % (Math.PI * 2)).toFixed(3) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.a)) this.spun = v.a; }
  protected tick(dt: number): void { this.spun += dt * this.num('spin') * Math.PI * 2; }
  protected frame(dt: number, i: FrameInfo): void {
    const e = 1 - Math.exp(-4 * dt), k = KINDS.indexOf(this.params.str('object')); this.level += (this.num('level') / 100 - this.level) * e; this.lift += (Math.max(this.num('lift') / 100, FL + LOW[k]) - this.lift) * e; this.u.level.value = Math.max(0.0005, this.level); this.u.lift.value = this.lift; this.u.spin.value = this.spun; this.hook.position.y = Y0 + this.lift + 0.14; this.wheel.rotation.z = this.level * 40;
    if (i.distance < 7) this.display.draw(dt, (g, W, Hh) => this.draw(g, W, Hh), i.distance < 5);
  }
  private draw(g: CanvasRenderingContext2D, W: number, Hh: number): void {
    const u = Hh / 100, nl = this.num('nl'), ng = this.num('ng'), X = (n: number) => (8 + ((n - 1) / 0.9) * 144) * u, r = ((nl - ng) / (nl + ng)) ** 2; g.textBaseline = 'middle'; g.font = `700 ${6.6 * u}px ${FONTS.sans}`; g.fillStyle = INK.text; g.textAlign = 'left'; g.fillText(t(L('ПОКАЗАТЕЛЬ ПРЕЛОМЛЕНИЯ', 'REFRACTIVE INDEX')), 8 * u, 9 * u);
    g.strokeStyle = INK.axis; g.lineWidth = 0.6 * u; g.beginPath(); g.moveTo(X(1), 52 * u); g.lineTo(X(1.9), 52 * u); for (let i = 0; i <= 9; i++) { g.moveTo(X(1 + i / 10), 52 * u); g.lineTo(X(1 + i / 10), (i % 5 ? 55 : 57) * u); } g.stroke();
    g.font = `400 ${5 * u}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.65)'; g.textAlign = 'center'; for (const [n, s, y] of [[1, L('воздух', 'air'), 62], [1.333, L('вода', 'water'), 62], [1.474, L('масло', 'oil'), 68], [1.63, L('сероуглерод', 'CS₂'), 62]] as const) { g.fillText(t(s), Math.max(X(n), 16 * u), y * u); g.fillRect(X(n) - 0.4 * u, 50 * u, 0.8 * u, 4 * u); }
    const mark = (n: number, c: string, s: string, y: number) => { g.fillStyle = c; g.beginPath(); g.moveTo(X(n), 50 * u); g.lineTo(X(n) - 3.4 * u, 43 * u); g.lineTo(X(n) + 3.4 * u, 43 * u); g.fill(); g.fillRect(X(n) - 0.35 * u, y * u, 0.7 * u, (43 - y) * u); g.font = `500 ${6.6 * u}px ${FONTS.mono}`; const l = n > 1.5 || (y > 25 && nl < ng); g.textAlign = l ? 'right' : 'left'; g.fillText(s, X(n) + (l ? -3 : 3) * u, (y + 3) * u); }; mark(ng, INK.teal, `${t(L('стекло', 'glass'))} ${ng.toFixed(3)}`, 20); mark(nl, INK.amber, `${t(L('жидкость', 'liquid'))} ${nl.toFixed(3)}`, 31);
    g.textAlign = 'left'; g.font = `400 ${5.6 * u}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.7)'; g.fillText(t(L('отражается на границе', 'reflected at the surface')), 8 * u, 83 * u); g.textAlign = 'right'; g.font = `500 ${9 * u}px ${FONTS.mono}`; g.fillStyle = r < 1e-5 ? INK.green : INK.red; g.fillText(r < 1e-6 ? '0 %' : `${(r * 100).toFixed(r < 1e-4 ? 4 : 2)} %`, W - 8 * u, 83 * u);
  }
}
