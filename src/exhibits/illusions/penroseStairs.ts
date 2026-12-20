import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { Lines, Trails } from '../../visual/lines';
import { boxFaces, eyeAt, sightMap, stairPlan, stairView, type Face, type P3 } from '../../science/perspective';
import { EYE, FaceMesh, SpotExhibit } from './common';

const T = 0.18, Z = 1.42, MID = 0.88, ELEV = Math.atan2(EYE - MID, Z), WALL = 1.55, PLAN = stairPlan(3, 2, ELEV, 2), N = PLAN.n, TAU = Math.PI * 2, BASE = 0.42;
const TONE: Record<number, number> = { 0: 0x5b3524, 1: 0x6a4029, 2: 0xbfa878, 3: 0x2a1e18, 4: 0x8e5c3a, 5: 0x6a4029, 10: 0x140f0d, 11: 0xd6c394 };
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** A staircase that climbs for ever, and the little monks who jump its gap. */
export class PenroseStairs extends SpotExhibit {
  private turn = new THREE.Group(); private monks!: THREE.InstancedMesh; private walk = 0; private ang = 0; private trail!: Trails; private sight!: Lines; private pointer!: THREE.Group; private map!: (p: P3) => P3; private scaleAt!: (p: P3) => number; private wasRed = 0;
  constructor() {
    super({
      id: 'penrose-stairs', wing: 'illusions', title: L('Бесконечная лестница', 'The endless staircase'), category: 'exact', size: { w: 1.75, d: 1.75, h: 1.35 }, view: { x: 0, z: Z, look: MID }, console: { x: 1.4, z: 0.85, rot: -0.5 },
      card: {
        summary: L('Монахи поднимаются со ступени на ступень и через четырнадцать шагов оказываются там, откуда вышли. С отметки в этом нет никакого обмана.', 'The monks climb step after step, and fourteen steps later they are back where they began. Seen from the mark there is no trick at all.'),
        change: L('Поверните лестницу или обойдите её. Меняйте шаг и направление. Включите след красного монаха.', 'Turn the staircase or walk round it. Change the pace and the direction. Switch on the trail of the red monk.'),
        observe: L('Следите за латунным указателем высоты: красный монах поднимается, поднимается и вдруг падает вниз. В это мгновение он перепрыгивает разрыв точно вдоль вашего взгляда.', 'Watch the brass height pointer: the red monk rises, rises and suddenly drops. At that instant he leaps the gap exactly along your line of sight.'),
        math: L('Стороны: 3, 2, 5 и 4 ступени, N = 14.\nСмещение за круг: (2t, N·h, 2t).\nПодъём h = 2√2·t·tg φ / N выбран так,\nчто это смещение направлено в глаз.\nφ: угол, под которым вы смотрите вниз', 'Sides: 3, 2, 5 and 4 steps, N = 14.\nShift after one lap: (2t, N·h, 2t).\nThe rise h = 2√2·t·tan φ / N makes\nthis shift point into your eye.\nφ: the angle at which you look down'),
        limits: L('Лестницу придумали отец и сын Пенроузы, Эшер сделал её знаменитой. Чтобы скрыть разницу расстояний, монахи по дороге незаметно уменьшаются. Выключите хитрость, и прыжок станет виден даже с отметки.', 'The staircase was invented by the Penroses, father and son, and made famous by Escher. To hide the change of distance the monks shrink a little on their way. Switch that trick off and the jump shows even from the mark.'),
      },
      params: {
        turn: { type: 'number', label: L('Поворот', 'Turn'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        pace: { type: 'number', label: L('Темп марша', 'Marching pace'), min: 0, max: 2.5, default: 0.9, unit: L('шаг/с', 'step/s'), digits: 1 },
        count: { type: 'number', label: L('Монахи', 'Monks'), min: 1, max: N, default: 7, step: 1, digits: 0 },
        dir: { type: 'enum', label: L('Направление', 'Direction'), default: 'up', options: [{ value: 'up', label: L('вверх', 'up') }, { value: 'down', label: L('вниз', 'down') }] },
        size: { type: 'bool', label: L('Хитрый рост', 'Size trick'), default: true },
        trace: { type: 'bool', label: L('След красного', 'Red trail'), default: false },
        sight: { type: 'bool', label: L('Лучи зрения', 'Sight lines'), default: false },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.markSpot(k);
    k.plinth(0.66, BASE, [0, 0, 0], { body: 'marbleGreen', top: 'marbleBlack' }); k.at(0, 0, 0, 0, 0.7, 0).label(L('ВСЁ ВЫШЕ И ВЫШЕ', 'EVER HIGHER'), [0, 0.24, 0.632], 0.042, { font: 'serif', weight: 700 });
    // altimeter of the red monk, fixed to the rim
    const a = k.at(-0.55, BASE, 0.2, 0, 0.5, 0); a.lathe('brass', [[0.045, 0], [0.045, 0.008], [0.016, 0.02], [0.009, 0.05]], [0, 0, 0], { seg: 28 }); a.rod('brass', [0, 0.03, 0], [0, 0.66, 0], 0.0045, 12); a.sphere('brass', 0.011, [0, 0.665, 0], 16); a.box('enamelCream', 0.036, 0.52, 0.004, [0.03, 0.35, 0], { bevel: 0.001 });
    for (let i = 0; i <= N; i++) a.box('black', i % 7 ? 0.01 : 0.018, 0.0016, 0.001, [0.017 + (i % 7 ? 0 : 0.004), 0.11 + (i / N) * 0.48, 0.0025], { bevel: 0 }); a.label('14', [0.038, 0.578, 0.0032], 0.018, { color: '#20160c' }); a.label('0', [0.038, 0.118, 0.0032], 0.018, { color: '#20160c' });
    this.addKit(k); const p = this.kit(); p.cyl('enamelRed', 0.013, 0.012, [0, 0, 0], { seg: 18 }); p.extrude('enamelRed', [[0, -0.006], [0.03, 0], [0, 0.006]], 0.003, [0.004, 0, 0.004], { bevel: 0.0005 }); this.pointer = p.build('pointer'); this.pointer.position.set(-0.55, BASE + 0.1, 0.2); this.pointer.rotation.y = 0.5; this.add(this.pointer);
    this.root.add(this.turn);
    // ideal staircase -> drawing -> room
    const M = sightMap(eyeAt([0, EYE, Z], [0, MID, 0]), Math.hypot(Z, EYE - MID)), D = Math.hypot(Z, EYE - MID), box = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
    for (const s of PLAN.steps) for (const q of [[-0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, -WALL, 0.5], [0.5, -WALL, -0.5]]) stairView([s.x + q[0], s.i * PLAN.rise + q[1], s.z + q[2]], ELEV).forEach((v, i) => { box[2 * i] = Math.min(box[2 * i], v); box[2 * i + 1] = Math.max(box[2 * i + 1], v); });
    const c = [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2, (box[4] + box[5]) / 2 + 0.2]; this.map = (p) => { const [u, v, w] = stairView(p, ELEV); return M((u - c[0]) * T, (v - c[1]) * T, (w - c[2]) * T); }; this.scaleAt = (p) => 1 / (1 + ((stairView(p, ELEV)[2] - c[2]) * T) / D);
    const faces: Face[] = [], mod = (i: number) => (i + N) % N;
    for (const s of PLAN.steps) {
      const y = s.i * PLAN.rise, b = boxFaces([s.x - 0.5, y - WALL, s.z - 0.5], [s.x + 0.5, y, s.z + 0.5]), hidden = new Set<number>(), side = (dx: number, dz: number) => (dx > 0 ? 0 : dx < 0 ? 1 : dz > 0 ? 4 : 5);
      for (const o of [1, -1]) { const t = PLAN.steps[s.i + o]; if (t && mod(s.i + o) === s.i + o) { const f = side(t.x - s.x, t.z - s.z); if (o > 0) hidden.add(f); else { hidden.add(f); faces.push({ p: riser(s, t, y), tag: 11 }); } } }
      for (const f of b) if (!hidden.has(f.tag)) { faces.push(f); if (f.tag !== 2 && f.tag !== 3) faces.push({ p: arch(s, y, f.tag), tag: 10 }); else if (f.tag === 2) faces.push({ p: [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, z]) => [s.x + x * 0.42, y + 0.004, s.z + z * 0.42] as P3), tag: 11 }); }
    }
    const tint = TSL.attribute('tint', 'vec3'), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 }), n = TSL.hash(TSL.floor(TSL.positionLocal.mul(900)).dot(TSL.vec3(1, 57, 113))); m.colorNode = tint.mul(n.mul(0.12).add(0.92)); m.emissiveNode = tint.mul(0.05);
    const col = new THREE.Color(), body = new FaceMesh(faces, m, (f) => col.set(TONE[f.tag])); body.update((p) => this.map(p)); this.add(body.mesh, this.turn);
    const s = this.kit(); for (const q of PLAN.steps) if (q.i % 2 === 0 || q.i === N - 1) { const e = this.map([q.x, q.i * PLAN.rise - WALL, q.z]); s.rod('brass', [e[0], BASE, e[2]], [e[0], e[1] + 0.004, e[2]], 0.0065, 12); s.lathe('brass', [[0.02, 0], [0.02, 0.004], [0.008, 0.014]], [e[0], BASE, e[2]], { seg: 18 }); } s.build('rods').children.slice().forEach((x) => this.turn.add(x));
    // monks: one merged figure, instanced
    const f = this.kit(), robe = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 }); robe.name = 'monk-robe';
    f.lathe(robe, [[0.0185, 0], [0.0195, 0.004], [0.017, 0.02], [0.0135, 0.042], [0.0125, 0.052], [0.0145, 0.06], [0.012, 0.068], [0.006, 0.072]], [0, 0, 0], { seg: 20, crease: 60 }); f.sphere(robe, 0.0118, [0, 0.0795, -0.001], 18); f.lathe(robe, [[0.0125, 0], [0.0122, 0.008], [0.006, 0.017], [0, 0.021]], [0, 0.076, -0.0035], { seg: 18, crease: 70, r: [-0.35, 0, 0] });
    f.box(robe, 0.02, 0.0075, 0.013, [0, 0.0475, 0.0125], { bevel: 0.003 }); const g = f.build('monk').children[0] as THREE.Mesh; this.monks = new THREE.InstancedMesh(g.geometry, robe, N); this.monks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.monks.castShadow = this.monks.receiveShadow = true; this.monks.frustumCulled = false;
    for (let i = 0; i < N; i++) this.monks.setColorAt(i, col.set(i ? (i % 2 ? 0xe8dcc0 : 0x24384e) : 0xb3200f)); this.add(this.monks, this.turn);
    this.trail = new Trails(1, 700, { width: 0.006, life: 34, additive: false }); this.trail.paint(0, 0xd8321a); this.trail.mesh.visible = false; this.add(this.trail.mesh, this.turn);
    this.sight = new Lines(40, { width: 0.004, additive: false }); this.sight.mesh.visible = false; this.add(this.sight.mesh);
    this.handWheel([0, 0.3, 0.71], L('повернуть лестницу', 'turn the staircase'), (r) => this.params.set('turn', ((this.num('turn') + (r * 180) / Math.PI * 1.2 + 540) % 360) - 180), 1.1);
    function riser(a: { x: number; z: number }, b: { x: number; z: number }, y: number): P3[] { const dx = b.x - a.x, dz = b.z - a.z, X = a.x + dx * 0.5, Q = a.z + dz * 0.5, w: P3[] = dx ? [[X, y - PLAN.rise, Q - 0.5], [X, y - PLAN.rise, Q + 0.5], [X, y, Q + 0.5], [X, y, Q - 0.5]] : [[X - 0.5, y - PLAN.rise, Q], [X + 0.5, y - PLAN.rise, Q], [X + 0.5, y, Q], [X - 0.5, y, Q]]; return (dx < 0 || dz > 0) === !!dz || dx < 0 ? w : w.reverse(); }
    function arch(a: { x: number; z: number }, y: number, tag: number): P3[] { const o: P3[] = [], e = 0.004, r = 0.27, y0 = y - WALL + 0.16, put = (u: number, h: number) => { const q = tag === 0 ? [0.5 + e, -u] : tag === 1 ? [-0.5 - e, u] : tag === 4 ? [u, 0.5 + e] : [-u, -0.5 - e]; o.push([a.x + q[0], h, a.z + q[1]]); }; put(-r, y0); put(r, y0); for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; put(r * Math.cos(t), y0 + 0.62 + r * Math.sin(t)); } return o; }
  }
  /** Ideal position of a monk at `s` steps (0..N). The dash along the line of sight happens in mid-air. */
  private place(s: number): { p: P3; dir: number } {
    const i = Math.floor(s) % N, f = s - Math.floor(s), a = PLAN.steps[i], next = PLAN.steps[i + 1], nx = next ? next.x : PLAN.steps[0].x + PLAN.dx, nz = next ? next.z : PLAN.steps[0].z + PLAN.dz, t = ease((f - 0.35) / 0.6), hop = Math.sin(Math.PI * t) * 0.16, p: P3 = [a.x + (nx - a.x) * t, (a.i + t) * PLAN.rise + hop, a.z + (nz - a.z) * t];
    if (!next) { const d = ease((t - 0.3) / 0.4); p[0] -= PLAN.dx * d; p[1] -= N * PLAN.rise * d; p[2] -= PLAN.dz * d; } return { p, dir: a.dir };
  }
  private drawSight(): void {
    const E = this.eye, s = this.sight.begin(), q = new THREE.Vector3(), l = PLAN.steps[0];
    for (const [x, z] of [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]]) for (const far of [0, 1]) { const p: P3 = [l.x + x + (far ? 0 : PLAN.dx), far ? 0 : N * PLAN.rise, l.z + z + (far ? 0 : PLAN.dz)]; q.set(...this.map(p)).applyMatrix4(this.turn.matrix); s.color(far ? 0x3f9ad8 : 0xe89a2c).move(E[0], E[1] - 0.003, E[2]).to(q.x, q.y, q.z); } s.end();
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'trace') { this.trail.clear(); this.trail.mesh.visible = this.params.bool('trace'); } if (key === 'sight') this.sight.mesh.visible = this.params.bool('sight'); if (key === 'size') this.trail.clear(); }
  protected onReset(): void { this.walk = 0; this.ang = 0; this.trail.clear(); this.trail.mesh.visible = this.sight.mesh.visible = false; }
  protected getState(): unknown { return { w: +this.walk.toFixed(2) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.w)) this.walk = s.w; }
  protected tick(dt: number): void {
    const d = this.params.str('dir') === 'up' ? 1 : -1, before = Math.floor(this.walk); this.walk = (this.walk + d * dt * this.num('pace') + N * 1000) % N;
    if (Math.floor(this.walk) !== before) this.ctx.audio.blip(this.monks.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.9, 0)), { freq: 420 + 40 * (Math.floor(this.walk) % 12), dur: 0.12, gain: 0.05, type: 'triangle' });
  }
  private m4 = new THREE.Matrix4(); private q4 = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0);
  protected frame(dt: number, info: FrameInfo): void {
    this.hold(dt); const want = (this.num('turn') * Math.PI) / 180, d = ((((want - this.ang + Math.PI) % TAU) + TAU) % TAU) - Math.PI; this.ang += d * (1 - Math.exp(-5 * dt)); this.turn.rotation.y = this.ang; this.turn.updateMatrix();
    const n = Math.round(this.num('count')), down = this.params.str('dir') === 'down'; this.monks.count = n;
    for (let j = 0; j < n; j++) {
      const s = (this.walk + (j * N) / n) % N, { p, dir } = this.place(s), w = this.map(p), k = this.params.bool('size') ? this.scaleAt(p) : 1, v = [[-1, 0], [0, -1], [1, 0], [0, 1]][dir], a = this.map([p[0] + v[0] * 0.2, p[1], p[2] + v[1] * 0.2]), yaw = Math.atan2(a[0] - w[0], a[2] - w[2]) + (down ? Math.PI : 0);
      this.m4.compose(new THREE.Vector3(...w), this.q4.setFromAxisAngle(this.up, yaw), new THREE.Vector3(k, k, k).multiplyScalar(1.45)); this.monks.setMatrixAt(j, this.m4);
      if (j === 0) { if (!this.paused && this.trail.mesh.visible) this.trail.push(0, w[0], w[1] + 0.05, w[2], this.time); const h = THREE.MathUtils.clamp(p[1] / (PLAN.rise * N), 0, 1); this.pointer.position.y = BASE + 0.11 + h * 0.48; if (Math.abs(h - this.wasRed) > 0.5) this.ctx.audio.blip(this.pointer.getWorldPosition(new THREE.Vector3()), { freq: 1500, dur: 0.6, gain: 0.08, slide: 0.35 }); this.wasRed = h; }
    }
    this.monks.instanceMatrix.needsUpdate = true; if (this.trail.mesh.visible) this.trail.flush(this.time); if (this.sight.mesh.visible && info.distance < 8) this.drawSight();
  }
}
