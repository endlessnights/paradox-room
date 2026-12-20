import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { criticalImpact, deflection, photonPath, type PhotonPath } from '../../science/relativity';
import { Lines, Sparks } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';

const { uniform, fract, exp, vec3, float, length, positionLocal, abs, fwidth, smoothstep, mix, color, mx_fractal_noise_float } = TSL;
const RD = 1.0, LX = -0.8, Y0 = 1.13, TILT = 0.56, CRIT = criticalImpact(1), NMAX = 25, TAU = Math.PI * 2;

/** Tilted slate with a black hole in the middle: rays from a sliding lamp bend, wind round the photon sphere, escape or fall in. */
export class PhotonSphere extends Experiment {
  private board = new THREE.Group(); private rays!: Lines; private ends!: Sparks; private lamp!: THREE.Group; private ball!: THREE.Mesh; private screen!: Screen;
  private clock = uniform(0); private rs = uniform(0.09); private dirty = true; private buf: PhotonPath[] = []; private alpha: [number, number][] = []; private main: { r: number; t: number }[] = []; private turn = 0; private fate: PhotonPath['fate'] = 'escape';
  constructor() {
    super({
      id: 'photon-sphere', wing: 'cosmos', title: L('Фотонная сфера', 'The photon sphere'), category: 'exact', size: { w: 2.5, d: 1.9, h: 1.8 }, console: { x: 1.5, z: 0.95, rot: -0.35 }, view: { x: 0, z: 1.75, look: 1.1 }, spot: 0.3, sound: { kind: 'hum', gain: 0.2, pitch: 1.1 },
      card: {
        summary: L('Выстрелите светом в чёрную дыру. Дальний луч она согнёт, ближний проглотит, а луч точно между ними заставит бегать по кругу.', 'Fire light at a black hole. It bends a distant ray, swallows a near one, and makes the ray exactly in between run in circles.'),
        change: L('Сдвигайте лампу по рейке: это прицельное расстояние b. Кнопка «Грань» наводит её на границу между побегом и падением.', 'Slide the lamp along its rail: that is the impact parameter b. The button “The edge” aims it at the border between escape and capture.'),
        observe: L('Круг в полтора радиуса дыры: там свет может ходить по орбите, но неустойчиво, как шарик на вершине холма. Вспышки у самой дыры замирают: так их видел бы далёкий наблюдатель.', 'The circle at one and a half radii of the hole: light can orbit there, but unstably, like a ball on top of a hill. Flashes freeze close to the hole: this is how a distant observer would record them.'),
        math: L('(dr/dλ)² + V(r) = 1/b²\nV(r) = (1 − rs/r) / r²\nВершина холма:  r = 1,5·rs\nГрань:  b = (3√3/2)·rs = 2,598·rs\nВдали:  угол ≈ 2·rs / b', '(dr/dλ)² + V(r) = 1/b²\nV(r) = (1 − rs/r) / r²\nTop of the hill:  r = 1.5·rs\nThe edge:  b = (3√3/2)·rs = 2.598·rs\nFar away:  angle ≈ 2·rs / b'),
        limits: L('Это карта в координатах Шварцшильда, а не фотография: расстояния вдоль радиуса у дыры на ней сжаты. Дыра не вращается.', 'This is a map in Schwarzschild coordinates, not a photograph: distances along the radius are squeezed near the hole. The hole does not spin.'),
      },
      params: {
        b: { type: 'number', label: L('Прицел b', 'Aim b'), min: -5, max: 5, default: 3.1, unit: 'rs', digits: 3 },
        rays: { type: 'number', label: L('Лучей', 'Rays'), min: 1, max: NMAX, default: 9, step: 2, digits: 0 },
        width: { type: 'number', label: L('Ширина пучка', 'Beam width'), min: 0, max: 8, default: 2.4, unit: 'rs', digits: 2 },
        mode: { type: 'enum', label: L('Источник', 'Source'), default: 'beam', options: [{ value: 'beam', label: L('Пучок', 'Beam') }, { value: 'fan', label: L('Веер', 'Fan') }] },
        size: { type: 'number', label: L('Размер дыры', 'Hole size'), min: 0.04, max: 0.115, default: 0.088, unit: L('м', 'm'), digits: 3 },
        pulse: { type: 'bool', label: L('Вспышки', 'Flashes'), default: true },
        edge: { type: 'action', label: L('Грань', 'The edge') },
        wide: { type: 'action', label: L('Широкий фронт', 'Wide front') },
      },
    });
  }
  private flash = uniform(1); private names: THREE.Group[] = [];
  protected build(): void {
    const k = this.kit();
    // foot, fork and bearings
    k.lathe('iron', [[0.46, 0], [0.47, 0.015], [0.45, 0.04], [0.3, 0.06], [0.16, 0.085], [0.1, 0.13], [0.085, 0.2], [0.075, 0.42], [0.095, 0.46], [0.07, 0.5], [0, 0.5]], [0, 0, 0], { seg: 64 }); k.torus('brass', 0.088, 0.009, [0, 0.2, 0], { seg: 40 }); k.torus('brass', 0.097, 0.008, [0, 0.455, 0], { seg: 40 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.hexBolt([Math.cos(a) * 0.37, 0.048, Math.sin(a) * 0.37], [0, a, 0], 0.014, 'brass'); }
    for (const s of [-1, 1]) {
      k.tube('iron', [[0, 0.46, 0], [s * 0.35, 0.47, 0], [s * 0.78, 0.55, 0], [s * 1.06, 0.78, 0], [s * 1.13, Y0, 0]], 0.034, { smooth: 32, sides: 14 }); k.cyl('brass', 0.062, 0.07, [s * 1.13, Y0, 0], { r: [0, 0, Math.PI / 2], seg: 32 }); k.cyl('steel', 0.026, 0.12, [s * 1.1, Y0, 0], { r: [0, 0, Math.PI / 2] }); k.knob('brassDark', 0.038, 0.035, [s * 1.165, Y0, 0], [0, 0, (-s * Math.PI) / 2]);
    }
    k.collider('cylinder', [0, 0.6, 0], [0.62, 1.2, 0.62]); k.collider('box', [0, Y0, 0], [2.1, 0.1, 1.7], [TILT, 0, 0]); this.contact(0, 0, 1.7, 1.4, true);
    this.board.position.set(0, Y0, 0); this.board.rotation.x = TILT - Math.PI / 2; this.root.add(this.board);
    // the plate: local xy is the plane of the rays
    const p = this.kit(), q = p.at(0, 0, 0, Math.PI / 2, 0, 0);
    q.lathe('walnut', [[0, -0.07], [RD * 0.9, -0.07], [RD + 0.02, -0.045], [RD + 0.045, -0.02], [RD + 0.045, 0.004], [RD + 0.03, 0.012]], [0, 0, 0], { seg: 128 }); q.lathe('brass', [[RD + 0.034, 0.006], [RD + 0.036, 0.03], [RD + 0.03, 0.036], [RD + 0.004, 0.036], [RD, 0.03], [RD, 0.0]], [0, 0, 0], { seg: 160 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, big = i % 6 === 0; p.box('black', big ? 0.022 : 0.012, 0.0016, 0.0006, [Math.cos(a) * (RD + 0.018), Math.sin(a) * (RD + 0.018), 0.0362], { bevel: 0, r: [0, 0, a] }); }
    for (const s of [-1, 1]) { p.box('steel', 0.016, 1.26, 0.012, [LX + s * 0.016, 0, 0.018], { bevel: 0.002 }); p.box('brass', 0.07, 0.022, 0.03, [LX, s * 0.63, 0.016], { bevel: 0.004 }); p.screw([LX, s * 0.63, 0.032], [Math.PI / 2, 0, 0], 0.006, 'steel'); }
    for (const s of [-1, 1]) for (const n of [0, 1, 2]) p.hexBolt([s * (0.93 - 0.0 * n), (n - 1) * 0.12, 0.0015], [Math.PI / 2, 0, 0], 0.006, 'brass');
    this.board.add(p.build('plate'));
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.6, specularIntensity: 0.5 }), xy = positionLocal.xy, r = length(xy).div(this.rs).toVar(), px = fwidth(r).max(1e-5).toVar(), ring = (at: number, w: number) => smoothstep(px.add(w), float(w), abs(r.sub(at)));
    const chord = smoothstep(fwidth(xy.y).add(0.0007), 0.0007, abs(abs(xy.y).sub(this.rs.mul(CRIT)))).mul(smoothstep(0.02, 0.1, abs(fract(xy.x.mul(26)).sub(0.5)).sub(0.12))).mul(smoothstep(0, 0.01, xy.x.negate()));
    const fine = smoothstep(px.add(0.006), 0.006, abs(fract(r.add(0.5)).sub(0.5))).mul(0.13).mul(smoothstep(2, 3, r)), brass = ring(1.5, 0.045).add(ring(1, 0.02)).add(chord.mul(0.8)).add(fine).clamp(0, 1).toVar(), n = mx_fractal_noise_float(vec3(xy.mul(7), 0), 4, 2.2, 0.55, 1), slate = mix(color(0x0b1016), color(0x1a222b), n.mul(0.6).add(0.5).clamp(0, 1));
    m.colorNode = mix(slate, color(0xd9a447), brass); m.metalnessNode = brass; m.roughnessNode = mix(float(0.62).add(n.mul(0.08)), float(0.3), brass);
    const plate = new THREE.Mesh(new THREE.CircleGeometry(RD + 0.002, 128), m); plate.receiveShadow = true; this.add(plate, this.board);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), this.ctx.lib.get('black')); this.ball.castShadow = true; this.add(this.ball, this.board);
    for (const text of [L('1,5 rs: фотонная сфера', '1.5 rs: photon sphere'), L('rs: горизонт', 'rs: horizon')]) { const n = this.kit(); n.label(text, [0, 0, 0.004], 0.03, { font: 'serif', weight: 600 }); const o = n.build('name'); this.board.add(o); this.names.push(o); }
    // lamp carriage
    const l = this.kit(); l.box('brassDark', 0.1, 0.05, 0.012, [0, 0, 0.03], { bevel: 0.003 }); l.cyl('brass', 0.027, 0.075, [0.0, 0, 0.056], { r: [0, 0, Math.PI / 2], seg: 28 }); l.cyl('steelDark', 0.021, 0.02, [0.047, 0, 0.056], { r: [0, 0, Math.PI / 2], seg: 28 }); for (let i = 0; i < 4; i++) l.torus('brassDark', 0.0275, 0.0025, [-0.024 + i * 0.012, 0, 0.056], { r: [0, 0, Math.PI / 2], seg: 28, sides: 6 });
    l.cyl('lampWarm', 0.017, 0.004, [0.058, 0, 0.056], { r: [0, 0, Math.PI / 2], seg: 24 }); l.lathe('walnutGloss', [[0.006, 0], [0.008, 0.012], [0.014, 0.022], [0.016, 0.032], [0.01, 0.042], [0, 0.044]], [-0.012, 0, 0.08], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.lamp = l.build('lamp'); this.lamp.position.set(LX, 0.2, 0); this.board.add(this.lamp);
    this.handle(this.lamp, 'y', 0.09, L('двигать лампу: прицел b', 'slide the lamp: aim b'), (v) => this.params.set('b', this.aimOf(THREE.MathUtils.clamp(v.y, -0.6, 0.6))), { onWheel: (s, fine) => this.params.set('b', this.num('b') + s * (fine ? 0.005 : 0.05)), reach: 3.4 });
    this.touch({ object: this.ball, radius: 1, cursor: 'drag', hint: L('размер дыры', 'size of the hole'), reach: 3, onDrag: (i) => this.params.set('size', this.num('size') + (i.dx - i.dy) * 0.0003), onWheel: (s) => this.params.set('size', this.num('size') + s * 0.004) });
    this.rays = new Lines(NMAX * 620, { width: 0.0052, color: (c, _a, w) => { const f = fract(w.sub(this.clock).div(7.5)), g = exp(f.mul(f).mul(-190)).add(exp(f.sub(1).pow(2).mul(-190))); return c.mul(mix(float(1), float(0.5).add(g.mul(1.9)), this.flash)); } }); this.add(this.rays.mesh, this.board);
    this.ends = new Sparks(NMAX); this.add(this.ends.mesh, this.board); this.defer(() => { this.rays.dispose(); this.ends.dispose(); this.screen.dispose(); });
    // instrument screen behind the plate
    const s = this.kit(), W = 1.16, H = 0.46; for (const e of [-1, 1]) s.tube('brass', [[e * 0.3, Y0 + 0.42, -0.86], [e * 0.3, Y0 + 0.52, -0.94], [e * 0.3, Y0 + 0.66, -0.97]], 0.011, { smooth: 12 }); screenCase(s, W, H, [0, Y0 + 0.82, -0.92], [-0.16, 0, 0], { mat: 'brassDark' }); this.addKit(s, 'screen');
    this.screen = new Screen(W, H, 1000, 12); this.screen.mesh.position.set(0, Y0 + 0.82, -0.92); this.screen.mesh.rotation.x = -0.16; this.add(this.screen.mesh);
    for (let i = 0; i <= 80; i++) { const b = CRIT * 1.0002 + 2.6 * (i / 80) ** 2.4; this.alpha.push([b, (deflection(b, 1, 0.004) * 180) / Math.PI]); }
    this.glow(0xffb060, 1.1, 2.2, [-0.5, Y0 + 0.5, 0.5]); this.trace();
  }
  /** Height of the lamp for an impact parameter b = L/E (the local angle is corrected for the time dilation at the lamp). */
  private heightOf(b: number): number { const s = this.num('size'), B = b * s; let y = B; for (let i = 0; i < 6; i++) y = B * Math.sqrt(1 - s / Math.hypot(LX, y)); return y; }
  private aimOf(y: number): number { const s = this.num('size'); return y / s / Math.sqrt(1 - s / Math.hypot(LX, y)); }
  /** Aim for three turns: the border is searched on the same numerical rays that are drawn. */
  private border(): number {
    const s = this.num('size'); let lo = CRIT * 0.985, hi = CRIT * 1.015;
    for (let i = 0; i < 46; i++) { const m = (lo + hi) / 2; if (photonPath(LX, this.heightOf(m), 1, 0, s, RD, { step: 0.055, max: 900 }).fate === 'fall') lo = m; else hi = m; } return hi + 6e-8;
  }
  private trace(): void {
    const s = this.num('size'), b0 = this.num('b'), n = Math.round(this.num('rays')), wide = this.num('width'), fan = this.params.str('mode') === 'fan', y0 = this.heightOf(b0), K = this.rays.begin(), Z = 0.056; this.rs.value = s; this.ball.scale.setScalar(s); this.lamp.position.y = y0; this.names[0].position.y = -1.5 * s - 0.026; this.names[1].position.y = -1.5 * s - 0.064; let spots = 0; this.main = [];
    const c = new THREE.Color(), gold = new THREE.Color(1, 0.62, 0.2), teal = new THREE.Color(0.16, 0.85, 0.8), red = new THREE.Color(1, 0.1, 0.035);
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i / (n - 1) - 0.5) * 2 : 0, mid = i === (n - 1) / 2, a0 = fan ? off * Math.min(1.45, 0.18 * wide) : 0, yy = fan ? y0 : this.heightOf(THREE.MathUtils.clamp(b0 + (off * wide) / 2, -7.5, 7.5));
      const p = photonPath(LX, yy, Math.cos(a0), Math.sin(a0), s, RD, { step: 0.055, max: 900, out: this.buf[i] }); this.buf[i] = p;
      const f0 = 1 - s / Math.hypot(LX, yy), l = (LX * Math.sin(a0) - yy * Math.cos(a0)) / Math.sqrt(f0);
      if (p.fate === 'fall') c.copy(red); else c.copy(gold).lerp(teal, Math.min(1, Math.abs(p.turn) / 2.6)); if (mid) c.lerp(new THREE.Color(1, 0.95, 0.85), 0.45);
      K.color(c, mid ? 0.95 : 0.5); let T = 0, x = p.pts[0], y = p.pts[1]; K.move(x, y, Z, T);
      for (let j = 1; j < p.n; j++) { const X = p.pts[j * 2], Y = p.pts[j * 2 + 1], r = Math.hypot(X, Y), d = Math.hypot(X - x, Y - y); T += d / Math.sqrt(1 + (s * l * l) / (r * r * r)) / Math.max(0.004, 1 - s / r) / s; if (X > LX + 0.06 || j > 12) K.to(X, Y, Z - 0.03 * Math.min(1, j / 40), T); else K.move(X, Y, Z, T); if (mid) this.main.push({ r: r / s, t: T }); x = X; y = Y; }
      if (mid) { this.turn = p.turn; this.fate = p.fate; }
      if (p.fate === 'escape') { const q = RD / Math.hypot(x, y); this.ends.set(spots, x * q, y * q, 0.035, mid ? 0.026 : 0.017); this.ends.color(spots++, c, 1.6); }
    }
    this.rays.end(); this.ends.count = spots; this.ends.flush(); this.screen?.invalidate(); this.dirty = false;
  }
  protected onParam(k: string, v: ParamValue): void { if (k === 'pulse') this.flash.value = v ? 1 : 0; else this.dirty = true; }
  protected onAction(k: string): void { if (k === 'edge') { this.params.set('width', 0); this.params.set('rays', 1); this.params.set('mode', 'beam'); this.params.set('b', Math.sign(this.num('b') || 1) * this.border()); } else { this.params.set('mode', 'beam'); this.params.set('b', 0); this.params.set('rays', 25); this.params.set('width', 8); } }
  protected onReset(): void { this.dirty = true; this.clock.value = 0; }
  /** The phase is exact for any length of time. */
  protected skip(seconds: number): boolean { this.tick(seconds); return true; }
  protected tick(dt: number): void { this.clock.value = (this.clock.value + dt * 2.6) % 7500; }
  protected frame(dt: number, i: FrameInfo): void {
    if (this.dirty) this.trace(); if (i.tier === 'far') return; this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), i.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const b = Math.abs(this.num('b')), E = 1 / (b * b), hit = this.fate === 'fall', col = hit ? INK.red : INK.amber, f = t(L('холм V(r)', 'the hill V(r)')), top = 0.2;
    const P = new Plot(g, { x: W * 0.075, y: H * 0.18, w: W * 0.39, h: H * 0.54 }, { min: 1, max: 8, ticks: 7, label: 'r / rs' }, { min: 0, max: top, ticks: 4 }).frame(f, H * 0.06);
    P.fn((r) => (1 - 1 / r) / (r * r), INK.teal, 4); P.line(2, (i) => [1 + i * 7, Math.min(top, E)], col, 2.5); g.strokeStyle = 'rgba(255,180,74,.4)'; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(P.X(1.5), P.Y(0)); g.lineTo(P.X(1.5), P.Y(4 / 27)); g.stroke(); g.setLineDash([]);
    if (this.main.length > 2) { const T = (this.clock.value % 7.5) + 0, end = this.main[this.main.length - 1].t; for (let q = T; q < end; q += 7.5) { let i = this.main.findIndex((m) => m.t >= q); if (i < 0) i = this.main.length - 1; const r = this.main[i].r; if (r < 8) P.dot(r, Math.min(top, E), col, 8); } }
    const A = new Plot(g, { x: W * 0.565, y: H * 0.18, w: W * 0.4, h: H * 0.54 }, { min: 0, max: 5, ticks: 5, label: 'b / rs' }, { min: 0, max: 400, ticks: 4, format: (v) => `${v}°` }).frame(t(L('поворот луча', 'turn of the ray')), H * 0.06);
    g.fillStyle = 'rgba(255,90,60,.16)'; g.fillRect(A.X(0), A.r.y, A.X(CRIT) - A.X(0), A.r.h); A.line(this.alpha.length, (i) => this.alpha[i], INK.teal, 4); const deg = (Math.abs(this.turn) * 180) / Math.PI; if (!hit) A.dot(b, Math.min(400, deg), INK.amber, 9);
    g.font = `700 ${H * 0.075}px ${FONTS.sans}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(`b = ${b.toFixed(3)} rs`, W * 0.03, H * 0.935); g.textAlign = 'right';
    g.fillText(hit ? t(L('луч упал в дыру', 'the ray fell in')) : deg > 360 ? t(L(`ушёл, сделав ${(deg / 360).toFixed(2)} оборота`, `escaped after ${(deg / 360).toFixed(2)} turns`)) : t(L(`ушёл, повернув на ${deg.toFixed(1)}°`, `escaped, turned by ${deg.toFixed(1)}°`)), W * 0.97, H * 0.935);
  }
}
