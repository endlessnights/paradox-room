import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { delaunay, measure, paint, voronoi3, type Cell3, type Metric, type P2, type P3 } from '../../science/foam';
import { Balls, Lines, Rods } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { Facets, write } from './common';

const { Fn, If, Loop, uniform, uniformArray, vec2, vec3, vec4, float, int, positionLocal, abs, max, min, dot, length, mix, smoothstep, select, dFdx, dFdy, fract, sin, exp, normalize } = TSL;
const MAX = 36, R = 0.74, TOP: P3 = [0, 0.93, 0.12], TILT = 0.42, H = 0.31, CELLS = 22, BY = 1.72, METRICS: Metric[] = ['euclid', 'taxi', 'chess', 'weight'];
/** Glass of the table, linear light. */
const PANES = [0x8c1f12, 0xb5651a, 0x17506e, 0x0f5a4a, 0x2c2f78, 0x8a6a1c, 0x5b1f4c, 0x2d6b2a].map((h) => new THREE.Color(h));

/** A leaded glass table that divides itself between its pins, and the same division of space in a block of glass. */
export class Voronoi extends Experiment {
  private face = new THREE.Group(); private seeds: P2[] = []; private vel: P2[] = []; private w: number[] = []; private sun = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4(9, 9, 0, 0)), 'vec4'); private n = uniform(18, 'int'); private metric = uniform(0, 'int'); private grow = uniform(9); private lead = uniform(0.006); private held = -1; private net!: Lines; private pins!: Balls; private grown = 9;
  private info = { centre: [] as P2[], share: [] as number[], pairs: [] as [number, number][] }; private look = 0; private screen!: Screen;
  private block = new THREE.Group(); private sites: P3[] = []; private go: P3[] = []; private cells: Cell3[] = []; private walls!: Facets; private bars!: Rods; private dots!: Balls; private turn3 = 0; private solidDirty = true; private burst = 0; private faces = 0;

  constructor() {
    super({
      id: 'voronoi', wing: 'mathart', title: L('Чья это территория', 'Whose territory is this'), category: 'exact', size: { w: 1.9, d: 2.0, h: 2.2 }, console: { x: 1.4, z: 0.95, rot: -0.42 }, view: { x: -0.12, z: 2.05, look: 1.2 }, spot: 0.35,
      card: {
        summary: L('Каждой булавке достаётся всё, что к ней ближе, чем к остальным. Так делят землю муравейники и вышки сотовой связи, так трескается глина и растрескался узор на шее жирафа.', 'Every pin owns whatever is closer to it than to any other pin. Ant hills and phone masts divide the land like this, and so do the cracks in dry mud and the patches on a giraffe.'),
        change: L('Двигайте булавки. Нажмите на пустое место, чтобы воткнуть новую, утащите за край, чтобы убрать. Меняйте само понятие «ближе». В режиме с весами колесо мыши делает булавку сильнее.', 'Move the pins. Press on an empty place to add one, drag it over the rim to remove it. Change what “closer” means. With weights on, the mouse wheel makes a pin stronger.'),
        observe: L('Границы возникают там, где встречаются растущие круги. Золотая сетка соединяет соседей: в среднем их всегда чуть меньше шести, сколько ни старайтесь. Уравнивание превращает любой хаос почти в соты.', 'Borders appear where growing circles meet. The golden net joins neighbours: on average there are always slightly fewer than six, however hard you try. Evening out turns any chaos into something like a honeycomb.'),
        math: L('Ячейка: {x : d(x, pᵢ) ≤ d(x, pⱼ)}\nобычное d = √(Δx² + Δy²)\nтакси     d = |Δx| + |Δy|\nкороль    d = max(|Δx|, |Δy|)\nвеса      d = Δx² + Δy² − w\nЧисло соседей: 2Р/В < 6\nЛлойд: pᵢ идёт к центру ячейки', 'Cell: {x : d(x, pᵢ) ≤ d(x, pⱼ)}\nusual    d = √(Δx² + Δy²)\ntaxi     d = |Δx| + |Δy|\nking     d = max(|Δx|, |Δy|)\nweights  d = Δx² + Δy² − w\nNeighbours: 2E/V < 6\nLloyd: pᵢ moves to its cell’s centre'),
        limits: L('Ячейки точные. Число соседей для необычных расстояний считается по сетке 120 × 120, очень короткую границу она может пропустить. Блок сверху всегда делит пространство по обычному расстоянию.', 'The cells are exact. For unusual distances neighbours are counted on a 120 × 120 grid, which may miss a very short border. The block above always uses the ordinary distance.'),
      },
      params: {
        metric: { type: 'enum', label: L('Расстояние', 'Distance'), default: 'euclid', options: [{ value: 'euclid', label: L('обычное', 'usual') }, { value: 'taxi', label: L('такси', 'taxi') }, { value: 'chess', label: L('ход короля', 'king’s move') }, { value: 'weight', label: L('с весами', 'weighted') }] },
        count: { type: 'number', label: L('Булавки', 'Pins'), min: 2, max: MAX, default: 18, step: 1, digits: 0 },
        net: { type: 'bool', label: L('Сетка соседей', 'Net'), default: true },
        relax: { type: 'number', label: L('Уравнивание', 'Even out'), min: 0, max: 1, default: 0, digits: 2 },
        drift: { type: 'number', label: L('Дрейф', 'Drift'), min: 0, max: 1, default: 0.18, digits: 2 },
        burst: { type: 'number', label: L('Разнять блок', 'Pull apart'), min: 0, max: 1, default: 0.3, digits: 2 },
        grow: { type: 'action', label: L('Вырастить', 'Grow') },
        mix: { type: 'action', label: L('Перемешать', 'Shuffle') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), V: [number, number, number] = [Math.PI / 2, 0, 0];
    // three cast legs carry the table, a column behind it carries the block
    for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * Math.PI * 2) / 3, c = Math.cos(a), s = Math.sin(a), z = TOP[2] - 0.06; k.tube('iron', [[c * 0.5, 0.02, z + s * 0.5], [c * 0.42, 0.14, z + s * 0.42], [c * 0.16, 0.42, z + s * 0.16], [c * 0.13, 0.62, z + s * 0.13], [c * 0.26, 0.8, z + s * 0.26]], 0.024, { smooth: 22, sides: 12 }); k.sphere('brass', 0.036, [c * 0.5, 0.034, z + s * 0.5], 18); } k.torus('brass', 0.15, 0.014, [0, 0.52, TOP[2] - 0.06], { seg: 60 }); k.lathe('iron', [[0, 0.74], [0.12, 0.76], [0.28, 0.8], [0.3, 0.82]], [0, 0, TOP[2] - 0.06], { seg: 48 });
    const f = k.at(...TOP, TILT); f.lathe('walnutGloss', [[0, -0.1], [0.4, -0.09], [R, -0.045], [R + 0.06, -0.035], [R + 0.085, -0.005], [R + 0.08, 0.018], [R + 0.05, 0.03], [R + 0.012, 0.028], [R + 0.004, 0.006]], [0, 0, 0], { seg: 120 }); f.torus('brass', R + 0.012, 0.009, [0, 0.022, 0], { seg: 150 }); f.torus('brass', R + 0.066, 0.004, [0, 0.028, 0], { seg: 150 }); k.collider('cylinder', [0, 0.5, TOP[2]], [0.55, 1, 0]); k.collider('box', [0, 0.95, TOP[2]], [1.4, 0.45, 1.25]);
    k.lathe('marbleBlack', [[0, 0], [0.24, 0], [0.24, 0.05], [0.2, 0.08], [0, 0.08]], [0, 0, -0.72], { seg: 56 }); k.lathe('brass', [[0.1, 0.08], [0.08, 0.1], [0.036, 0.16], [0.03, 0.5], [0.042, 0.52], [0.042, 0.55], [0.03, 0.57], [0.028, BY - H * 1.25 - 0.1], [0.06, BY - H * 1.25 - 0.06], [0.2, BY - H * 1.25 - 0.02], [0.2, BY - H * 1.25], [0, BY - H * 1.25]], [0, 0, -0.72], { seg: 48 }); k.collider('cylinder', [0, 1, -0.72], [0.26, 2, 0]); k.collider('box', [0, BY, -0.72], [0.8, 0.8, 0.8]);
    screenCase(k, 0.5, 0.19, [0, 0.45, 0.42], [-0.4, 0, 0], { mat: 'brassDark', depth: 0.03 }); k.rod('iron', [0, 0.52, TOP[2] + 0.08], [0, 0.45, 0.39], 0.012); void V; this.addKit(k);
    this.screen = new Screen(0.5, 0.19, 1500, 8); this.screen.mesh.position.set(0, 0.4515, 0.4235); this.screen.mesh.rotation.x = -0.4; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.face.position.set(...TOP); this.face.rotation.x = TILT - Math.PI / 2; this.root.add(this.face);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.005, 128), this.glass()); disc.position.z = 0.01; disc.receiveShadow = true; this.face.add(disc); this.net = new Lines(160, { width: 0.0055, additive: false, minPx: 1.2 }); this.net.mesh.position.z = 0.015; this.face.add(this.net.mesh); this.pins = new Balls(MAX, { metal: 1, rough: 0.2, detail: 18 }); this.face.add(this.pins.mesh);
    const p = new THREE.Vector3(), ray = new THREE.Ray(), inv = new THREE.Matrix4(), at = (r: THREE.Ray): P2 | null => { ray.copy(r).applyMatrix4(inv.copy(disc.matrixWorld).invert()); if (Math.abs(ray.direction.z) < 1e-4) return null; const s = -ray.origin.z / ray.direction.z; if (s < 0) return null; p.copy(ray.direction).multiplyScalar(s).add(ray.origin); return [p.x / R, p.y / R]; }, nearest = (q: P2) => { let b = -1, d = 0.09; this.seeds.forEach((s, i) => { const e = Math.hypot(s[0] - q[0], s[1] - q[1]); if (e < d) { d = e; b = i; } }); return b; };
    this.touch({ object: disc, box: new THREE.Box3(new THREE.Vector3(-R, -R, -0.02), new THREE.Vector3(R, R, 0.04)), cursor: 'grab', hint: L('Двигать булавку или воткнуть новую', 'Move a pin or add a new one'), reach: 3,
      onPress: (i) => { const q = at(i.ray); if (!q || Math.hypot(...q) > 1) return; this.held = nearest(q); if (this.held < 0 && this.seeds.length < MAX) { this.seeds.push(q); this.vel.push([0, 0]); this.w.push(0); this.held = this.seeds.length - 1; this.params.set('count', this.seeds.length); this.ctx.audio.blip(disc.localToWorld(p.set(q[0] * R, q[1] * R, 0)).clone(), { freq: 1900, dur: 0.06, gain: 0.2 }); } this.look = 0; },
      onDrag: (i) => { const q = at(i.ray); if (q && this.held >= 0) this.seeds[this.held] = q; }, onRelease: () => { const s = this.seeds[this.held]; if (s && Math.hypot(...s) > 1.02) { if (this.seeds.length > 2) { this.seeds.splice(this.held, 1); this.vel.splice(this.held, 1); this.w.splice(this.held, 1); this.params.set('count', this.seeds.length); } else this.seeds[this.held] = [s[0] * 0.4, s[1] * 0.4]; } this.held = -1; },
      onWheel: (s) => { if (this.params.str('metric') !== 'weight') return; const q = this.ctx.interaction.ray, a = at(q); if (!a) return; let b = 0, d = 9; this.seeds.forEach((v, i) => { const e = Math.hypot(v[0] - a[0], v[1] - a[1]); if (e < d) { d = e; b = i; } }); this.w[b] = THREE.MathUtils.clamp(this.w[b] + s * 0.02, -0.15, 0.3); } });
    this.block.position.set(0, BY, -0.72); this.root.add(this.block); this.walls = new Facets(3600, { glass: true, rough: 0.05, film: true }); this.walls.opacity.value = 0.86; this.walls.mesh.material.depthWrite = true; this.walls.mesh.castShadow = true; this.bars = new Rods(1700, { metal: 1, rough: 0.25, detail: 6, shadow: false }); this.dots = new Balls(CELLS, { metal: 1, rough: 0.25, detail: 10 }); for (const m of [this.walls.mesh, this.bars.mesh, this.dots.mesh]) this.block.add(m);
    this.turnable(this.block, 0.42, L('Повернуть блок', 'Turn the block'), (a) => { this.block.rotation.y += a; }, { reach: 4 }); this.scatter();
  }

  private glass(): THREE.Material {
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 0.2, clearcoatRoughness: 0.3 }), cols = uniformArray(PANES.map((c) => new THREE.Vector3(c.r, c.g, c.b)), 'vec3'), p = positionLocal.xy.div(R);
    const far = Fn(([q, s]: N[]) => { const d = abs(q.sub(s.xy)).toVar(), e = length(d).toVar(); return select(this.metric.equal(0), e, select(this.metric.equal(1), d.x.add(d.y).add(e.mul(1e-3)), select(this.metric.equal(2), max(d.x, d.y).add(e.mul(1e-3)), e.mul(e).sub(s.z)))); });
    const out = Fn(() => {
      const a = float(1e3).toVar(), b = float(1e3).toVar(), id = int(0).toVar(), who = vec2(0).toVar();
      Loop({ start: int(0), end: this.n, type: 'int', condition: '<' }, ({ i }: { i: N }) => { const s = this.sun.element(i), d = far(p, s).toVar(); If(d.lessThan(a), () => { b.assign(a); a.assign(d); id.assign(i); who.assign(s.xy); }).ElseIf(d.lessThan(b), () => { b.assign(d); }); });
      return vec4(a, b, float(id), length(p.sub(who)));
    })().toVar();
    const d = out.y.sub(out.x).toVar(), px = length(vec2(dFdx(p.x), dFdy(p.x))).add(length(vec2(dFdx(p.y), dFdy(p.y)))).mul(0.5), g = length(vec2(dFdx(d), dFdy(d))).div(px.max(1e-6)), e = d.div(g.max(0.02)).toVar(), w = this.lead.div(R), line = smoothstep(w.add(px), w.sub(px), e);
    const id = out.z, col = cols.element(int(id.mod(PANES.length).add(0.5))), tone = fract(sin(id.mul(12.99)).mul(437.5)).mul(0.5).add(0.6), wave = sin(p.x.mul(41).add(sin(p.y.mul(23).add(id)).mul(2))).mul(sin(p.y.mul(37).add(id.mul(1.7)))).mul(0.08).add(1), light = exp(out.w.mul(-3.2)).mul(1.15).add(0.3), shown = smoothstep(this.grow.add(0.004), this.grow.sub(0.004), out.w), ring = smoothstep(0.012, 0.0, abs(out.w.sub(this.grow)));
    const glow = col.mul(tone).mul(wave).mul(light), pane = mix(vec3(0.01, 0.012, 0.016), glow, shown), leadC = vec3(0.05, 0.05, 0.055), on = line.mul(shown);
    m.colorNode = mix(pane.mul(0.5), leadC, on); m.metalnessNode = on.mul(0.9); m.roughnessNode = mix(float(0.32), float(0.45), on); m.emissiveNode = mix(pane, vec3(0), on).mul(0.85).add(vec3(1, 0.75, 0.35).mul(ring).mul(smoothstep(1.3, 1.1, this.grow)).mul(0.5)).mul(GLOW); void dot; void min; void normalize; return m;
  }
  private scatter(): void { const n = this.num('count'); this.seeds = []; this.vel = []; this.w = []; while (this.seeds.length < n) this.insert(); this.sites = Array.from({ length: CELLS }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1].map((x) => x * H * 0.96) as P3); this.go = this.sites.map(() => [0, 0, 0]); this.solidDirty = true; this.look = 0; }
  /** Best of several random places, so that pins do not crowd. */
  private insert(): void { let best: P2 = [0, 0], bd = -1; for (let i = 0; i < 4; i++) { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * 0.95, q: P2 = [r * Math.cos(a), r * Math.sin(a)], d = Math.min(9, ...this.seeds.map((s) => Math.hypot(s[0] - q[0], s[1] - q[1]))); if (d > bd) { bd = d; best = q; } } this.seeds.push(best); this.vel.push([0, 0]); this.w.push((Math.random() - 0.35) * 0.12); }
  protected onParam(key: string, v: ParamValue): void { if (key === 'count') { while (this.seeds.length < (v as number)) this.insert(); this.seeds.length = this.vel.length = this.w.length = v as number; this.held = Math.min(this.held, this.seeds.length - 1); } if (key === 'burst') this.solidDirty = true; this.look = 0; }
  protected onAction(key: string): void { if (key === 'mix') this.scatter(); else this.grown = 0; }
  protected onReset(): void { this.scatter(); this.grown = 9; this.block.rotation.y = 0; }
  protected getState(): unknown { return { p: this.seeds.map((s) => s.map((x) => +x.toFixed(3))), w: this.w.map((x) => +x.toFixed(3)) }; }
  protected setState(s: any): void { if (Array.isArray(s?.p) && s.p.length === this.seeds.length && s.p.flat().every(Number.isFinite)) { this.seeds = s.p; if (s.w?.length === this.seeds.length && s.w.every(Number.isFinite)) this.w = s.w; } }

  protected tick(dt: number, info: FrameInfo): void {
    const drift = this.num('drift'), relax = this.num('relax'); this.grown = this.grown < 1.4 ? this.grown + dt * 0.16 : 9;
    this.seeds.forEach((s, i) => {
      if (i === this.held) return; const v = this.vel[i], c = this.info.centre[i], r = Math.hypot(...s); for (const k of [0, 1]) { v[k] += (Math.random() - 0.5) * Math.sqrt(dt) * 0.5 * drift; if (relax && c) s[k] += (c[k] - s[k]) * Math.min(1, dt * relax * 4); } if (r > 0.9) for (const k of [0, 1]) v[k] -= (s[k] / r) * dt * 0.8;
      const f = Math.exp(-dt * 0.7); for (const k of [0, 1]) { v[k] *= f; s[k] += v[k] * dt * (drift > 0 ? 1 : 0); } const q = Math.hypot(...s); if (q > 0.97) { s[0] *= 0.97 / q; s[1] *= 0.97 / q; }
    });
    this.block.rotation.y += dt * 0.12; this.turn3 += dt; if (info.distance < 9 && this.turn3 > 0.05 && (drift > 0 || relax > 0)) {
      const h = this.turn3; this.turn3 = 0; this.sites.forEach((s, i) => { const v = this.go[i], c = relax ? measure(this.cells[i] ?? [], s).centre : s; for (let k = 0; k < 3; k++) { v[k] = v[k] * Math.exp(-h * 0.7) + (Math.random() - 0.5) * Math.sqrt(h) * 0.1 * drift; s[k] += v[k] * h + (c[k] - s[k]) * Math.min(1, h * relax * 3); if (Math.abs(s[k]) > H * 0.96) { s[k] = Math.sign(s[k]) * H * 0.96; v[k] *= -0.5; } } }); this.solidDirty = true;
    }
  }
  private foam(): void {
    this.solidDirty = false; const C = (this.cells = voronoi3(this.sites, [H, H, H])), e = 1 + this.burst * 1.1, cut = this.burst > 0.01, c = new THREE.Color(), brass = new THREE.Color(0xd9a84e), seen = new Set<string>(); let n = 0, faces = 0; this.walls.begin();
    const key = (a: P3, b: P3) => { const f = (p: P3) => p.map((x) => Math.round(x * 2e3)).join(), x = f(a), y = f(b); return x < y ? x + y : y + x; };
    C.forEach((cell, i) => { const s = this.sites[i], o = s.map((x) => x * (e - 1)) as P3, shrink = cut ? 0.985 : 1, at = (p: P3): P3 => [s[0] + (p[0] - s[0]) * shrink + o[0], s[1] + (p[1] - s[1]) * shrink + o[1], s[2] + (p[2] - s[2]) * shrink + o[2]]; c.copy(PANES[i % PANES.length]); for (const f of cell) { faces++; if (!cut && f.id > i) continue; const P = f.pts.map(at); this.walls.poly(P, c); P.forEach((p, j) => { const q = P[(j + 1) % P.length]; if (n >= 1700 || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-4) return; const id = key(p, q); if (seen.has(id)) return; seen.add(id); this.bars.set(n, ...p, ...q, 0.0026); this.bars.color(n++, brass); }); } this.dots.set(i, s[0] + o[0], s[1] + o[1], s[2] + o[2], 0.0075); this.dots.color(i, brass); });
    this.walls.end(); this.bars.count = n; this.bars.flush(); this.dots.count = C.length; this.dots.flush(); this.faces = faces / C.length; this.block.scale.setScalar(1.12 / (1 + this.burst * 0.75));
  }
  protected frame(dt: number, info: FrameInfo): void {
    const A = this.sun.array as THREE.Vector4[], kind = this.params.str('metric') as Metric, brass = new THREE.Color(0xe0b050); this.seeds.forEach((s, i) => { A[i].set(s[0], s[1], this.w[i], 0); const strong = kind === 'weight' ? 0.011 + Math.max(0, this.w[i] + 0.15) * 0.04 : 0.0145; this.pins.set(i, s[0] * R, s[1] * R, 0.022, strong); this.pins.color(i, brass); }); this.n.value = this.seeds.length; this.pins.count = this.seeds.length; this.pins.flush(); this.metric.value = METRICS.indexOf(kind); this.grow.value = this.grown;
    if ((this.look -= dt) <= 0 && info.distance < 9) { this.look = this.num('relax') > 0 ? 0.06 : 0.25; this.info = paint(this.seeds, kind, this.w, info.distance < 5 ? 120 : 70); if (kind === 'euclid') { const set = new Map<number, [number, number]>(); for (const q of delaunay(this.seeds)) for (let i = 0; i < 3; i++) { const a = Math.min(q[i], q[(i + 1) % 3]), b = Math.max(q[i], q[(i + 1) % 3]); set.set(a * 1000 + b, [a, b]); } if (set.size) this.info.pairs = [...set.values()]; } }
    const on = this.params.bool('net'); this.net.begin(); if (on) { this.net.color(0xd9a13a); for (const [a, b] of this.info.pairs) { const p = this.seeds[a], q = this.seeds[b]; if (p && q) this.net.move(p[0] * R, p[1] * R, 0).to(q[0] * R, q[1] * R, 0); } } this.net.end();
    const g = this.num('burst'); if (Math.abs(g - this.burst) > 1e-3) { this.burst += (g - this.burst) * Math.min(1, dt * 4); this.solidDirty = true; } if (this.solidDirty && info.distance < 14) this.foam();
    this.screen.draw(dt, (c, W, h) => { const m = this.seeds.length, mean = m ? (2 * this.info.pairs.length) / m : 0, sh = this.info.share, dev = sh.length ? Math.sqrt(sh.reduce((a, x) => a + (x * m - 1) ** 2, 0) / m) : 0; write(c, t(L('соседей в среднем', 'neighbours on average')), W * 0.04, h * 0.2, h * 0.14, INK.text); write(c, mean.toFixed(2), W * 0.04, h * 0.5, h * 0.34, INK.amber, { weight: 700 }); write(c, '< 6', W * 0.33, h * 0.53, h * 0.2, INK.teal); write(c, t(L(`${m} булавок, неравенство ${(dev * 100).toFixed(0)} %`, `${m} pins, inequality ${(dev * 100).toFixed(0)} %`)), W * 0.04, h * 0.84, h * 0.13, INK.text); write(c, t(L('в блоке у ячейки', 'a cell of the block')), W * 0.97, h * 0.2, h * 0.14, INK.text, { align: 'right' }); write(c, this.faces.toFixed(1), W * 0.97, h * 0.5, h * 0.34, INK.white, { align: 'right', weight: 700 }); write(c, t(L('граней', 'faces')), W * 0.97, h * 0.84, h * 0.13, INK.text, { align: 'right' }); }, info.distance < 5);
  }
  protected onDispose(): void { this.net.dispose(); this.pins.dispose(); this.walls.dispose(); this.bars.dispose(); this.dots.dispose(); }
}
