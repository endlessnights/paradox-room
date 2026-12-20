import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { PHI, SPECTRE, STEP, applyT, kites, offsets, perp5, rhombs, spectres, type P2 } from '../../science/quasitiles';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write, type V3 } from './common';

const { Fn, Loop, attribute, uniform, uniformArray, varying, vec2, vec3, vec4, float, int, positionLocal, abs, min, max, dot, length, mix, smoothstep, select, fwidth, fract, sin, mod, floor } = TSL;
const W = 1.16, SPRING = 0.95, MID = 1.62, MAXV = 42000, EDGE = 0.115, WIN = 0.36, AT: V3 = [0, 0.86, 0.52], TILT = -0.62;
/** The most spacious place inside the patch of 34 649 spectres. */
const HOME: P2 = [113.36, -215.47];
/** Pointed arch: half width at height y over the centre. */
const APEX = Math.sqrt((W * 1.5) ** 2 - (W * 0.5) ** 2);

/** A pointed arch filled with a mosaic that never repeats, and a window into the five-dimensional lattice behind it. */
export class Penrose extends Experiment {
  private wall = new THREE.Group(); private mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>; private pos!: THREE.BufferAttribute; private loc!: THREE.BufferAttribute; private inf!: THREE.BufferAttribute; private index!: THREE.BufferAttribute; private lines!: Lines;
  private mode = uniform(0, 'int'); private curves = uniform(1); private paint = uniform(0, 'int'); private shift: P2 = [0.06, -0.04]; private c: P2 = [3.2, 1.4]; private depth = 0; private dirty = true; private grab: P2 | null = null; private screen!: Screen; private count: [number, number] = [0, 0]; private dots: { p: P2; k: number }[] = []; private wait = 0; private flips = 0; private before = new Set<string>(); private tri = THREE.ShapeUtils.triangulateShape(SPECTRE.map((p) => new THREE.Vector2(...p)), []);

  constructor() {
    super({
      id: 'penrose-tiling', wing: 'mathart', title: L('Узор без повтора', 'The pattern that never repeats'), category: 'exact', size: { w: 3.0, d: 1.4, h: 3.5 }, console: { x: 1.85, z: 1.15, rot: -0.42 }, view: { x: -0.05, z: 3.0, look: 1.62 }, spot: 0.75,
      card: {
        summary: L('Плиток всего две, но замостить ими пол можно только так, что узор никогда не повторится. Это тень: разрез пятимерной кубической решётки, спроецированный на стену. В режиме «призрак» хватает и одной плитки, её нашли в 2023 году.', 'There are only two tiles, and they cover a floor only in ways that never repeat. The pattern is a shadow: a slice of a five-dimensional cubic lattice cast on the wall. In the “spectre” mode a single tile is enough. It was found in 2023.'),
        change: L('Тяните мозаику в любую сторону, она бесконечна. Колесо меняет масштаб. Тяните точку на круглом экране: вы двигаете разрез в пяти измерениях, и плитки перещёлкиваются.', 'Drag the mosaic any way you like, it is infinite. The wheel changes the scale. Drag on the small screen: you slide the slice through five dimensions, and tiles flip over.'),
        observe: L('Соседние плитки обязаны продолжать линии друг друга, это и запрещает повтор. Широких ромбов больше, чем узких, в золотое число раз. Воздушные змеи и дротики складываются в таких же змеев покрупнее, и так без конца.', 'Neighbouring tiles must continue each other’s lines, and that is what forbids repetition. Wide rhombs outnumber narrow ones by the golden ratio. Kites and darts build larger kites and darts, and so on without end.'),
        math: L('Вершина: x = Σ nⱼ·eⱼ, n ∈ Z⁵\neⱼ: пять сторон под углом 72°\nвторая тень: x⊥ = Σ nⱼ·e₂ⱼ\nВершина есть на стене, если x⊥\nпопала в пятиугольное окно\nширокие : узкие = φ = 1.618…', 'Vertex: x = Σ nⱼ·eⱼ, n ∈ Z⁵\neⱼ: five directions 72° apart\nsecond shadow: x⊥ = Σ nⱼ·e₂ⱼ\nA vertex is on the wall if x⊥\nfalls into a pentagonal window\nwide : narrow = φ = 1.618…'),
        limits: L('Мозаика строится заново для видимого куска и точна. Плитка «призрак» показана участком примерно из 30 тысяч штук, дальше края увести нельзя. Цвета придуманы, хотя похожие узоры складывали в Исфахане уже в 1453 году.', 'The mosaic is rebuilt for the visible piece and is exact. The spectre is shown as a patch of about 30 thousand tiles, you cannot leave it. Colours are invented, though similar patterns were laid in Isfahan as early as 1453.'),
      },
      params: {
        tile: { type: 'enum', label: L('Плитки', 'Tiles'), default: 'rhomb', options: [{ value: 'rhomb', label: L('ромбы', 'rhombs') }, { value: 'kite', label: L('змеи', 'kites') }, { value: 'spectre', label: L('призрак', 'spectre') }] },
        zoom: { type: 'number', label: L('Масштаб', 'Scale'), min: 0.45, max: 4, default: 1, log: true, digits: 2 },
        motion: { type: 'number', label: L('Движение', 'Motion'), min: -1, max: 1, default: 0.22, digits: 2 },
        curves: { type: 'bool', label: L('Линии правил', 'Rule lines'), default: true },
        paint: { type: 'enum', label: L('Раскраска', 'Colours'), default: 'kind', options: [{ value: 'kind', label: L('по форме', 'by shape') }, { value: 'turn', label: L('по повороту', 'by direction') }, { value: 'level', label: L('по слою', 'by layer') }] },
        up: { type: 'number', label: L('Предки', 'Ancestors'), min: 0, max: 5, default: 0, step: 1, digits: 0 },
        centre: { type: 'action', label: L('В центр', 'To the centre') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), y0 = MID - SPRING, arch = (w: number, lo: number, n = 26): [number, number][] => { const o: [number, number][] = [[-w, lo], [w, lo], [w, MID]], r = w + W * 0.5, top = Math.acos((W * 0.5) / r); for (let i = 1; i <= n; i++) { const a = (i / n) * top; o.push([-W * 0.5 + r * Math.cos(a), MID + r * Math.sin(a)]); } for (let i = n - 1; i >= 0; i--) { const a = (i / n) * top; o.push([W * 0.5 - r * Math.cos(a), MID + r * Math.sin(a)]); } return o; };
    k.extrude('walnut', arch(W + 0.16, 0.06), 0.14, [0, 0, -0.16], { bevel: 0.012, holes: [arch(W + 0.01, y0 - 0.01).reverse()] }); k.extrude('walnutGloss', arch(W + 0.11, y0 - 0.1), 0.035, [0, 0, -0.03], { bevel: 0.01, holes: [arch(W + 0.03, y0 - 0.03).reverse()] }); k.extrude('steelDark', arch(W + 0.03, y0 - 0.03), 0.02, [0, 0, -0.12], { bevel: 0 }); k.tube('brass', arch(W + 0.018, y0 - 0.018).map(([x, y]) => [x, y, 0.004] as V3), 0.011, { closed: true, sides: 10 }); k.tube('brass', arch(W + 0.118, y0 - 0.105).map(([x, y]) => [x, y, 0.002] as V3), 0.005, { closed: true, sides: 8 });
    k.block('marbleBlack', 2 * W + 0.62, 0.1, 0.5, [0, 0, -0.06], { bevel: 0.014 }); k.block('walnut', 2 * W + 0.42, 0.44, 0.3, [0, 0.1, -0.06], { bevel: 0.01 }); k.box('brass', 2 * W + 0.4, 0.008, 0.008, [0, 0.5, 0.092], { bevel: 0.001 }); k.label(L('ДВЕ ФОРМЫ · ПЯТЬ НАПРАВЛЕНИЙ · НИ ОДНОГО ПОВТОРА', 'TWO SHAPES · FIVE DIRECTIONS · NO REPETITION'), [0, 0.34, 0.0925], 0.05, { font: 'serif', weight: 700, color: '#d9b56a' }); k.collider('box', [0, 1.6, -0.06], [2 * W + 0.4, 3.2, 0.4]); for (const s of [-1, 1]) { k.lathe('brass', [[0.07, 0.1], [0.07, 0.12], [0.045, 0.16], [0.04, 0.2], [0.045, MID - 0.06], [0.07, MID - 0.02], [0.075, MID + 0.02], [0, MID + 0.05]], [s * (W + 0.22), 0, 0.03], { seg: 28 }); k.sphere('brass', 0.045, [s * (W + 0.22), MID + 0.09, 0.03]); }
    // the window into five dimensions on its own stand
    k.lathe('brass', [[0.15, 0], [0.15, 0.014], [0.09, 0.035], [0.03, 0.09], [0.02, 0.2], [0.02, 0.5], [0.03, 0.54], [0.018, 0.58], [0.018, 0.7]], [0, 0, 0.5], { seg: 44 }); k.collider('cylinder', [0, 0.4, 0.5], [0.16, 0.8, 0]); screenCase(k, WIN * 1.5, WIN, AT, [TILT, 0, 0], { mat: 'walnut', depth: 0.04 }); this.addKit(k);
    this.screen = new Screen(WIN * 1.5, WIN, 1500, 20); this.screen.mesh.position.set(...AT); this.screen.mesh.rotation.x = TILT; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // the mosaic
    this.wall.position.set(0, MID, -0.075); this.root.add(this.wall); const g = new THREE.BufferGeometry(), dyn = (n: number) => new THREE.BufferAttribute(new Float32Array(MAXV * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', (this.pos = dyn(3))); g.setAttribute('loc', (this.loc = dyn(2))); g.setAttribute('inf', (this.inf = dyn(4))); g.setIndex((this.index = new THREE.BufferAttribute(new Uint32Array(MAXV * 1.6), 1).setUsage(THREE.DynamicDrawUsage))); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, this.mosaic()); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.wall.add(this.mesh); this.lines = new Lines(5000, { width: 0.011, additive: false, minPx: 1.3 }); this.lines.mesh.position.z = 0.003; this.wall.add(this.lines.mesh); const hit = new THREE.Object3D(); this.wall.add(hit);
    const ray = new THREE.Ray(), inv = new THREE.Matrix4(), p = new THREE.Vector3(), plane = (o: THREE.Object3D, r: THREE.Ray): P2 | null => { ray.copy(r).applyMatrix4(inv.copy(o.matrixWorld).invert()); const s = -ray.origin.z / ray.direction.z; if (!(s > 0)) return null; p.copy(ray.direction).multiplyScalar(s).add(ray.origin); return [p.x, p.y]; };
    this.touch({ object: hit, box: new THREE.Box3(new THREE.Vector3(-W, -SPRING, -0.02), new THREE.Vector3(W, APEX * 0.9, 0.02)), cursor: 'grab', hint: L('Тянуть мозаику, колесо меняет масштаб', 'Drag the mosaic, wheel to scale'), reach: 4.5, onPress: (i) => { this.grab = plane(this.wall, i.ray); }, onDrag: (i) => { const q = plane(this.wall, i.ray); if (q && this.grab) { const m = this.scale(); this.c = [this.c[0] - (q[0] - this.grab[0]) / m, this.c[1] - (q[1] - this.grab[1]) / m]; this.dirty = true; } this.grab = q; }, onRelease: () => { this.grab = null; }, onWheel: (s) => { if (this.params.str('tile') === 'kite') { this.depth += s * 0.12; this.dirty = true; } else this.params.set('zoom', this.num('zoom') * 1.07 ** s); } });
    let last: P2 | null = null; this.touch({ object: this.screen.mesh, box: new THREE.Box3(new THREE.Vector3(-WIN * 0.75, -WIN / 2, -0.01), new THREE.Vector3(WIN * 0.75, WIN / 2, 0.02)), cursor: 'grab', hint: L('Сдвинуть разрез в пяти измерениях', 'Slide the slice in five dimensions'), reach: 3, onPress: (i) => { last = plane(this.screen.mesh, i.ray); }, onDrag: (i) => { const q = plane(this.screen.mesh, i.ray); if (q && last && this.params.str('tile') === 'rhomb') { const f = i.fine ? 0.3 : 2.2; this.shift = [this.shift[0] + (q[0] - last[0]) * f, this.shift[1] + (q[1] - last[1]) * f]; this.dirty = true; } last = q; } });
  }

  private mosaic(): THREE.MeshPhysicalNodeMaterial {
    const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.25, clearcoatRoughness: 0.35 }), q = varying(attribute('loc', 'vec2')), I = varying(attribute('inf', 'vec4')), P = positionLocal.xy, spec = uniformArray(SPECTRE.map((p) => new THREE.Vector2(...p)), 'vec2'), G = 1 / PHI;
    const seg = (a: N, b: N, c: N) => { const e = b.sub(a), w = c.sub(a); return length(w.sub(e.mul(dot(w, e).div(dot(e, e)).clamp(0, 1)))); }, col = (h: number) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
    const out = Fn(() => {
      const px = length(fwidth(q)).mul(0.75).toVar(), kind = floor(I.x.add(0.5)).toVar(), rim = float(0).toVar(), l1 = float(9).toVar(), l2 = float(9).toVar(), dir = I.y, lay = I.z;
      TSL.If(this.mode.equal(0), () => { // rhombs: loc = distances along both edges from the marked corner
        const ca = select(kind.equal(1), float(Math.cos(0.4 * Math.PI)), float(Math.cos(0.8 * Math.PI))), sa = select(kind.equal(1), float(Math.sin(0.4 * Math.PI)), float(Math.sin(0.8 * Math.PI))), far = (s: N, u: N) => s.mul(s).add(u.mul(u)).add(s.mul(u).mul(ca).mul(2)).max(0).sqrt();
        rim.assign(min(min(q.x, q.x.oneMinus()), min(q.y, q.y.oneMinus())).mul(sa)); l1.assign(abs(far(q.x, q.y).sub(0.25))); l2.assign(abs(far(q.x.oneMinus(), q.y.oneMinus()).sub(select(kind.equal(1), float(0.75), float(0.25)))));
      }).ElseIf(this.mode.equal(1), () => { // half kites: b at the origin, c on the x axis, long edge 1
        const c = vec2(select(kind.equal(1), float(G), float(1)), 0), a = select(kind.equal(1), vec2(Math.cos((108 * Math.PI) / 180) * G, Math.sin((108 * Math.PI) / 180) * G), vec2(Math.cos(Math.PI / 5), Math.sin(Math.PI / 5)));
        rim.assign(min(seg(vec2(0), a, q), seg(c, a, q))); l1.assign(abs(length(q).sub(select(kind.equal(1), float(G - G * G), float(G))))); l2.assign(abs(length(q.sub(c)).sub(G * G)));
      }).Else(() => { rim.assign(9); Loop({ start: int(0), end: int(14), type: 'int', condition: '<' }, ({ i }: { i: N }) => { rim.assign(min(rim, seg(spec.element(i), spec.element(i.add(1).mod(int(14))), q))); }); rim.mulAssign(0.5); px.mulAssign(0.5); });
      const n = fract(sin(dot(vec2(dir, lay), vec2(12.9, 78.2))).mul(437.5)), byKind = select(this.mode.equal(0), select(kind.equal(1), col(0x123f78), col(0x9a5a12)), select(this.mode.equal(1), select(kind.equal(1), col(0x8a2c14), col(0x0f4d5c)), select(kind.equal(1), col(0xa8321a), mix(col(0x0e3c66), col(0x1b6a66), n))));
      const h = dir.mul(this.mode.equal(0).select(float(0.1), float(1 / 12))), wheel = mix(mix(col(0x10355f), col(0x14584c), smoothstep(0, 0.33, h)), mix(col(0x8a5312), col(0x7a1f16), smoothstep(0.66, 1, h)), smoothstep(0.3, 0.7, h)), byLay = mix(mix(col(0x0e2f5c), col(0x176058), smoothstep(0.5, 1.5, lay)), mix(col(0xa87420), col(0x8c2a18), smoothstep(2.5, 3.5, lay)), smoothstep(1.5, 2.5, lay));
      const base = select(this.paint.equal(0), byKind, select(this.paint.equal(1), wheel, byLay)).toVar(); base.mulAssign(n.mul(0.22).add(0.86)); base.mulAssign(smoothstep(0, 0.16, rim).mul(0.35).add(0.65));
      const line = (d: N, w: number) => smoothstep(float(w).add(px), float(w).sub(px), d), gold = line(rim, 0.02).toVar(), cream = line(l1, 0.032).mul(this.curves), red = line(l2, 0.032).mul(this.curves);
      const c1 = mix(base, col(0xcdbb90), cream), c2 = mix(c1, col(0xc07a20), red), lod = smoothstep(0.12, 0.4, px); gold.mulAssign(lod.mul(0.7).oneMinus()); return vec4(mix(c2, col(0xd9a84e), gold), gold);
    })().toVar();
    m.colorNode = out.rgb; m.metalnessNode = out.a.mul(0.95); m.roughnessNode = mix(float(0.36), float(0.3), out.a); m.emissiveNode = out.rgb.mul(0.1).mul(GLOW);
    const x = abs(P.x), inArch = select(P.y.lessThan(0), x.lessThan(W).and(P.y.greaterThan(-SPRING)), length(vec2(x.add(W * 0.5), P.y)).lessThan(W * 1.5)); m.maskNode = inArch; void max; void mod; return m;
  }
  /** Metres per unit of the tiling. */
  private scale(): number { const z = this.num('zoom') * EDGE, m = this.params.str('tile'); return m === 'rhomb' ? z : m === 'kite' ? z * 1.35 * PHI ** this.depth : z * 0.62; }
  private rebuild(): void {
    this.dirty = false; const mode = this.params.str('tile'), M = this.scale(), P = this.pos.array as Float32Array, Q = this.loc.array as Float32Array, I = this.inf.array as Float32Array, X = this.index.array as Uint32Array, view = Math.hypot(W, (APEX + SPRING) / 2) + 0.03, oy = (APEX - SPRING) / 2, mid: P2 = [this.c[0], this.c[1] + oy / M], R = view / M; let v = 0, x = 0; this.count = [0, 0]; this.lines.begin(); this.mode.value = mode === 'rhomb' ? 0 : mode === 'kite' ? 1 : 2; this.paint.value = ['kind', 'turn', 'level'].indexOf(this.params.str('paint')); this.curves.value = this.params.bool('curves') ? 1 : 0;
    const put = (p: P2, a: number, b: number, k: number, d: number, l: number) => { P[v * 3] = (p[0] - this.c[0]) * M; P[v * 3 + 1] = (p[1] - this.c[1]) * M; P[v * 3 + 2] = 0; Q[v * 2] = a; Q[v * 2 + 1] = b; I[v * 4] = k; I[v * 4 + 1] = d; I[v * 4 + 2] = l; return v++; };
    if (mode === 'rhomb') {
      const now = new Set<string>(), T = rhombs(offsets(this.shift), mid, R), seen = new Map<string, boolean>(); this.dots = [];
      for (const q of T) { if (v + 4 > MAXV) break; const d = (Math.round((Math.atan2(q.p[2][1] - q.p[0][1], q.p[2][0] - q.p[0][0]) / Math.PI) * 5 + 10) % 10 + 10) % 10, b = v; put(q.p[0], 0, 0, q.fat, d, q.k[0]); put(q.p[1], 1, 0, q.fat, d, q.k[1]); put(q.p[2], 1, 1, q.fat, d, q.k[2]); put(q.p[3], 0, 1, q.fat, d, q.k[3]); const ccw = (q.p[1][0] - q.p[0][0]) * (q.p[3][1] - q.p[0][1]) > (q.p[1][1] - q.p[0][1]) * (q.p[3][0] - q.p[0][0]); X.set(ccw ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2], x); x += 6; this.count[q.fat]++; const key = q.n.join(); if (!seen.has(key)) { seen.set(key, true); if (this.dots.length < 900) this.dots.push({ p: perp5(q.n), k: q.k[0] }); } const id = `${key}/${d}`; now.add(id); if (!this.before.has(id)) this.flips++; }
      this.before = now;
    } else if (mode === 'kite') {
      const lev = Math.round(Math.log((EDGE * 1.35 * this.num('zoom')) / M) / Math.log(PHI)), S = PHI ** lev, up = this.num('up'), { tiles, parents } = kites(lev, mid, R, up), A = [[Math.cos(Math.PI / 5), Math.sin(Math.PI / 5)], [Math.cos(0.6 * Math.PI) / PHI, Math.sin(0.6 * Math.PI) / PHI]]; void S;
      for (const q of tiles) { if (v + 3 > MAXV) break; const b = v, d = (((Math.atan2(q.c[1] - q.b[1], q.c[0] - q.b[0]) / Math.PI) * 6 + 12) % 12), l = (Math.abs(Math.round(d * 1.7)) % 4) + 1; put(q.a, A[q.kind][0], A[q.kind][1], q.kind, d, l); put(q.b, 0, 0, q.kind, d, l); put(q.c, q.kind ? 1 / PHI : 1, 0, q.kind, d, l); const flip = (q.b[0] - q.a[0]) * (q.c[1] - q.a[1]) - (q.b[1] - q.a[1]) * (q.c[0] - q.a[0]) < 0; X.set(flip ? [b, b + 2, b + 1] : [b, b + 1, b + 2], x); x += 3; this.count[q.kind ? 0 : 1] += 0.5; }
      this.lines.color(0xf0cf86); const to = (p: P2): [number, number] => [(p[0] - this.c[0]) * M, (p[1] - this.c[1]) * M], inside = (p: [number, number]) => p[1] > -SPRING && Math.abs(p[0]) < W && (p[1] < 0 || Math.hypot(Math.abs(p[0]) + W * 0.5, p[1]) < W * 1.5); for (const q of parents) for (const [a, b] of [[q.a, q.b], [q.c, q.a]]) { const p = to(a), r = to(b), n = 10; for (let i = 0; i < n; i++) { const u: [number, number] = [p[0] + ((r[0] - p[0]) * i) / n, p[1] + ((r[1] - p[1]) * i) / n], w: [number, number] = [p[0] + ((r[0] - p[0]) * (i + 1)) / n, p[1] + ((r[1] - p[1]) * (i + 1)) / n]; if (inside(u) && inside(w)) this.lines.move(u[0], u[1], 0).to(w[0], w[1], 0); } }
    } else {
      const h = HOME, e = Math.hypot(this.c[0], this.c[1]); if (e > 105) this.c = [(this.c[0] * 105) / e, (this.c[1] * 105) / e]; const o: P2 = [mid[0] + h[0], mid[1] + h[1]];
      for (const q of spectres(5, o, R)) { if (v + 14 > MAXV) break; const b = v, d = (((Math.atan2(q.t[3], q.t[0]) / Math.PI) * 6 + 12.01) % 12), l = (Math.floor(d) % 4) + 1; for (const p of SPECTRE) { const w = applyT(q.t, p); put([w[0] - h[0], w[1] - h[1]], p[0], p[1], q.odd ? 1 : 0, d, l); } const mir = q.t[0] * q.t[4] - q.t[1] * q.t[3] < 0; for (const f of this.tri) { X[x++] = b + f[0]; X[x++] = b + f[mir ? 2 : 1]; X[x++] = b + f[mir ? 1 : 2]; } this.count[q.odd ? 0 : 1]++; }
    }
    this.lines.end(); const n = this.mesh.geometry; if (!n.attributes.normal) { const a = new Float32Array(MAXV * 3); for (let i = 2; i < a.length; i += 3) a[i] = 1; n.setAttribute('normal', new THREE.BufferAttribute(a, 3)); } n.setDrawRange(0, x); for (const [a, k] of [[this.pos, v], [this.loc, v], [this.inf, v], [this.index, x]] as [THREE.BufferAttribute, number][]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, k) * a.itemSize); a.needsUpdate = true; }
  }
  private middle(): void { this.depth = 0; this.c = this.params.str('tile') === 'rhomb' ? [3.2, 1.4] : [0, 0]; this.dirty = true; }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'tile') this.middle(); this.dirty = true; }
  protected onAction(): void { this.middle(); if (this.params.str('tile') === 'rhomb') { this.c = [0, 0]; this.shift = [0, 0]; } }
  protected onReset(): void { this.shift = [0.06, -0.04]; this.middle(); }
  protected getState(): unknown { return { c: this.c.map((x) => +x.toFixed(4)), s: this.shift.map((x) => +x.toFixed(4)), d: +this.depth.toFixed(3) }; }
  protected setState(s: any): void { if ([...(s?.c ?? []), ...(s?.s ?? []), s?.d].every(Number.isFinite) && s.c.length === 2 && s.s.length === 2) { this.c = s.c; this.shift = s.s; this.depth = s.d; this.dirty = true; } }
  protected tick(dt: number, info: FrameInfo): void {
    const v = this.num('motion'), mode = this.params.str('tile'); if (!v || this.grab || info.distance > 14) return; this.wait += dt;
    if (mode === 'rhomb') { if (this.wait < 0.04) return; const a = this.time * 0.11; this.shift = [this.shift[0] + Math.cos(a) * v * this.wait * 0.06, this.shift[1] + Math.sin(a * 1.618) * v * this.wait * 0.06]; }
    else if (mode === 'kite') this.depth += v * this.wait * 1.1; else this.c = [this.c[0] + v * this.wait * 1.2, this.c[1] + v * this.wait * 0.5 * Math.sin(this.time * 0.1)]; this.wait = 0; this.dirty = true;
    const z = PHI ** STEP; if (mode === 'kite') { while (this.depth > 8 + STEP) { this.depth -= STEP; this.c = [this.c[0] * z, this.c[1] * z]; } while (this.depth < -STEP) { this.depth += STEP; this.c = [this.c[0] / z, this.c[1] / z]; } }
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty && info.distance < 16) { this.flips = 0; this.rebuild(); if (this.flips > 0 && this.flips < 12 && this.params.str('tile') === 'rhomb' && info.distance < 5 && Math.random() < 0.5) this.ctx.audio.blip(this.wall.getWorldPosition(new THREE.Vector3()), { freq: 2400 + Math.random() * 900, dur: 0.025, gain: 0.05, noise: true, q: 5 }); }
    this.screen.draw(dt, (g, w, h) => {
      const mode = this.params.str('tile'), [a, b] = this.count, X = w * 0.35, u = h * 0.19;
      if (mode === 'rhomb') {
        const cols = [INK.blue, INK.teal, INK.amber, INK.red], o = this.shift; write(g, t(L('второе изображение решётки', 'the other shadow')), w * 0.03, h * 0.07, h * 0.062, INK.text);
        for (let k = 1; k < 5; k++) { const r = (k === 1 || k === 4 ? 1 : PHI) * u, f = k % 2 ? 1 : -1; g.strokeStyle = cols[k - 1]; g.globalAlpha = 0.6; g.lineWidth = h * 0.006; g.beginPath(); for (let i = 0; i <= 5; i++) { const q = ((i * 72 + (k < 3 ? 0 : 180)) * Math.PI) / 180; g.lineTo(X + r * Math.cos(q), h * 0.54 - r * Math.sin(q)); } g.stroke(); void f; } g.globalAlpha = 1;
        const G = offsets(o), z: P2 = [0, 0]; G.forEach((x, j) => { z[0] += x * Math.cos((4 * Math.PI * j) / 5); z[1] += x * Math.sin((4 * Math.PI * j) / 5); }); for (const d of this.dots) { g.fillStyle = cols[d.k - 1] ?? INK.white; g.fillRect(X + (d.p[0] - z[0]) * u - h * 0.005, h * 0.54 - (d.p[1] - z[1]) * u - h * 0.005, h * 0.011, h * 0.011); }
        write(g, t(L('широкие : узкие', 'wide : narrow')), w * 0.97, h * 0.3, h * 0.068, INK.text, { align: 'right' });
      } else if (mode === 'kite') { const s = (x: number, y: number, pts: P2[], c: string) => { g.fillStyle = c; g.beginPath(); for (const p of pts) g.lineTo(x + p[0] * h * 0.42, y - p[1] * h * 0.42); g.closePath(); g.fill(); }, A: P2 = [Math.cos(Math.PI / 5), Math.sin(Math.PI / 5)], D: P2 = [Math.cos(0.6 * Math.PI) / PHI, Math.sin(0.6 * Math.PI) / PHI]; s(w * 0.06, h * 0.36, [[0, 0], A, [1, 0], [A[0], -A[1]]], '#1f7f90'); s(w * 0.22, h * 0.74, [[0, 0], D, [1 / PHI, 0], [D[0], -D[1]]], '#c2502c'); write(g, t(L('змеи : дротики', 'kites : darts')), w * 0.97, h * 0.3, h * 0.068, INK.text, { align: 'right' }); }
      else { g.fillStyle = '#1b6a86'; g.beginPath(); for (const p of SPECTRE) g.lineTo(w * 0.17 + p[0] * h * 0.13, h * 0.66 - p[1] * h * 0.13); g.closePath(); g.fill(); write(g, t(L('одна плитка', 'a single tile')), w * 0.97, h * 0.3, h * 0.068, INK.text, { align: 'right' }); }
      if (mode !== 'spectre') { write(g, b ? (mode === 'rhomb' ? b / Math.max(1, a) : b / Math.max(1, a)).toFixed(3) : '…', w * 0.97, h * 0.5, h * 0.19, INK.amber, { align: 'right', weight: 700 }); write(g, 'φ = 1.618…', w * 0.97, h * 0.68, h * 0.08, INK.teal, { align: 'right' }); write(g, `${Math.round(b)} : ${Math.round(a)}`, w * 0.97, h * 0.84, h * 0.07, INK.text, { align: 'right' }); } else { write(g, String(a + b), w * 0.97, h * 0.5, h * 0.19, INK.amber, { align: 'right', weight: 700 }); write(g, t(L(`повёрнутых на 30°: ${((a / Math.max(1, a + b)) * 100).toFixed(0)} %`, `turned by 30°: ${((a / Math.max(1, a + b)) * 100).toFixed(0)} %`)), w * 0.97, h * 0.84, h * 0.07, INK.text, { align: 'right' }); }
    }, info.distance < 5);
  }
  protected onDispose(): void { this.lines.dispose(); }
}
