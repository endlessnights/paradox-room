import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { census, field, type Maze } from '../../science/labyrinth';
import { Sparks } from '../../visual/lines';
import { RaySolid, studio } from '../../visual/raymarch';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write } from './common';

const { uniform, vec2, vec3, vec4, float, sin, cos, abs, max, length, mix, select, smoothstep, fract, dot, exp } = TSL;
const SIZE = 1.2, CY = 1.62, SWARM = 70, KINDS: Maze[] = ['gyroid', 'primitive', 'diamond'];

/** One wall that divides space into two endless mazes which never meet. */
export class Gyroid extends Experiment {
  private w = uniform(new THREE.Vector3(1, 0, 0)); private c = uniform(0); private k = uniform(12); private thick = uniform(0.02); private cut = uniform(0.6); private round = uniform(1); private solid = uniform(0, 'int'); private body!: RaySolid; private sparks!: Sparks; private pos: THREE.Vector3[] = []; private vel: THREE.Vector3[] = []; private goal = new THREE.Vector3(1, 0, 0); private spin = 0.5; private screen!: Screen; private info = { share: 0.5, area: 3.09 }; private stale = 0; private inner = 0; private lamp = uniform(0); private fly = { p: new THREE.Vector3(), v: new THREE.Vector3(0.3, 0.2, 1), q: new THREE.Quaternion(), look: new THREE.Vector3(0.6, 0.5, 0.62).normalize(), aim: new THREE.Vector3(0, 0, 1), wait: 0 };

  constructor() {
    super({
      id: 'gyroid', wing: 'mathart', title: L('Стена между двумя лабиринтами', 'The wall between two mazes'), category: 'exact', size: { w: 1.7, d: 1.5, h: 2.5 }, console: { x: 1.32, z: 0.95, rot: -0.42 }, view: { x: -0.12, z: 2.15, look: 1.45 }, spot: 0.4,
      card: {
        summary: L('Это одна гладкая стена без края и без самопересечений. Она делит всё пространство на два лабиринта. Из любого места первого можно дойти до любого другого места первого, но попасть во второй нельзя никогда. Из таких стен сделаны крылья некоторых бабочек.', 'This is a single smooth wall with no edge and no self-crossing. It divides all of space into two mazes. From any place in the first you can walk to any other place in the first, but never into the second. The wings of some butterflies are built of such walls.'),
        change: L('Выберите одну из трёх стен. Отдайте одному лабиринту больше места. Разрежьте куб и загляните, а ещё лучше влетите внутрь.', 'Choose one of three walls. Give one maze more room. Cut the block open and look in, or better, fly inside.'),
        observe: L('Золотые огоньки живут в одном лабиринте, синие в другом, и они ни разу не встретятся. Если отдать одному слишком много, стена рвётся на отдельные пузыри. Гироид открыл в 1970 году инженер НАСА Алан Шён.', 'Golden lights live in one maze, blue ones in the other, and they never meet. If one maze gets too much, the wall breaks into separate bubbles. The gyroid was found in 1970 by Alan Schoen, a NASA engineer.'),
        math: L('Гироид:\nsin x·cos y + sin y·cos z + sin z·cos x = c\nP Шварца:\ncos x + cos y + cos z = c\nD Шварца: то же для алмазной решётки\nПри c = 0 лабиринты равны\nСредняя кривизна H ≈ 0', 'Gyroid:\nsin x·cos y + sin y·cos z + sin z·cos x = c\nSchwarz P:\ncos x + cos y + cos z = c\nSchwarz D: the same on a diamond lattice\nAt c = 0 both mazes are equal\nMean curvature H ≈ 0'),
        limits: L('Настоящие минимальные поверхности чуть отличаются от этих формул, для гироида меньше чем на процент ширины ячейки. Переход от одной стены к другой здесь простое смешение формул, а не изгиб Бонне.', 'The true minimal surfaces differ slightly from these formulas, for the gyroid by less than a percent of the cell. The change from one wall to another is a plain blend of formulas here, not the Bonnet bending.'),
      },
      params: {
        wall: { type: 'enum', label: L('Стена', 'Wall'), default: 'gyroid', options: [{ value: 'gyroid', label: L('гироид', 'gyroid') }, { value: 'primitive', label: L('Шварц P', 'Schwarz P') }, { value: 'diamond', label: L('Шварц D', 'Schwarz D') }] },
        level: { type: 'number', label: L('Делёж места', 'Share'), min: -1.3, max: 1.3, default: 0, digits: 2 },
        cells: { type: 'number', label: L('Ячейки', 'Cells'), min: 1, max: 4, default: 2, digits: 1 },
        thick: { type: 'number', label: L('Толщина', 'Thickness'), min: 4, max: 60, default: 16, unit: ' мм', digits: 0 },
        cut: { type: 'number', label: L('Разрез', 'Section'), min: 0, max: 1, default: 0.22, digits: 2 },
        show: { type: 'enum', label: L('Показать', 'Show'), default: 'wall', options: [{ value: 'wall', label: L('стену', 'the wall') }, { value: 'one', label: L('лабиринт 1', 'maze 1') }, { value: 'two', label: L('лабиринт 2', 'maze 2') }] },
        shape: { type: 'enum', label: L('Обрезать', 'Trim to'), default: 'ball', options: [{ value: 'ball', label: L('шар', 'ball') }, { value: 'cube', label: L('куб', 'cube') }] },
        lights: { type: 'bool', label: L('Огоньки', 'Lights'), default: true },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.plinth(0.46, 0.8, [0, 0, 0], { body: 'walnut', trim: 'brass', top: 'marbleBlack' }); k.collider('cylinder', [0, 0.4, 0], [0.5, 0.8, 0]); k.collider('cylinder', [0, CY, 0], [0.62, 1.3, 0]); k.lathe('brass', [[0.2, 0.8], [0.2, 0.812], [0.12, 0.828], [0.04, 0.85], [0.034, 0.9], [0.06, 0.93], [0.21, 0.975], [0.26, 1.005], [0.262, 1.02]], [0, 0, 0], { seg: 64 });
    screenCase(k, 0.62, 0.2, [0, 0.46, 0.5], [-0.16, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.addKit(k); this.screen = new Screen(0.62, 0.2, 1400, 8); this.screen.mesh.position.set(0, 0.4603, 0.503); this.screen.mesh.rotation.x = -0.16; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const G = (p: N) => { const s = sin(p).toVar(), c = cos(p).toVar(), w = this.w, g = vec4(dot(s, c.yzx), c.x.mul(c.y).sub(s.z.mul(s.x)), c.y.mul(c.z).sub(s.x.mul(s.y)), c.z.mul(c.x).sub(s.y.mul(s.z))), P = vec4(c.x.add(c.y).add(c.z), s.negate()), sx = s.x, sy = s.y, sz = s.z, cx = c.x, cy = c.y, cz = c.z, D = vec4(sx.mul(sy).mul(sz).add(sx.mul(cy).mul(cz)).add(cx.mul(sy).mul(cz)).add(cx.mul(cy).mul(sz)), cx.mul(sy).mul(sz).add(cx.mul(cy).mul(cz)).sub(sx.mul(sy).mul(cz)).sub(sx.mul(cy).mul(sz)), sx.mul(cy).mul(sz).sub(sx.mul(sy).mul(cz)).add(cx.mul(cy).mul(cz)).sub(cx.mul(sy).mul(sz)), sx.mul(sy).mul(cz).sub(sx.mul(cy).mul(sz)).sub(cx.mul(sy).mul(sz)).add(cx.mul(cy).mul(cz))); return g.mul(w.x).add(P.mul(w.y)).add(D.mul(w.z)); };
    const R = SIZE / 2 - 0.02, hull = (p: N) => { const b = abs(p).sub(R * 0.86).toVar(); return max(mix(max(b.x, max(b.y, b.z)), length(p).sub(R), this.round), p.z.sub(this.cut)); };
    const map = (p: N) => { const f = G(p.mul(this.k)).toVar(), o = f.x.sub(this.c), g = mix(length(f.yzw).max(0.62), float(1.78), smoothstep(0.02, 0.5, abs(o))), s = o.div(g.mul(this.k)).toVar(), wall = select(this.solid.equal(0), abs(s).sub(this.thick), select(this.solid.equal(1), s.add(this.thick), s.negate().add(this.thick))), h = hull(p); return vec2(max(wall, h), s); };
    this.body = new RaySolid({ size: [SIZE, SIZE, SIZE], map, steps: 110, relax: 0.92, aoScale: 0.03, shade: (h) => {
      const gold = vec3(0.46, 0.2, 0.035), blue = vec3(0.008, 0.085, 0.16), ivory = vec3(0.36, 0.29, 0.2), face = smoothstep(0.0025, 0.0012, abs(hull(h.p))), base = select(h.trap.greaterThan(0), gold, blue), q = h.p.mul(this.k).div(Math.PI / 2), fine = abs(fract(q.x.add(q.y).add(q.z)).sub(0.5)), tint = base.mul(smoothstep(0.02, 0.06, fine).mul(0.16).add(0.84)), edge = select(this.solid.equal(0), ivory, ivory.mul(0.5).add(base.mul(0.6)));
      const col = mix(tint, edge, face).mul(mix(float(1), smoothstep(0.02, 0.07, abs(fract(h.p.z.mul(this.k).mul(1.2732)).sub(0.5))).mul(0.7).add(0.3), this.lamp)), near = dot(h.n, h.v).max(0); return studio(h.n, h.v, col, { ao: h.ao, shadow: h.shadow, gloss: 0.75, power: 0.8 }).add(col.mul(near.mul(0.9).add(0.08)).mul(exp(h.t.mul(-2.6))).mul(this.lamp).mul(GLOW));
    } }); this.body.mesh.position.y = CY; this.root.add(this.body.mesh);
    this.sparks = new Sparks(SWARM * 2, { minPx: 0 }); this.body.mesh.add(this.sparks.mesh); for (let i = 0; i < SWARM * 2; i++) { this.pos.push(new THREE.Vector3().randomDirection().multiplyScalar(R * Math.cbrt(Math.random()))); this.vel.push(new THREE.Vector3().randomDirection()); }
    this.turnable(this.body.mesh, 0.58, L('Повернуть', 'Turn'), (a) => { this.spin += a; }, { reach: 4 });
    this.insideView = { label: L('Влететь в лабиринт', 'Fly into the maze'), fov: 82, update: (cam: THREE.PerspectiveCamera, dt: number) => {
      const F = this.fly, m = this.body.mesh; if ((F.wait -= dt) < 0) { F.wait = 0.35; let best = -1; for (let i = 0; i < 48; i++) { const d = i ? new THREE.Vector3().randomDirection() : F.look.clone(); let l = 0; for (; l < 0.6; l += 0.02) { _b.copy(F.p).addScaledVector(d, l); if (_b.length() > 0.5 || this.level(_b) > -0.12) break; } const s = l * (1 + 0.75 * d.dot(F.look)) * (i ? 1 : 1.15); if (s > best) { best = s; F.aim.copy(d); } } }
      F.look.lerp(F.aim, Math.min(1, dt * 1.1)).normalize(); F.v.lerp(F.look, Math.min(1, dt * 2)); this.drift(F.p, F.v, dt * 0.5, -1, 0.42); cam.position.copy(m.localToWorld(_b.copy(F.p))); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.position, m.localToWorld(F.p.clone().add(F.look)), new THREE.Vector3(0, 1, 0))); F.q.slerp(q, Math.min(1, dt * 2.5)); cam.quaternion.copy(F.q); this.inner = 0.3; } } as any;
  }
  private level(p: THREE.Vector3): number { const k = this.k.value as number, w = this.w.value as THREE.Vector3; let f = 0; KINDS.forEach((m, i) => { const q = w.getComponent(i); if (q > 1e-3) f += field(m, p.x * k, p.y * k, p.z * k)[0] * q; }); return f - (this.c.value as number); }
  /** Moves a point along a maze: side −1 stays where f < c. */
  private drift(p: THREE.Vector3, v: THREE.Vector3, dt: number, side: number, limit: number): void {
    const k = this.k.value as number, w = this.w.value as THREE.Vector3; let f = 0, x = 0, y = 0, z = 0; KINDS.forEach((m, i) => { const q = w.getComponent(i); if (q < 1e-3) return; const r = field(m, p.x * k, p.y * k, p.z * k); f += r[0] * q; x += r[1] * q; y += r[2] * q; z += r[3] * q; });
    const g = Math.hypot(x, y, z) || 1, d = (f - (this.c.value as number)) * side, want = 0.75; if (d < want) v.addScaledVector(_a.set(x, y, z).multiplyScalar(side / g), dt * (want - d) * 16); v.x += (Math.random() - 0.5) * dt * 3; v.y += (Math.random() - 0.5) * dt * 3; v.z += (Math.random() - 0.5) * dt * 3; const r = p.length(); if (r > limit) v.addScaledVector(p, (-dt * 9 * (r - limit + 0.05)) / r); v.normalize(); p.addScaledVector(v, dt * 0.2); if (d < -0.05) p.addScaledVector(_a, 0.004);
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'level' || k === 'wall') this.stale = 0.25; }
  protected onReset(): void { this.spin = 0.5; this.fly.p.set(0, 0, 0); this.stale = 0; }
  protected tick(dt: number, info: FrameInfo): void { this.spin += dt * 0.09; if (!this.params.bool('lights') || info.distance > 9) return; this.pos.forEach((p, i) => this.drift(p, this.vel[i], dt, i < SWARM ? 1 : -1, 0.5)); }
  protected onQuality(): void { this.body.steps.value = Math.round(Math.max(60, Math.min(140, this.ctx.quality.raySteps * 1.1))); }
  protected frame(dt: number, info: FrameInfo): void {
    this.body.mesh.rotation.y = this.spin; const kind = this.params.str('wall') as Maze; this.goal.set(kind === 'gyroid' ? 1 : 0, kind === 'primitive' ? 1 : 0, kind === 'diamond' ? 1 : 0); (this.w.value as THREE.Vector3).lerp(this.goal, Math.min(1, dt * 1.6)); const inside = this.inner > 0; this.inner -= dt; this.lamp.value = inside ? 1 : 0; this.c.value += (this.num('level') - this.c.value) * Math.min(1, dt * 6); this.k.value = ((inside ? Math.max(2.6, this.num('cells')) : this.num('cells')) * Math.PI * 2) / (SIZE * 0.92); this.thick.value = this.num('thick') / 2000; this.cut.value = inside ? 0.65 : 0.62 - this.num('cut') * 1.15; this.round.value += ((this.params.str('shape') === 'ball' && !inside ? 1 : 0) - this.round.value) * Math.min(1, dt * 4); this.solid.value = ['wall', 'one', 'two'].indexOf(this.params.str('show'));
    const on = this.params.bool('lights'); this.sparks.mesh.visible = on; if (on) { const a = new THREE.Color(0xff9a20), b = new THREE.Color(0x2a90ff); this.pos.forEach((p, i) => { const r = p.length() < 0.55 && p.z < (this.cut.value as number) - 0.01 ? 0.011 : 0; this.sparks.set(i, p.x, p.y, p.z, r); this.sparks.color(i, i < SWARM ? a : b); }); this.sparks.count = this.pos.length; this.sparks.flush(); }
    if ((this.stale -= dt) < 0) { this.stale = 1e9; this.info = census(kind, this.num('level'), 60); this.screen.invalidate(); }
    this.screen.draw(dt, (g, W, H) => {
      const s = this.info.share, x = W * 0.05, w = W * 0.9; g.fillStyle = INK.blue; g.fillRect(x, H * 0.1, w * s, H * 0.2); g.fillStyle = INK.amber; g.fillRect(x + w * s, H * 0.1, w * (1 - s), H * 0.2); write(g, `${(s * 100).toFixed(0)} %`, x + W * 0.015, H * 0.205, H * 0.14, '#ffffff', { weight: 700 }); write(g, `${((1 - s) * 100).toFixed(0)} %`, x + w - W * 0.015, H * 0.205, H * 0.14, '#1a1206', { weight: 700, align: 'right' });
      write(g, this.info.area.toFixed(2), W * 0.05, H * 0.54, H * 0.27, INK.white, { weight: 700 }); write(g, t(L('площадь стены в ячейке 1 × 1 × 1', 'area of the wall in a cell 1 × 1 × 1')), W * 0.05, H * 0.84, H * 0.11, INK.text); write(g, t(kind === 'gyroid' ? L('Шён, 1970', 'Schoen, 1970') : L('Шварц, 1865', 'Schwarz, 1865')), W * 0.95, H * 0.56, H * 0.15, INK.teal, { align: 'right' });
    }, info.distance < 5);
  }
  protected onDispose(): void { this.body.dispose(); this.sparks.dispose(); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
