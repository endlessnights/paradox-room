import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { toHalf } from '../../science/diffraction';
import { HBAR, K2M, packetTransmission, speed, transmission, transmissionStack, Wave1D, waveNumber } from '../../science/schrodinger';
import { Lines } from '../../visual/lines';
import { INK, Plot, type Screen, screenCase } from '../../visual/screen';
import { clearGlass, Lab, lampMaterial, num, write } from './parts';

const { Fn, uniform, vec2, vec3, float, uv, texture, normalize, cross, transformNormalToView, varying, atan, cos, mix, smoothstep, select, sqrt } = TSL;
/** Table: metres per nanometre, length, depth, height of the top, metres per electronvolt. */
const MNM = 0.06, LEN = 2.4, DEP = 0.74, TOP = 0.84, EV = 0.14, Z1 = 0.36, NX = 512, ROWS = 96, X0 = -11, TEAL = 0x12b8c8, AMBER = 0xf08a1c;

/** An electron packet meets a wall: the numerical solution of the Schroedinger equation as a living relief, with its own past behind it. */
export class Tunnelling extends Lab {
  private wave = new Wave1D(1024, 51.2, 0.1); private data = new Uint16Array(NX * ROWS * 4); private tex!: THREE.DataTexture; private head = uniform(0); private frac = uniform(0); private mode = uniform(0); private headI = 0; private lastRow = 0; private env = 0; private phase: 'run' | 'hold' = 'run'; private hold = 0; private tEnd = 50; private h = 0.02; private exact = 0; private curve: number[] = [];
  private walls: THREE.Group[] = []; private caps: THREE.Group[] = []; private wire!: Lines; private screen!: Screen; private columns: THREE.Mesh[] = []; private lampT = lampMaterial(TEAL, 1.5); private lampR = lampMaterial(AMBER, 1.5); private TR = [0, 0]; private grip = new THREE.Group();
  constructor() {
    super({
      id: 'tunnelling', wing: 'quantum', title: L('Сквозь стену', 'Through the wall'), category: 'exact', size: { w: 3.0, d: 1.2, h: 1.7 }, spot: 0.3, console: { x: 1.95, z: 0.85, rot: -0.55 }, view: { x: 0.0, z: 1.55, look: 0.98 }, sound: { kind: 'deep', gain: 0.12, pitch: 1.2 },
      card: {
        summary: L('Электрону не хватает энергии, чтобы перепрыгнуть барьер, но часть волны оказывается по ту сторону. На этом работают туннельный микроскоп и память вашего телефона.', 'The electron has too little energy to jump the barrier, yet a part of the wave turns up on the far side. The tunnelling microscope and the memory of your phone work this way.'),
        change: L('Тяните латунную планку стеклянной стены вверх, вниз и в стороны: меняются её высота и толщина. Поставьте вторую стену, смените энергию и длину пакета.', 'Pull the brass cap of the glass wall up, down and sideways: its height and thickness change. Put up a second wall, change the energy and the length of the packet.'),
        observe: L('Бирюзовое течёт вправо, янтарное обратно, у стены они складываются в фиолетовый стоячий гребень. Толщина решает всё: лишние две десятых нанометра, и проходит в разы меньше. Выше барьера часть волны тоже отражается. За волной тянется рельеф её прошлого.', 'Teal flows to the right, amber back, at the wall they add up to a violet standing comb. Thickness decides: two more tenths of a nanometre and several times less gets through. Above the barrier a part is reflected too. The relief behind the wave is its past.'),
        math: L('iħ ∂ψ/∂t = −(ħ²/2m) ψ″ + V(x)ψ\nСтена V₀ толщиной a, E < V₀:\nT = 1 / (1 + V₀²·sh²(κa)\n        / (4E(V₀ − E)))\nκ = √(2m(V₀ − E))/ħ\nДля пакета T усреднено по энергиям', 'iħ ∂ψ/∂t = −(ħ²/2m) ψ″ + V(x)ψ\nWall V₀ of thickness a, E < V₀:\nT = 1 / (1 + V₀²·sinh²(κa)\n        / (4E(V₀ − E)))\nκ = √(2m(V₀ − E))/ħ\nFor a packet T is averaged over energies'),
        limits: L('Одно направление и один электрон без соседей. Высота рельефа: вероятность найти электрон, а не его высота полёта, отдельно от шкалы энергий стены. T и R считает и сетка, и формула: у одной стены расхождение меньше процентного пункта. Между двумя стенами часть волны к концу показа ещё мечется, и числа не сходятся на эту долю.', 'One direction and one electron without neighbours. The height of the relief is the chance to find the electron, not how high it flies, and it has nothing to do with the energy scale of the wall. T and R come both from the grid and from the formula: for one wall they differ by less than one percentage point. Between two walls a part of the wave is still rattling when the show ends, and the numbers differ by that share.'),
      },
      params: {
        E: { type: 'number', label: L('Энергия', 'Energy'), min: 0.3, max: 2.4, default: 0.9, unit: L('эВ', 'eV'), digits: 2 },
        V: { type: 'number', label: L('Высота стены', 'Wall height'), min: -1, max: 3, default: 1.25, unit: L('эВ', 'eV'), digits: 2 },
        a: { type: 'number', label: L('Толщина', 'Thickness'), min: 0.1, max: 2.5, default: 0.4, unit: L('нм', 'nm'), digits: 2 },
        walls: { type: 'enum', label: L('Стен', 'Walls'), default: 'one', options: [{ value: 'one', label: L('одна', 'one') }, { value: 'two', label: L('две', 'two') }] },
        gap: { type: 'number', label: L('Между ними', 'Gap'), min: 0.5, max: 5, default: 1.6, unit: L('нм', 'nm'), digits: 2 },
        sigma: { type: 'number', label: L('Длина пакета', 'Packet length'), min: 0.9, max: 3.2, default: 2.0, unit: L('нм', 'nm'), digits: 1 },
        show: { type: 'enum', label: L('Рельеф', 'Relief'), default: 'prob', options: [{ value: 'prob', label: L('|ψ|²', '|ψ|²') }, { value: 'amp', label: L('|ψ|', '|ψ|') }, { value: 're', label: L('Re ψ', 'Re ψ') }] },
        launch: { type: 'action', label: L('Пуск', 'Launch'), color: 0xa8321e },
      },
    });
  }
  private get two(): boolean { return this.params.str('walls') === 'two'; }
  /** Centres of the walls, nm. */
  private get centres(): number[] { const d = (this.num('gap') + this.num('a')) / 2; return this.two ? [-d, d] : [0]; }
  private T = (E: number): number => { const a = this.num('a'), V = this.num('V'); return this.two ? transmissionStack(E, [[V, a], [0, this.num('gap')], [V, a]]) : transmission(E, V, a); };

  /** Height above the table and shading data of a point: u along the table, v = age 0..1. */
  private field(u: N, v: N): N { const age = v.mul(ROWS - 3), f = this.frac, row = select(age.lessThan(f), this.head.sub(age.div(f.max(1e-3))), this.head.sub(1).sub(age.sub(f))); return texture(this.tex, vec2(u, row.add(0.5).div(ROWS)), 0); }
  private height(s: N): N { const p = s.x.max(0); return select(this.mode.lessThan(0.5), p.mul(0.78), select(this.mode.lessThan(1.5), sqrt(p).mul(0.4), s.y.mul(0.3).add(0.16))); }
  private look(m: THREE.MeshPhysicalNodeMaterial, s: N, shade: N): void {
    const ph = atan(s.z, s.y), w = s.w.div(s.x.max(1e-4)).clamp(-1, 1), teal = new THREE.Color(TEAL), amber = new THREE.Color(AMBER), k = smoothstep(0.0, 0.1, s.x), mid = vec3(0.2, 0.07, 0.42), c = mix(mix(mid, vec3(amber.r, amber.g, amber.b), w.negate().clamp(0, 1)), vec3(teal.r, teal.g, teal.b), w.clamp(0, 1)), stripe = cos(ph).mul(0.5).add(0.5).pow(1.5);
    const base = mix(vec3(0.012, 0.02, 0.03), c, k.mul(0.85)).mul(stripe.mul(0.6).mul(k).add(0.55)); m.colorNode = base; m.emissiveNode = c.mul(k).mul(stripe.mul(0.5).add(0.1)).mul(shade).mul(0.34).mul(GLOW); m.metalnessNode = float(0.25); m.roughnessNode = float(0.3); m.clearcoat = 0.6; m.clearcoatRoughness = 0.1;
  }
  protected build(): void {
    this.tex = new THREE.DataTexture(this.data, NX, ROWS, THREE.RGBAFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.wrapT = THREE.RepeatWrapping; this.tex.needsUpdate = true; this.defer(() => this.tex.dispose());
    const k = this.kit(), W = LEN + 0.16, D = DEP + 0.12, zc = Z1 - DEP / 2; // heavy instrument table on cast pedestals
    k.block('marbleBlack', W, 0.05, D, [0, TOP - 0.05, zc], { bevel: 0.01 }); k.box('brass', W + 0.012, 0.012, D + 0.012, [0, TOP - 0.056, zc], { bevel: 0.003 }); k.box('enamelGreen', W - 0.06, 0.12, D - 0.06, [0, TOP - 0.12, zc], { bevel: 0.012 });
    for (const s of [-1, 1]) { const x = s * 0.82; k.lathe('iron', [[0.24, 0], [0.24, 0.03], [0.16, 0.06], [0.07, 0.12], [0.06, 0.3], [0.085, 0.46], [0.07, 0.56], [0.16, 0.66], [0.16, 0.68]], [x, 0, zc], { seg: 40 }); k.lathe('brass', [[0.066, 0.29], [0.078, 0.3], [0.078, 0.31], [0.066, 0.32]], [x, 0, zc], { seg: 40 }); k.collider('cylinder', [x, 0.35, zc], [0.2, 0.7, 0.2]); } k.rod('iron', [-0.8, 0.2, zc], [0.8, 0.2, zc], 0.022, 16); k.collider('box', [0, TOP - 0.1, zc], [W, 0.22, D]);
    for (let n = -20; n <= 20; n += 1) k.box('ivory', n % 5 ? 0.0012 : 0.002, 0.0008, n % 5 ? 0.008 : 0.016, [n * MNM, TOP + 0.0006, Z1 + 0.022], { bevel: 0 }); for (const n of [-15, -10, -5, 5, 10, 15]) k.label(`${n}`.replace('-', '−'), [n * MNM, TOP + 0.0008, Z1 + 0.045], 0.018, { r: [-Math.PI / 2, 0, 0] }); k.label(L('нм', 'nm'), [1.16, TOP + 0.0008, Z1 + 0.045], 0.018, { r: [-Math.PI / 2, 0, 0] });
    // energy scale at the back right
    const sx = LEN / 2 + 0.04, sz = -0.36; k.box('brass', 0.02, 3.2 * EV, 0.008, [sx, TOP + 1.6 * EV, sz], { bevel: 0.002 }); for (let i = 0; i <= 15; i++) k.box('black', i % 5 ? 0.008 : 0.014, 0.0014, 0.001, [sx, TOP + (i / 5) * EV, sz + 0.0045], { bevel: 0 }); for (const e of [1, 2, 3]) k.label(L(`${e} эВ`, `${e} eV`), [sx - 0.016, TOP + e * EV + 0.012, sz + 0.006], 0.022, { align: 'right' });
    // two columns that fill with the reflected and the transmitted share
    const gl = clearGlass(0xb9d8dc, { body: 0.06, rim: 0.5 }); for (const s of [-1, 1]) { const x = s * (LEN / 2 + 0.2), z = 0.1; k.lathe('steelDark', [[0.11, 0], [0.11, 0.015], [0.04, 0.035], [0.022, 0.06], [0.022, 0.88]], [x, 0, z], { seg: 32 }); k.lathe('brass', [[0.045, 0.87], [0.05, 0.88], [0.05, 0.905], [0.036, 0.92], [0.036, 0.93]], [x, 0, z], { seg: 32 }); k.lathe(gl, [[0.032, 0.92], [0.032, 1.53]], [x, 0, z], { seg: 32 }); k.lathe('brass', [[0.034, 1.53], [0.042, 1.535], [0.042, 1.555], [0.02, 1.575], [0.012, 1.6], [0, 1.61]], [x, 0, z], { seg: 32 }); for (let i = 0; i <= 10; i++) k.torus('brass', 0.0325, i % 5 ? 0.0007 : 0.0014, [x, 0.93 + i * 0.06, z], { seg: 28, sides: 4 }); k.collider('cylinder', [x, 0.8, z], [0.08, 1.6, 0.08]); k.label(s < 0 ? L('ОТРАЗИЛОСЬ', 'REFLECTED') : L('ПРОШЛО', 'PASSED'), [x, 0.845, z + 0.04], 0.026, { font: 'serif', weight: 700, color: s < 0 ? '#ffb765' : '#7fe6ee' }); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 1, 28).translate(0, 0.5, 0), s < 0 ? this.lampR.m : this.lampT.m); m.position.set(x, 0.93, z); this.add(m); this.columns.push(m); }
    const SW = 1.62, SH = 0.31, sp: [number, number, number] = [0, 0.655, Z1 + 0.15], sr: [number, number, number] = [-0.62, 0, 0]; screenCase(k, SW, SH, sp, sr, { mat: 'enamelGreen' as 'enamelBlack', depth: 0.05 }); for (const s of [-1, 1]) k.extrude('iron', [[0, 0], [0.16, 0.03], [0.16, 0.06], [0, 0.16]], 0.02, [s * 0.6, 0.56, Z1 - 0.01], { r: [0, -Math.PI / 2, 0], bevel: 0.003 }); this.addKit(k); this.screen = this.display(SW, SH, 1000, 12, sp, sr);
    // the relief and its cut edge
    const g = new THREE.PlaneGeometry(1, 1, 400, 72), m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), P = Fn(([a, b]: N[]) => vec3(a.sub(0.5).mul(LEN), this.height(this.field(a, b)), float(Z1).sub(b.mul(DEP)))), u = uv().x, v = uv().y, p = P(u, v).toVar(), e = 1 / 512, q = 1 / 90; m.positionNode = p;
    const nn = normalize(cross(P(u.add(e), v).sub(P(u.sub(e), v)), P(u, v.add(q).min(1)).sub(P(u, v.sub(q).max(0))))); m.normalNode = normalize(varying(transformNormalToView(nn))); this.look(m, this.field(varying(u), varying(v)), smoothstep(1, 0.25, v).mul(0.9).add(0.1)); const relief = new THREE.Mesh(g, m); relief.position.y = TOP + 0.002; relief.frustumCulled = false; relief.receiveShadow = true; relief.castShadow = false; relief.name = 'relief'; this.add(relief);
    const g2 = new THREE.PlaneGeometry(1, 1, 420, 1), m2 = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }); m2.positionNode = vec3(u.sub(0.5).mul(LEN), this.height(this.field(u, float(0))).mul(v), float(Z1 + 0.0005)); m2.normalNode = vec3(0, 0, 1); this.look(m2, this.field(varying(u), float(0)), v.mul(1.2).add(0.8)); const edge = new THREE.Mesh(g2, m2); edge.position.y = TOP + 0.002; edge.frustumCulled = false; edge.name = 'edge'; this.add(edge);
    // glass walls with brass caps, and the wire at the height of the energy
    const wall = clearGlass(0x3f7d92, { body: 0.2, rim: 0.45 }); for (let i = 0; i < 2; i++) { const G = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, DEP + 0.06), wall); b.name = 'wall'; b.renderOrder = 5; G.add(b); const c = this.kit(); c.box('brass', 1, 0.014, DEP + 0.075, [0, 0, 0], { bevel: 0.003 }); const cap = new THREE.Group(); cap.add(c.build('cap')); G.add(cap); G.position.set(0, TOP, Z1 - DEP / 2); this.add(G); this.walls.push(G); this.caps.push(cap); }
    const h = this.kit(); h.sphere('enamelRed', 0.019, [0, 0, 0], 20); h.cyl('brass', 0.008, 0.02, [0, -0.016, 0], { seg: 14 }); this.grip.add(h.build('grip')); this.grip.position.set(0, TOP + 0.2, Z1 + 0.03); this.add(this.grip); let gx = 0, ga = 0.4;
    this.handle(this.grip, 'xy', 0.05, L('высота и толщина стены', 'height and thickness of the wall'), (p2) => { this.put('V', (p2.y - TOP - 0.03) / EV); this.put('a', ga + ((p2.x - gx) / MNM) * 2); }, { onPress: () => { gx = this.grip.position.x; ga = this.num('a'); } });
    this.wire = new Lines(6, { width: 0.0035, minPx: 1.5 }); this.add(this.wire.mesh); this.defer(() => this.wire.dispose()); this.start(); this.env = 0;
  }
  private start(): void {
    const E = this.num('E'), a = this.num('a'); this.wave.setBarriers(this.centres.map((c) => [c, a, this.num('V')])); this.wave.packet(X0, this.num('sigma'), E); this.tEnd = 27 / speed(E); this.h = Math.min(0.036, Math.max(0.012, this.tEnd / 2400)); this.phase = 'run'; this.hold = 0; this.lastRow = 0;
    this.exact = packetTransmission(E, this.num('sigma'), this.T); this.curve = Array.from({ length: 261 }, (_, i) => this.T(0.01 + (i / 260) * 3)); this.screen?.invalidate();
  }
  protected onParam(k: string): void { if (k === 'show') { this.mode.value = ['prob', 'amp', 're'].indexOf(this.params.str('show')); return; } this.start(); }
  protected onAction(): void { this.start(); this.env = 0; this.ctx.audio.blip(this.at(-0.7, TOP, 0), { freq: 180, dur: 0.3, gain: 0.25, slide: 2 }); }
  protected onReset(): void { this.mode.value = 0; this.start(); this.env = 0; }
  /** Writes the present state into the newest row of the history. */
  private store(advance: boolean): void {
    if (advance) this.headI = (this.headI + 1) % ROWS; const { re, im, n, dx } = this.wave, o = this.headI * NX * 4, k = this.env, i0 = n / 2 - (LEN / MNM / 2) / dx, d = LEN / MNM / NX / dx, v0 = waveNumber(this.num('E')) * 2 * dx, A = this.data;
    for (let j = 0; j < NX; j++) { const f = i0 + (j + 0.5) * d - 0.5, i = Math.floor(f), w = f - i, a = re[i] * (1 - w) + re[i + 1] * w, b = im[i] * (1 - w) + im[i + 1] * w, rho = (re[i] ** 2 + im[i] ** 2) * (1 - w) + (re[i + 1] ** 2 + im[i + 1] ** 2) * w, da = re[i + 1] - re[i - 1], db = im[i + 1] - im[i - 1], cur = (a * db - b * da) / v0, q = o + j * 4; A[q] = toHalf(rho * k); A[q + 1] = toHalf(a * k); A[q + 2] = toHalf(b * k); A[q + 3] = toHalf(cur * k); }
    this.tex.needsUpdate = true;
  }
  protected tick(dt: number): void {
    if (this.phase === 'run') {
      this.env = Math.min(1, this.env + dt * 2.5); let n = Math.max(1, Math.round((dt * this.tEnd) / 10 / this.h)); n = Math.min(n, 40); for (let i = 0; i < n; i++) this.wave.step(this.h);
      if (this.wave.time > this.tEnd) { this.phase = 'hold'; this.hold = 0; } else { const step = this.tEnd / 118; let adv = false; if (this.wave.time - this.lastRow > step) { this.lastRow += step; if (this.wave.time - this.lastRow > step) this.lastRow = this.wave.time; adv = true; } this.frac.value = Math.min(1, (this.wave.time - this.lastRow) / step); this.store(adv); }
    } else { this.hold += dt; if (this.hold > 1.6) { this.env = Math.max(0, this.env - dt * 2); this.store(false); if (this.env === 0) this.start(); } }
    this.head.value = this.headI; const c = this.centres, a = this.num('a'); this.TR = [this.wave.probability(-99, c[0] - a / 2) + this.wave.lostLeft, this.wave.probability(c[c.length - 1] + a / 2, 99) + this.wave.lostRight];
  }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-10 * dt), V = this.num('V'), a = this.num('a') * MNM, E = this.num('E'), c = this.centres, hv = Math.max(0.004, Math.abs(V) * EV); this.walls.forEach((w, j) => { w.visible = j < c.length; if (!w.visible) return; w.position.x = c[j] * MNM; const b = w.children[0]; b.scale.set(a, hv, 1); b.position.y = V >= 0 ? hv / 2 : -hv / 2 - 0.01; b.visible = V > 0; this.caps[j].scale.x = a + 0.012; this.caps[j].position.y = V >= 0 ? hv + 0.007 : 0.008; });
    this.grip.position.x = c[c.length - 1] * MNM; this.grip.position.y = TOP + 0.03 + Math.max(0, V) * EV; const y = TOP + E * EV; this.wire.begin().color(0xff4a3a, 0.9).move(-LEN / 2, y, -0.36).to(LEN / 2 + 0.03, y, -0.36).end();
    const sum = this.TR[0] + this.TR[1] || 1, near = this.wave.time > this.tEnd * 0.5; this.columns.forEach((m, j) => { const q = j ? this.TR[1] : near ? this.TR[0] / Math.max(sum, 0.5) : this.TR[0]; m.scale.y += (Math.max(0.0015, 0.6 * Math.min(1, q)) - m.scale.y) * k; }); this.lampT.level.value = 0.4; this.lampR.level.value = 0.4;
    if (i.distance < 8) this.screen.draw(dt, (g, w, h) => this.paint(g, w, h), i.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const s = h * 0.115, E = this.num('E'), V = this.num('V'), done = this.phase === 'hold' || this.wave.time > this.tEnd * 0.86, T = this.TR[1], R = this.TR[0], Xt = 1 - this.exact; write(g, L('прошло', 'passed'), w * 0.02, h * 0.14, s, '#6fdfe8'); write(g, L('отразилось', 'reflected'), w * 0.23, h * 0.14, s, INK.amber); write(g, `${num(100 * T, T < 0.1 ? 2 : 1)} %`, w * 0.02, h * 0.38, s * 1.9, done ? INK.white : '#8ea3a0', 'left', 'mono', 500); write(g, `${num(100 * R, 1)} %`, w * 0.23, h * 0.38, s * 1.9, done ? INK.white : '#8ea3a0', 'left', 'mono', 500);
    write(g, `${t(L('формула', 'formula'))}: ${num(100 * this.exact, this.exact < 0.1 ? 2 : 1)} %`, w * 0.02, h * 0.6, s * 0.95, INK.teal); write(g, `${num(100 * Xt, 1)} %`, w * 0.23, h * 0.6, s * 0.95, INK.teal); write(g, `t = ${num(this.wave.time, 1)} ${t(L('фс', 'fs'))}   v = ${num(speed(E) * 1000, 0)} ${t(L('км/с', 'km/s'))}`, w * 0.02, h * 0.78, s * 0.9); const deep = V > E ? 1 / Math.sqrt((V - E) / K2M) : 0;
    write(g, deep ? `${t(L('глубина проникновения', 'penetration depth'))}: ${num(deep, 2)} ${t(L('нм', 'nm'))}` : t(L('энергии хватает, но отражение остаётся', 'enough energy, yet some is reflected')), w * 0.02, h * 0.92, s * 0.9, INK.text); const P = new Plot(g, { x: w * 0.56, y: h * 0.16, w: w * 0.42, h: h * 0.6 }, { min: 0, max: 3, ticks: 6, label: t(L('энергия, эВ', 'energy, eV')), format: (v) => num(v, 1) }, { min: 0, max: 1, ticks: 2 }).frame(t(L('доля прошедших', 'share that passes')), h * 0.085);
    if (V > 0) { g.fillStyle = 'rgba(120,190,220,.12)'; g.fillRect(P.X(0), P.r.y, P.X(Math.min(3, V)) - P.X(0), P.r.h); } const k0 = waveNumber(E), sk = 1 / (2 * this.num('sigma')); P.clip(() => { g.fillStyle = 'rgba(255,110,80,.38)'; g.beginPath(); g.moveTo(P.X(0), P.Y(0)); for (let i = 0; i <= 160; i++) { const e = (i / 160) * 3, d = (waveNumber(e) - k0) / sk; g.lineTo(P.X(e), P.Y(0.75 * Math.exp(-0.5 * d * d))); } g.lineTo(P.X(3), P.Y(0)); g.fill(); }); P.line(261, (i) => [0.01 + (i / 260) * 3, this.curve[i]], '#6fdfe8', 3); P.dot(E, this.T(E), INK.white, h * 0.018); void HBAR;
  }
}
