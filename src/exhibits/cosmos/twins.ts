import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { boost, tripAt, twinTrip, type TripPoint } from '../../science/relativity';
import { Lines, Sparks } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';

const { Fn, uniform, vec2, vec3, float, positionLocal, abs, fract, fwidth, smoothstep, max } = TSL;
/** Pane centre and half size, front of the glass. */
const CY = 1.5, HW = 0.98, HH = 0.9, Z = 0.012, AMBER = 0xffa63a, BLUE = 0x4fc3ff;

/** Space-time diagram on a glass pane: both world lines, yearly signals, simultaneity, a light cone and a Lorentz boost of it all. */
export class Twins extends Experiment {
  private trip = twinTrip(0.8, 4, 0.2); private now = 0; private hold = 0; private held = false; private lines!: Lines; private dots!: Sparks; private screen!: Screen; private candles: THREE.Mesh[] = []; private flames: THREE.Group[] = []; private ship!: THREE.Group; private event!: THREE.Group; private ev = { x: 2, t: 3.2 };
  private k = 0.17; private cx = 0; private ct = 5; private boostNow = 0; private scaleU = uniform(0.17); private centre = uniform(new THREE.Vector2()); private slant = uniform(0); private cone = uniform(1); private apex = uniform(new THREE.Vector2());
  constructor() {
    super({
      id: 'twins', wing: 'cosmos', title: L('Близнецы', 'The twins'), category: 'exact', size: { w: 2.6, d: 0.9, h: 2.6 }, console: { x: -1.62, z: 0.8, rot: 0.45 }, view: { x: 0, z: 1.9, look: 1.45 }, spot: 0.25, sound: { kind: 'tick', gain: 0.12, pitch: 0.9 },
      card: {
        summary: L('Один близнец остался дома, другой слетал к звезде и обратно. Встретившись, они разного возраста, и никакой ошибки здесь нет: это два пути разной длины между одними и теми же событиями.', 'One twin stayed at home, the other flew to a star and back. When they meet, their ages differ, and nothing is wrong: these are two paths of different length between the same two events.'),
        change: L('Тяните кораблик вдоль его линии: время послушается. Меняйте скорость, расстояние, долю разгона. «Взгляд из полёта» покажет ту же историю глазами пролетающего мимо.', 'Drag the little ship along its line: time obeys. Change the speed, the distance, the share of speeding up. “Seen in flight” shows the same story as a passer-by would draw it.'),
        observe: L('Вспышки раз в год: пока корабль улетает, они приходят редко, на обратном пути часто. Считают оба одинаково и сходятся в итоге. Линия «сейчас» путешественника на развороте перескакивает через годы на Земле.', 'Flashes once a year: while the ship recedes they arrive rarely, on the way back often. Both twins count the same and agree in the end. At the turn the traveller’s line of “now” sweeps over years on the Earth.'),
        math: L('Возраст: τ = ∫ √(1 − v²/c²) dt\nБез разгона: τ = T·√(1 − β²)\n  β = 0,8: 10 лет дома, 6 в пути\nИнтервал: s² = (cΔt)² − Δx²\n  одинаков для всех\nВзгляд из полёта:\n  t′ = γ(t − βx),  x′ = γ(x − βt)', 'Age: τ = ∫ √(1 − v²/c²) dt\nInstant turns: τ = T·√(1 − β²)\n  β = 0.8: 10 years at home, 6 on board\nInterval: s² = (cΔt)² − Δx²\n  the same for everyone\nSeen in flight:\n  t′ = γ(t − βx),  x′ = γ(x − βt)'),
        limits: L('Одно направление пространства. Линия «сейчас» зависит от соглашения о том, как сверять далёкие часы: увидеть её нельзя, увидеть можно только вспышки.', 'One direction of space. The line of “now” depends on a convention for setting distant clocks: nobody can see it, only the flashes can be seen.'),
      },
      params: {
        beta: { type: 'number', label: L('Скорость', 'Speed'), min: 0.1, max: 0.97, default: 0.8, unit: 'c', digits: 2 },
        dist: { type: 'number', label: L('До звезды', 'Distance'), min: 1, max: 12, default: 4, unit: L('св. лет', 'ly'), digits: 1 },
        ease: { type: 'number', label: L('Доля разгона', 'Boost share'), min: 0, max: 1, default: 0.15, digits: 2 },
        frame: { type: 'number', label: L('Из полёта', 'Seen in flight'), min: -0.9, max: 0.9, default: 0, unit: 'c', digits: 2 },
        signals: { type: 'enum', label: L('Вспышки', 'Flashes'), default: 'both', options: [{ value: 'both', label: L('Обе', 'Both') }, { value: 'home', label: L('С Земли', 'From Earth') }, { value: 'ship', label: L('С корабля', 'From ship') }, { value: 'none', label: L('Нет', 'None') }] },
        now: { type: 'bool', label: L('Линия сейчас', 'Line of now'), default: true },
        cone: { type: 'bool', label: L('Световой конус', 'Light cone'), default: false },
        go: { type: 'action', label: L('В путь', 'Depart') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.block('marbleBlack', 2.5, 0.12, 0.62, [0, 0, 0], { bevel: 0.015 }); k.block('brass', 2.44, 0.012, 0.56, [0, 0.12, 0], { bevel: 0.003 }); k.block('walnutGloss', 2.36, 0.3, 0.4, [0, 0.132, -0.02], { bevel: 0.012 }); k.block('brassDark', 2.38, 0.014, 0.42, [0, 0.432, -0.02], { bevel: 0.003 });
    for (const s of [-1, 1]) { k.lathe('brass', [[0.05, 0], [0.052, 0.01], [0.034, 0.03], [0.026, 0.06], [0.026, 2.02], [0.036, 2.04], [0.036, 2.06], [0.02, 2.08], [0.03, 2.1], [0.024, 2.13], [0, 2.14]], [s * (HW + 0.075), 0.44, 0], { seg: 28 }); for (const y of [CY - HH - 0.02, CY, CY + HH + 0.02]) { k.cyl('brassDark', 0.034, 0.05, [s * (HW + 0.075), y, 0], { seg: 24 }); k.box('brassDark', 0.07, 0.03, 0.03, [s * (HW + 0.03), y, 0], { bevel: 0.004 }); } }
    for (const y of [CY - HH - 0.02, CY + HH + 0.02]) k.box('brass', 2 * HW + 0.1, 0.03, 0.034, [0, y, 0], { bevel: 0.006 }); for (const s of [-1, 1]) k.box('brass', 0.024, 2 * HH + 0.05, 0.034, [s * (HW + 0.012), CY, 0], { bevel: 0.005 });
    k.label(L('ВРЕМЯ', 'TIME'), [-HW + 0.06, CY + HH - 0.08, Z + 0.002], 0.032, { font: 'serif', r: [0, 0, Math.PI / 2] }); k.label(L('ПРОСТРАНСТВО', 'SPACE'), [HW - 0.15, CY - HH + 0.035, Z + 0.002], 0.032, { font: 'serif' }); k.collider('box', [0, 1.25, 0], [2.5, 2.5, 0.62]); this.contact(0, 0, 2.6, 0.8);
    const W = 0.98, H = 0.24; screenCase(k, W, H, [0, 0.335, 0.235], [-0.42, 0, 0], { mat: 'brassDark' });
    for (const s of [-1, 1]) { const x = s * 0.82; k.lathe('brass', [[0.07, 0], [0.075, 0.008], [0.06, 0.016], [0.03, 0.024], [0.034, 0.05], [0.028, 0.05]], [x, 0.446, 0.12], { seg: 32 }); k.box('ivory', 0.012, 0.36, 0.004, [x + 0.07, 0.66, 0.1], { bevel: 0.001 }); for (let i = 0; i <= 10; i++) k.box('black', i % 5 ? 0.005 : 0.01, 0.0012, 0.0005, [x + 0.069, 0.495 + i * 0.0335, 0.1023], { bevel: 0 }); k.label(s < 0 ? L('НА ЗЕМЛЕ', 'ON EARTH') : L('В ПУТИ', 'ON BOARD'), [x, 0.4, 0.1805], 0.024, { font: 'serif', weight: 600 }); }
    this.addKit(k); this.screen = new Screen(W, H, 1200, 10); this.screen.mesh.position.set(0, 0.335, 0.235); this.screen.mesh.rotation.x = -0.42; this.add(this.screen.mesh);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1, 28).translate(0, 0.5, 0), this.ctx.lib.solid(s < 0 ? 0xf2d9a8 : 0xa9cfe8, 0.55)); c.position.set(s * 0.82, 0.494, 0.12); c.castShadow = true; this.add(c); this.candles.push(c); const f = this.kit(); f.lathe(this.ctx.lib.glow(0xffb04a, 2.2), [[0, 0], [0.006, 0.006], [0.0075, 0.013], [0.0035, 0.028], [0, 0.04]], [0, 0.008, 0], { seg: 16 }); f.cyl('black', 0.0012, 0.012, [0, 0.005, 0]); const g = f.build('flame'); g.position.copy(c.position); this.root.add(g); this.flames.push(g); }
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x03060c, roughness: 0.35, transparent: true, specularIntensity: 0 }); m.userData.noRoomEnv = true; m.opacity = 0.93;
    m.emissiveNode = Fn(() => {
      const p = positionLocal.xy.div(this.scaleU).add(this.centre).toVar(), b = this.slant, g = float(1).div(float(1).sub(b.mul(b)).sqrt()), q = vec2(g.mul(p.x.add(b.mul(p.y))), g.mul(p.y.add(b.mul(p.x)))).toVar(); // coordinates of the Earth frame
      const gr = (c: N, k1: number) => { const w = fwidth(c).max(1e-5), l = smoothstep(w.mul(1.4), w.mul(0.3), abs(fract(c.add(0.5)).sub(0.5))).mul(smoothstep(0.5, 0.2, w)); return max(l.x, l.y).mul(k1); }, e = p.sub(this.apex), fut = smoothstep(0, 0.02, e.y.sub(abs(e.x))), past = smoothstep(0, 0.02, e.y.negate().sub(abs(e.x))), ew = fwidth(e.x).mul(1.5), rim = smoothstep(ew.mul(1.2), ew.mul(0.3), abs(abs(e.y).sub(abs(e.x))));
      return vec3(0.003, 0.008, 0.02).add(vec3(0.16, 0.36, 0.5).mul(gr(q, 0.08))).add(vec3(0.7, 0.36, 0.08).mul(fut).mul(0.055).add(vec3(0.1, 0.3, 0.75).mul(past).mul(0.08)).add(vec3(1, 0.8, 0.4).mul(rim).mul(0.5)).mul(this.cone)).mul(GLOW);
    })(); const pane = new THREE.Mesh(new THREE.PlaneGeometry(2 * HW, 2 * HH), m); pane.position.set(0, CY, 0); pane.renderOrder = 1; this.add(pane);
    this.lines = new Lines(2600, { width: 0.0052 }); this.lines.mesh.position.y = CY; this.add(this.lines.mesh); this.dots = new Sparks(90); this.dots.mesh.position.y = CY; this.add(this.dots.mesh);
    const s = this.kit(); s.lathe('enamelRed', [[0, -0.03], [0.011, -0.024], [0.014, -0.006], [0.011, 0.014], [0, 0.036]], [0, 0, 0], { seg: 24 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; s.box('brass', 0.016, 0.018, 0.003, [Math.cos(a) * 0.016, -0.022, Math.sin(a) * 0.016], { r: [0, -a, 0], bevel: 0.0006 }); } this.ship = s.build('ship'); this.ship.position.z = 0.04; this.root.add(this.ship);
    this.handle(this.ship, 'xy', 0.075, L('вести корабль вдоль линии', 'lead the ship along its line'), (v) => { let best = 1e9, at = 0; for (let i = 0; i <= 300; i++) { const q = tripAt(this.trip.pts, 't', (this.trip.T * i) / 300), [x, y] = this.map(q.x, q.t), d = (x - v.x) ** 2 + (y + CY - v.y) ** 2; if (d < best) { best = d; at = q.t; } } this.now = at; }, { onPress: () => { this.held = true; }, onRelease: () => { this.held = false; this.hold = 0; } });
    const e = this.kit(); e.sphere('brass', 0.014, [0, 0, 0], 20); e.torus('brass', 0.024, 0.003, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 32 }); this.event = e.build('event'); this.event.position.z = 0.03; this.root.add(this.event);
    this.handle(this.event, 'xy', 0.07, L('передвинуть событие', 'move the event'), (v) => { const x = THREE.MathUtils.clamp(v.x, -HW * 0.95, HW * 0.95) / this.k + this.cx, y = THREE.MathUtils.clamp(v.y - CY, -HH * 0.95, HH * 0.95) / this.k + this.ct, [X, T] = boost(x, y, -this.boostNow); this.ev = { x: X, t: T }; });
    this.defer(() => { this.lines.dispose(); this.dots.dispose(); this.screen.dispose(); }); this.glow(0xffb060, 0.9, 1.6, [0, 0.95, 0.5]); this.plan(); this.fit(1);
  }
  private plan(): void { const f = this.trip.T ? this.now / this.trip.T : 0; this.trip = twinTrip(this.num('beta'), this.num('dist'), this.num('ease'), 600); this.now = f * this.trip.T; this.hold = 0; }
  /** Event of the Earth frame to pane coordinates. */
  private map(x: number, y: number): [number, number] { const [X, T] = boost(x, y, this.boostNow); return [(X - this.cx) * this.k, (T - this.ct) * this.k]; }
  private fit(k: number): void {
    this.boostNow += (this.num('frame') - this.boostNow) * k; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of [[0, 0], [0, this.trip.T], [this.num('dist'), this.trip.T / 2]]) { const [X, T] = boost(x, y, this.boostNow); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, T); y1 = Math.max(y1, T); }
    const s = Math.min((2 * HH * 0.88) / (y1 - y0), (2 * HW * 0.72) / Math.max(0.5, x1 - x0)); this.k += (s - this.k) * k; this.cx += ((x0 + x1) / 2 - this.cx) * k; this.ct += ((y0 + y1) / 2 - this.ct) * k; this.scaleU.value = this.k; (this.centre.value as THREE.Vector2).set(this.cx, this.ct); this.slant.value = this.boostNow;
  }
  protected onParam(k: string): void { if (k === 'beta' || k === 'dist' || k === 'ease') this.plan(); }
  protected onAction(): void { this.now = 0; this.hold = 0; }
  protected onReset(): void { this.now = 0; this.ev = { x: 2, t: 3.2 }; this.plan(); }
  protected getState(): unknown { return { n: +this.now.toFixed(4), e: [this.ev.x, this.ev.t] }; }
  protected setState(v: any): void { this.plan(); if (Number.isFinite(v?.n)) this.now = THREE.MathUtils.clamp(v.n, 0, this.trip.T); if (Array.isArray(v?.e) && v.e.length === 2 && v.e.every(Number.isFinite)) this.ev = { x: v.e[0], t: v.e[1] }; }
  protected tick(dt: number): void { if (this.held) return; if (this.now < this.trip.T) this.now = Math.min(this.trip.T, this.now + (dt * this.trip.T) / 18); else if ((this.hold += dt) > 4) { this.now = 0; this.hold = 0; } }
  /** Draws a light ray from one event to another, clipped to the pane, only as far as the light has come. */
  private seg(a: [number, number], b: [number, number], col: number, k: number): void { const X = HW - 0.012, Y = HH - 0.012; let u0 = 0, u1 = 1; const d = [b[0] - a[0], b[1] - a[1]]; for (const [p, q] of [[-d[0], a[0] + X], [d[0], X - a[0]], [-d[1], a[1] + Y], [d[1], Y - a[1]]]) { if (Math.abs(p) < 1e-12) { if (q < 0) return; continue; } const r = q / p; if (p < 0) u0 = Math.max(u0, r); else u1 = Math.min(u1, r); } if (u0 >= u1) return; this.lines.color(col, k); this.lines.move(a[0] + d[0] * u0, a[1] + d[1] * u0, Z); this.lines.to(a[0] + d[0] * u1, a[1] + d[1] * u1, Z); }
  protected frame(dt: number, info: FrameInfo): void {
    this.fit(1 - Math.exp(-6 * dt)); if (info.tier === 'far') return; const { pts, T, tau } = this.trip, p = tripAt(pts, 't', this.now), K = this.lines.begin(), M = (x: number, y: number) => this.map(x, y), sig = this.params.str('signals'), n: TripPoint[] = pts; let d = 0; const amber = new THREE.Color(AMBER), blue = new THREE.Color(BLUE), white = new THREE.Color(0xffffff), dot = (q: [number, number], r: number, c: THREE.Color, k: number) => { if (d < 90 && Math.abs(q[0]) < HW - 0.01 && Math.abs(q[1]) < HH - 0.01) { this.dots.set(d, q[0], q[1], Z + 0.006, r); this.dots.color(d++, c, k); } };
    for (let i = 0; i < n.length - 1; i += 3) { const a = n[i], b = n[Math.min(n.length - 1, i + 3)], on = a.t <= this.now; this.seg(M(a.x, a.t), M(b.x, b.t), BLUE, on ? 1.1 : 0.3); } for (let i = 0; i < 40; i++) { const a = (T * i) / 40, b = (T * (i + 1)) / 40; this.seg(M(0, a), M(0, b), AMBER, a <= this.now ? 1.1 : 0.3); } const star = this.num('dist'); this.seg(M(star, -T), M(star, 2 * T), 0xb8c4d8, 0.12);
    const step = T > 34 ? 5 : T > 17 ? 2 : 1; // flashes every year, or every second or fifth one on long trips
    for (let y = 0; y <= T + 1e-6; y += step) { const q = M(0, y); dot(q, 0.012, amber, y <= this.now ? 2.2 : 0.5); if ((sig === 'both' || sig === 'home') && y > 0 && y < T) { let a = y, b = T; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (m - tripAt(n, 't', m).x < y) a = m; else b = m; } const e = Math.min(this.now, a); if (this.now > y) this.seg(q, M(e - y, e), AMBER, 0.55); if (this.now > y && this.now < a) dot(M(e - y, e), 0.013, amber, 3); } }
    for (let y = 0; y <= tau + 1e-6; y += step) { const s = tripAt(n, 'tau', y), q = M(s.x, s.t), on = s.t <= this.now; dot(q, 0.012, blue, on ? 2.2 : 0.5); if ((sig === 'both' || sig === 'ship') && y > 0 && y < tau && on) { const a = Math.min(this.now, s.t + s.x), x = s.x - (a - s.t); this.seg(q, M(x, a), BLUE, 0.55); if (a < s.t + s.x) dot(M(x, a), 0.013, blue, 3); } }
    const earthNow = p.t - p.v * p.x; if (this.params.bool('now')) { const L1 = T * 2, g = M(p.x - L1, p.t - p.v * L1), h = M(p.x + L1, p.t + p.v * L1); this.seg(g, h, 0xe8f0ff, 0.5); dot(M(0, earthNow), 0.015, white, 2.5); } K.end(); const c = this.params.bool('cone'); this.cone.value = c ? 1 : 0; this.event.visible = c;
    const [ex, ey] = M(this.ev.x, this.ev.t); this.event.position.x = THREE.MathUtils.clamp(ex, -HW, HW); this.event.position.y = CY + THREE.MathUtils.clamp(ey, -HH, HH); { const [X, Y] = boost(this.ev.x, this.ev.t, this.boostNow); (this.apex.value as THREE.Vector2).set(X, Y); }
    const [sx, sy] = M(p.x, p.t); this.ship.position.x = sx; this.ship.position.y = CY + sy; dot(M(0, this.now), 0.02, amber, 2); this.dots.count = d; this.dots.flush(); const q = tripAt(n, 't', this.now + T * 0.002), [a1, b1] = M(q.x + (this.now >= T ? p.v * T * 0.002 : 0), q.t + (this.now >= T ? T * 0.002 : 0)); this.ship.rotation.z = Math.atan2(b1 - sy, a1 - sx) - Math.PI / 2;
    const left = [1 - this.now / T, 1 - p.tau / T]; for (let i = 0; i < 2; i++) { const l = 0.02 + 0.335 * left[i]; this.candles[i].scale.y = l; const f = this.flames[i]; f.position.y = this.candles[i].position.y + l; const w = 1 + 0.09 * Math.sin(this.time * 13 + i * 2) + 0.06 * Math.sin(this.time * 29 + i); f.scale.set(1, w, 1); } this.screen.draw(dt, (g, W, H) => this.paint(g, W, H, p, earthNow), info.distance < 5.5);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number, p: TripPoint, earthNow: number): void {
    const { T, tau, accel, pts } = this.trip, s = H * 0.1, put = (x: number, y: number, a: string, c: string, k = 1, al: CanvasTextAlign = 'left', f: string = FONTS.sans) => { g.font = `700 ${s * k}px ${f}`; g.textAlign = al; g.fillStyle = c; g.fillText(a, x * W, y * H); }; g.textBaseline = 'middle'; const num = (v: number) => t(L(v.toFixed(2).replace('.', ','), v.toFixed(2)));
    put(0.02, 0.14, t(L('прошло лет', 'years gone by')), INK.text, 0.95); put(0.02, 0.36, num(this.now), INK.amber, 2.1, 'left', FONTS.mono); put(0.2, 0.36, num(p.tau), INK.blue, 2.1, 'left', FONTS.mono); put(0.02, 0.58, t(L(`в конце: ${num(T)} и ${num(tau)}`, `at the end: ${num(T)} and ${num(tau)}`)), INK.text, 0.95); put(0.02, 0.74, t(L(`«сейчас» на Земле: ${num(Math.max(0, Math.min(T, earthNow)))}`, `“now” on Earth: ${num(Math.max(0, Math.min(T, earthNow)))}`)), INK.white, 0.95); put(0.02, 0.9, t(L(`перегрузка: ${accel > 99 ? 'мгновенный удар' : `${(accel * 0.9687).toFixed(1).replace('.', ',')} g`}`, `thrust: ${accel > 99 ? 'an instant kick' : `${(accel * 0.9687).toFixed(1)} g`}`)), INK.text, 0.95);
    const P = new Plot(g, { x: W * 0.5, y: H * 0.2, w: W * 0.47, h: H * 0.58 }, { min: 0, max: tau, ticks: 5, label: t(L('возраст путешественника', 'age of the traveller')) }, { min: -1, max: 1, ticks: 4 }).frame(t(L('скорость, доли c', 'speed, parts of c')), H * 0.085); P.line(pts.length, (i) => [pts[i].tau, pts[i].v], INK.blue, 3); P.dot(p.tau, p.v, INK.white, 7);
  }
}
