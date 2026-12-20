import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { orthonormalize4, rng, rotatePlane } from '../../science/math4';
import { View4 } from '../../visual/figure4';
import { Balls, Lines } from '../../visual/lines';
import { GLOW } from '../../rendering/adapt';

const { attribute, uniform, vec4, sin, cos, acos, atan, normalize, cross, select, abs, vec3, varying, transformNormalToView, positionLocal, smoothstep, float, mix } = TSL;
const MAX = 120, C = new THREE.Vector3(0, 2.75, 0), GP = new THREE.Vector3(0, 1.2, 2.0), GR = 0.2, TAU = Math.PI * 2;
/** Every point of a small globe owns a circle in the 3-sphere; any two circles are linked. */
export class Hopf extends Experiment {
  private view4 = new View4(); private thick = uniform(0.021); private glowU = uniform(0.26); private base!: THREE.InstancedBufferAttribute; private tint!: THREE.InstancedBufferAttribute; private tubes!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshPhysicalNodeMaterial>; private balls!: Balls; private path!: Lines; private globe = new THREE.Group(); private body = new THREE.Group();
  private at = new Float32Array(MAX * 3); private to = new Float32Array(MAX * 3); private count = 0; private turn = new THREE.Quaternion(); private spin = new THREE.Vector2(); private clock = 0; private sig = '';
  constructor() {
    super({
      id: 'hopf', wing: 'fourd', title: L('Расслоение Хопфа', 'The Hopf fibration'), category: 'exact', size: { w: 4.6, d: 4.9, h: 5.2 }, console: { x: 1.1, z: 2.35, rot: -0.35 }, view: { x: -0.35, z: 4.7, look: 2.1 }, spot: 0.5,
      card: {
        summary: L('Гиперсфера целиком сложена из колец, и каждому кольцу отвечает одна точка обычного глобуса. Любые два кольца сцеплены, как звенья цепи.', 'The hypersphere is made entirely of rings, and every ring belongs to one point of an ordinary globe. Any two rings are linked like the links of a chain.'),
        change: L('Крутите стеклянный глобус рукой: точки на нём ведут за собой кольца. Выберите рисунок из точек, широту, число колец, поворот в 4D.', 'Turn the glass globe by hand: its points carry the rings along. Choose a pattern of points, a latitude, the number of rings, a turn in 4D.'),
        observe: L('Точки одной параллели дают кольца, которые вместе ткут тор. Чем ближе параллель к полюсу, тем тоньше тор, а сам полюс даёт ось, прямую через всю картину. Оставьте два кольца и попробуйте их мысленно расцепить.', 'Points of one parallel give rings that weave a torus together. The closer to the pole, the thinner the torus, and the pole itself gives the axis, a straight line through the whole picture. Leave two rings and try to unlink them in your mind.'),
        math: L('S³ = {(z₁, z₂) ∈ C² : |z₁|² + |z₂|² = 1}\nh(z₁, z₂) = (2z₁z̄₂, |z₁|² − |z₂|²) ∈ S²\nh(e^it z₁, e^it z₂) = h(z₁, z₂)\nСлой h⁻¹(точка) = окружность\nЧисло зацепления двух слоёв = 1\nТак же устроен спин ½: точка это направление,\nкольцо это фаза', 'S³ = {(z₁, z₂) ∈ C² : |z₁|² + |z₂|² = 1}\nh(z₁, z₂) = (2z₁z̄₂, |z₁|² − |z₂|²) ∈ S²\nh(e^it z₁, e^it z₂) = h(z₁, z₂)\nFibre h⁻¹(point) = a circle\nLinking number of two fibres = 1\nSpin ½ works the same way: the point is a\ndirection, the ring is the phase'),
        limits: L('Кольца показаны стереографической проекцией, поэтому видны настоящими окружностями, но разного размера. На самой гиперсфере они одинаковы. Далёкие части растворяются.', 'The rings are shown in stereographic projection, so you see true circles, but of different size. On the hypersphere itself they are all equal. Distant parts dissolve.'),
      },
      params: {
        pattern: { type: 'enum', label: L('Точки', 'Points'), default: 'parallels', options: [{ value: 'parallels', label: L('параллели', 'parallels') }, { value: 'circle', label: L('параллель', 'one parallel') }, { value: 'great', label: L('меридиан', 'meridian') }, { value: 'spiral', label: L('спираль', 'spiral') }, { value: 'spots', label: L('три пятна', 'three spots') }, { value: 'pair', label: L('две точки', 'two points') }] },
        lat: { type: 'number', label: L('Широта', 'Latitude'), min: -80, max: 80, default: 15, unit: '°', digits: 0 },
        count: { type: 'number', label: L('Колец', 'Rings'), min: 2, max: MAX, default: 72, step: 1, digits: 0 },
        turn: { type: 'number', label: L('Поворот 4D', '4D turn'), min: -1, max: 1, default: 0.15, digits: 2 },
        roll: { type: 'number', label: L('Ход глобуса', 'Globe drift'), min: -1, max: 1, default: 0.25, digits: 2 },
        thick: { type: 'number', label: L('Толщина', 'Thickness'), min: 0.3, max: 2.5, default: 1, digits: 2 },
        align: { type: 'action', label: L('Выпрямить', 'Align') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), G = GP; k.plinth(1.25, 0.16, [0, 0, 0], { body: 'marbleBlack', top: 'marbleWhite' }); k.torus('brass', 1.08, 0.014, [0, 0.172, 0], { seg: 120 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.lathe('brassDark', [[0.045, 0.16], [0.045, 0.175], [0.02, 0.19], [0, 0.2]], [Math.cos(a) * 0.94, 0, Math.sin(a) * 0.94], { seg: 18 }); }
    k.lathe('walnutGloss', [[0, 0], [0.24, 0], [0.25, 0.03], [0.2, 0.06], [0.09, 0.11], [0.06, 0.2], [0.075, 0.5], [0.055, 0.74], [0.09, 0.8], [0.13, 0.82], [0.13, 0.84]], [G.x, 0, G.z], { seg: 40 }); k.lathe('brass', [[0.134, 0.838], [0.134, 0.85], [0.05, 0.87], [0.024, 0.9], [0.02, 0.955], [0, 0.955]], [G.x, 0, G.z], { seg: 36 }); k.collider('cylinder', [G.x, 0.5, G.z], [0.22, 1, 0.22]);
    k.torus('brass', GR + 0.035, 0.008, [G.x, G.y, G.z], { r: [Math.PI / 2, 0, 0], seg: 72 }); k.torus('brass', GR + 0.05, 0.007, [G.x, G.y, G.z], { seg: 72 }); for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU, r = GR + 0.05; k.rod('brassDark', [G.x + Math.cos(a) * r, G.y + 0.006, G.z + Math.sin(a) * r], [G.x + Math.cos(a) * (r + (i % 3 ? 0.008 : 0.014)), G.y + 0.006, G.z + Math.sin(a) * (r + (i % 3 ? 0.008 : 0.014))], 0.0016, 5); } k.rod('brass', [G.x, 0.95, G.z], [G.x, G.y - GR - 0.035, G.z], 0.01); this.addKit(k);
    const V = this.view4; V.scale.value = 1.3; V.eye.value = 1.12; V.limit.value = 2.6;
    const seg = 88, sides = 7, pos: number[] = [], idx: number[] = [], g = new THREE.InstancedBufferGeometry(); for (let j = 0; j <= seg; j++) for (let i = 0; i < sides; i++) pos.push(Math.cos((i / sides) * TAU), Math.sin((i / sides) * TAU), j / seg); for (let j = 0; j < seg; j++) for (let i = 0; i < sides; i++) { const p = j * sides + i, q = j * sides + ((i + 1) % sides); idx.push(p, q, p + sides, q, q + sides, p + sides); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); this.base = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('hB', this.base); g.setAttribute('hC', this.tint); g.instanceCount = 0;
    const b = normalize(attribute('hB', 'vec3')).toVar(), th = acos(b.z.clamp(-1, 1)).mul(0.5), ph = atan(b.y, b.x.add(1e-6)), c = cos(th), s = sin(th), at = (u: N): N => { const t = u.mul(TAU); return V.project(vec4(cos(t.add(ph)).mul(c), sin(t.add(ph)).mul(c), cos(t).mul(s), sin(t).mul(s))); }, u = positionLocal.z, p = at(u).toVar(), q = at(u.add(0.004)).toVar();
    const tan = normalize(q.xyz.sub(p.xyz).add(vec3(1e-7, 0, 0))).toVar(), ref = select(abs(tan.y).lessThan(0.85), vec3(0, 1, 0), vec3(1, 0, 0)), n1 = normalize(cross(tan, ref)), n2 = cross(tan, n1), nrm = n1.mul(positionLocal.x).add(n2.mul(positionLocal.y)).toVar();
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.2, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.1 }), col = varying(attribute('hC', 'vec3')), w = varying(p.w); m.positionNode = p.xyz.mul(V.scale).add(nrm.mul(this.thick.mul(V.magnify(p.w).pow(0.55)).mul(smoothstep(2.6, 1.9, p.xyz.length())))).xzy; m.normalNode = normalize(varying(transformNormalToView(nrm.xzy))); m.side = THREE.DoubleSide;
    m.colorNode = col.mul(0.7); m.emissiveNode = col.pow(1.5).mul(this.glowU).mul(GLOW).mul(mix(float(0.5), float(1.3), smoothstep(-0.8, 0.9, w))); this.tubes = new THREE.Mesh(g, m); this.tubes.frustumCulled = false; this.tubes.castShadow = true; this.body.position.copy(C); this.root.add(this.body); this.add(this.tubes, this.body);
    this.globe.position.copy(GP); this.root.add(this.globe); this.balls = new Balls(MAX, { rough: 0.2, emissive: 0.55, detail: 12 }); this.add(this.balls.mesh, this.globe); this.path = new Lines(260, { width: 0.002, minPx: 1.2, bright: 0.35 }); this.add(this.path.mesh, this.globe); this.path.begin(); this.path.color(0x9ab8d8); for (const la of [-60, -30, 0, 30, 60]) this.path.poly(Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * TAU, y = Math.sin((la * Math.PI) / 180), r = Math.cos((la * Math.PI) / 180); return [r * Math.cos(a) * GR, y * GR, r * Math.sin(a) * GR]; })); this.path.end();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(GR * 0.985, 48, 32), this.ctx.lib.get('glass')); glass.renderOrder = 8; this.add(glass, this.globe); this.glow(0x8fb8ff, 3, 6, [0, 2.4, 1.2]); this.glow(0xffb060, 2.4, 5, [0.2, 1, -0.6]);
    const o = new THREE.Object3D(); o.position.copy(GP); this.root.add(o); this.touch({ object: o, radius: 0.27, cursor: 'grab', hint: L('Крутить глобус', 'Turn the globe'), onDrag: (i) => { this.spin.set(i.dx * 0.01, i.dy * 0.01); this.rotate(this.spin.x, this.spin.y); }, onWheel: (s) => this.params.set('lat', THREE.MathUtils.clamp(this.num('lat') + s * 4, -80, 80)) });
    const h = new THREE.Object3D(); h.position.copy(C); this.root.add(h); this.touch({ object: h, radius: 1.4, cursor: 'grab', hint: L('Толкнуть в 4D', 'Push in 4D'), reach: 5, onDrag: (i) => { rotatePlane(V.matrix, 0, 3, i.dx * 0.004); rotatePlane(V.matrix, 2, 3, i.dy * 0.004); } });
    this.aim(); this.at.set(this.to); this.upload();
  }
  private rotate(x: number, y: number): void { this.turn.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(y, x, 0))).normalize(); }
  /** Where the points of the chosen pattern should be (z = polar axis). */
  private aim(): void {
    const n = Math.round(this.num('count')), kind = this.params.str('pattern'), la = (this.num('lat') * Math.PI) / 180, put = (i: number, lat: number, lon: number) => { this.to[i * 3] = Math.cos(lat) * Math.cos(lon); this.to[i * 3 + 1] = Math.cos(lat) * Math.sin(lon); this.to[i * 3 + 2] = Math.sin(lat); }; this.count = kind === 'pair' ? 2 : n;
    if (kind === 'parallels') { const rows = [la - 0.95, la - 0.4, la + 0.1, la + 0.62].map((x) => THREE.MathUtils.clamp(x, -1.45, 1.45)), per = rows.map((r) => 0.35 + Math.cos(r)), S = per.reduce((a, b) => a + b, 0); let i = 0; rows.forEach((r, k) => { const c = k === 3 ? n - i : Math.round((n * per[k]) / S); for (let j = 0; j < c && i < n; j++) put(i++, r, (j / c) * TAU + k * 0.5); }); }
    if (kind === 'circle') for (let i = 0; i < n; i++) put(i, la, (i / n) * TAU); if (kind === 'great') for (let i = 0; i < n; i++) { const a = (i / n) * TAU; this.to.set([Math.cos(a) * Math.cos(la), Math.cos(a) * Math.sin(la), Math.sin(a)], i * 3); }
    if (kind === 'spiral') for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; put(i, Math.asin(2 * f - 1) * 0.94, f * TAU * 3.5 + la); } if (kind === 'spots') { const r = rng(3); for (let i = 0; i < n; i++) { const c = i % 3, a = r() * TAU, d = Math.sqrt(r()) * 0.3; put(i, la * 0.6 + [0.1, 0.55, -0.5][c] + d * Math.sin(a), c * 2.1 + (d * Math.cos(a)) / Math.max(0.3, Math.cos(la * 0.6))); } } if (kind === 'pair') { put(0, la, 0.2); put(1, -la * 0.4 - 0.3, 2.4); }
  }
  protected onParam(_k: string, _v: ParamValue): void { this.aim(); }
  protected onAction(): void { this.align(); }
  private align(): void { const m = this.view4.matrix; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; this.turn.identity(); this.spin.set(0, 0); }
  protected onReset(): void { this.align(); this.aim(); }
  protected getState(): unknown { return { m: [...this.view4.matrix], q: this.turn.toArray() }; }
  protected setState(s: any): void { if (s?.m?.length === 16) { this.view4.matrix.set(s.m); this.turn.fromArray(s.q); } }
  protected tick(dt: number): void { const m = this.view4.matrix, w = this.num('turn'); this.clock += dt; rotatePlane(m, 2, 3, w * dt * 0.5); rotatePlane(m, 0, 3, w * dt * 0.23); orthonormalize4(m); this.spin.multiplyScalar(Math.exp(-dt * 1.4)); this.rotate(this.spin.x * dt * 12 + this.num('roll') * dt * 0.3, this.spin.y * dt * 12); }
  private upload(): void {
    const B = this.base.array as Float32Array, T = this.tint.array as Float32Array, v = new THREE.Vector3(), c = new THREE.Color(), P = new THREE.Quaternion(this.turn.x, this.turn.z, this.turn.y, -this.turn.w); // the globe is drawn with y up, the maths uses z up
    for (let i = 0; i < this.count; i++) { v.fromArray(this.at, i * 3).normalize(); c.setHSL((Math.atan2(v.y, v.x) / TAU + 1.06) % 1, 0.92, 0.42 + v.z * 0.14); c.toArray(T, i * 3); v.applyQuaternion(P); v.toArray(B, i * 3); this.balls.set(i, v.x * GR, v.z * GR, v.y * GR, this.count < 10 ? 0.013 : 0.0075); this.balls.color(i, c); }
    this.base.needsUpdate = this.tint.needsUpdate = true; this.tubes.geometry.instanceCount = this.count; this.balls.count = this.count; this.balls.flush();
  }
  protected frame(dt: number, _i: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 2.6); for (let i = 0; i < MAX * 3; i++) this.at[i] += (this.to[i] - this.at[i]) * e; this.thick.value += (0.021 * this.num('thick') * (this.count < 10 ? 1.9 : 1) - this.thick.value) * e; this.view4.sync(); this.upload();
  }
}
