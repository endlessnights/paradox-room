import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';

const DELTA = 0.64, K = 0.405, T0 = 0.185, MAX = 9, RING = 0.36, TOP = 1.02;
/** One pair of horns: an almost closed ring that starts at the origin, opens along +y, lies in the xy plane; radius 1. */
function hornPair(rings: number, sides: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [], a0 = -0.12, a1 = Math.PI - DELTA;
  for (const s of [-1, 1]) { const base = pos.length / 3; for (let i = 0; i <= rings + 3; i++) { const f = Math.min(1, i / rings), a = a0 + (a1 - a0) * f, tail = i > rings ? (i - rings) / 3 : 0, r0 = T0 * (1 - 0.42 * f ** 1.4) * (1 + 0.22 * Math.exp(-((f - 1) ** 2) * 90)), r = r0 * Math.cos((tail * Math.PI) / 2), adv = r0 * 0.5 * Math.sin((tail * Math.PI) / 2), tx = s * Math.cos(a), ty = Math.sin(a), cx = s * Math.sin(a) + tx * adv, cy = 1 - Math.cos(a) + ty * adv;
    for (let j = 0; j <= sides; j++) { const b = (j / sides) * Math.PI * 2, c = Math.cos(b), z = Math.sin(b), nx = s * Math.sin(a) * c, ny = -Math.cos(a) * c, w = Math.sin((tail * Math.PI) / 2); pos.push(cx + nx * r, cy + ny * r, z * r); const n = new THREE.Vector3(nx * (1 - w) + tx * w, ny * (1 - w) + ty * w, z * (1 - w)).normalize(); nor.push(n.x, n.y, n.z); uvs.push(f, j / sides); } }
    for (let i = 0; i < rings + 3; i++) for (let j = 0; j < sides; j++) { const p = base + i * (sides + 1) + j, q = p + sides + 1; if (s < 0) idx.push(p, p + 1, q + 1, p, q + 1, q); else idx.push(p, q + 1, p + 1, p, q, q + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); return g;
}
/** Placement of the next pair on the left (-1) or right (+1) tip; the two pairs lie in perpendicular planes and hook into each other. */
function child(s: number): THREE.Matrix4 {
  const a = Math.PI - DELTA, t = new THREE.Vector3(s * Math.cos(a), Math.sin(a), 0), n = new THREE.Vector3(0, 0, 1), m = new THREE.Vector3().crossVectors(t, n), p = new THREE.Vector3(s * Math.sin(a), 1 - Math.cos(a), 0).addScaledVector(t, T0 * 0.12);
  const x = s > 0 ? n : m, z = new THREE.Vector3().crossVectors(x, t); return new THREE.Matrix4().makeBasis(x, t, z).scale(new THREE.Vector3(K, K, K)).setPosition(p);
}
const LEFT = child(-1), RIGHT = child(1);

/** Alexander's horned sphere, grown level by level, with an endless dive into the horns. */
export class HornedSphere extends Experiment {
  private hi!: THREE.InstancedMesh; private lo!: THREE.InstancedMesh; private grow = 0; private sig = ''; private body = new THREE.Group(); private loop!: THREE.Mesh; private loopAt = 0.15; private loopDir = 1; private spin = 0; private diveG = new THREE.Group(); private diveS = 0; private axis = new THREE.Vector3(); private ang = 0; private fix = new THREE.Vector3(); private watched = -1; private ball!: THREE.Mesh;
  constructor() {
    super({
      id: 'horned-sphere', wing: 'topology', title: L('Рогатая сфера', 'The horned sphere'), category: 'exact', size: { w: 1.3, d: 1.3, h: 2.5 }, console: { x: 1.05, z: 0.95, rot: -0.4 }, view: { x: -0.1, z: 2.1, look: 1.4 }, spot: 1.1,
      card: {
        summary: L('Джеймс Александер придумал эту сферу в 1924 году. Её рога бесконечно ветвятся и сцепляются, но никогда не соприкасаются. Сама она обычная сфера, а вот пространство вокруг неё завязано.', 'James Alexander invented this sphere in 1924. Its horns branch and hook into each other for ever but never touch. In itself it is an ordinary sphere, yet the space around it is tangled.'),
        change: L('Выращивайте рога уровень за уровнем. Клавиша V начинает бесконечное погружение в рога.', 'Grow the horns level by level. Press V for an endless dive into the horns.'),
        observe: L('Золотое кольцо скользит по рогу и не может его покинуть: впереди всегда следующая пара, зацепленная за соседнюю. У шара с любым конечным числом рогов снять кольцо можно, у предельной фигуры уже нет.', 'The golden ring slides along a horn and cannot leave it: ahead there is always the next pair, hooked into its neighbour. With any finite number of horns the ring could be freed, for the limit figure it never can.'),
        math: L('Предел вложений S² в R³, гомеоморфен сфере.\nВнешность не односвязна:\nπ₁(R³ \\ S) ≠ 0 и даже не конечно порождена\nПоэтому теорема Шёнфлиса, верная\nдля кривых на плоскости, в R³ нарушается.', 'A limit of embeddings of S² in R³,\nhomeomorphic to the sphere.\nIts outside is not simply connected:\nπ₁(R³ \\ S) ≠ 0, not even finitely generated\nSo the Schoenflies theorem, true for\ncurves in the plane, fails in R³.'),
        limits: L('Показано девять уровней, дальше рога мельче пылинки. При погружении картинка повторяется точно: каждая ветвь подобна целому.', 'Nine levels are shown, beyond that the horns are finer than dust. During the dive the picture repeats exactly, because every branch is similar to the whole.'),
      },
      params: {
        level: { type: 'number', label: L('Уровень', 'Level'), min: 0, max: MAX, default: 7, digits: 1 },
        ring: { type: 'bool', label: L('Кольцо', 'Ring'), default: true },
        speed: { type: 'number', label: L('Погружение', 'Dive speed'), min: -1, max: 1, default: 0.35, digits: 2 },
        rotate: { type: 'number', label: L('Вращение', 'Rotation'), min: -1, max: 1, default: 0.25, digits: 2 },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.plinth(0.42, 0.5, [0, 0, 0], { body: 'marbleGreen', top: 'marbleBlack' }); k.lathe('gold', [[0.16, 0.5], [0.165, 0.512], [0.13, 0.53], [0.15, 0.56], [0.2, 0.58], [0.205, 0.6], [0.19, 0.605]], [0, 0, 0], { seg: 64 }); this.addKit(k);
    const mat = () => { const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06 }); return m; };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.27, 64, 48), mat()); (this.ball.material as any).color.set(0x3a0a0c); this.ball.position.y = 0.79; this.ball.castShadow = this.ball.receiveShadow = true; this.body.add(this.ball);
    const mk = (g: THREE.BufferGeometry, n: number) => { const m = new THREE.InstancedMesh(g, mat(), n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); return m; }; this.hi = mk(hornPair(44, 20), 24); this.lo = mk(hornPair(12, 7), 1040); this.diveG.add(this.hi, this.lo); this.body.add(this.diveG); this.root.add(this.body);
    this.loop = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.0075, 10, 48), this.ctx.lib.get('gold')); this.loop.castShadow = true; this.body.add(this.loop); void TSL;
    // the dive is a spiral similarity about the fixed point of the left branch
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); LEFT.decompose(p, q, s); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); this.ang = 2 * Math.acos(Math.min(1, q.w)); this.axis.set(q.x, q.y, q.z).normalize(); const f = new THREE.Vector3(); for (let i = 0; i < 60; i++) f.applyMatrix4(LEFT); this.fix.copy(f);
    const g = new THREE.Object3D(); g.position.set(0, 1.3, 0); this.root.add(g); this.turnable(g, 0.6, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.body.rotation.y += a; });
    this.insideView = { label: L('Погружение в рога', 'Dive into the horns'), fov: 60, update: (cam, dt) => { this.watched = 4; this.diveS += dt * this.num('speed') * (this.paused ? 0 : 1) * this.speed; const f = this.body.localToWorld(this.fix.clone().multiplyScalar(RING).add(new THREE.Vector3(0, TOP, 0))), a = performance.now() * 0.00006; cam.position.copy(f).add(new THREE.Vector3(Math.sin(a) * 0.46, 0.2 + 0.1 * Math.sin(a * 1.7), Math.cos(a) * 0.46).applyQuaternion(this.root.quaternion)); cam.up.set(0, 1, 0); cam.lookAt(f); } };
    this.place(this.num('level'), 0); this.grow = this.num('level');
  }
  /** Fills the instance buffers. `up` = how many ancestors of the left branch are shown as well (used by the dive). */
  private place(level: number, up: number): void {
    const base = new THREE.Matrix4().makeTranslation(0, TOP, 0).scale(new THREE.Vector3(RING, RING, RING)), c = new THREE.Color(), A = new THREE.Color(0x5a0f10), B = new THREE.Color(0xc98a2a), M = new THREE.Matrix4(), g = new THREE.Vector3(); let h = 0, l = 0;
    const rec = (m: THREE.Matrix4, d: number, skip: number) => { const s = THREE.MathUtils.clamp(level - d, 0, 1); if (s <= 0) return; M.copy(m).scale(g.setScalar(Math.max(0.02, s))); c.copy(A).lerp(B, up ? 0.4 + 0.25 * Math.sin(d * 1.3) : Math.min(1, d / 5)); const big = d < (up ? 3 : 4); if (big && h < 24) { this.hi.setMatrixAt(h, M); this.hi.setColorAt(h++, c); } else if (l < 1040) { this.lo.setMatrixAt(l, M); this.lo.setColorAt(l++, c); } if (skip <= 0 || true) { rec(new THREE.Matrix4().multiplyMatrices(m, LEFT), d + 1, 0); rec(new THREE.Matrix4().multiplyMatrices(m, RIGHT), d + 1, 0); } };
    if (up) { // start from an ancestor, so that the surroundings are there when the dive wraps around
      const inv = LEFT.clone().invert(), m = base.clone(); for (let i = 0; i < up; i++) m.multiply(inv); const keep = level; level = 8 + up - 2; const deep = (mm: THREE.Matrix4, d: number, on: boolean) => { const dd = d - up; if (d > level || (!on && d > up + 5 && dd > 5)) return; c.copy(A).lerp(B, 0.5 + 0.5 * Math.sin((d % 2) * Math.PI)); if (d <= up + 2 && h < 24) { this.hi.setMatrixAt(h, mm); this.hi.setColorAt(h++, c.copy(A).lerp(B, 0.35)); } else if (l < 1040) { this.lo.setMatrixAt(l, mm); this.lo.setColorAt(l++, c.copy(A).lerp(B, 0.35)); } if (on || d - up < 6) { deep(new THREE.Matrix4().multiplyMatrices(mm, LEFT), d + 1, on); if (d >= up - 2) deep(new THREE.Matrix4().multiplyMatrices(mm, RIGHT), d + 1, false); } }; deep(m, 0, true); level = keep;
    } else rec(base, 0, 0);
    for (const [m, n] of [[this.hi, h], [this.lo, l]] as const) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.visible = n > 0; }
  }
  protected onParam(_k: string, _v: ParamValue): void {}
  protected onReset(): void { this.spin = 0; this.diveS = 0; this.loopAt = 0.15; }
  protected tick(dt: number): void { this.loopAt += this.loopDir * dt * 0.12; if (this.loopAt > 0.93) { this.loopDir = -1; this.ctx.audio.blip(this.loop.getWorldPosition(new THREE.Vector3()), { freq: 2100, dur: 0.15, gain: 0.05 }); } if (this.loopAt < 0.1) this.loopDir = 1; if (this.watched < 0) this.body.rotation.y += this.num('rotate') * dt; }
  protected frame(dt: number, _i: FrameInfo): void {
    this.watched--; const dive = this.watched >= 0; this.spin *= Math.exp(-dt * 1.4); this.body.rotation.y += this.spin * 0.5 * dt; this.grow += THREE.MathUtils.clamp(this.num('level') - this.grow, -dt * 2, dt * 1.2); const sig = dive ? 'dive' : this.grow.toFixed(2); if (sig !== this.sig) { this.sig = sig; this.place(this.grow, dive ? 4 : 0); }
    this.ball.visible = !dive; this.loop.visible = !dive && this.params.bool('ring') && this.grow > 0.95; if (this.loop.visible) { const a = -0.12 + (Math.PI - DELTA + 0.12) * this.loopAt, r = RING; this.loop.position.set(Math.sin(a) * r, TOP + (1 - Math.cos(a)) * r, 0); this.loop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(a), Math.sin(a), 0)); this.loop.scale.setScalar(1 - 0.36 * this.loopAt ** 1.4); }
    if (dive) { const s = this.diveS - Math.floor(this.diveS), f = this.fix.clone().multiplyScalar(RING).add(new THREE.Vector3(0, TOP, 0)), q = new THREE.Quaternion().setFromAxisAngle(this.axis, -this.ang * s), k = K ** -s; this.diveG.quaternion.copy(q); this.diveG.scale.setScalar(k); this.diveG.position.copy(f).sub(f.clone().multiplyScalar(k).applyQuaternion(q)); } else { this.diveG.position.set(0, 0, 0); this.diveG.quaternion.identity(); this.diveG.scale.setScalar(1); }
  }
}
