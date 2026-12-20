import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { advance, crossing, drive, plane, size, step, turnHours, turnRate, type Bob, type Drive } from '../../science/foucault';
import { Trails } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';

const LEN = 15.2, TOP = 15.75, W0 = Math.sqrt(9.81 / LEN), AMP = 1.75, RING = 1.86, PINS = 72, TAU = Math.PI * 2, RAIL = 2.55, HIT = 0.085, DAMP = 0.0022;
/** The magnet that keeps the swing going when “Keep swinging” is on. */
const DRIVE: Drive = { target: AMP, rate: 0.05, floor: 0.15, weak: 0.4 };

/** A fifteen-metre pendulum under the roof of the south hall. It shows that the floor turns, not the pendulum. */
export class Foucault extends Experiment {
  private b: Bob = { x: AMP, y: 0, vx: 0, vy: 0 }; private hang = new THREE.Group(); private held = false; private pins!: THREE.InstancedMesh; private fall = new Float32Array(PINS); private aim = new Float32Array(PINS); private sand!: Trails; private acc = 0; private turned = 0; private last = 0; private globe = new THREE.Group(); private tilt = new THREE.Group(); private screen!: Screen; private handleObj = new THREE.Object3D(); private hush = 0;

  constructor() {
    super({
      id: 'foucault', wing: 'lounge', title: L('Маятник Фуко', 'The Foucault pendulum'), category: 'exact', size: { w: 5.4, d: 5.4, h: 4 }, console: { x: 2.9, z: -2.5, rot: Math.PI - 0.5 }, view: { x: -0.6, z: -4.6, look: 0.9 }, spot: 0, transport: true,
      card: {
        summary: L('Маятник качается всё время в одной плоскости. Поворачивается под ним пол, а вместе с ним зал, горы и вся Земля. Вы стоите внутри доказательства, что планета вращается.', 'The pendulum keeps swinging in one plane. What turns is the floor beneath it, and with it the hall, the mountains and the whole Earth. You are standing inside the proof that the planet spins.'),
        change: L('Отведите шар рукой и отпустите. Меняйте широту и скорость вращения Земли. Клавиша V поднимает вас под крышу в систему отсчёта звёзд.', 'Draw the ball aside by hand and let go. Change the latitude and the speed of the Earth. The V key lifts you under the roof into the frame of the stars.'),
        observe: L('Шар сбивает штырьки один за другим: плоскость поворачивается. На полюсе за сутки полный круг, на экваторе поворота нет вовсе, в южном полушарии он идёт в обратную сторону.', 'The ball knocks over one pin after another: the plane is turning. At the pole it makes a full circle in a day, on the equator it does not turn at all, in the south it goes the other way round.'),
        math: L('ẍ = −ω²x + 2Ω·sin φ·ẏ\nÿ = −ω²y − 2Ω·sin φ·ẋ\nПериод T = 2π·√(l/g) = 7.8 с\nПолный поворот плоскости:\n23.93 ч / sin φ', 'ẍ = −ω²x + 2Ω·sin φ·ẏ\nÿ = −ω²y − 2Ω·sin φ·ẋ\nPeriod T = 2π·√(l/g) = 7.8 s\nFull turn of the plane:\n23.93 h / sin φ'),
        limits: L('Качания идут в настоящем времени, а вращение Земли ускорено, иначе поворота пришлось бы ждать больше суток. Поставьте ускорение ×1, и всё будет как в Пантеоне. Отклонения считаются малыми, подталкивание — простая модель магнита под полом. Пока на маятник никто не смотрит, он не останавливается: вернувшись, вы застанете его там, где он был бы к этому времени, если только стенд не стоит на паузе.', 'The swings run in real time, but the rotation of the Earth is sped up, otherwise you would wait more than a day for one turn. Set the factor to ×1 and it behaves as in the Panthéon. Swings are treated as small, and the drive is a simple model of the magnet under the floor. While nobody watches, the pendulum does not stop: when you come back it is where it would be by then, unless the exhibit is paused.'),
      },
      params: {
        lat: { type: 'number', label: L('Широта', 'Latitude'), min: -90, max: 90, default: 47, unit: L('°', '°'), digits: 0 },
        earth: { type: 'number', label: L('Земля быстрее', 'Earth faster'), min: 1, max: 2000, default: 400, log: true, unit: L('×', '×'), digits: 0 },
        push: { type: 'bool', label: L('Подталкивать', 'Keep swinging'), default: true },
        sand: { type: 'bool', label: L('След', 'Trace'), default: true },
        pins: { type: 'action', label: L('Поставить', 'Set up pins') },
        start: { type: 'action', label: L('Запустить', 'Start again') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cyl('marbleBlack', 2.25, 0.03, [0, 0.015, 0], { seg: 140 }); for (const [r, w] of [[2.25, 0.02], [2.06, 0.005], [1.96, 0.003], [0.42, 0.006]]) k.torus('brass', r, w, [0, 0.03, 0], { seg: 180, sides: 8 });
    for (let i = 0; i < 360; i += 2) { const a = (i / 360) * TAU, l = i % 10 ? 0.035 : i % 30 ? 0.06 : 0.1; k.at(0, 0, 0, 0, -a).box('brass', 0.005, 0.003, l, [0, 0.031, -2.06 + l / 2], { bevel: 0 }); if (i % 30 === 0) k.at(0, 0, 0, 0, -a).label(`${i}`, [0, 0.0325, -2.155], 0.075, { font: 'serif', weight: 700, r: [-Math.PI / 2, 0, 0] } as never); }
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, l = i % 4 ? (i % 2 ? 0.62 : 0.95) : 1.5, w = i % 4 ? 0.07 : 0.13, q = k.at(0, 0, 0, 0, a); q.extrude(i % 2 ? 'brassDark' : 'brass', [[0, 0.42], [w, 0.48], [0, l]], 0.003, [0, 0.0295, 0], { r: [-Math.PI / 2, 0, 0], bevel: 0 }); q.extrude(i % 2 ? 'steel' : 'copper', [[0, 0.42], [0, l], [-w, 0.48]], 0.003, [0, 0.0295, 0], { r: [-Math.PI / 2, 0, 0], bevel: 0 }); }
    // railing with a gap for the console
    const n = 22, skip = (i: number) => i === 18 || i === 19; for (let i = 0; i < n; i++) { if (skip(i)) continue; const a = (i / n) * TAU, x = Math.cos(a) * RAIL, z = Math.sin(a) * RAIL; k.lathe('brass', [[0.06, 0], [0.06, 0.012], [0.02, 0.04], [0.014, 0.09], [0.014, 0.8], [0.022, 0.82], [0.03, 0.86], [0.02, 0.9], [0, 0.905]], [x, 0, z], { seg: 20 }); const j = i + 1; if (!skip(j % n)) { const b = (j / n) * TAU; k.cable([x, 0.82, z], [Math.cos(b) * RAIL, 0.82, Math.sin(b) * RAIL], 0.09, 0.013, 'velvet'); } }
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * TAU; k.collider('cylinder', [Math.cos(a) * 2.5, 0.45, Math.sin(a) * 2.5], [0.34, 0.9, 0.34]); }
    k.lathe('brassDark', [[0.05, TOP], [0.12, TOP + 0.06], [0.3, TOP + 0.12], [0.34, TOP + 0.2], [0, TOP + 0.21]], [0, 0, 0], { seg: 40 }); k.torus('copper', 0.2, 0.05, [0, TOP - 0.04, 0], { seg: 60, sides: 16 });
    // a small Earth that shows where the hall is
    const s = k.at(-2.35, 0, -2.35); s.lathe('walnutGloss', [[0.2, 0], [0.2, 0.05], [0.06, 0.12], [0.045, 0.5], [0.06, 0.82], [0.16, 0.88], [0.16, 0.92], [0, 0.92]], [0, 0, 0], { seg: 40 }); s.lathe('brass', [[0.06, 0.92], [0.05, 0.94], [0.012, 0.98], [0.012, 1.0]], [0, 0, 0], { seg: 24 }); s.collider('cylinder', [0, 0.6, 0], [0.22, 1.2, 0.22]);
    const R = k.at(0, 0, -2.62, 0, Math.PI); screenCase(R, 0.9, 0.3, [0, 0.62, 0], [-0.5, 0, 0], { mat: 'brassDark', depth: 0.03 }); for (const e of [-1, 1]) R.rod('brass', [e * 0.32, 0, -0.02], [e * 0.32, 0.56, -0.02], 0.014); this.addKit(k);
    this.screen = new Screen(0.9, 0.3, 1500, 10); const hold = new THREE.Group(); hold.position.set(0, 0.6265, -2.62 - 0.0185); hold.rotation.set(0, Math.PI, 0); this.screen.mesh.rotation.x = -0.5; this.screen.mesh.position.set(0, 0.001, 0.002); hold.add(this.screen.mesh); this.root.add(hold); this.defer(() => this.screen.dispose());
    const e = this.kit(); e.sphere('enamelBlue', 0.15, [0, 0, 0], 40); for (let i = 0; i < 6; i++) e.torus('brass', 0.1503, 0.0008, [0, 0, 0], { r: [Math.PI / 2, 0, (i / 6) * Math.PI], seg: 70, sides: 5 }); for (const y of [-0.1, -0.05, 0, 0.05, 0.1]) e.torus('brass', Math.sqrt(0.1503 ** 2 - y * y), 0.0008, [0, y, 0], { seg: 70, sides: 5 }); e.rod('steel', [0, -0.18, 0], [0, 0.18, 0], 0.004); this.globe.add(e.build('earth'));
    const pin = this.kit(); pin.rod('brass', [0, 0.148, 0], [0, 0.21, 0], 0.0025, 8); pin.torus('copper', 0.028, 0.002, [0, 0.152, 0], { seg: 30 }); pin.sphere('enamelRed', 0.009, [0, 0.21, 0], 14); this.tilt.add(pin.build('here')); this.globe.add(this.tilt); this.globe.position.set(-2.35, 1.17, -2.35); this.root.add(this.globe); this.globe.rotation.order = 'ZXY';
    // the bob hangs from its pivot; everything below turns about the point under the roof
    const h = this.kit(); h.rod('steel', [0, -LEN + 0.25, 0], [0, 0, 0], 0.0035, 8); h.lathe('brass', [[0, -0.265], [0.012, -0.2], [0.05, -0.172], [0.12, -0.125], [0.165, -0.05], [0.175, 0], [0.165, 0.05], [0.12, 0.125], [0.05, 0.172], [0.028, 0.19], [0.02, 0.25], [0, 0.26]], [0, -LEN, 0], { seg: 72 }); h.torus('copper', 0.1752, 0.006, [0, -LEN, 0], { seg: 90 }); h.torus('brassDark', 0.15, 0.003, [0, -LEN + 0.09, 0], { seg: 80 }); h.torus('brassDark', 0.15, 0.003, [0, -LEN - 0.09, 0], { seg: 80 }); this.hang.position.y = TOP; this.hang.add(h.build('bob')); this.root.add(this.hang);
    const p = this.kit(); p.lathe('ivory', [[0.011, 0], [0.013, 0.02], [0.006, 0.045], [0.0055, 0.11], [0.011, 0.125], [0.011, 0.135], [0, 0.145]], [0, 0, 0], { seg: 14 }); const src = p.build('pin').children[0] as THREE.Mesh; this.pins = new THREE.InstancedMesh(src.geometry, src.material, PINS); this.pins.castShadow = true; this.pins.frustumCulled = false; this.root.add(this.pins); this.setPins();
    this.sand = new Trails(1, 2400, { width: 0.009, life: 190, color: (c) => c }); this.sand.paint(0, 0xffc070); this.root.add(this.sand.mesh);
    this.handleObj.position.set(AMP, TOP - LEN, 0); this.root.add(this.handleObj); this.handle(this.handleObj, 'xz', 0.24, L('Отвести и отпустить', 'Draw aside and release'), (q) => { const l = Math.hypot(q.x, q.z), f = Math.min(1, 1.95 / Math.max(l, 1e-6)); this.b = { x: q.x * f, y: -q.z * f, vx: 0, vy: 0 }; this.held = true; this.place(); }, { reach: 4.4, onRelease: () => { this.held = false; this.sand.push(0, NaN, 0, 0, this.time); } });
    this.insideView = { label: L('Вид из системы звёзд', 'The view from the stars'), fov: 62, update: (c, dt) => { void dt; c.position.copy(this.root.localToWorld(new THREE.Vector3(0, 8.6, 0))); c.up.set(Math.sin(this.turned), 0, -Math.cos(this.turned)); c.lookAt(this.root.localToWorld(new THREE.Vector3(0, 0, 0))); c.up.set(0, 1, 0); } };
    this.place();
  }
  private setPins(): void { this.fall.fill(0); for (let i = 0; i < PINS; i++) this.aim[i] = (i / PINS) * TAU; this.drawPins(); }
  private drawPins(): void { const m = new THREE.Matrix4(), q = new THREE.Quaternion(); for (let i = 0; i < PINS; i++) { const a = this.aim[i], x = Math.cos(a), z = -Math.sin(a), f = Math.min(1, this.fall[i]); q.setFromAxisAngle(new THREE.Vector3(z, 0, -x), f * f * 1.5); m.compose(new THREE.Vector3(x * RING, 0.032 + f * 0.008, z * RING), q, new THREE.Vector3(1, 1, 1)); this.pins.setMatrixAt(i, m); } this.pins.instanceMatrix.needsUpdate = true; }
  private place(): void { const d = new THREE.Vector3(this.b.x, -Math.sqrt(LEN * LEN - this.b.x ** 2 - this.b.y ** 2), -this.b.y).divideScalar(LEN); this.hang.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d); this.handleObj.position.set(this.b.x, TOP + d.y * LEN, -this.b.y); }
  protected onAction(key: string): void { this.setPins(); if (key === 'start') { this.b = { x: AMP, y: 0, vx: 0, vy: 0 }; this.sand.clear(0); this.turned = 0; } }
  protected onReset(): void { this.onAction('start'); this.place(); }
  /**
   * Nobody looked, and the pendulum went on: the floor turned, the bob kept swinging, the swing died down or was kept up by the drive.
   * All of it in closed form, however long the pause. The pins the swing reached on the way are down, the old trace in the sand is gone.
   */
  protected skip(seconds: number): boolean {
    const w = turnRate(this.num('lat'), this.num('earth')); this.turned += w * seconds; this.last += seconds * this.num('earth') * (TAU / 86164); if (this.held) return true;
    const d = this.params.bool('push') ? DRIVE : null; this.knock(size(this.b, W0, w), plane(this.b, W0), w, seconds, d);
    this.b = advance(this.b, W0, w, DAMP, seconds, d); this.sand.clear(0); this.place(); return true;
  }
  /** Pins the swing would have reached while the plane turned through the skipped time: only while the swing was wide enough. */
  private knock(A0: number, p0: number, w: number, T: number, d: Drive | null): void {
    const reach = RING - HIT, c = crossing(A0, T, DAMP, d, reach); let t0 = 0, t1 = T; if (A0 >= reach) { if (c !== null) t1 = c; } else { if (c === null) return; t0 = c; }
    const tol = Math.asin(HIT / RING), sweep = Math.abs(w) * (t1 - t0), from = p0 + w * t0, sg = w < 0 ? -1 : 1; let moved = false;
    for (let p = 0; p < PINS; p++) { if (this.fall[p]) continue; let a = (sg * (this.aim[p] - from) + tol) % Math.PI; if (a < 0) a += Math.PI; if (sweep + 2 * tol >= Math.PI || a <= sweep + 2 * tol) { this.fall[p] = 1; moved = true; } } if (moved) this.drawPins();
  }
  protected tick(dt: number, i: FrameInfo): void {
    const w = turnRate(this.num('lat'), this.num('earth')); this.turned += w * dt; if (this.held) return;
    const n = 4, h = dt / n; let moved = false; for (let s = 0; s < n; s++) {
      this.b = step(this.b, W0, w, DAMP, h); if (this.params.bool('push')) this.b = drive(this.b, W0, DRIVE, h);
      const r = Math.hypot(this.b.x, this.b.y); if (r > RING - 0.2) for (let p = 0; p < PINS; p++) if (!this.fall[p] && Math.hypot(this.b.x - Math.cos(this.aim[p]) * RING, this.b.y - Math.sin(this.aim[p]) * RING) < HIT) { this.fall[p] = 0.001; moved = true; if (i.distance < 9) this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(this.b.x, 0.05, -this.b.y)), { freq: 1900, dur: 0.07, gain: 0.25, noise: true, q: 3 }); }
    }
    for (let p = 0; p < PINS; p++) if (this.fall[p] && this.fall[p] < 1) { this.fall[p] = Math.min(1, this.fall[p] + dt * 3.2); moved = true; } if (moved) this.drawPins(); if (this.fall.every((f) => f >= 1)) { this.hush += dt; if (this.hush > 4) { this.hush = 0; this.setPins(); } }
    this.acc += dt; if (this.acc > 0.085) { this.acc = 0; if (this.params.bool('sand')) this.sand.push(0, this.b.x, 0.036, -this.b.y, this.time); else this.sand.push(0, NaN, 0, 0, this.time); } this.sand.flush(this.time); this.place();
  }
  protected frame(dt: number, i: FrameInfo): void {
    const lat = this.num('lat'); this.tilt.rotation.z = ((lat - 90) * Math.PI) / 180; if (!this.paused) this.last += dt * this.speed * this.num('earth') * (TAU / 86164); this.globe.rotation.set(0, this.last % TAU, 0.41);
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); const H = turnHours(lat), a = ((((this.turned * 57.29578) % 360) + 360) % 360), f = this.num('earth'); g.textAlign = 'left'; g.fillStyle = INK.text; g.font = `500 ${h * 0.135}px Inter, sans-serif`; g.fillText(t(L('пол повернулся на', 'the floor has turned by')), w * 0.04, h * 0.25); g.fillStyle = INK.amber; g.font = `700 ${h * 0.34}px Inter, sans-serif`; g.fillText(`${(a > 180 ? 360 - a : a).toFixed(1)}°`, w * 0.04, h * 0.62); g.fillStyle = INK.teal; g.font = `500 ${h * 0.125}px Inter, sans-serif`;
      g.fillText(Number.isFinite(H) && H < 5000 ? t(L(`полный круг за ${H.toFixed(1)} ч, здесь за ${((H * 60) / f).toFixed(1)} мин`, `full circle in ${H.toFixed(1)} h, here in ${((H * 60) / f).toFixed(1)} min`)) : t(L('на экваторе плоскость стоит на месте', 'on the equator the plane stands still')), w * 0.04, h * 0.87);
      const x = w * 0.84, y = h * 0.42, r = h * 0.32, p = plane(this.b, W0); g.strokeStyle = INK.axis; g.lineWidth = h * 0.012; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.strokeStyle = INK.amber; g.lineWidth = h * 0.03; g.beginPath(); g.moveTo(x + Math.cos(p) * r, y - Math.sin(p) * r); g.lineTo(x - Math.cos(p) * r, y + Math.sin(p) * r); g.stroke();
    }, i.distance < 7);
  }
}
