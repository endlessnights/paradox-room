import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { Trails } from '../../visual/lines';

const R = 2.42, RO = 2.58, LEN = 3.0, CY = 2.62, SEG = 48, TAU = Math.PI * 2, LIFT = CY - R;
type V3 = [number, number, number];

/** A wooden drum in which "down" is wherever your feet are: one can walk over the ceiling. */
export class Drum extends Experiment {
  private ball!: THREE.Group; private trail!: Trails; private inside = false; private b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, on: false, t: 0 };

  constructor() {
    super({
      id: 'gravity-drum', wing: 'noneuclid', title: L('Барабан, где низ под ногами', 'The drum where down is under your feet'), category: 'simplified', size: { w: 5.4, d: 3.6, h: 5.3 }, console: { x: 3.25, z: 1.95, rot: -0.4 }, view: { x: -0.3, z: 5.6, look: 2.2 }, spot: 0.3,
      card: {
        summary: L('Войдите и идите вбок. Пол поднимется за вами на стену, на потолок и вернётся обратно, а вы всё это время будете стоять ровно.', 'Step in and walk sideways. The floor follows you up the wall, over the ceiling and back down, while you stand upright all the time.'),
        change: L('Откуда берётся тяжесть: из самого пола или от вращения. Скорость вращения, бросок шара. Внутри можно толкнуть шар рукой.', 'Where the weight comes from: from the floor itself or from spinning. The rate of spin, the throw of a ball. Inside you can toss the ball by hand.'),
        observe: L('На полпути взгляните в зал: он перевёрнут. Затем включите «вращение» и бросьте шар: он полетит не туда, куда вы целились. Так космонавт отличил бы вращающуюся станцию от настоящей планеты.', 'Half way round look out into the hall: it is upside down. Then switch to “spinning” and drop the ball: it will not fly where you aimed. That is how an astronaut would tell a spinning station from a real planet.'),
        math: L('Вращение даёт вес: a = ω²·R\nДля 1 g при R = 2.4 м нужно\nω = √(g/R) ≈ 2 рад/с, 19 об/мин\nКориолис: a = 2·ω × v\nУ станции с R = 900 м хватит 1 об/мин', 'Spin makes weight: a = ω²·R\nFor 1 g at R = 2.4 m you need\nω = √(g/R) ≈ 2 rad/s, 19 rpm\nCoriolis: a = 2·ω × v\nA station with R = 900 m needs 1 rpm'),
        limits: L('Тяжесть для посетителя просто направлена к ближайшему участку пола, такого притяжения в природе нет. Полёт шара во вращении считается точно, но сам барабан вращаться не видно: вы вращаетесь вместе с ним.', 'For the visitor gravity simply points to the nearest piece of floor, nature has no such attraction. The flight of the ball under spin is exact, but you cannot see the drum turn, because you would be turning with it.'),
      },
      params: {
        kind: { type: 'enum', label: L('Тяжесть от', 'Weight from'), default: 'floor', options: [{ value: 'floor', label: L('пола', 'the floor') }, { value: 'spin', label: L('вращения', 'spinning') }, { value: 'hall', label: L('земли', 'the Earth') }] },
        rpm: { type: 'number', label: L('Обороты', 'Spin'), min: 4, max: 30, default: 19, unit: L('об/мин', 'rpm'), digits: 0 },
        speed: { type: 'number', label: L('Бросок вбок', 'Side throw'), min: -4, max: 4, default: 0, unit: L('м/с', 'm/s'), digits: 1 },
        height: { type: 'number', label: L('Высота', 'Height'), min: 0.4, max: 2.2, default: 1.6, unit: L('м', 'm'), digits: 1 },
        toss: { type: 'action', label: L('Бросить шар', 'Drop the ball') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), P = (a: number, r: number, z = 0): V3 => [Math.sin(a) * r, CY - Math.cos(a) * r, z];
    // staves, hoops and an inner floor of boards
    for (let i = 0; i < SEG; i++) {
      const a = ((i + 0.5) / SEG) * TAU, w = (TAU * R) / SEG, p = P(a, (R + RO) / 2);
      k.box(i % 2 ? 'walnut' : 'walnutGloss', w + 0.012, RO - R, LEN, p, { r: [0, 0, a], bevel: 0.006 } as never);
      k.collider('box', P(a, R + 0.15), [w + 0.05, 0.3, LEN], [0, 0, a]);
    }
    for (const z of [-1.42, -0.5, 0.5, 1.42]) { const pts: V3[] = []; for (let i = 0; i < 96; i++) pts.push(P((i / 96) * TAU, RO + 0.01, z)); k.tube('brass', pts, 0.022, { closed: true, sides: 8 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; k.sphere('brassDark', 0.018, P(a, RO + 0.03, z), 8); } }
    for (const s of [-1, 1]) { const pts: V3[] = []; for (let i = 0; i < 128; i++) pts.push(P((i / 128) * TAU, R - 0.005, s * (LEN / 2 - 0.02))); k.tube('brass', pts, 0.026, { closed: true, sides: 10 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.at(...P(a, R + 0.08, s * (LEN / 2 + 0.001)), 0, s < 0 ? Math.PI : 0, s * a).label(String(i * 30) + '°', [0, 0, 0.002], 0.07, { font: 'serif', weight: 700 } as never); } }
    // cradle
    for (const z of [-1.1, 1.1]) for (const q of [-1, 1]) { const a = q * 0.62, p = P(a, RO + 0.1, z); k.cyl('steel', 0.1, 0.16, p, { r: [Math.PI / 2, 0, 0], seg: 28, bevel: 0.01 }); k.box('steelDark', 0.16, p[1], 0.3, [p[0] + q * 0.12, p[1] / 2, z], { bevel: 0.02 }); k.box('steelDark', 0.5, 0.05, 0.44, [p[0] + q * 0.14, 0.025, z], { bevel: 0.012 }); k.hexBolt([p[0] + q * 0.3, 0.05, z - 0.12], [0, 0, 0], 0.018); k.hexBolt([p[0] + q * 0.3, 0.05, z + 0.12], [0, 0, 0], 0.018); }
    k.box('walnut', 1.7, LIFT - 0.0, 0.5, [0, LIFT / 2 - 0.004, LEN / 2 + 0.27], { bevel: 0.01 }); k.box('walnut', 1.9, LIFT / 2, 0.3, [0, LIFT / 4, LEN / 2 + 0.66], { bevel: 0.01 }); k.box('brass', 1.7, 0.012, 0.02, [0, LIFT, LEN / 2 + 0.51], { bevel: 0.003 }); k.collider('box', [0, LIFT / 2 - 0.01, LEN / 2 + 0.25], [1.7, LIFT, 0.5]); k.collider('box', [0, LIFT / 4, LEN / 2 + 0.66], [1.9, LIFT / 2, 0.32]);
    // the rooms on the four sides: whatever "up" is, somebody's furniture stands on it
    this.parlour(k.at(...P(0, R), 0, 0, 0)); this.garden(k.at(...P(Math.PI / 2, R, -0.6), 0, 0, Math.PI / 2)); this.study(k.at(...P(Math.PI, R, -0.6), 0, 0, Math.PI)); this.workshop(k.at(...P(-Math.PI / 2, R, -0.6), 0, 0, -Math.PI / 2));
    // artificial sun along the axis
    k.rod(this.ctx.lib.glow(0xffd9a0, 1.7), [0, CY, -LEN / 2 + 0.15], [0, CY, LEN / 2 - 0.15], 0.024, 16);
    for (const s of [-1, 1]) { k.sphere('brass', 0.05, [0, CY, s * (LEN / 2 - 0.12)], 20); for (let i = 0; i < 3; i++) { const a = ((i + 0.5) / 3) * TAU; k.rod('brass', [0, CY, s * (LEN / 2 - 0.12)], P(a, R, s * (LEN / 2 - 0.12)), 0.007, 8); } }
    this.addKit(k); this.glow(0xffd2a0, 7, 4.2, [0, CY, 0.5]); this.glow(0xffd2a0, 7, 4.2, [0, CY, -0.7]);
    const b = this.kit(); b.sphere('enamelRed', 0.09, [0, 0, 0], 32); b.torus('enamelCream', 0.0905, 0.005, [0, 0, 0], { seg: 48 }); b.torus('enamelCream', 0.0905, 0.005, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 48 }); this.ball = b.build('ball'); this.root.add(this.ball);
    this.touch({ object: this.ball, radius: 0.2, cursor: 'press', hint: L('Подбросить', 'Toss'), reach: 3.5, onPress: () => this.toss() } as never);
    this.trail = new Trails(1, 260, { width: 0.018, life: 3.2, color: (c) => c }); this.trail.paint(0, 0xff8a4a); this.add(this.trail.mesh); this.park();
  }
  private lampPost(k: ReturnType<Drum['kit']>, x: number, z: number): void { k.lathe('brass', [[0.08, 0], [0.08, 0.02], [0.03, 0.05], [0.014, 0.12], [0.012, 1.02], [0, 1.03]], [x, 0, z], { seg: 24 }); k.lathe('enamelGreen', [[0.02, 1.16], [0.05, 1.14], [0.13, 1.02], [0.125, 1.02], [0.04, 1.12]], [x, 0, z], { seg: 30 }); k.sphere(this.ctx.lib.glow(0xffdca8, 2.2), 0.03, [x, 1.05, z], 16); }
  private parlour(k: ReturnType<Drum['kit']>): void { k.box('velvet', 1.1, 0.012, 1.7, [0, 0.008, -0.2], { bevel: 0 }); k.box('brass', 1.14, 0.006, 1.74, [0, 0.004, -0.2], { bevel: 0 }); }
  private chair(k: ReturnType<Drum['kit']>, x: number, z: number, r: number): void { const c = k.at(x, 0, z, 0, r); for (const a of [-1, 1]) for (const b of [-1, 1]) c.rod('walnut', [a * 0.17, 0, b * 0.17], [a * 0.16, b < 0 ? 0.86 : 0.42, b * 0.16 - (b < 0 ? 0.04 : 0)], 0.014); c.box('leatherRed', 0.38, 0.05, 0.38, [0, 0.44, 0], { bevel: 0.018 }); for (const y of [0.6, 0.72, 0.84]) c.box('walnutGloss', 0.34, 0.05, 0.014, [0, y, -0.19], { bevel: 0.005 }); }
  private garden(k: ReturnType<Drum['kit']>): void {
    for (const z of [-0.62, 0.62]) { k.lathe('enamelCream', [[0.12, 0], [0.16, 0.26], [0.18, 0.28], [0.18, 0.3], [0.15, 0.3]], [0, 0, z], { seg: 30 }); k.cyl('walnut', 0.15, 0.01, [0, 0.28, z], { seg: 24 }); const leaf = this.ctx.lib.solid(0x2c6a34, 0.5), stem = this.ctx.lib.solid(0x5a3c22, 0.8); k.tube(stem, [[0, 0.28, z], [0.03, 0.6, z + 0.02], [-0.02, 0.95, z - 0.01]], 0.02, { smooth: 14 }); for (let i = 0; i < 46; i++) { const a = i * 2.4, y = 0.68 + 0.62 * (i / 46), r = 0.3 * Math.sin(((i + 4) / 52) * Math.PI); k.geo(leaf, new THREE.SphereGeometry(0.075, 8, 6).scale(1, 0.35, 0.6), { p: [Math.cos(a) * r, y, z + Math.sin(a) * r], r: [0.4 * Math.sin(i), -a, 0.5] }); } k.collider('cylinder', [0, 0.3, z], [0.17, 0.6, 0]); }
    k.box('walnutGloss', 0.34, 0.04, 0.74, [0, 0.42, 0], { bevel: 0.01 }); for (const z of [-0.3, 0.3]) k.box('iron', 0.3, 0.4, 0.04, [0, 0.2, z], { bevel: 0.008 }); k.collider('box', [0, 0.22, 0], [0.34, 0.44, 0.74]);
  }
  private study(k: ReturnType<Drum['kit']>): void { k.table(0.62, 0.72, 0.9, [0, 0, -0.1], { top: 'leather' }); this.chair(k, 0, 0.72, Math.PI); this.lampPost(k, 0.42, -0.72); k.sphere('enamelBlue', 0.12, [0.08, 0.92, -0.38], 32); k.torus('brass', 0.135, 0.006, [0.08, 0.92, -0.38], { r: [Math.PI / 2, 0, 0], seg: 48 }); k.lathe('brass', [[0.07, 0.72], [0.07, 0.735], [0.02, 0.76], [0.012, 0.79], [0, 0.79]], [0.08, 0, -0.38], { seg: 24 }); for (let i = 0; i < 4; i++) k.box((['enamelRed', 'enamelGreen', 'enamelBlue', 'leather'] as const)[i], 0.2, 0.034, 0.15, [-0.14, 0.742 + i * 0.036, -0.35 + i * 0.008], { bevel: 0.005 }); k.box('paper', 0.2, 0.004, 0.28, [0, 0.726, 0.12], { bevel: 0 }); }
  private workshop(k: ReturnType<Drum['kit']>): void { k.cabinet(0.46, 0.8, 1.3, [0, 0, -0.1], { top: 'marbleGreen' }); for (let i = 0; i < 5; i++) { const z = -0.58 + i * 0.24; k.lathe('glass', [[0.05, 0.8], [0.055, 0.81], [0.05, 0.9], [0.018, 0.96], [0.018, 1.02]], [0, 0, z], { seg: 24 }); k.cyl(this.ctx.lib.glow([0x4ac8ff, 0xff9a40, 0x8ae070, 0xc080ff, 0xff6a50][i], 0.7), 0.044, 0.07, [0, 0.845, z], { seg: 24 }); } this.lampPost(k, 0, 0.74); }

  /** The ball waits at eye height above the lowest point of the drum. */
  private park(): void { this.b = { x: 0, y: -(R - this.num('height')), z: 0.2, vx: 0, vy: 0, on: false, t: 0 }; this.place(); }
  private place(): void { const b = this.b; this.ball.position.set(b.x, CY + b.y, b.z); }
  /** Coordinates relative to the axis; x to the right, y up. */
  private toss(): void { this.park(); this.b.vx = this.num('speed'); this.b.on = true; this.b.t = 0; this.trail.clear(); this.ctx.audio.blip(this.ball.getWorldPosition(new THREE.Vector3()), { freq: 500, dur: 0.06, gain: 0.1 }); }
  protected onAction(): void { this.toss(); }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'height' && !this.b.on) this.park(); }
  protected onReset(): void { this.park(); this.trail.clear(); }
  protected tick(dt: number): void {
    const b = this.b, kind = this.params.str('kind'), w = (this.num('rpm') * TAU) / 60, n = 6, h = dt / n; if (b.on) {
      b.t += dt; for (let i = 0; i < n; i++) {
        let ax = 0, ay = 0; const r = Math.hypot(b.x, b.y) || 1e-4;
        if (kind === 'spin') { ax = w * w * b.x + 2 * w * b.vy; ay = w * w * b.y - 2 * w * b.vx; } else if (kind === 'floor') { ax = (9.8 * b.x) / r; ay = (9.8 * b.y) / r; } else ay = -9.8;
        b.vx += ax * h; b.vy += ay * h; b.x += b.vx * h; b.y += b.vy * h; const q = Math.hypot(b.x, b.y), lim = R - 0.09;
        if (q > lim) { const nx = b.x / q, ny = b.y / q, vn = b.vx * nx + b.vy * ny; b.x = nx * lim; b.y = ny * lim; if (vn > 0) { b.vx -= (vn > 0.5 ? 1.62 : 1) * vn * nx; b.vy -= (vn > 0.5 ? 1.62 : 1) * vn * ny; if (vn > 0.8) this.ctx.audio.blip(this.ball.getWorldPosition(new THREE.Vector3()), { freq: 150, dur: 0.09, gain: Math.min(0.2, vn * 0.05), noise: 0.4 } as never); } const f = Math.exp(-h * 0.9); b.vx *= f; b.vy *= f; }
      }
      this.trail.push(0, b.x, CY + b.y, b.z, this.time); if (b.t > 14) this.park();
    }
    this.trail.flush(this.time); this.ball.rotation.z -= b.vx * dt * 6; this.place();
  }
  protected frame(_dt: number, _i: FrameInfo): void {
    // the visitor's own gravity
    const P = this.ctx.player, p = this.root.worldToLocal(P.position.clone().addScaledVector(P.up, 0.9)), x = p.x, y = p.y - CY, r = Math.hypot(x, y), on = !P.fly && this.params.str('kind') !== 'hall' && Math.abs(p.z) < LEN / 2 - 0.02 && r < R;
    if (on && r > 0.05) { this.inside = true; P.setUp(new THREE.Vector3(-x / r, -y / r, 0).transformDirection(this.root.matrixWorld)); } else if (this.inside) { this.inside = false; P.setUp(new THREE.Vector3(0, 1, 0)); }
  }
}
