import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { fold, honeycomb, mul, shift, type Honeycomb, type Pose, type V4 } from '../../science/coxeter';
import { INK, Screen, screenCase } from '../../visual/screen';

const { Fn, If, Loop, Break, vec2, vec3, vec4, float, int, uniform, mix, smoothstep, normalize, positionLocal, cameraPosition, modelWorldMatrixInverse, varying, dot, exp, log, sqrt, length, select, max, min, sin, cos, asin, acos, abs } = TSL;
const R = 0.82, Y = 1.56;
const KIND: Record<string, [number, number, number]> = { '534': [5, 3, 4], '435': [4, 3, 5], '535': [5, 3, 5], '353': [3, 5, 3], '434': [4, 3, 4], '433': [4, 3, 3], '343': [3, 4, 3], '533': [5, 3, 3] };

/** A ship's window that looks into curved three-dimensional space, seen as it would really look from inside. */
export class Porthole extends Experiment {
  private g: Honeycomb = honeycomb(5, 3, 4); private O = new THREE.Matrix3(); private dir: [number, number, number] = [0, 0, 1]; private s = 0; private cells = 0; private turn = new THREE.Vector2(); private seed = 7; private screen!: Screen; private mix = 1;
  private k = uniform(-1); private m2 = uniform(new THREE.Vector4()); private m1 = uniform(new THREE.Vector4()); private m3 = uniform(new THREE.Vector4()); private n3 = uniform(new THREE.Vector4()); private vtx = uniform(new THREE.Vector4()); private F = uniform(new THREE.Matrix4()); private c23 = uniform(0); private thick = uniform(0.05); private fog = uniform(0.4); private lamp = uniform(1); private fade = uniform(1); private steps = uniform(80, 'int'); private unit = uniform(1); private far = uniform(9);

  constructor() {
    super({
      id: 'curved-space', wing: 'noneuclid', title: L('Окно в искривлённое пространство', 'A window into curved space'), category: 'exact', size: { w: 2.3, d: 0.9, h: 2.7 }, console: { x: 1.5, z: 0.85, rot: -0.4 }, view: { x: -0.1, z: 1.9, look: 1.6 }, spot: 0.25, sound: { kind: 'deep', gain: 0.5 }, transport: true,
      card: {
        summary: L('За стеклом пространство, искривлённое само по себе. Его заполняют правильные додекаэдры с прямыми углами, по четыре у каждого ребра. В нашем пространстве так не сложить ни одного.', 'Behind the glass space itself is curved. Regular dodecahedra with right angles fill it, four around every edge. In our space not one of them could be built.'),
        change: L('Выберите пространство: гиперболическое, плоское или сферическое. Скорость полёта, толщину рёбер, туман. Тяните вид рукой, корабль полетит туда, куда вы смотрите.', 'Choose the space: hyperbolic, flat or spherical. Change the speed, the thickness of the edges, the fog. Drag the view by hand and the ship flies where you look.'),
        observe: L('В гиперболическом пространстве дальние ячейки уменьшаются очень быстро, и их неправдоподобно много. В сферическом наоборот: самое далёкое снова растёт. Там луч, обойдя мир, возвращается, и дальше всего вы видите место, где стоите сами.', 'In hyperbolic space distant cells shrink very fast and there are implausibly many of them. In spherical space it is the other way round: the farthest things grow again. There a ray circles the world and returns, so the farthest thing you see is the place where you stand.'),
        math: L('Точка: x² + y² + z² + κ·w² = κ\nЛуч: p·ch t + d·sh t  (κ = −1)\n     p·cos t + d·sin t (κ = +1)\nСоты {p, q, r} строят четыре\nзеркала с углами π/p, π/q, π/r\nПлощадь сферы радиуса r:\n4π·sh² r, 4π·r², 4π·sin² r', 'Point: x² + y² + z² + κ·w² = κ\nRay: p·cosh t + d·sinh t (κ = −1)\n     p·cos t + d·sin t (κ = +1)\nFour mirrors at angles π/p, π/q,\nπ/r build the honeycomb {p, q, r}\nArea of a sphere of radius r:\n4π·sinh² r, 4π·r², 4π·sin² r'),
        limits: L('Лучи идут точно по кратчайшим линиям этого пространства. Лампы в ячейках, туман и металл рёбер придуманы. Окно немного широкоугольное, иначе сквозь него видно слишком мало. Дальние рёбра тоньше пикселя могут мерцать.', 'Rays follow the true shortest lines of that space. The lamps in the cells, the fog and the metal are invented. The window is slightly wide-angle, otherwise you would see too little. Distant edges thinner than a pixel may shimmer.'),
      },
      params: {
        space: { type: 'enum', label: L('Соты', 'Honeycomb'), default: '534', options: [['534', 'H³ {5,3,4}'], ['435', 'H³ {4,3,5}'], ['535', 'H³ {5,3,5}'], ['353', 'H³ {3,5,3}'], ['434', 'E³ {4,3,4}'], ['433', 'S³ {4,3,3}'], ['343', 'S³ {3,4,3}'], ['533', 'S³ {5,3,3}']].map(([value, s]) => ({ value, label: L(s, s) })) },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 1, default: 0.22, digits: 2 },
        edge: { type: 'number', label: L('Рёбра', 'Edges'), min: 0.01, max: 0.2, default: 0.055, digits: 3 },
        fog: { type: 'number', label: L('Туман', 'Fog'), min: 0, max: 1, default: 0.35, digits: 2 },
        lamps: { type: 'number', label: L('Лампы', 'Lamps'), min: 0, max: 2, default: 1, digits: 2 },
        wander: { type: 'bool', label: L('Блуждать', 'Wander'), default: true },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), V: [number, number, number] = [Math.PI / 2, 0, 0];
    k.box('walnutGloss', 2.3, 2.6, 0.1, [0, 1.4, 0.05], { bevel: 0.02 }); k.box('brass', 2.2, 2.5, 0.104, [0, 1.4, 0.05], { bevel: 0.004 }); k.box('walnut', 2.17, 2.47, 0.108, [0, 1.4, 0.05], { bevel: 0.004 }); k.box('walnutGloss', 2.4, 0.1, 0.18, [0, 0.07, 0.08], { bevel: 0.02 });
    k.lathe('brass', [[R + 0.16, 0.1], [R + 0.14, 0.18], [R + 0.09, 0.21], [R + 0.03, 0.2], [R, 0.16], [R - 0.02, 0.1]], [0, Y, 0], { r: V, seg: 160 }); k.torus('copper', R + 0.01, 0.012, [0, Y, 0.175], { r: V, seg: 160 }); k.torus('brassDark', R + 0.155, 0.008, [0, Y, 0.12], { r: V, seg: 160 });
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2, x = Math.cos(a) * (R + 0.085), y = Y + Math.sin(a) * (R + 0.085); k.cyl('brassDark', 0.024, 0.012, [x, y, 0.213], { r: V, seg: 6 }); k.sphere('brass', 0.012, [x, y, 0.22], 12); }
    for (const e of [-1, 1]) { k.box('brass', 0.12, 0.2, 0.1, [e * (R + 0.15), Y, 0.14], { bevel: 0.012 }); k.knob('steel', 0.035, 0.05, [e * (R + 0.15), Y, 0.19], V); }
    k.label(L('ПРОСТРАНСТВО ЗА БОРТОМ', 'THE SPACE OUTSIDE'), [0, 2.63, 0.106], 0.04, { font: 'serif' } as never); screenCase(k, 0.72, 0.24, [0, 0.36, 0.13], [-0.25, 0, 0], { mat: 'brassDark', depth: 0.03 }); k.collider('box', [0, 1.35, 0.06], [2.2, 2.6, 0.24]); this.addKit(k);
    this.screen = new Screen(0.72, 0.24, 1500, 10); this.screen.mesh.position.set(0, 0.364, 0.148); this.screen.mesh.rotation.x = -0.25; this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const pane = new THREE.Mesh(new THREE.CircleGeometry(R, 128), this.material()); pane.position.set(0, Y, 0.112); this.root.add(pane);
    this.touch({ object: pane, radius: R, cursor: 'grab', hint: L('Повернуть корабль', 'Turn the ship'), reach: 3.4, onDrag: (i) => { const f = i.fine ? 0.0008 : 0.003; this.turn.x += i.dx * f; this.turn.y += i.dy * f; } });
    this.choose();
  }
  private choose(): void {
    const g = (this.g = honeycomb(...KIND[this.params.str('space')])); this.k.value = g.k; const put = (u: N, v: V4) => (u.value as THREE.Vector4).set(...v); put(this.m1, g.m[1]); put(this.m2, g.m[2]); put(this.m3, g.m[3]); put(this.n3, g.n[3]); put(this.vtx, g.vertex);
    this.c23.value = -Math.cos(Math.PI / KIND[this.params.str('space')][2]); this.far.value = g.k > 0 ? Math.PI * 2 - 0.02 : g.k ? 8.5 : 16; this.O.set(1, 0, 0, 0, 1, 0, 0, 0, 1); const a = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.16, 0.42, 0.08)); this.O.setFromMatrix4(a); this.s = 0; this.cells = 0; this.mix = 0; this.next();
  }
  /** At the centre of a cell: pick the face to fly through, the one nearest to the line of sight. */
  private next(): void {
    const f = new THREE.Vector3(0, 0, -1).applyMatrix3(this.O); if (this.params.bool('wander')) { const r = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647 - 0.5; }; f.x += r() * 1.1; f.y += r() * 1.1; f.z += r() * 1.1; }
    let best = -9; for (const d of this.g.faces) { const c = d[0] * f.x + d[1] * f.y + d[2] * f.z; if (c > best) { best = c; this.dir = d; } }
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'space') this.choose(); }
  protected onReset(): void { this.seed = 7; this.choose(); }

  private material(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial(), eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz), K = this.k;
    const cs = (x: N): N => { const e = exp(x), i = exp(x.negate()); return select(K.equal(0), vec2(1, x), select(K.lessThan(0), vec2(e.add(i), e.sub(i)).mul(0.5), vec2(cos(x), sin(x)))); };
    const ash = (x: N): N => select(K.equal(0), x, select(K.lessThan(0), log(x.add(sqrt(x.mul(x).add(1)))), asin(x.clamp(-1, 1)))), ip = (a: N, b: N): N => dot(a.xyz, b.xyz).add(K.mul(a.w).mul(b.w));
    m.colorNode = Fn(() => {
      const near = smoothstep(0.25, 1.6, eye.z), wide = mix(float(1), float(1.75), near), dl = normalize(positionLocal.sub(eye).mul(vec3(wide, wide, 1))).toVar(), off = eye.mul(vec3(0.16, 0.16, 0.1)).toVar(), l = length(off).max(1e-4).toVar(), u = off.div(l).toVar(), c0 = cs(l).toVar();
      // the eye is moved away from the base point, and the line of sight is carried along
      const du = dot(dl, u), p0 = vec4(u.mul(c0.y), c0.x), d0 = vec4(dl.add(u.mul(du.mul(c0.x.sub(1)))), K.negate().mul(du).mul(c0.y));
      const p = this.F.mul(p0).toVar(), d = this.F.mul(d0).toVar(), T = float(0.02).toVar(), hit = float(0).toVar(), halo = float(0).toVar(), a = float(0).toVar(), b = float(0).toVar(), c = this.c23, den = c.mul(c).oneMinus(), turns = float(0).toVar();
      const refl = (mm: N, nn: N) => { const q = dot(p, mm).toVar(); If(q.lessThan(0), () => { p.subAssign(nn.mul(q.mul(2))); d.subAssign(nn.mul(dot(d, mm).mul(2))); done.assign(0); turns.addAssign(1); }); };
      const done = float(0).toVar(), step = float(0).toVar();
      Loop({ start: int(0), end: this.steps, type: 'int', condition: '<' }, () => {
        const e = cs(step), q = p.mul(e.x).add(d.mul(e.y)).toVar(); d.assign(d.mul(e.x).sub(p.mul(K).mul(e.y))); p.assign(q);
        Loop({ start: int(0), end: int(14), type: 'int', condition: '<', name: 'j' }, () => { done.assign(1); If(p.x.lessThan(0), () => { p.x.assign(p.x.negate()); d.x.assign(d.x.negate()); done.assign(0); }); refl(this.m1, this.m1); refl(this.m2, this.m2); refl(this.m3, this.n3); If(done.equal(1), () => { Break(); }); });
        // back onto the surface: rounding errors grow exponentially in hyperbolic space
        If(K.notEqual(0), () => { p.divAssign(sqrt(abs(ip(p, p)))); d.subAssign(p.mul(ip(p, d).mul(K))); d.divAssign(sqrt(ip(d, d).max(1e-6))); });
        a.assign(dot(p, this.m2)); b.assign(dot(p, this.m3)); const edge = ash(sqrt(a.mul(a).add(b.mul(b)).sub(a.mul(b).mul(c).mul(2)).div(den).max(0))).sub(this.thick);
        const dv = select(K.equal(0), length(p.xyz.sub(this.vtx.xyz)), select(K.lessThan(0), ash(sqrt(ip(p, this.vtx).pow(2).sub(1).max(0))), acos(ip(p, this.vtx).clamp(-1, 1)))).sub(this.thick.mul(2.1)), dd = min(edge, dv).toVar();
        const tc = dot(p.xyz, d.xyz).negate().div(dot(d.xyz, d.xyz).max(1e-5)).clamp(0, dd), near2 = p.xyz.add(d.xyz.mul(tc)).div(this.unit), lampT = T.add(tc); halo.assign(max(halo, exp(dot(near2, near2).mul(-46)).mul(smoothstep(0.5, 1.5, lampT.div(this.unit))).mul(exp(lampT.mul(-0.3)))));
        If(dd.lessThan(T.mul(0.0013).add(0.0006)), () => { hit.assign(select(dv.lessThan(edge), 2, 1)); Break(); }); step.assign(dd.mul(0.98)); T.addAssign(step); If(T.greaterThan(this.far), () => { Break(); });
      });
      const al = a.sub(c.mul(b)).div(den), be = b.sub(c.mul(a)).div(den), w1 = vec4(this.m2.xyz, 0).mul(al).add(this.n3.mul(be)), w2 = select(K.equal(0), vec4(p.xyz.sub(this.vtx.xyz), 0), this.vtx.negate()), w = select(hit.equal(2), w2, w1), n = w.sub(p.mul(ip(w, p).mul(K))).toVar(); n.divAssign(sqrt(ip(n, n).max(1e-9)));
      const e4 = vec4(0, 0, 0, 1), lv = select(K.equal(0), vec4(p.xyz.negate(), 0), e4.sub(p.mul(p.w))).toVar(), ld = length(p.xyz).div(this.unit).toVar(); lv.divAssign(sqrt(ip(lv, lv).max(1e-9)));
      const dif = ip(n, lv).max(0), hv = lv.sub(d).toVar(); hv.divAssign(sqrt(ip(hv, hv).max(1e-9))); const sp = ip(n, hv).max(0).pow(42), fr = float(1).sub(ip(n, d).negate().max(0)).pow(3), warm = mix(vec3(0.95, 0.5, 0.17), vec3(0.16, 0.5, 0.62), smoothstep(0.6, 4.2, T.div(this.unit.max(0.6)))), ruby = mix(vec3(0.95, 0.2, 0.1), vec3(0.5, 0.75, 0.95), smoothstep(0.6, 4.2, T.div(this.unit.max(0.6)))), alb = select(hit.equal(2), ruby, warm);
      const fall = float(1.1).div(ld.mul(ld).add(0.35)), lit = alb.mul(dif.mul(fall).mul(this.lamp).add(0.035)).add(vec3(1, 0.85, 0.6).mul(sp).mul(fall).mul(1.6).mul(this.lamp)).add(vec3(0.2, 0.36, 0.6).mul(fr).mul(0.35));
      const sky = vec3(0.012, 0.03, 0.075), v = exp(T.mul(this.fog).negate()), col = mix(sky, lit, select(hit.greaterThan(0), v, float(0))).add(vec3(1, 0.62, 0.28).mul(halo).mul(this.lamp).mul(0.6)); void max;
      const r = length(positionLocal.xy).div(R), vig = smoothstep(1.0, 0.93, r).mul(0.75).add(0.25); return col.mul(vig).mul(this.fade).mul(0.6).mul(GLOW);
    })();
    return m;
  }

  protected tick(dt: number): void {
    const g = this.g, v = this.num('speed') * dt * (g.k > 0 ? 0.5 : 1) * Math.min(1.6, 0.6 + g.h); this.s += v;
    if (this.s >= 2 * g.h) { const a = this.pose(2 * g.h); fold(a, g); this.O.set(a[0][0], a[1][0], a[2][0], a[0][1], a[1][1], a[2][1], a[0][2], a[1][2], a[2][2]); this.s -= 2 * g.h; this.cells++; this.next(); }
    // the bow swings round to the course
    const want = new THREE.Vector3(...this.dir).applyMatrix3(this.O.clone().transpose()), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), want), id = new THREE.Quaternion(); id.slerp(q, Math.min(1, v * 1.1)); this.O.multiply(new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(id)));
  }
  private pose(s: number): Pose { const e = this.O.elements, o: Pose = [[e[0], e[1], e[2], 0], [e[3], e[4], e[5], 0], [e[6], e[7], e[8], 0], [0, 0, 0, 1]]; return mul(shift(this.dir, s, this.g.k), o); }
  protected frame(dt: number, i: FrameInfo): void {
    if (this.turn.lengthSq() > 1e-9) { const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(this.turn.y, this.turn.x, 0)); this.O.multiply(new THREE.Matrix3().setFromMatrix4(r)); this.turn.multiplyScalar(0); }
    const a = this.pose(this.s); fold(a, this.g); (this.F.value as THREE.Matrix4).set(a[0][0], a[1][0], a[2][0], a[3][0], a[0][1], a[1][1], a[2][1], a[3][1], a[0][2], a[1][2], a[2][2], a[3][2], a[0][3], a[1][3], a[2][3], a[3][3]);
    this.mix += (1 - this.mix) * Math.min(1, dt * 2.5); this.fade.value = this.mix; const sc = this.g.h / 0.8; this.unit.value = sc; this.thick.value = this.num('edge') * Math.max(0.45, sc); this.fog.value = this.num('fog') * (this.g.k > 0 ? 0.5 : this.g.k ? 1 : 0.6); this.lamp.value = this.num('lamps'); this.steps.value = Math.round(THREE.MathUtils.clamp(this.ctx.quality.simScale * 90, 48, 130));
    this.screen.draw(dt, (c, w, h) => {
      const K = this.g.k, [p, q, r] = KIND[this.params.str('space')], cell = p === 5 ? L('додекаэдры', 'dodecahedra') : p === 4 ? L('кубы', 'cubes') : q === 5 ? L('икосаэдры', 'icosahedra') : L('октаэдры', 'octahedra'); c.fillStyle = INK.bg; c.fillRect(0, 0, w, h); c.textAlign = 'left'; c.fillStyle = INK.amber; c.font = `600 ${h * 0.165}px Inter, sans-serif`;
      c.fillText(t(K < 0 ? L('гиперболическое пространство', 'hyperbolic space') : K > 0 ? L('сферическое пространство', 'spherical space') : L('обычное плоское пространство', 'ordinary flat space')), w * 0.03, h * 0.27); c.fillStyle = INK.text; c.font = `500 ${h * 0.135}px Inter, sans-serif`;
      c.fillText(`${t(cell)}, ${t(L(`по ${r} у каждого ребра`, `${r} around every edge`))}: ${r} × ${(360 / r).toFixed(0)}° = 360°`, w * 0.03, h * 0.53); const A = (x: number) => 4 * Math.PI * (K < 0 ? Math.sinh(x) ** 2 : K > 0 ? Math.sin(x) ** 2 : x * x); c.fillStyle = INK.teal;
      c.fillText(`${t(L('площадь сферы', 'area of a sphere'))}  r=1: ${A(1).toFixed(0)}   r=2: ${A(2).toFixed(0)}   r=3: ${A(3).toFixed(A(3) < 1 ? 1 : 0)}`, w * 0.03, h * 0.78); c.textAlign = 'right'; c.fillStyle = INK.text; c.fillText(`${t(L('ячеек пройдено', 'cells crossed'))} ${this.cells}`, w * 0.97, h * 0.95);
    }, i.distance < 5);
  }
}
