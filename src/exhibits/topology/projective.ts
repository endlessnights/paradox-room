import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { Arrows, Balls, Trails } from '../../visual/lines';
import { boy } from '../../science/surfaces';

const { uniform, vec2, vec3, sin, cos, float, mix, select, smoothstep, abs, fract, dot, length, max } = TSL;
const TAU = Math.PI * 2, BS = 0.62;

const cmul = (a: N, b: N): N => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x)));
/** Bryant-Kusner parametrisation; w is a point of the unit disc. */
const boyN = (w: N): N => {
  const w2 = cmul(w, w).toVar(), w3 = cmul(w2, w).toVar(), w4 = cmul(w2, w2), w6 = cmul(w3, w3).toVar(), d = vec2(w6.x.add(w3.x.mul(2.2360680)).sub(1), w6.y.add(w3.y.mul(2.2360680))).toVar(), dd = dot(d, d).toVar();
  const over = (n: N): N => vec2(n.x.mul(d.x).add(n.y.mul(d.y)), n.y.mul(d.x).sub(n.x.mul(d.y))), g = vec3(over(cmul(w, vec2(1, 0).sub(w4))).y.mul(-1.5), over(cmul(w, vec2(1, 0).add(w4))).x.mul(-1.5), over(vec2(w6.x.add(1), w6.y)).y.sub(dd.mul(0.5))).toVar(); return g.mul(dd.div(dot(g, g).max(1e-9)));
};
/** Boy's surface: the projective plane without a single sharp point, as a polished steel sculpture. */
export class Boy extends Experiment {
  private open = uniform(1); private phase = uniform(0); private bands = uniform(0); private skin!: ParamSurface; private body = new THREE.Group(); private arrows!: Arrows; private beads!: Balls; private trail!: Trails; private spin = 0; private openNow = 0.02; private ph = 0; private sig = '';
  constructor() {
    super({
      id: 'boy', wing: 'topology', title: L('Поверхность Боя', "Boy's surface"), category: 'exact', size: { w: 1.9, d: 1.9, h: 2.7 }, console: { x: 1.3, z: 1.2, rot: -0.4 }, view: { x: -0.1, z: 2.6, look: 1.55 }, spot: 1.1,
      card: {
        summary: L('В 1901 году Давид Гильберт поручил студенту Вернеру Бою доказать, что такой поверхности не бывает. Бой её нашёл: плоскость, у которой слиты противоположные точки края, гладкая повсюду.', 'In 1901 David Hilbert asked his student Werner Boy to prove that such a surface cannot exist. Boy found it: a plane whose opposite edge points are joined, smooth everywhere.'),
        change: L('«Раскрытие» выращивает поверхность из маленького кружка. Разрежьте её на ленты, пустите сетку течь, поверните скульптуру рукой.', '“Unfold” grows the surface from a small disc. Cut it into bands, let the grid flow, turn the sculpture by hand.'),
        observe: L('Две бусины стоят в противоположных точках края. Пока диск растёт, они далеко друг от друга, а в конце встречаются, и так по всему краю. Найдите точку, где сходятся сразу три листа.', 'Two beads sit at opposite points of the edge. While the disc grows they are far apart, at the end they meet, and so it is all along the edge. Find the point where three sheets meet at once.'),
        math: L('Параметризация Брайанта и Куснера, |w| ≤ 1:\nD = w⁶ + √5·w³ − 1\ng₁ = −(3/2) Im[w(1 − w⁴)/D]\ng₂ = −(3/2) Re[w(1 + w⁴)/D]\ng₃ = Im[(1 + w⁶)/D] − 1/2\np = g / |g|²,   p(w) = p(−w) при |w| = 1\nЭнергия Уилмора наименьшая: 12π', 'Parametrisation by Bryant and Kusner, |w| ≤ 1:\nD = w⁶ + √5·w³ − 1\ng₁ = −(3/2) Im[w(1 − w⁴)/D]\ng₂ = −(3/2) Re[w(1 + w⁴)/D]\ng₃ = Im[(1 + w⁶)/D] − 1/2\np = g / |g|²,   p(w) = p(−w) for |w| = 1\nWillmore energy is minimal: 12π'),
        limits: L('Форма точная. Сталь здесь проходит сквозь сталь: в трёх измерениях без самопересечений не обойтись.', 'The shape is exact. Here steel passes through steel: in three dimensions crossings cannot be avoided.'),
      },
      params: {
        open: { type: 'number', label: L('Раскрытие', 'Unfold'), min: 0.05, max: 1, default: 1, digits: 2 },
        bands: { type: 'bool', label: L('Ленты', 'Bands'), default: false },
        flow: { type: 'number', label: L('Течение', 'Flow'), min: -1, max: 1, default: 0, digits: 2 },
        colours: { type: 'bool', label: L('Два цвета', 'Two colours'), default: false },
        beads: { type: 'bool', label: L('Бусины', 'Beads'), default: true },
        normals: { type: 'bool', label: L('Нормали', 'Normals'), default: false },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.lathe('concrete', [[0.62, 0], [0.62, 0.05], [0.5, 0.34], [0.44, 0.4], [0, 0.4]], [0, 0, 0], { seg: 6 }); k.collider('cylinder', [0, 0.2, 0], [0.6, 0.4, 0.6]);
    k.lathe('steel', [[0.2, 0.4], [0.2, 0.415], [0.1, 0.43], [0.045, 0.5], [0.035, 0.62], [0.035, 0.72], [0.02, 0.8], [0, 0.81]], [0, 0, 0], { seg: 40 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.hexBolt([Math.cos(a) * 0.165, 0.415, Math.sin(a) * 0.165], [0, 0, 0], 0.016); }
    k.box('brass', 0.3, 0.09, 0.006, [0, 0.2, 0.505], { bevel: 0.003, }); k.label('WERNER BOY  1901', [0, 0.2, 0.5092], 0.03, { font: 'serif', weight: 700, color: '#20160a' } as any); this.addKit(k);
    this.skin = new ParamSurface({ nu: 260, nv: 70, fn: (u, v) => { const a = u.mul(TAU).add(this.phase), r = v.mul(this.open).mul(0.9995).add(0.0004); return boyN(vec2(cos(a), sin(a)).mul(r)).xzy.mul(vec3(1, -1, 1)).mul(BS); }, front: 0xb9bdc2, back: 0xb9bdc2, metal: 0.92, rough: 0.24, grid: [36, 12], gridColor: 0x15181c, cut: (u, v) => fract(u.mul(36)).sub(0.5).abs().greaterThan(0.31).and(fract(v.mul(12)).sub(0.5).abs().lessThan(0.31)).and(this.bands.greaterThan(0.5)).and(v.lessThan(0.965)) });
    this.body.position.set(0, 0.8, 0); this.root.add(this.body); this.add(this.skin.mesh, this.body);
    this.beads = new Balls(2, { metal: 0.1, rough: 0.2, emissive: 1.6 }); this.beads.color(0, 0xff7a2a); this.beads.color(1, 0x3aa0ff); this.beads.count = 2; this.add(this.beads.mesh, this.body);
    this.arrows = new Arrows(160, { metal: 0.3, rough: 0.4, emissive: 0.4 }); this.add(this.arrows.mesh, this.body); this.arrows.mesh.visible = false; this.trail = new Trails(2, 260, { width: 0.012, life: 5 }); this.trail.paint(0, 0xff7a2a); this.trail.paint(1, 0x3aa0ff); this.add(this.trail.mesh, this.body);
    const g = new THREE.Object3D(); g.position.set(0, 1.55, 0); this.root.add(g); this.turnable(g, 0.75, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.body.rotation.y += a; }); this.lift();
  }
  private p(r: number, a: number): number[] { const q = boy(r * Math.cos(a), r * Math.sin(a)); return [q[0] * BS, -q[2] * BS, q[1] * BS]; }
  private low = 0;
  private lift(): void { let m = 9; for (let i = 0; i < 40; i++) for (let j = 0; j <= 24; j++) m = Math.min(m, this.p((j / 24) * this.openNow, (i / 40) * TAU)[1]); this.low = m; }
  protected onParam(key: string, v: ParamValue): void { if (key === 'bands') this.bands.value = v ? 1 : 0; if (key === 'colours') { (this.skin.back.value as THREE.Color).set(v ? 0x9c3a12 : 0xb9bdc2); (this.skin.front.value as THREE.Color).set(v ? 0x1d5f74 : 0xb9bdc2); } if (key === 'grid') this.skin.gridMix.value = v ? 1 : 0; if (key === 'normals') this.arrows.mesh.visible = !!v; this.sig = ''; }
  protected onReset(): void { this.spin = 0; this.ph = 0; this.trail.clear(); }
  protected tick(dt: number): void { this.ph += this.num('flow') * dt * 0.5; }
  protected frame(dt: number, info: FrameInfo): void {
    const o0 = this.openNow; this.openNow += (this.num('open') - this.openNow) * (1 - Math.exp(-dt * 1.6)); if (Math.abs(o0 - this.openNow) > 1e-4) { this.lift(); this.sig = ''; } this.open.value = this.openNow; this.phase.value = this.ph;
    this.spin *= Math.exp(-dt * 1.4); this.body.rotation.y += (this.spin * 0.5 + (this.paused ? 0 : 0.13)) * dt; this.body.position.y = 0.79 - this.low;
    const on = this.params.bool('beads') && info.distance < 12; this.beads.mesh.visible = this.trail.mesh.visible = on; if (on) { const a = this.time * 0.5; [0, Math.PI].forEach((b, i) => { const q = this.p(this.openNow, a + b); this.beads.set(i, q[0], q[1], q[2], 0.024 - i * 0.002); if (this.openNow < 0.97) this.trail.push(i, q[0], q[1], q[2], this.time); else this.trail.push(i, NaN, 0, 0, 0); }); this.beads.flush(); this.trail.flush(this.time); }
    const s = `${this.openNow.toFixed(3)}`; if (this.arrows.mesh.visible && this.sig !== s) { this.sig = s; let n = 0; const c = new THREE.Color(); for (let j = 1; j <= 6; j++) for (let i = 0; i < 4 + j * 4 && n < 160; i++) { const r = ((j - 0.3) / 6) * this.openNow, a = (i / (4 + j * 4)) * TAU, e = 0.004, p = this.p(r, a), x = this.p(r + e, a), y = this.p(r, a + e / Math.max(r, 0.05)); const u = new THREE.Vector3(x[0] - p[0], x[1] - p[1], x[2] - p[2]).cross(new THREE.Vector3(y[0] - p[0], y[1] - p[1], y[2] - p[2])).normalize().multiplyScalar(0.13); this.arrows.set(n, p[0], p[1], p[2], u.x, u.y, u.z, 0.0035); this.arrows.color(n++, c.setHSL(0.08 + (r / this.openNow) * 0.45, 0.8, 0.5)); } this.arrows.count = n; this.arrows.flush(); }
  }
}

const HR = 0.31, HX = -0.52, SX = 0.5, TY = 1.28;
/** Two glasses for one surface: a hemisphere with joined rim points, and its image in space. */
export class Projective extends Experiment {
  private kind = uniform(new THREE.Vector3(1, 0, 0)); private P = uniform(new THREE.Vector3(0.3, 0.2, 0.93)); private T = uniform(new THREE.Vector3(1, 0, 0)); private B = uniform(new THREE.Vector3(0, 1, 0)); private k = [1, 0, 0];
  private dome!: ParamSurface; private image!: ParamSurface; private bodyR = new THREE.Group(); private p = new THREE.Vector3(0.3, 0.2, 0.93).normalize(); private d = new THREE.Vector3(1, 0.35, 0); private nrm = 1; private spin = 0; private drag = false;
  constructor() {
    super({
      id: 'projective', wing: 'topology', title: L('Проективная плоскость', 'The projective plane'), category: 'exact', size: { w: 2, d: 1.1, h: 1.9 }, console: { x: 1.4, z: 0.85, rot: -0.4 }, view: { x: -0.1, z: 1.75, look: 1.25 }, spot: 0.9,
      card: {
        summary: L('Возьмите полусферу и договоритесь: уходя за край, вы сразу появляетесь с противоположной стороны. Справа та же самая поверхность собрана в пространстве целиком.', 'Take a hemisphere and agree that whoever leaves over the rim appears at once on the opposite side. On the right the very same surface is put together in space.'),
        change: L('Ведите бабочку пальцем по левому стеклу или дайте ей лететь самой. Выберите, какой моделью показать поверхность: римской Штейнера, скрещённым колпаком или Аперы.', 'Guide the butterfly over the left glass or let it fly by itself. Choose the model on the right: Steiner’s Roman surface, the cross-cap, or Apéry’s form of Boy’s surface.'),
        observe: L('Слева бабочка перескакивает с края на край, справа летит без остановки. После перехода её правое крыло стало левым: на этой поверхности нельзя договориться, где право.', 'On the left the butterfly jumps from rim to rim, on the right it flies without a break. After the jump its right wing has become the left one: on this surface nobody can agree which way is right.'),
        math: L('RP² = S² / (p ~ −p),  χ = 1\nРимская:          (yz, zx, xy)\nСкрещённый колпак: (yz, xy, (x² − y²)/2)\nАпери: семейство от римской (α = 0)\nк поверхности Боя (α = 1)\nВсе формулы чётные: p и −p дают одну точку.', 'RP² = S² / (p ~ −p),  χ = 1\nRoman:     (yz, zx, xy)\nCross-cap: (yz, xy, (x² − y²)/2)\nApéry: a family from the Roman surface\n(α = 0) to Boy’s surface (α = 1)\nAll formulas are even: p and −p coincide.'),
        limits: L('У римской поверхности и колпака есть острые точки «щипка». Это свойство моделей, а не самой плоскости: в четырёх измерениях она вкладывается гладко.', 'The Roman surface and the cross-cap have sharp pinch points. They belong to the models, not to the plane itself: in four dimensions it can be embedded smoothly.'),
      },
      params: {
        model: { type: 'enum', label: L('Модель', 'Model'), default: 'roman', options: [{ value: 'roman', label: L('римская', 'Roman') }, { value: 'cap', label: L('колпак', 'cross-cap') }, { value: 'apery', label: L('Апери', 'Apéry') }] },
        speed: { type: 'number', label: L('Полёт', 'Flight'), min: 0, max: 1.5, default: 0.45, digits: 2 },
        turn: { type: 'number', label: L('Вираж', 'Veer'), min: -1, max: 1, default: 0.12, digits: 2 },
        glass: { type: 'number', label: L('Прозрачность', 'Transparency'), min: 0, max: 1, default: 0.4, digits: 2 },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.table(1.95, 0.84, 0.86, [0, 0, 0], { top: 'walnutGloss', legs: 'brassDark' });
    for (const x of [HX, SX]) k.lathe('brass', [[0.19, 0.84], [0.19, 0.852], [0.15, 0.87], [0.04, 0.885], [0.02, 0.91], [0.02, TY - 0.4 + 0.02]], [x, 0, -0.04], { seg: 44 });
    const h = k.at(HX, TY, -0.04, 0.5, 0, 0); h.torus('brass', HR + 0.011, 0.011, [0, 0, 0], { seg: 96, sides: 12 }); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; h.sphere(this.ctx.lib.glow(new THREE.Color().setHSL(((i % 12) / 12) * 0.86, 0.85, 0.5).getHex(), 1.4), 0.0085, [Math.cos(a) * (HR + 0.024), 0, Math.sin(a) * (HR + 0.024)], 10); }
    k.tube('brass', [[HX, TY - 0.38, -0.04], [HX, TY - 0.36, -0.2], [HX, TY - 0.16, -0.34], [HX, TY + 0.14, -0.325]], 0.009, { smooth: 24, sides: 10 }); for (const s of [-1, 1]) k.tube('brass', [[HX, TY - 0.36, -0.04], [HX + s * 0.22, TY - 0.3, 0], [HX + s * 0.318, TY - 0.02, -0.04]], 0.009, { smooth: 20, sides: 10 });
    k.label(L('ПОЛУСФЕРА', 'HEMISPHERE'), [HX, 0.8175, 0.4345], 0.016, { weight: 700 }); k.label(L('ЕЁ ОБРАЗ', 'ITS IMAGE'), [SX, 0.8175, 0.4345], 0.016, { weight: 700 }); this.addKit(k);
    const dir = (u: N, v: N): N => { const a = u.mul(TAU), t = v.mul(Math.PI / 2); return vec3(sin(t).mul(cos(a)), sin(t).mul(sin(a)), cos(t)); }, ka = this.kind;
    const img = (n: N): N => { // Apéry's family written with the same unit vector
      const x = n.x, y = n.y, z = n.z, A = vec3(y.mul(z), z.mul(x), x.mul(y)).mul(1.25), C = vec3(y.mul(z).mul(1.15), x.mul(x).sub(y.mul(y)).mul(0.5), x.mul(y).mul(1.15)).add(vec3(0, 0, 0)), s = x.mul(x).add(y.mul(y)).toVar(), c2 = z.mul(z), rt = Math.SQRT2; void s;
      const d = float(2).sub(x.mul(x).mul(x).sub(x.mul(y).mul(y).mul(3)).mul(0)).toVar(), R2 = max(s, 1e-7), r = TSL.sqrt(R2), q3 = r.mul(r).mul(r), S3 = y.mul(3).mul(x.mul(x)).sub(y.mul(y).mul(y)).div(q3), den = float(2).sub(S3.mul(r).mul(z).mul(2 * rt)), cu = x.div(r), su = y.div(r), c22 = cu.mul(cu).sub(su.mul(su)), s22 = cu.mul(su).mul(2), sv = r.mul(z).mul(2);
      const B = vec3(c22.mul(rt).mul(s).add(cu.mul(sv)).div(den), s.mul(3).div(den).sub(0.72), s22.mul(rt).mul(s).sub(su.mul(sv)).div(den)).mul(0.36); void d; void c2; return A.mul(ka.x).add(C.mul(ka.y)).add(B.mul(ka.z)).mul(0.62); };
    const insect = (u: N, v: N): { near: N; body: N; right: N; left: N; spot: N } => { // drawn in tangent coordinates of the point, so both glasses show the same insect
      const n = dir(u, v).toVar(), s = dot(n, this.P).toVar(), m = select(s.greaterThan(0), n, n.negate()), a = dot(m, this.T).div(0.2), b = dot(m, this.B).div(0.2), q = vec2(a, b), near = abs(s).greaterThan(0.8);
      const body = length(vec2(a.mul(0.55), b.mul(4))).lessThan(0.42), right = length(vec2(a.sub(0.12).mul(1.25), b.sub(0.5).mul(1.1))).lessThan(0.48).or(length(vec2(a.add(0.42).mul(1.6), b.sub(0.36).mul(1.5))).lessThan(0.4)), left = length(vec2(a.sub(0.12).mul(1.25), b.add(0.5).mul(1.1))).lessThan(0.48).or(length(vec2(a.add(0.42).mul(1.6), b.add(0.36).mul(1.5))).lessThan(0.4)), spot = length(q.sub(vec2(0.2, 0.55))).lessThan(0.14).or(length(q.sub(vec2(0.2, -0.55))).lessThan(0.14));
      return { near, body, right, left, spot }; };
    const butterfly = (u: N, v: N, base: N): N => { const { near, body, right, left, spot } = insect(u, v); let c = select(near.and(right), vec3(1.0, 0.22, 0.03), base); c = select(near.and(left), vec3(0.03, 0.3, 0.95), c); c = select(near.and(spot), vec3(0.98, 0.9, 0.6), c); return select(near.and(body), vec3(0.02), c); };
    const dense = (u: N, v: N): N => { const { near, body, right, left } = insect(u, v); return select(near.and(body.or(right).or(left)), float(0.96), smoothstep(0.955, 0.985, v).mul(0.8)); };
    const rim = (u: N, v: N, base: N): N => { const h = fract(u.mul(2)), col = TSL.cos(vec3(h.mul(6.0), h.mul(6.0).add(4.2), h.mul(6.0).add(2.1))).mul(0.5).add(0.5); return butterfly(u, v, mix(base, col.mul(col), smoothstep(0.955, 0.985, v))); };
    this.dome = new ParamSurface({ nu: 120, nv: 48, film: true, fn: (u, v) => dir(u, v).xzy.mul(vec3(1, 1, -1)).mul(HR), front: 0x24504c, back: 0x24504c, rough: 0.12, clearcoat: 1, grid: [24, 8], gridColor: 0xa9d6cc, paint: rim, dense }); const dg = new THREE.Group(); dg.position.set(HX, TY, -0.04); dg.rotation.x = 0.5; this.root.add(dg); this.add(this.dome.mesh, dg); this.domeG = dg;
    this.image = new ParamSurface({ nu: 200, nv: 90, film: true, fn: (u, v) => img(dir(u, v)), front: 0x7a3f14, back: 0x1c5560, rough: 0.16, clearcoat: 1, grid: [24, 8], gridColor: 0xe8c890, paint: rim, dense }); this.bodyR.position.set(SX, TY, -0.04); this.root.add(this.bodyR); this.add(this.image.mesh, this.bodyR);
    const hit = new THREE.Object3D(); hit.position.copy(dg.position); this.root.add(hit); this.touch({ object: hit, radius: HR * 1.1, cursor: 'grab', hint: L('Вести бабочку', 'Guide the butterfly'), reach: 2.8, onPress: () => { this.drag = true; }, onDrag: (i) => this.aim(i.ray), onRelease: () => { this.drag = false; } });
    const g = new THREE.Object3D(); g.position.copy(this.bodyR.position); this.root.add(g); this.turnable(g, 0.34, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.bodyR.rotation.y += a; }); this.skinLook();
  }
  private domeG!: THREE.Group;
  private aim(ray: THREE.Ray): void { const r = ray.clone().applyMatrix4(this.domeG.matrixWorld.clone().invert()), h = r.intersectSphere(new THREE.Sphere(new THREE.Vector3(), HR), new THREE.Vector3()); if (!h) return; const q = new THREE.Vector3(h.x, -h.z, h.y).normalize(); if (q.z < 0) { q.z = 0.001; q.normalize(); } const m = q.clone().sub(this.p); if (m.length() > 0.004 && m.length() < 1.2) this.d.lerp(m.normalize(), 0.25); this.p.copy(q); this.tidy(); }
  private tidy(): void { this.p.normalize(); this.d.addScaledVector(this.p, -this.d.dot(this.p)); if (this.d.lengthSq() < 1e-6) this.d.set(this.p.y, -this.p.x, 0.01).addScaledVector(this.p, 0); this.d.addScaledVector(this.p, -this.d.dot(this.p)).normalize(); if (this.p.z < 0) { this.p.negate(); this.d.negate(); this.nrm = -this.nrm; this.ctx.audio.blip(this.domeG.getWorldPosition(new THREE.Vector3()), { freq: 1500, dur: 0.18, gain: 0.07 }); } }
  private skinLook(): void { const o = 1 - this.num('glass') * 0.75; for (const s of [this.dome, this.image]) { s.opacity.value = s === this.dome ? o * 0.5 : o; s.gridMix.value = this.params.bool('grid') ? 0.8 : 0; } }
  protected onParam(_k: string, _v: ParamValue): void { this.skinLook(); }
  protected onReset(): void { this.p.set(0.3, 0.2, 0.93).normalize(); this.d.set(1, 0.35, 0); this.nrm = 1; this.spin = 0; }
  protected tick(dt: number): void { if (this.drag) return; const v = this.num('speed') * dt, b = this.p.clone().cross(this.d).multiplyScalar(this.nrm); this.d.addScaledVector(b, this.num('turn') * dt * 0.9); this.p.addScaledVector(this.d, v); this.tidy(); }
  protected frame(dt: number, _i: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 2.4), n = ['roman', 'cap', 'apery'].indexOf(this.params.str('model')); for (let i = 0; i < 3; i++) this.k[i] += ((i === n ? 1 : 0) - this.k[i]) * e; this.kind.value.set(this.k[0], this.k[1], this.k[2]);
    this.P.value.copy(this.p); this.T.value.copy(this.d); this.B.value.copy(this.p).cross(this.d).multiplyScalar(this.nrm); this.spin *= Math.exp(-dt * 1.4); this.bodyR.rotation.y += (this.spin * 0.5 + (this.paused ? 0 : 0.2)) * dt;
  }
}
