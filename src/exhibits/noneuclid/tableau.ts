import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { angleOf, apply, compose, identity, inverse, mirror, neighbours, norm, radius, translate, type C, type Mob } from '../../science/mobius';
import { GLOW } from '../../rendering/adapt';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';

const { Fn, If, Loop, Break, vec2, vec3, vec4, float, int, uniform, mix, smoothstep, positionLocal, abs, atan, length, dot, cos, sin, select, round, max, min, fwidth, exp, color, step } = TSL;
const R = 0.84, PAIRS = ['7,3', '5,4', '4,5', '8,3', '3,7', '6,4', '4,4', '6,3', '5,3', '3,5'];

/** A round enamel table that shows a whole infinite hyperbolic plane and lets the visitor push it about. */
export class HyperbolicTable extends Experiment {
  private M: Mob = identity(-1); private G: Mob = identity(-1); private hop: Mob[] = []; private face = new THREE.Group(); private last: C | null = null; private vel: C = [0, 0]; private walked = 0;
  private a = uniform(new THREE.Vector2(1, 0)); private b = uniform(new THREE.Vector2()); private k = uniform(-1); private p = uniform(7); private c = uniform(1); private r = uniform(1); private corner = uniform(new THREE.Vector2()); private zoom = uniform(1); private model = uniform(0); private style = uniform(0); private rings = uniform(0);
  private trail: C[] = []; private line = new Lines(700, { width: 0.009, bright: 1.6 }); private pin!: THREE.Group; private screen!: Screen;

  constructor() {
    super({
      id: 'hyperbolic-table', wing: 'noneuclid', title: L('Вся плоскость на одном столе', 'A whole plane on one table'), category: 'exact', size: { w: 2.1, d: 1.9, h: 1.9 }, console: { x: 1.55, z: 0.85, rot: -0.4 }, view: { x: -0.15, z: 1.95, look: 1.0 }, spot: 0.15, transport: true,
      card: {
        summary: L('Все плитки на этом столе одинаковые. К краю они только кажутся меньше: карта сжимает бесконечную гиперболическую плоскость в круг, как глобус сжимается в плоскую карту.', 'All tiles on this table are equal. They only seem to shrink towards the rim: the map squeezes an infinite hyperbolic plane into a disc, just as an atlas flattens the globe.'),
        change: L('Тяните узор рукой, сколько угодно далеко. Меняйте плитку: сколько сторон и сколько плиток сходится в углу. Выбирайте карту той же плоскости.', 'Drag the pattern by hand as far as you like. Change the tile: how many sides and how many tiles meet at a corner. Choose another map of the same plane.'),
        observe: L('Обведите узор по кругу и верните флажок на место: он окажется повёрнут, хотя вы его не вращали. Угол поворота равен площади, которую вы обошли. Семиугольники по три в углу на ровном полу не уложить, а здесь им самое место.', 'Lead the pattern round in a circle and bring the flag back: it has turned, though you never rotated it. The angle equals the area you walked around. Heptagons, three to a corner, cannot pave a flat floor, yet here they fit perfectly.'),
        math: L('Расстояние в диске Пуанкаре:\nds = 2·|dz| / (1 − |z|²)\nДвижения:\nz переходит в (a·z + b)/(b*·z + a*)\nПлитки {p, q}:\n1/p + 1/q < 1/2  гиперболическая\n1/p + 1/q = 1/2  плоскость\n1/p + 1/q > 1/2  сфера', 'Distance in the Poincaré disc:\nds = 2·|dz| / (1 − |z|²)\nMotions:\nz goes to (a·z + b)/(b*·z + a*)\nTiles {p, q}:\n1/p + 1/q < 1/2  hyperbolic\n1/p + 1/q = 1/2  plane\n1/p + 1/q > 1/2  sphere'),
        limits: L('Узор считается точно в каждой точке, ближе всего к краю плитки мельче пикселя и сливаются в средний цвет. Цвета и эмаль придуманы.', 'The pattern is exact at every point. Right at the rim the tiles are smaller than a pixel and blend into an average colour. Colours and enamel are invented.'),
      },
      params: {
        tile: { type: 'enum', label: L('Плитка', 'Tile'), default: '7,3', options: PAIRS.map((s) => ({ value: s, label: L(`{${s.replace(',', ', ')}}`, `{${s.replace(',', ', ')}}`) })) },
        map: { type: 'enum', label: L('Карта', 'Map'), default: 'disc', options: [{ value: 'disc', label: L('Пуанкаре', 'Poincaré') }, { value: 'klein', label: L('Клейн', 'Klein') }, { value: 'half', label: L('полуплоскость', 'half-plane') }, { value: 'band', label: L('полоса', 'band') }] },
        style: { type: 'enum', label: L('Узор', 'Pattern'), default: 'rose', options: [{ value: 'rose', label: L('розетки', 'rosettes') }, { value: 'tri', label: L('треугольники', 'triangles') }, { value: 'tile', label: L('плитки', 'tiles') }] },
        walk: { type: 'number', label: L('Прогулка', 'Stroll'), min: 0, max: 1.5, default: 0.12, digits: 2 },
        rings: { type: 'bool', label: L('Расстояния', 'Distances'), default: false },
        home: { type: 'action', label: L('К началу', 'Back home') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.lathe('walnutGloss', [[0.55, 0], [0.55, 0.06], [0.5, 0.1], [0.2, 0.16], [0.13, 0.3], [0.17, 0.5], [0.1, 0.62], [0.12, 0.7]], [0, 0, 0], { seg: 64 }); k.torus('brass', 0.53, 0.012, [0, 0.07, 0], { seg: 90 }); k.lathe('brass', [[0.125, 0.7], [0.15, 0.72], [0.15, 0.76], [0.06, 0.8], [0, 0.82]], [0, 0, 0], { seg: 40 }); k.collider('cylinder', [0, 0.45, 0], [0.55, 0.9, 0]); k.collider('box', [0, 0.95, 0], [1.5, 0.35, 1.2]);
    const tilt = 0.5, f = k.at(0, 0.98, 0, tilt); f.lathe('walnutGloss', [[0, -0.14], [0.4, -0.12], [R - 0.02, -0.05], [R + 0.1, -0.04], [R + 0.13, -0.01], [R + 0.13, 0.015], [R + 0.1, 0.035], [R + 0.03, 0.035], [R + 0.008, 0.01]], [0, 0, 0], { seg: 120 }); f.torus('brass', R + 0.014, 0.014, [0, 0.016, 0], { seg: 160 }); f.torus('brass', R + 0.1, 0.005, [0, 0.036, 0], { seg: 160 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, l = i % 6 ? 0.018 : 0.034; f.at(0, 0, 0, 0, a).box('brass', 0.002, 0.002, l, [0, 0.0352, R + 0.075], { bevel: 0 }); } for (const s of [-1, 1]) { k.rod('brass', [s * 0.09, 0.78, 0], [s * 0.3, 0.9, 0.02], 0.022); }
    screenCase(k, 0.5, 0.2, [0, 0.33, 0.42], [-0.35, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.addKit(k); this.screen = new Screen(0.5, 0.2, 1400, 10); this.screen.mesh.position.set(0, 0.339, 0.444); this.screen.mesh.rotation.x = -0.35; this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.face.position.set(0, 0.98, 0); this.face.rotation.x = tilt; this.root.add(this.face); const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.012, 160), this.material()); const plane = new THREE.Group(); plane.rotation.x = -Math.PI / 2; plane.position.y = 0.012; plane.add(disc); this.face.add(plane); this.plane = plane; disc.receiveShadow = true; plane.add(this.line.mesh);
    const q = this.kit(); q.cyl('brass', 0.016, 0.006, [0, 0, 0.003], { r: [Math.PI / 2, 0, 0], seg: 24 }); q.rod('steel', [0, 0, 0], [0, 0, 0.11], 0.0028, 10); q.extrude('enamelRed', [[0, 0], [0.065, 0.018], [0, 0.036]], 0.003, [0.002, 0, 0.07], { r: [Math.PI / 2, 0, 0], bevel: 0.0005 }); this.pin = q.build('flag'); plane.add(this.pin);
    const h = new THREE.Vector3(), at = (ray: THREE.Ray): C | null => { const i = plane.worldToLocal(h.copy(ray.origin)).clone(), d = ray.direction.clone().transformDirection(new THREE.Matrix4().copy(plane.matrixWorld).invert()); if (Math.abs(d.z) < 1e-4) return null; const s = -i.z / d.z; if (s < 0) return null; const z: C = [(i.x + d.x * s) / R, (i.y + d.y * s) / R], l = Math.hypot(...z); if (l > 0.97) { z[0] *= 0.97 / l; z[1] *= 0.97 / l; } return this.toChart(z); };
    this.touch({ object: disc, radius: R * 0.95, cursor: 'grab', hint: L('Тянуть плоскость', 'Drag the plane'), reach: 3, onPress: (i: any) => { this.last = at(i.ray); this.vel = [0, 0]; }, onDrag: (i: any) => { const z = at(i.ray); if (z && this.last) { const T = compose(translate(z, this.kv), inverse(translate(this.last, this.kv))); this.move(T); this.vel = [T.b[0] * 8, T.b[1] * 8]; } this.last = z; }, onRelease: () => { this.last = null; }, onWheel: (s: number) => this.move({ a: [Math.cos(s * 0.05), Math.sin(s * 0.05)], b: [0, 0], k: this.kv }) } as never);
    this.choose();
  }
  private plane!: THREE.Group;
  private get kv(): number { return this.k.value as number; }
  /** From the picture on the table to the stereographic chart, and back. */
  private toChart(z: C): C {
    const m = this.kv ? this.params.str('map') : 'disc', r2 = z[0] ** 2 + z[1] ** 2, zm = this.zoom.value as number;
    if (m === 'klein') { const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - r2))); return [z[0] * s, z[1] * s]; }
    if (this.kv < 0 && m === 'half') { const x = z[0] * 1.5, y = (z[1] + 1.02) * 0.95, d = x * x + (y + 1) ** 2; return [(x * x + y * y - 1) / d, (-2 * x) / d]; }
    if (this.kv < 0 && m === 'band') { const x = z[0] * 1.7, y = (z[1] * Math.PI) / 4, d = Math.cosh(2 * x) + Math.cos(2 * y); return [Math.sinh(2 * x) / d, Math.sin(2 * y) / d]; }
    return [z[0] * zm, z[1] * zm];
  }
  private toTable(w: C): C {
    const m = this.kv ? this.params.str('map') : 'disc', r2 = w[0] ** 2 + w[1] ** 2, zm = this.zoom.value as number;
    if (m === 'klein') { if (this.kv > 0 && r2 > 1) return [9, 9]; return [(2 * w[0]) / (1 + r2), (2 * w[1]) / (1 + r2)]; }
    if (this.kv < 0 && m === 'half') { const d = (1 - w[0]) ** 2 + w[1] ** 2; return [(-2 * w[1]) / d / 1.5, (1 - r2) / d / 0.95 - 1.02]; }
    if (this.kv < 0 && m === 'band') { const x = 0.25 * Math.log(((1 + w[0]) ** 2 + w[1] ** 2) / ((1 - w[0]) ** 2 + w[1] ** 2)), y = 0.5 * Math.atan2(2 * w[1], 1 - r2); return [x / 1.7, (y * 4) / Math.PI]; }
    return [w[0] / zm, w[1] / zm];
  }
  private choose(): void {
    const [p, q] = this.params.str('tile').split(',').map(Number), m = mirror(p, q); this.k.value = m.k; this.p.value = p; this.c.value = m.k > 0 ? -m.c : m.c; this.r.value = m.r; (this.corner.value as THREE.Vector2).set(m.corner * Math.cos(Math.PI / p), m.corner * Math.sin(Math.PI / p)); this.zoom.value = m.k > 0 ? 1.9 : m.k ? 1 : 1.5; this.hop = neighbours(p, q); this.home();
  }
  private home(): void { this.M = identity(this.kv); this.G = identity(this.kv); this.trail = [[0, 0]]; this.vel = [0, 0]; this.walked = 0; }
  private move(T: Mob): void {
    this.M = compose(T, this.M); this.G = compose(T, this.G); this.walked += radius(Math.hypot(T.b[0], T.b[1]) / Math.hypot(T.a[0], T.a[1]), this.kv);
    // keep the numbers small: jump to the equivalent place nearest to the centre
    for (let n = 0; n < 6; n++) { let best: Mob | null = null, d = Math.hypot(...apply(this.M, [0, 0])) * 0.999; for (const h of this.hop) { const m = compose(this.M, h), e = Math.hypot(...m.b) / Math.max(1e-9, Math.hypot(...m.a)); if (e < d) { d = e; best = m; } } if (!best) break; this.M = best; }
    const c = apply(inverse(this.G), [0, 0]), l = this.trail[this.trail.length - 1]; if (!l || Math.hypot(...apply(this.G, l)) > 0.03) { if (Number.isFinite(c[0])) this.trail.push(c); if (this.trail.length > 330) this.trail.shift(); }
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'tile') this.choose(); }
  protected onAction(): void { this.home(); }
  protected onReset(): void { this.choose(); }

  private material(): THREE.Material {
    const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.12, clearcoatRoughness: 0.3, specularIntensity: 0.35 }), P = Math.PI;
    const out = Fn(() => {
      const z0 = positionLocal.xy.div(R).toVar(), r2 = dot(z0, z0), z = z0.mul(this.zoom).toVar(), ok = float(1).toVar(), hyp = this.k.lessThan(0);
      If(this.model.equal(1).and(this.k.notEqual(0)), () => { z.assign(z0.div(float(1).add(r2.oneMinus().max(0).sqrt()))); });
      If(this.model.equal(2).and(hyp), () => { const x = z0.x.mul(1.5), y = z0.y.add(1.02).mul(0.95), d = x.mul(x).add(y.add(1).mul(y.add(1))); z.assign(vec2(x.mul(x).add(y.mul(y)).sub(1), x.mul(-2)).div(d)); });
      If(this.model.equal(3).and(hyp), () => { const x = z0.x.mul(3.4), y = z0.y.mul(P / 2), e = exp(x), ch = e.add(float(1).div(e)).mul(0.5), sh = e.sub(float(1).div(e)).mul(0.5), d = ch.add(cos(y)); z.assign(vec2(sh, sin(y)).div(d)); });
      If(hyp.and(dot(z, z).greaterThan(0.99999)), () => { ok.assign(0); z.mulAssign(0.5); });
      const met = this.k.mul(dot(z, z)).add(1).max(1e-5).toVar(), px = length(vec2(fwidth(z.x), fwidth(z.y))).mul(1.4).div(met).toVar(); // half of the metric: the local size of a pixel
      const dist = length(z).toVar(), cm = (u: N, v: N) => vec2(u.x.mul(v.x).sub(u.y.mul(v.y)), u.x.mul(v.y).add(u.y.mul(v.x))), cd = (u: N, v: N) => vec2(u.x.mul(v.x).add(u.y.mul(v.y)), u.y.mul(v.x).sub(u.x.mul(v.y))).div(dot(v, v));
      const A = this.a, B = this.b, aa = vec2(A.x, A.y.negate()), w = cd(cm(aa, z).sub(B), cm(vec2(this.k.mul(B.x), this.k.mul(B.y).negate()), z).add(A)).toVar(), par = float(0).toVar(), sec = float(P * 2).div(this.p).toVar(), n = float(0).toVar();
      Loop({ start: int(0), end: int(48), type: 'int', condition: '<' }, () => {
        const an = round(atan(w.y, w.x).div(sec)).mul(sec).negate(), c = cos(an), s = sin(an); w.assign(vec2(w.x.mul(c).sub(w.y.mul(s)), w.x.mul(s).add(w.y.mul(c)))); If(w.y.lessThan(0), () => { w.y.assign(w.y.negate()); par.assign(par.oneMinus()); });
        const q = w.sub(vec2(this.c, 0)).toVar(), d2 = dot(q, q).toVar(), out2 = select(this.k.equal(0), w.x.greaterThan(this.c.add(1e-5)), select(hyp, d2.lessThan(this.r.mul(this.r).mul(0.99999)), d2.greaterThan(this.r.mul(this.r).mul(1.00001))));
        If(out2.not(), () => { Break(); });
        If(this.k.equal(0), () => { w.x.assign(this.c.mul(2).sub(w.x)); }).Else(() => { w.assign(vec2(this.c, 0).add(q.mul(this.r.mul(this.r).div(d2)))); }); par.assign(par.oneMinus()); n.addAssign(1);
      });
      const g = this.k.mul(dot(w, w)).add(1).toVar(), al = sec.mul(0.5), line = (d: N, wd: number) => smoothstep(float(wd).add(px), float(wd).sub(px), abs(d).div(g)), e1 = w.y, e2 = w.y.mul(cos(al)).sub(w.x.mul(sin(al))), e3 = select(this.k.equal(0), w.x.sub(this.c), length(w.sub(vec2(this.c, 0))).sub(this.r)), dv = length(w.sub(this.corner)).div(g), dc = length(w).div(g), de = length(w.sub(vec2(this.corner.x.mul(0).add(select(this.k.equal(0), this.c, select(hyp, this.c.sub(this.r), this.c.add(this.r)))), 0))).div(g);
      const far = smoothstep(0.05, 0.5, dist.div(this.zoom)), hue = mix(vec3(0.62, 0.16, 0.06), vec3(0.03, 0.2, 0.26), far), hue2 = mix(vec3(0.75, 0.46, 0.12), vec3(0.04, 0.07, 0.24), far), cream = vec3(0.72, 0.62, 0.44);
      const gold = float(0).toVar(), col = vec3(0).toVar();
      If(this.style.equal(1), () => { col.assign(mix(hue, mix(cream, hue2, far.mul(0.8)), par)); gold.assign(max(line(e1, 0.006), max(line(e2, 0.006), line(e3, 0.012)))); })
        .ElseIf(this.style.equal(2), () => { col.assign(mix(hue2, hue, smoothstep(0.02, 0.26, abs(e3).div(g)))); gold.assign(line(e3, 0.017)); })
        .Else(() => {
          const rose = smoothstep(px, px.negate(), dc.sub(cos(atan(w.y, w.x).mul(this.p)).mul(0.055).add(0.15))), eye = smoothstep(px, px.negate(), dc.sub(0.055)), leaf = smoothstep(px, px.negate(), de.sub(0.07).add(abs(w.y).mul(0.35))), star = smoothstep(px, px.negate(), dv.sub(0.085));
          col.assign(mix(hue2, hue, smoothstep(0.02, 0.3, abs(e3).div(g)))); col.assign(mix(col, cream, rose)); col.assign(mix(col, hue, eye)); col.assign(mix(col, vec3(0.1, 0.3, 0.16), leaf)); col.assign(mix(col, vec3(0.5, 0.06, 0.05), star)); gold.assign(max(line(e3, 0.01), max(line(dc.sub(cos(atan(w.y, w.x).mul(this.p)).mul(0.055).add(0.15)).mul(g), 0.006), max(line(dv.sub(0.085).mul(g), 0.006), line(dc.sub(0.055).mul(g), 0.005)))));
        });
      const avg = mix(mix(hue, hue2, 0.5), vec3(0.5, 0.36, 0.15), 0.2), lod = smoothstep(0.05, 0.2, px); col.assign(mix(col, avg, lod)); gold.assign(gold.mul(lod.mul(0.8).oneMinus()));
      const lg = select(hyp, float(1).add(dist).div(float(1).sub(dist).max(1e-4)).log(), select(this.k.greaterThan(0), atan(dist).mul(2), dist.mul(2))), rg = abs(lg.sub(round(lg))), rw = px.mul(1.1).add(0.012); gold.assign(max(gold, smoothstep(rw, rw.mul(0.4), rg).mul(step(0.5, lg)).mul(this.rings))); col.mulAssign(mix(float(1), float(0.72), this.rings));
      return vec4(mix(vec3(0.006), mix(col, vec3(0.83, 0.58, 0.24), gold), ok), gold.mul(ok));
    })().toVar();
    m.colorNode = out.rgb.mul(mix(float(0.3), float(0.8), out.a)).mul(GLOW.pow(0.7)); m.metalnessNode = out.a; m.roughnessNode = mix(float(0.62), float(0.42), out.a); void color; void min; return m;
  }

  protected tick(dt: number): void {
    const s = this.num('walk') * dt * 0.5, v = Math.hypot(...this.vel); if (this.last) return;
    if (v > 0.01) { this.move(translate([this.vel[0] * dt, this.vel[1] * dt], this.kv)); const f = Math.exp(-dt * 2.2); this.vel = [this.vel[0] * f, this.vel[1] * f]; } else if (s) { const a = this.time * 0.06; this.move(translate([-Math.cos(a) * s, -Math.sin(a) * s], this.kv)); }
  }
  protected frame(dt: number, i: FrameInfo): void {
    this.M = norm(this.M); (this.a.value as THREE.Vector2).set(...this.M.a); (this.b.value as THREE.Vector2).set(...this.M.b); this.model.value = ['disc', 'klein', 'half', 'band'].indexOf(this.params.str('map')); this.style.value = ['rose', 'tri', 'tile'].indexOf(this.params.str('style')); this.rings.value = this.params.bool('rings') ? 1 : 0;
    const put = (c: C) => this.toTable(apply(this.G, c)); this.line.begin(); this.line.color(0xffc060); let on = false; for (const c of [...this.trail, apply(inverse(this.G), [0, 0])]) { const z = put(c); if (!Number.isFinite(z[0]) || Math.hypot(...z) > 0.995) { on = false; continue; } if (on) this.line.to(z[0] * R, z[1] * R, 0.004); else this.line.move(z[0] * R, z[1] * R, 0.004); on = true; } this.line.end();
    const z = put([0, 0]), u = put([0.02, 0]); this.pin.visible = Number.isFinite(z[0]) && Math.hypot(...z) < 0.99; if (this.pin.visible) { this.pin.position.set(z[0] * R, z[1] * R, 0.001); this.pin.rotation.z = Math.atan2(u[1] - z[1], u[0] - z[0]); this.pin.scale.setScalar(THREE.MathUtils.clamp(Math.hypot(u[0] - z[0], u[1] - z[1]) / 0.02, 0.3, 1.15)); }
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); const [p, q] = this.params.str('tile').split(',').map(Number), K = this.kv, away = radius(Math.hypot(...this.G.b) / Math.max(1e-9, Math.hypot(...this.G.a)), K), turn = ((angleOf(this.G) * 57.2958 + 540) % 360) - 180; g.textAlign = 'left'; g.fillStyle = INK.amber; g.font = `600 ${h * 0.2}px Inter, sans-serif`;
      g.fillText(t(K < 0 ? L('гиперболическая плоскость', 'hyperbolic plane') : K > 0 ? L('сфера', 'sphere') : L('обычная плоскость', 'ordinary plane')), w * 0.04, h * 0.28); g.font = `500 ${h * 0.155}px Inter, sans-serif`; g.fillStyle = INK.text; g.fillText(`${q} × ${((p - 2) * 180 / p).toFixed(0)}° = ${(q * (p - 2) * 180 / p).toFixed(0)}°  ${K < 0 ? '> 360°' : K > 0 ? '< 360°' : '= 360°'}`, w * 0.04, h * 0.55);
      g.fillStyle = INK.teal; g.fillText(t(L(`до флажка ${away.toFixed(1)}, он повёрнут на ${turn.toFixed(0)}°`, `flag ${away.toFixed(1)} away, turned by ${turn.toFixed(0)}°`)), w * 0.04, h * 0.82);
    }, i.distance < 5);
  }
}
