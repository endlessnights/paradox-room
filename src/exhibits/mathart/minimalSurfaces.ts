import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { CRITICAL, EQUAL, enneper, filmArea, helicat, neck, scherk, type P3 } from '../../science/minimal';
import { Rods } from '../../visual/lines';
import { LiveTube } from '../../visual/tube';
import { ParamSurface } from '../../visual/surface';
import { INK, Screen, screenCase } from '../../visual/screen';
import { filmColor, write } from './common';

const { uniform, vec3, float, select, mix, sin, cos, sinh, cosh, log, atan, length, abs, sign, positionLocal, positionWorld, normalView, positionViewDirection, dot, mx_noise_float, smoothstep } = TSL;
const CY = 1.62, KINDS = ['helicat', 'enneper', 'scherk', 'rings'], TAU = Math.PI * 2, RR = 0.42, SEG = 110, V = 1.28;

/** Films of least area in wire frames: bend one into another, or pull the rings apart until the film bursts. */
export class MinimalSurfaces extends Experiment {
  private body = new THREE.Group(); private film!: ParamSurface; private metal!: ParamSurface; private wires: LiveTube[] = []; private u = { kind: uniform(0, 'int'), th: uniform(0.4), ext: uniform(1), neck: uniform(0.3), h: uniform(0.2), burst: uniform(0), drain: uniform(0), time: uniform(0) }; private screen!: Screen; private th = 0; private burst = 0; private gone = false; private clock = 0; private hook = new THREE.Vector3(0, 0.6, 0); private thread!: Rods; private wait = 0;

  constructor() {
    super({
      id: 'minimal-surfaces', wing: 'mathart', title: L('Мыльная геометрия', 'Soap geometry'), category: 'exact', size: { w: 1.9, d: 1.3, h: 2.8 }, console: { x: 1.42, z: 0.85, rot: -0.42 }, view: { x: -0.1, z: 2.15, look: 1.52 }, spot: 0.5,
      card: {
        summary: L('Мыльная плёнка всегда натягивается так, чтобы её площадь была как можно меньше. Поэтому она решает за мгновение задачу, над которой математики бились сто лет. Винтовая лестница и горлышко вазы при этом оказываются одной и той же поверхностью.', 'A soap film always pulls itself to the smallest possible area. So it solves in an instant a problem that took mathematicians a hundred years. A spiral staircase and the neck of a vase turn out to be one and the same surface.'),
        change: L('Тяните фигуру вверх и вниз, чтобы изогнуть её, вбок, чтобы повернуть. В режиме «кольца» раздвигайте кольца, пока плёнка не лопнет.', 'Drag the figure up and down to bend it, sideways to turn it. In the “rings” mode pull the rings apart until the film bursts.'),
        observe: L('Когда лестница превращается в горлышко, ни один кусочек не растягивается: следите за длиной витка. Кольца держат плёнку, только пока расстояние между ними меньше 1,325 радиуса. Дальше поверхности просто нет.', 'While the staircase turns into the vase no part of it is stretched: watch the length of the coil. Rings hold a film only while their distance is below 1.325 radii. Beyond that there simply is no surface.'),
        math: L('Средняя кривизна H = (k₁ + k₂)/2 = 0\nX_θ = cos θ·X + sin θ·X*\nX: геликоид, X*: катеноид\nКатеноид: r = a·ch(z/a)\nПредел: h/R = 0,6627\nСкерк: eᶻ = cos y / cos x', 'Mean curvature H = (k₁ + k₂)/2 = 0\nX_θ = cos θ·X + sin θ·X*\nX: helicoid, X*: catenoid\nCatenoid: r = a·cosh(z/a)\nLimit: h/R = 0.6627\nScherk: eᶻ = cos y / cos x'),
        limits: L('Форма точная, тяжесть плёнки не учтена. Цвета считаются по толщине плёнки, а сама толщина придумана: сверху тоньше. Изогнутый геликоид руками так не согнуть, настоящая плёнка прошла бы другим путём.', 'The shapes are exact, the weight of the film is ignored. Colours are computed from the thickness of the film, but the thickness itself is invented: thinner at the top. You could not bend a real film this way by hand.'),
      },
      params: {
        kind: { type: 'enum', label: L('Поверхность', 'Surface'), default: 'helicat', options: [{ value: 'helicat', label: L('винт и ваза', 'coil, vase') }, { value: 'enneper', label: L('Эннепер', 'Enneper') }, { value: 'scherk', label: L('Скерк', 'Scherk') }, { value: 'rings', label: L('кольца', 'rings') }] },
        bend: { type: 'number', label: L('Изгиб', 'Bend'), min: 0, max: 90, default: 25, unit: '°', digits: 0 },
        swing: { type: 'bool', label: L('Сама гнётся', 'Bends itself'), default: true },
        extent: { type: 'number', label: L('Размах', 'Extent'), min: 0.2, max: 1, default: 0.9, digits: 2 },
        look: { type: 'enum', label: L('Из чего', 'Made of'), default: 'soap', options: [{ value: 'soap', label: L('мыло', 'soap') }, { value: 'brass', label: L('латунь', 'brass') }] },
        wet: { type: 'number', label: L('Толщина', 'Thickness'), min: 0, max: 1, default: 0.5, digits: 2 },
        spin: { type: 'number', label: L('Вращение', 'Spin'), min: 0, max: 1, default: 0.3, digits: 2 },
        fresh: { type: 'action', label: L('Новая плёнка', 'New film') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.block('marbleBlack', 1.7, 0.07, 0.8, [0, 0, -0.05], { bevel: 0.012 }); k.block('walnut', 1.5, 0.5, 0.6, [0, 0.07, -0.05], { bevel: 0.014 }); k.block('walnutGloss', 1.58, 0.035, 0.68, [0, 0.57, -0.05], { bevel: 0.01 }); k.box('brass', 1.5, 0.006, 0.006, [0, 0.55, 0.252], { bevel: 0.001 }); k.collider('box', [0, 0.3, -0.05], [1.7, 0.6, 0.8]); k.collider('cylinder', [0, 1.5, -0.05], [0.6, 1.8, 0]);
    // a dish of soap under the frame and a brass arch above
    k.lathe('brass', [[0.2, 0.605], [0.22, 0.612], [0.42, 0.645], [0.46, 0.675], [0.47, 0.68], [0.468, 0.686], [0.44, 0.668], [0.2, 0.63], [0, 0.628]], [0, 0, -0.05], { seg: 80 }); const arch: [number, number, number][] = []; for (let i = 0; i <= 26; i++) { const a = Math.PI * (i / 26); arch.push([-0.78 * Math.cos(a), 1.85 + 0.72 * Math.sin(a), -0.05]); } k.tube('brass', [[-0.78, 0.6, -0.05], [-0.78, 1.2, -0.05], ...arch, [0.78, 1.2, -0.05], [0.78, 0.6, -0.05]], 0.013, { smooth: 120, sides: 14 }); for (const s of [-1, 1]) k.lathe('brass', [[0.05, 0.605], [0.05, 0.615], [0.026, 0.635], [0.02, 0.7], [0.026, 0.72], [0.014, 0.74]], [s * 0.78, 0, -0.05], { seg: 28 }); k.sphere('brass', 0.026, [0, 2.57, -0.05], 20); k.cyl('brassDark', 0.008, 0.05, [0, 2.54, -0.05]);
    screenCase(k, 0.92, 0.24, [0, 0.315, 0.264], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(0.92, 0.24, 1200, 12); this.screen.mesh.position.set(0, 0.315, 0.2665); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.body.position.set(0, CY, -0.05); this.root.add(this.body); const fn = this.shape(); this.film = new ParamSurface({ nu: 110, nv: 96, film: true, fn, front: 0x05070a, back: 0x05070a, metal: 0, rough: 0.05, clearcoat: 1 }); this.film.opacity.value = 0.16; const m = this.film.mesh.material, nz = mx_noise_float(positionLocal.mul(vec3(5, 2.2, 5)).add(vec3(0, this.u.time.mul(0.22), this.u.time.mul(0.05)))), nm = float(900).sub(positionWorld.y.sub(6 + CY - 0.62).mul(560)).add(nz.mul(240)).sub(this.u.drain).clamp(12, 1400), c = abs(dot(normalView, positionViewDirection)), tint = filmColor(c, nm);
    m.emissiveNode = tint.mul(mix(float(0.62), float(0.2), c)).mul(GLOW); m.opacityNode = mix(float(0.62), float(0.3), c).mul(smoothstep(0.0, 0.06, float(1).sub(this.u.burst).max(select(this.u.kind.equal(3), float(1), float(0)))));
    this.metal = new ParamSurface({ nu: 110, nv: 96, fn, front: 0xb37a2c, back: 0x14526a, metal: 0.9, rough: 0.26, clearcoat: 0.4, grid: [24, 20], gridColor: 0x1a0f06 }); this.body.add(this.film.mesh, this.metal.mesh); for (let i = 0; i < 4; i++) { const w = new LiveTube(SEG, 10, { color: 0xd9a84e, metal: 1, rough: 0.2 }); this.wires.push(w); this.body.add(w.mesh); } this.thread = new Rods(4, { metal: 0.8, rough: 0.4, detail: 6 }); this.root.add(this.thread.mesh);
    this.touch({ object: this.body, radius: 0.62, cursor: 'turn', hint: L('Вбок: повернуть, вверх: согнуть', 'Sideways: turn, upwards: bend'), reach: 4, onDrag: (i) => { const s = i.fine ? 0.2 : 1; this.body.rotation.y += i.dx * 0.008 * s; const key = this.params.str('kind') === 'rings' ? 'extent' : 'bend'; if (Math.abs(i.dy) > Math.abs(i.dx) * 0.6) { this.params.set('swing', false); this.params.set(key, this.num(key) - i.dy * s * (key === 'bend' ? 0.35 : 0.0028)); } }, onWheel: (s) => { const key = this.params.str('kind') === 'rings' ? 'extent' : 'bend'; this.params.set('swing', false); this.params.set(key, this.num(key) + s * (key === 'bend' ? 3 : 0.02)); } });
  }
  /** The same four surfaces as in src/science/minimal.ts, in shader form. */
  private shape(): (u: N, v: N) => N {
    const U = this.u; return (u, v) => {
      const ct = cos(U.th), st = sin(U.th), a = u.sub(0.5).mul(TAU), w = v.sub(0.5).mul(2 * V).mul(U.ext), S1 = 0.205, hel = vec3(ct.mul(sinh(w)).mul(sin(a)).add(st.mul(cosh(w)).mul(cos(a))), ct.mul(a).add(st.mul(w)), ct.mul(sinh(w)).mul(cos(a)).sub(st.mul(cosh(w)).mul(sin(a)))).mul(S1);
      const r = v.mul(U.ext).mul(1.5), b = u.mul(TAU), r3 = r.mul(r).mul(r).div(3), en = vec3(r.mul(cos(b.add(U.th))).sub(r3.mul(cos(b.mul(3).add(U.th)))), r.mul(r).mul(cos(b.mul(2).add(U.th))), r.mul(sin(b.add(U.th))).add(r3.mul(sin(b.mul(3).add(U.th))))).mul(0.245);
      const q = v.mul(U.ext.mul(0.1).add(0.872)), bb = b.sub(sin(b.mul(4)).mul(0.21)), x = q.mul(cos(bb)), y = q.mul(sin(bb)), at = (p: N, s: N): [N, N] => { const d = length(vec3(float(1).sub(p), s, 0)), e = length(vec3(p.add(1), s, 0)); return [log(e.div(d)).mul(0.5), atan(s, p.add(1)).add(atan(s, float(1).sub(p))).mul(0.5)]; }, [hr, hi] = at(x, y), [kr, ki] = at(y.negate(), x), [lr, li] = at(x.mul(x).sub(y.mul(y)), x.mul(y).mul(2)), m = (p: N, s: N) => p.mul(ct).sub(s.mul(st)), sc = vec3(m(ki.mul(2), kr.mul(-2)), m(lr.mul(2), li.mul(2)), m(hi.mul(2), hr.mul(-2))).mul(0.17);
      const z = v.mul(2).sub(1), zc = z.mul(U.h), rc = U.neck.mul(cosh(zc.div(U.neck))), k = U.burst, rr = mix(rc, abs(z).mul(RR), k), zz = mix(zc, sign(z).mul(U.h), k), ri = vec3(rr.mul(cos(b)), zz, rr.mul(sin(b)).negate());
      return select(U.kind.equal(0), hel, select(U.kind.equal(1), en, select(U.kind.equal(2), sc, ri)));
    };
  }
  /** The wire frame: borders of the surface, as polylines in metres. */
  private frames(): P3[][] {
    const kind = this.params.str('kind'), th = this.th, e = this.num('extent'), run = (n: number, f: (s: number) => P3, s: number): P3[] => Array.from({ length: n + 1 }, (_, i) => { const p = f(i / n); return [p[0] * s, p[2] * s, -p[1] * s]; });
    if (kind === 'helicat') { const v = V * e; return [...[-1, 1].map((s) => run(SEG, (x) => helicat((x - 0.5) * TAU, s * v, th), 0.205)), ...[-1, 1].map((s) => run(96, (x) => helicat(s * Math.PI, (x - 0.5) * 2 * v, th), 0.205))]; }
    if (kind === 'enneper') return [run(110, (x) => enneper(1.5 * e, x * TAU, th), 0.245)]; if (kind === 'scherk') return [run(110, (x) => scherk(0.872 + 0.1 * e, x * TAU - 0.21 * Math.sin(4 * x * TAU), th), 0.17)];
    const h = this.half(); return [-1, 1].map((s) => run(SEG, (x) => [RR * Math.cos(x * TAU), RR * Math.sin(x * TAU), s * h], 1));
  }
  private half(): number { return RR * 0.82 * this.num('extent') ; }
  protected onParam(key: string, v: ParamValue): void { if (key === 'kind') { this.burst = 0; this.gone = false; this.clock = 0; this.u.drain.value = 0; if (v === 'rings') this.params.set('extent', 0.5); else if (this.num('extent') < 0.6) this.params.set('extent', 0.9); } if (key === 'wet') this.clock = 0; }
  protected onAction(): void { this.clock = 0; this.burst = 0; this.gone = false; if (this.params.str('kind') === 'rings' && this.half() / RR > CRITICAL) this.params.set('extent', 0.6); }
  protected onReset(): void { this.burst = 0; this.gone = false; this.clock = 0; this.body.rotation.y = 0; }
  protected tick(dt: number): void {
    this.clock += dt; this.u.time.value += dt; this.body.rotation.y += dt * this.num('spin') * 0.8; const kind = this.params.str('kind');
    if (this.params.bool('swing')) { if (kind === 'rings') { if (this.gone) { this.wait += dt; if (this.wait > 4) { this.wait = 0; this.onAction(); this.params.set('extent', 0.3); } } else this.params.set('extent', Math.min(1, this.num('extent') + dt * 0.055)); } else this.params.set('bend', 45 - 45 * Math.cos(this.time * 0.35 + 0.9)); }
    const k = this.half() / RR; if (kind === 'rings') { if (!this.gone && k > CRITICAL) { this.gone = true; this.wait = 0; this.ctx.audio.blip(this.body.getWorldPosition(new THREE.Vector3()), { freq: 1400, dur: 0.09, gain: 0.3, noise: true, q: 1.2, slide: 0.4 } as any); } if (this.gone) this.burst = Math.min(1, this.burst + dt * 5); }
  }
  protected frame(dt: number, info: FrameInfo): void {
    const kind = this.params.str('kind'), U = this.u, soap = this.params.str('look') === 'soap'; this.th = (this.num('bend') * Math.PI) / 180; U.kind.value = KINDS.indexOf(kind); U.th.value = this.th; U.ext.value = this.num('extent'); const h = this.half(), a = neck(RR, Math.min(h, RR * CRITICAL * 0.9999)) ?? RR * 0.55; U.h.value = h; U.neck.value = a; U.burst.value = kind === 'rings' ? this.burst : 0; U.drain.value = 700 - this.num('wet') * 900 + 420 * (1 - Math.exp(-this.clock * 0.03)); this.film.mesh.visible = soap; this.metal.mesh.visible = !soap;
    const F = this.frames(); let top: P3 = [0, -9, 0]; this.wires.forEach((w, i) => { const c = F[i]; w.mesh.visible = !!c; if (!c) return; for (const p of c) if (p[1] > top[1]) top = p; const loop = kind !== 'helicat'; w.update((loop ? c.slice(0, -1) : c).flat(), 0.0075, loop); });
    const s = Math.sin(this.body.rotation.y), co = Math.cos(this.body.rotation.y), P = (p: P3): P3 => [p[0] * co + p[2] * s, p[1] + CY, -p[0] * s + p[2] * co - 0.05], grey = new THREE.Color(0xb8b0a0); this.hook.set(0, 2.5, -0.05); const ends: P3[] = kind === 'rings' ? [0, 0.3333, 0.6667].map((x) => [RR * Math.cos(x * TAU), h, RR * Math.sin(x * TAU)] as P3) : [top]; ends.forEach((e, i) => { const q = P(e); this.thread.set(i, ...q, 0, 2.5, -0.05, 0.0013); this.thread.color(i, grey); }); this.thread.count = ends.length; this.thread.flush();
    this.screen.draw(dt, (g, W, H) => {
      const cell = (x: number, v: string, n: string, c: string = INK.white) => { write(g, v, W * x, H * 0.4, H * 0.3, c, { align: 'center', weight: 700 }); write(g, n, W * x, H * 0.75, H * 0.13, INK.text, { align: 'center' }); };
      if (kind === 'rings') { const k = h / RR, f = filmArea(RR, h), d = 2 * Math.PI * RR * RR; cell(0.16, (2 * k).toFixed(2), t(L('расстояние / радиус', 'distance / radius')), k > CRITICAL ? INK.red : INK.amber); cell(0.42, this.gone || f === null ? '×' : `${(f * 1e4).toFixed(0)}`, t(L('плёнка, см²', 'film, cm²')), k > EQUAL ? INK.red : INK.white); cell(0.64, `${(d * 1e4).toFixed(0)}`, t(L('два круга, см²', 'two discs, cm²'))); cell(0.86, '1.325', t(L('предел', 'limit')), INK.teal); }
      else { const coil = TAU * Math.cosh(V * this.num('extent')) * 0.205; cell(0.16, `${this.num('bend').toFixed(0)}°`, t(L('изгиб', 'bend')), INK.amber); cell(0.42, '0', t(L('средняя кривизна', 'mean curvature'))); if (kind === 'helicat') { cell(0.7, `${coil.toFixed(3)} ${t(L('м', 'm'))}`, t(L('длина витка не меняется', 'length of the coil, constant')), INK.teal); } else cell(0.7, kind === 'enneper' ? '1863' : '1834', t(L('год открытия', 'year of discovery')), INK.teal); }
    }, info.distance < 6);
  }
  protected onDispose(): void { this.film.dispose(); this.metal.dispose(); for (const w of this.wires) w.dispose(); this.thread.dispose(); }
}
