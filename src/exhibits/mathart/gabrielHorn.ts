import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { area, volume } from '../../science/horn';
import { ParamSurface } from '../../visual/surface';
import { INK, Screen, screenCase } from '../../visual/screen';
import { write, type V3 } from './common';

const { uniform, vec3, float, sin, cos, mix, abs, sqrt, smoothstep, mx_noise_float } = TSL;
const U = 0.35, X0 = -1.72, LEN = 3.46, XE = LEN / U + 1, Y = [1.83, 1.0] as const, TOP = 1e12, TAU = Math.PI * 2;
const RED = 0x7a1512, BLUE = 0x0e4a5c;

/** Two equal horns: one is filled with paint, the other is painted from outside. */
export class GabrielHorn extends Experiment {
  private level = uniform(-1); private front = uniform(1); private wave = uniform(0); private fill = 0; private far = 1; private screens: Screen[] = []; private brush!: THREE.Group; private stream!: THREE.Mesh; private parts: ParamSurface[] = []; private self = false; private rest = 0;

  constructor() {
    super({
      id: 'gabriel-horn', wing: 'mathart', title: L('Ведро краски на бесконечную трубу', 'A bucket of paint for an endless horn'), category: 'exact', size: { w: 4.0, d: 1.1, h: 2.3 }, console: { x: 2.35, z: 0.95, rot: -0.45 }, view: { x: -0.1, z: 2.55, look: 1.35 }, spot: 0.55,
      card: {
        summary: L('Две одинаковые трубы, обе уходят вправо без конца. Чтобы залить верхнюю, хватит 135 литров краски. Чтобы покрасить нижнюю, не хватит всей краски мира. Это заметил Торричелли в 1641 году, и многие философы ему не поверили.', 'Two equal horns, both run on to the right without end. To fill the upper one 135 litres of paint are enough. To paint the lower one all the paint in the world would not do. Torricelli noticed this in 1641, and many philosophers refused to believe him.'),
        change: L('Начните сначала и смотрите на два счётчика. Сдвиньте длину: каждый следующий шаг удваивает трубу, но добавляет одну и ту же площадь. Меняйте толщину слоя.', 'Start again and watch the two counters. Move the length: every further step doubles the horn but adds the same area. Change the thickness of the coat.'),
        observe: L('Объём быстро замирает. Площадь растёт всё время, хотя хвост уже тоньше волоса, бактерии, атома. Разве залитая труба не покрашена изнутри? Нет: там, где она уже слоя краски, краска просто не пролезет.', 'The volume soon stands still. The area keeps growing, although the tail is already thinner than a hair, a bacterium, an atom. Is a filled horn not painted from inside? No: where it is narrower than the coat, the paint does not fit in.'),
        math: L('y = 1/x,  x от 1 до L\nV = π·∫ dx/x² = π·(1 − 1/L)\nS = 2π·∫ (1/x)·√(1 + 1/x⁴) dx > 2π·ln L\nL растёт без конца:\nV стремится к π, S к бесконечности', 'y = 1/x,  x from 1 to L\nV = π·∫ dx/x² = π·(1 − 1/L)\nS = 2π·∫ (1/x)·√(1 + 1/x⁴) dx > 2π·ln L\nAs L grows without end:\nV tends to π, S to infinity'),
        limits: L('Бесконечной трубы нет, показаны первые три с половиной метра. Парадокс держится на краске без толщины. У настоящей есть молекулы около 0,3 нанометра, и ровный слой внутри возможен только до того места, где труба сужается до них.', 'There is no endless horn, the first three and a half metres are shown. The paradox rests on paint without thickness. Real paint has molecules of about 0.3 nanometres, and an even coat inside is possible only up to the place where the horn narrows to their size.'),
      },
      params: {
        length: { type: 'number', label: L('Длина', 'Length'), min: 1, max: TOP, default: 1, log: true, digits: 0 },
        run: { type: 'bool', label: L('Красить', 'Paint on'), default: true },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.2, max: 4, default: 1, log: true, digits: 1 },
        coat: { type: 'number', label: L('Слой краски', 'Coat'), min: 0.0003, max: 1000, default: 50, log: true, unit: L(' мкм', ' µm') as never, digits: 1 },
        again: { type: 'action', label: L('Сначала', 'Start again') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), x = (q: number) => X0 + (q - 1) * U, r = (q: number) => U / q; k.block('marbleBlack', 3.9, 0.07, 0.72, [0, 0, -0.05], { bevel: 0.012 }); k.block('walnut', 3.7, 0.28, 0.5, [0, 0.07, -0.05], { bevel: 0.012 }); k.block('walnutGloss', 3.78, 0.03, 0.58, [0, 0.35, -0.05], { bevel: 0.008 }); k.box('brass', 3.7, 0.006, 0.006, [0, 0.335, 0.202], { bevel: 0.001 }); k.collider('box', [0, 0.6, -0.05], [3.9, 1.2, 0.72]); k.collider('box', [-1.0, 1.4, -0.05], [1.7, 1.8, 0.7]);
    // brass posts with cradles
    for (const q of [1.75, 4.2, 8.6]) { const px = x(q); k.rod('brass', [px, 0.38, -0.05 - r(q) - 0.02], [px, Y[0] + 0.1, -0.05 - r(q) - 0.02], 0.014); k.lathe('brass', [[0.05, 0.38], [0.05, 0.39], [0.024, 0.41], [0.016, 0.45]], [px, 0, -0.05 - r(q) - 0.02], { seg: 26 }); k.sphere('brass', 0.022, [px, Y[0] + 0.115, -0.05 - r(q) - 0.02], 18); for (const y of Y) k.torus('brass', r(q) + 0.01, 0.0075, [px, y, -0.05], { r: [0, 0, Math.PI / 2], seg: 70 }); }
    const prof: [number, number][] = []; for (let i = 0; i <= 90; i++) { const s = i / 90, q = 1 + (XE - 1) * s ** 1.6; prof.push([r(q) + 0.002, (q - 1) * U]); } const axis: V3 = [0, 0, -Math.PI / 2]; k.lathe('glass', prof, [X0, Y[0], -0.05], { r: axis, seg: 96 }); k.lathe('glass', [[0, 0], [U, 0]], [X0 - 0.002, Y[0], -0.05], { r: axis, seg: 64 }); for (const y of Y) { k.torus('brass', U + 0.006, 0.011, [X0, y, -0.05], { r: [0, 0, Math.PI / 2], seg: 110 }); k.sphere('gold', 0.006, [X0 + LEN, y, -0.05], 10); } k.lathe('ivory', prof.map(([a, b]) => [a - 0.003, b] as [number, number]), [X0, Y[1], -0.05], { r: axis, seg: 96 }); k.lathe('ivory', [[0, 0], [U - 0.002, 0]], [X0 + 0.004, Y[1], -0.05], { r: axis, seg: 64 });
    for (let q = 2; q <= 9; q++) { k.box('brass', 0.003, 0.02, 0.004, [x(q), 0.372, 0.2], { bevel: 0 }); k.label(String(q), [x(q), 0.3, 0.2035], 0.036, { font: 'serif', weight: 700, color: '#d9b56a' }); } k.label(L('длина в радиусах раструба, дальше до бесконечности', 'length in mouth radii, and on to infinity'), [0, 0.2, 0.2035], 0.036, { font: 'serif', italic: true, color: '#d9b56a' });
    const at: V3[] = [[0.98, Y[0] - 0.36, 0.06], [0.98, Y[1] - 0.36, 0.06]]; at.forEach((p, i) => { screenCase(k, 1.36, 0.3, p, [-0.12, 0, 0], { mat: 'brassDark', depth: 0.03 }); for (const s of [-1, 1]) k.rod('brassDark', [p[0] + s * 0.5, p[1], p[2] - 0.02], [p[0] + s * 0.5, p[1] - (i ? 0.26 : 0.5), -0.05], 0.008); }); k.rod('brass', [0.4, 0.38, -0.1], [0.4, Y[0] - 0.3, -0.1], 0.012); k.rod('brass', [1.56, 0.38, -0.1], [1.56, Y[0] - 0.3, -0.1], 0.012); this.addKit(k); at.forEach((p) => { const s = new Screen(1.36, 0.3, 1050, 15); s.mesh.position.set(p[0], p[1] + 0.0004, p[2] + 0.003); s.mesh.rotation.x = -0.12; this.add(s.mesh); this.screens.push(s); this.defer(() => s.dispose()); });
    // paint inside: wall, level and the round end; x runs along the horn
    const R = float(U), Q = (u: N) => u.pow(1.6).mul(XE - 1).add(1), rad = (u: N) => R.div(Q(u)).mul(0.985), lev = (xx: N) => this.level.add(sin(xx.mul(9).add(this.wave.mul(5))).mul(0.003).mul(smoothstep(-1, -0.6, this.level.div(R)))), look = { front: RED, back: RED, metal: 0, rough: 0.16, clearcoat: 1 }, put = (s: ParamSurface, y: number) => { s.mesh.position.set(X0, y, -0.05); this.root.add(s.mesh); this.parts.push(s); return s; };
    put(new ParamSurface({ ...look, nu: 80, nv: 72, fn: (u, v) => { const a = v.mul(TAU); return vec3(Q(u).sub(1).mul(U), rad(u).mul(cos(a)), rad(u).mul(sin(a))); }, cut: (_u, _v, p) => p.y.greaterThan(lev(p.x)) }), Y[0]);
    put(new ParamSurface({ ...look, nu: 100, nv: 10, fn: (u, v) => { const y = lev(Q(u).sub(1).mul(U)), h = sqrt(rad(u).mul(rad(u)).sub(y.mul(y)).max(0)); return vec3(Q(u).sub(1).mul(U), y, v.mul(2).sub(1).mul(h)); }, cut: (u, _v, p) => abs(p.y).greaterThan(rad(u)) }), Y[0]);
    put(new ParamSurface({ ...look, nu: 12, nv: 72, fn: (u, v) => { const a = v.mul(TAU), q = u.mul(U * 0.985); return vec3(float(0.002), q.mul(cos(a)), q.mul(sin(a))); }, cut: (_u, _v, p) => p.y.greaterThan(lev(float(0))) }), Y[0]);
    put(new ParamSurface({ front: BLUE, back: BLUE, metal: 0, rough: 0.14, clearcoat: 1, nu: 100, nv: 72, fn: (u, v) => { const a = v.mul(TAU), q = R.div(Q(u)).add(0.0035); return vec3(Q(u).sub(1).mul(U), q.mul(cos(a)), q.mul(sin(a))); }, cut: (_u, _v, p) => p.x.greaterThan(this.front.sub(1).mul(U).add(mx_noise_float(p.mul(vec3(4, 26, 26))).mul(0.03).mul(smoothstep(XE, XE - 1, this.front)))), paint: (_u, v, b) => b.mul(mix(float(0.75), float(1.2), mx_noise_float(vec3(v.mul(60), 1, 2)).mul(0.5).add(0.5))) }), Y[1]);
    const s = this.kit(); s.cyl('walnutGloss', 0.011, 0.24, [0, 0.2, 0]); s.sphere('brass', 0.013, [0, 0.32, 0], 14); s.block('brass', 0.07, 0.03, 0.022, [0, 0.055, 0], { bevel: 0.003 }); s.block('velvet', 0.064, 0.055, 0.018, [0, 0.002, 0], { bevel: 0.004 }); this.brush = s.build('brush'); this.root.add(this.brush);
    const sg = new THREE.CylinderGeometry(0.012, 0.009, 1, 14).translate(0, -0.5, 0); this.stream = new THREE.Mesh(sg, this.ctx.lib.solid(RED, 0.15)); this.root.add(this.stream); this.defer(() => sg.dispose()); const j = this.kit(), jx = x(1.28), jy = Y[0] + U * 0.78 + 0.16; j.lathe('copper', [[0, 0], [0.085, 0], [0.1, 0.03], [0.105, 0.17], [0.112, 0.175], [0.112, 0.183], [0.1, 0.183], [0.098, 0.03], [0, 0.012]], [jx, jy + 0.04, -0.05], { seg: 48 }); j.lathe('copper', [[0.012, -0.06], [0.014, 0], [0.03, 0.012]], [jx, jy + 0.04, -0.05], { seg: 20 }); j.lathe('enamelRed', [[0, 0.15], [0.099, 0.15]], [jx, jy + 0.04, -0.05], { seg: 40 }); j.rod('brass', [jx, jy + 0.1, -0.15], [jx, jy + 0.1, -0.05 - U - 0.02], 0.009); j.rod('brass', [jx, jy + 0.1, -0.05 - U - 0.02], [x(1.75), Y[0] + 0.08, -0.05 - U / 1.75 - 0.02], 0.009); this.addKit(j); this.stream.position.set(jx, jy - 0.02, -0.05);
    const hit = new THREE.Object3D(); hit.position.set(X0, Y[1], -0.05); this.root.add(hit); this.handle(this.brush, 'x', 0.16, L('Вести кисть вдоль трубы', 'Move the brush along the horn'), (p) => { this.params.set('run', false); this.far = THREE.MathUtils.clamp((p.x - X0) / U + 1, 1, XE); this.share(); });
  }
  private share(): void { this.self = true; this.params.set('length', Math.max(1, this.far)); this.self = false; }
  protected onParam(key: string, v: ParamValue): void { if (key === 'length' && !this.self) { this.far = v as number; this.params.set('run', false); this.rest = 0; } }
  protected onAction(): void { this.fill = 0; this.far = 1; this.rest = 0; this.share(); this.params.set('run', true); }
  protected onReset(): void { this.fill = 0; this.far = 1; this.rest = 0; }
  protected getState(): unknown { return { f: +this.fill.toFixed(3) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.f)) this.fill = THREE.MathUtils.clamp(s.f, 0, 1); }
  protected tick(dt: number): void {
    this.wave.value += dt; const h = dt * this.num('pace'); this.fill = Math.min(1, this.fill + h * 0.045); if (!this.params.bool('run')) return; if (this.far >= TOP) { this.rest += dt; if (this.rest > 8) this.onAction(); return; }
    this.far = Math.min(TOP, this.far * Math.exp(h * 0.16)); this.share();
  }
  /** Level of the paint at which the first metres hold the given share of their volume. */
  private height(f: number): number { if (f >= 1) return 1.01; let lo = -1, hi = 1; for (let i = 0; i < 22; i++) { const y = (lo + hi) / 2; let s = 0, all = 0; for (let j = 0; j < 24; j++) { const q = 1 + (XE - 1) * ((j + 0.5) / 24) ** 2, w = ((j + 0.5) / 24) * 2, r = 1 / q, c = THREE.MathUtils.clamp(y / r, -1, 1); all += Math.PI * r * r * w; s += r * r * (Math.PI - Math.acos(c) + c * Math.sqrt(1 - c * c)) * w; } if (s / all < f) lo = y; else hi = y; } return lo; }
  protected frame(dt: number, info: FrameInfo): void {
    this.level.value = this.height(this.fill) * U; const f = Math.min(this.far, XE); this.front.value = f >= XE ? 1e6 : f; const a = this.wave.value * 7, rr = U / f + 0.012, on = this.far < XE, b = this.brush; b.position.set(X0 + (f - 1) * U, Y[1] + rr * Math.cos(Math.sin(a) * 0.5), -0.05 + rr * Math.sin(Math.sin(a) * 0.5) + (on ? 0 : 0)); b.rotation.x = Math.sin(a) * 0.5; b.visible = true;
    const flow = this.fill < 1; this.stream.visible = flow; const lv = Math.max(-U / 1.28, this.level.value as number); this.stream.scale.set(1, Math.max(0.02, this.stream.position.y - (Y[0] + lv)), 1);
    const lit = U ** 3 * 1000, m2 = U * U, n1 = (v: number) => v.toLocaleString(t(L('ru', 'en')) === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    this.screens[0].draw(dt, (g, W, H) => { const v = volume(1e9) * this.fill; write(g, t(L('КРАСКИ ВНУТРИ', 'PAINT INSIDE')), W * 0.03, H * 0.15, H * 0.12, INK.text); write(g, `${n1(v * lit)} ${t(L('л', 'l'))}`, W * 0.03, H * 0.46, H * 0.36, INK.red, { weight: 700 }); write(g, t(L(`предел: ${n1(Math.PI * lit)} л`, `limit: ${n1(Math.PI * lit)} l`)), W * 0.97, H * 0.46, H * 0.18, INK.white, { align: 'right' }); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(W * 0.03, H * 0.76, W * 0.94, H * 0.09); g.fillStyle = INK.red; g.fillRect(W * 0.03, H * 0.76, W * 0.94 * this.fill, H * 0.09); }, info.distance < 7);
    this.screens[1].draw(dt, (g, W, H) => {
      const S = area(this.far), tail = U / this.far, long = this.far * U, d = this.num('coat') * 1e-6, clog = U / d, inside = area(clog) * m2, len = (v: number) => v < 1000 ? `${n1(v)} ${t(L('м', 'm'))}` : v < 1e9 ? `${n1(v / 1000)} ${t(L('км', 'km'))}` : `${n1(v / 1.496e11)} ${t(L('а. е.', 'au'))}`, size = (v: number) => v > 1e-3 ? `${n1(v * 1000)} ${t(L('мм', 'mm'))}` : v > 1e-6 ? `${n1(v * 1e6)} ${t(L('мкм', 'µm'))}` : `${(v * 1e9).toPrecision(2)} ${t(L('нм', 'nm'))}`;
      const like = tail > 0.04 ? L('тарелка', 'a plate') : tail > 5e-3 ? L('палец', 'a finger') : tail > 4e-4 ? L('спичка', 'a match') : tail > 2e-5 ? L('волос', 'a hair') : tail > 3e-7 ? L('бактерия', 'a bacterium') : tail > 2e-9 ? L('вирус', 'a virus') : tail > 1e-10 ? L('атом', 'an atom') : L('тоньше атома', 'thinner than an atom');
      write(g, t(L('ПОКРАШЕНО СНАРУЖИ', 'PAINTED OUTSIDE')), W * 0.03, H * 0.13, H * 0.12, INK.text); write(g, `${(S * m2).toFixed(2)} ${t(L('м²', 'm²'))}`, W * 0.03, H * 0.4, H * 0.33, INK.teal, { weight: 700 }); write(g, t(L('предела нет', 'there is no limit')), W * 0.03, H * 0.68, H * 0.13, INK.white); write(g, t(L(`кисть в ${len(long)} от раструба`, `brush ${len(long)} from the mouth`)), W * 0.97, H * 0.27, H * 0.14, INK.white, { align: 'right' }); write(g, `${t(L('радиус хвоста', 'radius of the tail'))} ${size(tail)}, ${t(like)}`, W * 0.97, H * 0.48, H * 0.14, INK.amber, { align: 'right' });
      write(g, t(L(`слой ${size(d)} внутри ляжет только на ${n1(inside)} м², дальше труба забита`, `a coat of ${size(d)} covers only ${n1(inside)} m² inside, then the horn is clogged`)), W * 0.03, H * 0.88, H * 0.12, INK.text, { max: W * 0.94 });
    }, info.distance < 7);
  }
  protected onDispose(): void { for (const p of this.parts) p.dispose(); }
}
