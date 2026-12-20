import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { FONTS } from '../../geometry/labels';
import type { ModelKit } from '../../geometry/kit';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { wavelengthColor } from '../../visual/color';
import { criticalAngle } from '../../science/rays2d';
import { G, jetPoint, torricelli, traceJet, type GuideResult } from '../../science/lightguide';
import { beamMaterial, hallLight, solidGlass } from './parts';

const { uniform, attribute, varying, vec2, vec3, vec4, float, length, dot, min, exp, sin, cos, sqrt, normalize, reflect, smoothstep, mix, hash, fract, texture, positionLocal, positionWorld, cameraPosition, modelWorldMatrix, modelWorldMatrixInverse, instanceIndex, abs } = TSL;
type V3 = [number, number, number];
/** Cabinet top, nozzle, water in the basin, walls of the tank, walls of the basin, pieces of the jet, urn. */
const TOP = 0.6, NX = 0.03, NY = 1.4, BY = 0.72, FALL = NY - BY, TL = -0.42, TR = -0.02, TB = 1.2, TT = 1.74, TD = 0.17, BL = 0.08, BR = 1.2, BD = 0.27, PIECES = 128, UX = -1.06, FIBRES = 190;
const HUES: Record<string, number> = { red: 640, green: 532, blue: 462 };

/** Light that cannot leave: a falling jet of water and a bundle of glass fibres carry it round the bend. */
export class LightFountain extends Experiment {
  private u = { v: uniform(1.6), r0: uniform(0.01), T: uniform(Math.sqrt((2 * FALL) / G)), clock: uniform(0), tint: uniform(new THREE.Color(0.1, 1, 0.2)), cut: uniform(2), land: uniform(new THREE.Vector3()), out: uniform(1), bend: uniform(new THREE.Vector2()), rainbow: uniform(0) };
  private data = new Float32Array(PIECES * 4);
  private tex!: THREE.DataTexture;
  private res!: GuideResult;
  private key = '';
  private level = 0.09;
  private tilt = 0;
  private cut = 2;
  private finger = false;
  private head = new THREE.Group();
  private sleeve = new THREE.Group();
  private valve = new THREE.Group();
  private water!: THREE.Mesh;
  private beams: THREE.Mesh[] = [];
  private rays!: Lines;
  private screen!: Screen;
  private lamp!: THREE.PointLight;
  private bunch!: THREE.PointLight;
  private push = new THREE.Vector2();
  private tint = new THREE.Color();

  constructor() {
    super({
      id: 'light-fountain', wing: 'optics', title: L('Световой фонтан', 'The light fountain'), category: 'exact', size: { w: 2.9, d: 1.1, h: 1.9 }, spot: 0.25, console: { x: 1.2, z: 1.2, rot: -0.4 }, view: { x: 0.1, z: 1.75, look: 1.22 }, sound: { kind: 'water', gain: 0.3, pitch: 1.2 },
      card: {
        summary: L('Свет попадает в струю воды и падает вместе с ней: изнутри он каждый раз отражается от поверхности. Так же он бежит по стеклянным волокнам, а по ним бежит интернет.', 'Light enters a jet of water and falls along with it: from inside, the surface reflects it every time. Glass fibres carry light the same way, and the internet with it.'),
        change: L('Крутите вентиль: чем ниже вода в баке, тем медленнее и круче струя. Наклоните лампу, смените жидкость, подставьте под струю палец, погладьте волокна.', 'Turn the valve: the lower the water in the tank, the slower and more sharply bent the jet. Tilt the lamp, change the liquid, put a finger into the jet, stroke the fibres.'),
        observe: L('Быстрая струя доносит до чаши весь свет. На крутом изгибе лучи встречают стенку слишком прямо и вылетают наружу: струя светится сама, а в чаше темнеет.', 'A fast jet carries all its light down to the basin. In a sharp bend the rays meet the wall too squarely and fly out: the jet itself lights up and the basin darkens.'),
        math: L('Скорость струи: v = √(2g·h)\nОсь струи: y = −g·x²/(2v²)\nТолщина: r = r₀·√(v/u)\nПредельный угол: sin θc = 1/n\nВода: n = 1,333, θc = 48,6°', 'Speed of the jet: v = √(2g·h)\nAxis of the jet: y = −g·x²/(2v²)\nThickness: r = r₀·√(v/u)\nCritical angle: sin θc = 1/n\nWater: n = 1.333, θc = 48.6°'),
        limits: L('Лучи считаются в средней плоскости гладкой струи, с отражением по Френелю. Рябь и капли нарисованы, на ход лучей они не влияют. Волокна светятся, но в них лучи не считаются.', 'Rays are traced in the middle plane of a smooth jet, with Fresnel reflection. Ripples and drops are drawn and do not act on the rays. The fibres glow, but no rays are traced in them.'),
      },
      params: {
        level: { type: 'number', label: L('Уровень воды', 'Water level'), min: 1.5, max: 28, default: 9, unit: L('см', 'cm'), digits: 1 },
        radius: { type: 'number', label: L('Радиус струи', 'Jet radius'), min: 4, max: 14, default: 10, unit: L('мм', 'mm'), digits: 1 },
        tilt: { type: 'number', label: L('Наклон лампы', 'Lamp tilt'), min: 0, max: 20, default: 0, unit: '°', digits: 0 },
        index: { type: 'number', label: L('Жидкость n', 'Liquid n'), min: 1.05, max: 1.6, default: 1.333, digits: 3 },
        colour: { type: 'enum', label: L('Свет', 'Light'), default: 'green', options: [{ value: 'white', label: L('белый', 'white') }, { value: 'red', label: L('красный', 'red') }, { value: 'green', label: L('зелёный', 'green') }, { value: 'blue', label: L('синий', 'blue') }, { value: 'cycle', label: L('радуга', 'rainbow') }] },
        rays: { type: 'bool', label: L('Беглые лучи', 'Escaped rays'), default: true },
      },
    });
  }

  // ------------------------------------------------------------ shaders
  private hue(x: N): N { return cos(vec3(0, 2.0944, 4.18879).add(x.mul(6.28318))).mul(0.5).add(0.5).pow(1.6); }
  /** Fresnel share and mirrored hall for a clear surface with the world normal n. */
  private shine(n: N, rough = 0.02): { F: N; c: N } {
    const v = normalize(positionWorld.sub(cameraPosition)), c = abs(dot(v, n)).clamp(0, 1), F = float(0.02).add(float(0.98).mul(float(1).sub(c).pow(5)));
    return { F, c: hallLight(reflect(v, n), rough).mul(F) };
  }
  /** Adds `colour` and covers what lies behind by `alpha`. */
  private glassy(name: string, colour: N, alpha: N): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    m.colorNode = colour; m.opacityNode = alpha; m.name = name; return m;
  }
  private toWorld(n: N): N { return normalize(varying(modelWorldMatrix.mul(vec4(n, 0)).xyz)); }

  private jetMesh(): THREE.Mesh {
    const nl = 110, na = 18, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nl; i++) for (let j = 0; j <= na; j++) { pos.push(i / nl, (j / na) * Math.PI * 2, 0); if (i < nl && j < na) { const o = i * (na + 1) + j; idx.push(o, o + na + 1, o + 1, o + 1, o + na + 1, o + na + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const U = this.u, q = attribute('position', 'vec3'), s = q.x, a = q.y, t = s.mul(U.T), vy = t.mul(-G), speed = sqrt(U.v.mul(U.v).add(vy.mul(vy))), T = vec2(U.v, vy).div(speed), age = t.sub(U.clock);
    const wob = smoothstep(0.35, 1, s).mul(0.16).mul(sin(age.mul(95))).add(sin(age.mul(41).add(a.mul(2))).mul(0.05).mul(smoothstep(0.05, 0.6, s))), r = U.r0.mul(sqrt(U.v.div(speed))).mul(wob.add(1));
    const N3 = vec3(T.y.negate().mul(cos(a)), T.x.mul(cos(a)), sin(a)), slope = smoothstep(0.35, 1, s).mul(0.2).mul(cos(age.mul(95))), at = vec3(t.mul(U.v).add(NX), t.mul(t).mul(-G / 2).add(NY), 0).add(N3.mul(r));
    const n = this.toWorld(N3.sub(vec3(T, 0).mul(slope))), S = varying(s), A = varying(a), d = texture(this.tex, vec2(S, 0.5)).level(0), face = abs(dot(n, normalize(cameraPosition.sub(positionWorld)))), hall = this.shine(n), alive = smoothstep(U.cut.add(0.012), U.cut, S), up = cos(A);
    const leak = d.y.mul(up.max(0).add(0.25)).add(d.z.mul(up.negate().max(0).add(0.25))), glow = d.x.mul(0.5).mul(face.pow(0.8).add(0.15)).add(leak.mul(7).min(2.2)).mul(alive);
    const m = this.glassy('jet', hall.c.add(U.tint.mul(glow).mul(GLOW)).add(vec3(glow.mul(glow).mul(0.06)).mul(GLOW)), hall.F.add(0.16).mul(mix(float(0.45), float(1), alive)).clamp(0, 1));
    m.positionNode = at; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
  }
  /** Drops thrown up where the jet lands, or where a finger breaks it. */
  private dropMesh(): THREE.InstancedMesh {
    const n = 54, U = this.u, g = new THREE.SphereGeometry(1, 8, 6), i = instanceIndex.toFloat(), h = (k: number) => hash(i.mul(7).add(k)), life = h(1).mul(0.14).add(0.17), beat = U.clock.div(life).add(h(2)), age = fract(beat).mul(life), turn = fract(beat.floor().mul(0.618).add(h(3))).mul(6.28318);
    const v = vec3(cos(turn).mul(h(4)).mul(0.42), h(5).mul(0.75).add(0.45), sin(turn).mul(h(4)).mul(0.42)), c = U.land.add(v.mul(age)).add(vec3(0, age.mul(age).mul(-G / 2), 0)), r = h(6).mul(0.0024).add(0.0012).mul(smoothstep(0, 0.2, age.div(life)));
    const hall = this.shine(this.toWorld(positionLocal)), m = this.glassy('spray', hall.c.add(U.tint.mul(U.out).mul(0.7).mul(GLOW)), hall.F.add(0.15)); m.positionNode = c.add(positionLocal.mul(r));
    const mesh = new THREE.InstancedMesh(g, m, n), I = new THREE.Matrix4(); for (let j = 0; j < n; j++) mesh.setMatrixAt(j, I); mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
  }
  private basinWater(): THREE.Mesh {
    const U = this.u, q = varying(positionLocal.xz), d = q.sub(U.land.xz), r = length(d).max(0.004), ring = (k: number, w: number) => cos(r.mul(k).sub(U.clock.mul(w))), sl = d.div(r).mul(ring(150, 46).add(ring(96, 33).mul(0.7))).mul(exp(r.mul(-5)).mul(0.22)), n = normalize(modelWorldMatrix.mul(vec4(sl.x.negate(), 1, sl.y.negate(), 0)).xyz), hall = this.shine(n);
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, v = normalize(vec3(q.x, 0, q.y).sub(eye)), fl = q.add(v.xz.div(v.y.negate().max(0.3)).mul(0.06)).sub(sl.mul(0.05)), e = length(fl.sub(U.land.xz)), net = ring(75, 25).mul(0.5).add(0.5).pow(3).mul(exp(r.mul(-4))).mul(1.3).add(0.75), lit = exp(e.mul(-9)).mul(1.5).add(exp(e.mul(-3)).mul(0.16)).mul(net).mul(U.out);
    const nl = attribute('normal', 'vec3'), y = varying(positionLocal.y), side = this.shine(this.toWorld(nl)), beam = exp(length(vec2(q.x.sub(U.land.x), y.mul(0.8))).mul(-6)).mul(0.5).add(exp(y.mul(26)).mul(0.1)).mul(U.out), deep = vec3(0.006, 0.012, 0.014);
    const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = mix(side.c.add(deep.add(U.tint.mul(beam)).mul(GLOW)), hall.c.add(deep.add(U.tint.mul(lit)).mul(GLOW)), varying(smoothstep(0.5, 0.9, nl.y))); m.name = 'basin-water';
    const g = new THREE.BoxGeometry(BR - BL - 0.006, BY - TOP - 0.02, 2 * BD - 0.006); g.translate((BL + BR) / 2, -(BY - TOP - 0.02) / 2, 0); const mesh = new THREE.Mesh(g, m); mesh.position.y = BY; return mesh;
  }
  /** Glass fibres that rise from the urn and bow outwards; all in one mesh, the tips carry u = 2. */
  private fibres(): THREE.Mesh {
    const n = this.ctx.quality.simScale < 0.75 ? 120 : FIBRES, seg = 14, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], P = new THREE.Vector3(), Q = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), rnd = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
    for (let f = 0; f < n; f++) {
      const a = f * 2.39996, s = Math.sqrt((f + 0.5) / n), len = 0.5 + 0.14 * rnd(f) - 0.06 * s, out = 0.03 + s * 0.3 + 0.03 * rnd(f + 500), rise = 0.62 * len * (1.5 - 0.45 * s), drop = s * s * (0.34 + 0.1 * rnd(f + 900)), base = pos.length / 3, rr = 0.0012;
      const at = (k: number, o: THREE.Vector3) => { const w = s * 0.032 + out * k ** 1.7; return o.set(Math.cos(a) * w, rise * k * (2 - k) * 0.75 + rise * 0.25 * k - drop * k ** 3, Math.sin(a) * w); };
      for (let i = 0; i <= seg; i++) {
        const k = i / seg; at(k, P); at(Math.min(1, k + 0.01), Q); at(Math.max(0, k - 0.01), T); T.subVectors(Q, T).normalize(); A.set(0, 0, 1).cross(T).normalize(); B.crossVectors(T, A);
        for (let j = 0; j < 3; j++) { const b = (j / 3) * Math.PI * 2, c = Math.cos(b), d = Math.sin(b), x = A.x * c + B.x * d, y = A.y * c + B.y * d, z = A.z * c + B.z * d; nor.push(x, y, z); pos.push(P.x + x * rr, P.y + y * rr, P.z + z * rr); uv.push(k, f / n); if (i < seg) { const o = base + i * 3 + j, e = base + i * 3 + ((j + 1) % 3); idx.push(o, e, o + 3, e, e + 3, o + 3); } }
      }
      at(1, P); const b = pos.length / 3, R = 0.0036; for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { pos.push(P.x + x * R, P.y + y * R, P.z + z * R); nor.push(x, y, z); uv.push(2, f / n); }
      for (const [i, j, k] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]) idx.push(b + i, b + j, b + k);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const U = this.u, q = attribute('uv', 'vec2'), k = min(q.x, 1), id = q.y, w = k.mul(k), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.25, color: 0x6f7a7c });
    m.positionNode = positionLocal.add(vec3(U.bend.x, abs(U.bend.x).add(abs(U.bend.y)).mul(-0.25), U.bend.y).mul(w)).add(vec3(sin(U.clock.mul(1.3).add(id.mul(50))), 0, cos(U.clock.mul(1.1).add(id.mul(70)))).mul(w).mul(0.0035));
    const K = varying(q.x), I = varying(id), shade = hash(I.mul(FIBRES).floor()).mul(0.6).add(0.7), tint = mix(U.tint.mul(shade), this.hue(I.mul(1.7).add(U.clock.mul(0.06))), U.rainbow);
    m.emissiveNode = tint.mul(smoothstep(1.2, 1.8, K).mul(2.2).add(0.03).add(smoothstep(0.35, 0, K).mul(0.25))).mul(GLOW); m.name = 'fibres'; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
  }

  // ------------------------------------------------------------ construction
  protected build(): void {
    this.tex = new THREE.DataTexture(this.data, PIECES, 1, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.defer(() => this.tex.dispose());
    const k = this.kit(); this.furniture(k); this.addKit(k); this.makeTank(); this.makeLamp(); this.add(this.jetMesh()); this.add(this.dropMesh()); this.add(this.basinWater());
    this.rays = new Lines(300, { width: 0.0022, minPx: 1, color: (c, _a, w) => c.mul(w.mul(w)) }); this.add(this.rays.mesh); this.rays.mesh.renderOrder = 5; this.defer(() => this.rays.dispose());
    const bunch = new THREE.Group(); bunch.position.set(UX, 0.98, 0); bunch.add(this.fibres()); this.add(bunch);
    this.touch({ object: bunch, box: new THREE.Box3(new THREE.Vector3(-0.32, 0.12, -0.3), new THREE.Vector3(0.32, 0.62, 0.3)), cursor: 'grab', hint: L('погладить волокна', 'stroke the fibres'), reach: 2.8, onPress: () => { this.push.x += 0.5; }, onDrag: (i) => { this.push.x += i.dx * 0.12; this.push.y += i.dy * 0.12; } });
    const dw = 0.62, dh = 0.33, at: V3 = [0.76, 1.6, -0.27], c = this.kit(); screenCase(c, dw, dh, at, [-0.06, 0, 0], { mat: 'walnut', depth: 0.05 });
    for (const s of [-1, 1]) { c.rod('brass', [at[0] + s * 0.26, TOP, -0.315], [at[0] + s * 0.26, 1.46, -0.315], 0.009); c.lathe('brassDark', [[0.03, 0], [0.03, 0.006], [0.012, 0.014]], [at[0] + s * 0.26, TOP, -0.315], { seg: 24 }); } this.addKit(c, 'display');
    this.screen = new Screen(dw, dh, 1400, 12); this.screen.mesh.position.set(...at); this.screen.mesh.rotation.x = -0.06; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.lamp = this.glow(0xffffff, 0.5, 1.8, [0.5, BY + 0.14, 0.05]); this.bunch = this.glow(0xffffff, 0.25, 1.3, [UX, 1.4, 0.2]);
    this.level = this.num('level') / 100; this.tilt = this.num('tilt'); this.paint(); this.retrace(); this.pose();
  }
  private furniture(k: ModelKit): void {
    k.cabinet(2.72, TOP, 0.8, [0, 0, 0], { body: 'walnut', top: 'marbleBlack', trim: 'brass' }); k.collider('box', [-0.2, 1.2, 0], [0.6, 1.2, 0.4]); k.collider('cylinder', [UX, 0.85, 0], [0.2, 0.6, 0.2]);
    k.box('brass', 0.62, 0.075, 0.006, [0, 0.46, 0.405], { bevel: 0.002 }); k.box('enamelBlack', 0.605, 0.061, 0.008, [0, 0.46, 0.4055], { bevel: 0.002 }); k.label(L('СВЕТОВОЙ ФОНТАН', 'THE LIGHT FOUNTAIN'), [0, 0.46, 0.4103], 0.036, { font: 'serif', weight: 700 });
    // stand of the tank
    for (const x of [TL + 0.02, TR - 0.02]) for (const z of [-TD + 0.02, TD - 0.02]) k.lathe('brass', [[0.026, 0], [0.026, 0.008], [0.014, 0.02], [0.011, 0.04], [0.011, 0.28], [0.017, 0.29], [0.017, 0.31], [0.011, 0.32], [0.011, 0.54], [0.02, 0.56], [0.02, 0.575]], [x, TOP, z], { seg: 20 });
    k.box('walnutGloss', TR - TL + 0.06, 0.022, 2 * TD + 0.06, [(TL + TR) / 2, TB - 0.014, 0], { bevel: 0.006, grain: 'x' });
    const glass = solidGlass(0x10252a, { body: 0.16, rim: 0.4, name: 'fountain-glass' });
    // a glass box with a brass frame
    const vat = (x0: number, x1: number, y0: number, h: number, d: number, b: number) => {
      const cx = (x0 + x1) / 2, w = x1 - x0;
      for (const s of [-1, 1]) {
        k.box(glass, w, h - b, 0.006, [cx, y0 + h / 2, s * d], { bevel: 0.001 }); k.box(glass, 0.006, h - b, 2 * d, [cx + (s * w) / 2, y0 + h / 2, 0], { bevel: 0.001 });
        for (const y of [y0, y0 + h]) { k.box('brass', w + b, b, b, [cx, y, s * d], { bevel: 0.003 }); k.box('brass', b, b, 2 * d + b, [cx + (s * w) / 2, y, 0], { bevel: 0.003 }); }
        for (const q of [-1, 1]) k.box('brass', b, h, b, [cx + (q * w) / 2, y0 + h / 2, s * d], { bevel: 0.003 });
      }
    };
    vat(TL, TR, TB, TT - TB, TD, 0.014); vat(BL - 0.004, BR + 0.004, TOP + 0.012, 0.19, BD + 0.004, 0.016); k.box('black', BR - BL, 0.01, 2 * BD, [(BL + BR) / 2, TOP + 0.006, 0], { bevel: 0 });
    for (let i = 0; i <= 28; i += 2) { const b = i % 10 === 0, l = b ? 0.026 : 0.014; k.box('ivory', l, 0.0016, 0.001, [TR - 0.02 - l / 2, NY + i / 100, TD + 0.0036], { bevel: 0 }); if (b) k.label(String(i), [TR - 0.064, NY + i / 100, TD + 0.004], 0.018, { font: 'mono', color: '#f2ead6' }); }
    k.lathe('brass', [[0.0145, 0], [0.0145, 0.046], [0.0165, 0.046], [0.024, 0.018], [0.03, 0.01], [0.042, 0.004], [0.042, -0.012]].reverse() as [number, number][], [TR, NY, 0], { r: [0, 0, -Math.PI / 2], seg: 36 });
    // supply pipe, valve pillar, lamp post, urn of the fibres
    k.tube('copper', [[-0.5, TOP, -0.26], [-0.5, 1.0, -0.26], [-0.5, 1.8, -0.26], [-0.46, 1.86, -0.22], [-0.3, 1.86, -0.08], [-0.27, 1.84, -0.05], [-0.27, 1.77, -0.05]], 0.011, { smooth: 6 }); for (const y of [0.9, 1.5]) k.lathe('brass', [[0.011, 0], [0.018, 0.003], [0.018, 0.025], [0.011, 0.028]], [-0.5, y, -0.26], { seg: 20 });
    k.rod('copper', [0, TOP, 0.33], [0, 0.8, 0.33], 0.011); k.lathe('brass', [[0.026, 0], [0.026, 0.006], [0.014, 0.012]], [0, TOP, 0.33], { seg: 24 }); k.sphere('brass', 0.024, [0, 0.81, 0.33], 20); k.rod('brassDark', [0, 0.81, 0.33], [0, 0.81, 0.385], 0.006);
    k.rod('brass', [-0.66, TOP, -0.1], [-0.66, 1.62, -0.1], 0.011); k.lathe('brassDark', [[0.06, 0], [0.06, 0.01], [0.025, 0.022], [0.016, 0.04]], [-0.66, TOP, -0.1], { seg: 32 }); k.sphere('brass', 0.017, [-0.66, 1.63, -0.1], 16);
    k.lathe('brass', [[0.12, 0], [0.12, 0.015], [0.085, 0.03], [0.05, 0.05], [0.04, 0.075], [0.055, 0.1], [0.1, 0.15], [0.118, 0.21], [0.112, 0.27], [0.07, 0.32], [0.048, 0.345], [0.048, 0.375], [0.056, 0.385], [0.056, 0.39], [0.04, 0.392], [0, 0.38]], [UX, TOP, 0], { seg: 64 }); for (const y of [0.15, 0.27]) k.torus('brassDark', y < 0.2 ? 0.101 : 0.113, 0.004, [UX, TOP + y, 0], { seg: 56, sides: 8 });
  }
  private makeTank(): void {
    const U = this.u, g = new THREE.BoxGeometry(TR - TL - 0.008, 1, 2 * TD - 0.008); g.translate((TL + TR) / 2, 0.5, 0);
    const nl = attribute('normal', 'vec3'), top = smoothstep(0.5, 0.9, nl.y), ripple = vec3(sin(positionLocal.x.mul(70).add(U.clock.mul(4))), 0, sin(positionLocal.z.mul(60).sub(U.clock.mul(5)))).mul(0.03).mul(top), hall = this.shine(this.toWorld(nl.add(ripple)));
    this.water = new THREE.Mesh(g, this.glassy('tank-water', hall.c.add(vec3(0.004, 0.014, 0.017).mul(GLOW)).add(U.tint.mul(0.018).mul(GLOW)), hall.F.add(0.3).clamp(0, 1))); this.water.position.y = TB + 0.008; this.water.renderOrder = 1; this.add(this.water);
    for (const p of [0.55, 1.1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), beamMaterial(U.tint as unknown as N, p)); b.renderOrder = 2; b.frustumCulled = false; this.add(b); this.beams.push(b); }
    const v = this.kit(); v.torus('enamelRed', 0.05, 0.007, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40, sides: 10 }); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; v.rod('enamelRed', [0, 0, 0], [Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0], 0.0045); } v.lathe('brass', [[0.012, -0.006], [0.012, 0.008], [0, 0.011]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 20 });
    this.valve.add(v.build('valve')); this.valve.position.set(0, 0.81, 0.385); this.add(this.valve); this.turnable(this.valve, 0.075, L('вентиль: уровень воды', 'valve: water level'), (r) => this.nudge('level', r * 2.4), { reach: 2.8 });
    // a finger in the jet
    const find = (ray: THREE.Ray) => { let best = 0.05, at = -1; const p = new THREE.Vector3(); for (let i = 3; i < 60; i++) { const q = jetPoint(U.v.value, U.r0.value, (i / 60) * U.T.value); this.root.localToWorld(p.set(NX + q.x, NY + q.y, 0)); const d = ray.distanceToPoint(p); if (d < best) { best = d; at = i / 60; } } return at; }, grip = new THREE.Object3D(); this.add(grip);
    const poke = (ray: THREE.Ray) => { const s = find(ray); if (s > 0) { this.finger = true; this.cut = s; } };
    this.touch({ object: grip, box: new THREE.Box3(new THREE.Vector3(NX + 0.05, BY + 0.05, -0.04), new THREE.Vector3(BR - 0.25, NY + 0.03, 0.04)), cursor: 'press', hint: L('палец в струю', 'a finger into the jet'), reach: 2.8, onPress: (i) => poke(i.ray), onDrag: (i) => poke(i.ray), onRelease: () => { this.finger = false; } });
  }
  private makeLamp(): void {
    const k = this.kit(), r: V3 = [0, 0, -Math.PI / 2], m = new THREE.MeshBasicNodeMaterial(); m.colorNode = (this.u.tint as unknown as N).mul(1.8).add(0.12).mul(GLOW); m.name = 'fountain-lens';
    k.lathe('enamelBlack', [[0, -0.13], [0.03, -0.128], [0.036, -0.12], [0.036, -0.02], [0.03, -0.01], [0.03, 0]], [0, 0, 0], { r, seg: 36 }); k.lathe('brass', [[0.03, -0.012], [0.034, -0.012], [0.034, 0.012], [0.025, 0.012], [0.025, 0.002]], [0, 0, 0], { r, seg: 36 }); for (let i = 0; i < 5; i++) k.torus('steelDark', 0.037, 0.0025, [-0.05 - i * 0.014, 0, 0], { r, seg: 32, sides: 6 });
    k.sphere(m, 0.024, [-0.008, 0, 0], 20); this.head.add(k.build('lamp')); this.add(this.head);
    const s = this.kit(); s.cyl('brassDark', 0.02, 0.045, [0, 0, -0.1], { seg: 24, bevel: 0.003 }); s.rod('brassDark', [0, 0, -0.1], [0, 0, -0.03], 0.007); s.knob('enamelRed', 0.012, 0.018, [-0.02, 0, -0.1], [0, 0, Math.PI / 2]); this.sleeve.add(s.build('sleeve')); this.add(this.sleeve);
    this.touch({ object: this.head, radius: 0.1, cursor: 'grab', hint: L('наклон лампы', 'tilt of the lamp'), reach: 2.8, onDrag: (i) => this.nudge('tilt', i.dy * (i.fine ? 0.04 : 0.15)), onWheel: (d, f) => this.nudge('tilt', d * (f ? 0.25 : 1)) });
  }
  private nudge(key: string, d: number): void { this.params.set(key, this.num(key) + d); this.ctx.consoles.markDirty(this); }

  // ------------------------------------------------------------ life
  /** Follows the light down the jet again whenever the jet or the lamp has changed. */
  private retrace(): void {
    const v = torricelli(this.level), r0 = this.num('radius') / 1000, n = this.num('index'), key = [v.toFixed(3), r0, n, this.tilt.toFixed(2)].join(); this.u.v.value = v; this.u.r0.value = r0; if (key === this.key) return; this.key = key;
    const g = (this.res = traceJet({ v, r0, fall: FALL, index: n, angle: (this.tilt * Math.PI) / 180, n: PIECES, rays: 49, keep: 7 })), d = this.data;
    const blur = (a: Float32Array, i: number) => { let s = 0, w = 0; for (let j = Math.max(0, i - 3); j <= Math.min(PIECES - 1, i + 3); j++) { const f = 4 - Math.abs(j - i); s += a[j] * f; w += f; } return s / w; };
    for (let i = 0; i < PIECES; i++) { d[4 * i] = blur(g.inside, i); d[4 * i + 1] = blur(g.up, i); d[4 * i + 2] = blur(g.down, i); d[4 * i + 3] = 1; } this.tex.needsUpdate = true; this.drawRays(); this.screen.invalidate();
  }
  private drawRays(): void {
    const q = this.rays.begin(); if (this.params.bool('rays')) for (const l of [...this.res.leaks].sort((a, b) => b.power - a.power).slice(0, 260)) { if (l.k / PIECES > this.cut) continue; const len = 0.1 + 0.3 * Math.min(1, l.power * 60); q.color(this.tint, Math.min(1, l.power * 49) * 0.5 + 0.05).move(NX + l.x, NY + l.y, 0, 1).to(NX + l.x + l.dx * len, NY + l.y + l.dy * len, 0, 0); } q.end();
  }
  private pose(): void {
    const a = (this.tilt * Math.PI) / 180, b = Math.asin(Math.min(0.99, this.num('index') * Math.sin(a))), wy = NY - Math.tan(a) * (NX - TL), hx = TL - Math.cos(b) * 0.16, hy = wy - Math.sin(b) * 0.16, r = (this.num('radius') / 1000) * 0.95;
    this.head.position.set(hx, hy, 0); this.head.rotation.z = b; this.sleeve.position.set(-0.66, hy - Math.sin(b) * 0.07, 0); this.water.scale.y = NY + this.level - TB - 0.008;
    const set = (m: THREE.Mesh, x1: number, y1: number, x2: number, y2: number) => { m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0); m.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2; m.scale.set(r, Math.hypot(x2 - x1, y2 - y1), r); };
    set(this.beams[0], hx, hy, TL, wy); set(this.beams[1], TL, wy, TR + 0.02, NY - Math.tan(a) * (NX - TR - 0.02));
  }
  private paint(): void {
    const c = this.params.str('colour'), q = this.tint, wave = (p: number) => (0.5 + 0.5 * Math.cos(p + this.time * 0.56)) ** 1.6;
    if (c === 'white') q.setRGB(1, 0.9, 0.74, THREE.LinearSRGBColorSpace); else if (c === 'cycle') q.setRGB(wave(0), wave(2.0944), wave(4.18879), THREE.LinearSRGBColorSpace); else { q.copy(wavelengthColor(HUES[c] ?? 532)); if (c === 'blue') q.multiplyScalar(1.5); }
    this.u.tint.value.copy(q); this.u.rainbow.value = c === 'cycle' ? 1 : 0; this.lamp.color.copy(q); this.bunch.color.copy(q);
  }
  protected onParam(_k: string, _v: ParamValue): void { if (!this.res) return; this.paint(); this.drawRays(); this.screen.invalidate(); }
  protected onReset(): void { this.finger = false; this.cut = 2; this.push.set(0, 0); this.u.bend.value.set(0, 0); }
  protected tick(dt: number): void {
    const b = this.u.bend.value, p = this.push, k = Math.min(dt, 0.03), lim = (x: number) => Math.max(-0.16, Math.min(0.16, x)); this.u.clock.value = this.time;
    p.x += (-b.x * 60 - p.x * 2.6) * k; p.y += (-b.y * 60 - p.y * 2.6) * k; b.x = lim(b.x + p.x * k); b.y = lim(b.y + p.y * k);
  }
  protected frame(dt: number, i: FrameInfo): void {
    const was = this.cut, U = this.u; this.level += (this.num('level') / 100 - this.level) * (1 - Math.exp(-3 * dt)); this.tilt += (this.num('tilt') - this.tilt) * (1 - Math.exp(-9 * dt)); if (U.rainbow.value) this.paint(); this.retrace(); this.pose();
    if (!this.finger) this.cut = Math.min(2, this.cut + dt * 3.5); this.valve.rotation.z = -this.level * 42; if (was !== this.cut || U.rainbow.value) this.drawRays();
    const s = Math.min(1, this.cut), p = jetPoint(U.v.value, U.r0.value, s * U.T.value); U.cut.value = this.cut; U.land.value.set(NX + p.x, NY + p.y, 0); U.out.value = this.res.inside[Math.min(PIECES - 1, Math.floor(s * PIECES))]; this.lamp.position.set(NX + p.x, NY + p.y + 0.16, -0.08); this.lamp.intensity = 0.3 * U.out.value;
    if (i.distance < 7) this.screen.draw(dt, (g, W, H) => this.draw(g, W, H), i.distance < 5 && U.rainbow.value > 0);
  }
  /** The bend right behind the nozzle, magnified, with a few of the traced rays. */
  private draw(g: CanvasRenderingContext2D, W: number, H: number): void {
    const u = H / 100, v = this.u.v.value, r0 = this.u.r0.value, k = (W * 0.92) / 0.24, X = (x: number) => W * 0.05 + x * k, Y = (y: number) => H * 0.22 - y * k, css = `#${this.tint.clone().getHexString()}`, wall = (t: number, q: number) => { const p = jetPoint(v, r0, t); return [X(p.x - p.ty * p.r * q), Y(p.y + p.tx * p.r * q)]; };
    g.save(); g.beginPath(); for (const q of [1, -1]) for (let i = 0; i <= 60; i++) { const [x, y] = wall(((q > 0 ? i : 60 - i) / 60) * 0.3, q); if (q > 0 && !i) g.moveTo(x, y); else g.lineTo(x, y); } g.closePath();
    g.fillStyle = 'rgba(90,150,160,.16)'; g.fill(); g.strokeStyle = 'rgba(170,215,220,.75)'; g.lineWidth = 0.7 * u; g.stroke(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = css; g.lineWidth = 0.65 * u;
    const seg = (a: number, x1: number, y1: number, x2: number, y2: number) => { g.globalAlpha = a; g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke(); };
    for (const p of this.res.paths) for (let i = 3; i < p.length; i += 3) seg(0.85 * Math.sqrt(Math.max(0, p[i - 1])), p[i - 3], p[i - 2], p[i], p[i + 1]); for (const l of this.res.leaks) if (l.power > 0.001) seg(Math.min(0.5, l.power * 20), l.x, l.y, l.x + l.dx * 0.06, l.y + l.dy * 0.06); g.restore();
    const c = (criticalAngle(this.num('index'), 1) * 180) / Math.PI, f = (this.res.flattest * 180) / Math.PI, good = this.res.out > 0.97; g.textBaseline = 'middle'; g.font = `700 ${6.2 * u}px ${FONTS.sans}`; g.fillStyle = INK.text; g.textAlign = 'right'; g.fillText(tr(L('ИЗГИБ СТРУИ ПОД ЛУПОЙ', 'THE BEND, MAGNIFIED')), W - 6 * u, 8 * u); const x0 = v < 0.95 ? 92 : 0; if (x0) g.translate(x0 * u, -22 * u);
    const row = (y: number, a: string, b: string, col: string) => { g.font = `400 ${6 * u}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.75)'; g.textAlign = 'left'; g.fillText(a, 6 * u, y * u); g.font = `500 ${7.4 * u}px ${FONTS.mono}`; g.fillStyle = col; g.textAlign = 'right'; g.fillText(b, 88 * u, y * u); };
    row(72, tr(L('предельный угол', 'critical angle')), `${c.toFixed(1)}°`, INK.text); row(81.5, tr(L('самый прямой удар', 'squarest hit')), `${f.toFixed(1)}°`, f < c ? INK.red : INK.green); row(91, tr(L('дошло до чаши', 'reaches the basin')), `${(this.res.out * 100).toFixed(0)} %`, good ? INK.green : INK.red);
  }
}
