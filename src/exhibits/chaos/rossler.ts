import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { ATTRACTORS, orbit, rk4, type AttractorDef, type AttractorId } from '../../science/attractors';
import { Lines, Sparks, Trails } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { ramp } from '../../visual/color';
import { clearGlass, velvet } from './common';

const R = 0.6, Y0 = 0.82, Y1 = 2.72, MID = (Y0 + Y1) / 2, MAXN = 900, MAXT = 90, BODY = 12000;
const NAMES: Record<string, [string, string]> = { rossler: ['Рёсслер', 'Rössler'], aizawa: ['Айзава', 'Aizawa'], thomas: ['Томас', 'Thomas'], halvorsen: ['Халворсен', 'Halvorsen'], chen: ['Чэнь', 'Chen'], dadras: ['Дадрас', 'Dadras'], sprott: ['Спротт B', 'Sprott B'] };

/** A tall glass column in which a swarm of particles draws one strange attractor after another. */
export class Rossler extends Experiment {
  private model: AttractorDef = ATTRACTORS.rossler; private p: number[] = []; private spin = new THREE.Group(); private body!: Lines; private tails!: Trails; private dust!: Sparks;
  private pts = Array.from({ length: MAXN }, () => new Float64Array(3)); private scale = 1; private angle = 0.4; private acc = 0; private pushT = 0; private dirty = true; private screen!: Screen; private o = new Float64Array(3); private fast = 1; private max = MAXN; private c = new THREE.Color();
  constructor() {
    super({
      id: 'rossler', wing: 'chaos', title: L('Колонна странных аттракторов', 'The column of strange attractors'), category: 'exact', size: { w: 1.5, d: 1.5, h: 3.0 }, console: { x: 1.2, z: 0.75, rot: -0.5 }, view: { x: -0.1, z: 2.5, look: 1.62 }, spot: 0.1, sound: { kind: 'crystal', gain: 0.3, pitch: 0.8 },
      card: {
        summary: L('Отто Рёсслер смотрел, как машина растягивает и складывает карамель, и придумал самый простой хаос: лента вытягивается, загибается и ложится на саму себя. В колонне собраны ещё шесть таких фигур.', 'Otto Rössler watched a machine stretching and folding taffy and invented the simplest chaos: a ribbon is drawn out, bent over and laid back on itself. The column holds six more figures of this kind.'),
        change: L('Выберите аттрактор, поверните колонну рукой, сдвиньте его коэффициенты. Ноль означает классические значения, крайние положения часто убивают хаос.', 'Choose an attractor, turn the column by hand, shift its coefficients. Zero means the classic values; the far ends often kill the chaos.'),
        observe: L('Нажмите «Из точки»: все частицы вылетят из одной капли, но скоро размажутся по всей фигуре. Каждая фигура притягивает их отовсюду, но ни одна частица не повторяет своего пути.', 'Press “From a point”: all particles leave one drop and are soon smeared over the whole figure. Each figure attracts them from everywhere, yet no particle ever repeats its path.'),
        math: L('Рёсслер (1976):\nx′ = −y − z\ny′ = x + ay\nz′ = b + z(x − c)\na = b = 0.2,  c = 5.7\nУравнения остальных: на табло', 'Rössler (1976):\nx′ = −y − z\ny′ = x + ay\nz′ = b + z(x − c)\na = b = 0.2,  c = 5.7\nThe other equations: on the display'),
        limits: L('Уравнения решаются точно, но большинство этих систем ничего в природе не описывает: их придумали математики ради самих фигур. Размер каждой фигуры подогнан под колонну.', 'The equations are solved precisely, but most of these systems describe nothing in nature: mathematicians invented them for the figures themselves. Each figure is scaled to fit the column.'),
      },
      params: {
        which: { type: 'enum', label: L('Аттрактор', 'Attractor'), default: 'rossler', options: Object.entries(NAMES).map(([value, [ru, en]]) => ({ value, label: L(ru, en) })) },
        p1: { type: 'number', label: L('1-й коэфф.', '1st coeff.'), min: -1, max: 1, default: 0, digits: 2 },
        p2: { type: 'number', label: L('2-й коэфф.', '2nd coeff.'), min: -1, max: 1, default: 0, digits: 2 },
        p3: { type: 'number', label: L('3-й коэфф.', '3rd coeff.'), min: -1, max: 1, default: 0, digits: 2 },
        count: { type: 'number', label: L('Частиц', 'Particles'), min: 10, max: MAXN, default: 520, step: 10, digits: 0 },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.1, max: 3, default: 1, unit: '×', digits: 1 },
        spin: { type: 'number', label: L('Вращение', 'Rotation'), min: -0.8, max: 0.8, default: 0.14, unit: L('рад/с', 'rad/s'), digits: 2 },
        body: { type: 'bool', label: L('Нить пути', 'Thread'), default: true },
        burst: { type: 'action', label: L('Из точки', 'From a point') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), dark = velvet(), seg = 96;
    k.lathe('marbleBlack', [[0, 0], [0.74, 0], [0.76, 0.02], [0.76, 0.08], [0.72, 0.11], [0, 0.11]].slice(1) as [number, number][], [0, 0, 0], { seg });
    k.lathe('marbleGreen', [[0.72, 0.11], [0.66, 0.11], [0.66, 0.13], [0.63, 0.16], [0.62, 0.2], [0.62, 0.66], [0.64, 0.7], [0.68, 0.72]], [0, 0, 0], { seg });
    k.lathe('brass', [[0.68, 0.72], [0.69, 0.725], [0.69, 0.755], [0.66, 0.775], [0.645, 0.8], [0.645, Y0], [0.585, Y0], [0.585, Y0 - 0.02], [0, Y0 - 0.02]], [0, 0, 0], { seg }); k.torus('brass', 0.63, 0.01, [0, 0.175, 0], { seg });
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * 6.283; k.box('brass', 0.008, 0.44, 0.006, [Math.sin(a) * 0.622, 0.43, Math.cos(a) * 0.622], { r: [0, a, 0], bevel: 0.002 }); }
    k.cyl(clearGlass(0x0d1a18, 0.025, 0.55), R, Y1 - Y0, [0, MID, 0], { seg });
    // the back half is lined with black velvet, so the figure glows by day too
    k.surface(dark, (u, v) => { const a = Math.PI * (1 + u); return [Math.cos(a) * (R - 0.012), Y0 + v * (Y1 - Y0), Math.sin(a) * (R - 0.012)]; }, 48, 1);
    k.surface('walnut', (u, v) => { const a = Math.PI * (2 - u); return [Math.cos(a) * (R + 0.006), Y0 + v * (Y1 - Y0), Math.sin(a) * (R + 0.006)]; }, 48, 1, [2, 2]); k.cyl(dark, 0.58, 0.004, [0, Y0 - 0.016, 0], { seg });
    for (const a of [0, Math.PI]) k.box('brass', 0.022, Y1 - Y0, 0.05, [Math.cos(a) * (R + 0.004), MID, 0], { bevel: 0.004 });
    for (const a of [-Math.PI * 0.25, -Math.PI * 0.5, -Math.PI * 0.75]) k.rod('brassDark', [Math.cos(a) * (R + 0.018), Y0, Math.sin(a) * (R + 0.018)], [Math.cos(a) * (R + 0.018), Y1, Math.sin(a) * (R + 0.018)], 0.01);
    k.lathe('brass', [[0.585, Y1], [0.645, Y1], [0.645, Y1 + 0.02], [0.66, Y1 + 0.04], [0.69, Y1 + 0.055], [0.69, Y1 + 0.08], [0.62, Y1 + 0.1], [0.4, Y1 + 0.15], [0.16, Y1 + 0.19], [0.06, Y1 + 0.2], [0.035, Y1 + 0.23], [0.05, Y1 + 0.26], [0.035, Y1 + 0.29], [0, Y1 + 0.3]], [0, 0, 0], { seg }); k.cyl(dark, 0.586, 0.004, [0, Y1 + 0.002, 0], { seg }); k.collider('cylinder', [0, 1.4, 0], [0.74, 2.8, 0.74]);
    const SW = 0.5, SH = 0.3; screenCase(k, SW, SH, [0, 0.45, 0.66], [-0.16, 0, 0], { mat: 'brassDark', depth: 0.04 }); this.addKit(k); this.screen = new Screen(SW, SH, 1500, 6); this.screen.mesh.position.set(0, 0.45, 0.66); this.screen.mesh.rotation.x = -0.16; this.add(this.screen.mesh);
    this.spin.position.y = MID; this.root.add(this.spin); this.max = Math.round(MAXN * Math.min(1, this.ctx.quality.simScale));
    this.body = new Lines(BODY, { width: 0.0022, bright: 0.3, minPx: 0.9 }); this.add(this.body.mesh, this.spin);
    this.tails = new Trails(MAXT, 70, { width: 0.0055, life: 0.7, bright: 0.6 }); for (let i = 0; i < MAXT; i++) this.tails.paint(i, ramp('ice', 0.45 + 0.4 * ((i * 0.618) % 1), this.c)); this.add(this.tails.mesh, this.spin);
    this.dust = new Sparks(MAXN); this.add(this.dust.mesh, this.spin); this.glow(0x6fb8ff, 0.35, 1.8, [0, 1.75, 0.2]);
    const grip = new THREE.Object3D(); grip.position.y = MID; this.root.add(grip); this.turnable(grip, 0.75, L('повернуть', 'turn'), (r) => { this.angle += r * 0.7; }, { reach: 3.6 });
    this.load(true);
  }
  private load(fresh: boolean): void {
    const d = (this.model = ATTRACTORS[this.params.str('which') as AttractorId]);
    this.p = d.params.map((q, i) => { const s = this.num(`p${i + 1}`); return s < 0 ? q.value + s * (q.value - q.min) : q.value + s * (q.max - q.value); });
    this.scale = Math.min(0.5 / Math.max(d.half[0], d.half[1]), 0.84 / d.half[2]); if (fresh) this.seed(); this.dirty = true;
  }
  private seed(): void { const { points: P, n } = orbit(this.model, this.p, 4000, 2); this.pts.forEach((s) => { const j = n ? Math.floor(Math.random() * n) * 3 : 0; if (n) s.set([P[j], P[j + 1], P[j + 2]]); else s.set(this.model.start); }); this.tails.clear(); }
  /** Model coordinates to the column: 0 across, 1 up, 2 towards the visitor. */
  private loc(s: ArrayLike<number>, i: number): number { const d = this.model, k = this.scale; return i === 0 ? (s[1] - d.center[1]) * k : i === 1 ? (s[2] - d.center[2]) * k : (s[0] - d.center[0]) * k; }
  private inside(s: ArrayLike<number>): boolean { return Math.hypot(this.loc(s, 0), this.loc(s, 2)) < R - 0.03 && Math.abs(this.loc(s, 1)) < (Y1 - Y0) / 2 - 0.02; }
  private draw(): void {
    const every = Math.max(1, Math.round((0.014 * this.model.pace) / this.model.dt)), { points: P, n } = orbit(this.model, this.p, BODY, every, 1500), q = this.o; let top = 1e-9;
    for (let i = 0; i < n; i += 5) { this.model.flow([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], this.p, q); top = Math.max(top, Math.hypot(q[0], q[1], q[2])); } this.fast = top;
    this.body.begin(); let pen = false;
    for (let i = 0; i < n; i++) {
      const s = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], ok = this.inside(s); if (i % 4 === 0) { this.model.flow(s, this.p, q); this.body.color(ramp('sea', 0.25 + 0.6 * Math.sqrt(Math.hypot(q[0], q[1], q[2]) / top), this.c)); }
      if (ok) { if (pen) this.body.to(this.loc(s, 0), this.loc(s, 1), this.loc(s, 2)); else this.body.move(this.loc(s, 0), this.loc(s, 1), this.loc(s, 2)); } pen = ok;
    }
    this.body.end(); this.body.mesh.visible = this.params.bool('body') && n > 1;
  }
  protected onParam(k: string): void { if (k === 'which') this.load(true); else if (k[0] === 'p' && k.length === 2) this.load(false); else if (k === 'body') this.body.mesh.visible = this.params.bool('body'); else if (k === 'count') this.tails.clear(); }
  protected onAction(): void { const b = [...this.pts[0]]; this.pts.forEach((s) => s.set(b.map((v, i) => v + (Math.random() - 0.5) * 0.04 * this.model.half[i]))); this.tails.clear(); }
  protected onReset(): void { this.angle = 0.4; this.load(true); }
  protected getState(): unknown { return { a: +this.angle.toFixed(3) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.a)) this.angle = v.a; this.load(true); }
  protected tick(dt: number): void {
    this.angle += dt * this.num('spin'); const d = this.model, n = Math.min(this.max, this.num('count')), lim = 12 * Math.max(...d.half) + 20; this.acc += dt * d.pace * this.num('pace'); let g = 0;
    while (this.acc >= d.dt) { this.acc -= d.dt; if (g++ > 40) { this.acc = 0; break; } for (let i = 0; i < n; i++) rk4(d.flow, this.pts[i], this.p, d.dt); }
    const good = (s: Float64Array) => Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) < lim;
    for (let i = 0; i < n; i++) { const s = this.pts[i]; if (good(s)) continue; const o = this.pts[Math.floor(Math.random() * n)]; if (good(o)) s.set(o); else s.set(d.start.map((v) => v + (Math.random() - 0.5) * 0.2)); if (i < MAXT) this.tails.clear(i); }
    this.pushT += dt; if (this.pushT >= 1 / 100) { this.pushT = 0; for (let i = 0; i < Math.min(n, MAXT); i++) { const s = this.pts[i]; if (this.inside(s)) this.tails.push(i, this.loc(s, 0), this.loc(s, 1), this.loc(s, 2), this.time); else this.tails.push(i, NaN, 0, 0, this.time); } } this.tails.flush(this.time);
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty) { this.dirty = false; this.draw(); } this.spin.rotation.y = this.angle; const n = Math.min(this.max, this.num('count')), q = this.o; this.dust.count = n;
    for (let i = 0; i < n; i++) { const s = this.pts[i]; this.model.flow(s, this.p, q); const v = Math.min(1, Math.hypot(q[0], q[1], q[2]) / this.fast); this.dust.set(i, this.loc(s, 0), this.loc(s, 1), this.loc(s, 2), this.inside(s) ? 0.011 : 0); this.dust.color(i, ramp('ice', 0.5 + 0.5 * Math.sqrt(v), this.c), 0.75); } this.dust.flush();
    this.screen.draw(dt, (g, _W, H) => {
      const f = H / 100, d = this.model, nm = NAMES[d.id]; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${12.5 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.amber; g.fillText(`${t(L(nm[0], nm[1]))}, ${d.year}`, 8 * f, 12 * f);
      g.font = `500 ${9 * f}px "IBM Plex Mono", monospace`; g.fillStyle = INK.text; d.equations.split('\n').forEach((l, i) => g.fillText(l, 8 * f, (30 + i * 13) * f)); g.fillStyle = INK.teal; g.fillText(d.params.map((q2, i) => `${q2.name} = ${+this.p[i].toFixed(3)}`).join('   '), 8 * f, 89 * f);
    }, info.distance < 5);
  }
  protected onDispose(): void { this.body.dispose(); this.tails.dispose(); this.dust.dispose(); this.screen.dispose(); }
}
