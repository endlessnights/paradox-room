import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { NBody, PLANETS, type Body } from '../../science/orbits';
import { Arrows, Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { starMaterial } from './bodies';

const { Fn, uniform, uniformArray, vec3, float, length, log, fract, fwidth, smoothstep, abs, max, sqrt, mix, positionLocal, atan } = TSL;
/** Slots, metres per unit of length, table height, plane of the orbits, radius of the plate, metres of arrow per unit of speed. */
const MAX = 8, S = 0.3, TY = 0.84, PY = 1.0, R = 0.95, ARROW = 0.17, PACE = 1.25, TAU = Math.PI * 2;
const TINT = [0xffb347, 0x62b8ff, 0xff6a4a, 0x7fe0a0, 0xd79bff, 0xffe08a, 0x58e0d8, 0xff8fb8];
type Start = [m: number, x: number, z: number, vx: number, vz: number, r: number, tint?: number];
const circ = (M: number, m: number, a: number, deg: number, r: number, k = 1, tint?: number): Start => { const q = (deg * Math.PI) / 180, v = Math.sqrt((M + m) / a) * k; return [m, a * Math.cos(q), -a * Math.sin(q), -v * Math.sin(q), -v * Math.cos(q), r, tint]; };
/** z points towards the visitor, so anticlockwise motion seen from above has negative z at 90 degrees. */
const PRESETS: Record<string, () => Start[]> = {
  inner: () => [[1, 0, 0, 0, 0, 0.16, 0xffb347], ...PLANETS.slice(0, 4).map((p, i): Start => { const a = p.a * 1.55, r = a * (1 - p.e), k = Math.sqrt(1 + p.e), q = circ(1, [1.7e-7, 2.4e-6, 3e-6, 3.2e-7][i], r, p.peri + i * 70, [0.035, 0.05, 0.052, 0.042][i], k, [0xc9b299, 0xffe0a0, 0x5fb4ff, 0xff7a4a][i]); return q; })],
  binary: () => { const M = 1, a = 0.82, m1 = 0.58, m2 = 0.42, e = 0.2, rp = a * (1 - e), v = Math.sqrt((M / a) * ((1 + e) / (1 - e))); return [[m1, m2 * rp, 0, 0, -v * m2, 0.13, 0xffc46a], [m2, -m1 * rp, 0, 0, v * m1, 0.11, 0xff7a3c], circ(M, 1e-6, 2.2, 60, 0.05, 1, 0x6fc4ff), circ(M, 1e-6, 2.75, 200, 0.04, 1, 0x9be8a8)]; },
  trojan: () => { const m = 0.012, a = 1.75, f = (d: number, k: number, c: number): Start => { const q = circ(1, m, a, d, 0.03, k, c); q[0] = 1e-9; return q; }; return [[1, 0, 0, 0, 0, 0.15, 0xffb347], circ(1, m, a, 0, 0.085, 1, 0xe8b27a), f(60, 1, 0x7fe0a0), f(68, 1, 0xb8ffb0), f(52, 1.0, 0x58e0d8), f(-60, 1, 0xd79bff), f(-69, 1, 0xff9ad0), f(-51, 1, 0x9aa8ff)]; },
  sling: () => [[1, 0, 0, 0, 0, 0.14, 0xffb347], circ(1, 0.03, 1.7, 0, 0.08, 1, 0xe8b27a), [1e-7, 2.6, -1.2, -0.7, 0.2, 0.03, 0x8fe0ff]],
  crash: () => [[1, 0, 0, 0, 0, 0.15, 0xffb347], circ(1, 0.004, 1.0, 10, 0.06, 1.0, 0xff7a4a), circ(1, 0.006, 1.18, 130, 0.07, 0.93, 0x62b8ff), circ(1, 0.004, 1.45, 250, 0.06, 0.9, 0x7fe0a0), circ(1, 0.005, 1.75, 330, 0.065, 0.88, 0xd79bff), circ(1, 0.003, 2.05, 80, 0.055, 0.84, 0xffe08a), circ(1, 0.003, 2.4, 200, 0.05, 0.8, 0x58e0d8)],
  eight: () => { const k = 1.75, v = 1 / Math.sqrt(k), p = [0.97000436 * k, -0.24308753 * k], q = [-0.93240737 * v, -0.86473146 * v]; return [[1, p[0], p[1], -q[0] / 2, -q[1] / 2, 0.1, 0xffb347], [1, -p[0], -p[1], -q[0] / 2, -q[1] / 2, 0.1, 0x62b8ff], [1, 0, 0, q[0], q[1], 0.1, 0xff6a4a]]; },
};

/** Gravity table: a handful of bodies under a glass dome, every one of them can be moved and thrown. */
export class PlanetSystem extends Experiment {
  private sim = new NBody(); private slots: number[] = []; private balls: THREE.Mesh[] = []; private tips: THREE.Group[] = []; private tint: N[] = []; private hot: N[] = []; private arrows!: Arrows; private trails!: Trails; private flash!: Sparks; private screen!: Screen;
  private wells = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4()), 'vec4'); private spin = uniform(0); private shown = uniform(1); private held = -1; private heldTip = -1; private view = 0; private omega = 0; private e0 = 0; private hist: [number, number, number][] = []; private wait = 0; private booms: { x: number; z: number; t: number }[] = []; private last = 0;
  constructor() {
    super({
      id: 'planet-system', wing: 'cosmos', title: L('Стол тяготения', 'The gravity table'), category: 'simplified', size: { w: 2.2, d: 2.2, h: 1.9 }, console: { x: -1.3, z: 1.1, rot: 0.45 }, view: { x: 0.25, z: 1.75, look: 0.98 }, spot: 0.12, sound: { kind: 'hum', gain: 0.14, pitch: 0.7 },
      card: {
        summary: L('Своя планетная система под стеклянным колпаком. Каждое тело притягивает все остальные, и ни одна орбита не нарисована заранее.', 'A planetary system of your own under a glass dome. Every body pulls on all the others, and no orbit is drawn in advance.'),
        change: L('Хватайте планеты и ставьте куда угодно. Тяните за кончик стрелки: это скорость. Выберите сцену: две звезды, троянцы, разгон у планеты, столкновения.', 'Grab the planets and put them anywhere. Pull the tip of an arrow: that is the velocity. Choose a scene: two stars, Trojans, a slingshot, collisions.'),
        observe: L('В сцене «Разгон» зонд пролетает за планетой и улетает навсегда, украв у неё каплю энергии. Троянцы держатся в 60 градусах от планеты: включите вращающийся вид, и вокруг них проступят холмы потенциала. Полная энергия на экране стоит на месте.', 'In the scene “Slingshot” the probe passes behind the planet and leaves for good, having stolen a drop of its energy. The Trojans stay 60 degrees from their planet: switch on the rotating view and the hills of the potential appear around them. The total energy on the screen holds still.'),
        math: L('rᵢ″ = Σⱼ G·mⱼ·(rⱼ − rᵢ) / |rⱼ − rᵢ|³\nE = Σ mᵢvᵢ²/2 − Σ G·mᵢmⱼ/rᵢⱼ = const\nСлияние: импульс сохраняется,\nчасть энергии уходит в тепло\nСчёт: схема Ёсиды 4-го порядка', 'rᵢ″ = Σⱼ G·mⱼ·(rⱼ − rᵢ) / |rⱼ − rᵢ|³\nE = Σ mᵢvᵢ²/2 − Σ G·mᵢmⱼ/rᵢⱼ = const\nMerging: momentum is conserved,\nsome energy turns into heat\nMethod: Yoshida, fourth order'),
        limits: L('Всё движется в одной плоскости. Размеры тел сильно увеличены, поэтому сталкиваются они чаще настоящих. Приливов и осколков нет: столкнувшиеся тела сливаются.', 'Everything moves in one plane. Bodies are drawn far too large, so they collide more often than real ones. There are no tides and no debris: bodies that touch merge.'),
      },
      params: {
        scene: { type: 'enum', label: L('Сцена', 'Scene'), default: 'inner', options: [{ value: 'inner', label: L('Солнечная', 'Inner worlds') }, { value: 'binary', label: L('Две звезды', 'Two stars') }, { value: 'trojan', label: L('Троянцы', 'Trojans') }, { value: 'sling', label: L('Разгон', 'Slingshot') }, { value: 'crash', label: L('Столкновения', 'Collisions') }, { value: 'eight', label: L('Восьмёрка', 'Figure eight') }] },
        sun: { type: 'number', label: L('Масса звезды', 'Star mass'), min: 0.2, max: 3, default: 1, unit: '×', digits: 2, log: true },
        life: { type: 'number', label: L('След', 'Trail'), min: 0.5, max: 20, default: 7, unit: L('с', 's'), digits: 1 },
        arrows: { type: 'bool', label: L('Скорости', 'Velocities'), default: true },
        field: { type: 'bool', label: L('Потенциал', 'Potential'), default: true },
        rot: { type: 'bool', label: L('Вращать вид', 'Rotating view'), default: false },
        add: { type: 'action', label: L('Ещё планета', 'Add a planet') },
        again: { type: 'action', label: L('Сначала', 'Start again') },
      },
    });
  }
  protected build(): void {
    const k = this.kit();
    k.lathe('iron', [[0.5, 0], [0.5, 0.025], [0.44, 0.05], [0.2, 0.08], [0.13, 0.13]], [0, 0, 0], { seg: 64 }); k.lathe('walnutGloss', [[0.13, 0.12], [0.16, 0.17], [0.12, 0.26], [0.105, 0.46], [0.15, 0.6], [0.3, 0.71], [0.6, 0.76]], [0, 0, 0], { seg: 56 }); k.torus('brass', 0.125, 0.011, [0, 0.128, 0], { seg: 48 }); k.torus('brass', 0.12, 0.008, [0, 0.265, 0], { seg: 48 });
    k.lathe('walnut', [[0, TY - 0.09], [0.85, TY - 0.09], [1.0, TY - 0.06], [1.05, TY - 0.03], [1.05, TY - 0.006], [1.03, TY + 0.012]], [0, 0, 0], { seg: 128 }); k.lathe('brass', [[1.032, TY + 0.0], [1.032, TY + 0.018], [1.02, TY + 0.026], [R + 0.012, TY + 0.026], [R + 0.004, TY + 0.016], [R + 0.004, TY - 0.002]], [0, 0, 0], { seg: 160 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; k.box('black', i % 6 ? 0.012 : 0.028, 0.0006, 0.0014, [Math.cos(a) * 0.996, TY + 0.0262, Math.sin(a) * 0.996], { bevel: 0, r: [0, -a, 0] }); } for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; k.hexBolt([Math.cos(a) * 0.4, 0.056, Math.sin(a) * 0.4], [0, a, 0], 0.013, 'brass'); } k.collider('cylinder', [0, 0.5, 0], [1.05, 1.0, 1.05]);
    // low dome, 1.8 m across
    const D = 0.93, H = 0.5, rs = (D * D + H * H) / (2 * H), prof: [number, number][] = Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.asin(D / rs), b = Math.asin(D / rs) - a; return [i === 18 ? 0 : Math.sin(b) * rs, H - rs + Math.cos(b) * rs]; }); const dome = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, name: 'dome' }), rimF = float(1).sub(abs(TSL.dot(TSL.normalView, TSL.positionViewDirection))); dome.colorNode = vec3(0.55, 0.75, 0.9).mul(GLOW).mul(0.5); dome.opacityNode = rimF.pow(3.5).mul(0.5).add(0.015); k.lathe(dome, prof, [0, TY + 0.02, 0], { seg: 96, crease: 80 }); k.lathe('brass', [[D + 0.016, 0], [D + 0.016, 0.016], [D + 0.004, 0.024], [D - 0.008, 0.024], [D - 0.008, 0]], [0, TY + 0.018, 0], { seg: 144 }); k.lathe('brass', [[0.03, 0], [0.032, 0.006], [0.012, 0.014], [0.01, 0.026], [0.02, 0.036], [0.018, 0.05], [0, 0.058]], [0, TY + 0.018 + H, 0], { seg: 28 });
    const W = 0.9, h = 0.34; for (const s of [-1, 1]) k.tube('brass', [[s * 0.36, TY - 0.05, -0.95], [s * 0.36, TY + 0.1, -1.1], [s * 0.36, 1.45, -1.12]], 0.012, { smooth: 18, sides: 10 }); screenCase(k, W, h, [0, 1.66, -1.07], [-0.1, 0, 0], { mat: 'walnut' }); this.addKit(k); this.screen = new Screen(W, h, 1100, 12); this.screen.mesh.position.set(0, 1.66, -1.07); this.screen.mesh.rotation.x = -0.1; this.add(this.screen.mesh);
    // plate with level lines of the potential
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x04070f, roughness: 0.6, specularIntensity: 0.15 }); m.userData.noRoomEnv = true;
    m.emissiveNode = Fn(() => {
      const p = positionLocal.xz.toVar(), r = length(p).toVar(), w2 = this.spin.mul(this.spin); let f: N = p.dot(p).mul(w2).mul(0.5 / (S * S)); for (let i = 0; i < MAX; i++) { const b = this.wells.element(i); f = f.add(b.z.div(sqrt(p.sub(b.xy).dot(p.sub(b.xy)).add(b.w)).div(S))); } f = f.toVar();
      const q = mix(log(f.max(1e-3)).mul(6), f.mul(26), smoothstep(0, 0.05, this.spin)).toVar(), fw = fwidth(q).max(1e-4), line = smoothstep(fw.mul(1.5), fw.mul(0.5), abs(fract(q).sub(0.5))).mul(smoothstep(0.7, 0.25, fw)), deep = smoothstep(0.2, 3, f);
      const g = r.div(S), gw = fwidth(g), ring = smoothstep(gw.mul(1.4), gw.mul(0.4), abs(fract(g.add(0.5)).sub(0.5))), a = atan(p.y, p.x).div(TAU).mul(12), aw = fwidth(a).min(0.2), ray = smoothstep(aw.mul(1.4), aw.mul(0.4), abs(fract(a.add(0.5)).sub(0.5))).mul(smoothstep(0.1, 0.2, r));
      return vec3(0.004, 0.01, 0.024).add(vec3(0.02, 0.14, 0.22).mul(deep).mul(0.45).mul(this.shown)).add(mix(vec3(0.03, 0.3, 0.4), vec3(0.3, 0.75, 0.8), deep).mul(line).mul(0.2).mul(this.shown)).add(vec3(0.6, 0.38, 0.14).mul(max(ring, ray)).mul(0.13)).mul(GLOW);
    })(); const plate = new THREE.Mesh(new THREE.CircleGeometry(R + 0.005, 128).rotateX(-Math.PI / 2), m); plate.position.y = TY + 0.012; plate.receiveShadow = true; this.add(plate);
    for (let i = 0; i < MAX; i++) {
      const c = uniform(new THREE.Color(TINT[i])), hot = uniform(1); this.tint.push(c); this.hot.push(hot); const b = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), starMaterial(c, hot, 1)); this.balls.push(b); this.root.add(b);
      const tk = this.kit(); tk.sphere(this.ctx.lib.glow(0xfff0c8, 0.5), 0.011, [0, 0, 0], 12); const tip = tk.build('tip'); this.tips.push(tip); this.root.add(tip);
      this.handle(b, 'xz', 1.35, L('переставить тело', 'move the body'), (v) => { const q = this.of(i); if (!q) return; const [x, z] = this.inv(v.x, v.z); const l = Math.hypot(x, z), f = l > 2.95 ? 2.95 / l : 1; q.x = x * f; q.z = z * f; this.trails.clear(i); }, { onPress: () => { this.held = i; }, onRelease: () => { this.held = -1; this.mark(); } });
      this.handle(tip, 'xz', 0.05, L('задать скорость', 'set the velocity'), (v) => { const q = this.of(i); if (!q) return; const [x, z] = this.inv(v.x, v.z); let vx = (x - q.x) * (S / ARROW), vz = (z - q.z) * (S / ARROW); const l = Math.hypot(vx, vz); if (l > 3) { vx *= 3 / l; vz *= 3 / l; } q.vx = vx; q.vz = vz; }, { onPress: () => { this.heldTip = i; }, onRelease: () => { this.heldTip = -1; this.mark(); } });
    }
    this.arrows = new Arrows(MAX, { metal: 0.1, rough: 0.5, emissive: 0.35 }); this.add(this.arrows.mesh); this.trails = new Trails(MAX, 900, { width: 0.0058, life: 7, bright: 0.75 }); this.add(this.trails.mesh); this.flash = new Sparks(MAX + 6); this.add(this.flash.mesh); this.defer(() => { this.arrows.dispose(); this.trails.dispose(); this.flash.dispose(); this.screen.dispose(); });
    this.sim.onMerge = (kept, lost) => { const a = this.sim.bodies[kept]; this.booms.push({ x: a.x, z: a.z, t: 1 }); if (this.booms.length > 6) this.booms.shift(); this.trails.clear(this.slots[lost]); this.slots.splice(lost, 1); this.ctx.audio.blip(this.balls[0].getWorldPosition(new THREE.Vector3()), { freq: 90, dur: 0.35, gain: 0.2, noise: true }); this.later = true; };
    this.glow(0xffc27a, 0.9, 1.8, [0, 1.25, 0]); this.load();
  }
  private later = false;
  private of(slot: number): Body | undefined { const i = this.slots.indexOf(slot); return i < 0 ? undefined : this.sim.bodies[i]; }
  /** Rotating view: plane coordinates to the table and back. */
  private fwd(x: number, z: number): [number, number] { const c = Math.cos(this.view), s = Math.sin(this.view); return [(x * c - z * s) * S, (x * s + z * c) * S]; }
  private inv(x: number, z: number): [number, number] { const c = Math.cos(this.view), s = Math.sin(this.view); return [(x * c + z * s) / S, (-x * s + z * c) / S]; }
  private put(i: number, b: Start): void { const [m, x, z, vx, vz, r, c] = b; this.sim.bodies.push({ m, x, y: 0, z, vx, vy: 0, vz, r }); this.slots.push(i); (this.tint[i].value as THREE.Color).set(c ?? TINT[i]); this.trails.paint(i, c ?? TINT[i]); }
  private load(): void {
    this.sim.bodies = []; this.slots = []; this.sim.merged = 0; this.booms = []; this.view = 0; const s = PRESETS[this.params.str('scene')]?.() ?? PRESETS.inner(); s.forEach((b, i) => this.put(i, b)); this.sim.centre(); this.trails.clear(); this.weigh(); this.hist = []; this.mark();
  }
  private weigh(): void { const b = this.sim.bodies[0], s = PRESETS[this.params.str('scene')]?.()[0]; if (b && s && this.slots[0] === 0) { b.m = s[0] * this.num('sun'); } }
  private mark(): void { this.e0 = this.sim.energy().total; }
  protected onParam(k: string, v: ParamValue): void { if (k === 'scene') { this.load(); } else if (k === 'sun') { this.weigh(); this.mark(); } else if (k === 'field') this.shown.value = v ? 1 : 0; else if (k === 'rot') { this.trails.clear(); if (!v) this.view = 0; } else if (k === 'life') this.trails.setLife(v as number); }
  protected onAction(k: string): void {
    if (k === 'again') { this.load(); return; } const free = Array.from({ length: MAX }, (_, i) => i).find((i) => !this.slots.includes(i)); if (free === undefined) return;
    let M = 0; for (const b of this.sim.bodies) M += b.m; const a = 1.1 + Math.random() * 1.7, q = circ(M, 1e-4, a, Math.random() * 360, 0.05, 0.9 + Math.random() * 0.2, TINT[free]); this.put(free, q); this.trails.clear(free); this.mark();
  }
  protected onReset(): void { this.load(); }
  protected getState(): unknown { return { b: this.sim.bodies.map((b, i) => [this.slots[i], b.m, b.x, b.z, b.vx, b.vz, b.r, (this.tint[this.slots[i]].value as THREE.Color).getHex()].map((v) => +(+v).toPrecision(7))), v: +this.view.toFixed(4) }; }
  protected setState(v: any): void { if (!Array.isArray(v?.b) || v.b.length > MAX || !v.b.every((q: any) => Array.isArray(q) && q.length === 8 && q.every(Number.isFinite) && q[0] >= 0 && q[0] < MAX)) return; this.sim.bodies = []; this.slots = []; this.trails.clear(); for (const [i, m, x, z, vx, vz, r, c] of v.b) this.put(i, [m, x, z, vx, vz, r, c]); this.view = Number.isFinite(v.v) ? v.v : 0; this.mark(); }
  protected tick(dt: number): void {
    if (this.held >= 0 || this.heldTip >= 0) return; const b = this.sim.bodies; this.sim.advance(dt * PACE, true, 500); if (this.later) { this.later = false; this.mark(); }
    for (let i = b.length - 1; i > 0; i--) if (!(Math.hypot(b[i].x, b[i].z) < 14)) { b.splice(i, 1); this.trails.clear(this.slots[i]); this.slots.splice(i, 1); this.mark(); }
    if (b.length > 1) { const p = b[0], q = b[1], x = q.x - p.x, z = q.z - p.z, r2 = x * x + z * z; this.omega = (x * (q.vz - p.vz) - z * (q.vx - p.vx)) / r2; if (this.params.bool('rot')) { this.view = -Math.atan2(z, x); } } else this.omega = 0;
    if (this.time - this.last > 1 / 90 || this.time < this.last) { this.last = this.time; b.forEach((q, i) => { const s = this.slots[i]; if (Math.hypot(q.x, q.z) * S > R - 0.03) this.trails.push(s, NaN, 0, 0, this.time); else { const [x, z] = this.fwd(q.x, q.z); this.trails.push(s, x, PY, z, this.time); } }); }
    if ((this.wait -= dt) < 0) { this.wait = 0.12; const e = this.sim.energy(); this.hist.push([e.kin, e.pot, e.total]); if (this.hist.length > 220) this.hist.shift(); }
    for (const q of this.booms) q.t -= dt * 1.4; this.booms = this.booms.filter((q) => q.t > 0); this.trails.flush(this.time);
  }
  protected frame(dt: number, info: FrameInfo): void {
    const b = this.sim.bodies, show = this.params.bool('arrows'), rot = this.params.bool('rot'), W = this.wells.array as THREE.Vector4[]; this.spin.value += ((rot ? Math.abs(this.omega) : 0) - this.spin.value) * (1 - Math.exp(-6 * dt)); let n = 0; this.arrows.count = 0; W.forEach((w) => w.set(99, 99, 0, 1));
    for (let i = 0; i < MAX; i++) {
      const j = this.slots.indexOf(i), q = j < 0 ? null : b[j], ball = this.balls[i], tip = this.tips[i], l = q ? Math.hypot(q.x, q.z) * S : 9, on = !!q && l < R - 0.02; ball.visible = on; tip.visible = on && show; if (!on) { ball.position.set(0, -50, 0); tip.position.set(0, -50, 0); if (q) W[i].set(...this.fwd(q.x, q.z), q.m, 1e-4); continue; }
      const [x, z] = this.fwd(q!.x, q!.z), heavy = q!.m > 0.1, rr = q!.r * S; ball.position.set(x, PY, z); ball.scale.setScalar(rr); this.hot[i].value = heavy ? 1.25 : 0.62; W[i].set(x, z, q!.m, rr * rr * 0.4); let vx = q!.vx, vz = q!.vz; if (rot) { const w = this.omega; vx += w * q!.z; vz -= w * q!.x; }
      const [ux, uz] = this.fwd((vx * ARROW) / S, (vz * ARROW) / S); tip.position.set(x + ux, PY, z + uz); const len = Math.hypot(ux, uz); tip.visible = show && len > rr; if (show && len > rr + 0.012) { this.arrows.set(n, x + (ux / len) * rr, PY, z + (uz / len) * rr, ux - (ux / len) * rr, 0, uz - (uz / len) * rr, 0.0034); this.arrows.color(n++, (this.tint[i].value as THREE.Color)); }
    }
    this.arrows.count = n; this.arrows.flush(); let s = 0; b.forEach((q, i) => { if (q.m > 0.1 && Math.hypot(q.x, q.z) * S < R) { const [x, z] = this.fwd(q.x, q.z); this.flash.set(s, x, PY, z, q.r * S * 3.2); this.flash.color(s++, this.tint[this.slots[i]].value as THREE.Color, 0.5); } }); for (const q of this.booms) { const [x, z] = this.fwd(q.x, q.z); this.flash.set(s, x, PY, z, 0.2 * (1.3 - q.t)); this.flash.color(s++, new THREE.Color(1, 0.75, 0.45), q.t * 5); } this.flash.count = s; this.flash.flush();
    if (info.tier !== 'far') this.screen.draw(dt, (g, W2, H) => this.paint(g, W2, H), info.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const h = this.hist, n = h.length, e = this.sim.energy(), p = this.sim.momentum(), E = Math.floor(Math.log10(Math.max(1e-12, Math.abs(e.pot)))), u = 10 ** -E, up = (v: number) => String(v).replace(/[-0-9]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
    const lo = Math.min(-1, ...h.map((q) => q[1] * u)) * 1.15, hi = Math.max(1, ...h.map((q) => q[0] * u)) * 1.2, P = new Plot(g, { x: W * 0.09, y: H * 0.17, w: W * 0.5, h: H * 0.7 }, { min: 0, max: 26, ticks: 5 }, { min: lo, max: hi, ticks: 4 }).frame(`${t(L('энергия', 'energy'))} ×10${up(E)}`, H * 0.065);
    for (const [i, c] of [[0, INK.amber], [1, INK.blue], [2, INK.white]] as const) P.line(n, (j) => [j * 0.12, h[j][i] * u], c, i === 2 ? 4 : 2.5); const s = H * 0.08; g.textBaseline = 'middle';
    const row = (y: number, a: string, v: string, c: string) => { g.font = `700 ${s}px ${FONTS.sans}`; g.textAlign = 'left'; g.fillStyle = c; g.fillText(a, W * 0.63, H * y); g.font = `500 ${s}px ${FONTS.mono}`; g.textAlign = 'right'; g.fillText(v, W * 0.975, H * y); };
    row(0.15, t(L('движения', 'kinetic')), (e.kin * u).toFixed(4), INK.amber); row(0.29, t(L('тяготения', 'potential')), (e.pot * u).toFixed(4), INK.blue); row(0.43, t(L('полная', 'total')), (e.total * u).toFixed(4), INK.white); row(0.57, t(L('ошибка счёта', 'numerical drift')), Math.abs(this.e0) > 1e-15 ? `${((Math.abs(e.total - this.e0) / Math.abs(this.e0)) * 1e6).toFixed(1)}·10⁻⁶` : '0', INK.text); row(0.71, t(L('импульс', 'momentum')), (Math.hypot(p[0], p[2]) * u).toFixed(4), INK.teal); row(0.85, t(L('слияний', 'mergers')), `${this.sim.merged}`, INK.red);
  }
}
