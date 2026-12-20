import * as THREE from 'three/webgpu';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { apply, density, dephase, entropy, fromAngles, GATES, len, measure, plus, rotate, type Gate, type Vec } from '../../science/qubit';
import { Sparks, Trails } from '../../visual/lines';
import { INK, type Screen, screenCase } from '../../visual/screen';
import { clearGlass, Lab, lampMaterial, num, TAU, whole, write } from './parts';

const R = 0.54, CY = 1.46, RAD = Math.PI / 180;
/** Physics axes to the room: z up, x towards the visitor, y to the right. */
const room = (v: Vec, out = new THREE.Vector3(), k = 1): THREE.Vector3 => out.set(v[1] * k, v[2] * k, v[0] * k);

/** Bloch sphere in glass and brass: one quantum bit turned by push buttons, measured along any axis, blurred by noise. */
export class Bloch extends Lab {
  private v: Vec = [Math.sin(0.9) * Math.cos(0.6), Math.sin(0.9) * Math.sin(0.6), Math.cos(0.9)]; private gate: { axis: Vec; left: number; rate: number } | null = null; private queue: Gate[] = []; private n = [0, 0]; private expected = 0; private shown = new THREE.Vector3(); private flash = 0; private pole: Vec = [0, 0, 1]; private spinAxis = 0;
  private arrow = new THREE.Group(); private shaft!: THREE.Object3D; private tip!: THREE.Object3D; private axis = new THREE.Group(); private gateAxis = new THREE.Group(); private trail!: Trails; private sparks!: Sparks; private screen!: Screen; private ball = lampMaterial(0xff2a18, 0.75); private ends = [lampMaterial(0xff9a1c, 0.32), lampMaterial(0x1cc4b4, 0.32)];
  constructor() {
    super({
      id: 'bloch', wing: 'quantum', title: L('Сфера Блоха', 'The Bloch sphere'), category: 'exact', size: { w: 1.5, d: 1.8, h: 2.15 }, spot: 0.5, console: { x: 1.3, z: 0.85, rot: -0.55 }, view: { x: -0.05, z: 1.95, look: 1.36 }, sound: { kind: 'crystal', gain: 0.1, pitch: 0.8 },
      card: {
        summary: L('Обычный бит знает два положения: 0 и 1. Квантовому бит принадлежит вся поверхность этого шара. Каждая кнопка поворачивает шар, а измерение оставляет от целой сферы один ответ: плюс или минус.', 'An ordinary bit knows two positions, 0 and 1. A quantum bit owns the whole surface of this globe. Every button turns the globe, and a measurement leaves one answer of it all: plus or minus.'),
        change: L('Хватайте красный шарик и ставьте состояние куда угодно. Нажимайте X, Y, Z, H, S, T. Поверните стальную ось за цветные концы и измерьте вдоль неё, один раз или сто раз подряд на одинаковых копиях.', 'Grab the red ball and put the state anywhere. Press X, Y, Z, H, S, T. Turn the steel axis by its coloured ends and measure along it, once or a hundred times on identical copies.'),
        observe: L('Повторите измерение вдоль той же оси: ответ будет тем же. Смените ось, и снова всё решает случай. Шум среды стягивает стрелку к оси внутрь шара: ответы 0 и 1 ещё случайны, но интерферировать уже нечему. H, затем Z, затем H: то же, что X.', 'Measure again along the same axis: the answer stays. Change the axis and chance decides anew. Noise pulls the arrow inside, towards the axis: the answers are still random, but nothing is left to interfere. H, then Z, then H is the same as X.'),
        math: L('|ψ⟩ = cos(θ/2)|0⟩ + e^(iφ)sin(θ/2)|1⟩\nВентиль: поворот вокруг своей оси\nX, Y, Z: 180°, S: 90°, T: 45°\nH: 180° вокруг (x + z)/√2\nP(+) = (1 + r·n)/2\nρ = ½(1 + r·σ), |r| ≤ 1', '|ψ⟩ = cos(θ/2)|0⟩ + e^(iφ)sin(θ/2)|1⟩\nGate: a turn about its own axis\nX, Y, Z: 180°, S: 90°, T: 45°\nH: 180° about (x + z)/√2\nP(+) = (1 + r·n)/2\nρ = ½(1 + r·σ), |r| ≤ 1'),
        limits: L('Картина точная для одного кубита. Для двух такой сферы уже не хватит: запутанность на ней не нарисовать. Общая фаза, которую нельзя измерить, не показана.', 'The picture is exact for one qubit. For two it is not enough: entanglement cannot be drawn on it. The overall phase, which nobody can measure, is not shown.'),
      },
      params: {
        axisT: { type: 'number', label: L('Ось: наклон', 'Axis: tilt'), min: 0, max: 180, default: 55, step: 1, unit: '°', digits: 0 },
        axisP: { type: 'number', label: L('Ось: поворот', 'Axis: turn'), min: 0, max: 360, default: 100, step: 1, unit: '°', digits: 0 },
        spin: { type: 'number', label: L('Прецессия', 'Precession'), min: -0.5, max: 0.5, default: 0.06, unit: L('об/с', 'turn/s'), digits: 2 },
        noise: { type: 'number', label: L('Шум среды', 'Noise'), min: 0, max: 1, default: 0, digits: 2 },
        trail: { type: 'bool', label: L('След', 'Trail'), default: true },
        measure: { type: 'action', label: L('Измерить', 'Measure'), color: 0xa8321e },
        copies: { type: 'action', label: L('Сто копий', '100 copies'), color: 0xc9822f },
        zero: { type: 'action', label: L('Поставить |0⟩', 'Prepare |0⟩'), color: 0x2f7f86 },
      },
    });
  }
  private get ax(): Vec { return fromAngles(this.num('axisT') * RAD, this.num('axisP') * RAD); }
  protected build(): void {
    const k = this.kit(), front: [number, number, number] = [Math.PI / 2, 0, 0];
    k.lathe('iron', [[0.36, 0], [0.36, 0.03], [0.3, 0.05], [0.13, 0.09], [0.09, 0.16], [0.085, 0.5], [0.12, 0.58], [0.1, 0.66], [0.06, 0.72], [0.05, 0.8]], [0, 0, 0], { seg: 56 }); for (const [r, y] of [[0.1, 0.17], [0.09, 0.48], [0.118, 0.6]]) k.torus('brass', r, 0.008, [0, y, 0], { seg: 48 }); k.lathe('brass', [[0.05, 0.78], [0.075, 0.8], [0.07, 0.83], [0.04, 0.86], [0.028, 0.9], [0.028, CY - R - 0.02], [0.04, CY - R]], [0, 0, 0], { seg: 40 }); k.collider('cylinder', [0, 0.7, 0], [0.36, 1.4, 0.36]);
    const c = k.at(0, CY, 0); c.torus('brass', R + 0.012, 0.011, [0, 0, 0], { seg: 144 }); c.torus('brass', R + 0.012, 0.008, [0, 0, 0], { r: front, seg: 144 }); c.torus('brass', R + 0.012, 0.008, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 144 }); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, l = i % 6 ? 0.012 : 0.024; c.box('ivory', l, 0.0012, i % 6 ? 0.0018 : 0.003, [Math.cos(a) * (R + 0.012), 0.0115, Math.sin(a) * (R + 0.012)], { r: [0, -a, 0], bevel: 0 }); }
    for (const la of [-60, -30, 30, 60]) c.torus('brassDark', Math.cos(la * RAD) * (R + 0.002), 0.0016, [0, Math.sin(la * RAD) * (R + 0.002), 0], { seg: 110, sides: 5 }); for (const [v, s] of [[[0, 0, 1], '|0⟩'], [[0, 0, -1], '|1⟩'], [[1, 0, 0], '|+⟩'], [[-1, 0, 0], '|−⟩'], [[0, 1, 0], '|i⟩'], [[0, -1, 0], '|−i⟩']] as [Vec, string][]) { const p = room(v, undefined, R + 0.012); c.sphere('brass', 0.017, [p.x, p.y, p.z], 18); const q = room(v, undefined, R + 0.085); if (v[2] >= 0) c.label(s, [q.x + (v[0] || v[2] ? 0.085 : 0), q.y, q.z], 0.075, { font: 'serif', weight: 700 }); else c.label(s, [q.x + 0.12, q.y + 0.03, q.z + 0.04], 0.075, { font: 'serif', weight: 700 }); }
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec[]) { const p = room(v, undefined, R); c.rod('brassDark', [-p.x, -p.y, -p.z], [p.x, p.y, p.z], 0.0016, 6); }
    // desk with the gates
    const dz = 0.74, dk = k.at(0, 0.8, dz, 0.5, 0, 0); for (const s of [-1, 1]) { k.box('iron', 0.05, 0.74, 0.07, [s * 0.42, 0.37, dz - 0.02], { bevel: 0.008 }); k.box('iron', 0.09, 0.03, 0.34, [s * 0.42, 0.015, dz - 0.02], { bevel: 0.008 }); } k.rod('brass', [-0.42, 0.2, dz - 0.02], [0.42, 0.2, dz - 0.02], 0.012); dk.box('walnutGloss', 1.02, 0.05, 0.42, [0, 0, 0], { bevel: 0.012 }); dk.box('brass', 0.985, 0.006, 0.385, [0, 0.024, 0], { bevel: 0.002 }); dk.box('enamelBlack', 0.97, 0.006, 0.37, [0, 0.026, 0], { bevel: 0.001 }); k.collider('box', [0, 0.42, dz], [1.02, 0.84, 0.4]);
    const SW = 0.92, SH = 0.2; screenCase(dk, SW, SH, [0, 0.031, -0.07], [-Math.PI / 2, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); const hold = new THREE.Group(); hold.position.set(0, 0.8, dz); hold.rotation.x = 0.5; this.add(hold); this.screen = this.display(SW, SH, 1400, 12, [0, 0.0312, -0.07], [-Math.PI / 2, 0, 0], hold);
    (['X', 'Y', 'Z', 'H', 'S', 'T'] as Gate[]).forEach((g, i) => this.button([-0.405 + i * 0.095, 0.029, 0.115], [0, 0, 0], 0.03, i < 3 ? 'enamelBlue' : 'enamelGreen', L(`вентиль ${g}`, `gate ${g}`), () => { if (this.queue.length < 8) this.queue.push(g); }, { parent: hold, label: g, size: 0.036 }));
    this.button([0.235, 0.029, 0.115], [0, 0, 0], 0.036, 'enamelRed', L('измерить вдоль оси', 'measure along the axis'), () => this.look(), { parent: hold, label: '±', size: 0.05 }); this.button([0.345, 0.029, 0.115], [0, 0, 0], 0.03, 'enamelCream', L('сто одинаковых копий', 'a hundred identical copies'), () => this.copies(), { parent: hold, label: '100', size: 0.026, ink: '#2a1808' }); this.button([0.437, 0.029, 0.115], [0, 0, 0], 0.024, 'enamelBlack', L('начать с |0⟩', 'start from |0⟩'), () => this.prepare(), { parent: hold, label: '|0⟩', size: 0.024 });
    const gl = new THREE.Mesh(new THREE.SphereGeometry(R, 72, 48), clearGlass(0x2c5566, { body: 0.02, rim: 0.4, power: 2.8 })); gl.position.y = CY; gl.renderOrder = 8; this.add(gl);
    // state arrow
    const a = this.kit(); a.cyl('brass', 0.0105, 1, [0, 0.5, 0], { seg: 18, bevel: 0 }); this.shaft = a.build('shaft'); const b = this.kit(); b.sphere(this.ball.m, 0.03, [0, 0, 0], 26); b.lathe('brass', [[0.0105, -0.07], [0.022, -0.055], [0.024, -0.03], [0.018, -0.022]], [0, 0, 0], { seg: 24 }); this.tip = b.build('tip'); this.arrow.add(this.shaft, this.tip); this.arrow.position.y = CY; this.add(this.arrow); const hub = this.kit(); hub.sphere('brass', 0.022, [0, CY, 0], 20); this.addKit(hub, 'hub');
    const m = this.kit(); m.cyl('steel', 0.007, 2 * R + 0.3, [0, 0, 0], { seg: 14 }); m.sphere(this.ends[0].m, 0.03, [0, R + 0.16, 0], 22); m.sphere(this.ends[1].m, 0.024, [0, -R - 0.16, 0], 22); for (const s of [-1, 1]) m.lathe('brass', [[0.007, 0], [0.018, 0.004], [0.018, 0.03], [0.012, 0.04]], [0, s > 0 ? R + 0.1 : -R - 0.14, 0], { seg: 20 }); this.axis.add(m.build('axis')); this.axis.position.y = CY; this.add(this.axis);
    const q = this.kit(); q.cyl(this.ctx.lib.glow(0x7fb8ff, 1.6), 0.0035, 2 * R, [0, 0, 0], { seg: 10 }); this.gateAxis.add(q.build('gate')); this.gateAxis.position.y = CY; this.gateAxis.visible = false; this.add(this.gateAxis);
    const ends = new THREE.Object3D(); ends.position.set(0, R + 0.16, 0); this.axis.add(ends); const low = new THREE.Object3D(); low.position.set(0, -R - 0.16, 0); this.axis.add(low); for (const [o, s] of [[ends, 1], [low, -1]] as [THREE.Object3D, number][]) this.touch({ object: o, radius: 0.07, cursor: 'grab', hint: L('повернуть ось измерения', 'turn the axis of measurement'), onDrag: (i) => this.drag(i.ray, s, (v) => { const th = Math.acos(Math.max(-1, Math.min(1, v[2]))); this.put('axisT', th / RAD); if (Math.sin(th) > 0.02) this.put('axisP', ((Math.atan2(v[1], v[0]) / RAD) + 360) % 360); }, R + 0.16) });
    this.touch({ object: this.tip, radius: 0.07, cursor: 'grab', hint: L('поставить состояние', 'set the state'), onPress: () => { this.gate = null; this.queue.length = 0; this.trail.clear(); }, onDrag: (i) => this.drag(i.ray, 1, (v) => { this.v = v; this.n = [0, 0]; this.expected = plus(v, this.ax); }, R) });
    this.trail = new Trails(1, 700, { width: 0.008, life: 7 }); this.trail.paint(0, 0xff6a40); this.trail.mesh.position.y = CY; this.add(this.trail.mesh); this.sparks = new Sparks(4); this.sparks.mesh.position.y = CY; this.add(this.sparks.mesh); this.defer(() => { this.trail.dispose(); this.sparks.dispose(); });
  }
  /** Point of the sphere under the pointer; outside the rim the closest point of the outline. */
  private drag(ray: THREE.Ray, sign: number, set: (v: Vec) => void, r: number): void {
    const o = this.root.worldToLocal(ray.origin.clone()).sub(new THREE.Vector3(0, CY, 0)), d = ray.direction.clone().transformDirection(this.root.matrixWorld.clone().invert()), b = o.dot(d), c = o.lengthSq() - r * r, q = b * b - c, p = o.clone().addScaledVector(d, q > 0 ? -b - Math.sqrt(q) : -b).normalize().multiplyScalar(sign); set([p.z, p.x, p.y]);
  }
  private prepare(): void { this.v = [0, 0, 1]; this.gate = null; this.queue.length = 0; this.trail?.clear(); this.n = [0, 0]; this.expected = plus(this.v, this.ax); }
  private look(): void { const n = this.ax, p = plus(this.v, n), r = measure(this.v, n); this.gate = null; this.queue.length = 0; this.v = r.after; this.n[r.up ? 0 : 1]++; this.expected = p; this.flash = 1; this.pole = r.after; this.trail.clear(); this.ctx.audio.blip(this.at(0, CY, 0), { freq: r.up ? 1100 : 620, dur: 0.35, gain: 0.25 }); }
  /** The same state is prepared again for every copy, so it is not disturbed here. */
  private copies(): void { const n = this.ax; this.expected = plus(this.v, n); for (let i = 0; i < 100; i++) this.n[Math.random() < this.expected ? 0 : 1]++; this.ctx.audio.blip(this.at(0, CY, 0), { freq: 2400, dur: 0.3, gain: 0.2, noise: true, q: 3 }); }
  protected onParam(k: string): void { if (k === 'axisT' || k === 'axisP') { this.n = [0, 0]; this.expected = plus(this.v, this.ax); } if (k === 'trail') { this.trail.clear(); this.trail.mesh.visible = this.params.bool('trail'); } }
  protected onAction(k: string): void { if (k === 'measure') this.look(); else if (k === 'copies') this.copies(); else this.prepare(); }
  protected onReset(): void { this.prepare(); this.v = fromAngles(0.9, 0.6); this.trail.mesh.visible = true; }
  protected getState(): unknown { return { v: this.v.map((x) => +x.toFixed(4)), n: [...this.n] }; }
  protected setState(s: any): void { if (Array.isArray(s?.v) && s.v.length === 3 && s.v.every(Number.isFinite) && Math.hypot(...(s.v as Vec)) <= 1.001) this.v = [...s.v] as Vec; if (Array.isArray(s?.n) && s.n.length === 2 && s.n.every(Number.isFinite)) this.n = [...s.n]; }
  protected tick(dt: number): void {
    if (!this.gate && this.queue.length) { const g = GATES[this.queue.shift()!]; this.gate = { axis: g.axis, left: g.angle, rate: g.angle / (g.angle > 2 ? 0.9 : 0.6) }; this.n = [0, 0]; this.ctx.audio.blip(this.at(0, CY, 0), { freq: 300, dur: 0.5, gain: 0.12, slide: 1.6 }); }
    if (this.gate) { const d = Math.min(this.gate.left, this.gate.rate * dt); this.v = rotate(this.v, this.gate.axis, d); this.gate.left -= d; if (this.gate.left < 1e-9) this.gate = null; } else { const w = this.num('spin') * TAU * dt; if (w) this.v = rotate(this.v, [0, 0, 1], w); }
    const n = this.num('noise'); if (n > 0) this.v = dephase(this.v, dt, 1.6 / (n * n + 0.02)); if (!this.gate && !this.n[0] && !this.n[1]) this.expected = plus(this.v, this.ax); this.flash *= Math.exp(-dt * 3);
    if (this.params.bool('trail')) { const p = room(this.v, undefined, R); this.trail.push(0, p.x, p.y, p.z, this.time); } this.trail.flush(this.time);
  }
  protected frame(dt: number, i: FrameInfo): void {
    const up = new THREE.Vector3(0, 1, 0), l = len(this.v); room(this.v, this.shown); if (l > 1e-4) this.arrow.quaternion.setFromUnitVectors(up, this.shown.clone().normalize()); const h = Math.max(0.001, l * R - 0.05); this.shaft.scale.set(1, h, 1); this.tip.position.y = l * R; this.axis.quaternion.setFromUnitVectors(up, room(this.ax).normalize()); this.gateAxis.visible = !!this.gate; if (this.gate) this.gateAxis.quaternion.setFromUnitVectors(up, room(this.gate.axis).normalize()); this.buttonsFrame(dt);
    const a = this.ax, hot = this.flash > 0.02 ? (this.pole[0] * a[0] + this.pole[1] * a[1] + this.pole[2] * a[2] > 0 ? 0 : 1) : -1; this.ends.forEach((e, j) => (e.level.value = 0.32 + (hot === j ? this.flash * 6 : 0))); const p = room(this.pole, undefined, R); this.sparks.set(0, p.x, p.y, p.z, 0.05 + 0.2 * (1 - this.flash)); this.sparks.color(0, hot === 1 ? this.ends[1].tint.value : this.ends[0].tint.value, this.flash * 2.5); this.sparks.count = this.flash > 0.02 ? 1 : 0; this.sparks.flush(); if (i.distance < 8) this.screen.draw(dt, (g, w, hh) => this.paint(g, w, hh), i.distance < 5);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const v = this.v, r = len(v), th = Math.acos(Math.max(-1, Math.min(1, r > 1e-6 ? v[2] / r : 1))), ph = ((Math.atan2(v[1], v[0]) / RAD) + 360) % 360, s = h * 0.155, pure = r > 0.985, [a, x, y, d] = density(v); write(g, pure ? L('чистое состояние', 'pure state') : L('смесь', 'mixture'), w * 0.02, h * 0.15, s, pure ? INK.teal : INK.amber);
    if (pure) { write(g, `|ψ⟩ = ${num(Math.cos(th / 2))}|0⟩ + ${num(Math.sin(th / 2))}·e^(i${num(ph, 0)}°)|1⟩`, w * 0.02, h * 0.42, s * 0.92, INK.white, 'left', 'mono', 500); } else { write(g, `ρ₀₀ = ${num(a)}   ρ₁₁ = ${num(d)}   |ρ₀₁| = ${num(Math.hypot(x, y))}`, w * 0.02, h * 0.42, s * 0.92, INK.white, 'left', 'mono', 500); }
    write(g, `|r| = ${num(r)}   ${t(L('энтропия', 'entropy'))} ${num(entropy(v))} ${t(L('бит', 'bit'))}`, w * 0.02, h * 0.68, s * 0.95); write(g, this.gate ? L('поворот', 'turning') : L('кнопки поворачивают, ± измеряет', 'buttons turn, ± measures'), w * 0.02, h * 0.88, s * 0.85, 'rgba(223,233,220,.65)');
    const X = w * 0.63, W = w * 0.355, n = this.n[0] + this.n[1], bar = (yy: number, p: number, c: string) => { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(X, yy, W, h * 0.13); g.fillStyle = c; g.fillRect(X, yy, W * p, h * 0.13); }; write(g, `P(+) = ${num(100 * this.expected, 1)} %`, X, h * 0.15, s, INK.teal); bar(h * 0.26, this.expected, '#2b9d92'); write(g, n ? `${t(L('измерено', 'measured'))} ${num((100 * this.n[0]) / n, 1)} %` : t(L('измерений ещё нет', 'no measurements yet')), X, h * 0.53, s, INK.amber); bar(h * 0.64, n ? this.n[0] / n : 0, '#c8792a'); write(g, n ? `+ ${whole(this.n[0])}    − ${whole(this.n[1])}` : '', X, h * 0.9, s * 0.95, INK.white, 'left', 'mono', 500); void apply;
  }
}
