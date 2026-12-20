import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { aberrate, dopplerSeen, gamma } from '../../science/relativity';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { hotColor, milkyWay, starSet } from './sky';
import { eqDir } from './starcat';

const { Fn, attribute, uniform, vec2, vec3, vec4, float, mat3, atan, sqrt, abs, max, min, mix, select, smoothstep, fract, fwidth, exp, dot, length, normalize, varying, positionLocal, cameraPosition, cameraProjectionMatrix, modelViewMatrix, modelWorldMatrixInverse, viewportSize } = TSL;
/** Window: part of a cylinder of radius WR round the axis x = 0, z = WZ, seen from inside. */
const WR = 2.2, WZ = 0.85, HALF = 0.92, Y0 = 0.82, Y1 = 2.72, ETA = 4.15, LEN = 46, CUBES = 18, GATES = 6, LIGHT = 9;

/** Bridge of a ship near light speed. Every star and every vertex outside is transformed exactly in the vertex shader. */
export class StarDrive extends Experiment {
  private beta = uniform(0.6); private aber = uniform(1); private hue = uniform(1); private lum = uniform(1); private mode = uniform(1); private show = uniform(1); private path = uniform(0); private eta = 0.69; private lever = new THREE.Group(); private screen!: Screen; private run = -1; private T = 0; private tau = 0;
  constructor() {
    super({
      id: 'star-drive', wing: 'cosmos', title: L('Почти со скоростью света', 'Almost at light speed'), category: 'exact', size: { w: 3.9, d: 2.9, h: 2.95 }, console: { x: 1.72, z: 1.35, rot: -0.55 }, view: { x: 0, z: 1.35, look: 1.7 }, spot: 0, sound: { kind: 'deep', gain: 0.25, pitch: 1.3 },
      card: {
        summary: L('Рубка корабля, который летит к Ориону. Звёзды не вытягиваются в полосы, как в кино, а сбегаются вперёд, голубеют и разгораются, а позади остаётся темнота.', 'The bridge of a ship flying towards Orion. The stars do not stretch into streaks as they do in films: they crowd together ahead, turn blue and flare up, while darkness is left behind.'),
        change: L('Двигайте рычаг хода. Каждый эффект можно выключить отдельно: смещение звёзд, смену цвета, яркость. Сравните, какими ворота и кубы видны глазу и какими их измерила бы линейка.', 'Move the thrust lever. Every effect can be switched off on its own: the shift of the stars, the colours, the brightness. Compare how gates and cubes look to the eye and how rulers would measure them.'),
        observe: L('Куб сбоку не выглядит сплющенным: он кажется повёрнутым, и видна его задняя грань. Это поворот Террелла: свет от дальних углов вышел раньше. Переключите на «Измерено», и кубы сожмутся по ходу движения.', 'A cube at the side does not look squashed: it seems turned, and you can see its rear face. This is the Terrell rotation: light from the far corners left earlier. Switch to “Measured” and the cubes shrink along the motion.'),
        math: L('Аберрация:\n  cos θ′ = (cos θ + β) / (1 + β·cos θ)\nДоплер:  D = γ·(1 + β·cos θ)\nТемпература звезды:  T′ = D·T\nСжатие:  l = l₀/γ\nВидно то место, откуда свет вышел:\n  r = γ²·(βX + √(X² + ρ²/γ²))', 'Aberration:\n  cos θ′ = (cos θ + β) / (1 + β·cos θ)\nDoppler:  D = γ·(1 + β·cos θ)\nTemperature of a star:  T′ = D·T\nContraction:  l = l₀/γ\nYou see where the light started:\n  r = γ²·(βX + √(X² + ρ²/γ²))'),
        limits: L('Перепад яркости сжат, иначе звёзды впереди ослепили бы. Для ворот и кубов свет замедлен до 9 метров в секунду. Разгон мгновенно меняет картину, перегрузок нет.', 'The range of brightness is compressed, otherwise the stars ahead would blind you. For the gates and cubes light is slowed to 9 metres per second. Speeding up changes the view at once, without any g-force.'),
      },
      params: {
        beta: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 0.9995, default: 0.6, unit: 'c', digits: 4 },
        aber: { type: 'bool', label: L('Аберрация', 'Aberration'), default: true },
        hue: { type: 'bool', label: L('Цвет', 'Colour shift'), default: true },
        lum: { type: 'bool', label: L('Яркость', 'Brightness'), default: true },
        objects: { type: 'enum', label: L('За бортом', 'Outside'), default: 'seen', options: [{ value: 'seen', label: L('Как видно', 'As seen') }, { value: 'rule', label: L('Измерено', 'Measured') }, { value: 'none', label: L('Пусто', 'Empty') }] },
        run: { type: 'action', label: L('Разгон', 'Full run') },
      },
    });
  }
  /** Point where the ray from the eye meets the window cylinder; w = distance along the (not normalised) ray, negative when it misses. */
  private meet(eye: N, d: N): N { const o = vec2(eye.x, eye.z.sub(WZ)).toVar(), q = d.xz.toVar(), a = dot(q, q).max(1e-9).toVar(), b = dot(o, q).toVar(), c = dot(o, o).sub(WR * WR), D = b.mul(b).sub(a.mul(c)).toVar(), s = select(D.greaterThan(0), b.negate().add(sqrt(D.max(0))).div(a), float(-1)).toVar(); return vec4(eye.add(d.mul(s)), s); }
  /** 1 inside the glass, 0 elsewhere; works on a point of the cylinder. */
  private pane(p: N): N { const a = abs(atan(p.x, p.z.sub(WZ).negate())); return smoothstep(HALF, HALF - 0.002, a).mul(smoothstep(Y0, Y0 + 0.004, p.y)).mul(smoothstep(Y1, Y1 - 0.004, p.y)); }
  protected build(): void {
    const k = this.kit(), P = (a: number, y: number, r = WR): [number, number, number] => [Math.sin(a) * r, y, WZ - Math.cos(a) * r], n = 40, arc = (y: number, r: number, h = HALF) => Array.from({ length: n + 1 }, (_, i) => P(-h + (2 * h * i) / n, y, r));
    // deck, lower bulkhead with desk, upper beam, struts
    k.lathe('steelDark', [[0, 0.006], [1.92, 0.006], [1.95, 0.0]], [0, 0, 0.35], { seg: 96 }); k.torus('brass', 1.9, 0.006, [0, 0.008, 0.35], { seg: 120 });
    const wall = (mat: 'enamelBlack' | 'steelDark' | 'brassDark' | 'walnut' | 'leather', r0: number, y0: number, r1: number, y1: number, h = HALF + 0.05) => k.surface(mat, (u, v) => { const a = -h + 2 * h * u; return P(a, y0 + (y1 - y0) * v, r0 + (r1 - r0) * v); }, n, 1); // faces the visitor
    wall('walnut', WR - 0.08, 0.1, WR - 0.12, 0.62); wall('steelDark', WR - 0.1, 0, WR - 0.08, 0.1); wall('enamelBlack', WR - 0.34, 0.74, WR - 0.06, 0.8); wall('steelDark', WR - 0.12, 0.62, WR - 0.34, 0.72); wall('leather', WR - 0.34, 0.72, WR - 0.345, 0.745); wall('steelDark', WR - 0.03, 0.8, WR - 0.02, Y0); wall('steelDark', WR - 0.02, Y1, WR - 0.12, Y1 + 0.17); wall('enamelBlack', WR - 0.12, Y1 + 0.17, WR + 0.1, Y1 + 0.2);
    for (const [y, r, q, m] of [[0.742, WR - 0.345, 0.011, 'brass'], [0.806, WR - 0.045, 0.012, 'brass'], [Y0 - 0.002, WR - 0.02, 0.014, 'brassDark'], [Y1 + 0.004, WR - 0.02, 0.016, 'brass'], [Y1 + 0.17, WR - 0.12, 0.014, 'brass'], [0.1, WR - 0.085, 0.01, 'brass'], [0.6, WR - 0.125, 0.008, 'brass']] as const) k.tube(m, arc(y, r, HALF + 0.05), q, { sides: 10 });
    for (const a of [-HALF - 0.025, -0.31, 0.31, HALF + 0.025]) { const big = Math.abs(a) > 0.5, w = big ? 0.085 : 0.034; k.at(...P(a, 0, WR - 0.03), 0, -a, 0).box(big ? 'steelDark' : 'brassDark', w, Y1 - 0.7, big ? 0.14 : 0.05, [0, (Y1 + 0.82) / 2, 0], { bevel: 0.01 }); const s = k.at(...P(a, 0, WR - (big ? 0.1 : 0.057)), 0, -a, 0); for (let i = 0; i < 9; i++) s.hexBolt([0, 0.95 + i * 0.21, big ? 0 : 0], [Math.PI / 2, 0, 0], big ? 0.009 : 0.006, 'brass'); if (big) { const b = k.at(...P(a, 0, WR - 0.03), 0, -a, 0); b.block('steelDark', 0.1, 2.92, 0.2, [0, 0, -0.06], { bevel: 0.012 }); } }
    for (let i = 0; i < 46; i++) { const a = -HALF + (2 * HALF * (i + 0.5)) / 46; if (Math.abs(a) < 0.22) continue; const r = WR - 0.2, y = 0.772, m = i % 7 === 0 ? 'lampWarm' : i % 5 === 0 ? 'enamelRed' : i % 3 ? 'ivory' : 'brass'; k.at(...P(a, y, r), 0.21, -a, 0).cyl(m, 0.009, 0.012, [0, 0.004, 0], { seg: 14 }); k.at(...P(a, y + 0.012, r + 0.07), 0.21, -a, 0).box('brass', 0.02, 0.004, 0.006, [0, 0.002, 0], { bevel: 0 }); }
    ([[-0.62, 'β'], [-0.45, 'γ'], [0.45, 'D+'], [0.62, 'D−']] as const).forEach(([a, name]) => { const q = P(a, 0.872, WR - 0.14), g = k.at(...q, 0, -a, 0).at(0, 0, 0, -0.5, 0, 0); g.gaugeCase(0.062); for (let i = 0; i <= 10; i++) { const b = -2.2 + i * 0.44; g.box('black', 0.0014, i % 5 ? 0.006 : 0.011, 0.0005, [Math.sin(b) * 0.05, Math.cos(b) * 0.05, 0.001], { bevel: 0, r: [0, 0, -b] }); } g.label(name, [0, -0.032, 0.0012], 0.018, { color: '#1a1410', font: 'serif', weight: 700 });
      const h = this.kit(); h.box('enamelRed', 0.0026, 0.052, 0.0016, [0, 0.018, 0], { bevel: 0.0004 }); h.cyl('brass', 0.005, 0.005, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); const hand = new THREE.Group(), tilt = new THREE.Group(), turn = h.build('hand'); turn.position.z = 0.004; tilt.rotation.x = -0.5; tilt.add(turn); hand.position.set(...q); hand.rotation.y = -a; hand.add(tilt); this.root.add(hand); this.needles.push(turn); });
    for (const s of [-1, 1]) { k.collider('box', P(s * 0.62, 1.4, WR - 0.1), [1.45, 2.8, 0.45], [0, -s * 0.62, 0]); } k.collider('box', P(0, 1.4, WR - 0.1), [1.4, 2.8, 0.45]); this.contact(0, -0.9, 3, 1, true);
    // quadrant of the lever
    k.box('brassDark', 0.12, 0.03, 0.2, [0.36, 0.775, WZ - WR + 0.36], { bevel: 0.004 }); for (const s of [-1, 1]) { const pts: [number, number, number][] = []; for (let i = 0; i <= 16; i++) { const a = -0.95 + (1.9 * i) / 16; pts.push([0.36 + s * 0.03, 0.79 + Math.cos(a) * 0.1, WZ - WR + 0.36 - Math.sin(a) * 0.1]); } k.tube('brass', pts, 0.005, { sides: 8 }); } k.label(L('ХОД', 'THRUST'), [0.36, 0.7605, WZ - WR + 0.476], 0.02, { r: [-0.3, 0, 0] });
    const W = 0.5, H = 0.17; screenCase(k, W, H, [0, 0.845, WZ - WR + 0.27], [-0.62, 0, 0], { mat: 'brassDark', depth: 0.04 }); this.addKit(k); this.screen = new Screen(W, H, 1400, 12); this.screen.mesh.position.set(0, 0.845, WZ - WR + 0.27); this.screen.mesh.rotation.x = -0.62; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const l = this.kit(); l.box('steel', 0.016, 0.16, 0.01, [0, 0.08, 0], { bevel: 0.003 }); l.cyl('enamelRed', 0.02, 0.085, [0, 0.17, 0], { r: [0, 0, Math.PI / 2], bevel: 0.006 }); l.cyl('brass', 0.016, 0.05, [0, 0, 0], { r: [0, 0, Math.PI / 2] }); this.lever.add(l.build('lever')); this.lever.position.set(0.36, 0.79, WZ - WR + 0.36); this.root.add(this.lever);
    this.touch({ object: this.lever, box: new THREE.Box3(new THREE.Vector3(-0.07, -0.02, -0.2), new THREE.Vector3(0.07, 0.22, 0.2)), cursor: 'grab', hint: L('тяга', 'thrust'), reach: 3.2, onDrag: (i) => this.push((-i.dy + i.dx * 0.3) * (i.fine ? 0.002 : 0.009)), onWheel: (s, f) => this.push(s * (f ? 0.02 : 0.12)) });

    // ---- the sky -------------------------------------------------------------------
    const f = new THREE.Vector3(...eqDir(5.6, -1)).normalize(), up = new THREE.Vector3(0, 0, 1).addScaledVector(f, -f.z).normalize(), right = new THREE.Vector3().crossVectors(f, up), B = this.beta, G = float(1).div(sqrt(float(1).sub(B.mul(B)))), toEq = mat3(right.x, right.y, right.z, up.x, up.y, up.z, -f.x, -f.y, -f.z);
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const glass = new THREE.CylinderGeometry(WR, WR, Y1 - Y0, 64, 1, true, Math.PI - HALF, 2 * HALF); glass.translate(0, (Y0 + Y1) / 2, WZ); const gm = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, color: 0x010102, roughness: 0.5, specularIntensity: 0 }); gm.userData.noRoomEnv = true;
    gm.emissiveNode = Fn(() => { const d = normalize(positionLocal.sub(eye)).toVar(), c = d.z.negate(), q = float(1).sub(B.mul(c)), back = vec3(d.x.div(G.mul(q)), d.y.div(G.mul(q)), c.sub(B).div(q).negate()), s = mix(d, back, this.aber).toVar(), D = float(1).div(G.mul(float(1).sub(B.mul(c)))).toVar(), T = float(5200), a0 = hotColor(T).a, h = hotColor(T.mul(mix(float(1), D, this.hue))), k2 = hotColor(T.mul(D)).a.sub(a0).mul(this.lum).mul(0.55).clamp(-4, 1.1); return milkyWay(this.ctx.renderer, toEq.mul(s)).mul(h.rgb).mul(float(10).pow(k2)).mul(0.075).add(vec3(0.0012, 0.0018, 0.004)).mul(GLOW).mul(1.6); })();
    const win = new THREE.Mesh(glass, gm); win.name = 'window'; this.add(win);
    const count = Math.round(9000 * Math.min(1.3, Math.max(0.5, this.ctx.quality.simScale))), set = starSet(count, 7.6), inv = new THREE.Matrix3().set(right.x, right.y, right.z, up.x, up.y, up.z, -f.x, -f.y, -f.z), dirs = new Float32Array(count * 4), tp = new Float32Array(count), v = new THREE.Vector3(); for (let i = 0; i < count; i++) { v.fromArray(set.dir, i * 3).applyMatrix3(inv); dirs.set([v.x, v.y, v.z, 10 ** (-0.4 * set.mag[i])], i * 4); tp[i] = set.temp[i]; }
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); sg.setIndex([0, 1, 2, 0, 2, 3]); sg.setAttribute('sD', new THREE.InstancedBufferAttribute(dirs, 4)); sg.setAttribute('sT', new THREE.InstancedBufferAttribute(tp, 1)); sg.instanceCount = count;
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), sD = attribute('sD', 'vec4'), T0 = attribute('sT', 'float'), c0 = sD.z.negate(), D0 = G.mul(B.mul(c0).add(1)).toVar(), seenD = vec3(sD.x.div(D0), sD.y.div(D0), c0.add(B).div(B.mul(c0).add(1)).negate()), dir = mix(sD.xyz, seenD, this.aber).toVar(), hit = this.meet(eye, dir).toVar();
    const gain = float(10).pow(hotColor(T0.mul(D0)).a.sub(hotColor(T0).a).mul(this.lum)).mul(mix(float(1), D0.pow(-2), this.lum)), flux = sD.w.mul(gain).mul(26).toVar(), amp = flux.pow(0.62).min(9).toVar(), px = modelViewMatrix.mul(vec4(hit.xyz, 1)).z.negate().mul(2).div(cameraProjectionMatrix.element(1).y.mul(viewportSize.y)), size = px.mul(min(amp.max(0).sqrt().mul(1.15).add(1.15), 4.2).mul(viewportSize.y.div(720).max(0.8).sqrt())).mul(select(hit.w.greaterThan(0).and(this.pane(hit.xyz).greaterThan(0.5)), float(1), float(0)));
    sm.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(eye.add(dir.mul(hit.w.mul(0.994))), 1)).add(vec4(positionLocal.xy.mul(size), 0, 0))); const q0 = varying(positionLocal.xy), col = varying(hotColor(T0.mul(mix(float(1), D0, this.hue))).rgb.mul(amp.min(3.2))); sm.colorNode = col.mul(exp(dot(q0, q0).mul(-3.4))).mul(GLOW).mul(2.1);
    const stars = new THREE.Mesh(sg, sm); stars.frustumCulled = false; stars.renderOrder = 4; stars.name = 'stars'; this.add(stars);

    // ---- gates and cubes, at rest among the stars ----------------------------------------
    const pos: number[] = [], uvs: number[] = [], own: number[] = [], idx: number[] = [], add = (fn: (u: number, w: number) => [number, number, number], nu: number, nw: number, x0: number, kind: number): void => { const o = pos.length / 3; for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) { pos.push(...fn(i / nu, j / nw)); uvs.push(i / nu, j / nw); own.push(x0, kind); } for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); } };
    const faces: ((u: number, w: number) => [number, number, number])[] = [(u, w) => [u, w, 1], (u, w) => [1 - u, w, 0], (u, w) => [1, w, 1 - u], (u, w) => [0, w, u], (u, w) => [u, 1, 1 - w], (u, w) => [u, 0, w]];
    for (let i = 0; i < CUBES; i++) { const s = 1.5, side = i % 2 ? 1 : -1, x = side * (3.1 + ((i * 37) % 5) * 0.55), y = 1.4 + (((i * 53) % 7) - 3) * 0.75, z = (i / CUBES) * LEN; faces.forEach((g, m) => add((u, w) => { const p = g(u, w); return [x + (p[0] - 0.5) * s, y + (p[1] - 0.5) * s, (p[2] - 0.5) * s]; }, 8, 8, z, m)); }
    for (let i = 0; i < GATES; i++) { const z = ((i + 0.5) / GATES) * LEN, R1 = 2.75; add((u, w) => { const a = u * Math.PI * 2, b = w * Math.PI * 2, r = R1 + Math.cos(b) * 0.11; return [Math.cos(a) * r, 1.6 + Math.sin(a) * r, Math.sin(b) * 0.28]; }, 72, 8, z, 6); }
    const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); og.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); og.setAttribute('own', new THREE.Float32BufferAttribute(own, 2)); og.setIndex(idx);
    const om = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), O = attribute('own', 'vec2'), rel = fract(O.x.sub(this.path).div(LEN)).sub(0.22).mul(LEN).toVar(); // place along the course in the rest frame of the stars
    const X = rel.sub(positionLocal.z).div(G).toVar(), side = vec2(positionLocal.x.sub(eye.x), positionLocal.y.sub(eye.y)).toVar(), r2 = dot(side, side), r = G.mul(G).mul(B.mul(X).add(sqrt(X.mul(X).add(r2.div(G.mul(G)))))).toVar(), Xs = mix(X, X.add(B.mul(r)), this.mode).toVar(), ray = vec3(side, Xs.negate()).toVar(), far = length(ray).toVar(), cs = Xs.div(far), Ds = varying(float(1).div(G.mul(float(1).sub(B.mul(cs))))), mt = this.meet(eye, ray).toVar(), at = eye.add(ray.mul(mt.w.mul(float(0.992).sub(float(0.03).div(far.add(1)))))).toVar(); // nearer things lie nearer on the glass
    om.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(select(mt.w.greaterThan(0), at, vec3(0, -50, 0)), 1))); const mask = varying(mt.xyz), kind = varying(O.y), uvv = varying(attribute('uv', 'vec2')), dist = varying(far);
    om.maskNode = this.pane(mask).mul(this.show).greaterThan(0.5).and(dist.lessThan(34));
    om.colorNode = Fn(() => {
      const gate = kind.greaterThan(5.5), g = uvv.mul(select(gate, vec2(24, 1), vec2(4, 4))).toVar(), w = fwidth(g).max(1e-4), ln = min(abs(fract(g.x.sub(0.5)).sub(0.5)).div(w.x), select(gate, float(9), abs(fract(g.y.sub(0.5)).sub(0.5)).div(w.y))), line = smoothstep(1.7, 0.5, ln).mul(smoothstep(0.8, 0.3, max(w.x, w.y))), edge = smoothstep(0.06, 0.03, min(min(uvv.x, uvv.y), min(uvv.x.oneMinus(), uvv.y.oneMinus())));
      const paint = select(kind.lessThan(0.5), vec3(0.9, 0.32, 0.1), select(kind.lessThan(1.5), vec3(0.12, 0.42, 0.85), select(kind.lessThan(3.5), vec3(0.82, 0.7, 0.42), vec3(0.3, 0.55, 0.45)))), base = select(gate, mix(vec3(0.05, 0.03, 0.012), vec3(1, 0.6, 0.18), line), mix(paint.mul(paint).mul(0.4), paint.mul(1.1), max(line.mul(0.7), edge)));
      const T = float(4800), h = hotColor(T.mul(mix(float(1), Ds, this.hue))).rgb.div(hotColor(T).rgb), b = float(10).pow(hotColor(T.mul(Ds)).a.sub(hotColor(T).a).mul(0.42).clamp(-3, 0.45).mul(this.lum)); return base.mul(h).mul(b).mul(smoothstep(40, 10, dist)).mul(GLOW).mul(0.8);
    })(); const things = new THREE.Mesh(og, om); things.frustumCulled = false; things.renderOrder = 3; things.name = 'outside'; this.add(things);
    this.glow(0x9ab8ff, 2.2, 3.2, [-1.45, 2.3, 0.3]); this.glow(0xffb46a, 0.8, 1.8, [0, 0.5, 0.25]);
  }
  private needles: THREE.Group[] = [];
  private push(d: number): void { this.run = -1; const e = Math.atanh(Math.min(0.9995, this.num('beta'))) + d; this.params.set('beta', Math.tanh(THREE.MathUtils.clamp(e, 0, ETA))); }
  protected onAction(): void { this.run = 0; }
  protected onReset(): void { this.run = -1; this.path.value = 0; this.T = this.tau = 0; }
  protected getState(): unknown { return { p: +(this.path.value as number).toFixed(3), T: +this.T.toFixed(3), u: +this.tau.toFixed(3) }; }
  protected setState(v: any): void { if ([v?.p, v?.T, v?.u].every(Number.isFinite)) { this.path.value = v.p % LEN; this.T = v.T; this.tau = v.u; } }
  protected tick(dt: number): void {
    if (this.run >= 0) { this.run += dt / 22; const x = Math.min(1, this.run); this.params.set('beta', Math.tanh(ETA * 0.9 * Math.sin(Math.PI * x) ** 1.5)); if (x >= 1) { this.run = -1; this.params.set('beta', 0.6); } }
    const b = this.beta.value as number, g = gamma(b); this.tau += dt; this.T += dt * g; this.path.value = ((this.path.value as number) + b * g * LIGHT * dt) % LEN; // distance in the rest frame of the stars per ship second
  }
  protected frame(dt: number, info: FrameInfo): void {
    const e = Math.atanh(Math.min(0.9995, this.num('beta'))); this.eta += (e - this.eta) * (1 - Math.exp(-4 * dt)); this.beta.value = Math.tanh(this.eta); this.lever.rotation.x = 0.85 - (1.7 * this.eta) / ETA;
    const b0 = this.beta.value as number; [b0, Math.log10(gamma(b0)) / 1.5, Math.log10(dopplerSeen(1, b0)) / 1.8, 1 + Math.log10(dopplerSeen(-1, b0)) / 1.8].forEach((v, i) => { this.needles[i].rotation.z = 2.2 - 4.4 * THREE.MathUtils.clamp(v, 0, 1); });
    const m = this.params.str('objects'); this.show.value = m === 'none' ? 0 : 1; this.mode.value += ((m === 'rule' ? 0 : 1) - (this.mode.value as number)) * (1 - Math.exp(-5 * dt)); for (const [k, u] of [['aber', this.aber], ['hue', this.hue], ['lum', this.lum]] as const) u.value += ((this.params.bool(k) ? 1 : 0) - u.value) * (1 - Math.exp(-5 * dt)); this.voice?.setLevel(0.4 + 0.6 * Math.min(1, this.eta / 2.5));
    if (info.tier !== 'far') this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), info.distance < 5);
  }
  private paint(c: CanvasRenderingContext2D, W: number, H: number): void {
    const b = this.beta.value as number, g = gamma(b), s = H * 0.135, put = (x: number, y: number, a: string, col: string, k = 1, al: CanvasTextAlign = 'left', f: string = FONTS.sans) => { c.font = `700 ${s * k}px ${f}`; c.textAlign = al; c.fillStyle = col; c.fillText(a, x * W, y * H); }; c.textBaseline = 'middle';
    put(0.03, 0.2, `${b.toFixed(b > 0.99 ? 4 : 3)} c`, INK.amber, 1.9, 'left', FONTS.mono); put(0.03, 0.46, `γ = ${g.toFixed(2)}`, INK.teal, 1.35, 'left', FONTS.mono); put(0.03, 0.68, t(L('год на борту =', 'a year on board =')), INK.text, 0.95); put(0.03, 0.86, t(L(`${g.toFixed(2)} года дома`, `${g.toFixed(2)} years at home`)), INK.teal, 1.05);
    // circle of stars: where directions 30 degrees apart are seen
    const x = W * 0.62, y = H * 0.5, R = H * 0.4; c.strokeStyle = INK.grid; c.lineWidth = 2; c.beginPath(); c.arc(x, y, R, 0, 7); c.stroke(); for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2, k = this.params.bool('aber') ? aberrate(Math.cos(a), b) : Math.cos(a), q = Math.acos(k) * Math.sign(Math.sin(a)), D = dopplerSeen(aberrate(Math.cos(a), b), b); c.fillStyle = D > 1.15 ? INK.blue : D < 0.87 ? INK.red : INK.white; c.beginPath(); c.arc(x + Math.sin(q) * R, y - Math.cos(q) * R, H * 0.028, 0, 7); c.fill(); } c.fillStyle = INK.amber; c.beginPath(); c.moveTo(x, y - H * 0.1); c.lineTo(x - H * 0.05, y + H * 0.06); c.lineTo(x + H * 0.05, y + H * 0.06); c.fill();
    put(0.975, 0.2, t(L('впереди', 'ahead')), INK.text, 0.9, 'right'); put(0.975, 0.38, `×${dopplerSeen(1, b).toFixed(2)}`, INK.blue, 1.2, 'right', FONTS.mono); put(0.975, 0.64, t(L('позади', 'behind')), INK.text, 0.9, 'right'); put(0.975, 0.82, `×${dopplerSeen(-1, b).toFixed(3)}`, INK.red, 1.2, 'right', FONTS.mono);
  }
}
