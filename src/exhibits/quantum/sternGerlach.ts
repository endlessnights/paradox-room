import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { again, beamSpeed, deflection, KB, moment, passed, SILVER } from '../../science/sternGerlach';
import { poisson } from '../../science/doubleSlit';
import { Lines, Sparks } from '../../visual/lines';
import { INK, type Screen, screenCase } from '../../visual/screen';
import { coil, HitPlate, Lab, lampMaterial, num, phosphor, porthole, TAU, ticks, whole, write } from './parts';

const { uniform } = TSL;
const BY = 1.2, XS = [-0.78, 0.12, 1.02], OVEN = -1.62, PLATE = 1.72, HALF = 0.17, STOP = 0.4, RAD = Math.PI / 180, DISC = 0.34, DP: [number, number, number] = [1.98, 1.36, 0.28];
/** Standard shift of the plate picture: 1300 K and 1000 T/m give 0.45 of the disc radius. */
const V0 = Math.sqrt((4 * KB * 1300) / SILVER), NORM = 0.45 / deflection(1, 1000, 0.035, 0.1, V0);
const CRADLE: [number, number][] = [...Array.from({ length: 25 }, (_, i) => [0.305, (200 + (i * 140) / 24) * RAD]), ...Array.from({ length: 25 }, (_, i) => [0.34, (340 - (i * 140) / 24) * RAD])].map(([r, a]) => [Math.cos(a) * r, Math.sin(a) * r]);
interface Atom { x: number; n: number; sign: number; kick: number; stop: number }

/** Silver beam through up to three shaped magnets that turn about the beam; the plate shows two spots or a classical smear. */
export class SternGerlach extends Lab {
  private plate = new HitPlate(200, 200); private rings: THREE.Group[] = []; private coils = [0, 1, 2].map(() => lampMaterial(0xffa040, 0)); private fire = lampMaterial(0xff7a28, 2); private lines!: Lines; private sparks!: Sparks; private screen!: Screen; private atoms: Atom[] = []; private count = [0, 0, 0, 0, 0]; private shown = 0; private next = 0; private click = 0;
  constructor() {
    super({
      id: 'stern-gerlach', wing: 'quantum', title: L('Опыт Штерна и Герлаха', 'The Stern and Gerlach experiment'), category: 'simplified', size: { w: 4.5, d: 1.1, h: 1.9 }, spot: 0.35, console: { x: -1.75, z: 1.15, rot: 0.5 }, view: { x: 0.05, z: 2.35, look: 1.2 }, sound: { kind: 'hum', gain: 0.18, pitch: 0.7 },
      card: {
        summary: L('Атомы серебра, как крошечные магниты, летят сквозь неоднородное поле. Вместо размытой полосы на пластине два пятна: спин отвечает только «да» или «нет», под каким бы углом его ни спросили.', 'Silver atoms, tiny magnets, fly through an uneven field. Instead of a smear the plate shows two spots: spin answers only “yes” or “no”, at whatever angle it is asked.'),
        change: L('Поворачивайте магниты вокруг луча за обод. Добавьте второй и третий. Переключите атомы на «стрелки компаса», чтобы увидеть, чего ждали физики до 1922 года.', 'Turn the magnets about the beam by their rims. Add a second and a third one. Switch the atoms to “compass needles” to see what physicists expected before 1922.'),
        observe: L('Два магнита 0° и 180°: не проходит ничего. Вставьте между ними третий под 90°, и луч появляется снова: средний вопрос стёр ответ на первый. Горячая печь: атомы быстрее, пятна ближе.', 'Two magnets at 0° and 180°: nothing gets through. Put a third one at 90° between them and the beam is back: the middle question has wiped out the first answer. A hotter oven gives faster atoms and closer spots.'),
        math: L('Сила: F = ±μ_Б · ∂B/∂z\nОтклонение: μ_Б·G·l(l/2 + D)/(m·v²)\nПосле «+» вдоль a, вопрос вдоль b:\n  P(+) = cos²(Δ/2)\nЦепь 0°, 90°, 180°: ½·½·½ = 1/8\nСтрелка компаса: любой cos α', 'Force: F = ±μ_B · ∂B/∂z\nShift: μ_B·G·l(l/2 + D)/(m·v²)\nAfter “+” along a, asked along b:\n  P(+) = cos²(Δ/2)\nChain 0°, 90°, 180°: ½·½·½ = 1/8\nCompass needle: any cos α'),
        limits: L('Вероятности точные, скорости взяты из теплового распределения в печи. Отклонение на пластине увеличено примерно в 300 раз, а расхождение лучей между магнитами нарисовано. После каждого магнита нижний луч задержан заслонкой, верхний возвращён на ось.', 'The probabilities are exact, the speeds come from the thermal distribution of the oven. The shift on the plate is enlarged about 300 times, the split between the magnets is drawn. After each magnet the lower beam is stopped and the upper one is led back to the axis.'),
      },
      params: {
        n: { type: 'number', label: L('Магнитов', 'Magnets'), min: 1, max: 3, default: 1, step: 1, digits: 0 },
        a1: { type: 'number', label: L('Угол 1', 'Angle 1'), min: -180, max: 180, default: 0, step: 5, unit: '°', digits: 0 },
        a2: { type: 'number', label: L('Угол 2', 'Angle 2'), min: -180, max: 180, default: 90, step: 5, unit: '°', digits: 0 },
        a3: { type: 'number', label: L('Угол 3', 'Angle 3'), min: -180, max: 180, default: 180, step: 5, unit: '°', digits: 0 },
        G: { type: 'number', label: L('Градиент', 'Gradient'), min: 0, max: 1800, default: 1200, step: 10, unit: L('Тл/м', 'T/m'), digits: 0 },
        T: { type: 'number', label: L('Печь', 'Oven'), min: 900, max: 2000, default: 1300, step: 10, unit: 'K', digits: 0 },
        atoms: { type: 'enum', label: L('Атомы', 'Atoms'), default: 'spin', options: [{ value: 'spin', label: L('спин', 'spin') }, { value: 'needle', label: L('стрелки', 'needles') }] },
        rate: { type: 'number', label: L('Атомов в сек.', 'Atoms / s'), min: 2, max: 3000, default: 260, log: true, digits: 0 },
        clear: { type: 'action', label: L('Новая пластина', 'New plate'), color: 0x2f7f86 },
      },
    });
  }
  private get n(): number { return Math.round(this.num('n')); } private ang(i: number): number { return this.num(`a${i + 1}`) * RAD; } private get classical(): boolean { return this.params.str('atoms') === 'needle'; }
  protected build(): void {
    const k = this.kit(), side: [number, number, number] = [0, 0, Math.PI / 2], front: [number, number, number] = [Math.PI / 2, 0, 0];
    // rail bed
    k.box('enamelBlack', 3.9, 0.1, 0.3, [0.05, 0.72, 0], { bevel: 0.012 }); for (const z of [-0.1, 0.1]) k.box('steel', 3.86, 0.02, 0.03, [0.05, 0.78, z], { bevel: 0.004 }); k.box('brass', 3.91, 0.012, 0.31, [0.05, 0.675, 0], { bevel: 0.003 }); for (const x of [-1.5, 0.05, 1.6]) { k.extrude('iron', [[-0.2, 0], [0.2, 0], [0.18, 0.05], [0.07, 0.14], [0.055, 0.5], [0.13, 0.67], [-0.13, 0.67], [-0.055, 0.5], [-0.07, 0.14], [-0.18, 0.05]], 0.1, [x - 0.05, 0, 0], { r: [0, Math.PI / 2, 0], bevel: 0.008 }); k.collider('box', [x, 0.35, 0], [0.14, 0.7, 0.4]); } k.collider('box', [0.05, 0.95, 0], [3.9, 0.6, 0.4]);
    k.box('brassDark', 1.0, 0.06, 0.006, [0.05, 0.725, 0.152], { bevel: 0.002 }); k.label(L('О. ШТЕРН, В. ГЕРЛАХ · ФРАНКФУРТ, 1922', 'O. STERN, W. GERLACH · FRANKFURT, 1922'), [0.05, 0.725, 0.1556], 0.036, { font: 'serif', weight: 700 });
    // oven with a glowing window
    const o = k.at(OVEN, BY, 0); o.cyl('iron', 0.19, 0.4, [0, 0, 0], { r: side, seg: 56 }); for (const x of [-0.17, 0, 0.17]) o.cyl('brassDark', 0.2, 0.03, [x, 0, 0], { r: side, seg: 56 }); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; o.cyl('steelDark', 0.012, 0.43, [0, Math.cos(a) * 0.205, Math.sin(a) * 0.205], { r: side, seg: 10 }); } porthole(o, 0.062, [0.085, 0, 0.187], [0, 0, 0]); o.cyl(this.fire.m, 0.06, 0.004, [0.085, 0, 0.182], { r: front, seg: 32 }); o.lathe('brass', [[0.02, 0.2], [0.06, 0.2], [0.05, 0.235], [0.024, 0.25], [0.02, 0.27], [0.011, 0.27]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg: 32 }); o.box('iron', 0.34, 0.24, 0.22, [0, -0.3, 0], { bevel: 0.01 }); o.label(L('ПЕЧЬ · СЕРЕБРО', 'OVEN · SILVER'), [0, -0.3, 0.1115], 0.036, { font: 'serif', weight: 700 }); for (const z of [-0.1, 0.1]) o.tube('copper', [[-0.2, 0.05, z], [-0.28, 0.05, z], [-0.3, -0.2, z], [-0.24, -0.42, z]], 0.01, { smooth: 18 });
    // stands, stop plates, brackets of the magnets
    XS.forEach((x, i) => { const q = k.at(x, BY, 0); q.box('steelDark', 0.4, 0.05, 0.34, [0, -0.385, 0], { bevel: 0.006 }); for (const s of [-1, 1]) { q.extrude('iron', CRADLE, 0.04, [s * (HALF - 0.035) - 0.02, 0, 0], { r: [0, Math.PI / 2, 0], bevel: 0.004 });  }
      q.box('steelDark', 0.016, 0.16, 0.16, [STOP, 0, 0], { bevel: 0.003 }); q.box('black', 0.018, 0.02, 0.06, [STOP, 0, 0], { bevel: 0 }); q.cyl('brass', 0.009, 0.36, [STOP, -0.24, 0], { seg: 14 }); q.box('brass', 0.05, 0.02, 0.12, [STOP, -0.405, 0], { bevel: 0.004 }); q.cyl('brass', 0.022, 0.02, [0, -0.345, 0.172], { r: front, seg: 22 }); q.sphere(this.coils[i].m, 0.013, [0, -0.345, 0.184], 14); q.label(`${i + 1}`, [0.07, -0.347, 0.1515], 0.05, { font: 'serif', weight: 700 }); });
    // end flange and the picture of the plate turned to the visitor
    k.cyl('brass', 0.11, 0.03, [PLATE, BY, 0], { r: side, seg: 44 }); k.cyl('glassFrosted', 0.09, 0.034, [PLATE, BY, 0], { r: side, seg: 40 }); k.cyl('steelDark', 0.014, 0.36, [PLATE, BY - 0.24, 0], { seg: 16 }); k.lathe('steelDark', [[0.2, 0], [0.2, 0.02], [0.06, 0.04], [0.026, 0.07], [0.026, DP[1] - DISC - 0.03]], [DP[0], 0, DP[2] - 0.04], { seg: 36 }); k.collider('cylinder', [DP[0], 0.7, DP[2]], [0.16, 1.4, 0.16]); const ry = -0.32, d = k.at(DP[0], DP[1], DP[2], 0, ry, 0);
    d.lathe('brass', [[DISC, -0.02], [DISC + 0.04, -0.02], [DISC + 0.045, 0], [DISC + 0.035, 0.02], [DISC, 0.016]], [0, 0, 0], { r: front, seg: 88 }); d.cyl('enamelBlack', DISC + 0.01, 0.012, [0, 0, -0.014], { r: front, seg: 64 }); ticks(d, DISC + 0.034, 36, [0, 0, 0.0195], { mat: 'black', major: 9, len: 0.012 }); k.tube('brass', [[PLATE + 0.02, BY, 0], [PLATE + 0.14, BY + 0.02, 0.02], [DP[0] - 0.05, DP[1] - 0.05, DP[2] - 0.12], [DP[0], DP[1], DP[2] - 0.04]], 0.012, { smooth: 20 }); d.box('walnut', 0.44, 0.06, 0.03, [0, -DISC - 0.085, 0.0], { bevel: 0.008 }); d.label(L('ПЛАСТИНА, УВЕЛИЧЕНО', 'THE PLATE, ENLARGED'), [0, -DISC - 0.085, 0.0155], 0.036, { font: 'serif', weight: 700 });
    const W = 1.3, H = 0.27, sp: [number, number, number] = [-0.95, 0.62, 0.33], sr: [number, number, number] = [-0.5, 0, 0]; screenCase(k, W, H, sp, sr, { mat: 'enamelBlack', depth: 0.05 }); for (const s of [-1, 1]) k.rod('iron', [sp[0] + s * 0.5, 0.6, 0.3], [sp[0] + s * 0.5, 0.7, 0.1], 0.014); this.addKit(k); this.screen = this.display(W, H, 1050, 10, sp, sr);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(DISC, 72), phosphor(this.plate, uniform(new THREE.Color(0xa9c8ff)), { base: 0x060a0c })); const h = new THREE.Group(); h.position.set(...DP); h.rotation.y = ry; h.add(disc); this.add(h); this.defer(() => this.plate.dispose()); XS.forEach((x, i) => this.magnet(x, i));
    this.lines = new Lines(260, { width: 0.006, minPx: 1.3 }); this.add(this.lines.mesh); this.sparks = new Sparks(240); this.add(this.sparks.mesh); this.defer(() => { this.lines.dispose(); this.sparks.dispose(); });
  }
  /** Yoke with a wedge above a groove, two coils, all of it turning inside the stand. */
  private magnet(x: number, i: number): void {
    const g = new THREE.Group(), k = this.kit(), L2 = HALF * 2, turn: [number, number, number] = [0, Math.PI / 2, 0];
    for (const q of [-1, 1]) k.lathe('enamelRed', [[0.236, -0.022], [0.296, -0.022], [0.3, -0.016], [0.3, 0.016], [0.296, 0.022], [0.236, 0.022], [0.236, -0.022]], [q * (HALF - 0.035), 0, 0], { r: [0, 0, -Math.PI / 2], seg: 64, crease: 40 }); for (const q of [-1, 1]) k.box('enamelRed', L2 - 0.08, 0.045, 0.13, [0, q * 0.266, 0], { bevel: 0.006 });
    k.extrude('steel', [[-0.055, 0.15], [0.055, 0.15], [0.055, 0.075], [0.008, 0.026], [-0.008, 0.026], [-0.055, 0.075]], L2 - 0.04, [-(L2 - 0.04) / 2, 0, 0], { r: turn, bevel: 0.002 }); k.extrude('steel', [[-0.055, -0.15], [-0.055, -0.03], [-0.024, -0.03], [-0.02, -0.052], [0.02, -0.052], [0.024, -0.03], [0.055, -0.03], [0.055, -0.15]], L2 - 0.04, [-(L2 - 0.04) / 2, 0, 0], { r: turn, bevel: 0.002 });
    for (const s of [-1, 1]) { k.box('steel', L2 - 0.1, 0.1, 0.1, [0, s * 0.195, 0], { bevel: 0.004 }); coil(k.at(0, s * 0.187, 0), 0.05, 0.108, 0.085, { turns: 6, seg: 28 }); } for (const s of [-1, 1]) { k.box('brass', 0.03, 0.03, 0.02, [s * 0.1, 0.302, 0], { bevel: 0.004 }); } k.box('brass', 0.2, 0.008, 0.012, [0, 0.303, 0], { bevel: 0.002 }); k.label('N', [0, 0.11, 0.0562], 0.05, { weight: 700, color: '#2a1808' }); k.label('S', [0, -0.11, 0.0562], 0.05, { weight: 700, color: '#2a1808' });
    g.add(k.build('magnet')); g.position.set(x, BY, 0); this.add(g); this.rings.push(g); const key = `a${i + 1}`; this.turnable(g, 0.3, L('повернуть магнит', 'turn the magnet'), (r) => { if (i >= this.n) this.put('n', i + 1); let v = this.num(key) + (r / RAD) * 0.7; if (v > 180) v -= 360; if (v < -180) v += 360; this.put(key, v); }, { step: 0.125 });
  }
  private clear(): void { this.plate.clear(); this.count.fill(0); this.atoms.length = 0; this.screen?.invalidate(); }
  protected onParam(k: string): void { if (k !== 'rate') this.clear(); }
  protected onAction(): void { this.clear(); }
  protected onReset(): void { this.clear(); }
  /** One atom from the oven: how far it gets and where it lands. Returns the index of the plate that stopped it. */
  private fly(): { stop: number; m: number } {
    const N = this.n, G = this.num('G'), cl = this.classical; this.count[0]++; let mz = 0; const spin = cl ? (() => { const c = 2 * Math.random() - 1, p = Math.random() * TAU, s = Math.sqrt(1 - c * c); return [c, s * Math.cos(p)]; })() : null; // needle: components along z and y, kept by the field
    for (let i = 0; i < N; i++) { const a = this.ang(i); if (G < 1) mz = 0; else if (spin) mz = spin[0] * Math.cos(a) + spin[1] * Math.sin(a); else mz = i === 0 ? moment(false) : Math.random() < again(a - this.ang(i - 1)) ? 1 : -1; if (i < N - 1 && G >= 1) { if (mz <= 0) return { stop: i, m: mz }; this.count[i + 1]++; } else if (i < N - 1) this.count[i + 1]++; }
    const v = beamSpeed(this.num('T')), s = deflection(mz, G, 0.035, 0.1, v) * NORM, a = this.ang(N - 1), gx = 0.042 * Math.sqrt(-2 * Math.log(1 - Math.random())), ga = Math.random() * TAU, px = s * Math.sin(a) + gx * Math.cos(ga), py = s * Math.cos(a) + gx * Math.sin(ga); if (mz > 0) this.count[4]++; if (Math.hypot(px, py) < 0.98) this.plate.hit(0.5 + px / 2, 0.5 + py / 2); this.count[N]++; return { stop: 9, m: mz };
  }
  protected tick(dt: number): void {
    const n = poisson(this.num('rate') * dt); this.next -= dt; for (let i = 0; i < n; i++) { const r = this.fly(); if (this.next <= 0 && this.atoms.length < 200) { this.next = 0.014; this.atoms.push({ x: OVEN + 0.27, n: 0, sign: r.m, kick: (Math.random() - 0.5) * 0.012, stop: r.stop }); } } if (n && this.time - this.click > 0.09) { this.click = this.time; this.ctx.audio.blip(this.at(PLATE, BY, 0), { freq: 3100, dur: 0.01, gain: 0.05, noise: true, q: 6 }); }
    for (const a of this.atoms) a.x += dt * 1.9; this.atoms = this.atoms.filter((a) => a.x < (a.stop < 9 ? XS[a.stop] + STOP - 0.01 : PLATE));
  }
  /** Drawn distance from the axis behind magnet i for a moment m, at x. */
  private off(x: number, i: number, m: number, last: boolean): number { const u = x - (XS[i] - HALF); if (u <= 0) return 0; const g = Math.min(1.4, this.num('G') / 1200) * Math.sqrt(1300 / this.num('T')) ** 2, w = u < 2 * HALF ? (u * u) / (4 * HALF) : u - HALF; let d = 0.16 * g * m * w; if (!last && m > 0 && u > HALF + STOP * 0.55) { const q = Math.min(1, (u - HALF - STOP * 0.55) / 0.16); d *= 1 - q * q * (3 - 2 * q); } return d; }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-9 * dt), N = this.n, G = this.num('G'); this.rings.forEach((g, j) => { let d = this.ang(j) - g.rotation.x; d -= Math.round(d / TAU) * TAU; g.rotation.x += d * k; this.coils[j].level.value += ((j < N && G > 1 ? 1.4 : 0) - this.coils[j].level.value) * k; }); this.fire.level.value = 0.5 + ((this.num('T') - 900) / 1100) * 1.6; this.shown += dt; if (i.tier === 'far' && i.distance > 14) return; this.plate.flush(dt, 9);
    const K = this.lines.begin(), c = new THREE.Color(0x8fb4ff), cl = this.classical, pos = (x: number, j: number, d: number): [number, number, number] => [x, BY + d * Math.cos(this.ang(j)), d * Math.sin(this.ang(j))], arc = (j: number, m: number, x0: number, x1: number, b: number) => { for (let q = 0; q <= 12; q++) { const x = x0 + ((x1 - x0) * q) / 12, p = pos(x, j, this.off(x, j, m, j === N - 1)); if (q) K.color(c, b).to(...p); else K.move(...p); } };
    K.color(c, 0.9).move(OVEN + 0.27, BY, 0).to(XS[0] - HALF, BY, 0); let I = 1; for (let j = 0; j < N; j++) { const last = j === N - 1, end = last ? PLATE : XS[j + 1] - HALF, p = j === 0 || cl ? 0.5 : again(this.ang(j) - this.ang(j - 1)); if (G < 1) { K.color(c, 0.9 * I).move(XS[j] - HALF, BY, 0).to(end, BY, 0); continue; } if (cl) for (const m of [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]) arc(j, m, XS[j] - HALF, m > 0 || last ? end : XS[j] + STOP, 0.22 * I); else { arc(j, 1, XS[j] - HALF, end, 0.15 + 0.85 * I * p); arc(j, -1, XS[j] - HALF, last ? end : XS[j] + STOP, 0.15 * (I * (1 - p) > 0.01 ? 1 : 0) + 0.85 * I * (1 - p)); } I *= p; } K.end();
    let n = 0; for (const a of this.atoms) { let j = 0; while (j < N - 1 && a.x > XS[j + 1] - HALF) j++; const at = a.stop < 9 ? a.stop : N - 1, m = j < at ? (cl ? Math.max(0.2, Math.abs(a.sign)) : 1) : a.sign, p = pos(a.x, j, G < 1 ? 0 : this.off(a.x, j, m, j === N - 1)); this.sparks.set(n, p[0], p[1] + a.kick, p[2] + a.kick * 0.6, 0.011); this.sparks.color(n++, c, 1.5); } this.sparks.count = n; this.sparks.flush(); if (i.distance < 9) this.screen.draw(dt, (g, w, h) => this.paint(g, w, h), i.distance < 7);
  }
  private paint(g: CanvasRenderingContext2D, w: number, h: number): void {
    const N = this.n, s = h * 0.125, c = this.count, off = this.num('G') < 1; write(g, this.classical ? L('стрелки компаса: любой наклон', 'compass needles: any tilt') : L('спин ½: только два ответа', 'spin ½: only two answers'), w * 0.02, h * 0.14, s * 1.05, this.classical ? INK.amber : INK.teal); write(g, `${t(L('из печи', 'from the oven'))} ${whole(c[0])}`, w * 0.98, h * 0.14, s, INK.text, 'right');
    for (let j = 0; j < 3; j++) { const x = w * (0.02 + j * 0.33), on = j < N; g.globalAlpha = on ? 1 : 0.25; g.strokeStyle = INK.axis; g.lineWidth = 2; g.strokeRect(x, h * 0.27, w * 0.3, h * 0.64); write(g, `${t(L('магнит', 'magnet'))} ${j + 1}   ${num(this.num(`a${j + 1}`), 0)}°`, x + w * 0.012, h * 0.39, s); if (on) { const inn = j ? c[j] : c[0], out = j === N - 1 ? c[4] : c[j + 1], p = inn ? out / inn : 0, th = off ? (j === N - 1 ? 0 : 1) : j && !this.classical ? again(this.ang(j) - this.ang(j - 1)) : 0.5; g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(x + w * 0.012, h * 0.5, w * 0.276, h * 0.1); g.fillStyle = '#7fa8ff'; g.fillRect(x + w * 0.012, h * 0.5, w * 0.276 * p, h * 0.1); write(g, `+ ${num(100 * p, 1)} %`, x + w * 0.012, h * 0.73, s * 1.1, INK.white, 'left', 'mono', 500); if (!(this.classical && j)) write(g, `${t(L('расчёт', 'theory'))} ${num(100 * th, 1)} %`, x + w * 0.288, h * 0.73, s * 0.85, INK.teal, 'right'); if (j === N - 1 && !this.classical && !off) write(g, `${t(L('вся цепь', 'whole chain'))} ${num((100 * c[4]) / Math.max(1, c[0]), 1)} % (${num(100 * passed(Array.from({ length: N }, (_, q) => this.ang(q))), 1)} %)`, x + w * 0.012, h * 0.855, s * 0.85, INK.amber); } g.globalAlpha = 1; }
  }
}
