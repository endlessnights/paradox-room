import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { PRIMES, room, type Plan } from '../../science/hilbert';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write, type V3 } from './common';

const Q = 0.845, W0 = 0.6, H0 = 0.8, D0 = 0.46, ROOMS = 46, LEFT = -1.72, BASE = 0.98, VX = LEFT + W0 / (1 - Q), VY = 1.42, FRONT = 0.2, BUSES = 6, SEATS = 36, QB = 0.9, TALL = 0.23;
/** Coats: old guests, the lone newcomer, then the buses. */
const COATS = [0xb08a4a, 0xd02818, 0x1f6fb0, 0x2e8a4a, 0x8a3fa0, 0xc86a1a, 0x1a9a98, 0xb03060];
interface Guest { kind: number; seat: number; room: number; from: V3; s0: number; to: number; t: number; wait: number; path: 0 | 1 | 2; out: boolean }

/** A hotel with infinitely many rooms: full, and yet there is always space. */
export class HilbertHotel extends Experiment {
  private guests: Guest[] = []; private bodies!: THREE.InstancedMesh; private heads!: THREE.InstancedMesh; private screen!: Screen; private rule = 0; private busy = 0; private idle = 4; private stage = 0; private lamps!: THREE.InstancedMesh; private clock = 0;

  constructor() {
    super({
      id: 'hilbert-hotel', wing: 'mathart', title: L('Мест нет, заходите', 'No vacancies, come in'), category: 'exact', size: { w: 4.1, d: 1.3, h: 2.3 }, console: { x: 2.5, z: 0.95, rot: -0.45 }, view: { x: -0.15, z: 2.35, look: 1.3 }, spot: 0.8,
      card: {
        summary: L('В этой гостинице бесконечно много номеров, и все заняты. Приходит ещё один гость. Портье просит каждого перейти в соседний номер, и первый освобождается. Так можно принять даже автобус, в котором бесконечно много людей.', 'This hotel has infinitely many rooms, and all are taken. One more guest arrives. The porter asks everybody to move to the next room, and the first one becomes free. In this way even a bus with infinitely many people can be taken in.'),
        change: L('Впустите одного гостя. Потом целый автобус. Потом бесконечно много таких автобусов. Для них есть два способа расселить всех, сравните.', 'Let in a single guest. Then a whole bus. Then infinitely many such buses. There are two ways to accommodate them, compare.'),
        observe: L('Никто не остался на улице, и никто не делит номер. С простыми числами часть номеров ещё и пустует: 1, 6, 10, 12… По диагонали заняты все. Значит, все эти бесконечности одинаковы. А вот точек на отрезке больше: их уже не расселить.', 'Nobody is left outside and nobody shares a room. With prime numbers many rooms even stay empty: 1, 6, 10, 12… With diagonals every room is taken. So all these infinities are equal. But there are more points on a line segment: those can no longer be accommodated.'),
        math: L('Гость: n > n + 1, новый в номер 1\nАвтобус: n > 2n, место k > 2k − 1\nВсе автобусы:\n  n > 2ⁿ, автобус m, место k > pₘᵏ\n  p = 3, 5, 7, 11, …\nили по диагоналям m + k = const\nℵ₀ + 1 = 2·ℵ₀ = ℵ₀·ℵ₀ = ℵ₀', 'Guest: n > n + 1, newcomer to room 1\nBus: n > 2n, seat k > 2k − 1\nAll buses:\n  n > 2ⁿ, bus m, seat k > pₘᵏ\n  p = 3, 5, 7, 11, …\nor along diagonals m + k = const\nℵ₀ + 1 = 2·ℵ₀ = ℵ₀·ℵ₀ = ℵ₀'),
        limits: L('Построено 46 номеров, последний меньше крупинки соли. Гости за ними подразумеваются. В настоящей гостинице переселение длилось бы вечно, здесь все идут одновременно, и дальние успевают потому, что им идти меньше.', 'Forty-six rooms are built, the last one is smaller than a grain of salt. Guests beyond them are implied. In a real hotel the move would take forever; here all walk at once, and the far ones are in time because their way is shorter.'),
      },
      params: {
        one: { type: 'action', label: L('Новый гость', 'New guest') },
        bus: { type: 'action', label: L('Автобус', 'A bus') },
        all: { type: 'action', label: L('Все автобусы', 'All buses') },
        plan: { type: 'enum', label: L('Расселить', 'Scheme'), default: 'primes', options: [{ value: 'primes', label: L('простые', 'primes') }, { value: 'diagonal', label: L('диагонали', 'diagonals') }] },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.3, max: 3, default: 1, log: true, digits: 1 },
        tour: { type: 'bool', label: L('Само идёт', 'By itself'), default: true },
        again: { type: 'action', label: L('Как вначале', 'As before') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), end = VX + 0.06; k.block('marbleBlack', 4.1, 0.06, 0.86, [0, 0, -0.08], { bevel: 0.012 });
    // the building: cornice and floor run to one point
    const wedge = (y0: number, y1: number): [number, number][] => [[LEFT - 0.2, y0], [end, VY - 0.004], [end, VY + 0.004], [LEFT - 0.2, y1]]; void wedge; const line = (x: number, y: number) => VY + ((y - VY) * (VX - x)) / (VX - LEFT); const xs = LEFT - 0.2;
    k.extrude('walnut', [[xs, 0.06], [end, 0.06], [end, VY - 0.012], [LEFT, BASE - 0.02], [xs, BASE - 0.02]], 0.46, [0, 0, -0.32], { bevel: 0.006 }); k.extrude('walnutGloss', [[xs, BASE - 0.02], [LEFT, BASE - 0.02], [end, VY - 0.006], [end, VY - 0.001], [LEFT, BASE], [xs, BASE]], 0.62, [0, 0, -0.34], { bevel: 0.002 });
    k.extrude('plasterDark', [[xs, BASE], [LEFT, BASE], [end, VY - 0.001], [end, VY + 0.03], [LEFT, line(LEFT, BASE + H0) + 0.1], [xs, BASE + H0 + 0.1]], 0.03, [0, 0, -0.37], { bevel: 0 }); k.extrude('brass', [[xs - 0.03, BASE + H0 + 0.03], [LEFT, BASE + H0 + 0.03], [end, VY + 0.004], [end, VY + 0.01], [LEFT, BASE + H0 + 0.075], [xs - 0.03, BASE + H0 + 0.075]], 0.5, [0, 0, -0.35], { bevel: 0.004 });
    // porter's lodge with the sign
    k.block('walnut', 0.2, H0 + 0.03, 0.42, [LEFT - 0.1, BASE, -0.13], { bevel: 0.006 }); k.block('enamelRed', 0.13, 0.42, 0.012, [LEFT - 0.1, BASE, 0.082], { bevel: 0.004 }); k.sphere('brass', 0.009, [LEFT - 0.055, BASE + 0.2, 0.095], 12); k.sphere('lampWarm', 0.022, [LEFT - 0.1, BASE + 0.55, 0.11], 14); k.block('walnutGloss', 1.0, 0.16, 0.03, [LEFT + 0.36, BASE + H0 + 0.1, 0.08], { bevel: 0.006 }); k.label(L('ГРАНДЪ-ОТЕЛЬ ГИЛЬБЕРТЪ', 'GRAND HOTEL HILBERT'), [LEFT + 0.36, BASE + H0 + 0.18, 0.1115], 0.058, { font: 'serif', weight: 700, color: '#f0cf8c' });
    // the garage below: infinitely many buses with infinitely many seats
    for (let m = 1; m <= BUSES; m++) { const a = this.seat(m, 1), b = this.seat(m, SEATS), s = this.busSize(m), x0 = a.p[0] - s * 0.2, h = 0.19 * s, y = a.p[1] - 0.008 * s, e = b.p[0] + 0.02, mat = (['enamelBlue', 'enamelGreen', 'leatherRed', 'brassDark', 'enamelBlack', 'copper'] as const)[m - 1]; k.extrude(mat, [[x0, y - 0.03 * s], [e, y - 0.002], [e, y + 0.002], [x0 + s * 0.06, y + h * 0.36], [x0, y + h * 0.36]], 0.02 * s, [0, 0, a.p[2] + 0.055 * s], { bevel: 0.002 * s }); k.extrude(mat, [[x0, y - 0.03 * s], [e, y - 0.002], [e, y], [x0, y]], 0.13 * s, [0, 0, a.p[2] - 0.06 * s], { bevel: 0 }); k.cyl('rubber', 0.036 * s, 0.03 * s, [x0 + 0.1 * s, y - 0.03 * s, a.p[2] + 0.06 * s], { r: [Math.PI / 2, 0, 0], seg: 24 }); k.cyl('rubber', 0.02 * s, 0.02 * s, [x0 + 1.15 * s, y - 0.02 * s, a.p[2] + 0.055 * s], { r: [Math.PI / 2, 0, 0], seg: 20 }); k.sphere('lampWarm', 0.011 * s, [x0 + 0.004, y + 0.02 * s, a.p[2] + 0.076 * s], 10); k.block('brass', 0.013 * s, 0.1 * s, 0.013 * s, [x0 + 0.02 * s, y + h * 0.3, a.p[2] + 0.06 * s], { bevel: 0 }); k.label(String(m), [x0 + 0.1 * s, y + 0.03 * s, a.p[2] + 0.0775 * s], 0.05 * s, { font: 'serif', weight: 700, color: '#f4e2b8' }); k.block('walnutGloss', 3.5, 0.012, 0.19, [0.12, y - 0.066 * s - 0.012, 0.225], { bevel: 0.002 }); }
    k.collider('box', [0, 0.95, -0.02], [4.1, 1.9, 0.9]); screenCase(k, 1.5, 0.3, [0.9, BASE + H0 + 0.28, -0.18], [0.1, 0, 0], { mat: 'brassDark', depth: 0.03 }); for (const s of [-1, 1]) k.rod('brass', [0.9 + s * 0.6, 1.4, -0.25], [0.9 + s * 0.6, BASE + H0 + 0.2, -0.2], 0.011);
    for (let n = 1; n <= 34; n++) { const s = Q ** (n - 1), p = this.door(n); k.label(String(n), [p[0] + W0 * 0.5 * s - 0.0, p[1] + H0 * s * 0.93, FRONT * 0 + p[2] + 0.004 * s], 0.085 * s, { font: 'serif', weight: 700, color: '#f0cf8c' }); }
    this.addKit(k); this.screen = new Screen(1.5, 0.3, 1000, 12); this.screen.mesh.position.set(0.9, BASE + H0 + 0.2797, -0.177); this.screen.mesh.rotation.x = 0.1; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // one room, then its similar copies
    const r = this.kit(), w = W0, h = H0, d = D0; r.box('parquet', w, 0.006, d, [w / 2, 0.003, -d / 2], { bevel: 0 }); r.box('velvet', w - 0.03, h, 0.006, [w / 2, h / 2, -d + 0.003], { bevel: 0 }); r.box('walnut', 0.024, h, d, [0.012, h / 2, -d / 2], { bevel: 0.002 }); r.box('brass', 0.005, h, 0.004, [0.012, h / 2, 0.002], { bevel: 0 }); r.box('walnut', w, 0.12, 0.016, [w / 2, h * 0.93, -0.008], { bevel: 0.002 }); r.box('walnut', w, 0.1, 0.008, [w / 2, 0.05, -d + 0.01], { bevel: 0.001 });
    r.block('walnutGloss', 0.2, 0.05, 0.34, [w - 0.14, 0.02, -d + 0.2], { bevel: 0.006 }); r.block('ivory', 0.186, 0.035, 0.32, [w - 0.14, 0.07, -d + 0.2], { bevel: 0.012 }); r.block('leatherRed', 0.19, 0.03, 0.2, [w - 0.14, 0.085, -d + 0.26], { bevel: 0.012 }); r.block('walnutGloss', 0.2, 0.2, 0.018, [w - 0.14, 0.02, -d + 0.02], { bevel: 0.008 }); r.box('brass', 0.15, 0.19, 0.008, [0.18, 0.46, -d + 0.01], { bevel: 0.002 }); r.box('enamelBlue', 0.13, 0.17, 0.004, [0.18, 0.46, -d + 0.016], { bevel: 0 }); r.rod('brass', [w / 2 - 0.01, h * 0.88, -d / 2], [w / 2 - 0.01, h * 0.76, -d / 2], 0.003, 6); r.lathe('lampWarm', [[0, 0], [0.032, 0.004], [0.026, 0.03], [0.008, 0.04]], [w / 2 - 0.01, h * 0.71, -d / 2], { seg: 18 }); const one = r.build('room'), M = new THREE.Matrix4(); one.updateMatrixWorld(true);
    one.traverse((o) => { const q = o as THREE.Mesh; if (!q.isMesh) return; const i = new THREE.InstancedMesh(q.geometry, q.material, ROOMS); for (let n = 1; n <= ROOMS; n++) { const s = Q ** (n - 1), p = this.door(n); M.makeScale(s, s, s).setPosition(...p); i.setMatrixAt(n - 1, M); } i.castShadow = false; i.receiveShadow = true; i.frustumCulled = false; this.root.add(i); this.defer(() => q.geometry.dispose()); });
    // peg dolls
    const body = new THREE.LatheGeometry([[0, 0], [0.034, 0], [0.037, 0.01], [0.034, 0.05], [0.026, 0.11], [0.019, 0.145], [0.0, 0.15]].map((q) => new THREE.Vector2(...q)), 18), hat = new THREE.SphereGeometry(0.029, 18, 12).translate(0, 0.172, 0), N = ROOMS + 2 + BUSES * SEATS; this.bodies = new THREE.InstancedMesh(body, new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 0.7 }), N); this.heads = new THREE.InstancedMesh(hat, this.ctx.lib.solid(0xb98a5c, 0.45), N); for (const m of [this.bodies, this.heads]) { m.frustumCulled = false; m.castShadow = true; this.root.add(m); } this.bodies.setColorAt(0, new THREE.Color()); this.defer(() => { body.dispose(); hat.dispose(); (this.bodies.material as THREE.Material).dispose(); });
    const press = (x: number, y: number, z: number, bx: V3, hint: ReturnType<typeof L>, go: () => void) => { const o = new THREE.Object3D(); o.position.set(x, y, z); this.root.add(o); this.touch({ object: o, box: new THREE.Box3(new THREE.Vector3(...bx).multiplyScalar(-0.5), new THREE.Vector3(...bx).multiplyScalar(0.5)), cursor: 'press', hint, reach: 3.4, onPress: go }); }; press(LEFT - 0.1, BASE + 0.35, 0.0, [0.24, 0.7, 0.4], L('Впустить нового гостя', 'Let a new guest in'), () => this.act('one')); const b1 = this.seat(1, 4); press(b1.p[0] + 0.1, b1.p[1] + 0.02, b1.p[2], [1.5, 0.17, 0.2], L('Расселить этот автобус', 'Accommodate this bus'), () => this.act('bus')); const b3 = this.seat(3, 4); press(b3.p[0] + 0.1, b3.p[1] - 0.04, b3.p[2], [1.5, 0.34, 0.2], L('Расселить все автобусы', 'Accommodate all buses'), () => this.act('all')); this.fresh();
  }
  /** Lower left front corner of room s, also between rooms. */
  private door(s: number): V3 { const q = Q ** (s - 1); return [VX + (LEFT - VX) * q, VY + (BASE - VY) * q, 0.06 * q - 0.0]; }
  private busSize(m: number): number { return 0.86 ** (m - 1); }
  private seat(m: number, k: number): { p: V3; s: number } { const b = this.busSize(m); let y = 0.805; for (let i = 1; i < m; i++) y -= 0.16 * this.busSize(i) * 0.98; const q = QB ** (k - 1), x0 = LEFT + 0.1, l = 0.35 * b * 1.0; return { p: [x0 + (l * 0.95 * (1 - q)) / (1 - QB), y, 0.235], s: 0.62 * b * q }; }
  private make(kind: number, seat: number, rm: number): Guest { return { kind, seat, room: rm, from: [0, 0, 0], s0: 1, to: rm, t: 1, wait: 0, path: 0, out: kind > 1 && !rm }; }
  private fresh(): void { this.guests = []; for (let n = 1; n <= ROOMS; n++) this.guests.push(this.make(0, n, n)); this.park(); this.rule = 0; this.busy = 0; }
  /** Every seat of every bus is taken again. */
  private park(): void { this.guests = this.guests.filter((g) => !g.out); for (let m = 1; m <= BUSES; m++) for (let k = 1; k <= SEATS; k++) this.guests.push(this.make(m + 1, k, 0)); }
  private act(what: 'one' | 'bus' | 'all'): void {
    if (this.busy > 0.2) return; const plan = this.params.str('plan') as Plan, move = (g: Guest, to: number, wait: number, path: 1 | 2) => { const w = this.where(g); g.from = w.p; g.s0 = g.room; g.to = to; g.t = 0; g.wait = wait; g.path = path; g.out = false; }; this.rule = what === 'one' ? 1 : what === 'bus' ? 2 : plan === 'primes' ? 3 : 4; if (!this.guests.some((g) => g.out)) this.park();
    // rooms are read off before the buses: whoever is in room n now counts as old guest n
    for (const g of this.guests.filter((q) => !q.out)) { const n = g.room; move(g, what === 'one' ? n + 1 : what === 'bus' ? 2 * n : room(plan, 0, n), 0.15 + 0.02 * n, 1); }
    if (what === 'one') { const g = this.make(1, 1, 0); g.out = true; this.guests.push(g); move(g, 1, 1.6, 2); } for (const g of this.guests.filter((q) => q.out)) { const m = g.kind - 1; if (what === 'bus' && m === 1) move(g, 2 * g.seat - 1, 1.6 + g.seat * 0.05, 2); if (what === 'all') move(g, room(plan, m, g.seat), 1.6 + m * 0.35 + g.seat * 0.05, 2); }
    this.busy = what === 'all' ? 8 : 5.5; this.idle = 6; this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(LEFT, BASE + 0.4, 0.1)), { freq: 2100, dur: 0.9, gain: 0.16 });
  }
  /** Where a resting guest stands: in the room or in the bus. */
  private where(g: Guest): { p: V3; s: number } { if (g.out) { if (g.kind === 1) return { p: [LEFT - 0.1, BASE, 0.15], s: 1 }; return this.seat(g.kind - 1, g.seat); } const q = Q ** (g.room - 1), d = this.door(g.room); return { p: [d[0] + 0.27 * q, d[1] + 0.006 * q, d[2] - 0.16 * q], s: q }; }
  protected onParam(_k: string, _v: ParamValue): void { this.idle = Math.max(this.idle, 5); }
  protected onAction(key: string): void { if (key === 'again') { this.fresh(); this.idle = 8; this.stage = 0; } else { this.act(key as 'one'); this.idle = 14; } }
  protected onReset(): void { this.fresh(); this.stage = 0; this.idle = 4; }
  protected tick(dt: number): void {
    const h = dt * this.num('pace'); this.clock += h; this.busy = Math.max(0, this.busy - h); for (const g of this.guests) { if (g.t >= 1) continue; if (g.wait > 0) { g.wait -= h; continue; } g.t = Math.min(1, g.t + h / (g.path === 1 ? 1.5 : 2.3)); if (g.t >= 1) { g.room = g.to; g.path = 0; } } if (this.busy <= 0) this.guests = this.guests.filter((g) => g.out || g.t < 1 || g.room <= ROOMS + 2);
    if (!this.params.bool('tour') || this.busy > 0) return; this.idle -= h; if (this.idle > 0) return; const s = this.stage++ % 6; if (s === 4 || s === 2) { this.fresh(); this.idle = 2.5; } else if (s === 0) this.act('one'); else if (s === 1) this.act('bus'); else { this.params.set('plan', s === 3 ? 'primes' : 'diagonal'); this.act('all'); this.idle = 9; }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const M = new THREE.Matrix4(), c = new THREE.Color(); let n = 0; const ease = (x: number) => x * x * (3 - 2 * x);
    for (const g of this.guests) {
      let p: V3, s: number, hop = 0; if (g.t >= 1 || g.path === 0) { const w = this.where(g); p = w.p; s = w.s; } else {
        const target = Math.min(g.to, 400), e = { ...g, room: target, out: false } as Guest, b = this.where(e), T = g.wait > 0 ? 0 : g.t; hop = Math.abs(Math.sin(T * 26)) * (T > 0 ? 1 : 0); if (g.path === 1) { const a = Q ** (g.s0 - 1), k = ease(THREE.MathUtils.clamp((T - 0.2) / 0.6, 0, 1)), r = g.s0 + (target - g.s0) * k, q = Q ** (r - 1), d = this.door(r), z = Math.min(ease(Math.min(1, T / 0.2)), ease(Math.min(1, (1 - T) / 0.2))); s = q; p = [d[0] + 0.27 * q, d[1] + 0.006 * q, d[2] + (-0.16 + 0.27 * z) * q]; void a; }
        else { const A = g.from, s0 = g.kind === 1 ? 1 : this.seat(g.kind - 1, g.seat).s, k = ease(T), mid = Math.sin(Math.PI * T); s = s0 + (b.s - s0) * k; p = [A[0] + (b.p[0] - A[0]) * k, A[1] + (b.p[1] - A[1]) * ease(Math.min(1, T * 1.35)), A[2] + (b.p[2] - A[2]) * ease(Math.max(0, T * 1.5 - 0.5)) + mid * 0.16]; }
      }
      if (s < 0.004) continue; const z = (s * TALL) / 0.2; M.makeScale(z, z, z).setPosition(p[0], p[1] + hop * 0.012 * s, p[2]); this.bodies.setMatrixAt(n, M); this.heads.setMatrixAt(n, M); this.bodies.setColorAt(n, c.set(COATS[g.kind] ?? COATS[2])); n++;
    }
    for (const m of [this.bodies, this.heads]) { m.count = n; m.instanceMatrix.needsUpdate = true; } this.bodies.instanceColor!.needsUpdate = true;
    this.screen.draw(dt, (g, W, H) => {
      const R = [['', ''], [L('каждый переходит в соседний номер', 'everyone moves to the next room'), 'n  >  n + 1'], [L('каждый удваивает свой номер', 'everyone doubles the room number'), 'n  >  2n'], [L('автобус m, место k: номер pₘᵏ', 'bus m, seat k: room pₘᵏ'), 'n  >  2ⁿ'], [L('идём по диагоналям, пустых нет', 'along the diagonals, none is empty'), 'm + k']][this.rule]; write(g, this.rule ? (R[1] as string) : t(L('Мест нет', 'No vacancies')), W * 0.025, H * 0.26, H * 0.3, INK.amber, { weight: 700 }); write(g, this.rule ? t(R[0] as ReturnType<typeof L>) : t(L('все номера заняты, приходите', 'every room is taken, come in')), W * 0.975, H * 0.26, H * 0.15, INK.white, { align: 'right', max: W * 0.6 });
      const K = 30, w = (W * 0.95) / K, seen = new Map<number, number>(); for (const q of this.guests) if (!q.out && q.t >= 1) seen.set(q.room, q.kind); for (let i = 1; i <= K; i++) { const x = W * 0.025 + (i - 1) * w, f = seen.get(i); g.fillStyle = f === undefined ? 'rgba(255,255,255,.08)' : `#${c.set(COATS[f]).getHexString()}`; g.fillRect(x + w * 0.08, H * 0.5, w * 0.84, H * 0.25); write(g, String(i), x + w / 2, H * 0.87, H * 0.1, PRIMES.includes(i) ? INK.teal : INK.text, { align: 'center' }); }
    }, info.distance < 7);
  }
}
