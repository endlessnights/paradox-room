import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Arrows, Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { eField, jones, project, received, type Jones } from '../../science/emWave';
import { num } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec3, vec4, float, length, sin, cos, abs, fwidth, smoothstep, select, mix, Fn, Discard } = TSL;
/** Axis height, antenna place, start and end of the ray of arrows, radius of the glass, arrows, largest arrow, grid radius. */
const Y = 1.46, AX = -1.12, X0 = -0.62, X1 = 1.24, RG = 0.46, N = 47, AMP = 0.25, GR = 0.2; const D = Math.PI / 180;
const AMBER = new THREE.Color(0xff9a2e), BLUE = new THREE.Color(0x3f9bff);

/** An electromagnetic wave leaves an antenna, passes a wire grid and lights a lamp. */
export class EmWave extends Experiment {
  private e = new Arrows(N, { rough: 0.35, emissive: 0.35 }); private b = new Arrows(N, { rough: 0.35, emissive: 0.35 }); private curve = new Lines(900, { width: 0.004, bright: 0.9 }); private u = { k: uniform(14), t: uniform(0), amp: uniform(1) }; private phase = 0; private rod = new THREE.Group(); private rx = 0; private ant: THREE.Group[] = []; private grid = new THREE.Group(); private gridX = 0.34; private lamp = uniform(0); private bulb!: THREE.PointLight; private screen!: Screen; private level = 0; private knots: THREE.Mesh[] = [];

  constructor() {
    super({
      id: 'em-wave', wing: 'waves', title: L('Свет в замедленной съёмке', 'Light in slow motion'), category: 'simplified', size: { w: 3.1, d: 0.8, h: 2.1 }, spot: 0.4, console: { x: 1.25, z: 1.0, rot: -0.35 }, view: { x: -0.05, z: 1.6, look: 1.3 },
      card: {
        summary: L('Заряды качаются в антенне и отпускают от себя волну: электрическое поле рождает магнитное, магнитное рождает электрическое, и так они летят сами по себе. Это и есть радио, тепло и свет.', 'Charges swing in the antenna and let go of a wave: the electric field makes the magnetic one, the magnetic makes the electric, and so they fly on by themselves. This is what radio, heat and light are.'),
        change: L('Меняйте длину волны и наклон антенны, сдвиньте вторую антенну по фазе. Поставьте проволочную решётку и вращайте её колёсиком. Поверните приёмник с лампочкой.', 'Change the wavelength and the tilt of the antenna, shift the second antenna in phase. Put in the wire grid and turn it with the wheel. Turn the receiver with the lamp.'),
        observe: L('Оранжевые и синие стрелки всегда под прямым углом и растут вместе. Приёмник поперёк поля гаснет. Решётка с наклоном 45° между скрещёнными антеннами вдруг снова зажигает лампу.', 'The amber and blue arrows are always at right angles and grow together. A receiver held across the field goes dark. A grid tilted by 45° between crossed antennas suddenly lights the lamp again.'),
        math: L('rot E = −∂B/∂t,   rot B = ∂E/∂t / c²\nE ⟂ B ⟂ направлению,   E = c·B\nМалюс: P = P₀·cos²θ\nЛинии диполя:\nsin²θ·(cos ψ/kr + sin ψ) = const', 'curl E = −∂B/∂t,   curl B = ∂E/∂t / c²\nE ⟂ B ⟂ direction,   E = c·B\nMalus: P = P₀·cos²θ\nDipole lines:\nsin²θ·(cos ψ/kr + sin ψ) = const'),
        limits: L('Стрелки показывают поле только вдоль одной прямой: настоящая волна заполняет всё пространство и слабеет с расстоянием. Замедлено примерно в миллиард раз. Отражение от решётки не показано.', 'The arrows show the field along one line only: a real wave fills all space and weakens with distance. Slowed down about a billion times. The reflection from the grid is not shown.'),
      },
      params: {
        lambda: { type: 'number', label: L('Длина волны', 'Wavelength'), min: 0.25, max: 1.2, default: 0.6, unit: L('м', 'm'), digits: 2 },
        tilt: { type: 'number', label: L('Наклон', 'Tilt'), min: 0, max: 90, default: 30, unit: '°', digits: 0 },
        delta: { type: 'number', label: L('Сдвиг фаз', 'Phase shift'), min: 0, max: 180, default: 0, unit: '°', digits: 0 },
        rod: { type: 'number', label: L('Приёмник', 'Receiver'), min: -90, max: 90, default: 0, unit: '°', digits: 0 },
        grid: { type: 'bool', label: L('Решётка', 'Wire grid'), default: false },
        pass: { type: 'number', label: L('Угол решётки', 'Grid angle'), min: -90, max: 90, default: 45, unit: '°', digits: 0 },
        magnetic: { type: 'bool', label: L('Поле B', 'B field'), default: true },
        speed: { type: 'number', label: L('Темп', 'Pace'), min: 0, max: 2, default: 1, digits: 2 },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.e.count = this.b.count = N; this.add(this.e.mesh); this.add(this.b.mesh); this.add(this.curve.mesh); this.glass(); this.antenna(); this.receiver(); this.wires(); this.screen = new Screen(0.6, 0.2, 1050, 12); this.screen.mesh.position.set(0.05, 0.66, 0.212); this.screen.mesh.rotation.x = -0.16; this.add(this.screen.mesh); this.defer(() => { this.screen.dispose(); this.e.dispose(); this.b.dispose(); this.curve.dispose(); });
  }
  private frameOf(k: ModelKit): void {
    k.box('marbleBlack', 2.96, 0.09, 0.6, [0, 0.045, 0], { bevel: 0.012 }); k.box('brass', 2.97, 0.01, 0.61, [0, 0.094, 0], { bevel: 0.003 }); k.box('walnutGloss', 2.9, 0.012, 0.54, [0, 0.1, 0], { bevel: 0.003 }); k.collider('box', [0, 0.06, 0], [2.96, 0.12, 0.6]);
    for (const x of [-0.75, 0.85]) { k.lathe('walnutGloss', [[0.13, 0.104], [0.135, 0.12], [0.08, 0.15], [0.05, 0.2], [0.042, 0.5], [0.055, 0.8], [0.1, 0.86]], [x, 0, 0], { seg: 44 }); k.torus('brass', 0.132, 0.006, [x, 0.118, 0], { seg: 48 }); k.collider('cylinder', [x, 0.5, 0], [0.1, 1, 0.1]); } k.box('walnutGloss', 2.86, 0.05, 0.22, [0, 0.885, 0], { bevel: 0.01 }); k.box('brass', 2.78, 0.008, 0.014, [0, 0.914, 0.05], { bevel: 0.002 }); k.box('brass', 2.78, 0.008, 0.014, [0, 0.914, -0.05], { bevel: 0.002 }); for (let i = 0; i <= 50; i++) k.box('brass', 0.002, 0.0012, i % 5 ? 0.02 : 0.036, [-1.25 + i * 0.05, 0.9105, 0.085], { bevel: 0 }); k.collider('box', [0, 1.2, 0], [2.86, 0.8, 0.24]);
    k.torus('brass', RG, 0.012, [AX, Y, -0.012], { r: [Math.PI / 2, 0, 0], seg: 110 }); k.rod('brass', [AX, 0.9, -0.012], [AX, Y - RG, -0.012], 0.014, 16); k.lathe('brass', [[0.05, 0.91], [0.05, 0.922], [0.022, 0.94]], [AX, 0, -0.012], { seg: 32 }); k.lathe('brass', [[0.05, 0.91], [0.05, 0.922], [0.022, 0.94], [0.012, 0.96], [0.012, Y - 0.07]], [X1 + 0.1, 0, 0], { seg: 32 }); screenCase(k, 0.6, 0.2, [0.05, 0.66, 0.21], [-0.16, 0, 0], { mat: 'brassDark', depth: 0.05 }); for (const x of [-0.1, 0.2]) k.rod('brass', [x, 0.86, 0.05], [x, 0.72, 0.17], 0.009, 12);
  }
  /** Round pane with the moving field lines of the dipole. */
  private glass(): void {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), p = uv().sub(0.5).mul(2 * RG), r = length(p).max(0.012), kr = r.mul(this.u.k), ps = kr.sub(this.u.t), s2 = p.x.div(r).pow(2), f = s2.mul(cos(ps).div(kr).add(sin(ps))), far = smoothstep(0.02, 0.1, r), lv = f.clamp(-6, 6).mul(3.5), d = abs(lv.fract().sub(0.5)), w = fwidth(lv).max(1e-3), line = smoothstep(1.5, 0.35, float(0.5).sub(d).div(w)).mul(smoothstep(0.75, 0.3, w)), col = select(f.greaterThan(0), vec3(1, 0.5, 0.12), vec3(1, 0.78, 0.45));
    m.colorNode = Fn(() => { Discard(r.greaterThan(RG - 0.004)); const g = line.mul(far).mul(this.u.amp); return vec4(mix(vec3(0.004, 0.009, 0.016), col, g.mul(0.9)).add(col.mul(abs(f).min(1.2)).mul(far).mul(this.u.amp).mul(0.07)).mul(GLOW).mul(0.8), float(0.72).add(g.mul(0.28))); })(); m.fog = false; m.name = 'dipole-glass'; const o = new THREE.Mesh(new THREE.PlaneGeometry(2 * RG, 2 * RG), m); o.position.set(AX, Y, -0.012); o.renderOrder = 1; this.add(o);
  }
  private antenna(): void {
    for (let i = 0; i < 2; i++) { const k = this.kit(); for (const s of [-1, 1]) { k.rod('copper', [0, s * 0.012, 0], [0, s * 0.1, 0], 0.0055, 14); k.sphere('copper', 0.009, [0, s * 0.102, 0], 16); } const g = k.build('dipole'); g.position.set(AX, Y, 0.012); if (i) g.rotation.x = Math.PI / 2; this.ant.push(g); this.add(g); const q = new THREE.Mesh(new THREE.SphereGeometry(0.012, 18, 12), new THREE.MeshBasicNodeMaterial()); (q.material as THREE.MeshBasicNodeMaterial).colorNode = vec3(1, 0.75, 0.4).mul(1.6).mul(GLOW); g.add(q); this.knots.push(q); }
    const c = this.kit(); c.cyl('enamelBlack', 0.013, 0.02, [AX, Y, 0.012], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.add(c.build('hub'));
  }
  private receiver(): void {
    const k = this.kit(); for (const s of [-1, 1]) { k.rod('brass', [0, s * 0.02, 0], [0, s * 0.24, 0], 0.007, 14); k.sphere('brass', 0.012, [0, s * 0.245, 0], 18); } k.cyl('enamelBlack', 0.03, 0.04, [0, 0, 0], { r: [0, 0, Math.PI / 2], seg: 28 }); this.rod.add(k.build('rod')); const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x1c150c, roughness: 0.12, clearcoat: 1 }); m.emissiveNode = mix(vec3(1, 0.5, 0.15), vec3(1, 0.86, 0.62), this.lamp.clamp(0, 1)).mul(this.lamp).mul(2.4).mul(GLOW); const o = new THREE.Mesh(new THREE.SphereGeometry(0.036, 32, 22), m); o.position.x = 0.05; this.rod.add(o); this.rod.position.set(X1 + 0.1, Y, 0); this.add(this.rod); this.bulb = this.glow(0xffb060, 0, 2.2, [X1 + 0.2, Y, 0.15]);
    this.turnable(this.rod, 0.2, L('повернуть приёмник', 'turn the receiver'), (r) => { let v = this.num('rod') + r / D; if (v > 90) v -= 180; if (v < -90) v += 180; this.params.set('rod', v); this.ctx.consoles.markDirty(this); });
  }
  private wires(): void {
    const k = this.kit(), ring = { r: [0, 0, Math.PI / 2] as [number, number, number], seg: 64 }; k.torus('brass', GR, 0.009, [0, 0, 0], ring); for (let i = -12; i <= 12; i++) { const z = (i / 12.6) * GR, h = Math.sqrt(GR * GR - z * z); k.rod('copper', [0, z, -h], [0, z, h], 0.0012, 6); } k.sphere('enamelRed', 0.012, [0, GR + 0.016, 0], 16); const g = k.build('grid'); g.name = 'wheel'; this.grid.add(g); const f = this.kit(); f.lathe('brass', [[0.045, 0.918 - Y], [0.045, 0.93 - Y], [0.014, 0.945 - Y], [0.009, 0.96 - Y], [0.009, -GR - 0.008]], [0, 0, 0], { seg: 28 }); this.grid.add(f.build('foot')); this.add(this.grid);
    this.handle(this.grid, 'x', GR, L('решётка: двигать, колёсико вращает', 'grid: move it, the wheel turns it'), (p) => { this.gridX = THREE.MathUtils.clamp(p.x, X0 + 0.25, X1 - 0.2); if (!this.params.bool('grid')) this.params.set('grid', true); this.ctx.consoles.markDirty(this); }, { onWheel: (s, fine) => { let v = this.num('pass') + s * (fine ? 1 : 5); if (v > 90) v -= 180; if (v < -90) v += 180; this.params.set('pass', v); this.ctx.consoles.markDirty(this); } });
  }

  // ------------------------------------------------------------ life
  private wave(): Jones { return jones(this.num('tilt') * D, this.num('delta') * D); }
  /** Field (y, z) at x for phase p; behind the grid only the part along the passing direction is left. */
  private at(j: Jones, x: number, p: number, on: boolean): [number, number] { if (!on || x < this.gridX) return eField(j, p); const a = this.num('pass') * D, q = project(j, a), e = q.amp * Math.cos(p + q.phase); return [e * Math.cos(a), e * Math.sin(a)]; }
  protected onReset(): void { this.gridX = 0.34; }
  protected getState(): unknown { return +this.gridX.toFixed(3); }
  protected setState(v: any): void { if (Number.isFinite(v)) this.gridX = THREE.MathUtils.clamp(v, X0 + 0.25, X1 - 0.2); }
  /** The phase is exact for any length of time. */
  protected skip(seconds: number): boolean { this.tick(seconds); return true; }
  protected tick(dt: number): void { this.phase += dt * this.num('speed') * 2.6 * Math.min(1.6, 0.6 / this.num('lambda')); if (this.phase > 2000 * Math.PI) this.phase %= 2000 * Math.PI; }
  protected frame(dt: number, i: FrameInfo): void {
    const j = this.wave(), k = (2 * Math.PI) / this.num('lambda'), on = this.params.bool('grid'), mag = this.params.bool('magnetic'), P = this.phase % (2 * Math.PI); this.u.k.value = k; this.u.t.value = P; this.u.amp.value = Math.max(0.12, Math.abs(j.y));
    for (let n = 0; n < N; n++) { const x = X0 + (n / (N - 1)) * (X1 - X0), [y, z] = this.at(j, x, k * (x - AX) - P, on); this.e.set(n, x, Y, 0, 0, y * AMP, z * AMP, 0.0042); this.b.set(n, x, Y, 0, 0, -z * AMP, y * AMP, 0.0034); this.e.color(n, AMBER); this.b.color(n, BLUE); } this.e.flush(); this.b.flush(); this.b.mesh.visible = mag;
    const C = this.curve.begin().color(0xffffff, 0.12).move(X0 - 0.02, Y, 0).to(X1 + 0.06, Y, 0); for (const m of mag ? [0, 1] : [0]) { C.color(m ? BLUE : AMBER, 0.85); let last = -9; for (let n = 0; n <= 200; n++) { const x = X0 + (n / 200) * (X1 - X0), [y, z] = this.at(j, x, k * (x - AX) - P, on), yy = Y + (m ? -z : y) * AMP, zz = (m ? y : z) * AMP; if (n && !(on && last < this.gridX && x >= this.gridX)) C.to(x, yy, zz); else C.move(x, yy, zz); last = x; } } C.end();
    this.ant[0].visible = j.y > 0.02; this.ant[1].visible = j.z > 0.02; [Math.sin(-P) * j.y, Math.sin(-P + j.delta) * j.z].forEach((v, n) => { this.knots[n].position.y = v * 0.085; }); this.grid.position.set(this.gridX, Y, 0); this.grid.getObjectByName('wheel')!.rotation.x = this.num('pass') * D; this.grid.visible = on; this.rod.rotation.x = this.num('rod') * D;
    const a = this.num('rod') * D; let p = received(j, a); if (on) { const g = this.num('pass') * D, q = project(j, g); p = (q.amp * Math.cos(g - a)) ** 2; } this.rx += (p - this.rx) * Math.min(1, dt * 6); this.lamp.value = this.rx; this.bulb.intensity = this.rx * 1.1; this.level = p;
    this.screen.draw(dt, (g, w, h) => {
      const cx = w * 0.17, cy = h * 0.5, R = h * 0.38, oval = (f: (q: number) => [number, number], c: string, lw: number) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let q = 0; q <= 60; q++) { const [y, z] = f((q / 60) * 2 * Math.PI); if (q) g.lineTo(cx - z * R, cy - y * R); else g.moveTo(cx - z * R, cy - y * R); } g.stroke(); }; g.strokeStyle = 'rgba(223,233,220,.2)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); oval((q) => eField(j, q), '#ff9a2e', 4); if (on) oval((q) => this.at(j, X1, q, true), INK.text, 3); g.setLineDash([8, 8]); g.strokeStyle = INK.teal; g.beginPath(); g.moveTo(cx - Math.sin(a) * R * 1.12, cy - Math.cos(a) * R * 1.12); g.lineTo(cx + Math.sin(a) * R * 1.12, cy + Math.cos(a) * R * 1.12); g.stroke(); g.setLineDash([]);
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = INK.text; g.font = `600 ${h * 0.11}px ${FONTS.sans}`; const f = 0.2998 / this.num('lambda'), kind = Math.min(j.y, j.z) < 0.02 || Math.sin(j.delta) < 0.03 ? L('поле качается по прямой', 'the field swings in a line') : Math.abs(j.y - j.z) < 0.05 && Math.sin(j.delta) > 0.97 ? L('поле идёт по кругу', 'the field goes round in a circle') : L('поле идёт по эллипсу', 'the field follows an ellipse'); g.fillText(tr(kind), w * 0.36, h * 0.2); g.fillText(tr(L(`частота ${num(f, 2).ru} ГГц`, `frequency ${f.toFixed(2)} GHz`)), w * 0.36, h * 0.4); g.fillText(tr(L('приём', 'received')), w * 0.36, h * 0.68); g.fillStyle = 'rgba(223,233,220,.15)'; g.fillRect(w * 0.53, h * 0.62, w * 0.3, h * 0.12); g.fillStyle = INK.amber; g.fillRect(w * 0.53, h * 0.62, w * 0.3 * this.level, h * 0.12); g.font = `700 ${h * 0.13}px ${FONTS.mono}`; g.fillText(`${(this.level * 100).toFixed(0)}%`, w * 0.85, h * 0.68);
    }, i.distance < 5);
  }
}
