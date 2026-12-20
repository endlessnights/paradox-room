import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { orthonormalize4, rotatePlane } from '../../science/math4';
import { polytopeFigure } from '../../science/polytopes';
import { CUBE_EDGES } from '../../science/four';
import { Edges4, Verts4, View4 } from '../../visual/figure4';
import { Balls, Lines, Rods } from '../../visual/lines';

const { attribute, varying, float, smoothstep, abs } = TSL;
const CX = -0.66, CZ = -0.04, TY = 0.86, CY = 1.34, A = 0.15, RC = A * Math.sqrt(3), RT = 0.4, DISC = 0.47;

/** The shadow of a cube on a table and the shadow of a tesseract in a room, driven by one wheel and one lamp. */
export class Lantern extends Experiment {
  private view4 = new View4();
  private rods4 = new Edges4(this.view4, 32, { segments: 1, metal: 0.15, rough: 0.35, emissive: 0.8 });
  private verts4 = new Verts4(this.view4, 16, 14);
  private rods = new Rods(12, { metal: 0.85, rough: 0.2 });
  private balls = new Balls(8, { metal: 0.85, rough: 0.2 });
  private shade!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
  private rays = new Lines(8, { width: 0.0016, minPx: 0.8, bright: 0.5 });
  private lamp!: THREE.Group; private light!: THREE.PointLight;
  private rot = new THREE.Matrix4(); private D = 1.9; private sun = 0; private spin = [0, 0]; private wheels: THREE.Group[] = []; private body = new THREE.Group();

  constructor() {
    super({
      id: 'lantern', wing: 'fourd', title: L('Лампа и тень', 'The lamp and the shadow'), category: 'exact', size: { w: 2.7, d: 1.3, h: 2.6 }, console: { x: 1.75, z: 1.0, rot: -0.4 }, view: { x: -0.05, z: 2.75, look: 1.3 }, spot: 0.25,
      card: {
        summary: L('Слева лампа отбрасывает тень куба на стол: квадрат в квадрате. Справа такая же лампа светит из четвёртого измерения, и тень тессеракта получается кубом в кубе.', 'On the left a lamp throws the shadow of a cube on the table: a square within a square. On the right the same kind of lamp shines from the fourth dimension, and the shadow of a tesseract is a cube within a cube.'),
        change: L('Крутите штурвалы: оба тела поворачиваются вместе. Двигайте лампу ближе и дальше или замените её далёким солнцем.', 'Turn the wheels: both bodies move together. Bring the lamp closer or push it away, or replace it with a distant sun.'),
        observe: L('Куб просто вертится, а в его тени малый квадрат вырастает и становится большим. Плоский житель стола решил бы, что куб выворачивается наизнанку. Ровно так же мы ошибаемся, глядя на тессеракт.', 'The cube simply turns, yet in its shadow the small square grows and becomes the large one. A flat inhabitant of the table would think the cube turns inside out. We make exactly the same mistake with the tesseract.'),
        math: L('Тень точки от лампы на высоте D:\nкуб:        (x, z) · k / (D − y)\nтессеракт: (x, y, z) · k / (D − w)\nСолнце: D = ∞, тень без перспективы', 'Shadow of a point, lamp at height D:\ncube:      (x, z) · k / (D − y)\ntesseract: (x, y, z) · k / (D − w)\nSun: D = ∞, shadow without perspective'),
        limits: L('Тень куба вычислена по тем же формулам, что и тень тессеракта, а не получена от лампочки в зале. Размытие краёв добавлено для красоты.', 'The shadow of the cube is computed by the same formulas as that of the tesseract, it does not come from the real light in the hall. The soft edges are added for beauty.'),
      },
      params: {
        lamp: { type: 'number', label: L('Лампа D', 'Lamp D'), min: 1.25, max: 3.4, default: 1.9, digits: 2 },
        sun: { type: 'bool', label: L('Солнце', 'Sun'), default: false },
        turn: { type: 'number', label: L('Через W', 'Through W'), min: -1.5, max: 1.5, default: 0.4, digits: 2 },
        side: { type: 'number', label: L('Вбок', 'Sideways'), min: -1.5, max: 1.5, default: 0.1, digits: 2 },
        rays: { type: 'bool', label: L('Лучи', 'Rays'), default: true },
        align: { type: 'action', label: L('Выпрямить', 'Align') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.table(2.5, 0.82, 1.0, [0, 0, 0], { top: 'walnutGloss', legs: 'steelDark' }); k.cyl('enamelCream', 0.48, 0.022, [CX, 0.845, CZ], { seg: 96, bevel: 0.004 }); k.torus('brass', 0.485, 0.009, [CX, 0.848, CZ], { seg: 110 });
    k.lathe('brass', [[0.07, 0.82], [0.07, 0.84], [0.025, 0.87], [0.014, 0.92], [0.014, 2.48], [0, 2.5]], [CX - 0.54, 0, -0.34], { seg: 26 }); k.lathe('brass', [[0.18, 0.82], [0.18, 0.835], [0.08, 0.855], [0.02, 0.89], [0.012, 0.93], [0, 0.93]], [0.62, 0, CZ], { seg: 44 });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, p = (r: number, y: number): [number, number, number] => [0.62 + Math.cos(a) * r, y, CZ + Math.sin(a) * r]; k.tube('brass', [p(0.16, 0.832), p(0.24, 0.9), p(0.2, 0.96)], 0.005, { smooth: 14 }); }
    k.box('walnut', 0.46, 0.06, 0.1, [0, 0.85, 0.4], { bevel: 0.01 }); k.label(L('через W  ·  вбок', 'through W  ·  sideways'), [0, 0.85, 0.4515], 0.018, {}); this.addKit(k);
    [-0.12, 0.12].forEach((x, i) => {
      const q = this.kit(); q.torus(i ? 'brass' : 'copper', 0.085, 0.009, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 56 }); q.cyl('brass', 0.02, 0.03, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 24 }); for (let j = 0; j < 5; j++) { const a = (j / 5) * Math.PI * 2; q.rod('steel', [0, 0, 0], [Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0], 0.004, 8); } q.sphere('walnutGloss', 0.015, [0.06, 0.06, 0.018], 16);
      const g = q.build('wheel'); g.position.set(x, 0.985, 0.4); this.root.add(g); this.wheels.push(g); this.turnable(g, 0.11, i ? L('Вбок', 'Sideways') : L('Через четвёртую ось', 'Through the fourth axis'), (a) => { this.twist(i ? 0 : a, i ? a : 0); this.spin[i] = a * 10; });
    });
    const l = this.kit(); l.tube('brass', [[-0.54, 0, -0.3], [-0.4, 0.06, -0.2], [-0.16, 0.12, -0.04], [0, 0.09, 0]], 0.009, { smooth: 24 }); l.cyl('brass', 0.024, 0.05, [-0.54, 0, -0.3], { seg: 22 }); l.lathe('enamelGreen', [[0.02, 0.09], [0.035, 0.08], [0.1, 0.03], [0.105, 0.022], [0.098, 0.024], [0.03, 0.07], [0.016, 0.075]], [0, 0, 0], { seg: 40 }); l.sphere(this.ctx.lib.glow(0xffe2a8, 5), 0.022, [0, 0.02, 0], 20); l.cyl('brass', 0.013, 0.04, [0, 0.05, 0], { seg: 18 });
    this.lamp = l.build('lamp'); this.lamp.position.set(CX, CY + 0.5, CZ); this.root.add(this.lamp); this.handle(this.lamp, 'y', 0.16, L('Выше или ниже', 'Higher or lower'), (p) => { this.params.set('sun', false); this.params.set('lamp', THREE.MathUtils.clamp((p.y - CY) / RC, 1.25, 3.4)); });
    this.light = this.glow(0xffd898, 0.9, 2.2, [CX, CY + 0.4, 0]); this.glow(0x8fb0ff, 1.2, 2.6, [0.62, 1.5, 0.6]);
    for (const o of [this.rods.mesh, this.balls.mesh, this.rays.mesh]) { o.position.set(CX, CY, CZ); o.castShadow = false; this.add(o); }
    // shadow: one soft ribbon for every edge
    const g = new THREE.BufferGeometry(), idx: number[] = [], sd: number[] = []; for (let i = 0; i < 12; i++) { idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); sd.push(-1, 1, 1, -1); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(144), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 1));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.colorNode = TSL.vec3(0.012, 0.01, 0.014); m.opacityNode = smoothstep(1, 0.35, abs(varying(attribute('sd', 'float')))).mul(float(0.85));
    this.shade = new THREE.Mesh(g, m); this.shade.frustumCulled = false; this.shade.renderOrder = 2; this.add(this.shade);
    const V = this.view4, f = polytopeFigure('8'); V.limit.value = 99; V.scale.value = RT; V.near.value.set(0xffa040); V.mid.value.set(0xd9c8a8); V.far.value.set(0x3f78e0); this.rods4.thickness.value = 0.0105; this.verts4.size.value = 0.018; this.rods4.show(f); this.verts4.show(f);
    this.body.position.set(0.62, 1.46, CZ); this.body.rotation.y = 0.45; this.root.add(this.body); this.add(this.rods4.mesh, this.body); this.add(this.verts4.mesh, this.body); this.start();
    const h = new THREE.Object3D(); h.position.copy(this.body.position); this.root.add(h); this.turnable(h, 0.42, L('Обойти тень', 'Walk round the shadow'), (a) => { this.body.rotation.y += a; });
  }
  private start(): void { this.rot.identity(); const m = this.view4.matrix; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; this.spin = [0, 0]; this.twist(0.18, 0.25); }
  /** The same two turns for both bodies: x with the axis that points to the lamp, and x with z. */
  private twist(a: number, b: number): void {
    this.rot.premultiply(new THREE.Matrix4().makeRotationZ(a)).premultiply(new THREE.Matrix4().makeRotationY(-b)); rotatePlane(this.view4.matrix, 0, 3, a); rotatePlane(this.view4.matrix, 0, 2, b); orthonormalize4(this.view4.matrix);
    this.wheels.forEach((w, i) => { w.rotation.z -= i ? b : a; });
  }
  protected onAction(): void { this.start(); }
  protected onReset(): void { this.start(); this.body.rotation.y = 0.45; }
  protected getState(): unknown { return { r: this.rot.toArray(), m: [...this.view4.matrix] }; }
  protected setState(s: any): void { if (s?.m?.length === 16) { this.rot.fromArray(s.r); this.view4.matrix.set(s.m); } }
  protected tick(dt: number): void { this.twist((this.num('turn') * 0.7 + this.spin[0]) * dt, (this.num('side') * 0.7 + this.spin[1]) * dt); this.spin = this.spin.map((s) => s * Math.exp(-dt * 1.4)); }
  protected frame(dt: number, _i: FrameInfo): void {
    const e = Math.min(1, dt * 5); this.D += (this.num('lamp') - this.D) * e; this.sun += ((this.params.bool('sun') ? 1 : 0) - this.sun) * e;
    const H = this.D * RC, floor = TY - CY + 0.0005, V = this.view4; V.eye.value = this.D; V.ortho.value = this.sun; V.sync(); this.lamp.position.y = CY + H; this.light.position.y = CY + H - 0.05;
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 4 ? A : -A, i & 2 ? A : -A, i & 1 ? A : -A).applyMatrix4(this.rot)), c = new THREE.Color(0xc8923c);
    p.forEach((v, i) => { this.balls.set(i, v.x, v.y, v.z, 0.0115); this.balls.color(i, c); }); this.balls.count = 8; this.balls.flush();
    CUBE_EDGES.forEach(([a, b], i) => { this.rods.set(i, p[a].x, p[a].y, p[a].z, p[b].x, p[b].y, p[b].z, 0.0065); this.rods.color(i, c); }); this.rods.count = 12; this.rods.flush();
    const q = p.map((v) => { const t = THREE.MathUtils.lerp((H - floor) / Math.max(0.02, H - v.y), 1.25, this.sun); return [v.x * t, v.z * t, t]; }), P = this.shade.geometry.attributes.position as THREE.BufferAttribute;
    CUBE_EDGES.forEach(([a, b], i) => {
      const s = q[a], u = q[b], dx = u[0] - s[0], dz = u[1] - s[1], l = Math.hypot(dx, dz) || 1e-6, nx = -dz / l, nz = dx / l;
      ([[s, -1], [s, 1], [u, 1], [u, -1]] as [number[], number][]).forEach(([S, g], k) => { const w = g * 0.0105 * S[2]; let x = S[0] + nx * w, z = S[1] + nz * w; const d = Math.hypot(x, z); if (d > DISC) { x *= DISC / d; z *= DISC / d; } P.setXYZ(i * 4 + k, CX + x, TY, CZ + z); });
    }); P.needsUpdate = true;
    this.rays.begin(); if (this.params.bool('rays') && this.sun < 0.5) { this.rays.color(0xffd070); for (const s of q) { this.rays.move(0, H, 0); this.rays.to(s[0], floor, s[1]); } } this.rays.end();
  }
}
