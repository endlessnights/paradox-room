import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { DU, DV, MIXES } from '../../science/grayScott';
import { Field2D, type Pass } from '../../visual/field2d';
import { clearGlass } from './common';

const { uniform, vec2, vec3, vec4, float, uv, mix, smoothstep, length, cos, sin, abs, normalize, cross, texture, Fn, varying, select, positionLocal } = TSL;
const GU = 512, GV = 352, GD = 256, DECK = 0.78, VX = -0.42, DX = 0.5, RD = 0.33, DISH_TILT = 0.95, DY = DECK + 0.36, DZ = 0.02;
/** Profile of the vase, radius and height in metres. The neck keeps at least 0.6 of the widest radius, so the grid stays stable. */
const PROFILE: [number, number][] = [[0.172, 0], [0.19, 0.03], [0.232, 0.14], [0.27, 0.29], [0.285, 0.44], [0.272, 0.57], [0.235, 0.67], [0.196, 0.745], [0.174, 0.8], [0.171, 0.85], [0.186, 0.895], [0.205, 0.92]];
const GLAZE: Record<string, [number, number, number]> = { cobalt: [0xeee6d2, 0x10286e, 0x2f62b8], celadon: [0xa8bfa0, 0x173f33, 0x3d7b5e], iron: [0xd8b98a, 0x4a130c, 0xa23a1a], night: [0x10141f, 0xd98a22, 0xf7d68a] };

/** Gray-Scott reaction growing as glaze on a turning vase and as a culture in a flat dish. */
export class ReactionVase extends Experiment {
  private vase!: Field2D; private dish!: Field2D; private stepV!: Pass; private stepD!: Pass; private dropV!: Pass; private dropD!: Pass; private feed = uniform(MIXES.coral.feed); private kill = uniform(MIXES.coral.kill); private spot = uniform(new THREE.Vector4(0, 0, 0.02, 1)); private prof: { r: number; y: number; nr: number; ny: number }[] = []; private profTex!: THREE.DataTexture;
  private relief = uniform(0.006); private cBase = uniform(new THREE.Color()); private cInk = uniform(new THREE.Color()); private cEdge = uniform(new THREE.Color()); private table = new THREE.Group(); private wheel!: THREE.Group; private angle = 0; private owed = 0; private warm = 0; private grow = 1; private vaseMesh!: THREE.Mesh; private dishGroup = new THREE.Group(); private preset = false; private inv = new THREE.Matrix4(); private ray = new THREE.Ray();
  constructor() {
    super({
      id: 'reaction-diffusion', wing: 'chaos', title: L('Ваза, которая расписывает себя', 'The vase that paints itself'), category: 'simplified', size: { w: 1.95, d: 1.0, h: 1.75 }, console: { x: 1.38, z: 0.95, rot: -0.4 }, view: { x: -0.1, z: 1.95, look: 1.2 }, spot: 0.55,
      card: {
        summary: L('Два вещества растекаются и реагируют, и больше ничего. Но на глине сами собой проступают кораллы, пятна и лабиринты, как на шкуре леопарда или раковине.', 'Two substances spread and react, nothing else. Yet corals, spots and labyrinths appear on the clay all by themselves, as on a leopard or a sea shell.'),
        change: L('Коснитесь вазы или чашки: палец оставит каплю затравки. Меняйте подачу и распад: сдвиг в тысячные доли превращает пятна в червей.', 'Touch the vase or the dish: your finger leaves a drop of seed. Change feed and decay: a shift of a few thousandths turns spots into worms.'),
        observe: L('Включите «митоз» и проследите за одним пятном: оно растягивается и делится, словно живая клетка. У горла вазы узор тот же по размеру, просто места для него меньше.', 'Choose “mitosis” and follow one spot: it stretches and divides like a living cell. Near the neck the pattern has the same size, there is simply less room for it.'),
        math: L('u′ = Dᵤ·Δu − u·v² + F·(1 − u)\nv′ = Dᵥ·Δv + u·v² − (F + k)·v\nF: подача,  k: распад,  Dᵤ ≈ 2·Dᵥ\nНа вазе Δ учитывает кривизну:\nΔf = (1/r)·∂ₛ(r·∂ₛf) + (1/r²)·∂²f/∂φ²', 'u′ = Dᵤ·Δu − u·v² + F·(1 − u)\nv′ = Dᵥ·Δv + u·v² − (F + k)·v\nF: feed,  k: decay,  Dᵤ ≈ 2·Dᵥ\nOn the vase Δ knows the curvature:\nΔf = (1/r)·∂ₛ(r·∂ₛf) + (1/r²)·∂²f/∂φ²'),
        limits: L('Это модель Грея и Скотта, не химия настоящей глазури. У животных узоры, вероятно, рождаются по похожему принципу, предложенному Аланом Тьюрингом, но молекулы там другие и работают не одни.', 'This is the Gray-Scott model, not the chemistry of a real glaze. Animal patterns probably arise on a similar principle, proposed by Alan Turing, but with other molecules, and not by these alone.'),
      },
      params: {
        preset: { type: 'enum', label: L('Узор', 'Pattern'), default: 'coral', options: [{ value: 'coral', label: L('коралл', 'coral') }, { value: 'spots', label: L('пятна', 'spots') }, { value: 'worms', label: L('черви', 'worms') }, { value: 'mitosis', label: L('митоз', 'mitosis') }, { value: 'maze', label: L('лабиринт', 'labyrinth') }, { value: 'holes', label: L('дырочки', 'holes') }, { value: 'waves', label: L('волны', 'waves') }] },
        feed: { type: 'number', label: L('Подача F', 'Feed F'), min: 0.008, max: 0.09, default: 0.0545, digits: 4 },
        kill: { type: 'number', label: L('Распад k', 'Decay k'), min: 0.04, max: 0.07, default: 0.062, digits: 4 },
        rate: { type: 'number', label: L('Скорость', 'Speed'), min: 100, max: 4000, default: 1100, log: true, unit: L('ш/с', 'st/s'), digits: 0 },
        relief: { type: 'number', label: L('Рельеф', 'Relief'), min: 0, max: 0.016, default: 0.006, unit: L('м', 'm'), digits: 3 },
        glaze: { type: 'enum', label: L('Глазурь', 'Glaze'), default: 'cobalt', options: [{ value: 'cobalt', label: L('кобальт', 'cobalt') }, { value: 'celadon', label: L('селадон', 'celadon') }, { value: 'iron', label: L('железо', 'iron red') }, { value: 'night', label: L('ночь', 'night') }] },
        spin: { type: 'number', label: L('Круг', 'Wheel'), min: -1.5, max: 1.5, default: 0.16, unit: L('рад/с', 'rad/s'), digits: 2 },
        seed: { type: 'action', label: L('Засеять', 'Sow') },
        clear: { type: 'action', label: L('Чистая глина', 'Bare clay') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(1.78, DECK, 0.76, [0, 0, 0], { body: 'walnut', top: 'marbleWhite' });
    // potter's wheel with its hand crank on the front
    k.lathe('steelDark', [[0.25, DECK], [0.25, DECK + 0.012], [0.12, DECK + 0.02], [0.1, DECK + 0.05], [0, DECK + 0.05]], [VX, 0, 0], { seg: 48 }); k.lathe('brass', [[0.252, DECK], [0.258, DECK + 0.005], [0.252, DECK + 0.01]], [VX, 0, 0], { seg: 60 });
    // stand of the dish: brass fork and a lamp behind it
    k.lathe('brass', [[0.13, DECK], [0.132, DECK + 0.01], [0.06, DECK + 0.024], [0.022, DECK + 0.05], [0.018, DECK + 0.07]], [DX, 0, DZ], { seg: 36 }); k.tube('brass', [[DX - RD - 0.05, DY, DZ], [DX - RD * 0.82, DY - 0.2, DZ], [DX - 0.1, DECK + 0.085, DZ], [DX, DECK + 0.07, DZ], [DX + 0.1, DECK + 0.085, DZ], [DX + RD * 0.82, DY - 0.2, DZ], [DX + RD + 0.05, DY, DZ]], 0.013, { smooth: 40, sides: 12 }); for (const s of [-1, 1]) k.knob('brassDark', 0.024, 0.028, [DX + s * (RD + 0.06), DY, DZ], [0, 0, (-s * Math.PI) / 2]); this.addKit(k);
    this.table.position.set(VX, DECK + 0.05, 0); this.root.add(this.table); const t = this.kit(); t.lathe('walnutGloss', [[0.215, 0], [0.225, 0.006], [0.225, 0.02], [0.215, 0.026], [0, 0.026]], [0, 0, 0], { seg: 60 }); t.torus('brass', 0.19, 0.003, [0, 0.026, 0], { seg: 60, sides: 6 }); this.table.add(t.build('table'));
    // arc length table of the profile: radius, height and normal for every row
    const curve = new THREE.CatmullRomCurve3(PROFILE.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal'), n = GV, pts = curve.getSpacedPoints(n - 1), len = curve.getLength(), rMax = Math.max(...pts.map((p) => p.x)); this.prof = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); return { r: p.x, y: p.y, nr: dy / l, ny: -dx / l }; });
    const cell = len / n, du = (2 * Math.PI * rMax) / GU, data = new Float32Array(n * 4), geo = new Float32Array(n * 4); this.prof.forEach((p, i) => { const a = this.prof[Math.max(0, i - 1)].r, b = this.prof[Math.min(n - 1, i + 1)].r; data.set([((rMax / p.r) ** 2 * cell * cell) / (du * du), (p.r + b) / 2 / p.r, (p.r + a) / 2 / p.r, 0], i * 4); geo.set([p.r, p.y, p.nr, p.ny], i * 4); });
    const mk = (d: Float32Array) => { const x = new THREE.DataTexture(d, 1, n, THREE.RGBAFormat, THREE.FloatType); x.magFilter = x.minFilter = THREE.NearestFilter; x.needsUpdate = true; this.defer(() => x.dispose()); return x; }; const metric = texture(mk(data)); this.profTex = mk(geo);
    const react = (o: N, lap: N, h: number): N => { const u = o.x, v = o.y, r = u.mul(v).mul(v); return vec4(u.add(lap.x.mul(DU).sub(r).add(this.feed.mul(float(1).sub(u))).mul(h)), v.add(lap.y.mul(DV).add(r).sub(this.feed.add(this.kill).mul(v)).mul(h)), 0, 1); };
    this.vase = new Field2D(this.ctx.renderer, GU, GV, { wrap: true }); this.dish = new Field2D(this.ctx.renderer, GD, GD); this.defer(() => { this.vase.dispose(); this.dish.dispose(); });
    this.stepV = this.vase.pass((s) => Fn(() => { const o = s.at(0, 0).toVar(), m = metric.load(TSL.ivec2(0, s.ij.y)).toVar(), top = s.ij.y.greaterThanEqual(GV - 1), bot = s.ij.y.lessThanEqual(0), up = select(top, o, s.at(0, 1)), dn = select(bot, o, s.at(0, -1)); const lap = s.at(1, 0).add(s.at(-1, 0)).sub(o.mul(2)).mul(m.x).add(up.sub(o).mul(m.y)).add(dn.sub(o).mul(m.z)); return react(o, lap, 0.5); })());
    this.stepD = this.dish.pass((s) => Fn(() => { const o = s.at(0, 0).toVar(), c = (a: number, b: number): N => { const q = s.at(a, b), out = length(s.xy.add(vec2(a, b)).div(GD).sub(0.5)).greaterThan(0.485); return select(out, o, q); }, lap = c(1, 0).add(c(-1, 0)).add(c(0, 1)).add(c(0, -1)).mul(0.2).add(c(1, 1).add(c(-1, 1)).add(c(1, -1)).add(c(-1, -1)).mul(0.05)).sub(o); return react(o, lap, 1); })());
    const drop = (f: Field2D, ax: number, ay: number, wrap: boolean) => f.pass((s) => { const d0 = s.uv.x.sub(this.spot.x), d = wrap ? d0.sub(d0.add(0.5).floor()) : d0, q = length(vec2(d.mul(ax), s.uv.y.sub(this.spot.y).mul(ay))), w = smoothstep(this.spot.z, this.spot.z.mul(0.6), q), o = s.at(0, 0); return mix(o, vec4(select(this.spot.w.greaterThan(0.5), vec2(0.5, 0.28), vec2(1, 0)), 0, 1), w); });
    this.dropV = drop(this.vase, 2 * Math.PI * rMax, len, true); this.dropD = drop(this.dish, 2 * RD, 2 * RD, false);
    this.makeVase(); this.makeDish();
    const cr = this.kit(); cr.lathe('brass', [[0.02, 0], [0.034, 0.006], [0.034, 0.014], [0, 0.018]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); cr.box('brass', 0.014, 0.11, 0.009, [0, 0.05, 0.016], { bevel: 0.003 }); cr.lathe('walnutGloss', [[0.008, 0], [0.013, 0.012], [0.015, 0.036], [0.011, 0.055], [0, 0.058]], [0, 0.098, 0.018], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.wheel = cr.build('crank'); this.wheel.position.set(VX, 0.56, 0.385); this.root.add(this.wheel); this.turnable(this.wheel, 0.14, L('крутить круг', 'turn the wheel'), (r) => { this.angle += r * 0.7; });
    this.paint(); this.sow();
  }
  private makeVase(): void {
    const nu = 208, nv = 132, g = new THREE.PlaneGeometry(1, 1, nu, nv), m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.34, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.07 }), P = texture(this.profTex);
    const row = (v: N): N => { const y = v.mul(GV - 1), i = y.floor(); return mix(P.load(TSL.ivec2(0, i)), P.load(TSL.ivec2(0, i.add(1).min(GV - 1))), y.fract()); }, V = (p: N): N => this.vase.sample(p).y, lift = (p: N): N => smoothstep(0.08, 0.32, V(p)), u = uv().x, v = uv().y, r = row(v), a = u.mul(2 * Math.PI), c = cos(a), s = sin(a), rad = r.x.add(lift(uv()).mul(this.relief).mul(r.z)); m.positionNode = vec3(c.mul(rad), r.y.add(lift(uv()).mul(this.relief).mul(r.w)), s.mul(rad));
    const q = uv(), e = vec2(1.2 / GU, 1.2 / GV), R = varying(r), n0 = vec3(c.mul(r.z), r.w, s.mul(r.z)), t0 = vec3(s.negate(), 0, c), view = (w: N): N => varying(TSL.transformNormalToView(w)), nn = view(n0), tu = view(t0), tv = view(normalize(cross(n0, t0))), gx = lift(q.add(vec2(e.x, 0))).sub(lift(q.sub(vec2(e.x, 0)))), gy = lift(q.add(vec2(0, e.y))).sub(lift(q.sub(vec2(0, e.y)))), du = R.x.mul((2 * Math.PI * 2.4) / GU), dv = float((1.07 * 2.4) / GV); const bent = normalize(nn.sub(tu.mul(gx.mul(this.relief).div(du))).add(tv.mul(gy.mul(this.relief).div(dv)))); m.normalNode = bent; m.clearcoatNormalNode = bent; // the varnish would otherwise use the normals of the flat grid
    const d = V(q), ink = smoothstep(0.12, 0.24, d), edge = smoothstep(0.1, 0.19, d).sub(smoothstep(0.24, 0.36, d)); m.colorNode = mix(mix(this.cBase, this.cEdge, edge.mul(0.75)), this.cInk, ink.mul(0.92)); m.roughnessNode = mix(float(0.42), float(0.2), ink);
    for (const w of [0.015, 0.972]) m.colorNode = mix(m.colorNode, this.cInk, smoothstep(0.011, 0.008, abs(v.sub(w))));
    // the plane's triangles turn inside out when wrapped this way, so the index is reversed
    const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } const mesh = (this.vaseMesh = new THREE.Mesh(g, m)); mesh.position.y = 0.026; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; this.add(mesh, this.table);
    const box = new THREE.Box3(new THREE.Vector3(-0.29, 0, -0.29), new THREE.Vector3(0.29, 0.93, 0.29)), press = (w: THREE.Ray) => { const h = this.hitVase(w); if (h) this.touchAt(this.vase, this.dropV, h[0], h[1], 0.014); }; this.touch({ object: mesh, box, cursor: 'drag', hint: L('капнуть затравку', 'add a drop of seed'), reach: 2.6, onPress: (i) => press(i.ray), onDrag: (i) => press(i.ray) });
    const pk = this.kit(); const clay = this.ctx.lib.solid(0x6b4a35, 0.85); pk.cyl(clay, 0.168, 0.006, [0, 0.03, 0], { seg: 40 }); pk.lathe(clay, [[0.204, 0.947], [0.196, 0.943], [0.178, 0.915], [0.162, 0.876], [0.163, 0.82], [0.19, 0.74], [0.22, 0.66], [0, 0.6]], [0, 0, 0], { seg: 60 }); this.table.add(pk.build('bottom'));
  }
  private makeDish(): void {
    const g = this.dishGroup; g.position.set(DX, DY, DZ); g.rotation.x = Math.PI / 2 - DISH_TILT; this.root.add(g); // the dish faces up in its own frame and is tipped to the visitor
    const k = this.kit(); k.lathe('brass', [[0, -0.03], [RD + 0.01, -0.03], [RD + 0.026, -0.02], [RD + 0.03, 0], [RD + 0.026, 0.02], [RD + 0.008, 0.024], [RD + 0.004, 0.004]], [0, 0, 0], { seg: 90 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.screw([Math.cos(a) * (RD + 0.017), 0.0225, Math.sin(a) * (RD + 0.017)], [0, 0, 0], 0.005, 'steel'); } k.cyl(clearGlass(0x0a1512, 0.02, 0.4), RD + 0.004, 0.003, [0, 0.02, 0], { seg: 72 }); g.add(k.build('dish'));
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.35, color: 0x050302 }), q = uv(), V = (p: N): N => this.dish.sample(p).y, v = V(q), u = this.dish.sample(q).x, e = 1.5 / GD, gx = V(q.add(vec2(e, 0))).sub(V(q.sub(vec2(e, 0)))), gy = V(q.add(vec2(0, e))).sub(V(q.sub(vec2(0, e)))), lit = gx.mul(-1.4).add(gy.mul(1.8)).add(0.9).clamp(0.2, 1.9), r = length(q.sub(0.5)).mul(2);
    const broth = mix(vec3(0.5, 0.17, 0.025), vec3(0.05, 0.012, 0.006), smoothstep(1, 0.35, u)), cult = mix(vec3(0.1, 0.35, 0.3), vec3(0.75, 0.95, 0.72), smoothstep(0.14, 0.36, v)); m.emissiveNode = mix(broth, cult.mul(lit), smoothstep(0.08, 0.17, v)).mul(float(1).sub(r.pow(6).mul(0.7))).mul(GLOW).mul(0.42);
    const p = new THREE.Mesh(new THREE.CircleGeometry(RD + 0.004, 96), m); p.rotation.x = -Math.PI / 2; p.position.y = 0.003; p.receiveShadow = true; this.add(p, g);
    const press = (w: THREE.Ray) => { this.ray.copy(w).applyMatrix4(this.inv.copy(p.matrixWorld).invert()); const t = -this.ray.origin.z / this.ray.direction.z; if (!(t > 0)) return; const x = this.ray.origin.x + this.ray.direction.x * t, y = this.ray.origin.y + this.ray.direction.y * t; if (Math.hypot(x, y) < RD * 0.97) this.touchAt(this.dish, this.dropD, x / (2 * (RD + 0.004)) + 0.5, y / (2 * (RD + 0.004)) + 0.5, 0.013); };
    this.touch({ object: p, box: new THREE.Box3(new THREE.Vector3(-RD, -RD, -0.02), new THREE.Vector3(RD, RD, 0.03)), cursor: 'drag', hint: L('капнуть затравку', 'add a drop of seed'), reach: 2.6, onPress: (i) => press(i.ray), onDrag: (i) => press(i.ray) }); void positionLocal;
  }
  /** First crossing of a world ray with the vase: u, v of the glaze. */
  private hitVase(world: THREE.Ray): [number, number] | null {
    this.ray.copy(world).applyMatrix4(this.inv.copy(this.vaseMesh.matrixWorld).invert()); const o = this.ray.origin, d = this.ray.direction, P = this.prof, top = P[P.length - 1].y, radius = (y: number) => { let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].y > y) hi = m; else lo = m; } return { r: P[lo].r, i: lo }; };
    for (let s = 0.1; s < 4; s += 0.006) { const y = o.y + d.y * s; if (y < 0 || y > top) continue; const x = o.x + d.x * s, z = o.z + d.z * s, q = radius(y); if (Math.hypot(x, z) <= q.r) { let a = Math.atan2(z, x) / (2 * Math.PI); if (a < 0) a += 1; return [a, q.i / (P.length - 1)]; } } return null;
  }
  private touchAt(f: Field2D, p: Pass, u: number, v: number, r: number, live = 1): void { (this.spot.value as THREE.Vector4).set(u, v, r, live); f.run(p); }
  private bare(): void { const a = new Float32Array(GU * GV * 4), b = new Float32Array(GD * GD * 4); for (const d of [a, b]) for (let i = 0; i < d.length; i += 4) { d[i] = 1; d[i + 3] = 1; } this.vase.write(a); this.dish.write(b); this.warm = 0; }
  private sow(): void { this.bare(); for (let i = 0; i < 30; i++) this.touchAt(this.vase, this.dropV, Math.random(), 0.06 + Math.random() * 0.88, 0.011 + Math.random() * 0.012); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.4 * Math.sqrt((i + 0.5) / 9); this.touchAt(this.dish, this.dropD, 0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a), 0.014); } this.warm = 9000; }
  private paint(): void { const [a, b, c] = GLAZE[this.params.str('glaze')]; (this.cBase.value as THREE.Color).set(a); (this.cInk.value as THREE.Color).set(b); (this.cEdge.value as THREE.Color).set(c); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'preset') { const m = MIXES[v as keyof typeof MIXES]; this.preset = true; this.params.set('feed', m.feed); this.params.set('kill', m.kill); this.preset = false; this.warm = Math.max(this.warm, 2500); } else if (k === 'feed') this.feed.value = v; else if (k === 'kill') this.kill.value = v; else if (k === 'relief') this.relief.value = v; else if (k === 'glaze') this.paint(); void this.preset; }
  protected onAction(k: string): void { if (k === 'seed') this.sow(); else this.bare(); }
  protected onReset(): void { this.angle = 0; this.paint(); this.sow(); }
  protected tick(dt: number, info: FrameInfo): void {
    this.angle += dt * this.num('spin'); if (info.tier === 'far') return; this.owed += dt * this.num('rate'); let n = Math.min(26, Math.floor(this.owed)); this.owed = Math.min(40, this.owed - n); if (this.warm > 0) { const w = Math.min(26, this.warm); this.warm -= w; n = Math.max(n, w); } // the first minutes of growth pass quickly
    if (n > 0) { this.vase.run(this.stepV, n); this.dish.run(this.stepD, Math.ceil(n / 2)); } void this.grow;
  }
  protected frame(): void { this.table.rotation.y = this.angle; this.wheel.rotation.z = -this.angle * 1.6; }
}
