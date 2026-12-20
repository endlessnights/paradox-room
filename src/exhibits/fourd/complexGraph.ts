import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';

const { uniform, vec2, vec3, vec4, sin, cos, exp, float, mix, varying, uv } = TSL;
const KINDS = ['sq', 'cube', 'exp', 'inv', 'sin'] as const, TAU = Math.PI * 2, Y = 1.5, H = 0.62;
const F: Record<(typeof KINDS)[number], [string, string]> = { sq: ['w = z²', 'w = √z'], cube: ['w = z³', 'w = ³√z'], exp: ['w = eᶻ', 'w = ln z'], inv: ['w = 1/z', 'w = 1/z'], sin: ['w = sin z', 'w = arcsin z'] };
/** The whole graph of a complex function is a surface in 4D; a rigid quarter turn changes it into the graph of the inverse function. */
export class ComplexGraph extends Experiment {
  private w = KINDS.map((_, i) => uniform(i ? 0 : 1)); private th = uniform(0); private psi = uniform(0); private skin!: ParamSurface; private body = new THREE.Group(); private dial!: THREE.Group; private screen!: Screen; private spin = 0; private turnNow = 0; private hold = 0;
  constructor() {
    super({
      id: 'complex-graph', wing: 'fourd', title: L('График, которому тесно', 'A graph that needs more room'), category: 'exact', size: { w: 1.8, d: 1.8, h: 2.3 }, console: { x: 1.3, z: 1.15, rot: -0.4 }, view: { x: -0.1, z: 2.35, look: 1.35 }, spot: 0.2,
      card: {
        summary: L('Комплексному числу нужны две координаты, поэтому график комплексной функции живёт в четырёх измерениях. Поверните его на четверть оборота, и парабола станет графиком корня.', 'A complex number needs two coordinates, so the graph of a complex function lives in four dimensions. Give it a quarter turn and the parabola becomes the graph of the square root.'),
        change: L('Вращайте латунный круг: это настоящий поворот в 4D, который меняет местами z и w. Выберите функцию и то, какая часть w отложена вверх.', 'Turn the brass wheel: it is a true rotation in 4D that swaps z and w. Choose the function and which part of w points up.'),
        observe: L('У корня два значения, поэтому листов два, и обойти точку ноль можно только за два круга. У логарифма этажей бесконечно много, как у винтовой лестницы. Цвет это четвёртая координата: там, где листы пересекаются, он у них разный, значит, в 4D они не касаются.', 'A root has two values, so there are two sheets, and you walk round zero only after two laps. The logarithm has endlessly many floors, like a spiral staircase. Colour is the fourth coordinate: where sheets cross, their colours differ, so in 4D they do not touch.'),
        math: L('Точка графика: (Re z, Im z, Re w, Im w)\nПоворот: z′ = z cos θ + w sin θ\n          w′ = w cos θ − z sin θ\nθ = 90°: z′ = w,  w′ = −z\nВверх: Re(e^−iψ w′),  цвет: Im(e^−iψ w′)', 'Point of the graph: (Re z, Im z, Re w, Im w)\nRotation: z′ = z cos θ + w sin θ\n          w′ = w cos θ − z sin θ\nθ = 90°: z′ = w,  w′ = −z\nUp: Re(e^−iψ w′),  colour: Im(e^−iψ w′)'),
        limits: L('После четверти оборота график отражён: вместо √z получается −√z, набор листов тот же. Масштабы z и w подобраны, чтобы фигура поместилась, а у экспоненты показано два полных витка.', 'After a quarter turn the graph is mirrored: −√z instead of √z, with the same set of sheets. The scales of z and w are chosen to make the figure fit, and the exponential is shown over two full turns.'),
      },
      params: {
        fn: { type: 'enum', label: L('Функция', 'Function'), default: 'sq', options: [{ value: 'sq', label: L('z²', 'z²') }, { value: 'cube', label: L('z³', 'z³') }, { value: 'exp', label: L('eᶻ', 'eᶻ') }, { value: 'inv', label: L('1/z', '1/z') }, { value: 'sin', label: L('sin z', 'sin z') }] },
        theta: { type: 'number', label: L('Поворот 4D', '4D turn'), min: 0, max: 360, default: 0, unit: '°', digits: 0 },
        psi: { type: 'number', label: L('Фаза вверх', 'Phase up'), min: 0, max: 360, default: 0, unit: '°', digits: 0 },
        auto: { type: 'bool', label: L('Само', 'By itself'), default: true },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.plinth(0.74, 0.78, [0, 0, 0], { body: 'walnutGloss', top: 'marbleBlack' }); k.torus('brass', 0.66, 0.008, [0, 0.79, 0], { seg: 110 }); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, r = i % 6 ? 0.63 : 0.6; k.rod('brass', [Math.cos(a) * r, 0.784, Math.sin(a) * r], [Math.cos(a) * 0.655, 0.784, Math.sin(a) * 0.655], 0.0016, 5); } for (const a of [0, Math.PI / 2]) k.rod('brass', [Math.cos(a) * 0.6, 0.783, Math.sin(a) * 0.6], [-Math.cos(a) * 0.6, 0.783, -Math.sin(a) * 0.6], 0.002, 5); k.label('Re z′', [0.5, 0.786, 0.04], 0.03, { font: 'serif', italic: true, r: [-Math.PI / 2, 0, 0] } as never); k.label('Im z′', [0.05, 0.786, -0.48], 0.03, { font: 'serif', italic: true, r: [-Math.PI / 2, 0, 0] } as never);
    k.rod('brass', [0, 0.78, 0], [0, 0.96, 0], 0.007); screenCase(k, 0.42, 0.15, [-0.16, 0.5, 0.735], [-0.1, -0.2, 0], { mat: 'brassDark', depth: 0.06 }); this.addKit(k); this.screen = new Screen(0.42, 0.15, 1500, 10); this.screen.mesh.position.set(-0.16, 0.5, 0.736); this.screen.mesh.rotation.set(-0.1, -0.2, 0); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const d = this.kit(); d.cyl('brass', 0.15, 0.022, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 72, bevel: 0.004 }); d.torus('brassDark', 0.15, 0.012, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 72 }); d.cyl('steel', 0.03, 0.05, [0, 0, 0.01], { r: [Math.PI / 2, 0, 0], seg: 32, bevel: 0.004 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; d.sphere('walnutGloss', 0.017, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.012], 18); } for (let i = 0; i < 4; i++) { const a = Math.PI / 2 - (i * Math.PI) / 2; d.label(['z', 'w', '−z', '−w'][i], [Math.cos(a) * 0.092, Math.sin(a) * 0.092, 0.0125], 0.04, { font: 'serif', italic: true } as never); } this.dial = d.build('dial'); this.dial.position.set(0.36, 0.5, 0.72); this.dial.rotation.y = 0.45; this.root.add(this.dial);
    const g = new THREE.Object3D(); g.position.copy(this.dial.position); this.root.add(g); this.turnable(g, 0.19, L('Поворот в 4D', 'Turn in 4D'), (a) => { this.params.set('auto', false); this.params.set('theta', (this.num('theta') + (a * 180) / Math.PI + 360) % 360); });
    const [a, b, c, d1, e] = this.w, zf = (u: N, v: N): [N, N] => { // z and f(z), both scaled to about one
      const r = u, ph = v.mul(TAU), z1 = vec2(cos(ph), sin(ph)).mul(r), f2 = vec2(cos(ph.mul(2)), sin(ph.mul(2))).mul(r.mul(r)), f3 = vec2(cos(ph.mul(3)), sin(ph.mul(3))).mul(r.mul(r).mul(r)), X = u.mul(3.3).sub(2.5), Y2 = v.sub(0.5).mul(TAU * 2), ex = exp(X).mul(0.45), r4 = exp(u.mul(2).sub(1).mul(0.95)), sx = u.sub(0.5).mul(TAU), sy = v.sub(0.5).mul(2.7), ch = exp(sy).add(exp(sy.negate())).mul(0.5), sh = exp(sy).sub(exp(sy.negate())).mul(0.5);
      const z = z1.mul(a).add(z1.mul(b)).add(vec2(X, Y2).mul(1 / 6.3).mul(c)).add(vec2(cos(ph), sin(ph)).mul(r4).mul(0.4).mul(d1)).add(vec2(sx, sy).mul(1 / Math.PI).mul(e)), f = f2.mul(a).add(f3.mul(b)).add(vec2(cos(Y2), sin(Y2)).mul(ex).mul(c)).add(vec2(cos(ph), sin(ph).negate()).div(r4).mul(0.4).mul(d1)).add(vec2(sin(sx).mul(ch), cos(sx).mul(sh)).mul(0.5).mul(e)); return [z, f]; };
    const p4 = (u: N, v: N): N => { const [z, f] = zf(u, v), C = cos(this.th), S = sin(this.th), Z = z.mul(C).add(f.mul(S)), W = f.mul(C).sub(z.mul(S)), cp = cos(this.psi), sp = sin(this.psi); return vec4(Z, W.x.mul(cp).add(W.y.mul(sp)), W.y.mul(cp).sub(W.x.mul(sp))); };
    const im = varying(p4(uv().x, uv().y).w), heat = (x: N): N => { const q = x.clamp(-1, 1); return mix(mix(vec3(0.2, 0.165, 0.11), vec3(0.62, 0.11, 0.008), q.clamp(0, 1).pow(0.7)), vec3(0.006, 0.06, 0.42), q.negate().clamp(0, 1).pow(0.7)); };
    this.skin = new ParamSurface({ nu: 150, nv: 260, fn: (u, v) => { const p = p4(u.clamp(0.002, 1), v).toVar(); return vec3(p.x, p.z, p.y.negate()).mul(H); }, front: 0xffffff, back: 0xffffff, metal: 0.15, rough: 0.38, clearcoat: 0.35, grid: [12, 24], gridColor: 0x0c0a08, paint: (_u, _v, base) => base.mul(heat(im)) }); this.skin.glow.value = 0.16;
    this.body.position.set(0, Y, 0); this.root.add(this.body); this.add(this.skin.mesh, this.body); const h = new THREE.Object3D(); h.position.copy(this.body.position); this.root.add(h); this.turnable(h, 0.6, L('Повернуть', 'Turn'), (q) => { this.spin = q * 14; this.body.rotation.y += q; }); void float;
  }
  protected onReset(): void { this.turnNow = 0; this.spin = 0; this.hold = 0; this.body.rotation.y = 0; }
  protected tick(dt: number): void { if (this.params.bool('auto')) { const a = this.num('theta'), near = Math.min(a % 90, 90 - (a % 90)); if (near < 0.4 && this.hold < 4) this.hold += dt; else { if (near > 2) this.hold = 0; this.params.set('theta', (a + dt * 16) % 360); } } }
  protected frame(dt: number, info: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 4), n = KINDS.indexOf(this.params.str('fn') as never); this.w.forEach((u, i) => { u.value += ((i === n ? 1 : 0) - u.value) * e; }); let d = this.num('theta') - this.turnNow; d -= Math.round(d / 360) * 360; this.turnNow = (this.turnNow + d * Math.min(1, dt * 10) + 360) % 360; this.th.value = (this.turnNow * Math.PI) / 180; let q = (this.num('psi') * Math.PI) / 180 - this.psi.value; q -= Math.round(q / TAU) * TAU; this.psi.value += q * e; this.skin.gridMix.value += ((this.params.bool('grid') ? 0.85 : 0) - this.skin.gridMix.value) * e;
    this.spin *= Math.exp(-dt * 1.4); this.body.rotation.y += (this.spin * 0.5 + (this.paused ? 0 : 0.1)) * dt; this.dial.rotation.z = this.th.value; this.screen.draw(dt, (g, W, H2) => this.panel(g, W, H2), info.distance < 7);
  }
  private panel(g: CanvasRenderingContext2D, W: number, Hh: number): void {
    const a = this.turnNow, k = Math.round(a / 90) % 4, near = Math.abs(a - Math.round(a / 90) * 90) < 4, f = F[this.params.str('fn') as keyof typeof F]; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = near ? INK.amber : INK.text; g.font = `italic 600 ${Hh * 0.46}px ${FONTS.serif}`; g.fillText(near ? f[k % 2] : `${f[0].slice(4)}  ·  ${f[1].slice(4)}`, W / 2, Hh * 0.42); g.font = `600 ${Hh * 0.13}px ${FONTS.sans}`; g.fillStyle = INK.teal; g.fillText(near ? t(k % 2 ? L('обратная функция', 'the inverse function') : L('сама функция', 'the function itself')) : t(L(`поворот в 4D: ${a.toFixed(0)}°`, `turned in 4D: ${a.toFixed(0)}°`)), W / 2, Hh * 0.84);
  }
  protected onDispose(): void { this.skin.dispose(); }
}
