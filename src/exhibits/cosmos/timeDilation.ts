import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { C, clockRate, gamma, orbitClock } from '../../science/relativity';
import { Lines, Sparks } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { starMaterial } from './bodies';
import type { ModelKit } from '../../geometry/kit';

/** Rail height, mirror gap, seconds light needs for the gap, resting clock x, rail ends, tower x, star centre and radius. */
const RY = 0.88, Y1 = 1.0, GAP = 0.5, TICK = 0.85, X0 = -1.62, XA = -1.2, XB = 0.92, TX = 1.5, SY = 0.36, SR = 0.17, TAU = Math.PI * 2, WIDE = 0.2;
const RADII = [1.18, 2.35, 4.4, 8.4];

/** Resting and moving light clocks on a bench, clocks above a heavy star, and the GPS budget in real numbers. */
export class TimeDilation extends Experiment {
  private cart = new THREE.Group(); private frameA!: THREE.Group; private hands: THREE.Group[] = []; private beam!: Lines; private dots!: Sparks; private screen!: Screen; private lever = new THREE.Group(); private star!: THREE.Mesh;
  private x = XA; private dir = 1; private T = 0; private own = 0; private deep = [0, 0, 0, 0]; private track: [number, number][] = []; private clicks = [0, 0];
  constructor() {
    super({
      id: 'time-dilation', wing: 'cosmos', title: L('Часы, которые спорят', 'Clocks that disagree'), category: 'exact', size: { w: 3.8, d: 1.0, h: 2.4 }, console: { x: 2.2, z: 0.75, rot: -0.45 }, view: { x: 0, z: 2.1, look: 1.35 }, spot: 0.35, sound: { kind: 'tick', gain: 0.15, pitch: 1.2 },
      card: {
        summary: L('Световые часы тикают, когда вспышка долетает до зеркала. Если часы едут, вспышке приходится лететь наискосок, путь длиннее, а скорость света та же, и тикают они реже.', 'A light clock ticks when a flash reaches the mirror. When the clock moves, the flash has to fly at a slant: the way is longer but the speed of light is the same, so it ticks less often.'),
        change: L('Рычаг на станине задаёт скорость тележки. Звезду под башней можно сжать: чем она плотнее, тем сильнее отстают нижние часы. На экране выберите высоту спутника.', 'The lever on the bench sets the speed of the carriage. The star under the tower can be squeezed: the denser it is, the more the lower clocks lag. Choose the height of a satellite for the screen.'),
        observe: L('Обе вспышки летят одинаково быстро, а тележка становится короче. На башне отстают часы, которые ближе к звезде. В GPS оба эффекта спорят, и высота побеждает.', 'Both flashes fly equally fast, and the carriage gets shorter. On the tower the clocks nearer to the star fall behind. In GPS the two effects compete, and height wins.'),
        math: L('Движение:  Δτ = Δt·√(1 − v²/c²)\nДлина:  l = l₀·√(1 − v²/c²)\nВысота:  Δτ = Δt·√(1 − rs/r)\nGPS за сутки:\n  скорость −7 мкс, высота +46 мкс\n  ошибка места c·38 мкс ≈ 11 км', 'Motion:  Δτ = Δt·√(1 − v²/c²)\nLength:  l = l₀·√(1 − v²/c²)\nHeight:  Δτ = Δt·√(1 − rs/r)\nGPS per day:\n  speed −7 µs, height +46 µs\n  position error c·38 µs ≈ 11 km'),
        limits: L('Свет здесь замедлен до 59 сантиметров в секунду. Развороты тележки мгновенные. Тележка показана такой, какой её измеряют по линейке, а не такой, какой она видна глазу.', 'Light is slowed down to 59 centimetres per second here. The carriage turns round instantly. It is shown as measured with rulers, not as it would look to the eye.'),
      },
      params: {
        beta: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 0.99, default: 0.8, unit: 'c', digits: 2 },
        dense: { type: 'number', label: L('Плотность', 'Compactness'), min: 0, max: 0.88, default: 0.6, unit: 'rs/R', digits: 2 },
        alt: { type: 'number', label: L('Спутник', 'Satellite'), min: 200, max: 40000, default: 20184, unit: L('км', 'km'), digits: 0, log: true },
        trail: { type: 'bool', label: L('След света', 'Light trail'), default: true },
        squeeze: { type: 'bool', label: L('Сжатие длины', 'Shorter cart'), default: true },
        sync: { type: 'action', label: L('Сверить часы', 'Set to zero') },
      },
    });
  }
  /** Two mirrors in a light frame; origin at the foot. */
  private lightClock(k: ModelKit, w: number): void {
    for (const y of [Y1 - 0.012, Y1 + GAP + 0.012]) { k.box('brass', w, 0.012, 0.09, [0, y + (y > 1.2 ? 0.01 : -0.01), 0], { bevel: 0.003 }); k.box('mirror', w * 0.72, 0.006, 0.07, [0, y + (y > 1.2 ? 0.001 : -0.001), 0], { bevel: 0.001 }); }
    for (const s of [-1, 1]) { k.rod('brass', [s * w * 0.46, Y1 - 0.02, -0.034], [s * w * 0.46, Y1 + GAP + 0.02, -0.034], 0.0055, 12); for (const y of [Y1 + 0.03, Y1 + GAP - 0.03]) k.cyl('brassDark', 0.009, 0.014, [s * w * 0.46, y, -0.034], { seg: 14 }); }
  }
  private dial(k: ModelKit, parent: THREE.Object3D, p: [number, number, number], r: number): void {
    k.gaugeCase(r, p); for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, l = i % 5 ? 0.06 : 0.13; k.box('black', r * 0.016, r * l, 0.0005, [p[0] + Math.sin(a) * r * (0.9 - l / 2), p[1] + Math.cos(a) * r * (0.9 - l / 2), p[2] + r * 0.012], { bevel: 0, r: [0, 0, -a] }); }
    const h = this.kit(); h.box('black', r * 0.075, r * 0.86, 0.002, [0, r * 0.27, 0], { bevel: 0.0005 }); h.box('enamelRed', r * 0.11, r * 0.1, 0.0024, [0, -r * 0.18, 0], { bevel: 0.0005 }); h.cyl('brass', r * 0.07, 0.006, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); const g = h.build('hand'); g.position.set(p[0], p[1], p[2] + r * 0.06); parent.add(g); this.hands.push(g);
  }
  protected build(): void {
    const k = this.kit();
    for (const x of [-1.5, -0.2, 1.0]) { for (const s of [-1, 1]) k.tube('iron', [[x, RY - 0.08, s * 0.1], [x, 0.6, s * 0.12], [x, 0.3, s * 0.2], [x, 0.05, s * 0.33]], 0.022, { smooth: 18, sides: 10 }); k.box('iron', 0.07, 0.03, 0.8, [x, 0.02, 0], { bevel: 0.008 }); k.rod('iron', [x, 0.3, -0.2], [x, 0.3, 0.2], 0.014); k.box('iron', 0.08, 0.05, 0.3, [x, RY - 0.075, 0], { bevel: 0.008 }); }
    k.rod('brass', [-1.5, 0.3, 0], [1.0, 0.3, 0], 0.013, 14); for (const z of [-0.1, 0.1]) k.rod('steel', [X0 - 0.16, RY - 0.03, z], [1.1, RY - 0.03, z], 0.017, 18); k.box('brass', 2.74, 0.035, 0.02, [-0.3, RY - 0.035, 0.14], { bevel: 0.003 }); k.box('brass', 2.74, 0.035, 0.02, [-0.3, RY - 0.035, -0.14], { bevel: 0.003 });
    for (let i = 0; i <= 108; i++) k.box('black', 0.0014, i % 5 ? 0.008 : 0.016, 0.0005, [-1.65 + i * 0.025, RY - 0.028, 0.1503], { bevel: 0 });
    for (const x of [XA - 0.17, XB + 0.17]) { k.box('brassDark', 0.04, 0.09, 0.22, [x, RY + 0.025, 0], { bevel: 0.005 }); for (const z of [-0.06, 0.06]) k.cyl('rubber', 0.014, 0.02, [x + (x < 0 ? 0.03 : -0.03), RY + 0.03, z], { r: [0, 0, Math.PI / 2] }); }
    k.box('brassDark', 0.24, 0.05, 0.24, [X0, RY + 0.012, 0], { bevel: 0.005 }); for (const s of [-1, 1]) k.rod('brass', [X0 + s * 0.092, RY + 0.03, -0.034], [X0 + s * 0.092, Y1, -0.034], 0.0055, 12); this.lightClock(k.at(X0, 0, 0), WIDE); k.rod('brass', [X0, Y1 + GAP + 0.02, -0.02], [X0, 1.66, -0.02], 0.008, 12); this.dial(k, this.root, [X0, 1.74, 0], 0.085); k.label(L('ПОКОЙ', 'AT REST'), [X0, RY + 0.012, 0.1205], 0.024);
    k.collider('box', [-0.28, 0.55, 0], [2.95, 1.1, 0.6]); for (const x of [-1.5, -0.2, 1.0]) this.contact(x, 0, 0.2, 0.85);
    // tower above the star
    k.lathe('marbleBlack', [[0.33, 0], [0.335, 0.02], [0.335, 0.07], [0.32, 0.085], [0, 0.085]], [TX, 0, 0], { seg: 64 }); k.lathe('brass', [[0.12, 0.085], [0.125, 0.1], [0.07, 0.125], [0.05, 0.16], [0.085, 0.2], [0.1, 0.23]], [TX, 0, 0], { seg: 48 }); for (const s of [-1, 1]) { k.rod('brass', [TX + s * 0.22, 0.08, -0.1], [TX + s * 0.1, 2.22, -0.1], 0.011, 14); k.sphere('brass', 0.02, [TX + s * 0.1, 2.23, -0.1]); } for (let i = 0; i < 11; i++) { const y = 0.3 + i * 0.18, w = 0.22 - ((y - 0.08) / 2.14) * 0.12; k.rod('steel', [TX - w, y, -0.1], [TX + w, y, -0.1], 0.0045, 8); } k.collider('cylinder', [TX, 1.1, 0], [0.33, 2.2, 0.33]);
    RADII.forEach((q) => { const y = SY + SR * q; this.towerY.push(y); });
    this.hands.length = 1;
    const c = this.kit(), cw = WIDE; c.box('brassDark', cw * 1.1, 0.04, 0.24, [0, RY + 0.012, 0], { bevel: 0.005 }); for (const sx of [-1, 1]) for (const z of [-0.1, 0.1]) c.cyl('steel', 0.022, 0.014, [sx * 0.07, RY - 0.005, z], { r: [Math.PI / 2, 0, 0], seg: 20 }); for (const s of [-1, 1]) c.rod('brass', [s * 0.092, RY + 0.03, -0.034], [s * 0.092, Y1, -0.034], 0.0055, 12); this.lightClock(c, cw); c.rod('brass', [0, Y1 + GAP + 0.02, -0.02], [0, 1.66, -0.02], 0.008, 12); this.dial(c, this.cart, [0, 1.74, 0], 0.085); c.label(L('В ПУТИ', 'MOVING'), [0, RY + 0.012, 0.1205], 0.024); this.frameA = c.build('cart'); this.cart.add(this.frameA); this.root.add(this.cart);
    RADII.forEach((_q, i) => { const y = this.towerY[i], r = i ? 0.083 : 0.07; this.dial(k, this.root, [TX, y, 0.02 + (i ? 0 : 0.12)], r); k.box('brass', 0.2, 0.012, 0.04, [TX, y, -0.07], { bevel: 0.002 }); });
    k.label(L('СКОРОСТЬ', 'SPEED'), [-0.62, RY - 0.12, 0.262], 0.02); k.box('enamelBlack', 0.34, 0.11, 0.03, [-0.62, RY - 0.1, 0.24], { bevel: 0.004 }); k.box('brassDark', 0.28, 0.008, 0.004, [-0.62, RY - 0.075, 0.2565], { bevel: 0 }); k.box('iron', 0.1, 0.03, 0.14, [-0.62, RY - 0.09, 0.17]);
    const W = 1.08, H = 0.36; for (const s of [-1, 1]) { k.rod('brass', [-0.28 + s * 0.42, RY - 0.06, -0.2], [-0.28 + s * 0.42, 2.12, -0.2], 0.011, 14); k.box('iron', 0.05, 0.03, 0.1, [-0.28 + s * 0.42, RY - 0.06, -0.17]); } screenCase(k, W, H, [-0.28, 2.1, -0.15], [0.14, 0, 0], { mat: 'brassDark' }); this.addKit(k);
    this.screen = new Screen(W, H, 1050, 8); this.screen.mesh.position.set(-0.28, 2.1, -0.15); this.screen.mesh.rotation.x = 0.14; this.add(this.screen.mesh);
    const l = this.kit(); l.box('brass', 0.016, 0.05, 0.012, [0, 0.012, 0.006], { bevel: 0.003 }); l.sphere('enamelRed', 0.017, [0, 0.045, 0.008], 20); this.lever.add(l.build('lever')); this.lever.position.set(-0.62, RY - 0.075, 0.262); this.root.add(this.lever);
    this.handle(this.lever, 'x', 0.06, L('скорость тележки', 'speed of the carriage'), (v) => this.params.set('beta', Math.min(0.99, Math.max(0, (v.x + 0.62 + 0.13) / 0.26))), { onWheel: (s, f) => this.params.set('beta', this.num('beta') + s * (f ? 0.002 : 0.02)) });
    this.star = new THREE.Mesh(new THREE.SphereGeometry(SR, 56, 36), starMaterial(0x7fa8ff, 0.9)); this.star.position.set(TX, SY, 0); this.add(this.star); this.touch({ object: this.star, radius: SR * 1.1, cursor: 'drag', hint: L('сжать звезду', 'squeeze the star'), onDrag: (i) => this.params.set('dense', this.num('dense') + (i.dx - i.dy) * 0.002), onWheel: (s) => this.params.set('dense', this.num('dense') + s * 0.02) });
    this.beam = new Lines(700, { width: 0.005 }); this.add(this.beam.mesh); this.dots = new Sparks(4); this.dots.count = 2; this.dots.color(0, new THREE.Color(1, 0.75, 0.35), 3); this.dots.color(1, new THREE.Color(0.4, 0.85, 1), 3); this.add(this.dots.mesh); this.defer(() => { this.beam.dispose(); this.dots.dispose(); this.screen.dispose(); });
    this.glow(0x86a8ff, 1.2, 1.8, [TX, 0.5, 0.4]);
  }
  private towerY: number[] = [];
  private zero(): void { this.T = this.own = 0; this.deep = [0, 0, 0, 0]; this.clicks = [0, 0]; this.track = []; }
  protected onAction(): void { this.zero(); }
  protected onReset(): void { this.zero(); this.x = XA; this.dir = 1; }
  protected getState(): unknown { return { T: this.T, o: this.own, d: this.deep, x: this.x, s: this.dir }; }
  protected setState(v: any): void { if (![v?.T, v?.o, v?.x, v?.s, ...(Array.isArray(v?.d) && v.d.length === 4 ? v.d : [NaN])].every(Number.isFinite)) return; this.T = v.T; this.own = v.o; this.deep = [...v.d]; this.x = Math.min(XB, Math.max(XA, v.x)); this.dir = v.s < 0 ? -1 : 1; this.clicks = [Math.floor(this.T), Math.floor(this.own)]; }
  /** Height of the flash after `n` crossings of the gap. */
  private fly(n: number): number { const f = n % 2; return Y1 + GAP * (f < 1 ? f : 2 - f); }
  protected tick(dt: number, info: FrameInfo): void {
    const b = this.num('beta'), g = gamma(b), n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n / TICK; // time is counted in crossings of the gap at rest
    for (let i = 0; i < n; i++) {
      this.T += h; this.own += h / g; this.x += this.dir * b * GAP * h; if (this.x > XB) { this.x = 2 * XB - this.x; this.dir = -1; } if (this.x < XA) { this.x = 2 * XA - this.x; this.dir = 1; } this.track.push([this.x, this.fly(this.own)]);
    }
    if (this.track.length > 420) this.track.splice(0, this.track.length - 420); RADII.forEach((q, i) => { this.deep[i] += (dt / TICK) * clockRate(q, this.num('dense')); });
    [this.T, this.own].forEach((v, i) => { const c = Math.floor(v); if (c !== this.clicks[i]) { this.clicks[i] = c; if (info.distance < 7) this.ctx.audio.blip((i ? this.cart : this.hands[0]).getWorldPosition(new THREE.Vector3()), { freq: i ? 1150 : 900, dur: 0.03, gain: 0.035 }); } });
  }
  protected frame(dt: number, info: FrameInfo): void {
    const b = this.num('beta'), g = gamma(b); this.cart.position.x = this.x; this.frameA.scale.x = this.params.bool('squeeze') ? 1 / g : 1; this.hands[1].scale.x = 1; this.lever.position.x = -0.62 - 0.13 + 0.26 * b; this.star.scale.setScalar(1);
    const turn = (v: number) => -((v % 12) / 12) * TAU; this.hands[0].rotation.z = turn(this.T); this.hands[1].rotation.z = turn(this.own); for (let i = 0; i < 4; i++) this.hands[2 + i].rotation.z = turn(this.deep[i]);
    const y0 = this.fly(this.T), y1 = this.fly(this.own); this.dots.set(0, X0, y0, 0, 0.034); this.dots.set(1, this.x, y1, 0, 0.034); this.dots.flush(false);
    const K = this.beam.begin().color(0xffa83c, 0.5); K.move(X0, Y1, 0); K.to(X0, Y1 + GAP, 0); if (this.params.bool('trail') && this.track.length > 1) { const n = this.track.length; for (let i = 0; i < n; i++) { const p = this.track[i], k = i / n; K.color(0x55c8ff, 0.08 + 0.8 * k * k); if (i) K.to(p[0], p[1], 0); else K.move(p[0], p[1], 0); } } K.end();
    if (info.tier !== 'far') this.screen.draw(dt, (c, W, H) => this.paint(c, W, H), info.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const b = this.num('beta'), alt = this.num('alt'), o = orbitClock(alt * 1000), s = H * 0.07; g.textBaseline = 'middle'; const put = (x: number, y: number, txt: string, c: string, k = 1, al: CanvasTextAlign = 'left', f: string = FONTS.sans): void => { g.font = `700 ${s * k}px ${f}`; g.textAlign = al; g.fillStyle = c; g.fillText(txt, x * W, y * H); };
    put(0.02, 0.1, t(L('Тележка и башня', 'Carriage and tower')), INK.text, 1.15); put(0.02, 0.27, `γ = ${gamma(b).toFixed(3)}`, INK.teal, 1.6, 'left', FONTS.mono); put(0.02, 0.43, t(L('на 12 тиков покоя', 'per 12 ticks at rest')), INK.text, 0.95); put(0.02, 0.54, t(L(`едущие: ${(12 / gamma(b)).toFixed(2)}`, `moving: ${(12 / gamma(b)).toFixed(2)}`)), INK.teal, 1.1); RADII.forEach((q, i) => put(0.02 + (i % 2) * 0.13, 0.67 + Math.floor(i / 2) * 0.12, `${q.toFixed(1)}R: ${(12 * clockRate(q, this.num('dense'))).toFixed(2)}`, INK.blue, 0.95)); put(0.02, 0.92, t(L('башня: чем ниже, тем медленнее', 'tower: the lower, the slower')), INK.text, 0.8);
    g.strokeStyle = INK.grid; g.beginPath(); g.moveTo(W * 0.31, H * 0.06); g.lineTo(W * 0.31, H * 0.94); g.stroke();
    const P = new Plot(g, { x: W * 0.375, y: H * 0.17, w: W * 0.33, h: H * 0.6 }, { min: 2, max: 4.65, ticks: 3, label: t(L('высота, км', 'altitude, km')), format: (v) => (Number.isInteger(v) ? `${10 ** v}` : '') }, { min: -40, max: 60, ticks: 5 }).frame(t(L('мкс за сутки', 'µs per day')), s * 0.95);
    P.line(2, (i) => [2 + i * 3, 0], INK.axis, 1.5, false); const f = (k: 'speed' | 'height' | 'total') => (x: number) => orbitClock(10 ** x * 1000)[k]; P.fn(f('speed'), INK.red, 2.5, 80); P.fn(f('height'), INK.blue, 2.5, 80); P.fn(f('total'), INK.amber, 4, 80); const x = Math.log10(alt); P.dot(x, o.speed, INK.red, 6); P.dot(x, o.height, INK.blue, 6); P.dot(x, o.total, INK.white, 9);
    const u = t(L('мкс', 'µs')), sg = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`, name = Math.abs(alt - 20184) < 900 ? 'GPS' : Math.abs(alt - 420) < 40 ? t(L('МКС', 'ISS')) : Math.abs(alt - 35786) < 900 ? t(L('Геостационар', 'Geostationary')) : t(L('Спутник', 'Satellite')); put(0.74, 0.1, `${name}, ${alt.toFixed(0)} ${t(L('км', 'km'))}`, INK.text, 1.1);
    [[L('скорость', 'speed'), o.speed, INK.red], [L('высота', 'height'), o.height, INK.blue], [L('вместе', 'together'), o.total, INK.amber]].forEach(([a, v, c]: any, i) => { put(0.74, 0.28 + i * 0.15, t(a), INK.text); put(0.98, 0.28 + i * 0.15, `${sg(v)} ${u}`, c, 1.15, 'right', FONTS.mono); }); put(0.74, 0.77, t(L('ошибка места за сутки', 'position error per day')), INK.text, 0.9); put(0.98, 0.9, `${((Math.abs(o.total) * 1e-6 * C) / 1000).toFixed(1)} ${t(L('км', 'km'))}`, INK.white, 1.4, 'right', FONTS.mono);
  }
}
