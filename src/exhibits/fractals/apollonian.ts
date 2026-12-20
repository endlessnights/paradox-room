import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { Balls } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { gasket, other, packing, root, type Ball, type Circle } from '../../science/gasket';
import { big, WHEEL_PARAM, Wheel } from './common';

const { Fn, attribute, uniform, varying, vec2, vec3, vec4, float, floor, mix, smoothstep, length, normalize, abs, select, transformNormalToView } = TSL;
const R = 0.78, TX = 0.36, TY = 1.1, TZ = 0.1, TILT = -0.62, GX = -1.02, GY = 1.55, GZ = -0.05, GR = 0.4, CAP = 5200, DEEP = 2e-11;
const ROOTS: Record<string, [number, number, number]> = { twins: [-1, 2, 2], six: [-2, 3, 6], five: [-3, 5, 8], many: [-6, 11, 14] };

/** A table of touching enamel discs with whole-number curvatures, and a globe packed with balls by the same law. */
export class Apollonian extends Experiment {
  private top = new THREE.Group(); private geo!: THREE.InstancedBufferGeometry; private aP!: THREE.InstancedBufferAttribute; private aK!: THREE.InstancedBufferAttribute; private wheel = new Wheel('ivory'); private circles: Circle[] = []; private base: Circle[] = []; private unit = 1; private view = { x: 0, y: 0, r: 1 }; private key = ''; private pull = { f: 0, u: 0, v: 0 }; private down = { u: 0, v: 0, moved: 0 }; private flying = 0; private aim = { x: 0, y: 0 }; private from = { x: 0, y: 0, r: 1 }; private digits = uniform(1); private info!: Screen; private warn = 0; private numbers: number[] = [];
  private globe = new THREE.Group(); private big!: Balls; private small!: Balls; private balls: Ball[] = []; private dirty = true; private picked: Circle | null = null;

  constructor() {
    super({
      id: 'apollonian', wing: 'fractals', title: L('Стол Аполлония', 'The table of Apollonius'), category: 'exact', size: { w: 3.0, d: 1.8, h: 2.1 }, console: { x: 1.75, z: 1.05, rot: -0.45 }, view: { x: -0.1, z: 2.0, look: 1.15 }, spot: 0.7, sound: { kind: 'crystal', gain: 0.2, pitch: 0.7 },
      card: {
        summary: L('В каждый просвет между тремя касающимися кругами вписан ещё один круг, и так без конца. Число на круге это его кривизна, единица, делённая на радиус, и все эти числа целые.', 'Into every gap between three touching circles one more circle is fitted, and so on without end. The number on a circle is its curvature, one divided by the radius, and all these numbers are whole.'),
        change: L('Колесо над столом приближает, рукой узор двигается, щелчок по кругу показывает его соседей. «Погружение» ведёт в бесконечную спираль просветов. В шаре слева снимайте слои.', 'The wheel above the table zooms, your hand moves the pattern, a click on a circle names its neighbours. Dive leads into an endless spiral of gaps. Take layers off the globe on the left.'),
        observe: L('Если первые четыре кривизны целые, целыми будут и все остальные, хоть миллиардными. В шаре действует то же правило, только кругов в нём касается не три, а четыре шара сразу.', 'If the first four curvatures are whole, so are all the others, even those in the billions. The same rule holds in the globe, only there every gap lies between four balls instead of three circles.'),
        math: L('(a+b+c+d)² = 2(a²+b²+c²+d²)\nвторой круг: d′ = 2(a+b+c) − d\nв шаре: (Σk)² = 3·Σk²\nразмерность узора ≈ 1.3057\nДекарт 1643, Содди 1936', '(a+b+c+d)² = 2(a²+b²+c²+d²)\nthe other circle: d′ = 2(a+b+c) − d\nin space: (Σk)² = 3·Σk²\ndimension of the dust ≈ 1.3057\nDescartes 1643, Soddy 1936'),
        limits: L('Рисуются круги больше миллиметра на столе, остальные появляются при приближении. Погружение останавливается у 5·10¹⁰: дальше в 64-битных числах не хватает знаков для мест касания. Шары в глобусе показаны до сотой доли его радиуса, просветы между ними на самом деле тоже заполнены.', 'Circles larger than a millimetre on the table are drawn, the others appear when you come closer. The dive stops near 5·10¹⁰: beyond it 64-bit numbers have too few digits for the points of contact. The globe shows balls down to a hundredth of its radius; the gaps between them are in truth filled as well.'),
      },
      params: {
        start: { type: 'enum', label: L('Начало', 'Start'), default: 'five', options: [{ value: 'twins', label: L('−1, 2, 2, 3', '−1, 2, 2, 3') }, { value: 'six', label: L('−2, 3, 6, 7', '−2, 3, 6, 7') }, { value: 'five', label: L('−3, 5, 8, 8', '−3, 5, 8, 8') }, { value: 'many', label: L('−6, 11…', '−6, 11…') }] },
        paint: { type: 'enum', label: L('Раскраска', 'Painting'), default: 'gen', options: [{ value: 'gen', label: L('поколения', 'generation') }, { value: 'mod', label: L('по модулю 24', 'mod 24') }, { value: 'size', label: L('размер', 'size') }] },
        colours: WHEEL_PARAM('peacock'),
        digits: { type: 'number', label: L('Цифры', 'Digits'), min: 0, max: 1, default: 1, digits: 2 },
        peel: { type: 'number', label: L('Срез шара', 'Globe cut'), min: -1, max: 1, default: 0.25, digits: 2 },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0.2, max: 3, default: 1, unit: '×', digits: 1 },
        dive: { type: 'action', label: L('Погружение', 'Dive') },
        whole: { type: 'action', label: L('Всё целиком', 'The whole') },
      },
    });
  }
  /** Ten digits side by side. */
  private atlas(): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#fff'; g.font = '700 118px "PT Serif", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 10; i++) g.fillText(String(i), i * 100 + 50, 68); const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4; return tex; }
  protected build(): void {
    const k = this.kit(), d = k.at(TX, TY, TZ, TILT + Math.PI / 2);
    // tilted round table on a turned column
    d.lathe('walnutGloss', [[0, -0.07], [R - 0.1, -0.07], [R - 0.02, -0.055], [R + 0.07, -0.03], [R + 0.085, -0.005], [R + 0.075, 0.018], [R + 0.03, 0.022], [R + 0.012, -0.006], [0, -0.006]], [0, 0, 0], { seg: 160 }); d.lathe('brass', [[R - 0.002, -0.004], [R - 0.002, 0.012], [R + 0.006, 0.018], [R + 0.014, 0.014], [R + 0.014, 0]], [0, 0, 0], { seg: 160 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; d.sphere('brass', 0.008, [Math.cos(a) * (R + 0.047), 0.0215, Math.sin(a) * (R + 0.047)], 12); }
    k.lathe('walnutGloss', [[0, 0.06], [0.12, 0.06], [0.125, 0.1], [0.07, 0.15], [0.06, 0.2], [0.085, 0.3], [0.1, 0.42], [0.08, 0.58], [0.05, 0.68], [0.055, 0.74], [0.075, 0.77], [0.07, 0.82], [0.0, 0.86]], [TX, 0, TZ - 0.06], { seg: 56 }); k.torus('brass', 0.062, 0.007, [TX, 0.175, TZ - 0.06], { seg: 48, sides: 8 }); k.torus('brass', 0.054, 0.006, [TX, 0.7, TZ - 0.06], { seg: 48, sides: 8 }); k.rod('brass', [TX, 0.8, TZ - 0.06], [TX, TY - 0.07, TZ - 0.02], 0.03, 24); for (const s of [-1, 1]) k.knob('brassDark', 0.03, 0.04, [TX + s * 0.045, 0.86, TZ - 0.05], [0, 0, (-s * Math.PI) / 2]);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI / 2, c = Math.cos(a), s = Math.sin(a); k.tube('walnutGloss', [[TX + c * 0.06, 0.12, TZ - 0.06 + s * 0.06], [TX + c * 0.2, 0.15, TZ - 0.06 + s * 0.2], [TX + c * 0.36, 0.07, TZ - 0.06 + s * 0.36], [TX + c * 0.46, 0.03, TZ - 0.06 + s * 0.46]], 0.026, { smooth: 18, sides: 12 }); k.sphere('brass', 0.028, [TX + c * 0.465, 0.028, TZ - 0.06 + s * 0.465], 18); }
    k.collider('cylinder', [TX, 0.6, TZ], [0.6, 1.2, 0.6]); this.contact(TX, TZ - 0.06, 1.1, 1.1, true);
    // globe on a tripod
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5, c = Math.cos(a), s = Math.sin(a); k.rod('brass', [GX + c * 0.3, 0.012, GZ + s * 0.3], [GX + c * 0.06, GY - GR - 0.14, GZ + s * 0.06], 0.011, 14); k.sphere('brassDark', 0.018, [GX + c * 0.3, 0.016, GZ + s * 0.3], 14); } k.torus('brass', GR * 1.035, 0.006, [GX, GY, GZ], { seg: 120, sides: 10 }); k.torus('brass', GR * 1.035, 0.008, [GX, GY, GZ], { r: [Math.PI / 2, 0, 0], seg: 120, sides: 10 }); k.lathe('brass', [[0, 0], [0.018, 0.004], [0.012, 0.02], [0.02, 0.032], [0, 0.06]], [GX, GY + GR * 1.04, GZ], { seg: 24 }); k.torus('brass', 0.165, 0.006, [GX, 0.55, GZ], { seg: 56, sides: 8 }); k.lathe('brass', [[0, -0.16], [0.08, -0.16], [0.085, -0.14], [0.05, -0.12], [0.03, -0.09], [0.05, -0.05], [0.16, -0.02], [0.21, 0.035], [0.2, 0.035], [0.15, -0.008], [0, -0.03]], [GX, GY - GR + 0.02, GZ], { seg: 64 }); k.collider('cylinder', [GX, 1, GZ], [0.4, 2, 0.4]); this.contact(GX, GZ, 0.75, 0.75, true);
    screenCase(k.at(TX, 0.44, 0.68, -0.45), 0.56, 0.16, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); k.tube('brass', [[TX, 0.42, TZ + 0.02], [TX, 0.36, 0.4], [TX, 0.41, 0.64]], 0.011, { smooth: 14, sides: 10 }); this.addKit(k);
    this.info = new Screen(0.56, 0.16, 1500, 8); this.info.mesh.material.clearcoat = 0; this.info.mesh.material.specularIntensity = 0; this.info.mesh.position.set(TX, 0.44, 0.68); this.info.mesh.rotation.x = -0.45; this.add(this.info.mesh);
    // discs: one draw call; numbers are drawn by the shader from two halves of up to six digits
    this.top.position.set(TX, TY, TZ); this.top.rotation.x = TILT; this.add(this.top);
    const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.aP = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.aK = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.aP.setUsage(THREE.DynamicDrawUsage); this.aK.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.aP); g.setAttribute('aK', this.aK); g.instanceCount = 0;
    const tex = this.atlas(); this.defer(() => tex.dispose()); const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: 0.12, roughness: 0.5 }), P = attribute('aP', 'vec4'), K0 = varying(attribute('aK', 'vec4')), K = vec4(K0.xy.add(0.5).floor(), K0.z, K0.w.add(0.5).floor()).toVar(), pos = P.xy.add(TSL.positionGeometry.xy.mul(P.z)), q = varying(TSL.positionGeometry.xy), at = varying(pos);
    m.positionNode = vec3(pos, P.w); m.side = THREE.FrontSide; const l = length(q), fw = TSL.fwidth(l).max(1e-4), hole = K0.w.lessThan(0);
    const inside = length(at).lessThan(R - 0.001), cover = smoothstep(1, float(1).sub(fw.mul(1.5)), l); m.opacityNode = select(inside, cover, 0); m.transparent = true; m.depthWrite = false; m.alphaTest = 0.02;
    const col = Fn(() => {
      const tint = this.wheel.at(K.z), ring = smoothstep(0.93, 0.95, l).mul(smoothstep(1.0, 0.97, l)), n = K.w.max(1).toVar(), w = float(1.5).div(n.max(2.4)), u = q.x.div(w).add(n.mul(0.5)).toVar(), i = floor(u).toVar(), v = q.y.div(w.mul(1.28)).add(0.5), left = n.sub(1).sub(i).toVar(), half = select(left.greaterThan(5.5), K.x, K.y), p = float(10).pow(left.sub(select(left.greaterThan(5.5), 6, 0))).add(0.5).floor(), dg = floor(half.div(p).add(0.00001)).mod(10), f = u.sub(i);
      const ok = i.greaterThanEqual(0).and(i.lessThan(n)).and(v.greaterThan(0)).and(v.lessThan(1)), ink = TSL.texture(tex, vec2(dg.add(f.mul(0.86).add(0.07)).mul(100 / 1024), v)).grad(vec2(TSL.fwidth(u).mul(0.085), 0), vec2(0, TSL.fwidth(v))).r, num = select(ok, ink, 0).mul(this.digits).mul(smoothstep(0.5, 0.2, TSL.fwidth(u))), dark = smoothstep(0.17, 0.19, TSL.luminance(tint)), body = tint.mul(0.72).add(0.004);
      return mix(mix(body, vec3(0.75, 0.5, 0.16), ring.mul(0.8)), mix(vec3(0.72, 0.64, 0.46), vec3(0.015, 0.01, 0.01), dark), num);
    })();
    m.colorNode = select(hole, vec3(0.006, 0.007, 0.012), col); const dome = q.mul(smoothstep(0.35, 1, l)).mul(0.62), nz = normalize(vec3(dome, 1)); m.normalNode = normalize(transformNormalToView(select(hole, vec3(0, 0, 1), nz))); m.clearcoatNormalNode = m.normalNode;
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; this.top.add(mesh); const felt = new THREE.Mesh(new THREE.CircleGeometry(R, 96), this.ctx.lib.solid(0x0b0c12, 0.35)); felt.position.z = -0.001; felt.receiveShadow = true; this.top.add(felt);
    const hit = (r: THREE.Ray): [number, number] | null => { const o = this.top.worldToLocal(r.origin.clone()), e = this.top.worldToLocal(r.origin.clone().add(r.direction)).sub(o); if (e.z > -1e-6) return null; o.addScaledVector(e, -o.z / e.z); return [o.x / R, o.y / R]; };
    this.touch({ object: this.top, box: new THREE.Box3(new THREE.Vector3(-R, -R, -0.02), new THREE.Vector3(R, R, 0.02)), cursor: 'grab', hint: L('Колесо: ближе. Тянуть: двигать. Щелчок: соседи', 'Wheel: zoom. Drag: move. Click: neighbours'), reach: 4,
      onPress: (i) => { const h = hit(i.ray); this.flying = 0; if (h) this.down = { u: h[0], v: h[1], moved: 0 }; }, onDrag: (i) => { const h = hit(i.ray); if (!h) return; const a = h[0] - this.down.u, b = h[1] - this.down.v; this.down.moved += Math.abs(a) + Math.abs(b); if (this.down.moved > 0.02) { this.view.x -= a * this.view.r; this.view.y -= b * this.view.r; this.down.u = h[0]; this.down.v = h[1]; this.hold(); } },
      onRelease: () => { if (this.down.moved <= 0.02) this.pick(this.view.x + this.down.u * this.view.r, this.view.y + this.down.v * this.view.r); }, onWheel: (s, f) => { const h = hit(this.ctx.interaction.ray) ?? [0, 0]; this.flying = 0; this.pull = { f: this.pull.f + s * (f ? 0.08 : 0.3), u: h[0], v: h[1] }; } });
    // globe
    this.balls = packing(0.0105, 60, 4000); this.balls.shift(); this.big = new Balls(160, { detail: 30, rough: 0.16, metal: 0.25, shadow: false }); this.small = new Balls(4000, { detail: 7, rough: 0.25, metal: 0.2, shadow: false }); this.globe.position.set(GX, GY, GZ); this.globe.rotation.set(0.35, 0.4, 0); this.globe.add(this.big.mesh, this.small.mesh); this.add(this.globe);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(GR * 1.012, 56, 36), this.glass()); shell.position.copy(this.globe.position); shell.renderOrder = 8; this.add(shell); const grip = new THREE.Object3D(); grip.position.copy(this.globe.position); this.add(grip); this.turnable(grip, GR, L('Повернуть шар', 'Turn the globe'), (a) => { this.globe.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a * 0.6); this.dirty = true; });
    this.begin();
  }
  private glass(): THREE.Material { const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, depthWrite: false }); const f: N = float(1).sub(abs(TSL.normalView.dot(TSL.positionViewDirection))).pow(3); m.opacityNode = f.mul(0.5).add(0.02); m.colorNode = vec3(0.55, 0.65, 0.7); return m; }
  private hold(): void { const l = Math.hypot(this.view.x, this.view.y), m = 1; if (l > m) { this.view.x *= m / l; this.view.y *= m / l; } }
  private begin(): void { const q = ROOTS[this.params.str('start')] ?? ROOTS.five; this.base = root(...q); this.unit = -q[0]; this.view = { x: 0, y: 0, r: 1 }; this.flying = 0; this.picked = null; this.key = ''; this.target(); this.look(); }
  private look(): void { this.wheel.set(this.params.str('colours')); this.digits.value = this.num('digits'); this.key = ''; this.dirty = true; }
  /** Place where the dive ends: always into the next gap of the same spiral. */
  private target(): void { let [a, b, c, d] = [this.base[1], this.base[2], this.base[3], this.base[0]]; for (let i = 0; i < 60 && a.k < 1e13; i++) { const e = other(a, b, c, d, i, 0); [a, b, c, d] = [b, c, e, a]; } this.aim = { x: (c.x / c.k) * this.unit, y: (c.y / c.k) * this.unit }; }
  private pick(x: number, y: number): void { const u = this.unit; this.picked = null; for (const c of this.circles) if (c.k > 0 && Math.hypot((c.x / c.k) * u - x, (c.y / c.k) * u - y) < u / c.k) this.picked = c; this.numbers = []; const p = this.picked; if (!p) return; const list = this.circles.filter((c) => c !== p && Math.abs(Math.hypot(c.x / c.k - p.x / p.k, c.y / c.k - p.y / p.k) - Math.abs(1 / p.k + 1 / c.k)) < 1e-7 / Math.abs(p.k)).sort((s, r) => s.k - r.k); this.numbers = [p.k, ...list.slice(0, 3).map((c) => c.k)]; this.ctx.audio.blip(this.top.getWorldPosition(new THREE.Vector3()), { freq: 180 * 2 ** (Math.log2(Math.max(1, p.k)) % 4), dur: 0.5, gain: 0.12 }); }
  private hue(k: number, depth: number): number { const p = this.params.str('paint'); return p === 'mod' ? (((k % 24) + 24) % 24) / 24 : p === 'size' ? Math.log(Math.abs(k) + 1) * 0.16 : depth * 0.137 + 0.18; }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'start') this.begin(); else if (k === 'peel') this.dirty = true; else this.look(); }
  protected onAction(k: string): void { if (k === 'dive') { if (this.view.r < 1e-9) this.view = { x: 0, y: 0, r: 1 }; this.from = { x: this.view.x - this.aim.x, y: this.view.y - this.aim.y, r: this.view.r }; this.flying = 1; } else this.flying = -1; }
  protected onReset(): void { this.pull.f = 0; this.begin(); this.globe.rotation.set(0.35, 0.4, 0); }
  protected getState(): unknown { return { v: [this.view.x, this.view.y, this.view.r] }; }
  protected setState(s: any): void { if (Array.isArray(s?.v) && s.v.length === 3 && s.v.every(Number.isFinite)) { this.view = { x: s.v[0], y: s.v[1], r: THREE.MathUtils.clamp(s.v[2], DEEP, 1) }; this.hold(); this.flying = 0; this.key = ''; } }
  protected tick(dt: number): void {
    const v = this.view; if (this.flying > 0) { v.r = Math.max(DEEP, v.r * Math.exp(-dt * 0.7 * this.num('speed'))); const s = v.r / this.from.r, e = s * s ** 0.3; v.x = this.aim.x + this.from.x * e; v.y = this.aim.y + this.from.y * e; if (v.r === DEEP) { this.flying = 0; this.warn = 4; } }
    else if (this.flying < 0) { v.r = Math.min(1, v.r * Math.exp(dt * 2.2 * this.num('speed'))); const e = THREE.MathUtils.smoothstep(Math.log(v.r), -4, 0) * Math.min(1, dt * 5); v.x -= v.x * e; v.y -= v.y * e; if (v.r === 1 && Math.hypot(v.x, v.y) < 1e-3) { v.x = v.y = 0; this.flying = 0; } }
    this.globe.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), dt * 0.12);
  }
  protected frame(dt: number, info: FrameInfo): void {
    const v = this.view; this.warn -= dt; if (Math.abs(this.pull.f) > 1e-3) { const s = this.pull.f * Math.min(1, dt * 8), r = THREE.MathUtils.clamp(v.r * Math.exp(-s), DEEP, 1); this.pull.f -= s; if (r === v.r) { this.pull.f = 0; if (r === DEEP) this.warn = 2.5; } v.x += this.pull.u * (v.r - r); v.y += this.pull.v * (v.r - r); v.r = r; this.hold(); }
    const key = `${v.x},${v.y},${v.r},${this.picked?.k}`; if (key !== this.key && info.distance < 45) { this.key = key; this.fill(); }
    if (this.dirty && info.distance < 45) { this.dirty = false; const c = new THREE.Color(); let a = 0, b = 0; const cut = this.num('peel'); for (const s of this.balls) { const r = 1 / s.k, x = s.x / s.k, y = s.y / s.k, z = s.z / s.k; if (cut < 0.995 && z > cut) continue; this.wheel.color(this.params.str('paint') === 'mod' ? (s.k % 24) / 24 : Math.log(s.k) * 0.31 + 0.02, c).multiplyScalar(0.9).addScalar(0.01); if (r > 0.045 && a < 160) { this.big.set(a, x * GR, y * GR, z * GR, r * GR); this.big.color(a++, c); } else if (b < 4000) { this.small.set(b, x * GR, y * GR, z * GR, r * GR); this.small.color(b++, c); } } this.big.count = a; this.small.count = b; this.big.flush(); this.small.flush(); }
    this.small.mesh.visible = this.small.count > 0 && info.distance < 9;
    const most = this.circles.reduce((a, c) => Math.max(a, c.k), 0); this.info.draw(dt, (g, W, H) => {
      const f = H / 100; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${19 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.amber; g.fillText(`× ${big(1 / v.r, 1)}`, 12 * f, 20 * f); g.textAlign = 'right'; g.fillStyle = this.warn > 0 ? INK.red : INK.text; g.font = `500 ${15 * f}px "PT Sans Narrow", sans-serif`; g.fillText(this.warn > 0 ? t(L('дальше кончаются 64-битные цифры', '64-bit digits end here')) : `${t(L('самое большое число', 'largest number'))} ${big(most, 3)}`, W - 12 * f, 20 * f);
      g.textAlign = 'left'; const n = this.numbers; if (n.length === 4) { const s = n.reduce((a, b) => a + b, 0); g.fillStyle = INK.teal; g.font = `700 ${18 * f}px "PT Sans Narrow", sans-serif`; g.fillText(`${t(L('касаются', 'touching'))}: ${n.map((x) => big(x, 3)).join(', ')}`, 12 * f, 51 * f, W - 24 * f); g.fillStyle = INK.text; g.fillText(`(Σk)² = ${big(s * s, 3)} = 2·Σk²`, 12 * f, 80 * f, W - 24 * f); } else { g.fillStyle = INK.text; g.font = `500 ${16 * f}px "PT Sans Narrow", sans-serif`; g.fillText(t(L('Щёлкните по кругу: формула Декарта', 'Click a circle for the formula of')), 12 * f, 51 * f, W - 24 * f); g.fillText(t(L('для него и трёх его соседей', 'Descartes with three neighbours')), 12 * f, 78 * f, W - 24 * f); }
    }, info.distance < 6);
  }
  private fill(): void {
    const v = this.view, u = this.unit, A = this.aP.array as Float32Array, K = this.aK.array as Float32Array; this.circles = gasket(this.base, { x: v.x / u, y: v.y / u, w: v.r / u, h: v.r / u, min: (0.0016 * v.r) / u }, 1e9, CAP - 1); let n = 0; const s = R / v.r;
    for (const c of this.circles) { const r = (u / Math.abs(c.k)) * s, x = ((c.x / c.k) * u - v.x) * s, y = ((c.y / c.k) * u - v.y) * s; if (Math.hypot(x, y) - r > R || r > 1e5) continue; const i = n++ * 4; A[i] = x; A[i + 1] = y; A[i + 2] = r; A[i + 3] = c.k < 0 ? 0.0004 : 0.0012; const k = Math.round(Math.abs(c.k)), hi = Math.floor(k / 1e6); K[i] = hi; K[i + 1] = k - hi * 1e6; K[i + 2] = c === this.picked ? this.hue(c.k, c.depth) + 0.5 : this.hue(c.k, c.depth); K[i + 3] = c.k < 0 ? -1 : k < 1e12 ? String(k).length : 12; }
    this.geo.instanceCount = n; for (const a of [this.aP, this.aK]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  protected onDispose(): void { this.wheel.dispose(); this.big.dispose(); this.small.dispose(); this.info.dispose(); this.geo.dispose(); }
}
