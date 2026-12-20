import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { rayPlane } from '../../interaction/interaction';
import { hallLight } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uniformArray, attribute, varying, vec2, vec3, vec4, float, int, length, dot, max, min, abs, exp, sqrt, normalize, reflect, refract, smoothstep, select, mix, floor, fract, hash, atan, dFdx, dFdy, texture, positionLocal, cameraPosition, modelWorldMatrix, modelWorldMatrixInverse, instanceIndex, Fn, Discard } = TSL;
/** Water radius, side of the simulated square, water level, radius of the lamp arch, half side of the light map. */
const R = 1.02, S = 2.1, WY = 0.66, ARCH = 1.3, M = 1.14, RATE = 120, DROPS = 4, IOR = [1.331, 1.335, 1.343];

/** A pool under a lamp. The light on the floor is the surface of the water, unfolded by refraction. */
export class Caustics extends Experiment {
  private field!: Field2D; private stepPass!: Pass; private clearPass!: Pass; private map!: THREE.RenderTarget; private lightScene = new THREE.Scene(); private lightMesh!: THREE.InstancedMesh; private lightCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private u = { c2: uniform(0.3), damp: uniform(0.996), drops: uniformArray(Array.from({ length: DROPS }, () => new THREE.Vector4()), 'vec4'), depth: uniform(0.4), light: uniform(new THREE.Vector3(0, -1, 0)), n: uniform(new THREE.Vector3(...IOR as [number, number, number])), split: uniform(1) };
  private queue: [number, number, number, number][] = []; private due = 0; private rainDue = 0; private windDue = 0; private lamp = new THREE.Group(); private finger: THREE.Vector3 | null = null; private was = new THREE.Vector3(); private depth = 0.4;

  constructor() {
    super({
      id: 'caustics', wing: 'optics', title: L('Бассейн каустик', 'The pool of caustics'), category: 'simplified', size: { w: 2.7, d: 2.6, h: 2.1 }, spot: 0.1, console: { x: 1.45, z: 1.15, rot: -0.45 }, view: { x: -0.2, z: 1.95, look: 0.7 }, sound: { kind: 'water', gain: 0.16, pitch: 1 },
      card: {
        summary: L('Сеть света на дне рисует сама вода. Каждый гребень работает линзой, а яркая линия проходит там, где соседние лучи пересеклись.', 'The net of light on the floor is drawn by the water itself. Every crest is a lens, and a bright line runs wherever neighbouring rays have crossed.'),
        change: L('Проведите рукой по воде, бросьте каплю, передвиньте лампу по дуге. Меняйте глубину: у поверхности узор бледный, глубже он собирается в линии.', 'Draw your hand through the water, let a drop fall, slide the lamp along the arch. Change the depth: near the surface the pattern is pale, deeper down it gathers into lines.'),
        observe: L('Линии ярче всего там, где дно попадает в фокус волн. Под косым светом у них появляются цветные края: синий преломляется чуть сильнее красного. Когда вода замирает, свет ложится ровно.', 'The lines are brightest where the floor meets the focus of the waves. Under slanting light they grow coloured edges: blue bends a little more than red. When the water falls still the light lies even.'),
        math: L('∂²h/∂t² = c²·(∂²h/∂x² + ∂²h/∂y²)\nТень точки: X = x + D·tan θ′(∇h)\nЯркость: E = E₀ / |det ∂X/∂x|\nКаустика: det ∂X/∂x = 0\nВода: n = 1,331 (красный), 1,343 (синий)', '∂²h/∂t² = c²·(∂²h/∂x² + ∂²h/∂y²)\nImage of a point: X = x + D·tan θ′(∇h)\nBrightness: E = E₀ / |det ∂X/∂x|\nCaustic: det ∂X/∂x = 0\nWater: n = 1.331 (red), 1.343 (blue)'),
        limits: L('Лучи преломляются точно, но волны все бегут с одной скоростью, а в жизни длинные обгоняют короткие. Свет лампы считается параллельным. Каустики на стенках бассейна не показаны.', 'The rays are refracted exactly, but all waves run at one speed, while in life long ones overtake short ones. The lamp light is taken as parallel. Caustics on the walls of the pool are not shown.'),
      },
      params: {
        depth: { type: 'number', label: L('Глубина', 'Depth'), min: 5, max: 58, default: 38, unit: L('см', 'cm'), digits: 0 },
        lamp: { type: 'number', label: L('Угол лампы', 'Lamp angle'), min: -65, max: 65, default: 18, unit: '°', digits: 0 },
        rain: { type: 'number', label: L('Капли', 'Drops'), min: 0, max: 8, default: 0.7, unit: L('1/с', '1/s'), digits: 1 },
        wind: { type: 'number', label: L('Ветер', 'Wind'), min: 0, max: 1, default: 0.4, digits: 2 },
        speed: { type: 'number', label: L('Скорость волн', 'Wave speed'), min: 0.15, max: 0.65, default: 0.42, unit: L('м/с', 'm/s'), digits: 2 },
        damp: { type: 'number', label: L('Затухание', 'Damping'), min: 0.1, max: 3, default: 0.5, log: true, unit: L('1/с', '1/s'), digits: 2 },
        colours: { type: 'bool', label: L('Дисперсия', 'Dispersion'), default: true },
        drop: { type: 'action', label: L('Капля', 'One drop'), color: 0x2f7f86 },
      },
    });
  }

  // ------------------------------------------------------------ water and light
  private rule(s: CellAccess): N {
    const U = this.u, p = s.uv.sub(0.5).mul(S).toVar(), cell = S / this.field.w, me = s.at(0, 0).toVar(), get = (dx: number, dy: number) => select(length(p.add(vec2(dx * cell, dy * cell))).lessThan(R), s.at(dx, dy).x, me.x);
    const lap = get(1, 0).add(get(-1, 0)).add(get(0, 1)).add(get(0, -1)).mul(4).add(get(1, 1)).add(get(-1, 1)).add(get(1, -1)).add(get(-1, -1)).sub(me.x.mul(20)).div(6); let push: N = float(0);
    for (let i = 0; i < DROPS; i++) { const d = U.drops.element(int(i)), q = p.sub(d.xy), k = q.dot(q).div(d.z.mul(d.z).max(1e-6)); push = push.add(d.w.mul(float(1).sub(k)).mul(exp(k.negate()))); }
    const next = me.x.add(me.x.sub(me.y).mul(U.damp)).add(lap.mul(U.c2)).add(push).mul(0.9997); return vec4(select(length(p).lessThan(R), next.clamp(-0.03, 0.03), float(0)), me.x, 0, 1);
  }
  private height(p: N): N { return this.field.sample(p.div(S).add(0.5)).level(0).x; }
  private slope(p: N): N { const e = S / this.field.w; return vec2(this.height(p.add(vec2(e, 0))).sub(this.height(p.sub(vec2(e, 0)))), this.height(p.add(vec2(0, e))).sub(this.height(p.sub(vec2(0, e))))).div(2 * e); }
  /** Grid of light: every vertex is a ray that enters the water and is drawn where it meets the floor. */
  private makeLight(): void {
    const n = this.ctx.quality.simScale < 0.75 ? 112 : 168, px = n * 3, g = new THREE.PlaneGeometry(2 * R, 2 * R, n, n); this.map = new THREE.RenderTarget(px, px, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.defer(() => { this.map.dispose(); g.dispose(); m.dispose(); });
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }), U = this.u, p = attribute('position', 'vec3').xy, i = instanceIndex.toFloat(), n1 = select(i.lessThan(0.5), U.n.x, select(i.lessThan(1.5), U.n.y, U.n.z)), s = this.slope(p), N1 = normalize(vec3(s.x.negate(), 1, s.y.negate())), r = refract(U.light, N1, float(1).div(n1)), hit = p.add(r.xz.mul(U.depth.add(this.height(p))).div(r.y.negate().max(0.1)));
    m.vertexNode = vec4(hit.div(M), 0.5, 1); const q = varying(p), tint = varying(select(U.split.lessThan(0.5), vec3(1), select(i.lessThan(0.5), vec3(1, 0, 0), select(i.lessThan(1.5), vec3(0, 1, 0), vec3(0, 0, 1)))));
    m.fragmentNode = Fn(() => { Discard(length(q).greaterThan(R)); const a = dFdx(q), b = dFdy(q), k = abs(a.x.mul(b.y).sub(a.y.mul(b.x))).div(((2 * M) / px) ** 2); return vec4(tint.mul(k.min(24)).mul(smoothstep(R, R * 0.975, length(q))), 1); })(); m.fog = false;
    this.lightMesh = new THREE.InstancedMesh(g, m, 3); this.lightMesh.frustumCulled = false; const I = new THREE.Matrix4(); for (let j = 0; j < 3; j++) this.lightMesh.setMatrixAt(j, I); this.lightScene.add(this.lightMesh);
  }
  /** White mosaic with a blue and gold star, seen from above. */
  private tiles(p: N): N {
    const r = length(p).toVar(), a = atan(p.y, p.x).toVar(), ring = floor(r.div(0.042)).toVar(), cnt = max(floor(ring.mul(6.2832).add(0.5)), 5), u = a.div(6.28318).add(0.5).mul(cnt).add(hash(ring.add(3)).mul(0.9)), id = floor(u), f = abs(vec2(fract(u), fract(r.div(0.042))).sub(0.5)), grout = smoothstep(0.5, 0.44, max(f.x, f.y)), rnd = hash(id.add(ring.mul(211)).add(17));
    const star = abs(fract(a.div(6.28318).mul(8)).sub(0.5)).mul(2), ray = r.div(mix(float(0.78), float(0.3), star)), gold = smoothstep(1.02, 0.99, ray).mul(smoothstep(0.1, 0.11, r)), star2 = abs(fract(a.div(6.28318).mul(8).add(0.5)).sub(0.5)).mul(2), blue = smoothstep(1.02, 0.99, r.div(mix(float(0.6), float(0.22), star2))), edge = smoothstep(0.86, 0.865, r).mul(smoothstep(0.93, 0.925, r));
    let c: N = vec3(0.86, 0.87, 0.84); c = mix(c, vec3(0.13, 0.36, 0.58), blue.mul(0.7)); c = mix(c, vec3(0.83, 0.6, 0.24), gold.mul(0.72)); c = mix(c, vec3(0.2, 0.46, 0.6), edge); c = mix(c, vec3(0.1, 0.3, 0.48), smoothstep(0.11, 0.105, r)); return c.mul(rnd.mul(0.22).add(0.86)).mul(grout.mul(0.4).add(0.6));
  }
  private waterMaterial(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial(), U = this.u, p = positionLocal.xz, map = texture(this.map.texture); m.positionNode = vec3(positionLocal.x, this.height(p).mul(smoothstep(R, R * 0.97, length(p))), positionLocal.z);
    m.colorNode = Fn(() => {
      const q = varying(positionLocal.xz).toVar(), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, at = vec3(q.x, 0, q.y), v = normalize(at.sub(eye)).toVar(), s = this.slope(q.mul(float(1).min(float(R * 0.985).div(length(q).max(0.001))))).toVar(), n = normalize(vec3(s.x.negate(), 1, s.y.negate())).toVar(), t = refract(v, n, float(1 / 1.335)).toVar(), dep = U.depth.add(this.height(q)).toVar();
      const sf = dep.div(t.y.negate().max(0.05)).toVar(), A = dot(t.xz, t.xz).max(1e-6), B = dot(q, t.xz), C = dot(q, q).sub(R * R), sw = B.negate().add(sqrt(max(B.mul(B).sub(A.mul(C)), 0))).div(A).toVar(), wall = sw.lessThan(sf).toVar(), path = min(sf, sw).toVar(), P = q.add(t.xz.mul(path)).toVar(), y = t.y.mul(path).toVar();
      const lit = map.sample(vec2(P.x.div(M).mul(0.5).add(0.5), float(0.5).sub(P.y.div(M).mul(0.5)))).rgb.toVar(), cosL = U.light.y.negate(), warm = vec3(1, 0.9, 0.74), amb = vec3(0.022, 0.034, 0.045);
      const floorC = this.tiles(P).mul(lit.pow(1.25).mul(warm).mul(cosL).mul(0.36).add(amb)), wa = atan(P.y, P.x).mul(R / 0.05), gy = y.div(0.05), wf = abs(vec2(fract(wa), fract(gy)).sub(0.5)), wr = hash(floor(wa).add(floor(gy).mul(91)).add(400)), bounce = exp(y.add(U.depth).negate().mul(4)).mul(0.09).add(0.03), wallC = vec3(0.2, 0.5, 0.62).mul(wr.mul(0.35).add(0.8)).mul(smoothstep(0.5, 0.45, max(wf.x, wf.y)).mul(0.4).add(0.6)).mul(bounce.add(max(dot(vec3(P.x.div(-R), 0, P.y.div(-R)), U.light.negate()), 0).mul(0.2)));
      const body = select(wall, wallC, floorC).mul(exp(vec3(0.95, 0.24, 0.16).mul(path.add(U.depth.mul(0.6))).negate())).add(vec3(0.0, 0.012, 0.017)), c = dot(v, n).negate().clamp(0, 1), F = float(0.02).add(float(0.98).mul(float(1).sub(c).pow(5))).toVar(), rf = reflect(v, n).toVar(), glint = max(dot(rf, U.light.negate()), 0).pow(900).mul(5);
      return body.mul(GLOW).mul(F.oneMinus()).add(hallLight(normalize(modelWorldMatrix.mul(vec4(rf.x, abs(rf.y), rf.z, 0)).xyz), 0.03).mul(F)).add(vec3(1, 0.9, 0.7).mul(glint).mul(GLOW));
    })(); m.name = 'pool-water'; return m;
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    const n = this.ctx.quality.simScale < 0.75 ? 160 : 256; this.field = new Field2D(this.ctx.renderer, n, n); this.defer(() => this.field.dispose()); this.stepPass = this.field.pass((s) => this.rule(s)); this.clearPass = this.field.pass(() => vec4(0)); this.field.run(this.clearPass, 2); this.makeLight();
    const k = this.kit(); this.basin(k); this.addKit(k); const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [], na = 96, nr = 40; for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const a = (i / na) * Math.PI * 2, r = (j / nr) * (R + 0.004); pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); nor.push(0, 1, 0); uvs.push(0, 0); if (j < nr && i < na) { const o = j * (na + 1) + i; idx.push(o, o + 1, o + na + 1, o + 1, o + na + 2, o + na + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); const w = new THREE.Mesh(g, this.waterMaterial()); w.position.y = WY; w.frustumCulled = false; this.add(w);
    const plane = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), hit = new THREE.Vector3(), point = (ray: THREE.Ray) => { const h = rayPlane(ray, w.getWorldPosition(plane), up, hit); if (!h) return null; const q = w.worldToLocal(h.clone()); return Math.hypot(q.x, q.z) < R * 0.97 ? q : null; };
    this.touch({ object: w, box: new THREE.Box3(new THREE.Vector3(-R, -0.02, -R), new THREE.Vector3(R, 0.02, R)), cursor: 'press', hint: L('провести рукой по воде', 'draw your hand through the water'), reach: 3.6, onPress: (i) => { const q = point(i.ray); if (q) { this.finger = q; this.was.copy(q); this.splash(q.x, q.z, 0.05, -0.007); this.plop(0.4); } }, onDrag: (i) => { const q = point(i.ray); this.finger = q; }, onRelease: () => { this.finger = null; } });
    this.makeLamp(); this.depth = this.num('depth') / 100; this.apply();
  }
  private basin(k: ModelKit): void {
    const seg = 120, o = 1.2; k.lathe('marbleBlack', [[o - 0.02, 0.1], [o - 0.02, 0.14], [o - 0.07, 0.17], [o - 0.07, 0.52], [o - 0.03, 0.57], [o + 0.0, 0.6]], [0, 0, 0], { seg }); k.lathe('steelDark', [[o - 0.04, 0], [o - 0.04, 0.03]], [0, 0, 0], { seg }); k.lathe('marbleBlack', [[o - 0.02, 0.02], [o + 0.03, 0.025], [o + 0.04, 0.05], [o + 0.03, 0.09], [o - 0.02, 0.1]], [0, 0, 0], { seg });
    k.lathe('marbleGreen', [[o + 0.0, 0.6], [o + 0.035, 0.61], [o + 0.045, 0.64], [o + 0.035, 0.685], [o + 0.01, 0.7], [R + 0.03, 0.705], [R + 0.006, 0.698], [R, 0.68], [R, WY - 0.03]], [0, 0, 0], { seg }); for (const y of [0.185, 0.505]) k.torus('brass', o - 0.068, 0.006, [0, y, 0], { seg, sides: 8 }); k.torus('brass', R + 0.012, 0.005, [0, 0.7025, 0], { seg, sides: 8 });
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2, p = k.at(Math.sin(a) * (o - 0.066), 0.345, Math.cos(a) * (o - 0.066), 0, a, 0); p.box('brass', 0.008, 0.28, 0.008, [0.14, 0, 0.002], { bevel: 0.002 }); p.lathe('brass', [[0.034, -0.002], [0.034, 0.004], [0.026, 0.008], [0.02, 0.004], [0, 0.009]], [0, 0, 0.001], { r: [Math.PI / 2, 0, 0], seg: 24 }); }
    k.box('brass', 0.5, 0.07, 0.006, [0, 0.345, o - 0.05], { bevel: 0.002 }); k.box('enamelBlack', 0.485, 0.056, 0.008, [0, 0.345, o - 0.0495], { bevel: 0.002 }); k.label(L('СВЕТ, СЛОЖЕННЫЙ ВОДОЙ', 'LIGHT FOLDED BY WATER'), [0, 0.345, o - 0.0448], 0.032, { font: 'serif', weight: 700 }); k.collider('cylinder', [0, 0.35, 0], [o + 0.03, 0.7, o + 0.03]);
    // the arch with its scale
    const pts: [number, number, number][] = []; for (let i = 0; i <= 60; i++) { const a = -Math.PI / 2 + (i / 60) * Math.PI; pts.push([Math.sin(a) * ARCH, WY + Math.cos(a) * ARCH, -0.0]); } for (const z of [-0.035, 0.035]) k.tube('brass', pts.map(([x, y]) => [x, y, z] as [number, number, number]), 0.011, { smooth: 0 }); for (const s of [-1, 1]) { k.rod('brass', [s * ARCH, 0.03, -0.035], [s * ARCH, WY, -0.035], 0.011); k.rod('brass', [s * ARCH, 0.03, 0.035], [s * ARCH, WY, 0.035], 0.011); k.lathe('brassDark', [[0.09, 0], [0.09, 0.014], [0.05, 0.03], [0.03, 0.05]], [s * ARCH, 0, 0], { seg: 32 }); k.box('brassDark', 0.04, 0.05, 0.11, [s * ARCH, WY, 0], { bevel: 0.005 }); }
    for (let a = -75; a <= 75; a += 5) { const r = (a * Math.PI) / 180, b = a % 15 === 0; k.box('brassDark', 0.005, b ? 0.016 : 0.008, 0.07, [Math.sin(r) * ARCH, WY + Math.cos(r) * ARCH, 0], { r: [0, 0, -r], bevel: 0 }); }
  }
  private makeLamp(): void {
    const k = this.kit(); k.box('brassDark', 0.09, 0.05, 0.12, [0, 0, 0], { bevel: 0.006 }); k.knob('enamelRed', 0.02, 0.025, [0, 0, 0.06], [Math.PI / 2, 0, 0]); k.lathe('brassDark', [[0, 0.05], [0.04, 0.045], [0.05, 0.02], [0.05, -0.04], [0.075, -0.075], [0.12, -0.15], [0.128, -0.17], [0.118, -0.172], [0.105, -0.15], [0.0, -0.11]], [0, -0.035, 0], { seg: 56 }); for (let i = 0; i < 4; i++) k.torus('brass', 0.051, 0.004, [0, -0.03 - i * 0.012, 0], { seg: 36, sides: 6 });
    const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec3(1, 0.86, 0.62).mul(3).mul(GLOW); m.name = 'pool-lamp'; k.cyl(m, 0.104, 0.004, [0, -0.183, 0], { seg: 48, bevel: 0 }); this.lamp.add(k.build('lamp')); this.add(this.lamp); this.glow(0xffc98a, 0.35, 3.2, [0, WY + 0.75, 0]);
    this.touch({ object: this.lamp, radius: 0.2, cursor: 'grab', hint: L('лампа на дуге', 'lamp on the arch'), reach: 3.6, onDrag: (i) => { const o = this.root.localToWorld(new THREE.Vector3(0, WY, 0)), z = new THREE.Vector3(0, 0, 1).transformDirection(this.root.matrixWorld), h = rayPlane(i.ray, o, z); if (!h) return; this.root.worldToLocal(h); if (h.y > WY - 0.2) { this.params.set('lamp', (Math.atan2(h.x, Math.max(0.05, h.y - WY)) * 180) / Math.PI); this.ctx.consoles.markDirty(this); } }, onWheel: (s, f) => { this.params.set('lamp', this.num('lamp') + s * (f ? 0.5 : 3)); this.ctx.consoles.markDirty(this); } });
  }

  // ------------------------------------------------------------ life
  private splash(x: number, z: number, r: number, h: number): void { if (this.queue.length < 40) this.queue.push([x, z, r, h]); }
  private plop(g: number): void { this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(0, WY, 0)), { freq: 520 + Math.random() * 500, dur: 0.09, gain: g * 0.35, slide: 1.6 }); }
  private apply(): void { const U = this.u, a = (this.num('lamp') * Math.PI) / 180, cell = S / this.field.w; U.light.value.set(-Math.sin(a), -Math.cos(a), 0); this.lamp.position.set(Math.sin(a) * ARCH, WY + Math.cos(a) * ARCH, 0); this.lamp.rotation.z = -a; U.c2.value = Math.min(0.48, (this.num('speed') / RATE / cell) ** 2); U.damp.value = Math.exp(-this.num('damp') / RATE); U.split.value = this.params.bool('colours') ? 1 : 0; this.lightMesh.count = U.split.value ? 3 : 1; }
  protected onParam(_k: string, _v: ParamValue): void { this.apply(); }
  protected onAction(): void { const a = Math.random() * 6.28, r = Math.random() * 0.5; this.splash(Math.cos(a) * r, Math.sin(a) * r, 0.045, -0.016); this.plop(1); }
  protected onReset(): void { this.queue.length = 0; this.field.run(this.clearPass, 2); this.apply(); }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; const rnd = (r: number) => { const a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * r; return [Math.cos(a) * q, Math.sin(a) * q]; };
    this.rainDue += dt * this.num('rain'); while (this.rainDue >= 1) { this.rainDue -= 0.6 + Math.random() * 0.8; const [x, z] = rnd(0.85); this.splash(x, z, 0.04 + Math.random() * 0.02, -0.011); if (i.distance < 5) this.plop(0.3); }
    const wind = this.num('wind'); this.windDue += dt * 26 * (wind > 0 ? 1 : 0); while (this.windDue >= 1) { this.windDue--; const [x, z] = rnd(0.95); this.splash(x, z, 0.055 + Math.random() * 0.075, (Math.random() - 0.5) * 0.0052 * wind); }
    if (this.finger) { const d = this.finger.distanceTo(this.was); if (d > 0.012) { this.splash(this.finger.x, this.finger.z, 0.048, -Math.min(0.006, d * 0.09)); this.was.copy(this.finger); } }
    const U = this.u; this.due = Math.min(6, this.due + dt * RATE); while (this.due >= 1) { this.due--; for (let j = 0; j < DROPS; j++) { const q = this.queue.shift(), v = U.drops.array[j] as THREE.Vector4; if (q) v.set(...q); else v.set(0, 0, 1, 0); } this.field.run(this.stepPass); }
  }
  protected frame(dt: number, i: FrameInfo): void {
    if (i.distance > 14) return; this.depth += (this.num('depth') / 100 - this.depth) * (1 - Math.exp(-3 * dt)); this.u.depth.value = this.depth;
    const r = this.ctx.renderer, t = r.getRenderTarget(), m = r.getMRT(), c = r.getClearColor(_c), a = r.getClearAlpha(); r.setMRT(null); r.setRenderTarget(this.map); r.setClearColor(0x000000, 1); r.render(this.lightScene, this.lightCam); r.setRenderTarget(t); r.setMRT(m); r.setClearColor(c, a);
  }
}
const _c = new THREE.Color() as any;
