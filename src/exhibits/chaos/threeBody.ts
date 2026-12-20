import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { NBody, ORBITS, type Orbit3, type OrbitName } from '../../science/threeBody';
import { Arrows, Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { dialRing, sci, loose } from './common';

const RD = 0.74, CY = 1.14, TILT = -0.92, FIELD = 0.6, COL = [0xffb43a, 0x2fd0b4, 0xff4f36], TWIN = 0x86a8ff;
const ORBIT_NAMES: Record<OrbitName, [string, string]> = { eight: ['восьмёрка', 'figure eight'], lagrange: ['Лагранж', 'Lagrange'], pythagoras: ['Пифагор', 'Pythagoras'], butterfly: ['бабочка', 'butterfly'], moth: ['мотылёк', 'moth'], yinyang: ['инь-ян', 'yin-yang'], goggles: ['очки', 'goggles'], dragonfly: ['стрекоза', 'dragonfly'] };

/** An astronomer's desk: three stars on a tilted disc of black glass, caught and thrown by hand. */
export class ThreeBody extends Experiment {
  private sys = new NBody(3, Float64Array.from([1, 1, 1])); private sys2 = new NBody(3, this.sys.m); private s = new Float64Array(12); private w = new Float64Array(12); private model: Orbit3 = ORBITS.eight; private k = 1; private desk = new THREE.Group(); private stars: THREE.Group[] = []; private trails!: Trails; private ghosts!: Sparks; private arrows!: Arrows;
  private held = -1; private hand = new THREE.Vector2(); private handV = new THREE.Vector2(); private tmp = new THREE.Vector2(); private e0 = 0; private since = 0; private away = 0; private log: number[] = []; private logT = 0; private split = 0; private screen!: Screen;
  constructor() {
    super({
      id: 'three-body', wing: 'chaos', title: L('Задача трёх тел', 'The three-body problem'), category: 'simplified', size: { w: 1.7, d: 1.5, h: 2.0 }, console: { x: 1.22, z: 0.95, rot: -0.45 }, view: { x: -0.05, z: 1.95, look: 1.2 }, spot: 0.15, sound: { kind: 'deep', gain: 0.3, pitch: 0.8 },
      card: {
        summary: L('Две звезды вечно ходят по эллипсам. Добавьте третью, и общей формулы для их путей нет: почти всегда начинается хаос, и лишь редкие узоры повторяются.', 'Two stars follow their ellipses for ever. Add a third and there is no general formula for their paths: almost always chaos begins, and only rare patterns repeat.'),
        change: L('Схватите звезду и бросьте её. Выберите одну из найденных орбит и чуть измените массу третьей звезды, чтобы увидеть, какие орбиты прочны.', 'Catch a star and throw it. Choose one of the known orbits and change the mass of the third star a little to see which orbits are sturdy.'),
        observe: L('Голубые искры показывают почти такую же тройку, сдвинутую на ничтожную величину. На «восьмёрке» она держится рядом долго, а в пифагоровой задаче расходится после тесных встреч.', 'The blue sparks are an almost identical trio, shifted by next to nothing. On the figure eight it stays close for long; in the Pythagorean problem it departs after the close encounters.'),
        math: L('r″ᵢ = Σ mⱼ(rⱼ − rᵢ) / (dᵢⱼ² + ε²)^(3/2)\nG = 1,  ε: смягчение\nВосьмёрка: Мур 1993,\n  Шансине и Монтгомери 2000\nБабочка, мотылёк: Шуваков,\n  Дмитрашинович 2013', 'r″ᵢ = Σ mⱼ(rⱼ − rᵢ) / (dᵢⱼ² + ε²)^(3/2)\nG = 1,  ε: softening\nFigure eight: Moore 1993,\n  Chenciner and Montgomery 2000\nButterfly, moth: Šuvakov,\n  Dmitrašinović 2013'),
        limits: L('Только закон Ньютона, только плоскость, звёзды проходят друг сквозь друга. Шаг счёта сам сжимается при сближении (Дорман и Принс, 5-й порядок); смягчение ε по умолчанию ноль, вы можете его добавить.', 'Newton’s law only, in a plane, and the stars pass through each other. The time step shrinks by itself when they come close (Dormand and Prince, 5th order); the softening ε is zero unless you add some.'),
      },
      params: {
        orbit: { type: 'enum', label: L('Орбита', 'Orbit'), default: 'eight', options: (Object.keys(ORBITS) as OrbitName[]).map((value) => ({ value, label: L(...ORBIT_NAMES[value]) })) },
        mass: { type: 'number', label: L('Масса 3-й', 'Mass of 3rd'), min: 0.2, max: 3, default: 1, unit: '×', log: true, digits: 2 },
        push: { type: 'number', label: L('Толчок', 'Launch speed'), min: 0.5, max: 1.5, default: 1, unit: '×', digits: 2 },
        soft: { type: 'number', label: L('Смягчение ε', 'Softening ε'), min: 0, max: 0.3, default: 0, digits: 2 },
        digits: { type: 'number', label: L('Разница 10⁻ⁿ', 'Gap 10⁻ⁿ'), min: 1, max: 12, default: 3, step: 1, digits: 0 },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.1, max: 3, default: 1, unit: '×', digits: 1 },
        arrows: { type: 'bool', label: L('Скорости', 'Velocities'), default: false },
        again: { type: 'action', label: L('Заново', 'Restart') },
        random: { type: 'action', label: L('Наугад', 'Random') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x04060b, roughness: 0.65, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.1, specularIntensity: 0.15 });
    // cast iron stand: three scrolled feet, a fluted column and a yoke
    for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * 2 * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a); k.tube('iron', [[c * 0.05, 0.34, s * 0.05], [c * 0.2, 0.3, s * 0.2], [c * 0.36, 0.14, s * 0.36], [c * 0.5, 0.045, s * 0.5], [c * 0.6, 0.04, s * 0.6]], 0.034, { smooth: 26, sides: 12 }); k.sphere('brass', 0.045, [c * 0.61, 0.045, s * 0.61], 20); }
    k.lathe('iron', [[0, 0.18], [0.05, 0.19], [0.11, 0.24], [0.12, 0.3], [0.085, 0.35], [0.06, 0.4], [0.052, 0.6], [0.056, 0.8], [0.085, 0.84], [0.085, 0.87], [0.05, 0.9], [0, 0.9]], [0, 0, 0], { seg: 40 }); for (const y of [0.4, 0.8]) k.torus('brass', 0.063, 0.009, [0, y, 0], { seg: 40 });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.rod('iron', [Math.cos(a) * 0.053, 0.42, Math.sin(a) * 0.053], [Math.cos(a) * 0.055, 0.78, Math.sin(a) * 0.055], 0.008, 8); }
    k.tube('iron', [[-0.34, CY - 0.06, -0.02], [-0.24, 0.95, -0.02], [0, 0.88, -0.02], [0.24, 0.95, -0.02], [0.34, CY - 0.06, -0.02]], 0.026, { smooth: 28 }); for (const s of [-1, 1]) k.knob('brass', 0.034, 0.04, [s * 0.36, CY - 0.06, -0.02], [0, 0, (-s * Math.PI) / 2]); k.collider('cylinder', [0, 0.6, 0], [0.6, 1.2, 0.6]); this.addKit(k);
    this.desk.position.set(0, CY, 0); this.desk.rotation.x = TILT; this.root.add(this.desk); const d = this.kit(), flat: [number, number, number] = [Math.PI / 2, 0, 0];
    d.cyl(glass, RD - 0.02, 0.022, [0, 0, -0.015], { r: flat, seg: 110 });
    d.lathe('brass', [[RD - 0.03, -0.04], [RD + 0.03, -0.04], [RD + 0.042, -0.028], [RD + 0.042, 0.004], [RD + 0.03, 0.014], [RD - 0.07, 0.01], [RD - 0.078, 0.004], [RD - 0.078, -0.01]], [0, 0, 0], { r: flat, seg: 130 }); dialRing(d, RD + 0.028, 120, { main: 10, len: 0.04, size: 0.026, mat: 'enamelBlack', z: 0.0135, label: (i) => `${i * 3}°` });
    for (const r of [0.2, 0.4, 0.6]) d.torus('brassDark', r, 0.0009, [0, 0, -0.0035], { r: flat, seg: 96, sides: 4 }); for (const a of [0, Math.PI / 2]) d.box('brassDark', 1.3, 0.0014, 0.001, [0, 0, -0.0036], { r: [0, 0, a], bevel: 0 });
    d.cyl('iron', RD - 0.04, 0.014, [0, 0, -0.034], { r: flat, seg: 80 }); for (let i = 0; i < 4; i++) d.box('iron', 1.3, 0.04, 0.03, [0, 0, -0.055], { r: [0, 0, (i * Math.PI) / 4] });
    const SW = 0.62, SH = 0.25; screenCase(d, SW, SH, [0, RD + 0.17, 0.09], [0.35, 0, 0], { mat: 'brassDark', depth: 0.04 }); for (const s of [-1, 1]) d.tube('brass', [[s * 0.2, RD + 0.01, -0.01], [s * 0.2, RD + 0.1, 0], [s * 0.2, RD + 0.15, 0.06]], 0.012, { smooth: 8 }); this.desk.add(d.build('disc'));
    this.screen = new Screen(SW, SH, 1400, 12); this.screen.mesh.position.set(0, RD + 0.17, 0.09); this.screen.mesh.rotation.x = 0.35; this.add(this.screen.mesh, this.desk);
    this.trails = new Trails(6, 900, { width: 0.0075, life: 4.5, bright: 0.62 }); COL.forEach((c, i) => { this.trails.paint(i, c); this.trails.paint(i + 3, new THREE.Color(TWIN).multiplyScalar(0.16)); }); this.add(this.trails.mesh, this.desk);
    this.ghosts = new Sparks(6); this.add(this.ghosts.mesh, this.desk); this.arrows = new Arrows(3, { metal: 0.2, rough: 0.5, emissive: 0.5 }); this.add(this.arrows.mesh, this.desk);
    COL.forEach((c, i) => {
      const m = new THREE.MeshPhysicalNodeMaterial({ color: new THREE.Color(c).multiplyScalar(0.75), roughness: 0.18, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, emissive: c, emissiveIntensity: 0.55 }), g = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), m); b.castShadow = true; g.add(b); this.desk.add(g); this.stars.push(g);
      loose(this.handle(g, 'xy', 0.07, L('взять и бросить', 'take and throw'), (p) => { const r = Math.hypot(p.x, p.y), q = r > RD - 0.1 ? (RD - 0.1) / r : 1; this.hand.set((p.x * q) / this.k, (p.y * q) / this.k); }, { reach: 3.2, onPress: () => { this.held = i; this.hand.set(this.s[2 * i], this.s[2 * i + 1]); this.handV.set(0, 0); }, onRelease: () => this.release() }));
    });
    this.start();
  }
  private start(): void { const d = (this.model = ORBITS[this.params.str('orbit') as OrbitName]); this.k = FIELD / d.size; const p = this.num('push'); this.s.set(d.s); for (let i = 6; i < 12; i++) this.s[i] *= p; this.sys.m.set(d.m); this.sys.m[2] *= this.num('mass'); this.drift(); this.trails.clear(); this.fork(); }
  /** We look from the common centre of mass, so the trio does not drift away. */
  private drift(): void { const m = this.sys.m, M = m[0] + m[1] + m[2]; for (let c = 0; c < 2; c++) { let v = 0; for (let i = 0; i < 3; i++) v += m[i] * this.s[6 + 2 * i + c]; for (let i = 0; i < 3; i++) this.s[6 + 2 * i + c] -= v / M; } }
  private fork(): void { this.sys.soft = this.sys2.soft = this.num('soft'); this.sys.h = this.sys2.h = 1e-3; this.w.set(this.s); this.w[0] += 10 ** -this.num('digits'); this.e0 = this.sys.energy(this.s); this.since = this.away = this.split = this.logT = 0; this.log.length = 0; for (let i = 3; i < 6; i++) this.trails.clear(i); }
  private release(): void { if (this.held < 0) return; const i = this.held; this.held = -1; const v = this.handV.multiplyScalar(1 / Math.max(0.2, this.model.pace * this.num('pace'))), l = v.length(); if (l > 2.5) v.multiplyScalar(2.5 / l); this.s[6 + 2 * i] = v.x; this.s[7 + 2 * i] = v.y; this.drift(); this.fork(); }
  protected onParam(k: string): void { if (k === 'orbit' || k === 'mass' || k === 'push') this.start(); else if (k === 'soft' || k === 'digits') this.fork(); }
  protected onAction(k: string): void {
    if (k !== 'random') { this.start(); return; }
    for (let i = 0; i < 3; i++) { const a = ((i + Math.random() * 0.7) * 6.283) / 3, r = this.model.size * (0.3 + 0.4 * Math.random()), b = Math.random() * 6.283, v = 0.2 + Math.random() * 0.4; this.s.set([r * Math.cos(a), r * Math.sin(a)], 2 * i); this.s.set([v * Math.cos(b), v * Math.sin(b)], 6 + 2 * i); } this.drift(); this.trails.clear(); this.fork();
  }
  protected onReset(): void { this.held = -1; this.start(); }
  protected getState(): unknown { return { s: [...this.s].map((v) => +v.toFixed(6)) }; }
  protected setState(v: any): void { if (Array.isArray(v?.s) && v.s.length === 12 && v.s.every(Number.isFinite)) { this.start(); this.s.set(v.s); this.fork(); } }
  private ok(x: number, y: number): boolean { return Math.hypot(x, y) * this.k < RD - 0.085; }
  protected tick(dt: number): void {
    const { s, w } = this;
    if (this.held >= 0) { const i = this.held; this.tmp.set((this.hand.x - s[2 * i]) / dt, (this.hand.y - s[2 * i + 1]) / dt); this.handV.lerp(this.tmp, 1 - Math.exp(-dt * 14)); s[2 * i] = this.hand.x; s[2 * i + 1] = this.hand.y; w.set(s); this.trails.push(i, s[2 * i] * this.k, s[2 * i + 1] * this.k, 0.012, this.time); this.trails.flush(this.time); return; }
    const h = dt * this.model.pace * this.num('pace'), sub = 2;
    for (let q = 1; q <= sub; q++) {
      this.sys.advance(s, h / sub, 1200); this.sys2.advance(w, h / sub, 1200); const T = this.time - dt + (dt * q) / sub;
      for (let i = 0; i < 6; i++) { const st = i < 3 ? s : w, j = 2 * (i % 3), x = st[j], y = st[j + 1]; if (this.ok(x, y)) this.trails.push(i, x * this.k, y * this.k, i < 3 ? 0.012 : 0.011, T); else this.trails.push(i, NaN, 0, 0, T); }
    }
    this.trails.flush(this.time); this.since += dt; this.logT += dt; let gap = 0; for (let i = 0; i < 6; i++) gap += (s[i] - w[i]) ** 2; gap = Math.sqrt(gap); if (this.logT > 0.1 && this.log.length < 900) { this.logT -= 0.1; this.log.push(gap); } if (gap > 0.5 * this.model.size) this.split += dt;
    let out = !Number.isFinite(s[0] + s[6]); for (let i = 0; i < 3; i++) if (!this.ok(s[2 * i], s[2 * i + 1])) out = true; this.away = out ? this.away + dt : 0; if (this.away > 5) this.start(); else if (this.split > 14 || this.since > 88) this.fork();
  }
  protected frame(dt: number, info: FrameInfo): void {
    const { s, w, k } = this; if (this.held >= 0 && this.paused) { s[2 * this.held] = this.hand.x; s[2 * this.held + 1] = this.hand.y; }
    const show = this.params.bool('arrows'), c = new THREE.Color(); this.arrows.count = show ? 3 : 0; this.arrows.mesh.visible = show; this.ghosts.count = 6; let sp = 0;
    for (let i = 0; i < 3; i++) {
      const r = 0.026 * Math.cbrt(this.sys.m[i] / (this.model.m[0] > 1 ? 3 : 1)), x = s[2 * i], y = s[2 * i + 1], g = this.stars[i]; g.visible = this.ok(x, y); g.position.set(x * k, y * k, 0.012); g.children[0].scale.setScalar(r); const on = this.ok(w[2 * i], w[2 * i + 1]);
      this.ghosts.set(i, w[2 * i] * k, w[2 * i + 1] * k, 0.02, on ? 0.03 : 0); this.ghosts.color(i, c.set(TWIN), 0.9); this.ghosts.set(i + 3, x * k, y * k, 0.012, g.visible ? 0.085 : 0); this.ghosts.color(i + 3, c.set(COL[i]), 0.22);
      const u = s[6 + 2 * i], v = s[7 + 2 * i]; sp += Math.hypot(u, v); if (show) { this.arrows.set(i, x * k, y * k, 0.02, u * 0.16, v * 0.16, 0, g.visible ? 0.005 : 0); this.arrows.color(i, c.set(COL[i])); }
    }
    this.ghosts.flush(); if (show) this.arrows.flush(); this.voice?.setLevel(this.paused ? 0 : Math.min(1, sp / 5));
    this.screen.draw(dt, (g, W, H) => {
      const f = H / 100, p = new Plot(g, { x: 33 * f, y: 20 * f, w: W - 41 * f, h: 50 * f }, { min: 0, max: Math.max(20, Math.ceil(this.since / 10) * 10), ticks: 5 }, { min: -12, max: 2, ticks: 4, format: (v) => (v ? `10${sci(10 ** v).split('10')[1] ?? ''}` : '1') }).frame('', 8.4 * f); g.font = `700 ${9.4 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.fillStyle = INK.text; g.fillText(t(L('расстояние до тройки-двойника', 'distance to the twin trio')), 33 * f, 10 * f);
      p.line(this.log.length, (i) => [i * 0.1, Math.log10(Math.max(1e-13, this.log[i]))], INK.blue, 1.7 * f); g.font = `500 ${8.4 * f}px "IBM Plex Mono", monospace`; const e = (this.sys.energy(s) - this.e0) / Math.max(1e-9, Math.abs(this.e0)); g.fillStyle = Math.abs(e) > 1e-4 ? INK.red : INK.teal; g.fillText(`${t(L('ошибка энергии', 'energy error'))} ${sci(Math.abs(e))}`, 33 * f, 91 * f);
    }, info.distance < 6);
  }
  protected onDispose(): void { this.trails.dispose(); this.ghosts.dispose(); this.arrows.dispose(); this.screen.dispose(); }
}
