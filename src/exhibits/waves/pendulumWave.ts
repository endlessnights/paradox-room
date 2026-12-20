import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Balls, Lines, Rods, Trails } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { cycleFor, order, regravitate, swing, waveLength } from '../../science/pendulumWave';
import type { ModelKit } from '../../geometry/kit';

/** Number of pendulums, swings of the slowest one in a cycle of 60 s, distance between them, height of the beam, ball radius, step. */
const N = 23, FIRST = 24, CYCLE = 60, GAP = 0.18, TOP = 2.62, R = 0.07, H = 1 / 120; const PENTA = [0, 2, 4, 7, 9];
const _v = new THREE.Vector3();

/** A long row of pendulums that slips out of step, dances and finds itself again. */
export class PendulumWave extends Experiment {
  private s = new Float64Array(N * 2); private len = new Float64Array(N); private held = -1; private balls!: Balls; private strings!: Rods; private curve = new Lines(N * 8, { width: 0.012, bright: 1.1 }); private trails = new Trails(N, 70, { width: 0.02, life: 1.15, bright: 0.8 }); private spots: THREE.Object3D[] = []; private screen!: Screen; private clock = 0; private due = 0; private phase = new Float64Array(N); private side = new Int8Array(N); private tint: THREE.Color[] = [];
  /** Gravity the state belongs to; false once a hand or friction has broken the common rhythm, until the next release. */
  private g0 = 9.81; private ideal = true;

  constructor() {
    super({
      id: 'pendulum-wave', wing: 'waves', title: L('Змея из маятников', 'The snake of pendulums'), category: 'exact', size: { w: 2.0, d: 4.7, h: 2.9 }, spot: 0.8, console: { x: 1.42, z: 2.6, rot: -0.4 }, view: { x: -0.12, z: 3.55, look: 1.45 },
      card: {
        summary: L('Двадцать три шара отпустили вместе, и каждый качается сам по себе. Но длины нитей подобраны так, что ряд складывается то в змею, то в две встречные шеренги, то снова в одну линию.', 'Twenty-three balls were released together, and each swings on its own. But the strings are cut so that the row turns into a snake, then into two facing ranks, then into a single line again.'),
        change: L('Потяните любой шар. Нажмите «Вместе», чтобы начать заново. Включите след или звон, смените планету и размах.', 'Pull any ball. Press “Together” to start again. Switch on the trail or the chimes, change the planet and the swing.'),
        observe: L('Шары не связаны: волна существует только в вашем глазу. Через половину круга чётные и нечётные стоят по разные стороны, через целый круг все опять вместе. Сбейте один шар, и остальные этого не заметят.', 'The balls are not linked: the wave exists only in your eye. After half a round the odd and the even ones stand on opposite sides, after a full round all are together again. Knock one ball and the others will not notice.'),
        math: L('Малый размах: Tₙ = 60 с / (24 + n),   n = 0…22\nLₙ = g·(Tₙ / 2π)²\nРазмах A: каждый Tₙ растёт в K(A) раз,\nK(A) = 1 / agm(1, cos(A/2)) ≈ 1 + A²/16\nВстреча: 60 с · K(A),  17° → 60,33 с', 'Small swing: Tₙ = 60 s / (24 + n),   n = 0…22\nLₙ = g·(Tₙ / 2π)²\nSwing A: every Tₙ grows K(A) times,\nK(A) = 1 / agm(1, cos(A/2)) ≈ 1 + A²/16\nMeeting: 60 s · K(A),  17° → 60.33 s'),
        limits: L('Уравнение маятника решается точно, шары считаются точками на невесомых нитях. Длины нитей рассчитаны для малых размахов; при большом размахе все периоды растут в одно и то же число раз, поэтому ряд всё равно сходится, только позже, и таймер это учитывает. На другой планете круг длится дольше или короче. С трением или после толчка рукой ровного общего ритма уже нет, и таймер встречи не обещает. Трение по умолчанию выключено.', 'The pendulum equation is solved exactly, the balls count as points on weightless strings. The strings are cut for small swings; at a large swing every period grows by the same factor, so the row still meets, only later, and the timer counts with that. On another planet the round takes longer or shorter. With friction or after a push by hand there is no common rhythm any more, and the timer promises no meeting. Friction is off by default.'),
      },
      params: {
        release: { type: 'action', label: L('Вместе', 'Together'), color: 0xc98b2a },
        amp: { type: 'number', label: L('Размах', 'Swing'), min: 3, max: 30, default: 17, unit: '°', digits: 0 },
        planet: { type: 'enum', label: L('Где', 'Where'), default: 'earth', options: [{ value: 'moon', label: L('Луна', 'Moon') }, { value: 'mars', label: L('Марс', 'Mars') }, { value: 'earth', label: L('Земля', 'Earth') }, { value: 'jupiter', label: L('Юпитер', 'Jupiter') }] },
        friction: { type: 'number', label: L('Трение', 'Friction'), min: 0, max: 0.2, default: 0, digits: 3 },
        speed: { type: 'number', label: L('Время', 'Time'), min: 0.1, max: 4, default: 1, log: true, unit: '×', digits: 2 },
        line: { type: 'bool', label: L('Линия волны', 'Wave line'), default: false },
        trail: { type: 'bool', label: L('След', 'Trail'), default: false },
        chime: { type: 'bool', label: L('Звон', 'Chimes'), default: false },
      },
    });
  }
  private z(i: number): number { return (N - 1) * GAP * 0.5 - i * GAP; }
  protected build(): void {
    for (let i = 0; i < N; i++) this.len[i] = waveLength(i, FIRST, CYCLE); const k = this.kit(); this.frameOf(k); this.addKit(k);
    const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: 0.04 }); this.balls = new Balls(N, { material: m as any, metal: 0.25, rough: 0.28, detail: 30 }); this.balls.count = N; this.strings = new Rods(N * 2, { metal: 0.2, rough: 0.5 }); this.strings.count = N * 2; this.add(this.balls.mesh); this.add(this.strings.mesh); this.add(this.curve.mesh); this.add(this.trails.mesh);
    for (let i = 0; i < N; i++) {
      const c = new THREE.Color().setHSL(0.015 + (i / (N - 1)) * 0.72, 0.86, 0.46), o = new THREE.Object3D(); this.tint.push(c); this.balls.color(i, c); this.trails.paint(i, c); this.strings.color(i * 2, 0x8d8876); this.strings.color(i * 2 + 1, 0x8d8876); this.spots.push(o); this.add(o);
      this.handle(o, 'x', R * 1.5, L('оттянуть и отпустить', 'pull and let go'), (p) => { this.s[i * 2] = Math.asin(THREE.MathUtils.clamp(p.x / this.len[i], -0.62, 0.62)); this.s[i * 2 + 1] = 0; }, { reach: 4.5, onPress: () => { this.held = i; this.ideal = false; }, onRelease: () => { this.held = -1; } });
    }
    this.screen = new Screen(0.5, 0.16, 1000, 8); this.screen.mesh.position.set(0, 0.36, 2.262); this.screen.mesh.rotation.x = -0.5; this.add(this.screen.mesh); this.defer(() => { this.screen.dispose(); this.curve.dispose(); this.trails.dispose(); this.balls.dispose(); this.strings.dispose(); }); this.release(); this.jump(7.2); this.span = this.cycle;
  }
  private frameOf(k: ModelKit): void {
    const Z = (N * GAP) / 2 + 0.12; k.box('marbleBlack', 1.9, 0.09, 2 * Z + 0.36, [0, 0.045, 0], { bevel: 0.012 }); k.box('brass', 1.915, 0.012, 2 * Z + 0.375, [0, 0.094, 0], { bevel: 0.003 }); k.box('walnutGloss', 1.8, 0.02, 2 * Z + 0.26, [0, 0.108, 0], { bevel: 0.004 }); k.collider('box', [0, 0.06, 0], [1.9, 0.12, 2 * Z + 0.36]);
    for (const s of [-1, 1]) {
      const z = s * Z, arc: [number, number, number][] = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * (i / 40), c = Math.cos(a); arc.push([-0.8 * Math.sign(c) * Math.abs(c) ** 0.7, 0.12 + (TOP - 0.09) * Math.sin(a) ** 0.62, z]); } k.tube('brass', arc, 0.03, { smooth: 120, sides: 16 });
      for (const x of [-0.8, 0.8]) { k.lathe('brass', [[0.085, 0.118], [0.088, 0.13], [0.06, 0.15], [0.045, 0.2], [0.032, 0.21]], [x, 0, z], { seg: 36 }); k.collider('cylinder', [x, 1, z], [0.06, 2, 0.06]); } k.sphere('brass', 0.05, [0, TOP + 0.03, z], 28);
    }
    k.rod('brass', [0, TOP + 0.03, -Z], [0, TOP + 0.03, Z], 0.02, 20); k.box('walnutGloss', 0.1, 0.034, 2 * Z - 0.08, [0, TOP + 0.017, 0], { bevel: 0.008 }); for (let i = 0; i < N; i++) { for (const d of [-1, 1]) k.cyl('brass', 0.007, 0.018, [0, TOP - 0.006, this.z(i) + d * 0.055], { seg: 10 }); k.box('brass', i % 2 ? 0.5 : 0.8, 0.0015, 0.004, [0, 0.1188, this.z(i)], { bevel: 0 }); }
    screenCase(k, 0.5, 0.16, [0, 0.36, 2.26], [-0.5, 0, 0], { mat: 'brassDark', depth: 0.03 }); for (const x of [-0.14, 0.14]) k.rod('brass', [x, 0.11, 2.2], [x, 0.31, 2.235], 0.011, 12);
  }
  private get gravity(): number { return { moon: 1.62, mars: 3.71, earth: 9.81, jupiter: 24.8 }[this.params.str('planet')] ?? 9.81; }
  private release(): void { const a = (this.num('amp') * Math.PI) / 180; for (let i = 0; i < N; i++) { this.s[i * 2] = a; this.s[i * 2 + 1] = 0; } this.clock = 0; this.g0 = this.gravity; this.ideal = true; this.trails.clear(); }
  /** Earth seconds (the unit of `clock`) until the row released at the present swing is together again. */
  private get cycle(): number { return cycleFor(FIRST, CYCLE, (this.num('amp') * Math.PI) / 180); }
  /** Puts the row where it would be t seconds after the release. */
  private jump(t: number): void { this.release(); for (let i = 0; i < N; i++) for (let k = 0; k < t / H; k++) swing(this.s, i * 2, 9.81 / this.len[i], 0, H); this.clock = t; regravitate(this.s, 9.81, this.gravity); this.g0 = this.gravity; }
  protected onAction(): void { this.release(); }
  protected onReset(): void { this.release(); }
  private span = 0;
  protected onParam(key: string): void {
    // a new swing: the row is released again at the same share of its (new, longer or shorter) cycle
    if (key === 'amp') { const c = this.span || this.cycle; this.jump(((this.clock % c) / c) * this.cycle); }
    // another planet: the same motion, faster or slower, so the row keeps its place in the cycle
    if (key === 'planet') { regravitate(this.s, this.g0, this.gravity); this.g0 = this.gravity; }
    if (key === 'trail') this.trails.clear(); this.span = this.cycle;
  }
  protected getState(): unknown { return [+this.clock.toFixed(3), ...Array.from(this.s, (v) => +v.toFixed(4)), this.ideal ? 1 : 0]; }
  protected setState(v: any): void { if (Array.isArray(v) && (v.length === N * 2 + 1 || v.length === N * 2 + 2) && v.every(Number.isFinite)) { this.clock = v[0]; for (let i = 0; i < N * 2; i++) this.s[i] = THREE.MathUtils.clamp(v[i + 1], -9, 9); this.ideal = v.length === N * 2 + 2 ? v[N * 2 + 1] === 1 : true; this.g0 = this.gravity; this.span = this.cycle; } }
  protected tick(dt: number, i: FrameInfo): void {
    const g = this.gravity, b = this.num('friction'); if (b > 0) this.ideal = false; this.due = Math.min(0.25, this.due + dt * this.num('speed')); while (this.due >= H) { this.due -= H; for (let n = 0; n < N; n++) if (n !== this.held) swing(this.s, n * 2, g / this.len[n], b, H); this.clock += H * Math.sqrt(g / 9.81); }
    const ring = this.params.bool('chime') && i.distance < 9; for (let n = 0; n < N; n++) { const q = this.s[n * 2] > 0 ? 1 : -1; if (q === this.side[n]) continue; if (ring && q > 0 && this.side[n] && Math.abs(this.s[n * 2 + 1]) > 0.12) this.ctx.audio.blip(this.spots[n].getWorldPosition(_v), { freq: 196 * 2 ** ((PENTA[n % 5] + 12 * Math.floor(n / 5)) / 12), dur: 0.9, gain: 0.035 }); this.side[n] = q; }
  }
  protected frame(dt: number, i: FrameInfo): void {
    const trail = this.params.bool('trail'), C = this.curve, g0 = this.gravity; this.trails.mesh.visible = trail; C.begin();
    for (let n = 0; n < N; n++) {
      const a = this.s[n * 2], l = this.len[n], x = Math.sin(a) * l, y = TOP - Math.cos(a) * l, z = this.z(n), c = R * 0.95; this.balls.set(n, x, y, z, R); for (const d of [0, 1]) this.strings.set(n * 2 + d, 0, TOP, z + (d - 0.5) * 0.11, x - Math.sin(a) * c, y + Math.cos(a) * c, z, 0.0016);
      this.spots[n].position.set(x, y, z); if (trail && !this.paused) this.trails.push(n, x, y, z, this.time); this.phase[n] = Math.atan2(-this.s[n * 2 + 1] / Math.sqrt(g0 / l), a);
    }
    this.balls.flush(); this.strings.flush(); this.trails.flush(this.time);
    if (this.params.bool('line')) { const P = this.spots.map((o) => o.position), q = (A: number, B: number, D: number, E: number, t: number) => B + 0.5 * t * (D - A + t * (2 * A - 5 * B + 4 * D - E + t * (3 * (B - D) + E - A))); C.move(P[0].x, P[0].y, P[0].z); for (let n = 0; n < N - 1; n++) { const A = P[Math.max(0, n - 1)], B = P[n], D = P[n + 1], E = P[Math.min(N - 1, n + 2)]; C.color(this.tint[n]); for (let j = 1; j <= 8; j++) C.to(q(A.x, B.x, D.x, E.x, j / 8), q(A.y, B.y, D.y, E.y, j / 8), q(A.z, B.z, D.z, E.z, j / 8)); } } C.end();
    this.screen.draw(dt, (g, w, h) => {
      const cyc = this.cycle, t = this.clock % cyc, left = ((cyc - t) / Math.sqrt(g0 / 9.81)).toFixed(0); let m = 1, best = 0; for (let j = 1; j <= 4; j++) { const o = order(this.phase, j); if (o > 0.82 && o > best + 0.05) { best = o; m = j; } } const txt = best > 0 ? [L('все вместе', 'all together'), L('две шеренги', 'two ranks'), L('три шеренги', 'three ranks'), L('четыре шеренги', 'four ranks')][m - 1] : L('змея', 'the snake');
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `700 ${h * 0.25}px ${FONTS.sans}`; g.fillText(tr(txt), w * 0.05, h * 0.27); g.textAlign = 'right'; g.font = `600 ${h * 0.15}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(tr(this.ideal ? L(`снова вместе через ${left} с`, `together again in ${left} s`) : this.num('friction') > 0 ? L('трение: встреча неточна', 'friction: meeting inexact') : L('ряд сбит рукой', 'disturbed by hand')), w * 0.95, h * 0.27);
      for (let n = 0; n < N; n++) { g.fillStyle = `#${this.tint[n].getHexString()}`; g.beginPath(); g.arc(w * (0.07 + (0.86 * n) / (N - 1)), h * (0.7 - Math.sin(this.s[n * 2]) * 0.4), h * 0.045, 0, 7); g.fill(); } g.fillStyle = 'rgba(223,233,220,.2)'; g.fillRect(w * 0.05, h * 0.93, w * 0.9, 4); if (this.ideal) { g.fillStyle = INK.teal; g.fillRect(w * 0.05, h * 0.93, (w * 0.9 * t) / cyc, 4); }
    }, i.distance < 6);
  }
}
