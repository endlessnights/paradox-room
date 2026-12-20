import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { koch, kochShare, polygon, similarityDimension, walk, type V2 } from '../../science/selfSimilar';
import { big } from './common';

const R = 0.76, CY = 1.78, HEX = 1.06, WIDE = 0.72, DEEP = 1e-11, FULL = 8;

/** A round ice window in a hexagonal frame where the snowflake grows and its shore is measured with dividers. */
export class KochWindow extends Experiment {
  private ice!: Screen; private chart!: Screen; private view = { x: 0, y: 0, r: WIDE }; private grown = 0; private pull = { f: 0, u: 0, v: 0 }; private down = { u: 0, v: 0 }; private key = ''; private coast: V2[] = []; private steps: V2[] = []; private data: [number, number][] = []; private shape = ''; private ruler = 0; private sparkle = 0; private pieces = 0; private warn = 0; private flakes = Array.from({ length: 90 }, (_, i) => [((i * 0.6180339) % 1) * 2 - 1, ((i * 0.7548776) % 1) * 2 - 1, 0.3 + ((i * 0.5698402) % 1)]);

  constructor() {
    super({
      id: 'koch', wing: 'fractals', title: L('Снежинка Коха', 'The Koch snowflake'), category: 'exact', size: { w: 2.2, d: 0.8, h: 2.8 }, console: { x: 1.4, z: 1.15, rot: -0.45 }, view: { x: -0.05, z: 2.05, look: 1.62 }, spot: 0.35, sound: { kind: 'crystal', gain: 0.25, pitch: 1.4 },
      card: {
        summary: L('Берег бесконечной длины вокруг острова, который помещается в окне. На каждой стороне вырастает зубец, на каждом зубце ещё четыре стороны, и так без конца.', 'A shore of infinite length around an island that fits into a window. A tooth grows on every side, every tooth brings four new sides, and so on without end.'),
        change: L('Растите снежинку, меняйте угол зубца, число сторон и направление. Колесо над окном приближает, рукой узор двигается. Уменьшайте раствор циркуля и смотрите на график.', 'Grow the snowflake, change the angle of the teeth, the number of sides and the direction. The wheel above the window zooms, your hand moves the pattern. Close the dividers and watch the chart.'),
        observe: L('Чем мельче шаг циркуля, тем длиннее берег: у настоящей Норвегии так же. Точки на графике ложатся на прямую, её наклон выдаёт дробную размерность. Площадь при этом почти не растёт.', 'The smaller the step of the dividers, the longer the shore: real Norway behaves the same way. The points of the chart lie on a straight line whose slope gives away the fractional dimension. The area hardly grows.'),
        math: L('длина: (4/3)ⁿ, растёт без предела\nплощадь: не больше 8/5 начальной\nL(r) ~ r^(1−D),  D = ln 4 / ln 3\nD ≈ 1.262 при угле 60°\nХельге фон Кох, 1904', 'length: (4/3)ⁿ, grows without limit\narea: never above 8/5 of the first\nL(r) ~ r^(1−D),  D = ln 4 / ln 3\nD ≈ 1.262 for an angle of 60°\nHelge von Koch, 1904'),
        limits: L('На уровне 8 зубцы дорисовываются, пока не станут мельче пикселя, и так до увеличения 10¹¹: дальше 64-битные числа не различают соседние точки. Циркуль шагает по кривой с шестью уровнями, поэтому самые короткие шаги немного занижают длину. У берегов в природе фрактальность тоже кончается, на камнях и песчинках.', 'At level 8 teeth are drawn until they are smaller than a pixel, up to a magnification of 10¹¹: beyond it 64-bit numbers cannot tell neighbouring points apart. The dividers walk over a curve with six levels, so the shortest steps underestimate the length a little. Shores in nature stop being fractal too, at stones and grains of sand.'),
      },
      params: {
        depth: { type: 'number', label: L('Уровни', 'Levels'), min: 0, max: FULL, default: 5, step: 1, digits: 0 },
        angle: { type: 'number', label: L('Угол зубца', 'Tooth angle'), min: 5, max: 85, default: 60, unit: '°', digits: 0 },
        sides: { type: 'number', label: L('Сторон', 'Sides'), min: 3, max: 8, default: 3, step: 1, digits: 0 },
        way: { type: 'enum', label: L('Зубцы', 'Teeth'), default: 'out', options: [{ value: 'out', label: L('наружу', 'outwards') }, { value: 'in', label: L('внутрь', 'inwards') }, { value: 'coast', label: L('как берег', 'as a coast') }] },
        ruler: { type: 'number', label: L('Циркуль', 'Dividers'), min: 0.01, max: 0.6, default: 0.14, log: true, digits: 3 },
        grow: { type: 'action', label: L('Вырастить', 'Grow') },
        whole: { type: 'action', label: L('Всё целиком', 'The whole') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), hex = (r: number): [number, number][] => Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2 + Math.PI / 6) * r, Math.sin((i / 6) * Math.PI * 2 + Math.PI / 6) * r]), ring = (r: number) => { const h: [number, number][] = []; for (let i = 0; i < 90; i++) h.push([Math.cos((i / 90) * Math.PI * 2) * r, Math.sin((i / 90) * Math.PI * 2) * r]); return h; };
    k.extrude('walnut', hex(HEX), 0.05, [0, CY, -0.25], { bevel: 0.008, holes: [ring(R + 0.01)] }); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6, b = a + Math.PI / 3, p = (q: number, r: number, z: number): [number, number, number] => [Math.cos(q) * r, CY + Math.sin(q) * r, z]; k.rod('brass', p(a, HEX - 0.035, -0.196), p(b, HEX - 0.035, -0.196), 0.006, 10);
      // a small crystal in every corner
      const c = (r: number, d: number): [number, number, number] => [Math.cos(a) * (HEX - 0.13) + Math.cos(d) * r, CY + Math.sin(a) * (HEX - 0.13) + Math.sin(d) * r, -0.192]; for (let j = 0; j < 6; j++) { const d = (j / 6) * Math.PI * 2 + a; k.rod('steel', c(0, d), c(0.062, d), 0.0035, 8); for (const s of [-1, 1]) { const m = c(0.034, d); k.rod('steel', m, [m[0] + Math.cos(d + s * 1.05) * 0.021, m[1] + Math.sin(d + s * 1.05) * 0.021, m[2]], 0.0025, 6); } } k.sphere('brass', 0.008, c(0, 0), 12); }
    k.lathe('steelDark', [[R - 0.005, -0.06], [R + 0.05, -0.06], [R + 0.056, -0.01], [R + 0.045, 0.012], [R + 0.02, 0.016], [R - 0.005, 0.0]], [0, CY, -0.18], { r: [Math.PI / 2, 0, 0], seg: 160 }); k.torus('brass', R + 0.004, 0.005, [0, CY, -0.172], { r: [Math.PI / 2, 0, 0], seg: 160, sides: 8 }); for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; k.screw([Math.cos(a) * (R + 0.034), CY + Math.sin(a) * (R + 0.034), -0.166], [Math.PI / 2, 0, 0], 0.007, 'brass'); }
    // narrow console table with the chart and a pair of dividers
    k.cabinet(1.5, 0.6, 0.36, [0, 0, -0.04], { body: 'walnut', top: 'marbleWhite', trim: 'brass' }); this.contact(0, -0.04, 1.6, 0.46);
    const c = k.at(-0.2, 0.725, 0.0, -0.55); screenCase(c, 0.66, 0.2, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.chart = new Screen(0.66, 0.2, 1500, 8); this.chart.mesh.position.set(-0.2, 0.725, 0); this.chart.mesh.rotation.x = -0.55;
    const d = k.at(0.45, 0.652, 0.03, 0, 0.35, 0); for (const s of [-1, 1]) { d.rod('brass', [0, 0.006, -0.1], [s * 0.05, 0.005, 0.03], 0.0045, 10); d.rod('steel', [s * 0.05, 0.005, 0.03], [s * 0.074, 0.003, 0.095], 0.0025, 8); } d.cyl('brass', 0.014, 0.012, [0, 0.006, -0.1], { seg: 24, bevel: 0.002 }); d.knob('brassDark', 0.007, 0.02, [0, 0.008, -0.12], [-Math.PI / 2, 0, 0]); this.addKit(k);
    this.ice = new Screen(2 * R, 2 * R, 720, 30); for (const s of [this.ice, this.chart]) { s.mesh.material.clearcoat = 0; s.mesh.material.specularIntensity = 0; this.add(s.mesh); } this.ice.mesh.geometry.dispose(); this.ice.mesh.geometry = new THREE.CircleGeometry(R, 120) as unknown as THREE.PlaneGeometry; this.ice.mesh.position.set(0, CY, -0.186);
    const uv = TSL.uv(), q = uv.sub(0.5).mul(2), frost = TSL.mx_fractal_noise_float(q.mul(6), 4).mul(0.5).add(0.5), rim = TSL.smoothstep(0.84, 1.1, TSL.length(q).add(frost.mul(0.16))); this.ice.mesh.material.emissiveNode = TSL.texture(this.ice.texture).rgb.mul(rim.oneMinus()).add(TSL.vec3(0.3, 0.46, 0.62).mul(rim).mul(frost.mul(0.5).add(0.3))).mul(GLOW);
    const hit = (ray: THREE.Ray): [number, number] | null => { const o = this.ice.mesh, g = o.worldToLocal(ray.origin.clone()), e = o.worldToLocal(ray.origin.clone().add(ray.direction)).sub(g); if (e.z > -1e-6) return null; g.addScaledVector(e, -g.z / e.z); return [g.x / R, g.y / R]; };
    this.touch({ object: this.ice.mesh, box: new THREE.Box3(new THREE.Vector3(-R, -R, -0.02), new THREE.Vector3(R, R, 0.02)), cursor: 'grab', hint: L('Колесо: ближе. Тянуть: двигать', 'Wheel: zoom. Drag: move'), reach: 5,
      onPress: (i) => { const h = hit(i.ray); if (h) this.down = { u: h[0], v: h[1] }; }, onDrag: (i) => { const h = hit(i.ray); if (!h) return; this.view.x -= (h[0] - this.down.u) * this.view.r; this.view.y -= (h[1] - this.down.v) * this.view.r; this.down = { u: h[0], v: h[1] }; this.hold(); },
      onWheel: (s, f) => { const h = hit(this.ctx.interaction.ray) ?? [0, 0]; this.pull = { f: this.pull.f + s * (f ? 0.08 : 0.3), u: h[0], v: h[1] }; } });
    this.grown = this.num('depth'); this.measure();
  }
  private hold(): void { const v = this.view; v.x = THREE.MathUtils.clamp(v.x, -0.9, 0.9); v.y = THREE.MathUtils.clamp(v.y, -0.9, 0.9); }
  private get side(): number { const w = this.params.str('way'); return w === 'out' ? 1 : w === 'in' ? -1 : 0; }
  /** All shapes are scaled to the same circle. */
  private ring(): V2[] { const n = this.num('sides'), p = polygon(n), r = Math.hypot(...p[0]), s = (this.side > 0 ? 0.56 : 0.68) / r; return p.map(([x, y]) => [x * s, y * s]); }
  private measure(): void {
    const key = `${this.num('angle')},${this.num('sides')},${this.params.str('way')}`, ring = this.ring(); if (key !== this.shape) {
      this.shape = key; this.coast = []; koch(ring, { angle: (this.num('angle') * Math.PI) / 180, depth: this.num('sides') > 5 ? 5 : 6, side: this.side, seed: 7 }, (ax, ay, bx, by) => { if (!this.coast.length) this.coast.push([ax, ay]); this.coast.push([bx, by]); });
      this.data = []; for (let r = 0.6; r > 0.0099; r /= 1.5) { const w = walk(this.coast, r, 20000); if (w.length > 1) this.data.push([r, this.total(w, r)]); }
    }
    this.ruler = this.num('ruler'); this.steps = walk(this.coast, this.ruler, 3000);
  }
  /** Length found with the dividers; the last short step counts with its true length. */
  private total(w: V2[], r: number): number { const e = w[w.length - 1], o = this.coast[this.coast.length - 1]; return (w.length - 1) * r + Math.hypot(e[0] - o[0], e[1] - o[1]); }
  protected onParam(k: string, _v: ParamValue): void { if (k !== 'depth') this.measure(); this.key = ''; }
  protected onAction(k: string): void { if (k === 'grow') this.grown = 0; else this.view = { x: 0, y: 0, r: WIDE }; }
  protected onReset(): void { this.view = { x: 0, y: 0, r: WIDE }; this.pull.f = 0; this.grown = this.num('depth'); this.measure(); this.key = ''; }
  protected getState(): unknown { return { v: [this.view.x, this.view.y, this.view.r] }; }
  protected setState(s: any): void { if (Array.isArray(s?.v) && s.v.length === 3 && s.v.every(Number.isFinite)) { this.view = { x: s.v[0], y: s.v[1], r: THREE.MathUtils.clamp(s.v[2], DEEP, WIDE) }; this.hold(); this.grown = this.num('depth'); } }
  protected tick(dt: number): void { const d = this.num('depth') - this.grown; if (d) { this.grown += THREE.MathUtils.clamp(d, -dt * 2.2, dt * (this.grown > 5 ? 1.6 : 0.75)); if (Math.abs(this.num('depth') - this.grown) < 1e-4) this.grown = this.num('depth'); } this.sparkle += dt; }
  protected frame(dt: number, info: FrameInfo): void {
    const v = this.view; this.warn -= dt; if (Math.abs(this.pull.f) > 1e-3) { const s = this.pull.f * Math.min(1, dt * 8), r = THREE.MathUtils.clamp(v.r * Math.exp(-s), DEEP, WIDE); this.pull.f -= s; if (r === v.r) { this.pull.f = 0; if (r === DEEP) this.warn = 2.5; } v.x += this.pull.u * (v.r - r); v.y += this.pull.v * (v.r - r); v.r = r; this.hold(); }
    const key = `${v.x},${v.y},${v.r},${this.grown},${this.ruler},${this.shape}`; if (key !== this.key) { if (info.distance < 45 && this.ice.draw(dt, (g, W) => this.paint(g, W))) this.key = key; }
    const a = (this.num('angle') * Math.PI) / 180, D = similarityDimension(4, kochShare(a)), n = Math.min(this.grown, FULL), len = (4 * kochShare(a)) ** n; this.chart.draw(dt, (g, W, H) => {
      const f = H / 100, p = new Plot(g, { x: W * 0.52, y: 10 * f, w: W * 0.45, h: 74 * f }, { min: 0.008, max: 0.7, log: true }, { min: 1.5, max: Math.max(12, ...this.data.map((q) => q[1])) * 1.3, log: true }).frame('', 9 * f); const b = this.data; p.line(b.length, (i) => b[i], INK.teal, 2 * f); for (const q of b) p.dot(q[0], q[1], INK.teal, 2.2 * f); const now = this.total(this.steps, this.ruler); p.dot(this.ruler, now, INK.amber, 4 * f);
      g.font = `500 ${9.5 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.textBaseline = 'middle'; g.textAlign = 'right'; g.fillText(t(L('шаг циркуля', 'step of the dividers')), W * 0.97, 92 * f); g.textAlign = 'left'; g.fillText(t(L('длина', 'length')), W * 0.535, 18 * f);
      const row = (y: number, n1: string, v1: string, c: string) => { g.textAlign = 'left'; g.font = `500 ${12.5 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(n1, 10 * f, y * f); g.textAlign = 'right'; g.font = `700 ${14.5 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = c; g.fillText(v1, W * 0.485, y * f); };
      row(14, t(L('длина берега', 'length of the shore')), this.grown >= FULL ? '∞' : `× ${len.toFixed(2)}`, INK.amber); row(33, t(L('циркуль намерил', 'dividers found')), now.toFixed(2), INK.amber); row(52, t(L('размерность', 'dimension')), D.toFixed(3), INK.teal); row(71, t(L('увеличение', 'magnification')), `× ${big(WIDE / v.r, 1)}`, this.warn > 0 ? INK.red : INK.text); row(90, t(this.warn > 0 ? L('дальше кончаются цифры', 'out of digits beyond this') : L('отрезков на виду', 'pieces in view')), this.warn > 0 ? '' : big(this.pieces), this.warn > 0 ? INK.red : INK.text);
    }, info.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, W: number): void {
    const v = this.view, u = W / 2 / v.r, X = (x: number) => W / 2 + (x - v.x) * u, Y = (y: number) => W / 2 - (y - v.y) * u, a = (this.num('angle') * Math.PI) / 180, ring = this.ring(), whole = this.grown >= FULL, top = whole ? 70 : this.grown, win = { x: v.x, y: v.y, w: v.r * 1.02, h: v.r * 1.02 };
    const bg = g.createRadialGradient(W / 2, W * 0.45, W * 0.05, W / 2, W / 2, W * 0.6); bg.addColorStop(0, '#0d2440'); bg.addColorStop(1, '#030a16'); g.fillStyle = bg; g.fillRect(0, 0, W, W); g.fillStyle = '#9fc4e6'; for (const [x, y, s] of this.flakes) { g.globalAlpha = 0.1 + 0.16 * (s % 0.5); g.beginPath(); g.arc(W / 2 + (x * W) / 2, W / 2 + (y * W) / 2, s * 2.1, 0, 7); g.fill(); } g.globalAlpha = 1;
    const trace = (d: number) => { let first = true, n = 0; g.beginPath(); koch(ring, { angle: a, depth: d, side: this.side, seed: 7, min: 1.6 / u, win, limit: 60000 }, (ax, ay, bx, by, l) => { if (first) { g.moveTo(X(ax), Y(ay)); first = false; } g.lineTo(X(bx), Y(by)); if (l >= 0) n++; }); g.closePath(); return n; };
    // generations that are still visible at this zoom, each in its own shade of ice
    const lv = Math.max(0, Math.floor(Math.log(WIDE / v.r) / Math.log(1 / kochShare(a))) - 1), list: number[] = []; for (let i = lv; i < lv + 5 && i < top; i++) list.push(i); list.push(top); const order = this.side > 0 ? [...list].reverse() : list, tone = (i: number) => { const f = list.indexOf(i) / Math.max(1, list.length - 1), c = this.side > 0 ? f : 1 - f; // deep violet heart, then sea blue, then pale ice; every shape is lighter towards its rim
      const h = 236 - c * 46, s = 58 - c * 8, z = 17 + c * 50, e = g.createRadialGradient(W / 2, W / 2, W * 0.04, W / 2, W / 2, W * 0.5); e.addColorStop(0, `hsl(${h + 10}, ${s}%, ${z * 0.62}%)`); e.addColorStop(0.55, `hsl(${h}, ${s}%, ${z}%)`); e.addColorStop(1, `hsl(${h - 8}, ${s}%, ${Math.min(84, z * 1.3)}%)`); return e; };
    g.lineJoin = 'round'; if (this.side === 0) { const h = g.createLinearGradient(0, 0, 0, W); h.addColorStop(0, '#5d8f74'); h.addColorStop(1, '#2f5a44'); this.pieces = trace(top); g.fillStyle = h; g.fill(); } else for (const i of order) { const n = trace(i); if (i === top) this.pieces = n; g.fillStyle = tone(i); g.fill(); if (i !== top) { g.strokeStyle = 'rgba(190,225,255,.35)'; g.lineWidth = 1.2; g.stroke(); } }
    trace(top); g.strokeStyle = 'rgba(235,247,255,.95)'; g.lineWidth = this.pieces > 4000 ? 1.4 : 2.2; g.shadowColor = '#9fd8ff'; g.shadowBlur = this.pieces > 9000 ? 0 : 9; g.stroke(); g.shadowBlur = 0;
    // the walk of the dividers
    const s = this.steps; if (this.grown >= 2 && v.r > 0.004) { const near = s.filter(([x, y]) => Math.abs(x - v.x) < v.r * 1.3 + this.ruler && Math.abs(y - v.y) < v.r * 1.3 + this.ruler); if (near.length < 1500) { const few = near.length < 160; g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); if (few) { g.strokeStyle = 'rgba(20,8,0,.6)'; g.lineWidth = 10; g.stroke(); } g.strokeStyle = '#ff9d35'; g.lineWidth = few ? 5.5 : 3; g.stroke(); if (few) { g.fillStyle = '#ffdfae'; for (const [x, y] of near) { g.beginPath(); g.arc(X(x), Y(y), 8, 0, 7); g.fill(); } } } }
  }
  protected onDispose(): void { this.ice.dispose(); this.chart.dispose(); }
}
