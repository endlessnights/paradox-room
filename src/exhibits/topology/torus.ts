import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { Arrows, Balls, Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { torusCurvature, torusGeodesic } from '../../science/surfaces';

const { uniform, vec3, sin, cos, float, mix, select, vec2, floor, abs, round } = TSL;
const TAU = Math.PI * 2, CY = 1.5, gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const PAINTS = [0x8c2f22, 0xc88a2c, 0x2d6b54, 0x23517e, 0x6d3f78, 0xd9c39a, 0x24272c];

/** A torus with everything one can draw on it: windings, geodesics, curvature and the seven-colour map. */
export class Torus extends Experiment {
  private R = uniform(0.6); private r = uniform(0.24); private mode = uniform(new THREE.Vector3(1, 0, 0)); private skin!: ParamSurface; private body = new THREE.Group(); private line!: Lines; private balls!: Balls; private arrows!: Arrows; private screen!: Screen;
  private Rn = 0.6; private rn = 0.24; private sig = ''; private path: number[][] = []; private spin = 0; private run = 0; private m = [1, 0, 0];
  constructor() {
    super({
      id: 'torus', wing: 'topology', title: L('Тор и его линии', 'The torus and its lines'), category: 'exact', size: { w: 2, d: 1.8, h: 2.3 }, console: { x: 1.35, z: 1.15, rot: -0.4 }, view: { x: -0.1, z: 2.45, look: 1.35 }, spot: 1,
      card: {
        summary: L('Поверхность бублика можно обойти двумя разными способами: вокруг дырки и сквозь неё. Линия, которая делает и то и другое, завязывается в узел.', 'You can go round a doughnut in two different ways: around the hole and through it. A line that does both ties itself into a knot.'),
        change: L('Задайте, сколько раз линия обходит тор в каждом направлении, или пустите по поверхности геодезическую, путь «прямо вперёд». Меняйте толщину, смотрите кривизну и карту семи стран.', 'Set how often the line goes round in each direction, or send a geodesic, a path “straight ahead”, over the surface. Change the thickness, look at the curvature and the map of seven countries.'),
        observe: L('На развёртке внизу самая запутанная линия становится прямой. Снаружи кривизна положительная, внутри отрицательная, а в сумме ровно ноль. Каждая из семи стран граничит со всеми остальными: на глобусе такое невозможно.', 'On the unrolled map below, the most tangled line is straight. Outside the curvature is positive, inside negative, and the total is exactly zero. Each of the seven countries borders all the others, which cannot happen on a globe.'),
        math: L('x = (R + r cos v) cos u,  y = r sin v,\nz = (R + r cos v) sin u\nK = cos v / (r(R + r cos v)),  ∬ K dA = 0\nЛиния (p, q) замкнута; узел, если p, q > 1\nи НОД(p, q) = 1\nГеодезическая: (R + r cos v)² u′ = const\nЧисло красок: 7', 'x = (R + r cos v) cos u,  y = r sin v,\nz = (R + r cos v) sin u\nK = cos v / (r(R + r cos v)),  ∬ K dA = 0\nA (p, q) line is closed; knotted if p, q > 1\nand gcd(p, q) = 1\nGeodesic: (R + r cos v)² u′ = const\nColours needed: 7'),
        limits: L('Развёртка плоская, а тор в комнате изогнут, поэтому расстояния на ней искажены. Без искажений тор помещается только в четырёх измерениях.', 'The unrolled map is flat while the torus in the room is curved, so distances on it are distorted. Without distortion the torus fits only in four dimensions.'),
      },
      params: {
        line: { type: 'enum', label: L('Линия', 'Line'), default: 'knot', options: [{ value: 'knot', label: L('обмотка', 'winding') }, { value: 'geo', label: L('геодезич.', 'geodesic') }, { value: 'villarceau', label: L('Вилларсо', 'Villarceau') }, { value: 'none', label: L('нет', 'none') }] },
        p: { type: 'number', label: L('Вокруг p', 'Around p'), min: 0, max: 12, default: 3, step: 1, digits: 0 },
        q: { type: 'number', label: L('Сквозь q', 'Through q'), min: 0, max: 12, default: 7, step: 1, digits: 0 },
        angle: { type: 'number', label: L('Угол пуска', 'Launch angle'), min: 0, max: 90, default: 38, unit: '°', digits: 0 },
        thick: { type: 'number', label: L('Толщина', 'Thickness'), min: 0.06, max: 0.36, default: 0.24, unit: L('м', 'm'), digits: 2 },
        paint: { type: 'enum', label: L('Окраска', 'Paint'), default: 'plain', options: [{ value: 'plain', label: L('латунь', 'brass') }, { value: 'curv', label: L('кривизна', 'curvature') }, { value: 'seven', label: L('7 стран', '7 countries') }] },
        normals: { type: 'bool', label: L('Нормали', 'Normals'), default: false },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(1.5, 0.66, 0.9, [0, 0, 0], { top: 'marbleBlack' }); screenCase(k, 0.56, 0.36, [0, 0.87, 0.3], [-0.6, 0, 0], { mat: 'brassDark' });
    for (const s of [-1, 1]) { k.lathe('brass', [[0.085, 0.66], [0.085, 0.675], [0.04, 0.7], [0.018, 0.76], [0.018, 1.02], [0.026, 1.03], [0.026, 1.06], [0, 1.08]], [s * 0.64, 0, -0.18], { seg: 28 }); k.tube('brass', [[s * 0.64, 1.05, -0.18], [s * 0.9, 1.1, -0.16], [s * 1.0, CY - 0.12, -0.04], [s * 0.985, CY, 0]], 0.013, { smooth: 26, sides: 12 }); k.cyl('brass', 0.03, 0.05, [s * 0.975, CY, 0], { r: [0, 0, Math.PI / 2], seg: 24 }); }
    this.addKit(k); this.screen = new Screen(0.56, 0.36, 1300, 12); this.screen.mesh.position.set(0, 0.87, 0.301); this.screen.mesh.rotation.x = -0.6; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const ka = this.mode, hexId = (u: N, v: N): N => { const x = u.mul(1).add(v.mul(-3)), y = u.mul(2).add(v.mul(1)), z = x.add(y).negate(), rx = round(x).toVar(), ry = round(y).toVar(), rz = round(z).toVar(), dx = abs(rx.sub(x)), dy = abs(ry.sub(y)), dz = abs(rz.sub(z)), X = select(dx.greaterThan(dy).and(dx.greaterThan(dz)), ry.add(rz).negate(), rx), Y = select(dx.greaterThan(dy).and(dx.greaterThan(dz)), ry, select(dy.greaterThan(dz), rx.add(rz).negate(), ry)), k7 = X.add(Y.mul(3)); return k7.sub(floor(k7.div(7).add(0.0001)).mul(7)); };
    this.skin = new ParamSurface({ nu: 180, nv: 72, fn: (u, v) => { const a = u.mul(TAU), b = v.mul(TAU), rho = cos(b).mul(this.r).add(this.R); return vec3(rho.mul(cos(a)), sin(b).mul(this.r), rho.mul(sin(a))); }, front: 0x9a6a2a, back: 0x9a6a2a, metal: 0.7, rough: 0.34, grid: [48, 24], gridColor: 0x1d1206,
      paint: (u, v, base) => { const c = cos(v.mul(TAU)), K = c.div(this.r.mul(this.R.add(this.r.mul(c)))), q = K.mul(0.16), hot = mix(vec3(0.75, 0.72, 0.62), vec3(0.85, 0.12, 0.02), q.clamp(0, 1)), cold = mix(vec3(0.75, 0.72, 0.62), vec3(0.02, 0.16, 0.75), q.negate().clamp(0, 1)), curv = select(c.greaterThan(0), hot, cold), id = hexId(u, v); let seven: N = vec3(0); PAINTS.forEach((h, i) => { const C = new THREE.Color(h); seven = select(id.sub(i).abs().lessThan(0.5), vec3(C.r, C.g, C.b), seven); }); return base.mul(ka.x).add(curv.mul(ka.y)).add(seven.mul(ka.z)); } });
    this.body.position.set(0, CY, 0); this.body.rotation.x = 0.62; this.root.add(this.body); this.add(this.skin.mesh, this.body); this.line = new Lines(2600, { width: 0.011 }); this.add(this.line.mesh, this.body);
    this.balls = new Balls(1, { metal: 0.2, rough: 0.15, emissive: 1 }); this.balls.color(0, 0xffb050); this.balls.count = 1; this.add(this.balls.mesh, this.body); this.arrows = new Arrows(288, { metal: 0.3, rough: 0.4, emissive: 0.4 }); this.add(this.arrows.mesh, this.body); this.arrows.mesh.visible = false;
    const g = new THREE.Object3D(); g.position.set(0, CY, 0); this.root.add(g); this.turnable(g, 0.8, L('Повернуть тор', 'Turn the torus'), (a) => { this.spin = a * 12; this.body.rotateY(a); }); void vec2; void float;
  }
  private at(u: number, v: number, lift = 0.004): number[] { const rr = this.rn + lift, rho = this.Rn + rr * Math.cos(v); return [rho * Math.cos(u), rr * Math.sin(v), rho * Math.sin(u)]; }
  /** Draws the chosen line and remembers it as (u, v) pairs for the map. */
  private lay(): void {
    const kind = this.params.str('line'), p = Math.round(this.num('p')), q = Math.round(this.num('q')), P: number[][] = [], R = this.Rn, r = this.rn;
    if (kind === 'knot' && p + q > 0) { const d = gcd(p, q) || 1, n = 1400; for (let i = 0; i <= n; i++) P.push([((i / n) * TAU * p) / d, ((i / n) * TAU * q) / d]); }
    if (kind === 'geo') { const a = (this.num('angle') * Math.PI) / 180; let s = [0, 0, Math.cos(a) / (R + r), Math.sin(a) / r]; for (let i = 0; i < 2400; i++) { P.push([s[0], s[1]]); s = torusGeodesic(s, R, r, 0.012); } }
    if (kind === 'villarceau') { // plane through the centre that touches the tube twice cuts the torus in two perfect circles
      const n = 700, ta = r / Math.sqrt(R * R - r * r), th = Math.atan(ta); for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, x = R * Math.cos(a), w = r + R * Math.sin(a), c = Math.cos(th), s = Math.sin(th), X = w, Y = x * c, Z = x * s; const u = Math.atan2(Y, X), rho = Math.hypot(X, Y); P.push([u, Math.atan2(Z, rho - R)]); } for (let i = 1; i < P.length; i++) for (const k of [0, 1]) { while (P[i][k] - P[i - 1][k] > Math.PI) P[i][k] -= TAU; while (P[i][k] - P[i - 1][k] < -Math.PI) P[i][k] += TAU; } }
    this.path = P; this.line.begin(); const c = new THREE.Color(); if (P.length) { let a = this.at(P[0][0], P[0][1]); this.line.move(a[0], a[1], a[2]); P.forEach((s, i) => { a = this.at(s[0], s[1]); this.line.color(c.setHSL(kind === 'geo' ? 0.5 + (i / P.length) * 0.16 : 0.06 + (i / P.length) * 0.06, 0.95, 0.52)); this.line.to(a[0], a[1], a[2]); }); } this.line.end();
    let n = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 12; j++) { const u = (i / 24) * TAU, v = (j / 12) * TAU, a = this.at(u, v, 0), K = torusCurvature(R, r, v), l = 0.1; this.arrows.set(n, a[0], a[1], a[2], Math.cos(v) * Math.cos(u) * l, Math.sin(v) * l, Math.cos(v) * Math.sin(u) * l, 0.003); this.arrows.color(n++, c.setHSL(K > 0 ? 0.05 : 0.58, 0.8, 0.5)); } this.arrows.count = n; this.arrows.flush(); this.arrows.mesh.visible = this.params.bool('normals');
  }
  protected onParam(key: string, v: ParamValue): void { if (key === 'grid') this.skin.gridMix.value = v ? 1 : 0; if (key !== 'grid' && key !== 'paint') this.sig = ''; }
  protected onReset(): void { this.run = 0; this.spin = 0; this.body.rotation.set(0.62, 0, 0); }
  protected tick(dt: number): void { this.run += dt * (this.params.str('line') === 'geo' ? 60 : 85); }
  protected frame(dt: number, info: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 5); this.rn += (this.num('thick') - this.rn) * e; this.r.value = this.rn; this.R.value = this.Rn; const k = `${this.rn.toFixed(4)}`; if (this.sig !== k) { this.sig = k; this.lay(); this.screen.invalidate(); }
    const n = ['plain', 'curv', 'seven'].indexOf(this.params.str('paint')); for (let i = 0; i < 3; i++) this.m[i] += ((i === n ? 1 : 0) - this.m[i]) * e; this.mode.value.set(this.m[0], this.m[1], this.m[2]);
    this.spin *= Math.exp(-dt * 1.4); this.body.rotateY((this.spin * 0.5 + (this.paused ? 0 : 0.12)) * dt); this.balls.mesh.visible = this.path.length > 0; if (this.path.length) { const s = this.path[Math.floor(this.run) % this.path.length], a = this.at(s[0], s[1], 0.018); this.balls.set(0, a[0], a[1], a[2], 0.021); this.balls.flush(); }
    this.screen.draw(dt, (g, W, H) => this.map(g, W, H), info.distance < 8);
  }
  private map(g: CanvasRenderingContext2D, W: number, H: number): void {
    const x0 = W * 0.06, y0 = H * 0.16, w = W * 0.88, h = H * 0.72, paint = this.params.str('paint'); if (paint !== 'plain') for (let i = 0; i < 66; i++) for (let j = 0; j < 34; j++) { const u = (i + 0.5) / 66, v = (j + 0.5) / 34; if (paint === 'curv') { const K = torusCurvature(this.Rn, this.rn, v * TAU) * 0.16, a = Math.min(1, Math.abs(K)); g.fillStyle = K > 0 ? `rgba(230,70,30,${a * 0.8})` : `rgba(40,90,230,${a * 0.8})`; } else g.fillStyle = `#${new THREE.Color(PAINTS[this.hex(u, v)]).getHexString()}`; g.fillRect(x0 + (i / 66) * w, y0 + (1 - (j + 1) / 34) * h, w / 66 + 1, h / 34 + 1); }
    g.strokeStyle = INK.grid; g.lineWidth = 1; for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo(x0 + (i / 12) * w, y0); g.lineTo(x0 + (i / 12) * w, y0 + h); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x0, y0 + (i / 6) * h); g.lineTo(x0 + w, y0 + (i / 6) * h); g.stroke(); }
    g.lineWidth = 4; g.strokeStyle = INK.teal; for (const y of [y0, y0 + h]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); } g.strokeStyle = INK.red; for (const x of [x0, x0 + w]) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    const f = (v: number) => v / TAU - Math.floor(v / TAU), P = this.path; g.strokeStyle = INK.amber; g.lineWidth = 2.5; g.beginPath(); let px = 9, py = 9; for (let i = 0; i < P.length; i += 2) { const a = f(P[i][0]), b = f(P[i][1]), x = x0 + a * w, y = y0 + (1 - b) * h; if (i === 0 || Math.abs(a - px) > 0.5 || Math.abs(b - py) > 0.5) g.moveTo(x, y); else g.lineTo(x, y); px = a; py = b; } g.stroke();
    if (P.length) { const s = P[Math.floor(this.run) % P.length]; g.fillStyle = INK.white; g.beginPath(); g.arc(x0 + f(s[0]) * w, y0 + (1 - f(s[1])) * h, 7, 0, 7); g.fill(); }
    const p = Math.round(this.num('p')), q = Math.round(this.num('q')), d = gcd(p, q), kind = this.params.str('line'); let tx = ''; if (kind === 'knot') tx = d === 0 ? '' : Math.min(p, q) / d <= 1 ? t(L(`(${p}, ${q}): простое кольцо${d > 1 ? `, витков ${d}` : ''}`, `(${p}, ${q}): a plain ring${d > 1 ? `, ${d} copies` : ''}`)) : t(L(`(${p}, ${q}): узел`, `(${p}, ${q}): a knot`)); if (kind === 'geo') tx = t(L('Геодезическая: прямо вперёд', 'Geodesic: straight ahead')); if (kind === 'villarceau') tx = t(L('Круг Вилларсо: наклонный разрез', 'Villarceau circle: a slanted cut'));
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 ${H * 0.075}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(tx, x0, H * 0.08); if (paint === 'curv') { g.textAlign = 'right'; g.fillStyle = INK.amber; g.fillText('∬ K dA = 0', x0 + w, H * 0.08); }
  }
  private hex(u: number, v: number): number { const x = u - 3 * v, y = 2 * u + v, z = -x - y; let a = Math.round(x), b = Math.round(y); const c = Math.round(z), dx = Math.abs(a - x), dy = Math.abs(b - y), dz = Math.abs(c - z); if (dx > dy && dx > dz) a = -b - c; else if (dy > dz) b = -a - c; return (((a + 3 * b) % 7) + 7) % 7; }
}
