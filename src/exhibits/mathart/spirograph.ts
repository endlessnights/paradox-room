import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { centre, closure, gearOutline, gcd, trochoid, wheelAngle, type Gears } from '../../science/roulette';
import { INK, Screen, screenCase } from '../../visual/screen';
import { INKS, Ink, onPlane, plate, ring, write, type V3 } from './common';

const BOARD: V3 = [0, 1.02, 0.02], TILT = -Math.PI / 2 + 0.6, REACH = 0.42, SPARE = [30, 40, 45, 52, 63, 72], TAU = Math.PI * 2;

/** Toothed wheels rolling in a toothed ring, with a pen in one of the holes. */
export class Spirograph extends Experiment {
  private board = new THREE.Group(); private ringMesh!: THREE.Mesh; private wheel!: THREE.Mesh; private pen!: THREE.Group; private nib!: THREE.Mesh; private crank!: THREE.Group; private ink!: Ink; private screen!: Screen; private g: Gears = { ring: 96, wheel: 52, inner: true }; private u = REACH / 96; private t = 0; private done = 0; private rest = 0; private layer = 0; private held: number | null = null; private tooth = 0; private self = false;

  constructor() {
    super({
      id: 'spirograph', wing: 'mathart', title: L('Зубчатые цветы', 'Flowers of cogwheels'), category: 'exact', size: { w: 1.7, d: 1.3, h: 2.0 }, console: { x: 1.3, z: 0.75, rot: -0.42 }, view: { x: 0, z: 1.45, look: 1.16 }, spot: 0.45,
      card: {
        summary: L('Колесо катится внутри кольца, перо торчит из дырочки в колесе. Почему выходит цветок и сколько у него лепестков, решает одна дробь: число зубьев кольца, делённое на число зубьев колеса.', 'A wheel rolls inside a ring with a pen in one of its holes. Why a flower appears, and how many petals it has, is decided by a single fraction: teeth of the ring over teeth of the wheel.'),
        change: L('Возьмите колесо за край и прокатите его сами. Снимите с доски другую шестерню. Переставьте перо ближе к центру или прокатите колесо снаружи кольца.', 'Take the wheel and roll it round by hand. Choose another cogwheel from the board. Move the pen nearer to the centre, or let the wheel run outside the ring.'),
        observe: L('Сократите дробь: знаменатель скажет, сколько кругов до замыкания, числитель даст число лепестков. 96 и 48 рисуют скучный отрезок или эллипс, а 96 и 53 не успокоятся, пока не нарисуют все 96 лепестков.', 'Reduce the fraction: the denominator is the number of laps before the line closes, the numerator the number of petals. 96 and 48 draw a dull segment or ellipse, while 96 and 53 will not rest until all 96 petals are there.'),
        math: L('Внутри: гипотрохоида\nx = (R−r)·cos t + d·cos((R−r)t/r)\ny = (R−r)·sin t − d·sin((R−r)t/r)\nСнаружи: эпитрохоида, R+r\nКругов: r / НОД(R, r)\nЛепестков: R / НОД(R, r)', 'Inside: hypotrochoid\nx = (R−r)·cos t + d·cos((R−r)t/r)\ny = (R−r)·sin t − d·sin((R−r)t/r)\nOutside: epitrochoid, R+r\nLaps: r / gcd(R, r)\nPetals: R / gcd(R, r)'),
        limits: L('Зацепление точное: зуб входит во впадину при любых числах. Настоящее перо ещё дрожит и продавливает бумагу, здесь линия идеальна.', 'The gearing is exact: a tooth meets a gap for any numbers. A real pen also trembles and dents the paper, here the line is ideal.'),
      },
      params: {
        ring: { type: 'number', label: L('Кольцо, зубья', 'Ring teeth'), min: 90, max: 150, default: 96, step: 1, digits: 0 },
        wheel: { type: 'number', label: L('Колесо, зубья', 'Wheel teeth'), min: 24, max: 80, default: 52, step: 1, digits: 0 },
        hole: { type: 'number', label: L('Перо от центра', 'Pen offset'), min: 0.05, max: 1, default: 0.78, digits: 2 },
        side: { type: 'enum', label: L('Катится', 'Rolls'), default: 'in', options: [{ value: 'in', label: L('внутри', 'inside') }, { value: 'out', label: L('снаружи', 'outside') }] },
        ink: { type: 'enum', label: L('Чернила', 'Ink'), default: '0', options: [{ value: '0', label: L('синие', 'blue') }, { value: '1', label: L('красные', 'red') }, { value: '2', label: L('зелёные', 'green') }, { value: '3', label: L('лиловые', 'violet') }, { value: '4', label: L('охра', 'ochre') }, { value: '5', label: L('чёрные', 'black') }] },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 4, default: 2, digits: 1 },
        auto: { type: 'bool', label: L('Слой за слоем', 'Layer on layer'), default: true },
        sheet: { type: 'action', label: L('Новый лист', 'New sheet') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), b = k.at(...BOARD, TILT);
    // a draughtsman's desk with a cast iron foot
    b.block('walnut', 1.24, 0.06, 1.1, [0, 0, -0.036], { r: [Math.PI / 2, 0, 0], bevel: 0.012 }); b.block('walnutGloss', 1.06, 0.012, 1.02, [0, 0, -0.012], { r: [Math.PI / 2, 0, 0], bevel: 0.004 }); b.extrude('paper', ring(0.495, 96), 0.0006, [0, 0, -0.0006], { bevel: 0 }); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5; b.box('brass', 0.05, 0.028, 0.004, [c, s, 0.001], { r: [0, 0, a], bevel: 0.001 }); b.cyl('brassDark', 0.005, 0.006, [c * 1.02, s * 1.02, 0.004], { r: [Math.PI / 2, 0, 0] }); }
    b.block('walnut', 1.2, 0.035, 0.05, [0, -0.54, 0.0], { r: [Math.PI / 2, 0, 0], bevel: 0.006 });
    for (const s of [-1, 1]) { k.tube('iron', [[s * 0.5, 0.03, 0.4], [s * 0.46, 0.05, 0.2], [s * 0.4, 0.25, 0.02], [s * 0.4, 0.6, -0.02], [s * 0.42, 0.93, 0.0]], 0.022, { smooth: 24, sides: 12 }); k.tube('iron', [[s * 0.5, 0.03, -0.44], [s * 0.46, 0.05, -0.24], [s * 0.4, 0.25, -0.04], [s * 0.4, 0.45, -0.02]], 0.02, { smooth: 18, sides: 12 }); k.sphere('brass', 0.03, [s * 0.5, 0.03, 0.4], 16); k.sphere('brass', 0.03, [s * 0.5, 0.03, -0.44], 16); } k.rod('iron', [-0.4, 0.42, -0.02], [0.4, 0.42, -0.02], 0.014); k.torus('brass', 0.12, 0.01, [0, 0.42, -0.02], { r: [Math.PI / 2, 0, 0], seg: 40 }); k.collider('box', [0, 0.6, 0], [1.24, 1.2, 1.0]);
    // the wheels that wait, on a rail behind the desk
    const z = -0.56; k.block('walnut', 1.56, 0.4, 0.035, [0, 1.46, z], { bevel: 0.008 }); for (const s of [-1, 1]) { k.rod('iron', [s * 0.62, 0.02, z - 0.03], [s * 0.62, 1.7, z - 0.03], 0.014); k.sphere('brass', 0.024, [s * 0.62, 1.885, z - 0.03]); k.block('iron', 0.06, 0.03, 0.34, [s * 0.62, 0, z + 0.06], { bevel: 0.005 }); k.rod('iron', [s * 0.62, 1.6, z - 0.03], [s * 0.62, 1.88, z - 0.03], 0.011); } let x = -0.685; const U = 0.00215;
    for (const n of SPARE) { const r = (n * U) / 1.0 * 0.82, w = r + 0.018; x += w; const cx = x, cy = 1.68; k.extrude('brass', gearOutline(n, r, U * 3.2), 0.007, [cx, cy, z + 0.021], { bevel: 0.0008, holes: [0, 1, 2, 3, 4].map((i) => ring(r * 0.22, 18, Math.cos(i * 1.2566) * r * 0.56, Math.sin(i * 1.2566) * r * 0.56).reverse()) }); k.cyl('steelDark', 0.006, 0.03, [cx, cy, z + 0.028], { r: [Math.PI / 2, 0, 0] }); k.label(String(n), [cx, 1.5, z + 0.0185], 0.046, { font: 'serif', weight: 700, color: '#f0cf8c' }); const o = new THREE.Object3D(); o.position.set(cx, cy, z + 0.03); this.root.add(o); this.touch({ object: o, radius: r, cursor: 'press', hint: L(`Взять колесо, ${n} зубьев`, `Take the wheel with ${n} teeth`), reach: 3.2, onPress: () => { this.rest = 0; this.params.set('wheel', n); this.ctx.audio.blip(o.getWorldPosition(new THREE.Vector3()), { freq: 1500 - n * 8, dur: 0.25, gain: 0.12 }); } }); x += w; }
    screenCase(k, 0.62, 0.15, [0, 1.35, z + 0.03], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(0.62, 0.15, 1500, 12); this.screen.mesh.position.set(0, 1.35, z + 0.0325); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // moving parts
    this.board.position.set(...BOARD); this.board.rotation.x = TILT; this.root.add(this.board); this.ink = new Ink(0.0028, 6000, 5); this.board.add(this.ink.group); const brass = this.ctx.lib.get('brass'); this.ringMesh = new THREE.Mesh(new THREE.BufferGeometry(), brass); this.wheel = new THREE.Mesh(new THREE.BufferGeometry(), this.ctx.lib.get('copper')); for (const m of [this.ringMesh, this.wheel]) { m.castShadow = m.receiveShadow = true; m.position.z = 0.0035; this.board.add(m); }
    const p = this.kit(); p.lathe('brass', [[0.0012, 0], [0.004, 0.018], [0.0075, 0.03], [0.0075, 0.1], [0.0095, 0.104], [0.0095, 0.116], [0.004, 0.124], [0, 0.125]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 20 }); p.torus('brassDark', 0.0078, 0.0012, [0, 0, 0.04], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.pen = p.build('pen'); this.board.add(this.pen); this.nib = new THREE.Mesh(new THREE.CylinderGeometry(0.0084, 0.0084, 0.03, 18).rotateX(Math.PI / 2), this.ctx.lib.solid(INKS[0], 0.25)); this.nib.position.z = 0.075; this.pen.add(this.nib);
    const c = this.kit(); c.cyl('brass', 0.05, 0.016, [0, 0, 0.008], { r: [Math.PI / 2, 0, 0], seg: 40 }); c.block('brass', 0.15, 0.016, 0.01, [0.055, -0.008, 0.02], { bevel: 0.003 }); c.lathe('walnutGloss', [[0.006, 0], [0.013, 0.01], [0.014, 0.035], [0.008, 0.055], [0, 0.058]], [0.115, 0, 0.024], { r: [Math.PI / 2, 0, 0], seg: 22 }); this.crank = c.build('crank'); this.crank.position.set(0.675, 0.66, 0.2); this.crank.rotation.y = Math.PI / 2; this.root.add(this.crank); void b;
    const a = this.kit(); a.rod('iron', [0.3, 0.66, -0.02], [0.67, 0.66, 0.2], 0.012); a.block('iron', 0.1, 0.1, 0.1, [0.62, 0.61, 0.2], { bevel: 0.01 }); a.rod('iron', [0.62, 0.66, 0.2], [0.58, 0.94, 0.16], 0.01); this.addKit(a);
    this.turnable(this.crank, 0.14, L('Крутить ручку', 'Turn the crank'), (q) => { this.rest = 0; this.advance(q * 0.35); }, { step: 0.5 });
    this.touch({ object: this.wheel, radius: 0.16, cursor: 'grab', hint: L('Катить колесо', 'Roll the wheel'), reach: 3, onPress: (i) => { const q = onPlane(this.board, i.ray); this.held = q ? Math.atan2(q[1], q[0]) : null; }, onDrag: (i) => { const q = onPlane(this.board, i.ray); if (!q || this.held === null || Math.hypot(...q) < 0.03) return; const w = Math.atan2(q[1], q[0]); let d = w - this.held; d -= Math.round(d / TAU) * TAU; this.held = w; this.rest = 0; this.advance(THREE.MathUtils.clamp(d, -0.4, 0.4)); }, onRelease: () => { this.held = null; }, onWheel: (s) => this.params.set('hole', this.num('hole') + s * 0.02) });
    this.gears(); this.welcome();
  }
  /** The first visitor finds one finished flower on the sheet and the next one growing over it. */
  private welcome(): void {
    const whole = closure(this.g).rounds * TAU, n = Math.ceil(whole / 0.02), d = 0.98 * (this.g.wheel - 4); this.ink.lift(); this.ink.color(INKS[4]); for (let i = 0; i <= n; i++) { const q = trochoid(this.g, d, (whole * i) / n); this.ink.to(q[0] * this.u, q[1] * this.u); } this.layer = 1; this.stroke();
  }
  private gears(): void {
    const n = this.num('ring'), w = this.num('wheel'), inner = this.params.str('side') === 'in'; this.g = { ring: n, wheel: w, inner }; this.u = inner ? REACH / n : (REACH + 0.06) / (n + 2 * w); const u = this.u, R = n * u, r = w * u, d = u * 3.4, H = 0.0075;
    this.ringMesh.geometry.dispose(); this.ringMesh.geometry = inner ? plate(ring(R + 0.045, 128), H, [gearOutline(n, R, d)], 0.0008) : plate(gearOutline(n, R, d, 8, true), H, [ring(R - 0.032, 96)], 0.0008);
    const hub = r * 0.12, rim = r - d * 1.4, holes = [0, 1, 2].map((i) => { const a0 = i * 2.0944 + 0.2, a1 = a0 + 2.0944 - 0.4, out: [number, number][] = [], lo = hub * 2.4, hi = rim - 0.006; for (let j = 0; j <= 12; j++) { const a = a0 + ((a1 - a0) * j) / 12; out.push([hi * Math.cos(a), hi * Math.sin(a)]); } for (let j = 12; j >= 0; j--) { const a = a0 + ((a1 - a0) * j) / 12; out.push([lo * Math.cos(a), lo * Math.sin(a)]); } return out; });
    this.wheel.geometry.dispose(); this.wheel.geometry = plate(gearOutline(w, r - u * 0.35, d), H, holes, 0.0008); this.stroke();
  }
  /** A fresh line with the present wheels. */
  private stroke(): void { this.t = this.done = 0; this.ink.lift(); this.ink.color(INKS[+this.params.str('ink')]); const m = this.nib.material as THREE.Material; this.nib.material = this.ctx.lib.solid(INKS[+this.params.str('ink')], 0.25); void m; }
  private offset(): number { return this.num('hole') * (this.g.wheel - 4); }
  private advance(dt: number): void {
    const d = this.offset(), n = Math.max(1, Math.ceil(Math.abs(dt) / 0.02)); for (let i = 1; i <= n; i++) { const q = trochoid(this.g, d, this.t + (dt * i) / n); if (Math.abs(this.done) < closure(this.g).rounds * TAU + 0.02) this.ink.to(q[0] * this.u, q[1] * this.u); } this.t += dt; this.done += dt; const k = Math.floor((this.t / TAU) * this.g.ring / 4); if (k !== this.tooth) { this.tooth = k; if (Math.random() < 0.6) this.ctx.audio.blip(this.wheel.getWorldPosition(new THREE.Vector3()), { freq: 2600 + Math.random() * 500, dur: 0.018, gain: 0.03, noise: true, q: 4 }); }
  }
  protected onParam(key: string, _v: ParamValue): void { if (this.self) return; if (key === 'ring' || key === 'wheel' || key === 'side') { if (key === 'side' || key === 'ring') this.ink.clear(); this.gears(); this.layer = 0; } else if (key === 'hole' || key === 'ink') this.stroke(); if (key !== 'speed') this.rest = 0; }
  protected onAction(): void { this.ink.clear(); this.layer = 0; this.rest = 0; this.stroke(); }
  protected onReset(): void { this.ink.clear(); this.rest = 0; this.gears(); this.welcome(); }
  protected tick(dt: number): void {
    if (this.held !== null) return; if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0) this.next(); return; }
    const whole = closure(this.g).rounds * TAU; if (this.done >= whole) { if (this.params.bool('auto')) this.rest = this.layer >= 3 || this.ink.full ? 9 : 1.2; return; } this.advance(Math.min(this.num('speed') * dt * 1.6, whole - this.done + 1e-6));
  }
  /** The next layer: another hole and another ink, after four layers another wheel and a new sheet. */
  private next(): void {
    this.self = true; const i = (+this.params.str('ink') + 1) % 5; if (this.layer >= 3 || this.ink.full) { this.layer = 0; this.ink.clear(); const pick = [52, 63, 40, 72, 56, 45, 76, 36, 64, 68], n = pick[(pick.indexOf(this.g.wheel) + 1) % pick.length]; this.params.set('wheel', n); this.params.set('hole', 0.92); } else { this.layer++; this.params.set('hole', Math.max(0.12, this.num('hole') - 0.2)); } this.params.set('ink', String(i)); this.self = false; this.gears();
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.ink.flush(); const u = this.u, c = centre(this.g) * u, a = wheelAngle(this.g, this.t), q = trochoid(this.g, this.offset(), this.t); this.wheel.position.set(c * Math.cos(this.t), c * Math.sin(this.t), 0.0035); this.wheel.rotation.z = a; this.pen.position.set(q[0] * u, q[1] * u, 0.001); this.crank.rotation.z = this.t * 2.8;
    this.screen.draw(dt, (g, W, H) => {
      const { ring: n, wheel: w } = this.g, k = gcd(n, w), { rounds, petals } = closure(this.g), lap = Math.min(rounds, Math.floor(Math.abs(this.done) / TAU) + (Math.abs(this.done) % TAU > 0.02 && Math.abs(this.done) / TAU < rounds ? 1 : 0)); write(g, `${n} : ${w}`, W * 0.03, H * 0.34, H * 0.36, INK.white, { weight: 700 }); write(g, k > 1 ? `= ${petals} : ${rounds}` : t(L('не сокращается', 'cannot be reduced')), W * 0.03, H * 0.76, H * 0.2, INK.teal);
      write(g, String(petals), W * 0.5, H * 0.38, H * 0.44, INK.amber, { align: 'center', weight: 700 }); write(g, t(L('лепестков', 'petals')), W * 0.5, H * 0.78, H * 0.17, INK.text, { align: 'center' }); write(g, `${lap} / ${rounds}`, W * 0.83, H * 0.38, H * 0.36, INK.white, { align: 'center', weight: 700 }); write(g, t(L('кругов', 'laps')), W * 0.83, H * 0.78, H * 0.17, INK.text, { align: 'center' });
    }, info.distance < 5);
  }
  protected onDispose(): void { this.ink.dispose(); this.ringMesh.geometry.dispose(); this.wheel.geometry.dispose(); this.nib.geometry.dispose(); }
}
