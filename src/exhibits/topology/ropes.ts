import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { LiveTube } from '../../visual/tube';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { curveLength, KNOTS, knotCurve, knotDeterminant, linkingNumber, LINKS, resample, Ropes, sample, type KnotName, type LinkName } from '../../science/knots';

const CHALK = ['#f2efe4', '#ffc36b', '#7fd6e8', '#ff8f7a'];
interface Cross { i: number; s: number; under: boolean; sign: number }
/** Finds the crossings of a closed curve seen along z, for a diagram with gaps. */
function crossings(c: ArrayLike<number>, parts: number, per: number): Cross[] {
  const n = parts * per, out: Cross[] = [], nx = (i: number) => (i % per === per - 1 ? i - per + 1 : i + 1);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (nx(j) === i || nx(i) === j) continue; const a = i * 3, b = nx(i) * 3, e = j * 3, f = nx(j) * 3, rx = c[b] - c[a], ry = c[b + 1] - c[a + 1], sx = c[f] - c[e], sy = c[f + 1] - c[e + 1], D = rx * sy - ry * sx; if (Math.abs(D) < 1e-14) continue; const s = ((c[e] - c[a]) * sy - (c[e + 1] - c[a + 1]) * sx) / D, u = ((c[e] - c[a]) * ry - (c[e + 1] - c[a + 1]) * rx) / D; if (s < 0 || s >= 1 || u < 0 || u >= 1) continue; const z1 = c[a + 2] + s * (c[b + 2] - c[a + 2]), z2 = c[e + 2] + u * (c[f + 2] - c[e + 2]), sg = Math.sign(D) * (z1 > z2 ? 1 : -1); out.push({ i, s, under: z1 < z2, sign: sg }, { i: j, s: u, under: z2 < z1, sign: sg }); }
  return out;
}
/** Chalk diagram: strands that run below are interrupted. `colour` gives the chalk for each bead. */
function diagram(g: CanvasRenderingContext2D, c: ArrayLike<number>, parts: number, per: number, X: Cross[], cx: number, cy: number, k: number, colour: (i: number, part: number) => string, w: number): void {
  const gap = new Set<number>(), L = Math.hypot(c[3] - c[0], c[4] - c[1], c[5] - c[2]), m = Math.max(1, Math.round((w * 2.6) / k / Math.max(L, 1e-4))); for (const q of X) if (q.under) { const p = Math.floor(q.i / per) * per; for (let d = -m; d <= m; d++) gap.add(p + (((q.i - p + d) % per) + per) % per); }
  g.lineCap = 'round'; g.lineWidth = w; for (let p = 0; p < parts; p++) for (let i = 0; i < per; i++) { const a = p * per + i, b = p * per + ((i + 1) % per); if (gap.has(a) && gap.has(b)) continue; g.strokeStyle = colour(a, p); g.globalAlpha = 0.82 + 0.18 * Math.sin(i * 12.9898); g.beginPath(); g.moveTo(cx + c[a * 3] * k, cy - c[a * 3 + 1] * k); g.lineTo(cx + c[b * 3] * k, cy - c[b * 3 + 1] * k); g.stroke(); } g.globalAlpha = 1;
}
/** Grabbing a bead: shared by both rope exhibits. */
class Grip { i = -1; readonly p = [0, 0, 0]; private pl = new THREE.Plane(); private v = new THREE.Vector3(); private off = new THREE.Vector3();
  constructor(private holder: THREE.Object3D, private x: () => ArrayLike<number>) {}
  private local(r: THREE.Ray): THREE.Ray { return r.clone().applyMatrix4(this.holder.matrixWorld.clone().invert()); }
  press(ray: THREE.Ray, reach: number): boolean { const r = this.local(ray), x = this.x(); let best = reach; this.i = -1; for (let i = 0; i < x.length / 3; i++) { const d = r.distanceToPoint(this.v.set(x[i * 3], x[i * 3 + 1], x[i * 3 + 2])); const z = this.v.sub(r.origin).dot(r.direction); if (d + z * 0.02 < best) { best = d + z * 0.02; this.i = i; } } if (this.i < 0) return false; const q = this.v.set(x[this.i * 3], x[this.i * 3 + 1], x[this.i * 3 + 2]); this.pl.setFromNormalAndCoplanarPoint(r.direction.clone().negate(), q); const h = r.intersectPlane(this.pl, new THREE.Vector3()); this.off.copy(q).sub(h ?? q); q.toArray(this.p); return true; }
  drag(ray: THREE.Ray): void { if (this.i < 0) return; const h = this.local(ray).intersectPlane(this.pl, this.v); if (h) h.add(this.off).clampLength(0, 0.95).toArray(this.p); }
  release(): void { this.i = -1; }
}

const N = 150, SCALE = 0.36, RR = 0.021;
/** A silk rope that relaxes into the ideal shape of its knot, with a live chalk diagram. */
export class Knots extends Experiment {
  private rope!: Ropes; private tube!: LiveTube; private body = new THREE.Group(); private slate!: Screen; private grip!: Grip; private turn = 0; private spin = 0; private name: KnotName = 'trefoil'; private inv = { det: 3, crossings: 3, writhe: 3 }; private base = 1; private lenNow = 1; private count = 0;
  constructor() {
    super({
      id: 'knots', wing: 'topology', title: L('Театр узлов', 'The theatre of knots'), category: 'exact', size: { w: 2.3, d: 1.5, h: 2.6 }, console: { x: 1.5, z: 0.95, rot: -0.35 }, view: { x: -0.1, z: 2.45, look: 1.5 }, spot: 0.9,
      card: {
        summary: L('Математический узел завязан на замкнутой верёвке. Как её ни тяни, трилистник останется трилистником, а запутанный клубок может оказаться обычным кольцом.', 'A mathematical knot is tied in a closed rope. Pull it as you like: a trefoil stays a trefoil, while a hopeless tangle may turn out to be a plain ring.'),
        change: L('Возьмитесь за верёвку и тяните. Выберите узел, укоротите верёвку до предела, встряхните. Мелом на доске рисуется диаграмма узла.', 'Take hold of the rope and pull. Choose a knot, shorten the rope to the limit, shake it. The slate draws the diagram of the knot in chalk.'),
        observe: L('Число пересечений на доске скачет, а определитель не меняется никогда: это отпечаток узла. Если он делится на 3, дуги можно честно раскрасить в три цвета. «Клубок» расправится в кольцо.', 'The number of crossings on the slate jumps about, the determinant never changes: it is the fingerprint of the knot. If it is divisible by 3, the arcs can be coloured with three colours. The “tangle” unfolds into a ring.'),
        math: L('Определитель: |Δ(−1)|, Δ: многочлен Александера\nДля каждого пересечения: 2a − b − c = 0,\nгде a: верхняя дуга, b и c: нижние\ndet делится на 3  ⇔  узел трёхцветный\nНаименьшая длина верёвки (в диаметрах):\nтрилистник ≈ 16,4   восьмёрка ≈ 21,0', 'Determinant: |Δ(−1)|, Δ: Alexander polynomial\nAt every crossing: 2a − b − c = 0,\nwhere a is the upper arc, b and c the lower\ndet divisible by 3  ⇔  three-colourable\nShortest rope (in diameters):\ntrefoil ≈ 16.4   figure eight ≈ 21.0'),
        limits: L('Верёвка составлена из 150 звеньев с настоящим запретом проходить сквозь себя; трения нет. Одинаковый определитель ещё не значит, что узлы одинаковы: у бабьего и прямого узла он равен 9.', 'The rope has 150 links that truly cannot pass through each other; there is no friction. Equal determinants do not prove equal knots: granny and reef knot both have 9.'),
      },
      params: {
        knot: { type: 'enum', label: L('Узел', 'Knot'), default: 'trefoil', options: [{ value: 'unknot', label: L('клубок', 'tangle') }, { value: 'trefoil', label: L('трилистник', 'trefoil') }, { value: 'eight', label: L('восьмёрка', 'figure eight') }, { value: 'cinque', label: L('пятилистник', 'cinquefoil') }, { value: 'stevedore', label: L('стивидорный', 'stevedore') }, { value: 'granny', label: L('бабий', 'granny') }, { value: 'reef', label: L('прямой', 'reef') }, { value: 'k74', label: L('7₄', '7₄') }, { value: 't34', label: L('торический', 'torus 3,4') }] },
        length: { type: 'number', label: L('Длина', 'Length'), min: 0.3, max: 1.3, default: 1, digits: 2 },
        charge: { type: 'number', label: L('Заряд', 'Charge'), min: 0, max: 3, default: 1, digits: 1 },
        tri: { type: 'bool', label: L('Три цвета', 'Three colours'), default: true },
        rotate: { type: 'bool', label: L('Вращать', 'Rotate'), default: true },
        shake: { type: 'action', label: L('Встряхнуть', 'Shake') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), W = 1.96, H = 1.36, Y0 = 0.8; k.cabinet(2.16, 0.5, 0.62, [0, 0, -0.35], { top: 'walnutGloss' });
    for (const s of [-1, 1]) { k.box('walnut', 0.085, 1.96, 0.1, [s * (W / 2 + 0.05), 0.5 + 0.98, -0.5], { bevel: 0.01, grain: 'y' }); k.lathe('brass', [[0.03, 0], [0.045, 0.01], [0.022, 0.03], [0.04, 0.065], [0.026, 0.1], [0, 0.115]], [s * (W / 2 + 0.05), 2.46, -0.5], { seg: 24 }); }
    for (const y of [Y0 - 0.05, Y0 + H + 0.05]) k.box('walnut', W + 0.2, 0.09, 0.08, [0, y, -0.5], { bevel: 0.01, grain: 'x' }); k.box('brass', W + 0.02, 0.012, 0.012, [0, Y0 + 0.001, -0.456], { bevel: 0.002 }); k.box('walnut', W, 0.02, 0.09, [0, Y0 - 0.012, -0.42], { bevel: 0.006 });
    for (const [x, c] of [[-0.6, 'ivory'], [-0.48, 'enamelCream'], [0.55, 'paper']] as const) k.cyl(c, 0.007, 0.07, [x, Y0 + 0.006, -0.405], { r: [0, 0.1, Math.PI / 2], seg: 12 }); k.box('walnut', 0.12, 0.03, 0.045, [0.72, Y0 + 0.013, -0.41], { bevel: 0.006 }); k.box('velvet', 0.12, 0.012, 0.045, [0.72, Y0 - 0.003 + 0.006, -0.41], { bevel: 0.002 });
    k.box('black', W, H, 0.03, [0, Y0 + H / 2, -0.535], { bevel: 0 }); this.addKit(k);
    this.slate = new Screen(W, H, 620, 12); this.slate.mesh.position.set(0, Y0 + H / 2, -0.515); const m = this.slate.mesh.material; m.roughness = 0.9; m.clearcoat = 0; this.slate.bright.value = 0.5; this.add(this.slate.mesh); this.defer(() => this.slate.dispose());
    this.body.position.set(-0.42, 1.5, 0.04); this.root.add(this.body); this.tube = new LiveTube(N * 2, 16, { color: 0x9c1c22, accent: 0xd9b25a, strands: 3, rough: 0.5 }); this.add(this.tube.mesh, this.body);
    this.grip = new Grip(this.body, () => this.rope.x); const hold = new THREE.Object3D(); hold.position.copy(this.body.position); this.root.add(hold);
    this.touch({ object: hold, radius: 0.55, cursor: 'grab', hint: L('Тянуть верёвку', 'Pull the rope'), reach: 3.4, onPress: (i) => { this.grip.press(i.ray, 0.06); }, onDrag: (i) => { if (this.grip.i >= 0) this.grip.drag(i.ray); else { this.spin = i.dx * 0.12; this.turn += i.dx * 0.009; } }, onRelease: () => this.grip.release() });
    this.tie();
  }
  private tie(): void { this.name = this.params.str('knot') as KnotName; const c = resample(knotCurve(this.name, 900), N); let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, Math.hypot(c[i * 3], c[i * 3 + 1], c[i * 3 + 2])); const s = (SCALE * 1.25) / m; for (let i = 0; i < c.length; i++) c[i] *= s; this.rope = new Ropes([c], RR, N); this.base = this.rope.rest[0]; this.lenNow = this.num('length'); }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'knot') this.tie(); }
  protected onAction(k: string): void { if (k === 'shake') for (let i = 0; i < N; i++) for (let d = 0; d < 3; d++) this.rope.v[i * 3 + d] += Math.sin(i * (0.11 + d * 0.06) + this.time * 7 + d * 2) * 1.1 + (Math.random() - 0.5) * 0.5; }
  protected onReset(): void { this.tie(); this.turn = 0; this.spin = 0; }
  protected getState(): unknown { return { x: Array.from(this.rope.x, (v) => +v.toFixed(4)), k: this.name }; }
  protected setState(v: any): void { if (v?.k === this.name && Array.isArray(v.x) && v.x.length === N * 3 && v.x.every(Number.isFinite)) this.rope.x.set(v.x); }
  protected tick(dt: number): void {
    const r = this.rope, want = this.num('length'); this.lenNow += THREE.MathUtils.clamp(want - this.lenNow, -0.25 * dt, 0.25 * dt); if (r.contacts > N * 1.1 && want < this.lenNow) this.lenNow += 0.25 * dt; r.rest[0] = this.base * this.lenNow;
    const steps = Math.min(4, Math.max(1, Math.ceil(dt * 110))), o = { damping: 2.6, bend: 0.35, repel: 0.00055 * this.num('charge'), gravity: 0, iterations: 5, pins: this.grip.i >= 0 ? [{ i: this.grip.i, p: this.grip.p }] : [] }; for (let i = 0; i < steps; i++) r.step(dt / steps, o);
    const x = r.x, c = [0, 0, 0]; for (let i = 0; i < N; i++) for (let d = 0; d < 3; d++) c[d] += x[i * 3 + d] / N; if (this.grip.i < 0) for (let i = 0; i < N; i++) for (let d = 0; d < 3; d++) x[i * 3 + d] -= c[d] * Math.min(1, dt * 2);
    if (this.params.bool('rotate') && this.grip.i < 0) this.turn += dt * 0.14;
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.spin *= Math.exp(-dt * 2); this.turn += this.spin * dt; this.body.rotation.y = this.turn; this.tube.update(this.rope.x, RR * 0.97);
    this.slate.draw(dt, (g, W, H) => this.draw(g, W, H), info.distance < 10);
  }
  private draw(g: CanvasRenderingContext2D, W: number, H: number): void {
    g.fillStyle = '#12211d'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(230,240,230,.018)'; for (let i = 0; i < 60; i++) { const a = i * 2.4; g.fillRect((Math.sin(a) * 0.5 + 0.5) * W, (Math.cos(a * 1.7) * 0.5 + 0.5) * H, W * 0.22, H * 0.015); }
    const c = Math.cos(this.turn), s = Math.sin(this.turn), x = this.rope.x, P = new Float64Array(N * 3); for (let i = 0; i < N; i++) { P[i * 3] = x[i * 3] * c + x[i * 3 + 2] * s; P[i * 3 + 1] = x[i * 3 + 1]; P[i * 3 + 2] = -x[i * 3] * s + x[i * 3 + 2] * c; }
    const X = crossings(P, 1, N); if (this.count++ % 3 === 0) this.inv = knotDeterminant(P, [0.002, 0.003, 1]); const tri = this.params.bool('tri') && this.inv.det % 3 === 0 ? this.threeColours(X) : null;
    g.save(); g.globalAlpha = 1; diagram(g, P, 1, N, X, W * 0.7, H * 0.47, H * 0.74, (i) => CHALK[tri ? tri[i] + 1 : 0], H * 0.014); g.restore();
    const f = H * 0.05, side = (tx: string, y: number, col: string, size = f, w = 600) => { g.font = `${w} ${size}px ${FONTS.sans}`; g.fillStyle = col; g.fillText(tx, W * 0.03, y); }; g.textBaseline = 'middle'; g.textAlign = 'left'; const o = (this.def.params.knot as any).options.find((q: any) => q.value === this.name);
    side(t(o.label), H * 0.075, CHALK[0], f * 1.35, 700); g.textAlign = 'right'; g.font = `700 ${f * 1.5}px ${FONTS.serif}`; g.fillText(KNOTS[this.name].symbol, W * 0.97, H * 0.08); g.textAlign = 'left';
    const y = H * 0.94, row: [string, string][] = [[`${t(L('пересечений', 'crossings'))} ${X.length / 2}`, 'rgba(240,238,225,.75)'], [`${t(L('закрученность', 'writhe'))} ${this.inv.writhe > 0 ? '+' : ''}${String(this.inv.writhe).replace('-', '−')}`, 'rgba(240,238,225,.75)'], [`${t(L('определитель', 'determinant'))} ${this.inv.det}`, INK.amber], [`${t(L('длина / толщина', 'length / thickness'))} ${(curveLength(x) / (2 * RR)).toFixed(1)}`, 'rgba(240,238,225,.75)']];
    row.forEach(([tx, col], i) => { g.textAlign = i === 3 ? 'right' : 'left'; g.font = `${i === 2 ? 700 : 600} ${f * 0.86}px ${FONTS.sans}`; g.fillStyle = col; g.fillText(tx, i === 3 ? W * 0.97 : W * [0.03, 0.24, 0.49][i], y); });
  }
  /** Solves the colouring rule over the diagram arcs modulo 3; returns the colour of every bead. */
  private threeColours(X: Cross[]): number[] | null {
    const U = X.filter((q) => q.under).sort((a, b) => a.i + a.s - b.i - b.s), m = U.length; if (m < 3) return null; const arc = (p: number) => { let k = 0; while (k < m && U[k].i + U[k].s < p) k++; return k % m; }; const M: number[][] = [];
    for (let k = 0; k < X.length; k += 2) { const a = X[k], b = X[k + 1], o = a.under ? b : a, u = a.under ? a : b, j = U.indexOf(u), r = new Array(m).fill(0); r[arc(o.i + o.s)] += 2; r[j] += 2; r[(j + 1) % m] += 2; M.push(r.map((v) => v % 3)); }
    const piv: number[] = []; let row = 0; for (let c = 0; c < m && row < m; c++) { const p = M.findIndex((r, i) => i >= row && r[c]); if (p < 0) continue; [M[row], M[p]] = [M[p], M[row]]; const inv = M[row][c]; M[row] = M[row].map((v) => (v * inv) % 3); for (let i = 0; i < m; i++) if (i !== row && M[i][c]) { const f = M[i][c]; M[i] = M[i].map((v, q) => (v + (3 - f) * M[row][q]) % 3); } piv.push(c); row++; }
    const free = [...Array(m).keys()].filter((c) => !piv.includes(c)); if (free.length < 2) return null; const sol = new Array(m).fill(0); sol[free[1]] = 1; piv.forEach((c, i) => { let v = 0; for (const q of free) v += M[i][q] * sol[q]; sol[c] = (3 - (v % 3)) % 3; }); return Array.from({ length: N }, (_, i) => sol[arc(i + 0.5)]);
  }
}

const PER = 64, RING = 0.205, TH = 0.0165, COLS = [0x9c1c22, 0x1f5f8a, 0xc08a22, 0x2f7a46];
/** Rings on a hook: linked ones hang, free ones fall. Cutting one Borromean ring frees the other two. */
export class Links extends Experiment {
  private ropes!: Ropes; private tubes: LiveTube[] = []; private body = new THREE.Group(); private slate!: Screen; private grip!: Grip; private hookPins: { i: number; p: number[] }[] = []; private gone = -1; private lk: number[][] = []; private hold = 1; private count = 0; private fallen = false;
  constructor() {
    super({
      id: 'links', wing: 'topology', title: L('Зацепления', 'Links'), category: 'exact', size: { w: 1.7, d: 1.2, h: 2.7 }, console: { x: 1.15, z: 0.95, rot: -0.35 }, view: { x: -0.1, z: 2.2, look: 1.45 }, spot: 0.9,
      card: {
        summary: L('Кольца висят на одном крюке. Любые два кольца Борромео не сцеплены, но все три вместе разнять нельзя. Разрежьте одно, и упадут остальные.', 'Rings hang from a single hook. No two Borromean rings are linked, yet the three cannot be parted. Cut any one and the others fall.'),
        change: L('Выберите зацепление, отпустите кольца, разрежьте одно из них. Кольца можно дёргать рукой.', 'Choose a link, let the rings go, cut one of them. You can tug the rings by hand.'),
        observe: L('На доске стоят числа зацепления каждой пары. У колец Борромео и у зацепления Уайтхеда это нули, а снять кольца всё равно нельзя: число видит не всё.', 'The slate shows the linking number of every pair. For the Borromean rings and the Whitehead link it is zero, and still they do not come apart: the number does not see everything.'),
        math: L('Интеграл Гаусса:\nlk(A, B) = (1/4π) ∮∮ (r₁ − r₂)·(dr₁ × dr₂) / |r₁ − r₂|³\nВсегда целое число и не меняется, пока\nкольца не проходят друг сквозь друга.\nХопф: ±1, Соломон: ±2, Борромео: 0, 0, 0', 'Gauss integral:\nlk(A, B) = (1/4π) ∮∮ (r₁ − r₂)·(dr₁ × dr₂) / |r₁ − r₂|³\nAlways a whole number that cannot change\nwhile the rings do not cross each other.\nHopf: ±1, Solomon: ±2, Borromean: 0, 0, 0'),
        limits: L('Кольца упругие, трения нет. Три идеально круглых плоских кольца сцепить по-борромеевски невозможно, поэтому кольца слегка овальные.', 'The rings are elastic and have no friction. Three perfectly round flat rings cannot form the Borromean link, so ours are slightly oval.'),
      },
      params: {
        link: { type: 'enum', label: L('Зацепление', 'Link'), default: 'borromean', options: [{ value: 'hopf', label: L('Хопф', 'Hopf') }, { value: 'solomon', label: L('Соломон', 'Solomon') }, { value: 'borromean', label: L('Борромео', 'Borromean') }, { value: 'whitehead', label: L('Уайтхед', 'Whitehead') }, { value: 'chain', label: L('цепочка', 'chain') }, { value: 'free', label: L('не сцеплены', 'not linked') }] },
        drop: { type: 'bool', label: L('Отпустить', 'Let go'), default: true },
        cut: { type: 'enum', label: L('Разрезать', 'Cut'), default: 'none', options: [{ value: 'none', label: L('ничего', 'none') }, { value: '1', label: L('синее', 'blue') }, { value: '2', label: L('золотое', 'golden') }] },
        gravity: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 0.5, max: 6, default: 2.5, digits: 1 },
        redo: { type: 'action', label: L('Собрать', 'Assemble') },
      },
    });
  }
  private static readonly Y = 1.98;
  protected build(): void {
    const k = this.kit(); k.cabinet(1.3, 0.58, 0.74, [0, 0, 0], { top: 'marbleBlack' }); k.box('leather', 1.06, 0.012, 0.54, [0, 0.586, 0.04], { bevel: 0.004 });
    for (const s of [-1, 1]) { k.box('brass', 1.1, 0.04, 0.014, [0, 0.6, 0.04 + s * 0.28], { bevel: 0.004 }); k.box('brass', 0.014, 0.04, 0.574, [s * 0.55, 0.6, 0.04], { bevel: 0.004 }); }
    k.lathe('brass', [[0.07, 0.58], [0.07, 0.595], [0.03, 0.62], [0.018, 0.66], [0.018, 2.3], [0.026, 2.31], [0.026, 2.35], [0, 2.4]], [0, 0, -0.31], { seg: 28 }); k.tube('brass', [[0, 2.2, -0.31], [0, 2.36, -0.22], [0, 2.4, -0.1], [0, 2.36, -0.01], [0, 2.27, 0.0]], 0.012, { smooth: 30, sides: 12 });
    k.tube('steel', [[0, 2.28, 0], [0, 2.2, 0], [0.028, 2.165, 0], [0.0, 2.135, 0], [-0.03, 2.16, 0]], 0.0065, { smooth: 24, sides: 10 }); screenCase(k, 0.46, 0.2, [0, 0.36, 0.388], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.addKit(k);
    this.slate = new Screen(0.46, 0.2, 1500, 8); this.slate.mesh.position.set(0, 0.36, 0.389); this.add(this.slate.mesh); this.defer(() => this.slate.dispose());
    this.body.position.set(0, Links.Y, 0); this.root.add(this.body); for (let i = 0; i < 4; i++) { const u = new LiveTube(PER * 2, 14, { color: COLS[i], accent: 0xe4c27a, rough: 0.28, clearcoat: 0.7 }); this.tubes.push(u); this.add(u.mesh, this.body); }
    this.grip = new Grip(this.body, () => this.ropes.x); const h = new THREE.Object3D(); h.position.set(0, 1.5, 0); this.root.add(h); this.touch({ object: h, radius: 0.62, cursor: 'grab', hint: L('Дёрнуть кольцо', 'Tug a ring'), reach: 3.2, onPress: (i) => { this.grip.press(i.ray, 0.05); }, onDrag: (i) => this.grip.drag(i.ray), onRelease: () => this.grip.release() });
    this.assemble();
  }
  private assemble(): void {
    const parts = LINKS[this.params.str('link') as LinkName].parts.map((f) => sample(PER, (a) => f(a).map((x) => x * RING))), c0 = parts[0]; let top = 0; for (let i = 0; i < PER; i++) if (c0[i * 3 + 1] > c0[top * 3 + 1]) top = i; const off = [c0[top * 3], c0[top * 3 + 1], c0[top * 3 + 2]], dy = 0.152;
    for (const c of parts) for (let i = 0; i < PER; i++) { c[i * 3] -= off[0]; c[i * 3 + 1] -= off[1] - dy; c[i * 3 + 2] -= off[2]; }
    this.ropes = new Ropes(parts, TH, PER); this.hookPins = [-1, 0, 1].map((d) => { const i = (top + d + PER) % PER; return { i, p: [...this.ropes.x.slice(i * 3, i * 3 + 3)] }; }); this.gone = -1; this.hold = 1; this.fallen = false; this.measure();
  }
  private measure(): void { const n = this.ropes.rest.length; this.lk = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j || i === this.gone || j === this.gone ? NaN : Math.round(linkingNumber(this.ropes.part(i), this.ropes.part(j)))))); }
  protected onParam(key: string, v: ParamValue): void { if (key === 'link') { this.assemble(); if (this.params.str('cut') !== 'none') this.params.set('cut', 'none'); } if (key === 'cut') { const i = v === 'none' ? -1 : Number(v); if (i < 0) this.assemble(); else if (i < this.ropes.rest.length) { this.gone = i; this.ropes.closed[i] = false; this.hold = 0; this.measure(); this.ctx.audio.blip(this.body.getWorldPosition(new THREE.Vector3()), { freq: 2300, dur: 0.12, gain: 0.2, noise: true }); } } }
  protected onAction(k: string): void { if (k === 'redo') { if (this.params.str('cut') !== 'none') this.params.set('cut', 'none'); else this.assemble(); } }
  protected onReset(): void { this.assemble(); }
  protected tick(dt: number): void {
    const r = this.ropes; this.hold = Math.max(0, this.hold - dt * 0.8); const g = this.params.bool('drop') && this.hold === 0 ? this.num('gravity') : 0, steps = Math.min(5, Math.max(1, Math.ceil(dt * 150)));
    if (!this.params.bool('drop') && this.grip.i < 0) { for (let i = 0; i < r.v.length; i++) r.v[i] *= 0.9; }
    const pins = [...this.hookPins]; if (this.grip.i >= 0 && this.grip.i > 0) pins.push({ i: this.grip.i, p: this.grip.p }); for (let i = 0; i < steps; i++) r.step(dt / steps, { damping: 0.8, bend: 0.75, repel: 0, gravity: g, iterations: 10, stiff: 0.72, ghost: this.gone, pins, floor: 0.592 - Links.Y });
    let low = 9; for (let j = 1; j < r.rest.length; j++) { const p = r.part(j); let y = 0; for (let i = 0; i < PER; i++) y += p[i * 3 + 1] / PER; low = Math.min(low, y); } if (!this.fallen && low < 0.67 - Links.Y) { this.fallen = true; this.ctx.audio.blip(this.root.localToWorld(new THREE.Vector3(0, 0.6, 0)), { freq: 1700, dur: 0.35, gain: 0.22 }); }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const n = this.ropes.rest.length; this.tubes.forEach((u, i) => { u.mesh.visible = i < n; if (i < n) u.update(this.ropes.part(i), TH * 0.97, this.ropes.closed[i]); });
    if (info.distance < 8 && this.count++ % 40 === 0) this.measure(); this.slate.draw(dt, (g, W, H) => this.table(g, W, H), info.distance < 7);
  }
  private table(g: CanvasRenderingContext2D, W: number, H: number): void {
    const n = this.lk.length, s = (H * 0.76) / n, x0 = W * 0.6, y0 = H * 0.13, css = COLS.map((c) => `#${new THREE.Color(c).offsetHSL(0, 0, 0.16).getHexString()}`); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.text; g.font = `700 ${H * 0.13}px ${FONTS.sans}`; g.fillText(t(L('Число зацепления', 'Linking number')), W * 0.04, H * 0.2); g.font = `500 ${H * 0.1}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.65)';
    const any = this.lk.some((r) => r.some((v) => v && !Number.isNaN(v))), name = this.params.str('link'); const msg = this.gone >= 0 ? L('кольцо разрезано', 'one ring is cut') : any ? L('пары сцеплены', 'pairs are linked') : name === 'free' ? L('все нули: свободны', 'all zero: free') : L('все нули, но держатся!', 'all zero, yet they hold!'); g.fillStyle = INK.amber; g.fillText(t(msg), W * 0.04, H * 0.4);
    g.textAlign = 'center'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = this.lk[i][j]; g.strokeStyle = INK.grid; g.strokeRect(x0 + j * s, y0 + i * s, s, s); if (i === j) { g.fillStyle = i === this.gone ? 'rgba(120,120,120,.4)' : css[i]; g.beginPath(); g.arc(x0 + (j + 0.5) * s, y0 + (i + 0.5) * s, s * 0.26, 0, 7); g.fill(); } else { g.fillStyle = v ? INK.amber : 'rgba(223,233,220,.55)'; g.font = `600 ${s * 0.5}px ${FONTS.mono}`; g.fillText(Number.isNaN(v) ? '·' : String(Math.abs(v)), x0 + (j + 0.5) * s, y0 + (i + 0.53) * s); } }
  }
}
