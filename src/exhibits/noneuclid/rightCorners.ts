import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import type { Portal } from '../../rendering/portals';
import { INK, Screen, screenCase } from '../../visual/screen';
import { DEEP, Den, type Lamp } from './den';

const W = 1.6, H = 2.75, A = 2.35, h = W / 2, GAP = 10, NMAX = 6, DOOR = { w: 1.0, h: 2.2, z: -0.95 };
const PAINT = [0x6e2a22, 0x1f4a52, 0x7a5a1e, 0x2e4a2a, 0x43305c, 0x2a3c66];

/** A corridor with right-angled corners that closes after three, five or six of them. */
export class RightCorners extends Experiment {
  private den!: Den; private portals: Portal[] = []; private aims: THREE.Object3D[] = []; private entry: THREE.Object3D[] = []; private exit: THREE.Object3D[] = [];
  private turns = 0; private screen!: Screen; private buttons: THREE.Group[] = []; private gem: THREE.Group[] = [];

  constructor() {
    super({
      id: 'right-corners', wing: 'noneuclid', title: L('Треугольник из прямых углов', 'The triangle of right angles'), category: 'simplified', size: { w: 2.3, d: 2.1, h: 3.5 }, console: { x: 1.65, z: 1.25, rot: -0.35 }, view: { x: -0.25, z: 3.6, look: 1.35 }, spot: 0.7, transport: false,
      card: {
        summary: L('Внутри будки коридор с прямыми углами. Поверните направо три раза, и вы снова у входа, хотя для квадрата нужен ещё один поворот.', 'Inside the booth is a corridor with right-angled corners. Turn right three times and you are back at the entrance, although a square needs one more turn.'),
        change: L('Войдите и идите вдоль латунной линии. Кнопками у входа или на пульте выберите, сколько углов в коридоре: от трёх до шести.', 'Walk in and follow the brass line. With the buttons by the entrance or on the console choose how many corners the corridor has, from three to six.'),
        observe: L('У каждого угла свой цвет и своя фигура, так что место легко узнать. Треугольник с тремя прямыми углами бывает на шаре: от полюса к экватору, четверть экватора и обратно к полюсу. Пять и шесть прямых углов замыкаются только там, где пространство изогнуто в обратную сторону.', 'Every corner has its own colour and its own solid, so you will recognise the place. A triangle with three right angles exists on a ball: from the pole to the equator, a quarter along it and back to the pole. Five and six right angles close up only where space is curved the other way.'),
        math: L('Сумма углов многоугольника:\nΣ = (n − 2)·180° + K·S\nn = 3: 270° = 180° + 90°,  K > 0\nn = 4: 360° = 360°,        K = 0\nn = 5: 450° = 540° − 90°,  K < 0\nn = 6: 540° = 720° − 180°, K < 0', 'Sum of the angles of a polygon:\nΣ = (n − 2)·180° + K·S\nn = 3: 270° = 180° + 90°,  K > 0\nn = 4: 360° = 360°,        K = 0\nn = 5: 450° = 540° − 90°,  K < 0\nn = 6: 540° = 720° − 180°, K < 0'),
        limits: L('Это не изогнутое пространство, а плоские куски коридора, сшитые порталами. Кривизна здесь спрятана в одной точке, в середине стены, которую вы обходите. Настоящее гиперболическое пространство показано в соседнем иллюминаторе.', 'This is not curved space but flat pieces of corridor sewn together by portals. The curvature is hidden in a single point, inside the wall you walk around. Real hyperbolic space is shown in the porthole nearby.'),
      },
      params: { corners: { type: 'number', label: L('Углов', 'Corners'), min: 3, max: 6, default: 3, step: 1, digits: 0 } },
    });
  }

  protected build(): void {
    const at = this.root.position, o: [number, number, number] = [at.x - 25, DEEP, at.z], lamps: Lamp[] = [];
    for (let i = 0; i < NMAX; i++) lamps.push({ at: [i * GAP + 0.25, 2.35, -A + 0.25], color: 0xffd2a0, power: 5.5, range: 5.5 });
    this.den = new Den(this.ctx, this.root, o, lamps, [0xffe8cc, 0x4a3628, 0.5]); this.defer(() => this.den.dispose());
    this.booth();
    const k = this.den.kit(); for (let i = 0; i < NMAX; i++) this.tile(i, k.at(i * GAP, 0, 0)); this.addKit(k, 'corridor', this.den.group);
    this.annex.push(this.den.box([-2, -1, -5], [NMAX * GAP, 4, 2]));
    // portals: hall door, then exit and entry of every piece
    const P = this.ctx.portals, outer = new THREE.Object3D(); outer.position.set(0, 0.0, 0.86); this.root.add(outer);
    const inner = this.den.door(-h, 0, DOOR.z, Math.PI / 2), look = { ...DOOR, width: DOOR.w, height: DOOR.h, arch: true, fog: 0x2a1c12, maxDepth: 2, range: 11 };
    for (let i = 0; i < NMAX; i++) { this.entry.push(this.den.door(i * GAP, 0, 0, Math.PI)); this.exit.push(this.den.door(i * GAP + A, 0, -A, -Math.PI / 2)); }
    const O = { width: W, height: H, fog: 0x3a2a1c, maxDepth: 2, range: 9 }, aim = () => { const q = new THREE.Object3D(); this.den.group.add(q); this.aims.push(q); return q; };
    const doors = [...P.pair(outer, inner, look)]; for (let i = 0; i < NMAX; i++) { this.portals.push(P.add(this.exit[i], aim(), { ...O, onCross: () => this.count(1) })); this.portals.push(P.add(this.entry[i], aim(), { ...O, onCross: () => this.count(-1) })); }
    this.defer(() => { for (const p of [...doors, ...this.portals]) P.remove(p); });
    this.link();
  }
  private count(d: number): void { this.turns += d; this.screen.invalidate(); }
  private get n(): number { return Math.round(this.num('corners')); }
  /** Sews the pieces into a ring of n corners. */
  private link(): void {
    const n = this.n, copy = (a: THREE.Object3D, b: THREE.Object3D) => { a.position.copy(b.position); a.quaternion.copy(b.quaternion); a.updateWorldMatrix(true, false); };
    for (let i = 0; i < NMAX; i++) { const on = i < n; copy(this.aims[i * 2], this.entry[(i + 1) % n]); copy(this.aims[i * 2 + 1], this.exit[(i - 1 + n) % n]); for (const p of [this.portals[i * 2], this.portals[i * 2 + 1]]) { p.enabled = on; p.refresh(); } }
    this.buttons.forEach((b, i) => { b.position.x = i + 3 === n ? h - 0.012 : h - 0.03; }); this.turns = 0; this.screen?.invalidate();
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'corners') this.link(); }
  protected onReset(): void { this.link(); }

  /** The booth in the hall: hardly bigger than a wardrobe. */
  private booth(): void {
    const k = this.kit(), w = 2.1, d = 1.72, H0 = 2.62, r = DOOR.w / 2;
    const front: [number, number][] = [[-w / 2, H0], [-w / 2, 0], [-r, 0]]; for (let i = 20; i >= 0; i--) { const a = (i / 20) * Math.PI; front.push([Math.cos(a) * r, DOOR.h - r + Math.sin(a) * r]); }
    front.push([r, 0], [w / 2, 0], [w / 2, H0]); k.extrude('walnut', front, 0.08, [0, 0, 0.79], { bevel: 0.003 });
    for (const q of [-1, 1]) { k.box('walnut', 0.07, H0, d - 0.1, [q * (w / 2 - 0.035), H0 / 2, 0], { bevel: 0.006 }); for (const y of [0.75, 1.75]) k.box('walnutGloss', 0.02, 0.8, d - 0.45, [q * (w / 2 + 0.005), y + 0.05, 0], { bevel: 0.012 }); k.box('brassDark', 0.1, 0.12, d + 0.02, [q * (w / 2 - 0.02), 0.06, 0], { bevel: 0.01 }); k.box('brassDark', (w - DOOR.w) / 2 - 0.1, 0.12, 0.03, [q * (w + DOOR.w) * 0.25, 0.06, 0.885], { bevel: 0.008 }); for (const z of [-1, 1]) k.cyl('brass', 0.028, H0, [q * (w / 2), H0 / 2, z * 0.83], { seg: 20 }); }
    k.box('walnut', w, H0, 0.07, [0, H0 / 2, -0.8], { bevel: 0.006 }); k.box('walnutGloss', w + 0.16, 0.07, d + 0.2, [0, H0 + 0.03, 0], { bevel: 0.02 }); k.box('brass', w + 0.2, 0.02, d + 0.24, [0, H0 + 0.075, 0], { bevel: 0.006 }); k.box('walnut', w - 0.1, 0.1, d - 0.1, [0, H0 + 0.13, 0], { bevel: 0.02 });
    const arch: [number, number, number][] = [[-r - 0.02, 0, 0.885], [-r - 0.02, DOOR.h - r, 0.885]]; for (let i = 1; i < 24; i++) { const a = Math.PI - (i / 24) * Math.PI; arch.push([Math.cos(a) * (r + 0.02), DOOR.h - r + Math.sin(a) * (r + 0.02), 0.885]); } arch.push([r + 0.02, DOOR.h - r, 0.885], [r + 0.02, 0, 0.885]); k.tube('brass', arch, 0.018, { sides: 12 });
    k.label(L('СНАРУЖИ 3 м²', 'OUTSIDE 3 m²'), [0, 2.42, 0.879], 0.07, { font: 'serif', weight: 700 } as never);
    // the model on the roof: an eighth of a ball has three right angles
    const R = 0.24, y = H0 + 0.5; k.lathe('brass', [[0.14, H0 + 0.18], [0.14, H0 + 0.2], [0.05, H0 + 0.22], [0.03, y - R], [0, y - R]], [0, 0, 0.1], { seg: 36 }); k.sphere('enamelBlue', R, [0, y, 0.1], 48);
    const e = [[0, 1, 0], [-0.707, 0, 0.707], [0.707, 0, 0.707]].map((v) => new THREE.Vector3(...(v as [number, number, number]))), glow = this.ctx.lib.glow(0xff9c3a, 2.2);
    for (let i = 0; i < 3; i++) { const a = e[i], b = e[(i + 1) % 3], pts: [number, number, number][] = []; for (let j = 0; j <= 24; j++) { const q = (j / 24) * (Math.PI / 2), v = a.clone().multiplyScalar(Math.cos(q)).addScaledVector(b, Math.sin(q)).multiplyScalar(R + 0.004); pts.push([v.x, v.y + y, v.z + 0.1]); } k.tube(glow, pts, 0.007, { sides: 8 }); }
    for (const q of [-1, 1]) k.collider('box', [q * (w / 2 - 0.15), 1.3, 0.83], [0.5, 2.6, 0.1]); for (const q of [-1, 1]) k.collider('box', [q * (w / 2 - 0.03), 1.3, 0], [0.08, 2.6, d]); k.collider('box', [0, 1.3, -0.35], [w, 2.6, 0.08]);
    this.addKit(k);
  }

  private tile(i: number, k: ReturnType<Den['kit']>): void {
    const paint = this.den.lib.solid(PAINT[i], 0.55), T = 0.12, L1 = A + h;
    /** A wall along x or z between two points, with panelling on the side that faces the corridor. */
    const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, y0 = 0) => {
      const len = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2, q = k.at(cx, 0, cz, 0, Math.atan2(nx, nz));
      q.box('plaster', len, H - Math.max(1.05, y0), T, [0, (H + Math.max(1.05, y0)) / 2, -T / 2], { bevel: 0 });
      if (y0 < 0.1) {
        q.box(paint, len, 1.05, T, [0, 0.525, -T / 2], { bevel: 0 }); q.box('walnut', len, 0.14, 0.025, [0, 0.07, 0.0125], { bevel: 0.006 }); q.box('walnutGloss', len, 0.05, 0.035, [0, 1.05, 0.0175], { bevel: 0.01 }); q.box('brass', len, 0.006, 0.037, [0, 1.085, 0.0175], { bevel: 0 });
        const n = Math.max(1, Math.round(len / 0.75)); for (let j = 0; j < n; j++) { const x = -len / 2 + (len * (j + 0.5)) / n, pw = len / n - 0.16; if (pw > 0.15) for (const [a, b, c, d] of [[0, 0.9, pw, 0.012], [0, 0.26, pw, 0.012], [-pw / 2, 0.58, 0.012, 0.65], [pw / 2, 0.58, 0.012, 0.65]]) q.box(paint, c, d, 0.02, [x + a, b, 0.006], { bevel: 0.004 }); }
        q.collider('box', [0, H / 2, -T / 2], [len, H, T]);
      }
      q.box('walnut', len, 0.07, 0.05, [0, H - 0.035, 0.025], { bevel: 0.012 });
    };
    if (i) wall(-h, 0, -h, -L1, 1, 0); else {
      const a = DOOR.z + DOOR.w / 2, b = DOOR.z - DOOR.w / 2; wall(-h, 0, -h, a, 1, 0); wall(-h, b, -h, -L1, 1, 0); const r = DOOR.w / 2, s = new THREE.Shape(), q = k.at(-h, 0, DOOR.z, 0, Math.PI / 2);
      s.moveTo(-r, DOOR.h - r); s.absarc(0, DOOR.h - r, r, Math.PI, 0, true); s.lineTo(r, H); s.lineTo(-r, H); s.closePath(); q.extrude('plaster', s, T, [0, 0, -T], { bevel: 0 });
      const arch: [number, number, number][] = [[-r, 0, 0.01], [-r, DOOR.h - r, 0.01]]; for (let j = 1; j < 24; j++) { const g = Math.PI - (j / 24) * Math.PI; arch.push([Math.cos(g) * r, DOOR.h - r + Math.sin(g) * r, 0.01]); } arch.push([r, DOOR.h - r, 0.01], [r, 0, 0.01]); q.tube('brass', arch, 0.02, { sides: 12 }); q.label(L('ВЫХОД', 'EXIT'), [0, DOOR.h + 0.14, 0.004], 0.07, { font: 'serif', weight: 700 } as never); q.collider('box', [0, H / 2, -0.42], [DOOR.w, H, 0.1]);
    }
    wall(-h, -L1, A, -L1, 0, 1); wall(h, 0, h, -(A - h), -1, 0); wall(h, -(A - h), A, -(A - h), 0, -1);
    k.box('parquet', W, 0.06, L1, [0, -0.03, -L1 / 2], { bevel: 0 }); k.box('parquet', A - h, 0.06, W, [(A + h) / 2, -0.03, -A], { bevel: 0 }); k.box('plaster', W + 0.2, 0.06, L1 + 0.1, [0, H + 0.03, -L1 / 2], { bevel: 0 }); k.box('plaster', A - h, 0.06, W + 0.2, [(A + h) / 2, H + 0.03, -A], { bevel: 0 });
    k.collider('box', [0.4, -0.15, -A / 2 - 0.4], [A * 2 + 2, 0.3, A + 3]); // one slab under the whole piece
    // the side of the polygon, inlaid in the floor, and its right angle
    k.box('brass', 0.03, 0.004, A, [0, 0.001, -A / 2], { bevel: 0 }); k.box('brass', A, 0.004, 0.03, [A / 2, 0.001, -A], { bevel: 0 }); k.box('brass', 0.018, 0.004, 0.3, [0.3, 0.001, -A + 0.15], { bevel: 0 }); k.box('brass', 0.3, 0.004, 0.018, [0.15, 0.001, -A + 0.3], { bevel: 0 }); k.cyl('brass', 0.06, 0.006, [0, 0.001, -A], { seg: 30 });
    // ceiling lamp
    k.rod('brass', [0, H, -A], [0, H - 0.18, -A], 0.008); k.lathe('brass', [[0.02, H - 0.16], [0.13, H - 0.25], [0.17, H - 0.27], [0.165, H - 0.262], [0.02, H - 0.175]], [0, 0, -A], { seg: 36 }); k.sphere(this.ctx.lib.glow(0xffdca8, 2.4), 0.055, [0, H - 0.25, -A], 20);
    // number and a solid in the corner
    const c = k.at(-h + 0.3, 0, -L1 + 0.3); c.plinth(0.17, 0.95, [0, 0, 0], { body: 'marbleBlack', top: 'marbleWhite', collide: false }); c.collider('cylinder', [0, 0.5, 0], [0.17, 1, 0]); c.torus('brass', 0.07, 0.006, [0, 0.96, 0], { seg: 40 });
    const p = k.at(0.45, 1.66, -L1 + 0.005); p.box('walnutGloss', 0.62, 0.62, 0.03, [0, 0, 0.015], { bevel: 0.01 }); p.box('paper', 0.54, 0.54, 0.004, [0, 0, 0.033], { bevel: 0 }); p.label(String(i + 1), [0, 0.02, 0.0365], 0.34, { font: 'serif', weight: 700, color: '#140a04' } as never); p.label(L('угол 90°', 'angle 90°'), [0, -0.2, 0.0365], 0.045, { font: 'serif', italic: true, color: '#140a04' } as never);
    const G = [new THREE.TetrahedronGeometry(0.16), new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.OctahedronGeometry(0.16), new THREE.DodecahedronGeometry(0.15), new THREE.IcosahedronGeometry(0.155), new THREE.TorusGeometry(0.11, 0.045, 20, 60)][i], gk = this.den.kit(); gk.geo(this.den.lib.solid([0xe0a030, 0x2c9aa8, 0xd8c020, 0x58a048, 0x9a6ad0, 0x4a78d8][i], 0.25, 0.35), G);
    const g = gk.build('gem'); g.position.set(i * GAP - h + 0.3, 1.2, -L1 + 0.3); this.den.group.add(g); this.gem.push(g);
    if (!i) {
      const s = k.at(h, 1.62, -0.78, 0, -Math.PI / 2); screenCase(s, 0.8, 0.46, [0, 0, 0.02], [0, 0, 0], { mat: 'brassDark', depth: 0.04 }); this.screen = new Screen(0.8, 0.46, 900, 6); this.screen.mesh.position.set(h - 0.05, 1.62, -0.78); this.screen.mesh.rotation.y = -Math.PI / 2; this.den.group.add(this.screen.mesh); this.defer(() => this.screen.dispose());
      for (let j = 0; j < 4; j++) { const z = -0.78 + (j - 1.5) * 0.17, b = this.den.kit(); s.cyl('brassDark', 0.045, 0.012, [(j - 1.5) * 0.17, -0.36, 0.006], { r: [Math.PI / 2, 0, 0], seg: 30 }); s.label(String(j + 3), [(j - 1.5) * 0.17, -0.44, 0.003], 0.055, { font: 'serif', weight: 700, color: '#140a04' } as never); b.cyl('enamelRed', 0.034, 0.03, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 30, bevel: 0.006 }); const m = b.build('button'); m.position.set(h - 0.03, 1.26, z); this.den.group.add(m); this.buttons.push(m); this.touch({ object: m, radius: 0.07, cursor: 'press', hint: L(`Углов: ${j + 3}`, `Corners: ${j + 3}`), reach: 2.2, onPress: () => { this.params.set('corners', j + 3); this.ctx.audio.blip(m.getWorldPosition(new THREE.Vector3()), { freq: 620, dur: 0.08, gain: 0.15 }); } } as never); }
    }
  }

  protected frame(dt: number, _i: FrameInfo): void {
    this.den.update(); for (const g of this.gem) { g.rotation.y += dt * 0.4; g.rotation.x += dt * 0.13; }
    this.screen.draw(dt, (g, w, H0) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, H0); const n = this.n, sum = n * 90, flat = (n - 2) * 180, cx = w * 0.24, cy = H0 * 0.52, R = H0 * 0.34, bend = (sum - flat) / 180;
      g.strokeStyle = INK.amber; g.lineWidth = 5; g.beginPath(); const P = (i: number) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; };
      for (let i = 0; i < n; i++) { const [x0, y0] = P(i), [x1, y1] = P(i + 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(mx - cx, my - cy) || 1, f = bend * R * (bend > 0 ? 1.15 : 0.75); if (!i) g.moveTo(x0, y0); g.quadraticCurveTo(mx + ((mx - cx) / l) * f, my + ((my - cy) / l) * f, x1, y1); } g.stroke();
      const here = ((this.turns % n) + n) % n; g.fillStyle = INK.red; const [hx, hy] = P(here); g.beginPath(); g.arc(hx, hy, 11, 0, 7); g.fill();
      g.textAlign = 'left'; g.fillStyle = INK.text; g.font = `600 ${H0 * 0.105}px Inter, sans-serif`; const x = w * 0.47; g.fillText(`${n} × 90° = ${sum}°`, x, H0 * 0.27); g.fillStyle = INK.teal; g.font = `500 ${H0 * 0.075}px Inter, sans-serif`; g.fillText(t(L(`на плоскости ${flat}°`, `on a plane ${flat}°`)), x, H0 * 0.42);
      g.fillStyle = INK.amber; g.fillText(t(bend > 0.01 ? L('изгиб как у шара', 'curved like a ball') : bend < -0.01 ? L('изгиб как у седла', 'curved like a saddle') : L('обычный квадрат', 'an ordinary square')), x, H0 * 0.56);
      g.fillStyle = INK.text; g.fillText(t(L(`поворотов: ${Math.abs(this.turns)}`, `turns made: ${Math.abs(this.turns)}`)), x, H0 * 0.76);
    });
  }
}
