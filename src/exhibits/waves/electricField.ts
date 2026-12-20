import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import { ballCapacity, ballLimit, fieldLine, gapVoltage, polePotential } from '../../science/poles';
import type { ModelKit } from '../../geometry/kit';

const { uniformArray, vec3, float, int, positionLocal, varying, normalize, transformNormalToView, Loop, Fn, smoothstep, abs, mix, sqrt, length, fwidth, fract, log } = TSL;
/** Relief: radius, place, height, number of charges. Generator: place, radius and height of the dome; radius of the earthed ball. */
const RT = 0.5, TX = 0.62, TZ = 0.14, TY = 0.93, Q = 5, GX = -0.62, GZ = -0.16, DR = 0.17, DY = 1.62, BR = 0.07; const SOFT = 0.0016, STRIPS = 16, SEG = 9;

/** A Van de Graaff generator that throws sparks, and a hilly map of the electric potential. */
export class ElectricField extends Experiment {
  private q = Array.from({ length: Q }, () => new THREE.Vector4()); private uQ = uniformArray(this.q); private flat = new Float64Array(Q * 4); private balls: { g: THREE.Group; m: THREE.MeshPhysicalNodeMaterial; x: number; z: number; s: number; home: [number, number, number] }[] = []; private lines = new Lines(4200, { width: 0.0028, bright: 0.8 }); private dirty = true; private wait = 0; private buf = new Float32Array(3 * 160);
  private volts = 0; private bolt = new Lines(420, { width: 0.005, bright: 3.2, minPx: 1.6 }); private flash = 0; private lamp!: THREE.PointLight; private ball = new THREE.Group(); private bx = 0.31; private strips = new Lines(STRIPS * SEG, { width: 0.006, additive: false }); private lean = 0; private needle!: THREE.Group; private belt = 0; private arcLeft = 0; private last = 0;

  constructor() {
    super({
      id: 'electric-field', wing: 'waves', title: L('Холмы напряжения', 'Hills of voltage'), category: 'simplified', size: { w: 2.5, d: 1.3, h: 2.1 }, spot: 0.5, console: { x: 1.45, z: 0.95, rot: -0.42 }, view: { x: 0.1, z: 1.75, look: 1.2 }, sound: { kind: 'motor', gain: 0.12, pitch: 1.2 },
      card: {
        summary: L('Электричество можно увидеть как местность: плюс это гора, минус это яма. Рядом лента генератора Ван де Граафа носит заряд на купол, пока воздух не сдастся и не ударит молния.', 'Electricity can be seen as a landscape: plus is a hill, minus is a pit. Next to it, the belt of a Van de Graaff generator carries charge to the dome until the air gives way and lightning strikes.'),
        change: L('Таскайте шарики по рельефу, колёсиком меняйте заряд от минуса к плюсу. Придвиньте к куполу заземлённый шар и прибавьте скорость ленты.', 'Drag the beads over the relief, use the wheel to change a charge from minus to plus. Bring the earthed ball up to the dome and speed up the belt.'),
        observe: L('Линии поля всегда сбегают по самому крутому склону и пересекают горизонтали под прямым углом. Близкий шар собирает частые короткие искры, дальний ждёт одну большую. Бумажные ленты на куполе встают дыбом.', 'Field lines always run down the steepest slope and cross the contours at right angles. A near ball draws many short sparks, a far one waits for a single big one. The paper strips on the dome stand on end.'),
        math: L('φ = k·Σ qᵢ / |r − rᵢ|,   E = −∇φ\nШар: φ = kQ/R,   Eпов = φ/R\nПробой воздуха: E ≈ 3 МВ/м\nКупол R = 17 см держит до 510 кВ', 'φ = k·Σ qᵢ / |r − rᵢ|,   E = −∇φ\nBall: φ = kQ/R,   Eₛ = φ/R\nAir breaks down at E ≈ 3 MV/m\nA dome of R = 17 cm holds up to 510 kV'),
        limits: L('Высота рельефа сжата логарифмом, иначе горы у зарядов были бы бесконечными. Напряжение искры взято по приближённой формуле для двух шаров, рисунок молнии случайный. Влажность воздуха не учтена.', 'The height of the relief is squeezed by a logarithm, otherwise the hills at the charges would be infinite. The spark voltage follows an approximate formula for two balls, the shape of the lightning is random. Humidity is ignored.'),
      },
      params: {
        belt: { type: 'number', label: L('Лента', 'Belt'), min: 0, max: 2, default: 1, digits: 2 },
        gap: { type: 'number', label: L('Зазор', 'Gap'), min: 1, max: 22, default: 7, unit: L('см', 'cm'), digits: 1 },
        contours: { type: 'bool', label: L('Горизонтали', 'Contours'), default: true },
        lines: { type: 'bool', label: L('Линии поля', 'Field lines'), default: true },
        relief: { type: 'number', label: L('Рельеф', 'Relief'), min: 0, max: 1.5, default: 1, digits: 2 },
        set: { type: 'enum', label: L('Заряды', 'Charges'), default: 'mixed', options: [{ value: 'mixed', label: L('пять', 'five') }, { value: 'dipole', label: L('диполь', 'dipole') }, { value: 'twins', label: L('два плюса', 'two plus') }, { value: 'quad', label: L('крест', 'cross') }] },
        sound: { type: 'number', label: L('Треск', 'Crackle'), min: 0, max: 1, default: 0.5, digits: 2 },
      },
    });
  }
  private uH = TSL.uniform(1); private uC = TSL.uniform(1);
  /** Height of the relief over the table: the potential squeezed by a logarithm. */
  private height(f: number): number { return (Math.sign(f) * Math.log(1 + Math.abs(f) * 0.16) * 0.085) * (this.uH.value as number); }
  protected build(): void {
    const k = this.kit(); this.generator(k); this.stand(k); this.addKit(k); this.relief(); this.charges(); this.earthBall(); this.add(this.lines.mesh); this.add(this.bolt.mesh); this.add(this.strips.mesh); this.lamp = this.glow(0x9fb8ff, 0, 4, [GX + 0.3, DY, GZ + 0.2]); this.defer(() => { this.lines.dispose(); this.bolt.dispose(); this.strips.dispose(); }); this.preset(); this.sync();
  }
  private generator(k: ModelKit): void {
    k.lathe('steelDark', [[0.27, 0], [0.275, 0.02], [0.25, 0.04], [0.23, 0.06], [0.23, 0.34], [0.215, 0.36], [0, 0.36]], [GX, 0, GZ], { seg: 56 }); k.torus('brass', 0.231, 0.008, [GX, 0.08, GZ], { seg: 64 }); k.torus('brass', 0.231, 0.008, [GX, 0.32, GZ], { seg: 64 }); k.lathe('glass', [[0.062, 0.36], [0.062, DY - 0.12]], [GX, 0, GZ], { seg: 36 }); for (let i = 0; i < 6; i++) k.torus('brass', 0.065, 0.005, [GX, 0.42 + i * 0.2, GZ], { seg: 40 });
    for (const s of [-1, 1]) k.box('rubber', 0.004, DY - 0.5, 0.05, [GX + s * 0.028, 0.2 + (DY - 0.1) / 2, GZ], { bevel: 0 }); k.lathe('steel', [[0.055, -0.162], [0.05, -0.145], [0.075, -0.15], ...Array.from({ length: 30 }, (_, i) => { const a = -1.1 + (i / 29) * (Math.PI / 2 + 1.1); return [Math.max(0.0005, Math.cos(a) * DR), Math.sin(a) * DR] as [number, number]; })], [GX, DY, GZ], { seg: 72 });
    k.torus('brass', DR + 0.001, 0.0035, [GX, DY, GZ], { seg: 72, sides: 8 }); k.collider('cylinder', [GX, 0.9, GZ], [0.25, 1.8, 0.25]); k.gaugeCase(0.085, [GX, 0.205, GZ + 0.232]); for (let i = 0; i <= 10; i++) { const a = ((-60 + i * 12) * Math.PI) / 180; k.box('black', 0.0016, i % 5 ? 0.007 : 0.012, 0.0008, [GX + Math.sin(a) * 0.066, 0.18 + Math.cos(a) * 0.066, GZ + 0.2345], { r: [0, 0, -a], bevel: 0 }); } k.label(L('кВ', 'kV'), [GX, 0.162, GZ + 0.2348], 0.015, { font: 'serif', weight: 700, color: '#1a1410' });
    const n = this.kit(); n.box('enamelRed', 0.0026, 0.07, 0.0012, [0, 0.03, 0], { bevel: 0 }); n.cyl('brass', 0.007, 0.005, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 14 }); this.needle = n.build('needle'); this.needle.position.set(GX, 0.18, GZ + 0.239); this.add(this.needle);
  }
  private stand(k: ModelKit): void {
    k.lathe('walnutGloss', [[0.26, 0], [0.27, 0.02], [0.24, 0.05], [0.1, 0.09], [0.07, 0.16], [0.06, 0.5], [0.08, 0.66], [0.2, 0.76], [RT + 0.02, TY - 0.13], [RT + 0.055, TY - 0.11], [RT + 0.055, TY - 0.035], [RT + 0.03, TY - 0.025]], [TX, 0, TZ], { seg: 72 }); k.torus('brass', RT + 0.025, 0.012, [TX, TY - 0.02, TZ], { seg: 96 }); k.torus('brass', 0.268, 0.007, [TX, 0.024, TZ], { seg: 64 }); k.cyl('black', RT + 0.02, 0.01, [TX, TY - 0.11, TZ], { seg: 64 }); k.collider('cylinder', [TX, 0.46, TZ], [RT, 0.92, RT]);
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; k.box('brass', 0.012, 0.0012, 0.0018, [TX + Math.cos(a) * (RT + 0.044), TY - 0.0335, TZ + Math.sin(a) * (RT + 0.044)], { r: [0, -a, 0], bevel: 0 }); }
  }
  private phi(p: N): N { return Fn(() => { const s = float(0).toVar(); Loop({ start: int(0), end: int(Q), type: 'int', condition: '<' }, ({ i }: any) => { const q = this.uQ.element(i), d = p.sub(q.xy); s.addAssign(q.z.div(sqrt(d.dot(d).add(SOFT)))); }); return s; })(); }
  private relief(): void {
    const g = new THREE.BufferGeometry(), nr = 90, na = 168, pos: number[] = [], idx: number[] = []; for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const a = (i / na) * Math.PI * 2, r = (j / nr) * RT; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); if (j < nr && i < na) { const o = j * (na + 1) + i; idx.push(o, o + 1, o + na + 1, o + 1, o + na + 2, o + na + 1); } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }), p = positionLocal.xz, edge = smoothstep(RT, RT - 0.07, length(p)), hOf = (f: N) => f.sign().mul(log(abs(f).mul(0.16).add(1))).mul(0.085).mul(this.uH), e = 0.004, f0 = this.phi(p).toVar(), h0 = hOf(f0).mul(edge), hx = hOf(this.phi(p.add(TSL.vec2(e, 0)))).mul(smoothstep(RT, RT - 0.07, length(p.add(TSL.vec2(e, 0))))), hz = hOf(this.phi(p.add(TSL.vec2(0, e)))).mul(smoothstep(RT, RT - 0.07, length(p.add(TSL.vec2(0, e)))));
    m.positionNode = vec3(p.x, h0, p.y); m.normalNode = normalize(varying(transformNormalToView(vec3(h0.sub(hx).div(e), 1, h0.sub(hz).div(e))))); m.clearcoatNormalNode = m.normalNode; const f = varying(f0.sign().mul(log(abs(f0).mul(0.16).add(1)))), t = f.mul(0.36), base = mix(mix(vec3(0.035, 0.045, 0.06), vec3(0.75, 0.16, 0.03), smoothstep(0.02, 0.85, t)), vec3(1, 0.62, 0.2), smoothstep(0.7, 1.25, t)), cold = mix(mix(vec3(0.035, 0.045, 0.06), vec3(0.02, 0.17, 0.7), smoothstep(0.02, 0.85, t.negate())), vec3(0.25, 0.75, 1), smoothstep(0.7, 1.25, t.negate())), col = TSL.select(f.greaterThan(0), base, cold), lv = f.mul(5.5), d = abs(fract(lv).sub(0.5)), iso = smoothstep(0.5, 0.0, float(0.5).sub(d).div(fwidth(lv).add(1e-4)).sub(0.7)).mul(this.uC);
    m.colorNode = col.mul(0.75); m.emissiveNode = col.mul(0.05).add(vec3(1, 0.88, 0.62).mul(iso).mul(0.17)).mul(GLOW); m.name = 'relief'; const o = new THREE.Mesh(g, m); o.position.set(TX, TY, TZ); o.receiveShadow = true; o.frustumCulled = false; this.add(o);
  }
  private charges(): void {
    const home: [number, number, number][] = [[-0.2, 0.12, 1], [0.22, 0.16, -1], [0.05, -0.2, 1], [-0.27, -0.17, -1], [0.3, -0.13, 0.5]];
    home.forEach((h) => { const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }), g = new THREE.Group(), o = new THREE.Mesh(new THREE.SphereGeometry(0.024, 28, 18), m); o.castShadow = true; g.add(o); const k = this.kit(); k.torus('brass', 0.0245, 0.0022, [0, 0, 0], { seg: 32, sides: 8 }); g.add(k.build('belt')); const c = { g, m, x: h[0], z: h[1], s: h[2], home: h }; this.balls.push(c); g.position.y = TY; this.add(g);
      this.handle(g, 'xz', 0.045, L('заряд: тянуть, колёсико меняет величину', 'charge: drag it, the wheel changes its size'), (p) => { let x = p.x - TX, z = p.z - TZ; const r = Math.hypot(x, z), l = RT - 0.07; if (r > l) { x *= l / r; z *= l / r; } c.x = x; c.z = z; this.dirty = true; }, { onWheel: (s, f) => { c.s = THREE.MathUtils.clamp(Math.round((c.s + s * (f ? 0.05 : 0.25)) * 20) / 20, -2, 2); this.dirty = true; } }); });
  }
  private earthBall(): void {
    const k = this.kit(); k.sphere('brass', BR, [0, 0, 0], 40); k.rod('brass', [0, -BR + 0.005, 0], [0, -0.62, 0], 0.011, 16); k.rod('glassDark', [0, -0.62, 0], [0, -DY + 0.06, 0], 0.016, 16); k.lathe('brass', [[0.11, -DY], [0.112, -DY + 0.012], [0.08, -DY + 0.028], [0.022, -DY + 0.05], [0.02, -DY + 0.09]], [0, 0, 0], { seg: 44 }); this.ball.add(k.build('earth')); this.add(this.ball); this.cable(); this.handle(this.ball, 'x', 0.1, L('заземлённый шар: двигать к куполу', 'earthed ball: move it to the dome'), (p) => { this.params.set('gap', THREE.MathUtils.clamp((p.x - GX - DR - BR) * 100, 1, 22)); this.ctx.consoles.markDirty(this); });
  }
  private cable(): void { const k = this.kit(); k.cable([0.005, -0.75, 0], [-0.1, -DY + 0.05, -0.12], 0.12, 0.004, 'copper'); this.ball.add(k.build('wire')); }

  // ------------------------------------------------------------ physics
  private preset(): void { const s = this.params.str('set'), P: Record<string, [number, number, number][]> = { mixed: this.balls.map((b) => b.home), dipole: [[-0.2, 0.02, 1.5], [0.2, 0.02, -1.5]], twins: [[-0.19, 0.02, 1.2], [0.19, 0.02, 1.2]], quad: [[-0.18, -0.18, 1.2], [0.18, 0.18, 1.2], [0.18, -0.18, -1.2], [-0.18, 0.18, -1.2]] }; this.balls.forEach((b, i) => { const h = P[s]?.[i]; b.g.visible = !!h; [b.x, b.z, b.s] = h ?? [0, 0, 0]; }); this.dirty = true; }
  private sync(): void {
    this.uH.value = this.num('relief'); this.uC.value = this.params.bool('contours') ? 1 : 0; this.balls.forEach((b, i) => { this.q[i].set(b.x, b.z, b.s, 0); this.flat.set([b.x, 0, b.z, b.s], i * 4); }); const e = (x: number, z: number) => { const v = THREE.MathUtils.clamp((RT - Math.hypot(x, z)) / 0.07, 0, 1); return v * v * (3 - 2 * v); }, lift = (x: number, z: number) => TY + this.height(polePotential(this.flat, Q, x, 0, z, SOFT)) * e(x, z);
    for (const b of this.balls) { b.g.position.set(TX + b.x, lift(b.x, b.z) + 0.026, TZ + b.z); b.m.color.set(b.s >= 0 ? 0xc4260c : 0x0f46d8).multiplyScalar(0.35 + 0.65 * Math.min(1, Math.abs(b.s))); b.g.scale.setScalar(0.8 + 0.22 * Math.abs(b.s)); }
    const G = this.lines.begin(), B = this.buf, inside = (x: number, _y: number, z: number) => Math.hypot(x, z) < RT - 0.004, c = new THREE.Color(0xf6ecd0); if (this.params.bool('lines')) for (const b of this.balls) { const n = Math.round(Math.abs(b.s) * 14), plus = b.s > 0; if (!n) continue; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2, m = fieldLine(this.flat, Q, b.x + Math.cos(a) * 0.026, 0, b.z + Math.sin(a) * 0.026, plus ? 1 : -1, 0.009, 155, 0.03, inside, B); if (!plus && m > 3) { const x = B[(m - 1) * 3], z = B[(m - 1) * 3 + 2]; if (this.balls.some((o) => o.s > 0 && Math.hypot(o.x - x, o.z - z) < 0.05)) continue; } for (let j = 0; j < m; j += j + 2 < m ? 2 : 1) { const x = B[j * 3], z = B[j * 3 + 2], y = lift(x, z) + 0.0035; G.color(c, 0.42); if (j) G.to(TX + x, y, TZ + z); else G.move(TX + x, y, TZ + z); } } } G.end();
  }
  protected onParam(key: string): void { if (key === 'set') this.preset(); this.dirty = true; }
  protected onReset(): void { this.preset(); this.volts = 0; }
  protected getState(): unknown { return this.balls.flatMap((b) => [b.x, b.z, b.s]).map((v) => +v.toFixed(3)); }
  protected setState(v: any): void { if (Array.isArray(v) && v.length === Q * 3 && v.every(Number.isFinite)) { this.balls.forEach((b, i) => { b.x = THREE.MathUtils.clamp(v[i * 3], -RT, RT); b.z = THREE.MathUtils.clamp(v[i * 3 + 1], -RT, RT); b.s = THREE.MathUtils.clamp(v[i * 3 + 2], -2, 2); }); this.dirty = true; } }
  protected tick(dt: number, i: FrameInfo): void {
    this.wait -= dt; if (this.dirty && this.wait <= 0 && i.distance < 14) { this.sync(); this.dirty = false; this.wait = 0.03; } const belt = this.num('belt'), lim = ballLimit(DR), need = Math.min(lim * 1.02, gapVoltage(this.num('gap') / 100, 0.1)); this.volts += (belt * 9e-6 * dt) / ballCapacity(DR); this.volts -= this.volts * dt * (0.05 + 1.2 * Math.max(0, this.volts / lim - 0.9) * 10); this.belt += dt * belt; this.last += dt;
    if (this.volts >= need && this.last > 0.07) this.strike(i); this.flash *= Math.exp(-22 * dt); this.arcLeft -= dt; this.lean += (Math.min(1, this.volts / (lim * 0.75)) - this.lean) * Math.min(1, dt * 6); this.voice?.setLevel(belt * 0.5);
  }
  /** Lightning: a broken line refined by random midpoints, with side branches that die in the air. */
  private strike(i: FrameInfo): void {
    const part = Math.min(1, this.volts / ballLimit(DR)), gap = this.num('gap') / 100, G = this.bolt.begin(), c = new THREE.Color(0xb9c8ff); this.volts *= 0.08; this.last = 0; this.flash = 0.35 + part; this.arcLeft = 0.07 + 0.05 * part; const a: number[] = [GX + DR, DY + (Math.random() - 0.5) * 0.04, GZ + (Math.random() - 0.5) * 0.04], b = [GX + DR + gap, DY + (Math.random() - 0.5) * 0.03, GZ + (Math.random() - 0.5) * 0.03];
    const run = (p: number[], q: number[], depth: number, k: number) => { let pts = [p, q]; for (let d = 0, w = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 0.2; d < depth; d++, w *= 0.53) { const o: number[][] = [pts[0]]; for (let j = 1; j < pts.length; j++) o.push(pts[j].map((v, t) => (v + pts[j - 1][t]) / 2 + (Math.random() - 0.5) * 2 * w), pts[j]); pts = o; } pts.forEach((v, j) => { G.color(c, k * (depth < 5 ? 1 - j / pts.length : 1)); if (j) G.to(v[0], v[1], v[2]); else G.move(v[0], v[1], v[2]); }); return pts; };
    const main = run(a, b, 5, 1); run(a, b, 5, 0.35); for (let n = 0; n < 2 + part * 6; n++) { const s = main[Math.floor(Math.random() * 24)], l = gap * (0.2 + Math.random() * 0.5), t = (Math.random() - 0.5) * 3; run(s, [s[0] + Math.cos(t) * l, s[1] + Math.sin(t) * l, s[2] + (Math.random() - 0.5) * l], 4, 0.4); } G.end();
    if (i.distance < 9) this.ctx.audio.blip(this.ball.getWorldPosition(new THREE.Vector3()), { freq: 1900 - 900 * part, dur: 0.05 + 0.1 * part, gain: this.num('sound') * (0.12 + 0.35 * part), noise: true, q: 0.6 });
  }
  protected frame(_dt: number, i: FrameInfo): void {
    this.bx = GX + DR + BR + this.num('gap') / 100; this.ball.position.set(this.bx, DY, GZ); this.bolt.mesh.visible = this.arcLeft > 0 && this.bolt.mesh.geometry.instanceCount > 0; this.lamp.intensity = this.flash * 2.6; this.lamp.position.x = this.bx - 0.1; this.needle.rotation.z = ((60 - 120 * Math.min(1, this.volts / 520000)) * Math.PI) / 180; if (i.distance > 12) return;
    const S = this.strips.begin(), t = this.time; for (let n = 0; n < STRIPS; n++) { const a = (n / STRIPS) * Math.PI * 2 + 0.2, e = 0.95 + 0.25 * ((n * 7) % 3) / 3; let x = Math.cos(a) * Math.cos(e) * DR, y = Math.sin(e) * DR, z = Math.sin(a) * Math.cos(e) * DR; S.color(n % 3 === 0 ? 0xc4301c : n % 3 === 1 ? 0xd9b23c : 0xe6dcc2).move(GX + x, DY + y, GZ + z); let ux = Math.cos(a) * Math.cos(e), uy = Math.sin(e), uz = Math.sin(a) * Math.cos(e); for (let j = 1; j <= SEG; j++) { const k = this.lean, wob = 0.14 * k * Math.sin(t * 11 + n * 2.3 + j * 0.8), out = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], r = Math.hypot(x, y, z), touch = r < DR + 0.004 ? 1 : 0; let dx = out[0] * k + (1 - k) * (Math.cos(a) * (0.35 + touch)), dy = out[1] * k - (1 - k) * 1.1 + wob, dz = out[2] * k + (1 - k) * (Math.sin(a) * (0.35 + touch)) + wob * 0.6; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; ux += (dx - ux) * 0.55; uy += (dy - uy) * 0.55; uz += (dz - uz) * 0.55; x += ux * 0.024; y += uy * 0.024; z += uz * 0.024; const q = Math.hypot(x, y, z); if (q < DR + 0.003) { const w = (DR + 0.003) / q; x *= w; y *= w; z *= w; } S.to(GX + x, DY + y, GZ + z); } } S.end();
  }
}
