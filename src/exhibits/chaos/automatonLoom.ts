import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { stepElementary } from '../../science/automata';
import { screenCase, Screen, INK } from '../../visual/screen';
import { surfaceGeo, toGeometry } from '../../geometry/primitives';

const { texture, uniform, uv, vec2, vec3, float, fract, floor, mix, smoothstep, sin, abs, normalMap, normalView } = TSL;
void normalMap; void normalView;
const W = 161, ROWS = 512, CW = 1.48, CELL = CW / W, CX = -0.24, TOPY = 2.12, Z0 = 0.06, BEND = 0.26, RUN = 0.72, ROLL = 0.15;
const PALETTES: Record<string, [number, number, number]> = { madder: [0x7a1712, 0xe4cfa0, 0x1b1c2c], indigo: [0x16264f, 0xe8dcc2, 0xb7862f], moss: [0x24402c, 0xe2c46a, 0x5c1f1a] };

/** A jacquard loom whose punched cards are one of the 256 elementary automata; the cloth pours down and rolls out to the visitor. */
export class AutomatonLoom extends Experiment {
  private row = new Uint8Array(W); private next = new Uint8Array(W); private data = new Uint8Array(W * ROWS * 4); private tex!: THREE.DataTexture; private line = uniform(0); private frac = uniform(0); private n = 0; private wait = 0;
  private cA = uniform(new THREE.Color()); private cB = uniform(new THREE.Color()); private cC = uniform(new THREE.Color()); private levers: THREE.Group[] = []; private lamps: THREE.Mesh[] = []; private used = new Float32Array(8); private lampMix = Array.from({ length: 8 }, () => uniform(0)); private heddles!: THREE.Group; private reed!: THREE.Group; private shuttle!: THREE.Group; private roll!: THREE.Group; private screen!: Screen;
  constructor() {
    super({
      id: 'cellular-automata', wing: 'chaos', title: L('Станок, ткущий правила', 'The loom that weaves rules'), category: 'exact', size: { w: 2.4, d: 2.1, h: 2.85 }, console: { x: 1.62, z: 1.1, rot: -0.45 }, view: { x: -0.15, z: 2.75, look: 1.4 }, sound: { kind: 'motor', gain: 0.18, pitch: 0.7 },
      card: {
        summary: L('Каждая нить смотрит только на себя и двух соседок в предыдущем ряду. Восемь рычагов задают, что ей делать, и этого хватает и для порядка, и для полного хаоса.', 'Every thread looks only at itself and its two neighbours in the row before. Eight levers tell it what to do, and that is enough for perfect order and for utter chaos.'),
        change: L('Щёлкайте рычагами справа: каждый отвечает за одну комбинацию из трёх клеток. Вместе они дают номер правила от 0 до 255. Начните с одной нити или со случайного ряда.', 'Flip the levers on the right: each one answers for one combination of three cells. Together they give the number of the rule, 0 to 255. Start with one thread or with a random row.'),
        observe: L('Правило 90 ткёт треугольники Серпинского, 30 порождает случайность из одной нити, 184 изображает пробки на дороге. Правило 110 умеет вычислять всё, что умеет компьютер.', 'Rule 90 weaves Sierpinski triangles, 30 makes randomness out of a single thread, 184 is traffic with its jams. Rule 110 can compute anything a computer can.'),
        math: L('a′(i) = f(a(i−1), a(i), a(i+1))\nНомер правила по Вольфраму:\nN = Σ f(b)·2^b,  b = 4·лев + 2·центр + прав\n30 = 00011110,  90 = 01011010\n110 = 01101110, 184 = 10111000\nРяд: 161 клетка, края склеены', 'a′(i) = f(a(i−1), a(i), a(i+1))\nRule number after Wolfram:\nN = Σ f(b)·2^b,  b = 4·left + 2·mid + right\n30 = 00011110,  90 = 01011010\n110 = 01101110, 184 = 10111000\nRow: 161 cells, edges joined'),
        limits: L('Правило выполняется точно, ограничена только ширина: ряд замкнут в кольцо, и узор, дошедший до края, выходит с другой стороны. Для вычислений правилу 110 нужен бесконечный ряд.', 'The rule is followed exactly; only the width is limited: the row is a ring, and a pattern that reaches one edge comes back on the other side. To compute anything at all, rule 110 needs an endless row.'),
      },
      params: {
        rule: { type: 'number', label: L('Правило', 'Rule'), min: 0, max: 255, default: 90, step: 1, digits: 0 },
        famous: { type: 'enum', label: L('Знаменитые', 'Famous'), default: 'r90', options: [{ value: 'r90', label: '90' }, { value: 'r30', label: '30' }, { value: 'r110', label: '110' }, { value: 'r184', label: '184' }, { value: 'r45', label: '45' }, { value: 'r150', label: '150' }, { value: 'r73', label: '73' }, { value: 'r18', label: '18' }].map((o) => ({ value: o.value, label: L(o.label, o.label) })) },
        seed: { type: 'enum', label: L('Первый ряд', 'First row'), default: 'one', options: [{ value: 'one', label: L('одна нить', 'one thread') }, { value: 'random', label: L('случайный', 'random') }, { value: 'third', label: L('редкий', 'sparse') }, { value: 'pairs', label: L('через одну', 'alternating') }] },
        rate: { type: 'number', label: L('Рядов в с', 'Rows per s'), min: 0.5, max: 60, default: 9, log: true, digits: 1 },
        yarn: { type: 'enum', label: L('Пряжа', 'Yarn'), default: 'madder', options: [{ value: 'madder', label: L('марена', 'madder') }, { value: 'indigo', label: L('индиго', 'indigo') }, { value: 'moss', label: L('мох', 'moss') }] },
        again: { type: 'action', label: L('Новый кусок', 'New cloth') },
        noise: { type: 'action', label: L('Ошибка ткача', 'Slip') },
      },
    });
  }
  /** Middle line of the cloth by arc length: straight down, a quarter turn, along the floor. */
  private static len = TOPY - BEND - 0.02 + (Math.PI / 2) * BEND + RUN;
  private static path(s: number): [number, number] { const a = TOPY - BEND - 0.02; if (s < a) return [TOPY - s, Z0]; const b = (Math.PI / 2) * BEND; if (s < a + b) { const q = (s - a) / BEND; return [0.02 + BEND - Math.sin(q) * BEND, Z0 + BEND - Math.cos(q) * BEND]; } return [0.02, Z0 + BEND + (s - a - b)]; }
  protected build(): void {
    const k = this.kit(), fx = [CX - CW / 2 - 0.1, CX + CW / 2 + 0.1];
    for (const x of fx) { // side frames
      k.box('walnut', 0.1, 2.62, 0.12, [x, 1.34, -0.2], { bevel: 0.012, grain: 'y' }); k.box('walnut', 0.1, 2.3, 0.1, [x, 1.18, 0.16], { bevel: 0.012, grain: 'y' }); k.box('walnut', 0.12, 0.09, 0.92, [x, 0.06, 0.04], { bevel: 0.012, grain: 'z' }); k.box('walnut', 0.09, 0.08, 0.36, [x, 1.5, -0.02], { bevel: 0.01, grain: 'z' }); k.tube('walnut', [[x, 2.24, 0.16], [x, 2.34, 0.14], [x, 2.44, 0.02], [x, 2.56, -0.16]], 0.04, { smooth: 14 }); k.collider('box', [x, 1.3, 0], [0.12, 2.6, 0.5]);
      for (const y of [0.35, 1.5, 2.1]) for (const z of [-0.2, 0.16]) k.hexBolt([x + (x < CX ? -0.05 : 0.05), y, z], [0, 0, x < CX ? Math.PI / 2 : -Math.PI / 2], 0.012, 'brass');
    }
    const mid = CX, w = CW + 0.3; k.box('walnut', w, 0.13, 0.12, [mid, 2.66, -0.2], { bevel: 0.014, grain: 'x' }); k.box('walnutGloss', w + 0.06, 0.03, 0.17, [mid, 2.74, -0.2], { bevel: 0.01, grain: 'x' }); k.box('brassDark', 0.9, 0.06, 0.004, [mid, 2.66, -0.138], { bevel: 0.001 }); k.label(L('МАШИНА ЖАККАРА · 256 ПРАВИЛ', 'JACQUARD MACHINE · 256 RULES'), [mid, 2.66, -0.1345], 0.036, { font: 'serif', weight: 700 });
    k.cyl('walnutGloss', 0.075, CW + 0.1, [mid, 2.4, -0.1], { r: [0, 0, Math.PI / 2], seg: 32 }); for (const s of [-1, 1]) k.cyl('brass', 0.1, 0.014, [mid + s * (CW / 2 + 0.035), 2.4, -0.1], { r: [0, 0, Math.PI / 2], seg: 36 }); k.rod('steel', [fx[0], 2.4, -0.1], [fx[1], 2.4, -0.1], 0.014);
    k.box('walnut', CW + 0.1, 0.05, 0.05, [mid, TOPY + 0.03, 0.03], { bevel: 0.008, grain: 'x' }); k.rod('brass', [mid - CW / 2, TOPY + 0.002, Z0 + 0.004], [mid + CW / 2, TOPY + 0.002, Z0 + 0.004], 0.008); k.box('walnut', CW + 0.1, 0.06, 0.05, [mid, 0.34, -0.2], { bevel: 0.008, grain: 'x' });
    for (let i = 0; i <= 80; i++) { const x = mid - CW / 2 + (i / 80) * CW; k.rod(i % 2 ? 'ivory' : 'leatherRed', [x, 2.33, -0.07], [x, TOPY + 0.05, 0.03], 0.0011, 4); } // warp
    // rule panel: eight rows of three tiles, a lamp and a lever
    const px = 0.86, pz = 0.14, py = 1.28; k.box('walnut', 0.46, 1.36, 0.07, [px, py, pz - 0.04], { bevel: 0.014, grain: 'y' }); k.box('enamelBlack', 0.4, 1.28, 0.01, [px, py, pz - 0.003], { bevel: 0.002 }); k.box('brass', 0.412, 1.292, 0.006, [px, py, pz - 0.004], { bevel: 0.002 }); k.rod('iron', [px, 0.6, pz - 0.05], [px, 0.02, pz - 0.05], 0.022); k.cyl('iron', 0.14, 0.02, [px, 0.01, pz - 0.05], { seg: 32 }); k.collider('box', [px, 1, pz - 0.04], [0.46, 2, 0.12]);
    k.box('iron', 0.2, 0.03, 0.03, [0.66, 1.75, pz - 0.06]); k.label(L('ТРИ СОСЕДКИ', 'THREE NEIGHBOURS'), [px - 0.085, py + 0.605, pz + 0.0035], 0.021, { weight: 700 }); k.label(L('НОВАЯ', 'NEW'), [px + 0.115, py + 0.605, pz + 0.0035], 0.021, { weight: 700 });
    for (let r = 0; r < 8; r++) {
      const b = 7 - r, y = py + 0.53 - r * 0.148; for (let j = 0; j < 3; j++) { const on = (b >> (2 - j)) & 1; k.box('brass', 0.046, 0.046, 0.004, [px - 0.14 + j * 0.052, y, pz + 0.003], { bevel: 0.001 }); k.box(on ? 'ivory' : 'enamelRed', 0.04, 0.04, 0.005, [px - 0.14 + j * 0.052, y, pz + 0.0045], { bevel: 0.0015 }); }
      k.lathe('chrome', [[0.02, 0], [0.02, 0.005], [0.013, 0.012], [0, 0.013]], [px + 0.135, y, pz + 0.002], { r: [Math.PI / 2, 0, 0], seg: 24 }); k.lathe('brass', [[0.021, 0], [0.021, 0.005], [0.016, 0.008]], [px + 0.055, y, pz + 0.002], { r: [Math.PI / 2, 0, 0], seg: 24 });
      const lm = new THREE.MeshStandardNodeMaterial({ roughness: 0.3 }), v = this.lampMix[r]; lm.colorNode = vec3(0.05, 0.02, 0.01).add(vec3(0.5, 0.42, 0.3).mul(v.clamp(0, 1).mul(0.3))); lm.emissiveNode = vec3(1, 0.55, 0.16).mul(v).mul(TSL.select(v.greaterThan(0), 1, 0)); const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 18, 12), lm); lamp.position.set(px + 0.055, y, pz + 0.006); this.add(lamp); this.lamps.push(lamp);
      const lk = this.kit(); lk.lathe('chrome', [[0.004, 0], [0.005, 0.026], [0.0085, 0.042], [0.0075, 0.05], [0, 0.053]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 16 }); const g = lk.build('lever'); g.position.set(px + 0.135, y, pz + 0.01); this.root.add(g); this.levers.push(g);
      const hit = new THREE.Object3D(); hit.position.set(px + 0.1, y, pz + 0.03); this.root.add(hit); this.touch({ object: hit, radius: 0.06, cursor: 'press', hint: L('переключить', 'flip'), reach: 3.2, onPress: () => { this.params.set('rule', this.num('rule') ^ (1 << b)); this.ctx.audio.ui('switch', hit.getWorldPosition(new THREE.Vector3())); } });
    }
    screenCase(k, 0.3, 0.09, [px, 2.07, pz + 0.01], [0, 0, 0], { mat: 'brassDark', depth: 0.05 }); k.rod('brass', [px, 1.95, pz - 0.03], [px, 2.06, pz - 0.03], 0.012); this.addKit(k);
    this.screen = new Screen(0.3, 0.09, 1600, 8); this.screen.mesh.position.set(px, 2.07, pz + 0.01); this.add(this.screen.mesh);
    // moving parts: two heddle frames with punched cards, the reed, the shuttle, the cloth roll
    const h = this.kit(); for (const q of [0, 1]) { const y = q * 0.05, z = -0.015 + q * 0.03; h.box('brass', CW + 0.04, 0.014, 0.008, [mid, y + 0.17, z], { bevel: 0.002 }); h.box('brass', CW + 0.04, 0.014, 0.008, [mid, y, z], { bevel: 0.002 }); for (let i = 0; i <= 40; i++) h.box('steel', 0.0016, 0.16, 0.001, [mid - CW / 2 + (i / 40) * CW, y + 0.085, z], { bevel: 0 }); } this.heddles = h.build('heddles'); this.heddles.position.set(0, TOPY + 0.07, -0.01); this.root.add(this.heddles);
    const rd = this.kit(); rd.box('walnutGloss', CW + 0.16, 0.055, 0.035, [mid, 0, 0], { bevel: 0.01, grain: 'x' }); rd.box('brass', CW + 0.17, 0.006, 0.037, [mid, -0.02, 0], { bevel: 0.001 }); this.reed = rd.build('reed'); this.reed.position.set(0, TOPY + 0.04, 0.12); this.root.add(this.reed);
    const sh = this.kit(); sh.lathe('walnutGloss', [[0, -0.1], [0.007, -0.085], [0.016, -0.04], [0.018, 0], [0.016, 0.04], [0.007, 0.085], [0, 0.1]], [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 20 }); for (const s of [-1, 1]) sh.lathe('brass', [[0.0078, 0], [0.004, 0.014], [0, 0.022]], [s * 0.083, 0, 0], { r: [0, 0, (-s * Math.PI) / 2], seg: 16 }); sh.cyl('ivory', 0.012, 0.07, [0, 0.006, 0], { r: [0, 0, Math.PI / 2], seg: 18 }); this.shuttle = sh.build('shuttle'); this.shuttle.position.set(mid, TOPY + 0.018, 0.11); this.root.add(this.shuttle);
    this.cloth();
    const rk = this.kit(); for (const s of [-1, 1]) { rk.cyl('walnutGloss', 0.045, 0.1, [s * (CW / 2 + 0.05), 0, 0], { r: [0, 0, Math.PI / 2], seg: 24 }); rk.sphere('brass', 0.034, [s * (CW / 2 + 0.11), 0, 0], 18); } this.roll = rk.build('roll-ends'); this.roll.position.set(mid, 0.02 + ROLL, Z0 + BEND + RUN); this.root.add(this.roll); this.root.updateMatrixWorld(true); this.defer(this.ctx.physics.addStatic([{ kind: 'box', center: [mid, 0.16, Z0 + BEND + RUN], size: [CW, 0.32, 0.32], quat: [0, 0, 0, 1] }], this.root.matrixWorld));
    this.yarn(); this.start();
  }
  private cloth(): void {
    this.tex = new THREE.DataTexture(this.data, W, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType); this.tex.magFilter = THREE.NearestFilter; this.tex.minFilter = THREE.NearestFilter; this.tex.wrapS = THREE.ClampToEdgeWrapping; this.tex.wrapT = THREE.RepeatWrapping; this.tex.needsUpdate = true; this.defer(() => this.tex.dispose());
    const len = AutomatonLoom.len, turns = 2.1, tot = len + turns * 6.2832 * ROLL * 0.92, g = surfaceGeo((u, v) => { const s = v * tot, x = CX + (u - 0.5) * CW; if (s <= len) { const [y, z] = AutomatonLoom.path(s); return [x, y, z]; } const a = (s - len) / (ROLL * 0.92), r = ROLL * (1 - a * 0.014); return [x, 0.02 + ROLL - Math.cos(a) * r, Z0 + BEND + RUN + Math.sin(a) * r]; }, 2, 260, [1, 1]);
    const geo = toGeometry(g), m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });
    // v counts rows from the newest one; threads run along both directions
    const u = uv().x.mul(W), s = uv().y.mul(tot / CELL).sub(this.frac), rowId = floor(s), at = vec2(floor(u).add(0.5).div(W), this.line.sub(rowId).add(0.5).div(ROWS)), px = texture(this.tex, at), alive = px.r, age = px.g, weft = fract(s.mul(2)).sub(0.5).abs().mul(2), warp = fract(u.mul(2)).sub(0.5).abs().mul(2), over = mix(float(1).sub(weft.mul(weft)), float(1).sub(warp.mul(warp)), alive), fine = smoothstep(2.2, 0.5, TSL.fwidth(u).mul(2));
    const hemD = TSL.min(u, float(W).sub(u)), hem = smoothstep(2.6, 2.2, hemD), base = mix(mix(this.cA, this.cB, alive), this.cC, hem).toVar(), streak = sin(floor(u).mul(12.9898).add(rowId.mul(0.0))).mul(43758.5).fract().mul(0.16).add(0.9), born = mix(float(1), float(0.82), age); m.colorNode = base.mul(streak).mul(born).mul(mix(float(0.82), over.mul(0.62).add(0.46), fine)); void abs;
    const cloth = new THREE.Mesh(geo, m); cloth.castShadow = true; cloth.receiveShadow = true; cloth.name = 'cloth'; this.add(cloth);
  }
  private yarn(): void { const [a, b, c] = PALETTES[this.params.str('yarn')]; (this.cA.value as THREE.Color).set(a); (this.cB.value as THREE.Color).set(b); (this.cC.value as THREE.Color).set(c); }
  private write(): void { const o = (this.n % ROWS) * W * 4, d = this.data; for (let i = 0; i < W; i++) { d[o + i * 4] = this.row[i] ? 255 : 0; d[o + i * 4 + 1] = this.row[i] && !this.next[i] ? 255 : 0; d[o + i * 4 + 3] = 255; } this.tex.needsUpdate = true; this.line.value = this.n % ROWS; }
  private weave(): void { const r = this.row, b = this.next; for (let i = 0; i < W; i++) this.used[(r[i ? i - 1 : W - 1] << 2) | (r[i] << 1) | r[i + 1 < W ? i + 1 : 0]] = 1; stepElementary(this.num('rule'), r, b); this.row = b; this.next = r; this.n++; this.write(); }
  /** A new cloth that is already woven over its whole length, so the hall never shows an empty loom. */
  private start(): void { const s = this.params.str('seed'); this.row.fill(0); for (let i = 0; i < W; i++) this.row[i] = s === 'one' ? +(i === W >> 1) : s === 'random' ? +(Math.random() < 0.5) : s === 'third' ? +(Math.random() < 0.12) : i & 1; this.n++; this.write(); this.frac.value = 0; this.wait = 0; }
  private prefill(): void { this.start(); for (let i = 0; i < ROWS - 4; i++) this.weave(); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'famous') this.params.set('rule', +String(v).slice(1)); else if (k === 'rule') { if (this.row.every((c) => c === this.row[0])) this.start(); } else if (k === 'seed') this.start(); else if (k === 'yarn') this.yarn(); }
  protected onAction(k: string): void { if (k === 'again') this.start(); else { const i = 20 + Math.floor(Math.random() * (W - 40)); this.row[i] ^= 1; this.write(); } }
  protected onReset(): void { this.yarn(); this.n = 0; this.prefill(); }
  protected getState(): unknown { return { r: Array.from(this.row).join('') }; }
  protected setState(v: any): void { if (typeof v?.r === 'string' && v.r.length === W && /^[01]+$/.test(v.r)) { for (let i = 0; i < W; i++) this.row[i] = +v.r[i]; for (let i = 0; i < 300; i++) this.weave(); } }
  private first = true;
  protected tick(dt: number): void { if (this.first) { this.first = false; this.prefill(); } const rate = this.num('rate'); this.wait += dt * rate; let g = 0; while (this.wait >= 1) { this.wait -= 1; if (g++ < 8) this.weave(); if (rate < 14) this.ctx.audio.blip(this.reed.getWorldPosition(new THREE.Vector3()), { freq: 420, dur: 0.05, gain: 0.07, noise: true, q: 2 }); } }
  protected frame(dt: number, info: FrameInfo): void {
    const f = Math.min(1, this.wait), rate = this.num('rate'), slow = rate < 16, ph = slow ? f : 0.5; this.frac.value = slow ? -1 + Math.min(1, f * 1.6) : 0;
    const side = this.n % 2 ? 1 : -1; this.shuttle.position.x = CX + side * (CW / 2 - 0.08) * Math.cos(Math.PI * Math.min(1, ph * 1.4)); this.shuttle.rotation.z = 0; this.reed.position.z = 0.1 + 0.05 * Math.sin(Math.PI * Math.min(1, ph)); this.reed.position.y = TOPY + 0.055 - 0.02 * Math.max(0, Math.cos(Math.PI * ph)); this.heddles.position.y = TOPY + 0.07 + side * 0.012 * Math.cos(Math.PI * ph); this.roll.rotation.x = ((this.n + f) * CELL) / ROLL; this.voice?.setLevel(this.paused ? 0 : 0.6);
    const R = this.num('rule'); for (let r = 0; r < 8; r++) { const b = 7 - r, on = (R >> b) & 1, g = this.levers[r].rotation, goal = on ? -0.5 : 0.5; g.x += (goal - g.x) * Math.min(1, dt * 18); this.used[b] = Math.max(0, this.used[b] - dt * 3); this.lampMix[r].value = on ? 0.55 + this.used[b] * 0.8 : 0; }
    this.screen.draw(dt, (g, w, h) => { g.textBaseline = 'middle'; g.font = `700 ${h * 0.56}px "IBM Plex Mono", monospace`; g.fillStyle = INK.amber; g.textAlign = 'right'; g.fillText(String(R), w * 0.94, h * 0.54); g.textAlign = 'left'; g.font = `600 ${h * 0.24}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(t(L('ПРАВИЛО', 'RULE')), w * 0.05, h * 0.32); g.font = `500 ${h * 0.19}px "IBM Plex Mono", monospace`; g.fillStyle = INK.teal; g.fillText(R.toString(2).padStart(8, '0'), w * 0.05, h * 0.7); }, info.distance < 6);
  }
  protected onDispose(): void { this.screen.dispose(); }
}
