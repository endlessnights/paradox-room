import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import type { Interactable } from '../../interaction/interaction';
import { menger, spongeCubes, spongeFaces, spongeSurface, spongeVolume } from '../../science/fractalSolids';
import { big } from './common';
import { Flight, FractalSolid, hall } from './solid';

const { Fn, If, Loop, Break, uniform, vec3, vec4, float, int, abs, min, max, floor, mix, select, step, smoothstep, positionLocal, normalLocal, cameraPosition, modelWorldMatrixInverse, transformNormalToView, normalize, length } = TSL;
const CELL = 2 / 9, HALF = 3, U = 0.36, MX = -1.75, MZ = 4.35, MY = 1.36;
/** Linings of the holes by generation: outer skin, then copper, deep blue, gold, crimson, green. */
const LINING = [0x9a8f7c, 0x8a3f22, 0x17386a, 0xa8741c, 0x6a1a24, 0x1f5a48, 0x4a4440];

/** A pavilion that is two thirds of a real Menger sponge, and a model that can be cut at any angle. */
export class MengerSponge extends Experiment {
  private deep = uniform(5); private tint = uniform(1); private model!: FractalSolid; private body = new THREE.Group(); private gen = uniform(4); private pin!: THREE.Group; private flight!: Flight; private screen!: Screen; private hands: Interactable[] = []; private cut = 0; private n = new THREE.Vector3(); private grow = -1; private swing = 0;

  constructor() {
    super({
      id: 'menger', wing: 'fractals', title: L('Губка Менгера', 'The Menger sponge'), category: 'exact', size: { w: 6, d: 10.4, h: 4.1 }, console: { x: 1.95, z: 4.5, rot: -0.35 }, view: { x: -0.6, z: 6.3, look: 1.5 }, spot: 0.5, sound: { kind: 'air', gain: 0.25, pitch: 0.6 },
      card: {
        summary: L('Тело, у которого поверхность бесконечна, а объём равен нулю. Павильон за моделью тоже губка Менгера, только нижняя треть осталась под полом: заходите.', 'A body with infinite surface and zero volume. The pavilion behind the model is a Menger sponge too, only its lower third has stayed under the floor: walk in.'),
        change: L('Прибавляйте поколения дыр, тяните латунный шар секущей плоскости, наклоняйте срез, крутите модель. Клавиша V: полёт внутри модели. В павильон можно войти пешком.', 'Add generations of holes, pull the brass ball of the cutting plane, tilt the cut, turn the model. V: fly inside the model. You can walk into the pavilion.'),
        observe: L('Разрежьте куб поперёк главной диагонали: вместо квадратов появятся шестиконечные звёзды. Поверхность за поколение растёт в 2.2 раза, а объём тает на четверть.', 'Cut the cube across its main diagonal: six-pointed stars appear instead of squares. With each generation the surface grows 2.2 times, while a quarter of the volume melts away.'),
        math: L('Куб 3×3×3 без 7 кубиков: остаётся 20\nобъём: (20/27)ⁿ, стремится к 0\nповерхность: 2·(20/9)ⁿ + 4·(8/9)ⁿ\nразмерность: ln 20 / ln 3 ≈ 2.727\nКарл Менгер, 1926', 'A 3×3×3 cube without 7 parts leaves 20\nvolume: (20/27)ⁿ, tends to 0\nsurface: 2·(20/9)ⁿ + 4·(8/9)ⁿ\ndimension: ln 20 / ln 3 ≈ 2.727\nKarl Menger, 1926'),
        limits: L('Настоящая губка требует бесконечно много поколений, здесь их не больше восьми. В павильоне первые три поколения построены по-настоящему, более мелкие дыры прорезает шейдер, поэтому силуэт стен остаётся ровным. Цвет показывает, какое поколение прорезало стену, у математической губки цвета нет.', 'The true sponge needs infinitely many generations, here there are at most eight. In the pavilion the first three are really built; the finer holes are carved by the shader, so the outline of the walls stays straight. The colour shows which generation cut the wall; the mathematical sponge has no colour.'),
      },
      params: {
        depth: { type: 'number', label: L('Поколения', 'Generations'), min: 0, max: 8, default: 4, step: 1, digits: 0 },
        cut: { type: 'number', label: L('Разрез', 'Cut'), min: -1, max: 1, default: 0, digits: 2 },
        tilt: { type: 'number', label: L('Наклон', 'Tilt'), min: 0, max: 100, default: 100, unit: '%', digits: 0 },
        walls: { type: 'number', label: L('Стены: дыры', 'Wall holes'), min: 3, max: 6, default: 5, step: 1, digits: 0 },
        tint: { type: 'number', label: L('Цвет дыр', 'Hole colour'), min: 0, max: 1, default: 1, digits: 2 },
        fly: { type: 'number', label: L('Ход полёта', 'Flight speed'), min: 0.2, max: 3, default: 1, unit: '×', digits: 1 },
        grow: { type: 'action', label: L('Вырастить', 'Grow') },
      },
    });
  }
  /** Distance and the generation whose hole made the wall. */
  private static field(p: N, depth: N, count: number): N {
    const q = abs(p).sub(1).toVar(), d = min(max(q.x, max(q.y, q.z)), 0).add(length(max(q, 0))).toVar(), s = float(1).toVar(), g = float(0).toVar();
    Loop({ start: int(0), end: int(count), type: 'int', condition: '<', name: 'k' }, ({ k }: any) => {
      const left = depth.sub(float(k)); If(left.lessThanEqual(0), () => { Break(); });
      const v = p.mul(s).add(1), r = abs(v.sub(floor(v.mul(0.5)).mul(2)).sub(1)).mul(3).toVar(); s.mulAssign(3); const c = left.min(1).sub(min(max(r.x, r.y), min(max(r.y, r.z), max(r.z, r.x)))).div(s).toVar(); If(c.greaterThan(d), () => { d.assign(c); g.assign(float(k).add(1)); });
    });
    return vec4(d, g, 0, 0);
  }
  private static lining(g: N): N { let c: N = vec3(...new THREE.Color(LINING[0]).toArray()); for (let i = 1; i < LINING.length; i++) c = mix(c, vec3(...new THREE.Color(LINING[i]).toArray()), step(i - 0.5, g)); return c; }

  protected build(): void {
    this.pavilion(); const k = this.kit(), m = k.at(MX, 0, MZ);
    // pedestal: a stack of cubes, each a third smaller
    m.block('marbleBlack', 0.78, 0.07, 0.78, [0, 0, 0], { bevel: 0.01 }); m.block('walnutGloss', 0.6, 0.62, 0.6, [0, 0.07, 0], { bevel: 0.012 }); m.block('brass', 0.63, 0.018, 0.63, [0, 0.69, 0], { bevel: 0.004 }); m.block('marbleBlack', 0.68, 0.035, 0.68, [0, 0.708, 0], { bevel: 0.008 }); m.block('brass', 0.61, 0.012, 0.61, [0, 0.075, 0], { bevel: 0.003 });
    m.lathe('brass', [[0, 0.743], [0.09, 0.743], [0.1, 0.752], [0.09, 0.765], [0.03, 0.775], [0.016, 0.8], [0.013, MY - U * 1.732]], [0, 0, 0], { seg: 48 }); m.collider('box', [0, 0.7, 0], [0.78, 1.4, 0.78]); this.contact(MX, MZ, 0.78, 0.78);
    screenCase(m, 0.44, 0.3, [0, 0.42, 0.312], [-0.06, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.screen = new Screen(0.44, 0.3, 1500, 8); this.screen.mesh.position.set(MX, 0.42, MZ + 0.312); this.screen.mesh.rotation.x = -0.06; this.add(this.screen.mesh);
    this.addKit(k); this.defer(() => this.screen.dispose());
    this.body.position.set(MX, MY, MZ); this.body.rotation.y = -Math.PI / 4 + 0.35; this.add(this.body);
    this.model = new FractalSolid({ box: [U * 1.01, U * 1.01, U * 1.01], unit: U, map: (p) => MengerSponge.field(p, this.gen, 11), relax: 1, ao: 0.12, gloss: 0.4, albedo: (h) => { const c = MengerSponge.lining(h.trap.x); return mix(mix(vec3(0.34, 0.29, 0.22), c, this.tint).mul(1.25), vec3(0.36, 0.17, 0.035), h.cut); } }); this.body.add(this.model.mesh);
    const grip = new THREE.Object3D(); grip.position.copy(this.body.position); this.add(grip); this.hands.push(this.turnable(grip, U * 1.2, L('Повернуть', 'Turn'), (a) => { this.body.rotation.y += a * 0.6; this.swing = a * 8; }, { reach: 3.2 }));
    this.pin = new THREE.Group(); const q = this.kit(); q.sphere('brass', 0.03, [0, 0.16, 0], 28); q.rod('steel', [0, 0, 0], [0, 0.15, 0], 0.005, 10); q.lathe('brass', [[0, 0], [0.028, 0], [0.028, 0.005], [0.008, 0.012], [0, 0.012]], [0, 0, 0], { seg: 28 }); this.pin.add(q.build('pin')); this.add(this.pin);
    const tip = new THREE.Object3D(); tip.position.y = 0.16; this.pin.add(tip);
    this.hands.push(this.handle(tip, 'xy', 0.07, L('Сдвинуть плоскость', 'Move the plane'), (p) => { const w = this.worldNormal(), d = new THREE.Vector3(p.x - MX, p.y - MY, 0), l = Math.hypot(w.x, w.y); if (l > 0.05) this.params.set('cut', THREE.MathUtils.clamp(((d.x * w.x + d.y * w.y) / l - 0.16) / (U * this.span()), -1, 1)); }, { onWheel: (n, f) => this.params.set('cut', this.num('cut') + n * (f ? 0.004 : 0.03)) }));
    const M = new THREE.Matrix4(), u = new THREE.Vector3(U, U, U), D = (p: THREE.Vector3) => menger([p.x, p.y, p.z], Math.max(1, this.num('depth')));
    this.flight = new Flight(this.ctx, this.root, { matrix: () => M.copy(this.body.matrixWorld).scale(u), distance: D, start: () => { const h = hall(D, 0.98); h.at.set(0.02, 0.03, 0.93); h.look.set(0.05, 0.12, 0); return h; }, min: 0.00008, bound: 1.9, span: 2, speed: () => this.num('fly') * 1.3, cruise: (p, dt, free) => { if (p.z > -0.6 && free > 0.02) p.z -= dt * 0.05 * this.num('fly'); } });
    this.insideView = { label: L('Полёт внутри губки', 'Flight inside the sponge'), fov: 80, update: (cam, dt) => this.flight.update(cam, dt) };
    this.apply();
  }
  private pavilion(): void {
    const N0 = 27, from = 9, faces = spongeFaces(3, from), pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (const f of faces) {
      if (f.axis === 1 && f.side < 0 && f.at === from) continue; const a1 = (f.axis + 1) % 3, a2 = (f.axis + 2) % 3, b = pos.length / 3; for (const [u, v] of [[f.u0, f.v0], [f.u1, f.v0], [f.u1, f.v1], [f.u0, f.v1]]) { const p = [0, 0, 0], n = [0, 0, 0]; p[f.axis] = f.at; p[a1] = u; p[a2] = v; n[f.axis] = f.side; pos.push((p[0] - N0 / 2) * CELL, (p[1] - from) * CELL, (p[2] - N0 / 2) * CELL); nor.push(...n); } if (f.side > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
    // finer holes: the ray goes on from the built wall into the true sponge
    const look = Fn(() => {
      const q = positionLocal.sub(vec3(0, 1, 0)).div(HALF).toVar(), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(vec3(0, 1, 0)).div(HALF), rd = normalize(q.sub(eye)).toVar(), dist = length(q.sub(eye)).toVar(), px = dist.mul(0.0011).add(1e-5).toVar();
      // holes smaller than a pixel would only flicker
      const lod = this.deep.min(float(0.6).sub(TSL.log(px.mul(3)).div(1.0986))).max(3).toVar(), t0 = float(2e-5).toVar(), r = MengerSponge.field(q.add(rd.mul(t0)), lod, 6).toVar();
      Loop({ start: int(0), end: int(26), type: 'int', condition: '<', name: 'j' }, () => { If(r.x.lessThan(px.mul(0.25)).or(t0.greaterThan(0.13)), () => { Break(); }); t0.addAssign(max(r.x, px.mul(0.3))); r.assign(MengerSponge.field(q.add(rd.mul(t0)), lod, 6)); });
      const h = q.add(rd.mul(t0)).toVar(), e = float(0.0006), n = vec3(MengerSponge.field(h.add(vec3(e, 0, 0)), lod, 6).x.sub(MengerSponge.field(h.sub(vec3(e, 0, 0)), lod, 6).x), MengerSponge.field(h.add(vec3(0, e, 0)), lod, 6).x.sub(MengerSponge.field(h.sub(vec3(0, e, 0)), lod, 6).x), MengerSponge.field(h.add(vec3(0, 0, e)), lod, 6).x.sub(MengerSponge.field(h.sub(vec3(0, 0, e)), lod, 6).x)).toVar();
      const a = abs(n), ax = select(a.x.greaterThan(max(a.y, a.z)), vec3(TSL.sign(n.x), 0, 0), select(a.y.greaterThan(a.z), vec3(0, TSL.sign(n.y), 0), vec3(0, 0, TSL.sign(n.z)))); return vec4(select(t0.greaterThan(1e-4), ax, normalLocal), r.y.add(floor(t0.mul(1000).min(199)).mul(0.00495)));
    })().toVar();
    const gen = floor(look.w), deepIn = look.w.sub(gen).mul(0.2), base = mix(vec3(0.3, 0.26, 0.2), MengerSponge.lining(gen), this.tint.mul(step(1.5, gen))), w = positionLocal, grain = TSL.mx_noise_float(w.mul(vec3(3, 9, 3))).mul(0.06).add(TSL.mx_noise_float(w.mul(31)).mul(0.05)).add(1);
    m.colorNode = base.mul(grain).mul(0.85); m.normalNode = normalize(transformNormalToView(look.xyz)); m.aoNode = smoothstep(0.16, 0, deepIn).mul(0.85).add(0.15);
    const met = step(1.5, gen).mul(this.tint); m.roughnessNode = mix(float(0.6), float(0.38), met); m.metalnessNode = met.mul(0.55);
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'sponge'; this.add(mesh);
    const c = this.kit(); for (const x of [-2, 2]) for (const z of [-2, 2]) c.collider('box', [x, 1, z], [2, 2, 2]); c.collider('box', [0, 3, 0], [6, 2, 6]);
    // a brass sill marks the ground plan of the first generation
    for (const s of [-1, 1]) { c.box('brass', 2, 0.006, 0.03, [0, 0.003, s * 3.0], { bevel: 0 }); c.box('brass', 0.03, 0.006, 2, [s * 3.0, 0.003, 0], { bevel: 0 }); } this.addKit(c, 'sill'); for (const x of [-2, 2]) for (const z of [-2, 2]) this.contact(x, z, 2, 2);
    this.glow(0xffb070, 5, 5, [0, 1.95, 0]);
  }
  private span(): number { return this.n.x + this.n.y + this.n.z; }
  private worldNormal(): THREE.Vector3 { return this.n.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.body.rotation.y); }
  private apply(): void { this.deep.value = this.num('walls'); this.tint.value = this.num('tint'); const k = this.num('tilt') / 100, a = k * Math.acos(1 / Math.sqrt(3)); this.n.set(Math.sin(a) * Math.SQRT1_2, Math.cos(a), Math.sin(a) * Math.SQRT1_2); }
  protected onParam(_k: string, _v: ParamValue): void { this.apply(); }
  protected onAction(k: string): void { if (k === 'grow') { this.grow = 0; this.gen.value = 0; } }
  protected onReset(): void { this.grow = -1; this.swing = 0; this.body.rotation.y = -Math.PI / 4 + 0.35; this.apply(); }
  protected getState(): unknown { return { a: +this.body.rotation.y.toFixed(3) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.a)) this.body.rotation.y = s.a; }
  protected tick(dt: number): void { this.swing *= Math.exp(-dt * 2); if (!this.flight.on) this.body.rotation.y += dt * this.swing; if (this.grow >= 0) { this.grow += dt * 0.55; if (this.grow >= this.num('depth')) this.grow = -1; } }
  protected frame(dt: number, info: FrameInfo): void {
    const inside = this.flight.settle(), goal = this.grow >= 0 ? this.grow : this.num('depth'); for (const h of this.hands) h.enabled = !inside; this.pin.visible = !inside; this.gen.value += THREE.MathUtils.clamp(goal - this.gen.value, -dt * 2, dt * 2); if (this.grow >= 0) { const i = Math.floor(this.grow), f = this.grow - i; this.gen.value = i + f * f * (3 - 2 * f); }
    this.cut += (this.num('cut') - this.cut) * Math.min(1, dt * 10); const c = this.cut > 0.995 ? 9 : this.cut * this.span(); (this.model.plane.value as THREE.Vector4).set(this.n.x, this.n.y, this.n.z, inside ? 9 : c);
    const w = this.worldNormal(); this.pin.position.copy(this.body.position).addScaledVector(w, this.cut * this.span() * U); this.pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), w);
    this.model.lamp.value = inside ? 1 : 0; this.model.reach.value += (Math.max(0.01, this.flight.free * 9) - this.model.reach.value) * Math.min(1, dt * 3); this.model.budget(this.ctx.quality.raySteps, info.distance, 80, inside);
    const n = Math.round(this.num('depth')); this.screen.draw(dt, (g, W, H) => {
      const f = H / 100; g.textBaseline = 'middle'; g.font = `700 ${9 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.amber; g.textAlign = 'left'; g.fillText(`${t(L('поколение', 'generation'))} ${n}`, 6 * f, 9 * f); g.textAlign = 'right'; g.fillStyle = INK.text; g.fillText(`${big(spongeCubes(n))} ${t(L('кубиков', 'cubes'))}`, W - 6 * f, 9 * f);
      const row = (y: number, name: string, v: string, col: string, fn: (i: number) => number, top: number) => { g.textAlign = 'left'; g.fillStyle = col; g.fillText(name, 6 * f, y * f); g.textAlign = 'right'; g.fillText(v, W - 6 * f, y * f); for (let i = 0; i <= 8; i++) { const h = Math.max(0.6, 24 * Math.min(1, fn(i) / top)) * f, x = 6 * f + (i * (W - 12 * f)) / 9; g.globalAlpha = i === n ? 1 : i < n ? 0.5 : 0.16; g.fillRect(x, (y + 33) * f - h, (W - 12 * f) / 9 - 2 * f, h); } g.globalAlpha = 1; };
      row(22, t(L('объём, от куба', 'volume, of the cube')), `${big(spongeVolume(n) * 100)} %`, INK.teal, spongeVolume, 1); row(63, t(L('поверхность', 'surface')), `×${big(spongeSurface(n) / 6)}`, INK.red, (i) => Math.log(spongeSurface(i) / 5), Math.log(spongeSurface(8) / 5));
    }, info.distance < 8);
  }
  protected onDispose(): void { this.model.dispose(); this.flight.dispose(); }
}
