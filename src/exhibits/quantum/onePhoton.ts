import * as THREE from 'three/webgpu';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { poisson } from '../../science/doubleSlit';
import { exits, unseen, type Block, type MachZehnder } from '../../science/singlePhoton';
import { Lines, Sparks } from '../../visual/lines';
import { INK, Plot, type Screen, screenCase } from '../../visual/screen';
import { clearGlass, Lab, lampMaterial, nixie, num, TAU, ticks, whole, write } from './parts';

const TY = 0.93, BY = TY + 0.095, X1 = -0.42, X2 = 0.4, ZN = 0.25, ZF = -0.17, SRC = -0.7, OUT = 0.74, BACK = -0.44, PX = 0.0, BINS = 36;
type Pulse = { s: number; end: 'bright' | 'dark' | 'lost'; gone: boolean };

/** Mach-Zehnder interferometer for single photons, hung on springs: phase plate, removable second splitter, an object in one arm. */
export class OnePhoton extends Lab {
  private lines!: Lines; private sparks!: Sparks; private screen!: Screen; private slab = new THREE.Group(); private plate = new THREE.Group(); private cube = new THREE.Group(); private flags: THREE.Group[] = []; private bell = new THREE.Group(); private lamps = [lampMaterial(0x54e0a0, 0), lampMaterial(0xff5f4a, 0)];
  private pulses: Pulse[] = []; private n = { bright: 0, dark: 0, lost: 0 }; private bins = Array.from({ length: BINS }, () => [0, 0]); private next = 0.3; private ring = 0; private sway = 0;
  constructor() {
    super({
      id: 'one-photon', wing: 'quantum', title: L('Один фотон, два пути', 'One photon, two paths'), category: 'exact', size: { w: 2.3, d: 1.3, h: 2.25 }, spot: 0.3, console: { x: 1.62, z: 0.85, rot: -0.5 }, view: { x: 0.0, z: 1.42, look: 1.16 }, sound: { kind: 'crystal', gain: 0.08, pitch: 1.3 },
      card: {
        summary: L('Фотон встречает полупрозрачное зеркало и дальше может лететь двумя дорогами. Щёлкает всегда только один счётчик, но какой именно, зависит от обеих дорог сразу.', 'A photon meets a half-silvered mirror and has two roads ahead. Only one counter ever clicks, yet which one depends on both roads at once.'),
        change: L('Поверните стеклянную пластинку в дальнем плече. Нажмите на второй делитель, и он поднимется с пути. Опустите флажок в одно из плеч. Снизьте поток до одного фотона и следите за ним.', 'Turn the glass plate in the far arm. Press the second splitter and it lifts out of the way. Drop a flag into one of the arms. Lower the flow to one photon and follow it.'),
        observe: L('При нулевой фазе тёмный счётчик молчит. С флажком он иногда срабатывает, хотя колокольчик не звонил: значит, преграда обнаружена, а фотон её не коснулся. Без второго делителя фаза ни на что не влияет.', 'At zero phase the dark counter is silent. With a flag it sometimes clicks although the bell did not ring: the obstacle has been found, and the photon never touched it. Without the second splitter the phase does nothing.'),
        math: L('Амплитуды: отражение i√R, проход √T\nСветлый выход: |R·e^(iφ) + T|²\nТёмный выход: 4RT·sin²(φ/2)\nФлажок в плече, R = 1/2:\n  1/2 звонок, 1/4 и 1/4 счётчики\nДоля находок без касания\n  (флажок в дальнем плече): T/(1 + T)', 'Amplitudes: reflected i√R, passed √T\nBright exit: |R·e^(iφ) + T|²\nDark exit: 4RT·sin²(φ/2)\nFlag in an arm, R = 1/2:\n  1/2 bell, 1/4 and 1/4 counters\nShare found untouched\n  (flag in the far arm): T/(1 + T)'),
        limits: L('Зеркала и счётчики идеальны, волновой пакет короче плеча. Светящиеся сгустки в двух плечах показывают амплитуду вероятности, а не две половинки фотона: половинку никто никогда не ловил.', 'Mirrors and counters are ideal, the packet is shorter than an arm. The glowing lumps in both arms show the probability amplitude, not two halves of a photon: nobody has ever caught a half.'),
      },
      params: {
        phase: { type: 'number', label: L('Фаза', 'Phase'), min: 0, max: 360, default: 60, step: 1, unit: '°', digits: 0 },
        rate: { type: 'number', label: L('Фотонов в сек.', 'Photons / s'), min: 0.4, max: 2000, default: 1.2, log: true, digits: 1 },
        R: { type: 'number', label: L('Отражение', 'Reflected'), min: 0.05, max: 0.95, default: 0.5, digits: 2 },
        second: { type: 'bool', label: L('2-й делитель', '2nd splitter'), default: true },
        block: { type: 'enum', label: L('Флажок', 'Flag'), default: 'none', options: [{ value: 'none', label: L('нет', 'none') }, { value: 'upper', label: L('дальнее', 'far arm') }, { value: 'lower', label: L('ближнее', 'near arm') }] },
        scan: { type: 'bool', label: L('Обход фазы', 'Scan phase'), default: false },
        clear: { type: 'action', label: L('Обнулить', 'Clear'), color: 0x2f7f86 },
      },
    });
  }
  private get setup(): MachZehnder { return { R: this.num('R'), phase: (this.num('phase') * Math.PI) / 180, second: this.params.bool('second'), block: this.params.str('block') as Block }; }
  protected build(): void {
    const k = this.kit(), PX2 = 1.02, PZ = 0.5, TOP = 2.16; // gantry
    for (const x of [-PX2, PX2]) for (const z of [-PZ, PZ]) { k.box('enamelGreen', 0.06, TOP, 0.06, [x, TOP / 2, z], { bevel: 0.008 }); k.box('steelDark', 0.14, 0.02, 0.14, [x, 0.01, z], { bevel: 0.004 }); for (const q of [-1, 1]) k.hexBolt([x + q * 0.05, 0.02, z + 0.05], [0, 0, 0], 0.009); k.collider('box', [x, TOP / 2, z], [0.1, TOP, 0.1]); }
    for (const z of [-PZ, PZ]) k.box('enamelGreen', 2 * PX2 + 0.06, 0.07, 0.06, [0, TOP, z], { bevel: 0.008 }); for (const x of [-PX2, PX2]) { k.box('enamelGreen', 0.06, 0.07, 2 * PZ, [x, TOP, 0], { bevel: 0.008 }); k.box('enamelGreen', 0.05, 0.05, 2 * PZ, [x, 0.16, 0], { bevel: 0.006 }); }
    k.box('enamelGreen', 2 * PX2, 0.05, 0.05, [0, 0.16, -PZ], { bevel: 0.006 }); k.collider('box', [0, TY - 0.1, 0], [1.7, 0.3, 0.96]);
    k.label(L('ПОДВЕС ГАСИТ ДРОЖЬ ЗДАНИЯ', 'THE SUSPENSION ABSORBS THE TREMOR OF THE BUILDING'), [0, TOP, PZ + 0.031], 0.034, { font: 'serif', weight: 700 });
    for (const x of [-0.78, 0.78]) for (const z of [-0.4, 0.4]) {
      const b = TY + 0.04, p: [number, number, number][] = []; k.cyl('brass', 0.016, 0.03, [x, b + 0.015, z], { seg: 18 }); k.rod('steel', [x, b, z], [x, b + 0.42, z], 0.005); for (let i = 0; i <= 190; i++) { const a = (i / 190) * 12 * TAU; p.push([x + Math.cos(a) * 0.026, b + 0.42 + (i / 190) * 0.52, z + Math.sin(a) * 0.026]); }
      k.tube('steel', p, 0.0042, { sides: 6 }); k.rod('steel', [x, b + 0.94, z], [x, TOP, z * 1.25], 0.005); for (const y of [b + 0.42, b + 0.94]) k.cyl('brass', 0.032, 0.012, [x, y, z], { seg: 24 });
    }
    const W = 1.36, H = 0.46, SYY = 1.7; screenCase(k, W, H, [0, SYY, -0.46], [0.06, 0, 0], { mat: 'enamelBlack', depth: 0.08 }); for (const s of [-1, 1]) k.rod('steelDark', [s * 0.5, SYY, -0.5], [s * 0.5, TOP, -0.5], 0.012); this.addKit(k); this.screen = this.display(W, H, 1100, 12, [0, SYY, -0.46], [0.06, 0, 0]);
    this.optics(); this.lines = new Lines(420, { width: 0.011, minPx: 1.6 }); this.add(this.lines.mesh, this.slab); this.sparks = new Sparks(60); this.add(this.sparks.mesh, this.slab); this.defer(() => { this.lines.dispose(); this.sparks.dispose(); }); this.add(this.slab);
  }
  private optics(): void {
    const k = this.kit(), h = BY - TY, flat: [number, number, number] = [-Math.PI / 2, 0, 0], along: [number, number, number] = [0, 0, Math.PI / 2];
    k.block('marbleBlack', 1.74, 0.1, 0.96, [0, TY - 0.1, 0], { bevel: 0.01 }); k.box('brass', 1.755, 0.012, 0.975, [0, TY - 0.05, 0], { bevel: 0.003 }); for (const x of [-0.78, 0.78]) for (const z of [-0.4, 0.4]) k.cyl('brass', 0.036, 0.012, [x, TY + 0.006, z], { seg: 24 });
    const post = (x: number, z: number, top = 0.032) => { k.lathe('steelDark', [[0.036, 0], [0.036, 0.01], [0.012, 0.016], [0.009, 0.02], [0.009, h - top]], [x, TY, z], { seg: 24 }); };
    k.cyl('enamelBlack', 0.042, 0.26, [SRC - 0.06, BY, ZN], { r: along, seg: 36 }); for (const x of [-0.17, 0.06]) k.cyl('brass', 0.046, 0.02, [SRC - 0.06 + x, BY, ZN], { r: along, seg: 36 }); k.cyl('brass', 0.016, 0.05, [SRC + 0.09, BY, ZN], { r: along, seg: 24 }); for (const x of [-0.14, 0.02]) k.box('steelDark', 0.035, h - 0.03, 0.07, [SRC - 0.06 + x, TY + (h - 0.03) / 2, ZN]); k.label(L('ПО ОДНОМУ', 'ONE BY ONE'), [SRC - 0.06, BY + 0.0435, ZN], 0.022, { r: flat, weight: 700 });
    const glass = clearGlass(0x5d8c9a, { body: 0.1, rim: 0.45 }), film = clearGlass(0xa06a24, { body: 0.34, rim: 0.25 }); post(X1, ZN, 0.04); k.box(glass, 0.07, 0.07, 0.07, [X1, BY, ZN], { bevel: 0.002 }); k.box(film, 0.098, 0.069, 0.001, [X1, BY, ZN], { r: [0, -Math.PI / 4, 0], bevel: 0 }); k.box('steelDark', 0.084, 0.006, 0.084, [X1, BY - 0.038, ZN]);
    for (const [x, z] of [[X1, ZF], [X2, ZN]] as [number, number][]) { post(x, z, 0.045); const s = x < 0 ? 1 : -1, d = 0.01 * s; k.box('mirror', 0.09, 0.08, 0.006, [x, BY, z], { r: [0, -Math.PI / 4, 0], bevel: 0.001 }); k.box('brass', 0.1, 0.092, 0.012, [x - d, BY, z - d], { r: [0, -Math.PI / 4, 0], bevel: 0.003 }); }
    for (const [x, z, i] of [[OUT, ZF, 0], [X2, BACK, 1]] as [number, number, number][]) {
      const q = k.at(x, BY, z, 0, i ? Math.PI / 2 : 0, 0), lx = x + (i ? 0 : 0.03), lz = z - (i ? 0.03 : 0); q.cyl('steelDark', 0.037, 0.07, [0.03, 0, 0], { r: along, seg: 32 }); q.lathe('brass', [[0.02, -0.01], [0.042, -0.01], [0.042, 0.006], [0.02, 0.006]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg: 32 }); q.cyl('black', 0.02, 0.002, [-0.004, 0, 0], { r: along, seg: 24 });
      k.cyl('brass', 0.02, 0.018, [lx, BY + 0.044, lz], { seg: 24 }); k.sphere(this.lamps[i].m, 0.018, [lx, BY + 0.063, lz], 18); post(lx, lz, 0.037);
    }
    k.label(L('СВЕТЛЫЙ', 'BRIGHT'), [OUT + 0.01, TY + 0.0008, ZF + 0.075], 0.026, { r: flat, color: '#9fe8c4', weight: 700 }); k.label(L('ТЁМНЫЙ', 'DARK'), [X2 + 0.17, TY + 0.0008, BACK + 0.03], 0.026, { r: flat, color: '#ffb0a0', weight: 700 }); k.label(L('ФАЗА', 'PHASE'), [PX, TY + 0.0008, ZF + 0.12], 0.024, { r: flat, weight: 700 });
    { const g = k.at(PX, TY + 0.001, ZF, -Math.PI / 2, 0, 0); g.cyl('brass', 0.085, 0.008, [0, 0, 0.003], { r: [Math.PI / 2, 0, 0], seg: 56 }); ticks(g, 0.083, 36, [0, 0, 0.0074], { mat: 'black', major: 3 }); }
    k.rod('brass', [0.2, TY, -0.03], [0.2, TY + 0.25, -0.03], 0.005); k.rod('brass', [0.2, TY + 0.25, -0.03], [0.2, TY + 0.25, 0.045], 0.004); k.cyl('steelDark', 0.026, 0.01, [0.2, TY + 0.005, -0.03], { seg: 24 }); this.slab.add(k.build('slab'));
    const p = this.kit(); p.cyl('steelDark', 0.056, 0.012, [0, 0.014, 0], { seg: 40 }); p.knob('brassDark', 0.034, 0.02, [0, 0.02, 0]); p.box('ivory', 0.003, 0.001, 0.024, [0, 0.0206, 0.044], { bevel: 0 }); p.box(clearGlass(0x9fe0ff, { body: 0.28, rim: 0.6 }), 0.016, 0.085, 0.085, [0, h + 0.004, 0], { bevel: 0.001 }); p.box('brass', 0.022, 0.008, 0.09, [0, h - 0.042, 0], { bevel: 0.002 }); this.plate.add(p.build('plate')); this.plate.position.set(PX, TY, ZF); this.add(this.plate, this.slab);
    this.turnable(this.plate, 0.11, L('повернуть пластинку', 'turn the plate'), (r) => this.put('phase', (this.num('phase') + (r * 180) / Math.PI * 0.6 + 360) % 360));
    const c = this.kit(); c.box(glass, 0.07, 0.07, 0.07, [0, 0, 0], { bevel: 0.002 }); c.box(film, 0.098, 0.069, 0.001, [0, 0, 0], { r: [0, -Math.PI / 4, 0], bevel: 0 }); c.box('brass', 0.084, 0.008, 0.084, [0, -0.039, 0], { bevel: 0.002 }); c.cyl('steel', 0.009, 0.14, [0, -0.11, 0], { seg: 16 }); c.knob('brass', 0.014, 0.014, [0, 0.036, 0]); this.cube.add(c.build('cube')); this.cube.position.set(X2, BY, ZF); this.add(this.cube, this.slab);
    this.touch({ object: this.cube, radius: 0.07, cursor: 'press', hint: () => (this.params.bool('second') ? L('убрать второй делитель', 'take the second splitter out') : L('вернуть второй делитель', 'put the second splitter back')), onPress: () => this.put('second', !this.params.bool('second')) });
    for (const [z, v] of [[ZF, 'upper'], [ZN, 'lower']] as [number, Block][]) {
      const f = this.kit(); f.box('enamelRed', 0.006, 0.09, 0.08, [0, 0, 0], { bevel: 0.002 }); f.box('brass', 0.01, 0.1, 0.008, [0, 0, 0.044], { bevel: 0.002 }); f.sphere('brass', 0.009, [0, 0.056, 0.044], 14); const g = new THREE.Group(); g.add(f.build('flag')); g.position.set(0.2, TY + 0.006, z); this.add(g, this.slab); this.flags.push(g); const m = new THREE.Object3D(); m.position.set(0.2, TY + 0.06, z); this.add(m, this.slab);
      this.touch({ object: m, radius: 0.07, cursor: 'press', hint: () => (this.params.str('block') === v ? L('убрать флажок', 'take the flag away') : L('закрыть это плечо', 'close this arm')), onPress: () => this.put('block', this.params.str('block') === v ? 'none' : v) });
    }
    const b = this.kit(); b.lathe('brass', [[0.036, -0.05], [0.034, -0.044], [0.026, -0.03], [0.023, -0.012], [0.012, -0.001], [0, 0]], [0, 0, 0], { seg: 32 }); b.lathe('brass', [[0, -0.002], [0.011, -0.004], [0.021, -0.014], [0.033, -0.05]], [0, 0, 0], { seg: 32 }); b.sphere('steelDark', 0.007, [0, -0.048, 0], 12); this.bell.add(b.build('bell')); this.bell.position.set(0.2, TY + 0.25, 0.04); this.add(this.bell, this.slab);
  }
  private clear(): void { this.n = { bright: 0, dark: 0, lost: 0 }; for (const b of this.bins) b[0] = b[1] = 0; this.pulses.length = 0; this.screen?.invalidate(); }
  protected onParam(k: string): void { if (k === 'block' || k === 'second' || k === 'R') this.clear(); if (k === 'second' || k === 'block') this.ctx.audio.ui('switch', this.at(0.3, BY, 0)); }
  protected onAction(): void { this.clear(); }
  protected onReset(): void { this.clear(); this.next = 0.3; }
  protected getState(): unknown { return { n: [this.n.bright, this.n.dark, this.n.lost] }; }
  protected setState(v: any): void { if (Array.isArray(v?.n) && v.n.length === 3 && v.n.every(Number.isFinite)) this.n = { bright: v.n[0], dark: v.n[1], lost: v.n[2] }; }
  private decide(): Pulse['end'] { const p = exits(this.setup), u = Math.random(); return u < p.lost ? 'lost' : u < p.lost + p.dark ? 'dark' : 'bright'; }
  private register(e: Pulse['end'], quiet = false): void {
    this.n[e]++; const b = this.bins[Math.min(BINS - 1, Math.floor(((this.num('phase') % 360) / 360) * BINS))]; b[0]++; if (e === 'dark') b[1]++; if (e === 'lost') { this.ring = 1; if (!quiet) this.ctx.audio.blip(this.at(0.2, 1.2, 0.04), { freq: 2100, dur: 0.7, gain: 0.16 }); return; }
    this.lamps[e === 'bright' ? 0 : 1].level.value = 7; if (!quiet) this.ctx.audio.blip(this.at(0.5, 1, -0.3), { freq: e === 'bright' ? 1500 : 900, dur: 0.03, gain: 0.2, noise: true, q: 4 });
  }
  /** Distance along an arm where the flag stands. */
  private get blockAt(): number { return this.params.str('block') === 'upper' ? ZN - ZF + (0.2 - X1) : 0.2 - X1; }
  protected tick(dt: number): void {
    if (this.params.bool('scan')) this.put('phase', (this.num('phase') + dt * 24) % 360); const rate = this.num('rate'); this.sway += dt; this.ring *= Math.exp(-dt * 2.2); for (const l of this.lamps) l.level.value *= Math.exp(-dt * (rate > 20 ? 14 : 4));
    if (rate <= 4) { this.next -= dt; if (this.next <= 0) { this.next = 1 / rate; this.pulses.push({ s: -0.28, end: this.decide(), gone: false }); } }
    else { const n = poisson(rate * dt); for (let i = 0; i < n; i++) this.register(this.decide(), i > 0 || rate > 60); if (n && rate > 60 && Math.random() < 0.3) this.ctx.audio.blip(this.at(0.5, 1, -0.3), { freq: 1500, dur: 0.02, gain: 0.08, noise: true, q: 4 }); }
    const v = Math.max(0.75, rate * 0.7); for (const p of this.pulses) { const was = p.s; p.s += dt * v; if (p.end === 'lost' && was < this.blockAt && p.s >= this.blockAt) { p.gone = true; this.register('lost'); } if (p.end !== 'lost' && p.s >= 1.6) { p.gone = true; this.register(p.end); } if (p.s > 3) p.gone = true; } this.pulses = this.pulses.filter((p) => !p.gone);
  }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-9 * dt), m = this.setup, w = (z: number) => 0.0011 * Math.sin(this.sway * 1.7 + z); this.slab.position.set(w(0), w(2) * 0.7, w(4)); this.plate.rotation.y = -m.phase; this.cube.position.y += (BY + (m.second ? 0 : 0.14) - this.cube.position.y) * k;
    this.flags.forEach((f, j) => { const on = m.block === (j ? 'lower' : 'upper'); f.position.y += ((on ? BY : TY - 0.035) - f.position.y) * k; }); this.bell.rotation.x = Math.sin(this.sway * 26) * 0.35 * this.ring; this.bell.rotation.z = Math.cos(this.sway * 21) * 0.2 * this.ring;
    if (i.tier === 'far') return; const rate = this.num('rate'), base = rate <= 4 ? 0.09 : Math.min(1.1, 0.25 + 0.2 * Math.log10(rate)), T = 1 - m.R, e = exits(m), col = new THREE.Color(0x30f0b0), K = this.lines.begin(), arm = ZN - ZF + X2 - X1, stop = this.blockAt;
    // every stretch knows its distance from the first splitter and the probability of finding the photon there
    const run = (pts: [number, number][], s0: number, prob: (s: number, passed: boolean) => number) => {
      let s = s0; for (let q = 1; q < pts.length; q++) {
        const [ax, az] = pts[q - 1], [bx, bz] = pts[q], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 0.02); K.move(ax, BY, az);
        for (let j = 1; j <= n; j++) { const c = s + (l * (j - 0.5)) / n; let v = base * prob(c, false); for (const p of this.pulses) { const d = (c - p.s) / 0.085; if (Math.abs(d) < 3) v += 4 * prob(c, p.end !== 'lost' && p.s > stop) * Math.exp(-d * d) * (0.7 + 0.3 * Math.cos((c - p.s) * 130)); } K.color(col, v).to(ax + ((bx - ax) * j) / n, BY, az + ((bz - az) * j) / n); } s += l;
      }
    };
    const seen = (share: number, blocked: boolean, other: boolean) => (s: number, passed: boolean) => (blocked && s > stop ? 0 : passed && other && m.block !== 'none' ? 1 : share), keep = 1 - e.lost || 1, out = (q: number) => (_: number, passed: boolean) => (passed ? q / keep : q);
    run([[SRC + 0.115, ZN], [X1, ZN]], SRC + 0.115 - X1, () => 1); run([[X1, ZN], [X1, ZF], [X2, ZF]], 0, seen(m.R, m.block === 'upper', m.block === 'lower')); run([[X1, ZN], [X2, ZN], [X2, ZF]], 0, seen(T, m.block === 'lower', m.block === 'upper')); run([[X2, ZF], [OUT, ZF]], arm, out(e.bright)); run([[X2, ZF], [X2, BACK]], arm, out(e.dark)); K.end();
    let n = 0; for (const [j, x, z, y] of [[0, OUT + 0.03, ZF, BY + 0.063], [1, X2, BACK - 0.03, BY + 0.063]] as number[][]) { const l = this.lamps[j].level.value as number; if (l > 0.05) { this.sparks.set(n, x, y, z, 0.06); this.sparks.color(n++, this.lamps[j].tint.value, l * 0.22); } } this.sparks.count = n; this.sparks.flush();
    if (i.distance < 9) this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), i.distance < 7);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const m = this.setup, n = this.n, all = n.bright + n.dark + n.lost, s = H * 0.085, e = exits(m), th = [e.bright, e.dark, e.lost], cols: [string, number, string][] = [[t(L('светлый', 'bright')), n.bright, '#54e0a0'], [t(L('тёмный', 'dark')), n.dark, '#ff7a60'], [t(L('звонок', 'bell')), n.lost, '#ffc46a']];
    cols.forEach(([name, v, c], i) => {
      const x = W * (0.085 + i * 0.152), off = i === 2 && m.block === 'none', z = whole(v), q = Math.min(H * 0.2, (W * 0.14) / Math.max(1, z.length) / 0.62); g.globalAlpha = off ? 0.3 : 1; write(g, name, x, H * 0.12, s, c, 'center'); if (off) write(g, '0', x, H * 0.36, H * 0.18, INK.text, 'center', 'mono', 500); else nixie(g, z, x, H * 0.36, q);
      g.globalAlpha = off ? 0.3 : 1; write(g, all ? `${num((100 * v) / all, 1)} %` : '·', x, H * 0.59, s * 1.05, INK.white, 'center', 'mono', 500); write(g, `${num(100 * th[i], 1)} %`, x, H * 0.71, s * 0.95, INK.teal, 'center', 'mono', 500); g.globalAlpha = 1;
    });
    const hit = m.block !== 'none' && m.second, zero = Math.min(this.num('phase'), 360 - this.num('phase')) < 4; write(g, L('сверху измерено, снизу теория', 'upper: measured, lower: theory'), W * 0.237, H * 0.82, s * 0.8, 'rgba(223,233,220,.7)', 'center');
    if (hit) write(g, zero ? `${t(L('найдено без касания', 'found untouched'))}: ${num(100 * (n.dark / Math.max(1, n.dark + n.lost)), 0)} % (${num(100 * unseen(m), 0)} %)` : t(L('поставьте фазу на 0°', 'set the phase to 0°')), W * 0.237, H * 0.93, s * 0.9, INK.amber, 'center');
    const P = new Plot(g, { x: W * 0.54, y: H * 0.17, w: W * 0.44, h: H * 0.6 }, { min: 0, max: 360, ticks: 4, format: (v) => `${v}°` }, { min: 0, max: 1, ticks: 2 }).frame(t(L('доля тёмного счётчика', 'share of the dark counter')), s); P.fn((x) => exits({ ...m, phase: (x * Math.PI) / 180 }).dark, INK.teal, 3);
    this.bins.forEach(([a, b], i) => { if (!a) return; const x = ((i + 0.5) / BINS) * 360, y = b / a, d = Math.sqrt(Math.max(y * (1 - y), 0.25 / a) / a); g.strokeStyle = INK.amber; g.lineWidth = 2; g.beginPath(); g.moveTo(P.X(x), P.Y(Math.min(1, y + d))); g.lineTo(P.X(x), P.Y(Math.max(0, y - d))); g.stroke(); P.dot(x, y, INK.amber, H * 0.011); });
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(P.X(this.num('phase')), P.r.y); g.lineTo(P.X(this.num('phase')), P.r.y + P.r.h); g.stroke();
  }
}
