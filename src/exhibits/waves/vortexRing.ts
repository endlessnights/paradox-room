import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Field2D, type Pass } from '../../visual/field2d';
import { RayVolume } from '../../visual/raymarch';
import { advanceRings, type Ring } from '../../science/vortexRing';
import type { ModelKit } from '../../geometry/kit';

const { uniformArray, uniform, vec2, vec3, vec4, float, int, length, log, sqrt, exp, smoothstep, mix, floor, atan, sin, mx_noise_float, Loop, Fn, select, max, hash } = TSL;
/** Length and radius of the smoky space, height of the axis, most rings at a time, core radius at birth. */
const LEN = 2.5, RM = 0.4, Y = 1.36, M = 4, CORE = 0.026; const TINT = [0x58b4ff, 0xff8a3a, 0x9d7bff, 0x4fe0b0].map((h) => new THREE.Color(h));
type Puff = Ring & { age: number; tint: number };

/** Two smoke cannons: rings that carry themselves, slip through each other and collide. */
export class VortexRing extends Experiment {
  private rings: Puff[] = []; private uR = Array.from({ length: M }, () => new THREE.Vector4(0, 0.1, 0, 0.03)); private uC = Array.from({ length: M }, () => new THREE.Vector4()); private ringU = uniformArray(this.uR); private tintU = uniformArray(this.uC); private dt = uniform(1 / 60); private fade = uniform(0.9972); private amount = uniform(1); private cut = uniform(0); private time_ = uniform(0);
  private dye!: Field2D; private step_!: Pass; private clear!: Pass; private fog!: RayVolume; private drums: THREE.Group[] = []; private hit = [0, 0]; private queue: { in: number; side: number }[] = []; private rest = 0; private due = 0; private count = 0;

  constructor() {
    super({
      id: 'vortex-ring', wing: 'waves', title: L('Пушка дымных колец', 'The smoke ring cannon'), category: 'simplified', size: { w: 3.5, d: 1.05, h: 2.0 }, spot: 0.12, console: { x: 1.2, z: 1.2, rot: -0.38 }, view: { x: -0.15, z: 2.05, look: 1.35 }, sound: { kind: 'air', gain: 0.1, pitch: 0.6 },
      card: {
        summary: L('Хлопок по мембране выталкивает воздух, и край отверстия закручивает его в бублик. Кольцо крутится вокруг себя и потому само себя несёт, не расплываясь, через всю комнату.', 'A tap on the membrane pushes out air, and the rim of the hole curls it into a doughnut. The ring turns around itself and so carries itself across the room without falling apart.'),
        change: L('Хлопните по кожаной мембране левой или правой пушки. Выберите «чехарду» или «лоб в лоб», меняйте силу, отверстие и паузу между кольцами. Включите разрез.', 'Tap the leather membrane of the left or the right cannon. Choose “leapfrog” or “head-on”, change the strength, the hole and the pause between rings. Switch on the cutaway.'),
        observe: L('Маленькое кольцо летит быстрее большого. Два кольца играют в чехарду: заднее сжимается, проскакивает сквозь переднее, и они меняются ролями. Лобовая встреча растягивает оба в широкий обруч.', 'A small ring flies faster than a large one. Two rings play leapfrog: the rear one shrinks, slips through the front one, and they change roles. A head-on meeting stretches both into a wide hoop.'),
        math: L('U = Γ/4πR · (ln(8R/a) − ¼)\nИмпульс: P = ρ·π·Γ·R² сохраняется\nДругие кольца: закон Био–Савара\nОбъём жилы: a²·R = const', 'U = Γ/4πR · (ln(8R/a) − ¼)\nImpulse: P = ρ·π·Γ·R² is conserved\nOther rings: Biot–Savart law\nCore volume: a²·R = const'),
        limits: L('Кольца считаются идеально круглыми на одной оси, поэтому не дрожат и не рвутся на куски, как настоящие. Дым переносится их потоком, вязкость учтена медленным угасанием.', 'The rings are taken as perfectly round on one axis, so they neither wobble nor break into pieces as real ones do. Smoke is carried by their flow, viscosity enters as a slow decay.'),
      },
      params: {
        fire: { type: 'action', label: L('Выстрел', 'Fire'), color: 0xc98b2a },
        mode: { type: 'enum', label: L('Опыт', 'Experiment'), default: 'leap', options: [{ value: 'one', label: L('одно', 'single') }, { value: 'leap', label: L('чехарда', 'leapfrog') }, { value: 'head', label: L('лоб в лоб', 'head-on') }] },
        power: { type: 'number', label: L('Сила', 'Strength'), min: 0.4, max: 2, default: 1, digits: 2 },
        hole: { type: 'number', label: L('Отверстие', 'Hole'), min: 7, max: 18, default: 14, unit: L('см', 'cm'), digits: 1 },
        pause: { type: 'number', label: L('Пауза', 'Pause'), min: 0.2, max: 1.6, default: 0.5, unit: L('с', 's'), digits: 2 },
        smoke: { type: 'number', label: L('Дым', 'Smoke'), min: 0.2, max: 2, default: 1, digits: 2 },
        cut: { type: 'bool', label: L('Разрез', 'Cutaway'), default: false },
        auto: { type: 'bool', label: L('Сама', 'Automatic'), default: true },
      },
    });
  }
  /** Velocity (along, away from the axis) at p = (x, r) in metres. */
  private flow(p: N): N {
    return Fn(() => { const v = vec2(0).toVar(), r = p.y.max(0.0004); Loop({ start: int(0), end: int(M), type: 'int', condition: '<' }, ({ i }: any) => { const o = this.ringU.element(i), z = p.x.sub(o.x), R = o.y, a2 = o.w.mul(o.w), z2 = z.mul(z), S = R.add(r).pow(2).add(z2).add(a2), d = R.sub(r).pow(2).add(z2).add(a2), q = d.div(S), l = log(q).negate(), K = q.mul(q.mul(0.0725296).add(0.1119723)).add(1.3862944).add(q.mul(q.mul(0.0288729).add(0.1213478)).add(0.5).mul(l)), E = q.mul(q.mul(0.1077812).add(0.4630151)).add(1).add(q.mul(q.mul(0.0412496).add(0.2452727)).mul(l)), k = o.z.div(sqrt(S).mul(6.2831853)); v.addAssign(vec2(k.mul(K.add(R.mul(R).sub(r.mul(r)).sub(z2).div(d).mul(E))), k.mul(z).div(r).mul(R.mul(R).add(r.mul(r)).add(z2).div(d).mul(E).sub(K)))); }); return v; })();
  }
  protected build(): void {
    const q = this.ctx.quality.simScale, w = q < 0.75 ? 384 : 560, h = Math.round((w * RM) / LEN / 4) * 4, f = (this.dye = new Field2D(this.ctx.renderer, w, h)), g = vec2(w, h), cell = LEN / w, src = (f as any).src as N;
    const tap = (x: N, y: N) => src.sample(vec2(x, y)).level(0), cubic = (p: N) => { const t = p.sub(0.5).toVar(), i = floor(t).toVar(), a = t.sub(i).toVar(), b = a.mul(a), w0 = a.mul(b.mul(-0.5).add(a).sub(0.5)), w1 = b.mul(a.mul(1.5).sub(2.5)).add(1), w3 = b.mul(a.sub(1)).mul(0.5), w2 = float(1).sub(w0).sub(w1).sub(w3), m = w1.add(w2), c0 = i.sub(0.5).div(g), c1 = i.add(0.5).add(w2.div(m)).div(g), c3 = i.add(2.5).div(g), s = m.x.mul(w0.y).add(w0.x.mul(m.y)).add(m.x.mul(m.y)).add(w3.x.mul(m.y)).add(m.x.mul(w3.y)); return tap(c1.x, c0.y).mul(m.x.mul(w0.y)).add(tap(c0.x, c1.y).mul(w0.x.mul(m.y))).add(tap(c1.x, c1.y).mul(m.x.mul(m.y))).add(tap(c3.x, c1.y).mul(w3.x.mul(m.y))).add(tap(c1.x, c3.y).mul(m.x.mul(w3.y))).div(s).max(0); };
    this.step_ = f.pass((s) => { const p = s.xy.mul(cell).toVar(), v = this.flow(p).toVar(), b = p.sub(this.flow(p.sub(v.mul(this.dt).mul(0.5))).mul(this.dt)).toVar(), old = cubic(vec2(b.x, TSL.abs(b.y)).div(cell)), add = Fn(() => { const c = vec3(0).toVar(); Loop({ start: int(0), end: int(M), type: 'int', condition: '<' }, ({ i }: any) => { const o = this.ringU.element(i), t = this.tintU.element(i), d = p.sub(o.xy), k = exp(d.dot(d).div(0.0005).negate()); c.addAssign(t.rgb.mul(t.w).mul(k).mul(hash(s.ij.x.add(s.ij.y.mul(613))).mul(0.5).add(0.75))); }); return c; })(), edge = smoothstep(0, 4, s.xy.x).mul(smoothstep(w, w - 4, s.xy.x)).mul(smoothstep(h, h - 6, s.xy.y)); return vec4(old.rgb.mul(this.fade).add(add).mul(edge).min(3), 1); });
    this.clear = f.pass(() => vec4(0)); f.run(this.clear, 2);
    this.fog = new RayVolume({ size: [LEN, RM * 2, RM * 2], steps: Math.round(44 * Math.min(1.3, this.ctx.quality.raySteps ? this.ctx.quality.raySteps / 100 : 1)) || 44, density: (p) => { const r = length(p.yz), a = atan(p.z, p.y), n = mx_noise_float(vec3(p.x.mul(9), p.y.mul(9), p.z.mul(9).add(this.time_.mul(0.15)))).mul(0.011), wob = sin(a.mul(3).add(p.x.mul(5))).mul(0.0035), u = vec2(p.x.add(LEN / 2).add(n).add(wob).div(LEN), r.add(n.mul(0.7)).div(RM)), c = f.tex.sample(u).level(0).rgb, grain = mx_noise_float(p.mul(38).add(vec3(0, this.time_.mul(0.2), 0))).mul(0.3).add(0.9), gone = select(this.cut.greaterThan(0.5).and(p.z.greaterThan(0.012)), float(0), float(1)).mul(select(this.cut.greaterThan(0.5).and(p.z.lessThan(-0.012)), float(0.18), float(1))), boost = mix(float(1), float(5), this.cut.mul(smoothstep(0.014, 0.01, TSL.abs(p.z)))), d = c.mul(grain).mul(gone).mul(boost).mul(this.amount).mul(smoothstep(1, 0.96, u.y)), light = p.y.div(RM).mul(0.35).add(0.85); return vec4(d.mul(light).mul(9), max(d.x, max(d.y, d.z)).mul(7)); } });
    this.fog.mesh.position.set(0, Y, 0); this.add(this.fog.mesh); this.defer(() => { f.dispose(); this.fog.dispose(); }); const k = this.kit(); this.frameOf(k); this.addKit(k); for (const s of [-1, 1]) this.cannon(s); this.glow(0x8fc0ff, 0.35, 2.4, [0, 0.5, 0.75]); this.apply(); this.fire(); for (let i = 0; i < 210; i++) this.advance();
  }
  private frameOf(k: ModelKit): void {
    const W = LEN / 2 + 0.06, R = RM + 0.05; k.box('walnutGloss', 3.3, 0.12, 0.82, [0, 0.06, 0], { bevel: 0.014 }); k.box('brass', 3.31, 0.012, 0.83, [0, 0.126, 0], { bevel: 0.003 }); k.box('black', 3.2, 0.006, 0.74, [0, 0.132, 0], { bevel: 0.001 }); k.collider('box', [0, 0.065, 0], [3.3, 0.13, 0.82]); k.collider('box', [0, 1.3, 0], [3.3, 0.95, 0.85]);
    for (const x of [-W, -W / 3, W / 3, W]) { k.torus('brass', R, 0.011, [x, Y, 0], { r: [0, 0, Math.PI / 2], seg: 96 }); for (const z of [-1, 1]) k.rod('brass', [x, 0.13, z * 0.3], [x, Y - R * Math.cos(0.5), z * R * Math.sin(0.5)], 0.011, 14); } for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; k.rod('brass', [-W, Y + Math.sin(a) * R, Math.cos(a) * R], [W, Y + Math.sin(a) * R, Math.cos(a) * R], 0.005, 10); }
k.box(this.ctx.lib.solid(0x07090e, 0.92), LEN + 0.02, 0.96, 0.012, [0, Y, -R - 0.03], { bevel: 0.002 }); for (const t of [-1, 1]) { k.box('brass', LEN + 0.06, 0.022, 0.024, [0, Y + t * 0.49, -R - 0.03], { bevel: 0.004 }); k.box('brass', 0.022, 0.96, 0.024, [t * (LEN / 2 + 0.02), Y, -R - 0.03], { bevel: 0.004 }); }
    k.box('brass', 0.62, 0.06, 0.006, [0, 0.06, 0.4135], { bevel: 0.002 }); k.label(L('ВОЗДУХ, КОТОРЫЙ НЕСЁТ САМ СЕБЯ', 'AIR THAT CARRIES ITSELF'), [0, 0.06, 0.417], 0.02, { font: 'serif', weight: 700, color: '#2b1c0c' });
  }
  /** Drum with a mouth towards the tunnel and a leather skin outside; s = -1 left, 1 right. */
  private cannon(s: number): void {
    const x = s * (LEN / 2 + 0.06), k = this.kit(), r: [number, number, number] = [0, 0, s * -Math.PI / 2]; k.lathe('walnut', [[0.2, 0], [0.3, 0.02], [0.315, 0.06], [0.315, 0.22], [0.3, 0.25]], [x, Y, 0], { r, seg: 64 }); k.lathe('brass', [[0.11, 0.004], [0.2, -0.004], [0.215, 0.004], [0.215, 0.016], [0.11, 0.016]], [x, Y, 0], { r, seg: 64 }); k.cyl('black', 0.205, 0.004, [x + s * 0.03, Y, 0], { r, seg: 48 }); for (const h of [0.05, 0.235]) k.torus('brass', 0.316, 0.007, [x + s * h, Y, 0], { r: [0, 0, Math.PI / 2], seg: 72 }); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; k.rod('brass', [x + s * 0.05, Y + Math.sin(a) * 0.325, Math.cos(a) * 0.325], [x + s * 0.235, Y + Math.sin(a) * 0.325, Math.cos(a) * 0.325], 0.004, 8); } k.rod('brass', [x + s * 0.14, 0.13, 0], [x + s * 0.14, Y - 0.31, 0], 0.022, 18); this.addKit(k, 'cannon');
    const m = this.kit(); m.lathe(this.ctx.lib.solid(0x9a6b3c, 0.75), [[0.295, 0], [0.2, 0.004], [0.06, 0.01], [0, 0.011]], [0, 0, 0], { r, seg: 56 }); m.lathe('enamelRed', [[0.045, 0.009], [0.04, 0.016], [0, 0.018]], [0, 0, 0], { r, seg: 32 }); const g = m.build('skin'); g.position.set(x + s * 0.248, Y, 0); this.drums.push(g); this.add(g); this.touch({ object: g, box: new THREE.Box3(new THREE.Vector3(s > 0 ? -0.26 : -0.03, -0.32, -0.32), new THREE.Vector3(s > 0 ? 0.03 : 0.26, 0.32, 0.32)), cursor: 'press', hint: L('хлопнуть по мембране', 'tap the membrane'), reach: 3.4, onPress: () => this.shoot(s) });
  }

  // ------------------------------------------------------------ physics
  private apply(): void { this.amount.value = this.num('smoke'); this.cut.value = this.params.bool('cut') ? 1 : 0; }
  private shoot(s: number): void { if (this.rings.length >= M) this.rings.shift(); const r = this.num('hole') / 100, g = 0.17 * this.num('power') * (r / 0.13); this.rings.push({ x: s < 0 ? 0.05 : LEN - 0.05, r, g: -s * g, a: CORE * Math.sqrt(0.12 / r), age: 0, tint: s > 0 ? 1 : this.count++ % 2 ? 1 : 0 }); this.hit[s < 0 ? 0 : 1] = 1; const d = this.drums[s < 0 ? 0 : 1]; if (d && this.ready) this.ctx.audio.blip(d.getWorldPosition(new THREE.Vector3()), { freq: 74, dur: 0.22, gain: 0.3, slide: 0.6 }); }
  private fire(): void { const m = this.params.str('mode'); this.count = 0; this.shoot(-1); if (m === 'leap') this.queue.push({ in: this.num('pause'), side: -1 }); if (m === 'head') this.shoot(1); this.rest = 0; }
  private advance(): void {
    const dt = 1 / 60; this.time_.value += dt; for (const q of this.queue) q.in -= dt; while (this.queue.length && this.queue[0].in <= 0) this.shoot(this.queue.shift()!.side); for (let k = 0; k < 4; k++) advanceRings(this.rings, dt / 4); for (const o of this.rings) { o.age += dt; o.g *= 1 - 0.035 * dt; o.a = Math.sqrt(o.a * o.a + 0.000012 * dt); o.r = Math.min(o.r, RM - 0.02); } this.rings = this.rings.filter((o) => o.x > -0.02 && o.x < LEN + 0.02 && o.age < 26 && !(o.r > RM - 0.03 && o.age > 3));
    for (let i = 0; i < M; i++) { const o = this.rings[i]; if (!o) { this.uR[i].z = 0; this.uC[i].w = 0; continue; } const ramp = Math.min(1, o.age / 0.12); this.uR[i].set(o.x, o.r, o.g * ramp, o.a * 1.1); const c = TINT[o.tint]; this.uC[i].set(c.r, c.g, c.b, o.age < 0.2 ? 0.2 : 0.008); } this.dye.run(this.step_);
    this.rest += dt; if (this.params.bool('auto') && !this.queue.length && (this.rest > 9.5 || (!this.rings.length && this.rest > 2))) this.fire();
  }
  protected onParam(key: string): void { this.apply(); if (key === 'mode') { this.rings = []; this.queue = []; this.dye.run(this.clear, 2); this.fire(); } }
  protected onAction(): void { this.queue = []; this.fire(); }
  protected onReset(): void { this.rings = []; this.queue = []; this.dye.run(this.clear, 2); this.apply(); this.fire(); }
  protected tick(dt: number, i: FrameInfo): void { if (i.distance > 13) return; this.due = Math.min(3, this.due + dt * 60); while (this.due >= 1) { this.due--; this.advance(); } for (let k = 0; k < 2; k++) this.hit[k] *= Math.exp(-9 * dt); }
  protected frame(): void { this.fog.track(this.ctx.camera); for (let k = 0; k < 2; k++) this.drums[k].scale.x = 1 - 2.6 * this.hit[k]; }
}
