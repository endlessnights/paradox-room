import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import { ramp } from '../../visual/color';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { dopplerRatio, heard, machAngle } from '../../science/doppler';
import { num, Tone } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { vec3, smoothstep, uv, abs, min } = TSL;
/** Half size of the board, height and tilt of its centre, speed of sound on it, history step and length, segments of a ring, half track. */
const HX = 1.12, HY = 0.56, CY = 1.27, TILT = -0.62, C = 0.42, DT = 1 / 120, HIST = 1400, SEG = 88, TRACK = 1.5, START = 1.18;
const _v = new THREE.Vector3();

/** A source of sound that outruns its own waves. */
export class Doppler extends Experiment {
  private board = new THREE.Group(); private rings = new Lines(9000, { width: 0.0042, bright: 0.95 }); private cone = new Lines(8, { width: 0.009, bright: 1.6 }); private hist = new Float64Array(HIST * 3); private n = 0; private t = 0; private s = -0.9; private a = 0; private pos = new THREE.Vector2(-0.9, 0); private vel = new THREE.Vector2(); private due = 0; private jet = new THREE.Group(); private ears: { g: THREE.Group; x: number; y: number; vx: number; vy: number; ox: number; oy: number; ratio: number; quiet: boolean; trace: number[] }[] = []; private tone!: Tone; private screen!: Screen; private idx: number[] = []; private nextRing = 0; private born: number[] = []; private col = new THREE.Color(); private vol = 0;

  constructor() {
    super({
      id: 'doppler', wing: 'waves', title: L('Догнать свой голос', 'Outrunning your own voice'), category: 'exact', size: { w: 2.6, d: 1.0, h: 1.9 }, spot: 0.35, console: { x: 1.3, z: 0.95, rot: -0.42 }, view: { x: -0.1, z: 1.55, look: 1.18 },
      card: {
        summary: L('Самолётик гудит на одной ноте, а звук расходится кругами со своей скоростью. Спереди круги сжаты, сзади растянуты, поэтому сирена, пролетая мимо, вдруг басит.', 'The little plane hums a single note while the sound spreads in circles at its own speed. In front the circles are squeezed, behind they are stretched: that is why a passing siren suddenly drops in pitch.'),
        change: L('Прибавляйте скорость: половина звука, звук, два звука. Перетащите синий микрофон, вы слышите его. Пустите самолётик по кругу или возьмите его мышью.', 'Add speed: half the speed of sound, the speed of sound, twice that. Drag the blue microphone, you hear through it. Send the plane round in a circle or take it with the mouse.'),
        observe: L('Быстрее звука круги складываются в острый клин. Перед ним полная тишина, потом удар, потом сразу два голоса. Чем быстрее полёт, тем уже клин.', 'Beyond the speed of sound the circles pile up into a sharp wedge. Ahead of it there is silence, then a bang, then two voices at once. The faster the flight, the narrower the wedge.'),
        math: L('f′ = f·(c − vₘ) / (c − vₛ)\nM = v/c\nКлин Маха: sin α = 1/M\nСлышен момент t₀: |r(t₀)| = c·(t − t₀)', 'f′ = f·(c − vₘ) / (c − vₛ)\nM = v/c\nMach wedge: sin α = 1/M\nHeard moment t₀: |r(t₀)| = c·(t − t₀)'),
        limits: L('Высота тона считается точно по моменту, когда звук вышел. Скорости на столе замедлены, гребни нарисованы реже, чем у настоящей ноты. Сила звукового удара условна.', 'The pitch is computed exactly from the moment when the sound set out. Speeds on the table are slowed, and the crests are drawn sparser than those of a real note. The strength of the bang is symbolic.'),
      },
      params: {
        mach: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 2.5, default: 0.6, unit: 'M', digits: 2 },
        path: { type: 'enum', label: L('Путь', 'Path'), default: 'line', options: [{ value: 'line', label: L('прямая', 'line') }, { value: 'circle', label: L('круг', 'circle') }, { value: 'hand', label: L('рукой', 'by hand') }] },
        pitch: { type: 'number', label: L('Нота', 'Note'), min: 110, max: 880, default: 330, log: true, unit: L('Гц', 'Hz'), digits: 0 },
        crests: { type: 'number', label: L('Гребней', 'Crests'), min: 2, max: 14, default: 7, unit: L('/с', '/s'), digits: 1 },
        colour: { type: 'bool', label: L('Цвет тона', 'Pitch colour'), default: true },
        volume: { type: 'number', label: L('Громкость', 'Volume'), min: 0, max: 1, default: 0.35, digits: 2 },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.board.position.set(0, CY, 0); this.board.rotation.x = TILT; this.add(this.board); const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 }), p = uv(), gx = abs(p.x.mul(16).fract().sub(0.5)), gy = abs(p.y.mul(8).fract().sub(0.5)), line = smoothstep(0.488, 0.5, gx).max(smoothstep(0.488, 0.5, gy)), edge = smoothstep(0, 0.02, min(min(p.x, p.x.oneMinus()).mul(2), min(p.y, p.y.oneMinus()))); m.colorNode = vec3(0.006, 0.012, 0.024).add(vec3(0.05, 0.085, 0.13).mul(line).mul(edge)); m.name = 'doppler-board'; const face = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HY * 2), m); face.receiveShadow = true; this.board.add(face); this.board.add(this.rings.mesh, this.cone.mesh); this.rings.mesh.position.z = this.cone.mesh.position.z = 0.004;
    this.plane(); for (let i = 0; i < 2; i++) this.ear(i); this.screen = new Screen(0.66, 0.2, 1150, 15); this.screen.mesh.position.set(0, 0.6, 0.416); this.screen.mesh.rotation.x = -0.18; this.add(this.screen.mesh); this.tone = new Tone(this.ctx.audio, this.ears[0].g, 4, 'sine', 1.2); this.defer(() => { this.rings.dispose(); this.cone.dispose(); this.screen.dispose(); this.tone.stop(); }); for (let i = 0; i < 620; i++) this.advance();
  }
  private frameOf(k: ModelKit): void {
    k.cabinet(1.5, 0.78, 0.62, [0, 0, 0.08], { body: 'walnut', top: 'walnutGloss' }); const c = k.at(0, CY, 0, TILT, 0, 0), b = 0.05; c.box('walnutGloss', HX * 2 + 2 * b, HY * 2 + 2 * b, 0.045, [0, 0, -0.026], { bevel: 0.01 }); for (const s of [-1, 1]) { c.box('brass', HX * 2 + 2 * b, b, 0.03, [0, s * (HY + b / 2), 0.004], { bevel: 0.006 }); c.box('brass', b, HY * 2, 0.03, [s * (HX + b / 2), 0, 0.004], { bevel: 0.006 }); for (const t of [-1, 1]) c.screw([s * (HX + b / 2), t * (HY + b / 2), 0.0195], [Math.PI / 2, 0, 0], 0.009); }
    for (const s of [-1, 1]) { k.rod('brass', [s * 0.55, 0.78, -0.12], [s * 0.55, CY - 0.06, -0.06], 0.022, 18); k.rod('brass', [s * 0.55, 0.78, 0.22], [s * 0.55, CY - 0.36, 0.22], 0.018, 18); k.lathe('brass', [[0.05, 0.78], [0.05, 0.79], [0.026, 0.805]], [s * 0.55, 0, -0.12], { seg: 28 }); k.lathe('brass', [[0.045, 0.78], [0.045, 0.79], [0.022, 0.805]], [s * 0.55, 0, 0.22], { seg: 28 }); }
    screenCase(k, 0.66, 0.2, [0, 0.6, 0.414], [-0.18, 0, 0], { mat: 'brassDark', depth: 0.05 }); k.collider('box', [0, 1.1, 0], [2.3, 0.9, 0.9]);
  }
  private plane(): void {
    const k = this.kit(); k.lathe('chrome', [[0, 0.062], [0.006, 0.054], [0.011, 0.035], [0.013, 0.01], [0.011, -0.03], [0.007, -0.05], [0, -0.052]], [0, 0, 0.018], { r: [0, 0, -Math.PI / 2], seg: 28 }); k.extrude('enamelRed', [[0.018, 0], [-0.012, 0.062], [-0.028, 0.062], [-0.014, 0], [-0.028, -0.062], [-0.012, -0.062]], 0.003, [0, 0, 0.014], { bevel: 0.001 }); k.extrude('enamelRed', [[-0.034, 0], [-0.046, 0.024], [-0.054, 0.024], [-0.048, 0], [-0.054, -0.024], [-0.046, -0.024]], 0.0025, [0, 0, 0.018], { bevel: 0.0008 }); k.box('enamelRed', 0.018, 0.002, 0.022, [-0.044, 0, 0.034], { bevel: 0.0006 }); this.jet.add(k.build('plane')); this.board.add(this.jet);
    this.handle(this.jet, 'xy', 0.09, L('вести самолётик', 'fly the plane'), (p) => { if (this.params.str('path') !== 'hand') { this.params.set('path', 'hand'); this.ctx.consoles.markDirty(this); } this.aim.set(THREE.MathUtils.clamp(p.x, -HX + 0.05, HX - 0.05), THREE.MathUtils.clamp(p.y, -HY + 0.05, HY - 0.05)); }, { onPress: () => { this.aim.copy(this.pos); } });
  }
  private aim = new THREE.Vector2();
  private ear(i: number): void {
    const k = this.kit(), c = i ? 'enamelCream' : 'enamelBlue'; k.lathe('brass', [[0.03, 0], [0.032, 0.004], [0.022, 0.01], [0.008, 0.014], [0.007, 0.05]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); k.lathe(c, [[0.008, 0.048], [0.02, 0.056], [0.022, 0.075], [0.016, 0.092], [0, 0.098]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); k.torus('brass', 0.0222, 0.0025, [0, 0, 0.07], { r: [Math.PI / 2, 0, 0], seg: 28 }); const g = k.build('ear'), e = { g, x: i ? 0.62 : 0.12, y: i ? 0.3 : -0.2, vx: 0, vy: 0, ox: 0, oy: 0, ratio: 1, quiet: true, trace: [] as number[] }; e.ox = e.x; e.oy = e.y; this.ears.push(e); this.board.add(g); g.position.set(e.x, e.y, 0); this.home.push([e.x, e.y]);
    this.handle(g, 'xy', 0.06, i ? L('второй микрофон: только на экране', 'second microphone: on the screen only') : L('микрофон: вы слышите его', 'microphone: you hear through it'), (p) => { e.x = THREE.MathUtils.clamp(p.x, -HX + 0.05, HX - 0.05); e.y = THREE.MathUtils.clamp(p.y, -HY + 0.05, HY - 0.05); });
  }
  private home: [number, number][] = [];

  // ------------------------------------------------------------ physics
  private advance(): void {
    const m = this.num('mach'), p = this.params.str('path'), ox = this.pos.x, oy = this.pos.y; this.t += DT; let jump = false;
    if (p === 'line') { this.s += m * C * DT; if (this.s > TRACK) { this.s = -START; jump = true; } this.pos.set(this.s, 0.03); } else if (p === 'circle') { this.a += (m * C * DT) / 0.36; this.pos.set(Math.cos(this.a) * 0.36, Math.sin(this.a) * 0.36); } else { const dx = this.aim.x - ox, dy = this.aim.y - oy, d = Math.hypot(dx, dy), k = Math.min(1, (2.4 * C * DT) / Math.max(1e-6, d)) * Math.min(1, d * 8 + 0.05); this.pos.set(ox + dx * k, oy + dy * k); }
    if (jump || Math.hypot(this.pos.x - ox, this.pos.y - oy) > 0.05) { this.n = 0; this.born.length = 0; this.vel.set(p === 'line' ? m : 0, 0); } else this.vel.set((this.pos.x - ox) / DT / C, (this.pos.y - oy) / DT / C);
    if (this.n === HIST) { this.hist.copyWithin(0, 3); this.n--; } this.hist.set([this.t, this.pos.x, this.pos.y], this.n * 3); this.n++; this.nextRing -= DT * this.num('crests'); if (this.nextRing <= 0) { this.nextRing += 1; this.born.push(this.t, this.pos.x, this.pos.y, this.vel.x, this.vel.y); } while (this.born.length && C * (this.t - this.born[0]) > 2.6) this.born.splice(0, 5);
    for (const e of this.ears) { const k = 0.06; e.vx += ((e.x - e.ox) / DT / C - e.vx) * k; e.vy += ((e.y - e.oy) / DT / C - e.vy) * k; e.ox = e.x; e.oy = e.y; }
  }
  /** What a microphone hears now: pairs of ratio and loudness. */
  private listen(e: (typeof this.ears)[number], out: [number, number][]): void {
    out.length = 0; heard(this.hist, this.n, this.t, e.x, e.y, C, this.idx); for (const q of this.idx) { const i = Math.min(this.n - 2, Math.max(1, Math.floor(q))), H = this.hist, sx = H[i * 3 + 1], sy = H[i * 3 + 2], vx = (H[i * 3 + 4] - H[i * 3 - 2]) / (2 * DT * C), vy = (H[i * 3 + 5] - H[i * 3 - 1]) / (2 * DT * C), dx = e.x - sx, dy = e.y - sy, d = Math.max(0.02, Math.hypot(dx, dy)), r = dopplerRatio(1, (vx * dx + vy * dy) / d, 1, (e.vx * dx + e.vy * dy) / d); out.push([Math.min(12, Math.abs(r)), Math.min(1, 0.3 / (d + 0.12))]); }
  }
  protected onParam(key: string): void { if (key === 'path') { this.aim.copy(this.pos); this.a = Math.atan2(this.pos.y, this.pos.x); this.s = this.pos.x; } }
  protected onReset(): void { this.n = 0; this.born.length = 0; this.s = -0.9; this.ears.forEach((e, i) => { [e.x, e.y] = this.home[i]; e.trace.length = 0; }); for (let i = 0; i < 620; i++) this.advance(); }
  protected getState(): unknown { return this.ears.flatMap((e) => [+e.x.toFixed(3), +e.y.toFixed(3)]); }
  protected setState(v: any): void { if (Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) this.ears.forEach((e, i) => { e.x = THREE.MathUtils.clamp(v[i * 2], -HX, HX); e.y = THREE.MathUtils.clamp(v[i * 2 + 1], -HY, HY); }); }
  private got: [number, number][] = [];
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 13) return; this.due = Math.min(0.2, this.due + dt); while (this.due >= DT) { this.due -= DT; this.advance(); } const f = this.num('pitch'), v = this.num('volume'), near = i.distance < 9;
    this.ears.forEach((e, k) => { this.listen(e, this.got); const g = this.got, was = e.quiet; e.quiet = g.length === 0; const best = g.reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0] as [number, number]); e.ratio = best[0]; e.trace.push(e.quiet ? 0 : best[0]); if (e.trace.length > 260) e.trace.shift(); if (k) return; const super_ = Math.hypot(this.vel.x, this.vel.y) > 1.02; if (was && !e.quiet && super_ && near && this.n > 30) this.ctx.audio.blip(e.g.getWorldPosition(_v), { freq: 60, dur: 0.5, gain: 0.5 * v, noise: true }); this.vol += ((near && !e.quiet ? 1 : 0) - this.vol) * 0.4; const a = g[0], b = g[1]; this.tone.set([(a?.[0] ?? 1) * f, (a?.[0] ?? 1) * f * 2, (b?.[0] ?? 1) * f, (b?.[0] ?? 1) * f * 2], [a?.[1] ?? 0, (a?.[1] ?? 0) * 0.35, b?.[1] ?? 0, (b?.[1] ?? 0) * 0.35], this.vol * v * 0.22, 0.015); });
  }
  protected frame(dt: number, i: FrameInfo): void {
    const { pos, vel, born } = this, m = Math.hypot(vel.x, vel.y); this.jet.position.set(pos.x, pos.y, 0.004); if (m > 0.02) this.jet.rotation.z = Math.atan2(vel.y, vel.x); this.jet.visible = Math.abs(pos.x) < HX - 0.03; for (const e of this.ears) e.g.position.set(e.x, e.y, 0);
    const R = this.rings.begin(), tint = this.params.bool('colour'); for (let j = 0; j < born.length; j += 5) { const r = C * (this.t - born[j]), x0 = born[j + 1], y0 = born[j + 2], vx = born[j + 3], vy = born[j + 4], fade = Math.min(1, 1.35 - r / 2) * 0.85; if (r < 0.004 || fade <= 0) continue; let pen = false; for (let q = 0; q <= SEG; q++) { const a = (q / SEG) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a), x = x0 + cx * r, y = y0 + cy * r, on = Math.abs(x) < HX && Math.abs(y) < HY; if (on && pen) { if (tint) { const w = 1 / Math.max(0.12, Math.abs(1 - vx * cx - vy * cy)); ramp('signed', 0.5 - 0.34 * Math.max(-1, Math.min(1, Math.log2(w) * 0.8)), this.col); this.col.r += 0.06; this.col.g += 0.08; this.col.b += 0.1; R.color(this.col, fade); } else R.color(0x9fd8ff, fade * 0.7); R.to(x, y, 0); } else R.move(x, y, 0); pen = on; } } R.end();
    const K = this.cone.begin(); if (m > 1.02 && this.params.str('path') === 'line') { const al = machAngle(m), d = Math.atan2(vel.y, vel.x); K.color(0xfff0c8, 0.8); for (const s of [-1, 1]) { const a = d + Math.PI + s * al, ux = Math.cos(a), uy = Math.sin(a); let l = Math.min(2.6, pos.x + START); l = Math.min(l, (HY - Math.abs(pos.y)) / Math.max(1e-3, Math.abs(uy)), (pos.x + HX) / Math.max(1e-3, -ux)); if (l > 0) { const off = Math.max(0, (pos.x - HX) / Math.max(1e-3, -ux)); if (off < l) K.move(pos.x + ux * off, pos.y + uy * off, 0.001).to(pos.x + ux * l, pos.y + uy * l, 0.001); } } } K.end();
    this.screen.draw(dt, (g, w, h) => {
      const P = new Plot(g, { x: w * 0.36, y: h * 0.12, w: w * 0.6, h: h * 0.72 }, { min: 0, max: 260, ticks: 4, format: () => '' }, { min: -2, max: 2, ticks: 4, format: () => '' }).frame('', h * 0.06); this.ears.forEach((e, q) => { let run: [number, number][] = []; const draw = () => { if (run.length > 1) { const r = run; P.line(r.length, (j) => r[j], q ? '#e9dcb8' : '#4d9dff', 4); } run = []; }; e.trace.forEach((v, j) => { if (v > 0) run.push([260 - e.trace.length + j, Math.max(-2, Math.min(2, Math.log2(v)))]); else draw(); }); draw(); });
      const e = this.ears[0], f = this.num('pitch'); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#6fb1ff'; g.font = `700 ${h * 0.2}px ${FONTS.mono}`; g.fillText(e.quiet ? tr(L('тихо', 'silence')) : `${(e.ratio * f).toFixed(0)} ${tr(L('Гц', 'Hz'))}`, w * 0.03, h * 0.2); g.font = `600 ${h * 0.1}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(tr(L(`источник: ${f.toFixed(0)} Гц`, `source: ${f.toFixed(0)} Hz`)), w * 0.03, h * 0.44); g.fillText(tr(L(`скорость: ${num(m, 2).ru} звука`, `speed: ${m.toFixed(2)} of sound`)), w * 0.03, h * 0.61); if (m >= 1) g.fillText(tr(L(`клин: ±${((machAngle(m) * 180) / Math.PI).toFixed(0)}°`, `wedge: ±${((machAngle(m) * 180) / Math.PI).toFixed(0)}°`)), w * 0.03, h * 0.78);
    }, i.distance < 5);
  }
}
