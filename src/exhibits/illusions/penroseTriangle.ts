import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { Lines, Rods } from '../../visual/lines';
import { eyeAt, iso, sightMap, tribar, tribarPath, tribarRamp, type P3, type TribarFace } from '../../science/perspective';
import { EYE, FaceMesh, SpotExhibit } from './common';

const NB = 6, A = 0.232, DIST = 3.05, MID = 1.5, SIDE = Math.sqrt(2 / 3) * NB * A, TAU = Math.PI * 2;
const TONES: Record<number, number> = { 0: 0x16273d, 1: 0x2a3b50, 2: 0xd9b56e, 3: 0x7a5a38, 4: 0x9c3417, 5: 0x5c3222, [-1]: 0xd9a441 };

/** Three beams that close into an impossible triangle for one eye. */
export class PenroseTriangle extends SpotExhibit {
  private body!: FaceMesh; private turn = new THREE.Group(); private rods!: Rods; private sight!: Lines; private ball!: THREE.Mesh;
  private bend = 0; private depth = 0; private built = [NaN, NaN]; private t = 0; private ang = 0; private faces: TribarFace[] = [];
  private map!: (u: number, v: number, w: number) => P3;

  constructor() {
    super({
      id: 'penrose-triangle', wing: 'illusions', title: L('Треугольник Пенроуза', 'The Penrose triangle'), category: 'exact', size: { w: 2.1, d: 2.2, h: 2.45 }, view: { x: 0, z: DIST, look: MID }, console: { x: 1.55, z: 1.35, rot: -0.35 },
      card: {
        summary: L('Три прямых бруса соединены под прямым углом и всё же замыкаются в треугольник. С латунной отметки так и есть. Сделайте шаг в сторону, и треугольник раскроется.', 'Three straight beams meet at right angles and still close into a triangle. From the brass mark it is so. Take one step aside and the triangle falls open.'),
        change: L('Поверните скульптуру. Переключите устройство: разомкнутое или изогнутое. Меняйте глубину: с отметки вы этого даже не заметите.', 'Turn the sculpture. Switch the construction: open or bent. Change the depth: from the mark you will not even notice.'),
        observe: L('Золотистые срезы видны отовсюду, кроме отметки: их плоскости проходят точно через ваш глаз. Шарик каждый круг ныряет вглубь вдоль луча зрения, а кажется, что он просто катится.', 'The golden cuts can be seen from everywhere except the mark: their planes pass exactly through your eye. Once per lap the ball dives along the line of sight, yet it seems to roll on.'),
        math: L('Точка рисунка (u, v) на глубине w:\nP = E + (u·r + v·u₀ + D·f) / (1 + k·w/D)\nОбраз из глаза E не зависит от w,\nпоэтому глубину можно выбирать свободно.\nКонец цепочки ближе начала на √3·n·a·k', 'Drawing point (u, v) at depth w:\nP = E + (u·r + v·u₀ + D·f) / (1 + k·w/D)\nThe image from the eye E ignores w,\nso the depth can be chosen freely.\nThe end is nearer than the start by √3·n·a·k'),
        limits: L('Расчёт верен для одного глаза на высоте 1,66 м. Двумя глазами вблизи подвох заметен: поэтому такие скульптуры смотрят издали или через объектив.', 'The construction is exact for one eye at 1.66 m. With two eyes at close range the trick shows, which is why such sculptures are viewed from afar or through a lens.'),
      },
      params: {
        turn: { type: 'number', label: L('Поворот', 'Turn'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        build: { type: 'enum', label: L('Устройство', 'Construction'), default: 'open', options: [{ value: 'open', label: L('разомкнут', 'open') }, { value: 'bent', label: L('изогнут', 'bent') }] },
        depth: { type: 'number', label: L('Глубина', 'Depth'), min: 0.15, max: 0.85, default: 0.5, digits: 2 },
        ball: { type: 'number', label: L('Шарик', 'Ball speed'), min: 0, max: 1.5, default: 0.4, unit: L('м/с', 'm/s'), digits: 2 },
        sight: { type: 'bool', label: L('Лучи зрения', 'Sight lines'), default: false },
        spin: { type: 'bool', label: L('Вращать', 'Rotate'), default: false },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); this.markSpot(k);
    k.plinth(0.98, 0.3, [0, 0, 0], { body: 'marbleBlack', top: 'marbleBlack' }); k.lathe('brass', [[0.86, 0.3], [0.86, 0.306], [0.835, 0.306], [0.835, 0.3]], [0, 0, 0], { seg: 96 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, big = i % 6 === 0, r = 0.91; k.box('brass', 0.004, 0.0015, big ? 0.05 : 0.025, [Math.sin(a) * r, 0.3012, Math.cos(a) * r], { r: [0, a, 0], bevel: 0 }); }
    k.at(0, 0, 0, 0, 0.55, 0).label(L('ВОЗМОЖЕН ТОЛЬКО ОТСЮДА', 'POSSIBLE ONLY FROM HERE'), [0, 0.17, 0.936], 0.045, { font: 'serif', weight: 700 });
    this.addKit(k);
    this.root.add(this.turn); const d = this.kit(); d.lathe('steelDark', [[0.83, 0.302], [0.83, 0.318], [0.815, 0.326], [0, 0.326]], [0, 0, 0], { seg: 96 }); d.box('brass', 0.012, 0.004, 0.16, [0, 0.327, 0.72], { bevel: 0.001 }); d.build('disc').children.forEach((m) => this.turn.add(m.clone()));
    this.map = sightMap(eyeAt([0, EYE, DIST], [0, MID, 0]), DIST, 1);
    this.faces = tribar(NB); const c = new THREE.Color(), m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.25 }); const tint = TSL.attribute('tint', 'vec3'); m.colorNode = tint; m.emissiveNode = tint.mul(0.04);
    this.body = new FaceMesh(this.faces, m, (f) => c.set(TONES[f.tag])); this.body.mesh.receiveShadow = false; this.add(this.body.mesh, this.turn);
    this.rods = new Rods(12, { metal: 1, rough: 0.22, detail: 20 }); this.add(this.rods.mesh, this.turn);
    this.sight = new Lines(64, { width: 0.006, additive: false }); this.add(this.sight.mesh); this.sight.mesh.visible = false;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.052, 40, 26), this.ctx.lib.get('gold')); this.ball.castShadow = true; this.add(this.ball, this.turn);
    this.depth = this.num('depth'); this.shape();
    this.handWheel([0, 0.22, 1.04], L('повернуть скульптуру', 'turn the sculpture'), (r) => this.params.set('turn', ((this.num('turn') + (r * 180) / Math.PI * 1.2 + 540) % 360) - 180), 1.1);
  }
  /** Ideal cube coordinates to the room. `lift` adds depth towards the eye, in cubes. */
  private at(p: P3, beam: number, lift = 0): P3 {
    const [u, v, w] = iso(p), H = Math.sqrt(3) * NB; return this.map(u * A - SIDE / 2, v * A - SIDE * 0.433, (w + lift - this.bend * H * tribarRamp(p, beam, NB) - ((1 - this.bend) * H) / 2 - this.bend * 0.9) * A * this.depth);
  }
  private shape(): void {
    this.body.update((p, f) => this.at(p, (f as TribarFace).beam)); this.built = [this.bend, this.depth];
    const steel = new THREE.Color(0xb9bec4), brass = new THREE.Color(0xd9a84e); let i = 0;
    for (const [p, b] of [[[0.1, -0.35, -0.35], 0], [[NB - 0.1, -0.35, -0.35], 0], [[NB - 0.35, NB - 0.35, NB + 0.1], 2]] as [P3, number][]) { const q = this.at(p, b); const r = Math.min(1, 0.78 / Math.hypot(q[0], q[2])); this.rods.set(i, q[0] * r, 0.32, q[2] * r, q[0], q[1], q[2], 0.013); this.rods.color(i++, steel); this.rods.set(i, q[0] * r, 0.32, q[2] * r, q[0] * r, 0.35, q[2] * r, 0.04, 0.026); this.rods.color(i++, brass); }
    this.rods.count = i; this.rods.flush();
  }
  private drawSight(): void {
    const E = this.eye, s = this.sight.begin(), far = new THREE.Color(0xffb050), q = new THREE.Vector3();
    for (const o of [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [0, 0, 0.5]] as P3[]) {
      const a = this.at([NB + o[0], NB + o[1], NB + o[2]], 2), b = this.at(o, 0); q.set(...a).applyMatrix4(this.turn.matrix); s.color(far).move(E[0], E[1] - 0.004, E[2], 0).to(q.x, q.y, q.z, 0.5); q.set(...b).applyMatrix4(this.turn.matrix); s.color(0x5fc4ff).move(E[0], E[1] - 0.004, E[2], 0).to(q.x, q.y, q.z, 1);
    } s.end();
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'sight') this.sight.mesh.visible = this.params.bool('sight'); }
  protected onReset(): void { this.t = 0; this.ang = 0; this.sight.mesh.visible = false; }
  protected getState(): unknown { return { t: +this.t.toFixed(3) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.t)) this.t = s.t; }

  protected tick(dt: number): void {
    const was = this.t * NB; this.t = (this.t + (this.num('ball') * dt) / SIDE) % 3; const q = this.t * NB;
    if (was < 1.1 && q >= 1.1 && this.bend < 0.5) this.ctx.audio.blip(this.ball.getWorldPosition(new THREE.Vector3()), { freq: 880, dur: 0.5, gain: 0.1, slide: 0.6 });
    if (this.params.bool('spin')) this.params.set('turn', ((this.num('turn') + dt * 22 + 540) % 360) - 180);
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-5 * dt), goal = this.params.str('build') === 'bent' ? 1 : 0;
    this.bend += (goal - this.bend) * (1 - Math.exp(-2.2 * dt)); if (Math.abs(goal - this.bend) < 0.002) this.bend = goal; this.depth += (this.num('depth') - this.depth) * k; if (Math.abs(this.depth - this.num('depth')) < 0.001) this.depth = this.num('depth');
    if (this.built[0] !== this.bend || this.built[1] !== this.depth) this.shape();
    const want = (this.num('turn') * Math.PI) / 180, d = ((((want - this.ang + Math.PI) % TAU) + TAU) % TAU) - Math.PI; this.ang += d * k; this.turn.rotation.y = this.ang; this.turn.updateMatrix();
    // the ball hugs the front edge of the beams; over the notch it changes from the near end to the far beginning
    const { p, beam } = tribarPath(this.t, NB), q = this.t * NB, H = Math.sqrt(3) * NB * (1 - this.bend), j = q < 1.6 ? 1 - Math.min(1, Math.max(0, (q - 1) / 0.45)) : 0, lift = Math.sqrt(3) / 2 + 0.052 / A + H * j * j * (3 - 2 * j);
    this.ball.position.set(...this.at(p, beam, lift)); this.ball.visible = this.num('ball') > 0.001;
    if (this.sight.mesh.visible && info.distance < 9) this.drawSight();
  }
}
