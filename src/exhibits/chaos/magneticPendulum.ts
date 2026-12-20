import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { DT, magnetStep, nearest, ring, type MagnetSystem } from '../../science/magnetPendulum';
import { Field2D, type Pass } from '../../visual/field2d';
import { Rods, Sparks, Trails } from '../../visual/lines';
import { loose } from './common';

const { uniform, uniformArray, vec2, vec3, vec4, float, int, uv, Fn, Loop, floor, fract, mix, length, exp, select, smoothstep, fwidth, step } = TSL;
const MAXM = 6, TOP = 0.9, SCALE = 0.33, R = 0.68, APEX = 2.56, HANG = 0.075, SPAN = R / SCALE, SIM_T = 52, SUB = 8, PACE = 3;
const PALETTE = [0xee9418, 0x0b6e70, 0xa81626, 0x24339c, 0xd8cda8, 0x5f8a1c];

/** One basin map: per pixel a whole pendulum, all marched together on the GPU until every one is caught. */
class BasinMap {
  readonly result: Field2D; private state: Field2D; private info: Field2D; private init: Pass; private march: Pass; private note: Pass; private start: Pass; private copy: Pass;
  private mags = uniformArray(Array.from({ length: MAXM }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4'); private k = uniform(0.5); private c = uniform(0.2); private h2 = uniform(0.06); private t = uniform(0);
  done = true; private time = 0;
  constructor(r: THREE.WebGPURenderer, n: number) {
    this.state = new Field2D(r, n, n, { type: 'float' }); this.info = new Field2D(r, n, n, { type: 'half' }); this.result = new Field2D(r, n, n, { type: 'half' });
    const acc = (p: N, v: N): N => { let a: N = p.mul(this.k).add(v.mul(this.c)).negate(); for (let i = 0; i < MAXM; i++) { const m = this.mags.element(i), d = m.xy.sub(p).toVar(), q = d.dot(d).add(this.h2).toVar(); a = a.add(d.mul(m.z.div(q.mul(q.sqrt())))); } return a.toVar(); };
    const near = (p: N): N => { const best = float(0).toVar(), bd = float(1e9).toVar(); for (let i = 0; i < MAXM; i++) { const m = this.mags.element(i), d = length(m.xy.sub(p)).add(m.w).toVar(), c = d.lessThan(bd).toVar(); best.assign(select(c, float(i), best)); bd.assign(select(c, d, bd)); } return best; };
    const at = (s: { uv: N }) => s.uv.sub(0.5).mul(2 * SPAN);
    this.init = this.state.pass((s) => vec4(at(s), 0, 0));
    this.march = this.state.pass((s) => Fn(() => { const q = s.at(0, 0), p = q.xy.toVar(), v = q.zw.toVar(), h = DT; Loop(SUB, () => { const a1 = acc(p, v), v2 = v.add(a1.mul(h / 2)).toVar(), a2 = acc(p.add(v.mul(h / 2)), v2), v3 = v.add(a2.mul(h / 2)).toVar(), a3 = acc(p.add(v2.mul(h / 2)), v3), v4 = v.add(a3.mul(h)).toVar(), a4 = acc(p.add(v3.mul(h)), v4); p.addAssign(v.add(v2.mul(2)).add(v3.mul(2)).add(v4).mul(h / 6)); v.addAssign(a1.add(a2.mul(2)).add(a3.mul(2)).add(a4).mul(h / 6)); }); return vec4(p, v); })());
    this.start = this.info.pass((s) => Fn(() => vec4(near(at(s)), 0, 0, 1))());
    this.note = this.info.pass((s) => Fn(() => { const b = near(this.state.access(this.state.tex, s.uv).at(0, 0).xy), o = s.at(0, 0); return vec4(b, select(b.sub(o.x).abs().greaterThan(0.5), this.t, o.y), 0, 1); })());
    this.copy = this.result.pass((s) => this.info.access(this.info.tex, s.uv).at(0, 0));
  }
  begin(S: MagnetSystem): void { const A = this.mags.array as THREE.Vector4[]; for (let i = 0; i < MAXM; i++) { const m = S.magnets[i]; if (m) A[i].set(m[0], m[1], S.q, 0); else A[i].set(0, 0, 0, 1e6); } this.k.value = S.k; this.c.value = S.c; this.h2.value = S.h * S.h; this.time = 0; this.done = false; this.state.run(this.init); this.info.run(this.start); }
  /** Runs `n` passes; returns true in the moment the map is complete. */
  work(n: number): boolean { if (this.done) return false; for (let i = 0; i < n; i++) { this.state.run(this.march); this.time += DT * SUB; this.t.value = this.time; this.info.run(this.note); if (this.time >= SIM_T) { this.result.run(this.copy); this.done = true; return true; } } return false; }
  dispose(): void { this.state.dispose(); this.info.dispose(); this.result.dispose(); }
}

/** Plumb bob over movable magnets; the table top shows which magnet wins from every starting point. */
export class MagneticPendulum extends Experiment {
  private S: MagnetSystem = { k: 0.5, c: 0.2, q: 1, h: 0.25, magnets: ring(3, 1) }; private s = [-1.5, 0.9, 0, 0]; private s2 = [0, 0, 0, 0]; private held = false; private acc = 0; private calm = 0;
  private lo!: BasinMap; private hi!: BasinMap; private useHi = uniform(0); private lit = uniform(1); private dirty = true; private still = 0; private hiWanted = true;
  private mags: THREE.Group[] = []; private bob!: THREE.Group; private cord!: Rods; private trail!: Trails; private twin!: Sparks; private lastPush = 0;
  constructor() {
    super({
      id: 'magnetic-pendulum', wing: 'chaos', title: L('Магнитный маятник', 'The magnetic pendulum'), category: 'simplified', size: { w: 1.9, d: 1.9, h: 2.75 }, console: { x: 1.2, z: 0.95, rot: -0.4 }, view: { x: -0.1, z: 1.85, look: 1.12 }, spot: 0.12,
      card: {
        summary: L('К какому магниту притянется груз? Цвет каждой точки стола отвечает, чем кончится полёт, начатый прямо над ней. Границы цветов оказались фракталом.', 'Which magnet will catch the bob? The colour of every point of the table tells how a flight that starts above it will end. The borders between the colours turn out to be a fractal.'),
        change: L('Отведите груз и отпустите. Передвиньте магниты: карта пересчитывается на глазах. Добавьте магнитов, ослабьте трение.', 'Pull the bob aside and let go. Move the magnets: the map is worked out again before your eyes. Add magnets, take friction away.'),
        observe: L('В широких пятнах исход предсказуем. Но в узорах между ними миллиметр меняет победителя. Включите двойника: он стартует в миллиметре от груза. Чем темнее точка, тем дольше груз сомневался.', 'Inside the wide patches the outcome is easy to predict. In the patterns between them a millimetre changes the winner. Switch on the twin: it starts a millimetre away. The darker a point, the longer the bob hesitated.'),
        math: L('r″ = −k·r − c·r′ + Σᵢ q·dᵢ/(dᵢ² + h²)^(3/2)\ndᵢ = rᵢ − r: от груза к магниту i\nk: возврат к центру,  c: трение\nq: сила магнитов,  h: высота груза\nДля каждой точки карты: Рунге-Кутта 4,\n2600 шагов', 'r″ = −k·r − c·r′ + Σᵢ q·dᵢ/(dᵢ² + h²)^(3/2)\ndᵢ = rᵢ − r: from the bob to magnet i\nk: pull to the centre,  c: friction\nq: strength of magnets,  h: height\nFor every point of the map:\nRunge-Kutta 4, 2600 steps'),
        limits: L('Груз движется в плоскости, а магниты тянут по закону обратных квадратов, как заряды. У настоящих магнитов сила убывает быстрее. Время ускорено.', 'The bob moves in a plane and the magnets pull by the inverse square law, like charges. The force of real magnets falls off faster. Time is sped up.'),
      },
      params: {
        n: { type: 'number', label: L('Магнитов', 'Magnets'), min: 2, max: MAXM, default: 3, step: 1, digits: 0 },
        c: { type: 'number', label: L('Трение', 'Friction'), min: 0.06, max: 0.6, default: 0.17, digits: 2 },
        q: { type: 'number', label: L('Сила', 'Strength'), min: 0.2, max: 2, default: 1, digits: 2 },
        k: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 0.1, max: 2, default: 0.5, digits: 2 },
        h: { type: 'number', label: L('Высота груза', 'Bob height'), min: 0.16, max: 0.6, default: 0.25, digits: 2 },
        twin: { type: 'bool', label: L('Двойник', 'Twin'), default: false },
        map: { type: 'bool', label: L('Карта', 'Map'), default: true },
        go: { type: 'action', label: L('Пуск', 'Release') },
        tidy: { type: 'action', label: L('По кругу', 'In a ring') },
      },
    });
  }
  protected build(): void {
    const k = this.kit();
    k.lathe('iron', [[0.42, 0], [0.42, 0.02], [0.38, 0.045], [0.16, 0.07], [0.1, 0.11]], [0, 0, 0], { seg: 48 }); k.lathe('walnutGloss', [[0.1, 0.1], [0.12, 0.16], [0.085, 0.24], [0.075, 0.42], [0.1, 0.58], [0.15, 0.7], [0.26, 0.77]], [0, 0, 0], { seg: 36 }); k.torus('brass', 0.1, 0.01, [0, 0.11, 0], { seg: 36 }); k.torus('brass', 0.084, 0.007, [0, 0.245, 0], { seg: 36 }); k.collider('cylinder', [0, TOP / 2, 0], [0.8, TOP, 0.8]);
    k.lathe('walnut', [[0, TOP - 0.12], [0.6, TOP - 0.12], [0.74, TOP - 0.085], [0.79, TOP - 0.05], [0.79, TOP - 0.018], [0.765, TOP + 0.004]], [0, 0, 0], { seg: 96 }); k.lathe('brass', [[0.768, TOP - 0.004], [0.768, TOP + 0.01], [0.75, TOP + 0.016], [R + 0.006, TOP + 0.016], [R + 0.004, TOP + 0.002]], [0, 0, 0], { seg: 120 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * 6.28319, big = i % 6 === 0; k.box('black', big ? 0.0022 : 0.0012, 0.0006, big ? 0.032 : 0.016, [Math.sin(a) * 0.72, TOP + 0.0163, Math.cos(a) * 0.72], { bevel: 0, r: [0, a, 0] }); }
    for (let i = 0; i < 3; i++) { // three ribs carry the point of suspension
      const a = (i / 3) * 6.28319 + Math.PI / 6, c = Math.cos(a), s = Math.sin(a), p = (r: number, y: number): [number, number, number] => [c * r, y, s * r]; k.tube('brass', [p(0.775, TOP - 0.07), p(0.86, TOP + 0.1), p(0.83, TOP + 0.65), p(0.62, TOP + 1.2), p(0.3, APEX - 0.08), p(0.04, APEX)], 0.0135, { smooth: 40, sides: 12 });
      k.sphere('brass', 0.026, p(0.8, TOP - 0.055), 16); k.torus('brassDark', 0.0155, 0.004, p(0.848, TOP + 0.5), { seg: 16, sides: 6 });
    }
    k.torus('brass', 0.705, 0.006, [0, TOP + 1.02, 0], { seg: 100, sides: 8 }); k.lathe('brass', [[0, APEX - 0.06], [0.02, APEX - 0.055], [0.05, APEX - 0.02], [0.055, APEX + 0.01], [0.035, APEX + 0.03], [0.014, APEX + 0.05], [0.018, APEX + 0.08], [0.01, APEX + 0.105], [0, APEX + 0.125]], [0, 0, 0], { seg: 32 }); this.addKit(k);
    // the plate
    const q = this.ctx.quality.simScale; this.lo = new BasinMap(this.ctx.renderer, 176); this.hi = new BasinMap(this.ctx.renderer, Math.round(Math.min(900, 720 * q) / 8) * 8); this.defer(() => { this.lo.dispose(); this.hi.dispose(); });
    const cols = uniformArray(PALETTE.map((h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); }), 'vec3');
    const look = (f: Field2D, p: N): N => { const g = p.mul(f.w).sub(0.5).toVar(), i = floor(g).toVar(), w = fract(g).toVar(), one = (dx: number, dy: number): N => { const o = f.tex.load(TSL.ivec2(i.add(vec2(dx, dy)).clamp(0, f.w - 1))).toVar(); return cols.element(int(o.x.add(0.5))).mul(exp(o.y.mul(-0.085)).mul(1.3).add(0.045)); }; return mix(mix(one(0, 0), one(1, 0), w.x), mix(one(0, 1), one(1, 1), w.x), w.y); };
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.75, clearcoat: 0.08, clearcoatRoughness: 0.1, specularIntensity: 0.25 }), p = uv(), d = p.sub(0.5).mul(2 * SPAN), r = length(d), img = Fn(() => { const a = look(this.lo.result, p).toVar(), b = look(this.hi.result, p).toVar(); return mix(a, b, this.useHi); })();
    const rings = smoothstep(1.1, 0.2, fract(r.mul(2).sub(0.5)).sub(0.5).abs().div(fwidth(r.mul(2)))).mul(0.16).mul(step(0.2, r)), dark = vec3(0.012, 0.014, 0.02); const ink = mix(dark, img, this.lit).add(rings.mul(vec3(1, 0.8, 0.5)).mul(0.2)).toVar(); m.colorNode = ink.mul(0.62); m.emissiveNode = ink.mul(GLOW).mul(0.07);
    const plate = new THREE.Mesh(new THREE.CircleGeometry(R + 0.004, 128), m); plate.rotation.x = -Math.PI / 2; plate.position.y = TOP + 0.006; plate.receiveShadow = true; this.add(plate);
    for (let i = 0; i < MAXM; i++) {
      const g = this.kit(); g.lathe('steelDark', [[0.033, 0], [0.034, 0.004], [0.034, 0.018], [0.03, 0.022], [0, 0.022]], [0, 0, 0], { seg: 32 }); g.lathe('brass', [[0.0345, 0.006], [0.0365, 0.008], [0.0365, 0.013], [0.0345, 0.015]], [0, 0, 0], { seg: 32 }); g.cyl(this.ctx.lib.solid(PALETTE[i], 0.3), 0.024, 0.004, [0, 0.023, 0], { seg: 28 }); const o = g.build('magnet'); o.position.y = TOP + 0.008; this.root.add(o); this.mags.push(o);
      loose(this.handle(o, 'xz', 0.05, L('передвинуть магнит', 'move the magnet'), (v) => { if (i >= this.S.magnets.length) return; let x = v.x / SCALE, y = -v.z / SCALE; const l = Math.hypot(x, y); if (l > 1.85) { x *= 1.85 / l; y *= 1.85 / l; } this.S.magnets[i] = [x, y]; this.dirty = true; this.still = 0; this.calm = 0; }));
    }
    const b = this.kit(); b.lathe('brass', [[0, -0.052], [0.004, -0.044], [0.03, -0.004], [0.034, 0.012], [0.03, 0.028], [0.014, 0.036], [0.009, 0.05], [0, 0.052]], [0, 0, 0], { seg: 36 }); b.lathe('steel', [[0, -0.062], [0.0022, -0.054], [0.006, -0.042], [0, -0.04]], [0, 0, 0], { seg: 16 }); this.bob = b.build('bob'); this.root.add(this.bob);
    loose(this.handle(this.bob, 'xz', 0.07, L('отвести и отпустить', 'pull aside and let go'), (v) => { let x = v.x / SCALE, y = -v.z / SCALE; const l = Math.hypot(x, y); if (l > 1.95) { x *= 1.95 / l; y *= 1.95 / l; } this.s = [x, y, 0, 0]; }, { onPress: () => { this.held = true; this.trail.clear(); }, onRelease: () => { this.held = false; this.launch(); } }));
    this.cord = new Rods(1, { metal: 0.2, rough: 0.6, detail: 5 }); this.cord.color(0, 0xd8ccb0); this.cord.count = 1; this.add(this.cord.mesh); this.trail = new Trails(2, 2600, { width: 0.0052, life: 14, bright: 0.8 }); this.trail.paint(0, 0xfff1d0); this.trail.paint(1, 0x7fd8ff); this.add(this.trail.mesh); this.twin = new Sparks(1); this.twin.color(0, new THREE.Color(0x9fe2ff)); this.twin.count = 0; this.add(this.twin.mesh);
    this.arrange(); this.phys(); this.launch();
  }
  private arrange(): void { this.S.magnets = ring(this.num('n'), 1); this.mags.forEach((m, i) => { m.visible = i < this.S.magnets.length; }); this.dirty = true; }
  private phys(): void { Object.assign(this.S, { c: this.num('c'), q: this.num('q'), k: this.num('k'), h: this.num('h') }); this.dirty = true; this.still = 0; }
  private launch(): void { this.s2 = [this.s[0] + 0.001 / SCALE, this.s[1], this.s[2], this.s[3]]; this.calm = 0; this.trail.clear(); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'n') this.arrange(); else if (k === 'map') this.lit.value = v ? 1 : 0; else if (k === 'twin') this.launch(); else this.phys(); }
  protected onAction(k: string): void { if (k === 'tidy') this.arrange(); else { const a = Math.random() * 6.283, r = 1.1 + Math.random() * 0.75; this.s = [r * Math.cos(a), r * Math.sin(a), 0, 0]; this.launch(); } }
  protected onReset(): void { this.arrange(); this.phys(); this.s = [-1.5, 0.9, 0, 0]; this.held = false; this.launch(); }
  protected getState(): unknown { return { m: this.S.magnets.map((p) => p.map((v) => +v.toFixed(3))), s: this.s.map((v) => +v.toFixed(3)) }; }
  protected setState(v: any): void { if (Array.isArray(v?.m) && v.m.length === this.S.magnets.length && v.m.flat().every(Number.isFinite)) { this.S.magnets = v.m; this.dirty = true; } if (v?.s?.length === 4 && v.s.every(Number.isFinite)) { this.s = v.s; this.launch(); } }
  protected tick(dt: number): void {
    if (!this.held) {
      this.acc += dt * PACE; while (this.acc >= DT) { this.acc -= DT; magnetStep(this.S, this.s); magnetStep(this.S, this.s2); }
      if (this.time - this.lastPush > 1 / 130) { this.lastPush = this.time; const Y = TOP + 0.011; this.trail.push(0, this.s[0] * SCALE, Y, -this.s[1] * SCALE, this.time); if (this.params.bool('twin')) this.trail.push(1, this.s2[0] * SCALE, Y, -this.s2[1] * SCALE, this.time); }
      const v = Math.hypot(this.s[2], this.s[3]); this.calm = v < 0.05 ? this.calm + dt : 0; if (this.calm > 6) this.onAction('go'); // it never stays asleep for long
    }
    this.trail.flush(this.time);
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.S.magnets.forEach(([x, y], i) => { this.mags[i].position.x = x * SCALE; this.mags[i].position.z = -y * SCALE; });
    const [x, y] = this.s, X = x * SCALE, Z = -y * SCALE, LEN = APEX - 0.06 - (TOP + HANG), Yb = APEX - 0.06 - Math.sqrt(Math.max(0.1, LEN * LEN - X * X - Z * Z)); this.bob.position.set(X, Yb, Z); const up = new THREE.Vector3(-X, APEX - 0.06 - Yb, -Z).normalize(); this.bob.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); this.cord.set(0, 0, APEX - 0.06, 0, X + up.x * 0.05, Yb + up.y * 0.05, Z + up.z * 0.05, 0.0012); this.cord.flush();
    const tw = this.params.bool('twin') && !this.held; this.twin.count = tw ? 1 : 0; if (tw) { const a = this.s2[0] * SCALE, b = -this.s2[1] * SCALE; this.twin.set(0, a, APEX - 0.06 - Math.sqrt(Math.max(0.1, LEN * LEN - a * a - b * b)) - 0.02, b, 0.028); this.twin.flush(); }
    if (info.tier === 'far' && !this.dirty && this.hi.done) return;
    // a small map follows the hand, the fine one is made when the magnets rest
    this.still += dt; if (this.dirty && this.lo.done) { this.dirty = false; this.hiWanted = true; this.useHi.value = 0; this.lo.begin(this.S); } if (!this.lo.done) this.lo.work(this.dirty || this.still < 0.3 ? 110 : 60);
    else if (this.hiWanted && this.still > 0.25) { this.hiWanted = false; this.hi.begin(this.S); } else if (!this.hi.done) { if (this.dirty) this.hi.done = true; else if (this.hi.work(2)) this.useHi.value = 1; }
    void nearest;
  }
  protected onDispose(): void { this.cord.dispose(); this.trail.dispose(); this.twin.dispose(); }
}
