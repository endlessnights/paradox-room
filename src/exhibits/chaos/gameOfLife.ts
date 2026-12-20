import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { LIFE_RULES, PATTERNS, parseRule, stamp, stepLife, type LifeRule } from '../../science/automata';
import { rayPlane } from '../../interaction/interaction';
import { clearGlass } from './common';
import { INK, Screen, screenCase } from '../../visual/screen';

const { attribute, uniform, positionLocal, normalLocal, vec3, float, mix, smoothstep, select, varying, uv, fract, abs, fwidth, min, transformNormalToView, normalize } = TSL;
const N = 104, SIDE = 1.3, CELL = SIDE / N, TOP = 0.98, DEEP = 0.56, MAXL = 56;

/** A glass table: the living generation lies under the top plate, its history sinks into the depth. */
export class GameOfLife extends Experiment {
  private a = new Uint8Array(N * N); private b = new Uint8Array(N * N); private rule: LifeRule = parseRule('B3/S23'); private gen = 0; private pop = 0; private wait = 0; private phase = 0;
  private cap = 0; private head = 0; private cells!: THREE.InstancedBufferAttribute; private mesh!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial>; private now = uniform(0); private layers = uniform(40); private live = 0;
  private plate!: THREE.Mesh; private paint = 1; private lastCell = -1; private drawing = false; private hits = new THREE.Vector3(); private screen!: Screen; private pops: number[] = []; private marker!: THREE.Mesh; private stale = 0;
  constructor() {
    super({
      id: 'game-of-life', wing: 'chaos', title: L('Игра «Жизнь»', 'The Game of Life'), category: 'exact', size: { w: 1.7, d: 1.7, h: 1.2 }, console: { x: 1.25, z: 0.95, rot: -0.45 }, view: { x: -0.1, z: 1.5, look: 0.98 }, spot: 0.12, sound: { kind: 'crystal', gain: 0.25, pitch: 0.5 },
      card: {
        summary: L('Клетка рождается, если рядом ровно три живых, и выживает, если их две или три. Больше правил нет. Из этого вырастают корабли, пушки и даже вычислительные машины.', 'A cell is born next to exactly three living ones and survives next to two or three. There are no other rules. Out of this grow spaceships, guns and even computers.'),
        change: L('Рисуйте прямо на стекле. Выберите фигуру и правило: «Хайлайф» и «День и ночь» лишь немного другие, а миры совсем разные.', 'Draw right on the glass. Choose a pattern and a rule: HighLife and Day and Night differ only a little, yet their worlds are nothing alike.'),
        observe: L('Верхний слой живёт сейчас, под ним лежит прошлое. Загляните сбоку: планер оставляет наклонную лесенку, пульсар сплетает башню, а неподвижные фигуры превращаются в колонны.', 'The top layer is alive now, the past lies beneath it. Look in from the side: a glider leaves a slanting stair, a pulsar weaves a tower, still figures turn into columns.'),
        math: L('n: число живых среди восьми соседей\nB3/S23: рождение при n = 3,\n        выживание при n = 2 или 3\nХайлайф: B36/S23\nДень и ночь: B3678/S34678\nПоле: 104 × 104, края склеены (тор)', 'n: living cells among eight neighbours\nB3/S23: birth when n = 3,\n        survival when n = 2 or 3\nHighLife: B36/S23\nDay and Night: B3678/S34678\nField: 104 × 104, edges joined (torus)'),
        limits: L('Правило считается точно. Но мир здесь маленький и замкнутый: планер, ушедший за край, вернётся с другой стороны и может сломать собственную пушку.', 'The rule is computed exactly. But this world is small and closed: a glider that leaves over the edge comes back on the other side and may wreck its own gun.'),
      },
      params: {
        rule: { type: 'enum', label: L('Правило', 'Rule'), default: 'life', options: [{ value: 'life', label: L('Жизнь', 'Life') }, { value: 'highlife', label: L('Хайлайф', 'HighLife') }, { value: 'daynight', label: L('День и ночь', 'Day & Night') }, { value: 'maze', label: L('Лабиринт', 'Maze') }, { value: 'seeds', label: L('Семена', 'Seeds') }, { value: 'replicator', label: L('Копировщик', 'Replicator') }] },
        pattern: { type: 'enum', label: L('Фигура', 'Pattern'), default: 'gun', options: [{ value: 'gun', label: L('пушка', 'glider gun') }, { value: 'pulsar', label: L('пульсар', 'pulsar') }, { value: 'acorn', label: L('жёлудь', 'acorn') }, { value: 'rpentomino', label: L('r-пентамино', 'r-pentomino') }, { value: 'glider', label: L('планеры', 'gliders') }, { value: 'lwss', label: L('корабли', 'spaceships') }, { value: 'replicator', label: L('репликатор', 'replicator') }, { value: 'soup', label: L('суп', 'soup') }] },
        rate: { type: 'number', label: L('Поколений/с', 'Generations/s'), min: 0.5, max: 60, default: 11, log: true, digits: 1 },
        depth: { type: 'number', label: L('Глубина', 'Depth'), min: 1, max: MAXL, default: 40, step: 1, digits: 0 },
        put: { type: 'action', label: L('Заново', 'Restart') },
        add: { type: 'action', label: L('Добавить', 'Add') },
        clear: { type: 'action', label: L('Очистить', 'Clear') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), w = SIDE + 0.1, y0 = TOP - DEEP - 0.04; // iron base, glass body, brass edges
    k.block('marbleBlack', w + 0.06, 0.05, w + 0.06, [0, 0, 0], { bevel: 0.01 }); k.block('steelDark', w - 0.22, y0 - 0.11, w - 0.22, [0, 0.05, 0], { bevel: 0.004 }); k.block('walnut', w + 0.04, 0.09, w + 0.04, [0, y0 - 0.07, 0], { bevel: 0.012, grain: 'x' }); k.block('brass', w + 0.012, 0.012, w + 0.012, [0, y0 + 0.02, 0], { bevel: 0.003 }); k.block('black', w - 0.02, 0.006, w - 0.02, [0, y0 + 0.03, 0], { bevel: 0 });
    const gl = clearGlass(), gh = TOP - y0 - 0.032, gw = w - 0.02, gy = y0 + 0.032 + gh / 2; for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('brass', 0.016, gh, 0.016, [(sx * gw) / 2, gy, (sz * gw) / 2], { bevel: 0.003 }); for (const s of [-1, 1]) { k.box(gl, gw, gh, 0.004, [0, gy, (s * gw) / 2], { bevel: 0 }); k.box(gl, 0.004, gh, gw, [(s * gw) / 2, gy, 0], { bevel: 0 }); } k.box(gl, gw, 0.004, gw, [0, TOP - 0.002, 0], { bevel: 0 }); for (const s of [-1, 1]) { k.box('walnutGloss', w + 0.07, 0.03, 0.07, [0, TOP + 0.004, s * (w / 2 + 0.002)], { bevel: 0.009 }); k.box('walnutGloss', 0.07, 0.03, w - 0.066, [s * (w / 2 + 0.002), TOP + 0.004, 0], { bevel: 0.009, grain: 'z' }); } for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.screw([sx * (w / 2), TOP + 0.02, sz * (w / 2)], [0, 0, 0], 0.011); k.collider('box', [0, TOP / 2, 0], [w + 0.06, TOP, w + 0.06]);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const a = (i * Math.PI) / 2; k.box('brassDark', 0.2, 0.006, 0.004, [Math.sin(a) * (w / 2 - 0.108) + Math.cos(a) * (j - 1) * 0.36, 0.2, Math.cos(a) * (w / 2 - 0.108) - Math.sin(a) * (j - 1) * 0.36], { r: [0, a, 0], bevel: 0 }); }
    screenCase(k, 0.46, 0.115, [0, 0.215, w / 2 - 0.09], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k);
    this.screen = new Screen(0.46, 0.115, 1500, 10); this.screen.mesh.position.set(0, 0.215, w / 2 - 0.09); this.add(this.screen.mesh);
    // cells: five visible faces each, position and birth generation per instance
    this.cap = Math.round(13000 * Math.min(1.2, this.ctx.quality.simScale)); const box = new THREE.BoxGeometry(CELL * 0.86, 1, CELL * 0.86), g = new THREE.InstancedBufferGeometry(), idx: number[] = []; for (let i = 0; i < box.index!.count; i++) if (Math.floor(i / 6) !== 3) idx.push(box.index!.getX(i)); g.setIndex(idx); g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal);
    const data = new Float32Array(this.cap * 3).fill(-1e6); this.cells = new THREE.InstancedBufferAttribute(data, 3); this.cells.setUsage(THREE.DynamicDrawUsage); g.setAttribute('cell', this.cells); g.instanceCount = this.cap;
    const m = new THREE.MeshBasicNodeMaterial(), c = attribute('cell', 'vec3'), age = this.now.sub(c.z).toVar(), dy = float(DEEP - 0.03).div(this.layers.max(12)), on = age.greaterThan(-0.5).and(age.lessThan(this.layers)), u = age.max(0).div(this.layers.max(2));
    m.positionNode = select(on, vec3(c.x, float(TOP - 0.02).sub(age.max(0).mul(dy)), c.y).add(positionLocal.mul(vec3(1, dy.mul(0.84), 1))), vec3(0, -50, 0));
    const U = varying(u), n = varying(normalLocal), deep = mix(mix(vec3(0.95, 0.4, 0.07), vec3(0.42, 0.05, 0.09), smoothstep(0, 0.35, U)), vec3(0.02, 0.05, 0.16), smoothstep(0.3, 1, U)), hot = vec3(1, 0.78, 0.42), shade = n.y.mul(0.55).add(0.45).add(n.x.abs().mul(0.14)).add(n.z.abs().mul(0.3)); m.colorNode = mix(hot.mul(1.15), deep, smoothstep(0, 0.045, U)).mul(shade).mul(GLOW); void transformNormalToView; void normalize;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.add(this.mesh);
    // the writing surface: a faint grid on glass
    const pm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), q = uv().mul(N), lines = min(abs(fract(q.x.sub(0.5)).sub(0.5)).div(fwidth(q.x)), abs(fract(q.y.sub(0.5)).sub(0.5)).div(fwidth(q.y))), q8 = uv().mul(N / 8), big = min(abs(fract(q8.x.sub(0.5)).sub(0.5)).div(fwidth(q8.x)), abs(fract(q8.y.sub(0.5)).sub(0.5)).div(fwidth(q8.y))); pm.colorNode = vec3(0.9, 0.66, 0.36).mul(GLOW).mul(0.4); pm.opacityNode = smoothstep(1, 0, lines).mul(0.035).mul(smoothstep(0.35, 0.1, fwidth(q.x))).add(smoothstep(1.2, 0.2, big).mul(0.07));
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE), pm); this.plate.rotation.x = -Math.PI / 2; this.plate.position.y = TOP - 0.006; this.plate.renderOrder = 6; this.add(this.plate);
    const mm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); mm.colorNode = vec3(0.5, 0.8, 1).mul(GLOW); mm.opacityNode = float(0.7); this.marker = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 1.5, CELL * 1.5), mm); this.marker.rotation.x = -Math.PI / 2; this.marker.visible = false; this.marker.renderOrder = 7; this.add(this.marker);
    const box3 = new THREE.Box3(new THREE.Vector3(-SIDE / 2, -SIDE / 2, -0.02), new THREE.Vector3(SIDE / 2, SIDE / 2, 0.02));
    this.touch({ object: this.plate, box: box3, cursor: 'drag', hint: L('рисовать клетки', 'draw cells'), reach: 2.6, onPress: (i) => { const c2 = this.cellAt(i.ray); if (c2 < 0) return; this.paint = this.a[c2] ? 0 : 1; this.lastCell = c2; this.drawing = true; this.put(c2); }, onDrag: (i) => { const c2 = this.cellAt(i.ray); if (c2 < 0) return; this.line(this.lastCell, c2); this.lastCell = c2; }, onRelease: () => { this.drawing = false; } });
    this.start();
  }
  private cellAt(ray: THREE.Ray): number { const o = this.plate.getWorldPosition(new THREE.Vector3()), h = rayPlane(ray, o, new THREE.Vector3(0, 1, 0), this.hits); if (!h) return -1; this.root.worldToLocal(h); const x = Math.floor((h.x + SIDE / 2) / CELL), y = Math.floor((h.z + SIDE / 2) / CELL); return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x; }
  private put(c: number): void { if (this.a[c] === this.paint) return; this.a[c] = this.paint; this.pop += this.paint ? 1 : -1; this.stale = 0; if (this.paint) this.push(c); else this.hide(); this.ctx.audio.blip(this.plate.getWorldPosition(new THREE.Vector3()), { freq: 500 + (c % N) * 9, dur: 0.07, gain: 0.05 }); }
  private line(from: number, to: number): void { if (from < 0) { this.put(to); return; } let x = from % N, y = (from / N) | 0; const X = to % N, Y = (to / N) | 0, n = Math.max(Math.abs(X - x), Math.abs(Y - y)); for (let i = 1; i <= n; i++) { x = Math.round((from % N) + ((X - (from % N)) * i) / n); y = Math.round(((from / N) | 0) + ((Y - ((from / N) | 0)) * i) / n); this.put(y * N + x); } if (!n) this.put(to); }
  /** Appends one living cell of the current generation to the ring buffer. */
  private push(c: number): void { const d = this.cells.array as Float32Array, o = this.head * 3; d[o] = ((c % N) + 0.5) * CELL - SIDE / 2; d[o + 1] = (((c / N) | 0) + 0.5) * CELL - SIDE / 2; d[o + 2] = this.gen; this.head = (this.head + 1) % this.cap; this.live++; this.cells.needsUpdate = true; }
  /** Writes the top layer again after cells were erased. */
  private hide(): void { const d = this.cells.array as Float32Array; for (let i = 2; i < d.length; i += 3) if (d[i] === this.gen) d[i] = -1e6; this.show(); }
  private show(): void { let n = 0; for (let i = 0; i < N * N; i++) if (this.a[i]) { if (++n > this.cap * 0.5) break; this.push(i); } this.cells.needsUpdate = true; }
  private wipe(): void { (this.cells.array as Float32Array).fill(-1e6); this.cells.needsUpdate = true; this.head = 0; this.gen = 0; this.phase = 0; this.pops.length = 0; this.stale = 0; }
  private place(): void {
    const p = this.params.str('pattern'), a = this.a, P = (s: string, x: number, y: number) => stamp(a, N, N, s, x, y), r = () => Math.floor(Math.random() * N);
    if (p === 'soup') { for (let i = 0; i < N * N; i++) { const x = (i % N) - N / 2, y = ((i / N) | 0) - N / 2; if (x * x + y * y < 900 && Math.random() < 0.32) a[i] = 1; } }
    else if (p === 'gun') { P(PATTERNS.gun, 40, 40); } else if (p === 'pulsar') { P(PATTERNS.pulsar, 52, 52); P(PATTERNS.pulsar, 24, 24); P(PATTERNS.pulsar, 80, 24); P(PATTERNS.pulsar, 24, 80); P(PATTERNS.pulsar, 80, 80); P(PATTERNS.pentadeca, 52, 22); P(PATTERNS.pentadeca, 52, 82); }
    else if (p === 'glider') for (let i = 0; i < 7; i++) P(PATTERNS.glider, 10 + i * 13, 12 + ((i * 37) % 40)); else if (p === 'lwss') for (let i = 0; i < 6; i++) P(PATTERNS.lwss, 14 + ((i * 41) % 76), 12 + i * 15); else P(PATTERNS[p as keyof typeof PATTERNS], 52, 52); void r;
    this.pop = a.reduce((s, v) => s + v, 0);
  }
  private start(warm = true): void { this.a.fill(0); this.wipe(); this.place(); this.show(); if (warm) for (let i = 0; i < 48; i++) this.advance(); } // begin with some history already under the glass
  private advance(): void { this.pop = stepLife(this.rule, this.a, this.b, N, N); [this.a, this.b] = [this.b, this.a]; this.gen++; this.show(); this.pops.push(this.pop); if (this.pops.length > 160) this.pops.shift(); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'rule') { this.rule = parseRule(LIFE_RULES[v as keyof typeof LIFE_RULES]); this.stale = 0; if (v === 'replicator' || v === 'seeds') this.start(); } else if (k === 'pattern') this.start(); else if (k === 'depth') this.layers.value = v; }
  protected onAction(k: string): void { if (k === 'clear') { this.a.fill(0); this.pop = 0; this.hide(); } else if (k === 'add') { this.place(); this.hide(); } else this.start(); }
  protected onReset(): void { this.rule = parseRule(LIFE_RULES.life); this.start(); }
  protected getState(): unknown { let s = ''; for (let i = 0; i < N * N; i += 4) s += (this.a[i] | (this.a[i + 1] << 1) | (this.a[i + 2] << 2) | (this.a[i + 3] << 3)).toString(16); return { c: s.replace(/0{4,}/g, (m) => `(${m.length})`) }; }
  protected setState(v: any): void { if (typeof v?.c !== 'string') return; const s = v.c.replace(/\((\d+)\)/g, (_: string, n: string) => '0'.repeat(+n)); if (s.length * 4 !== N * N) return; for (let i = 0; i < s.length; i++) { const b = parseInt(s[i], 16); for (let j = 0; j < 4; j++) this.a[i * 4 + j] = (b >> j) & 1; } this.pop = this.a.reduce((x, y) => x + y, 0); this.wipe(); this.show(); }
  protected tick(dt: number): void {
    if (this.drawing) return; const rate = this.num('rate'); this.wait += dt * rate; let n = 0;
    while (this.wait >= 1) { this.wait -= 1; if (n++ > 5) { this.wait = 0; break; } const before = this.pop; this.advance(); this.stale = this.pop === 0 || before === this.pop ? this.stale + 1 : 0; if (this.pop === 0 && this.stale > rate * 6) this.start(); }
    this.phase = Math.min(1, this.wait); this.voice?.setLevel(Math.min(1, this.pop / 400));
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.now.value = this.gen + (this.drawing ? 0 : this.phase * Math.min(1, this.num('rate') / 20)); const h = this.ctx.interaction.hovered; let show = false; if (h && h.object === this.plate) { const c = this.cellAt(this.ctx.interaction.ray); if (c >= 0) { show = true; this.marker.position.set(((c % N) + 0.5) * CELL - SIDE / 2, TOP - 0.002, (((c / N) | 0) + 0.5) * CELL - SIDE / 2); } } this.marker.visible = show;
    this.screen.draw(dt, (g, W, H) => { const f = H / 100; g.textBaseline = 'middle'; g.font = `600 ${25 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(`${t(L('поколение', 'generation'))} ${this.gen}`, 12 * f, 30 * f); g.fillStyle = INK.amber; g.fillText(`${t(L('живых', 'alive'))} ${this.pop}`, 12 * f, 70 * f); const m = Math.max(20, ...this.pops); g.fillStyle = INK.teal; this.pops.forEach((p, i) => { const hh = (p / m) * 80 * f; g.fillRect(W * 0.48 + (i / 160) * W * 0.49, H - 10 * f - hh, (W * 0.49) / 160 + 0.5, hh); }); }, info.distance < 4);
  }
  protected onDispose(): void { this.screen.dispose(); }
}
