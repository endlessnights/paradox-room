import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t as tr } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { Sparks } from '../../visual/lines';
import { CRITICAL_GAP, jurin, LIQUIDS, relaxFilm } from '../../science/capillary';
import { hallLight, num } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uv, vec3, float, sin, pow, abs, mix, normalView, positionViewDirection, normalWorld, positionWorld, cameraPosition, reflect, normalize, positionLocal, Discard, Fn, select } = TSL;
/** Bores of the tubes (m, real), magnification, where the tubes stand, height of the table, of the liquid in the dish. */
const BORE = [0.00024, 0.00034, 0.0005, 0.00075, 0.0011, 0.0017], ZOOM = 8, TX = -0.36, TY = 0.9, LEVEL = 0.1, DEEP = 0.094; const TUBE = 0.6;
/** Rings of the soap film: radius, place, rings and segments of the net. */
const RING = 0.12, FX = 0.4, FY = 1.06, NR = 40, NS = 72;
type Liquid = keyof typeof LIQUIDS; const LOOK: Record<Liquid, { color: number; metal: number; rough: number }> = { water: { color: 0x0d6fb0, metal: 0, rough: 0.4 }, spirit: { color: 0xb02a1c, metal: 0, rough: 0.4 }, mercury: { color: 0xdfe3e8, metal: 1, rough: 0.08 } };

/** Liquids that climb in thin tubes, and a soap film that holds two rings until it snaps. */
export class Capillary extends Experiment {
  private h = new Float64Array(BORE.length); private v = new Float64Array(BORE.length); private cols: THREE.Mesh[] = []; private bend = uniform(1); private tint = uniform(new THREE.Color(0x0d6fb0)); private metal = uniform(0); private rough = uniform(0.05); private screen!: Screen;
  private r = new Float64Array(NR + 1).fill(1); private rv = new Float64Array(NR + 1); private film!: THREE.Mesh; private discs: THREE.Mesh[] = []; private gap = 0.11; private whole = true; private top = new THREE.Group(); private age = uniform(0); private thick = uniform(1); private drops = new Sparks(60, { additive: true }); private bits: number[] = []; private wait = 0; private min = 1;

  constructor() {
    super({
      id: 'capillary', wing: 'waves', title: L('Кожа воды', 'The skin of water'), category: 'simplified', size: { w: 1.6, d: 0.75, h: 1.9 }, spot: 0.4, console: { x: 1.0, z: 0.85, rot: -0.42 }, view: { x: 0, z: 1.02, look: 1.18 },
      card: {
        summary: L('Поверхность жидкости натянута, как кожа. В тонкой стеклянной трубке она сама тащит воду вверх, а мыльная плёнка между кольцами стягивается в самую экономную форму из всех возможных.', 'The surface of a liquid is stretched like a skin. In a thin glass tube it hauls the water up by itself, and a soap film between two rings shrinks to the thriftiest of all possible shapes.'),
        change: L('Смените жидкость, смачивание и тяжесть. Нажмите «Осушить» и смотрите, как столбики поднимаются заново. Медленно тяните верхнее кольцо вверх.', 'Change the liquid, the wetting and gravity. Press “Empty” and watch the columns climb again. Slowly pull the upper ring.'),
        observe: L('Чем тоньше трубка, тем выше столбик: вдвое тоньше, вдвое выше. Ртуть стекло не любит и опускается. Плёнка терпит расстояние до 1,33 радиуса кольца и вдруг хлопает, оставляя два плоских диска.', 'The thinner the tube, the taller the column: half the bore, twice the height. Mercury dislikes glass and sinks. The film endures a distance of up to 1.33 ring radii, then suddenly snaps and leaves two flat discs.'),
        math: L('h = 2γ·cos θ / (ρ·g·r)\nПлёнка: средняя кривизна H = 0\nКатеноид: r(z) = a·ch(z/a)\nПредел: расстояние / R = 1,325', 'h = 2γ·cos θ / (ρ·g·r)\nFilm: mean curvature H = 0\nCatenoid: r(z) = a·cosh(z/a)\nLimit: distance / R = 1.325'),
        limits: L('Трубки и столбики увеличены в восемь раз, подъём замедлен. Плёнка считается честно как натянутая поверхность, но воздух вокруг неё не учтён. Цвета плёнки приближены двухлучевой интерференцией.', 'Tubes and columns are magnified eight times, the climb is slowed down. The film is truly computed as a surface under tension, but the air around it is left out. Its colours approximate two-beam interference.'),
      },
      params: {
        liquid: { type: 'enum', label: L('Жидкость', 'Liquid'), default: 'water', options: [{ value: 'water', label: L('вода', 'water') }, { value: 'spirit', label: L('спирт', 'spirit') }, { value: 'mercury', label: L('ртуть', 'mercury') }] },
        theta: { type: 'number', label: L('Краевой угол', 'Contact angle'), min: 0, max: 160, default: 20, unit: '°', digits: 0 },
        gravity: { type: 'number', label: L('Тяжесть', 'Gravity'), min: 0.3, max: 2.5, default: 1, unit: 'g', digits: 2 },
        empty: { type: 'action', label: L('Осушить', 'Empty') },
        gap: { type: 'number', label: L('Между кольцами', 'Ring gap'), min: 0.2, max: 2, default: 0.95, unit: 'R', digits: 2 },
        dip: { type: 'action', label: L('Окунуть', 'Dip in soap'), color: 0x3a8fd0 },
        thin: { type: 'number', label: L('Толщина', 'Thickness'), min: 0.2, max: 3, default: 1, digits: 2 },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.frameOf(k); this.addKit(k); this.liquid(); this.soap(); this.add(this.drops.mesh); this.screen = new Screen(0.5, 0.17, 950, 10); this.screen.mesh.position.set(0, 0.6, 0.297); this.screen.mesh.rotation.x = -0.12; this.add(this.screen.mesh); this.defer(() => { this.screen.dispose(); this.drops.dispose(); }); this.look(); for (let i = 0; i < BORE.length; i++) this.h[i] = this.goal(i); this.gap = this.num('gap') * RING; for (let i = 0; i < 400; i++) this.shrink(1 / 120);
  }
  private tubeX(i: number): number { return TX - 0.27 + i * 0.092 + i * i * 0.0035; }
  private frameOf(k: ModelKit): void {
    k.cabinet(1.46, TY, 0.56, [0, 0, 0], { body: 'walnutGloss', top: 'marbleBlack' }); screenCase(k, 0.5, 0.17, [0, 0.6, 0.295], [-0.12, 0, 0], { mat: 'brassDark', depth: 0.04 });
    // dish with a holder for the tubes and a scale behind
    const w = 0.66, d = 0.2, y = TY, x = TX; for (const s of [-1, 1]) { k.box('glass', w, 0.13, 0.006, [x, y + 0.075, s * d / 2], { bevel: 0.001 }); k.box('glass', 0.006, 0.13, d - 0.006, [x + s * (w / 2 - 0.003), y + 0.075, 0], { bevel: 0.001 }); } k.box('brass', w + 0.02, 0.012, d + 0.02, [x, y + 0.006, 0], { bevel: 0.003 });
    for (const s of [-1, 1]) { k.rod('brass', [x + s * 0.35, y, -0.04], [x + s * 0.35, y + 0.78, -0.04], 0.009, 16); k.sphere('brass', 0.015, [x + s * 0.35, y + 0.785, -0.04], 18); k.lathe('brass', [[0.03, y], [0.03, y + 0.008], [0.012, y + 0.018]], [x + s * 0.35, 0, -0.04], { seg: 24 }); } k.box('brass', 0.7, 0.018, 0.012, [x, y + 0.7, -0.04], { bevel: 0.003 }); k.box(this.ctx.lib.solid(0x77705f, 0.8), 0.66, 0.6, 0.005, [x, y + 0.41, -0.075], { bevel: 0.001 }); for (let i = 0; i <= 24; i++) k.box('black', i % 4 ? 0.63 : 0.65, i % 4 ? 0.0007 : 0.0016, 0.0008, [x, y + LEVEL + i * 0.024, -0.0722], { bevel: 0 });
    const wall = new THREE.MeshPhysicalNodeMaterial({ color: 0x24424a, roughness: 0.12, specularIntensity: 0.6, transparent: true, depthWrite: false }); wall.opacityNode = float(1).sub(abs(normalView.dot(positionViewDirection))).pow(1.6).mul(0.62).add(0.07); wall.name = 'tube-glass';
    for (let i = 0; i < BORE.length; i++) { const r = BORE[i] * ZOOM, a = this.tubeX(i), t = 0.0028 + r * 0.22; k.lathe(wall, [[r, 0], [r + t, 0], [r + t, TUBE], [r, TUBE]], [a, y + 0.055, 0], { seg: 32 }); k.torus('brass', r + t + 0.002, 0.003, [a, y + 0.7, 0], { seg: 24, sides: 8 }); k.rod('brass', [a, y + 0.7, -0.04], [a, y + 0.7, -r - t - 0.002], 0.003, 8); }
    // stand for the rings
    k.lathe('brass', [[0.1, y], [0.102, y + 0.008], [0.08, y + 0.02], [0.02, y + 0.03]], [FX, 0, -0.17], { seg: 48 }); k.rod('brass', [FX, y, -0.17], [FX, y + 0.72, -0.17], 0.009, 18); k.sphere('brass', 0.016, [FX, y + 0.725, -0.17], 20); k.torus('brass', RING, 0.0035, [FX, FY, 0], { seg: 72, sides: 10 }); k.rod('brass', [FX, FY, -RING], [FX, FY, -0.17], 0.004, 10); k.cyl('brass', 0.015, 0.03, [FX, FY, -0.17], { seg: 20 });
    k.lathe('glass', [[0.135, 0], [0.15, 0.03], [0.152, 0.055], [0.148, 0.055], [0.145, 0.032], [0.13, 0.006], [0, 0.006]], [FX, y, 0.02], { seg: 56 });
  }
  /** One material for dish and columns; the columns end in a spherical meniscus. */
  private liquid(): void {
    const m = new THREE.MeshPhysicalNodeMaterial({ specularIntensity: 0.3, transparent: true }); m.opacityNode = mix(float(0.9), float(1), this.metal); m.colorNode = this.tint; m.metalnessNode = this.metal; m.roughnessNode = this.rough; m.emissiveNode = vec3(this.tint).mul(this.metal.oneMinus()).mul(0.05).mul(GLOW); m.name = 'capillary-liquid'; const dish = new THREE.Mesh(new THREE.BoxGeometry(0.646, LEVEL - 0.014, 0.186), m); dish.position.set(TX, TY + 0.012 + (LEVEL - 0.014) / 2, 0); this.add(dish);
    for (let i = 0; i < BORE.length; i++) { const r = BORE[i] * ZOOM, g = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); g.translate(0, 0.5, 0); const n = m.clone() as THREE.MeshPhysicalNodeMaterial, o = new THREE.Mesh(g, m); o.scale.set(r * 0.985, 1, r * 0.985); o.position.set(this.tubeX(i), TY + 0.06, 0); this.cols.push(o); this.add(o); const p = positionLocal, rr = p.x.mul(p.x).add(p.z.mul(p.z)), top = new THREE.Mesh(new THREE.RingGeometry(0.0001, 1, 32, 8).rotateX(-Math.PI / 2), n); n.positionNode = vec3(p.x, this.bend.mul(rr.sub(0.5)), p.z); n.normalNode = TSL.transformNormalToView(normalize(vec3(p.x.mul(this.bend).mul(-2), 1, p.z.mul(this.bend).mul(-2)))); n.side = THREE.DoubleSide; top.scale.setScalar(r * 0.985); o.userData.top = top; top.position.set(this.tubeX(i), 0, 0); this.add(top); }
  }
  /** Film material: pale reflections tinted by interference, thicker towards the bottom. */
  private filmMaterial(flat: boolean): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), y = flat ? float(0.5) : uv().y, p = positionWorld, swirl = sin(p.x.mul(70).add(this.age.mul(0.5)).add(sin(p.y.mul(90).sub(this.age.mul(0.8))).mul(1.4))).mul(sin(p.z.mul(60).sub(this.age.mul(0.35)).add(p.y.mul(40)))).mul(60), c = abs(normalView.dot(positionViewDirection)).clamp(0.02, 1), d = mix(float(760), float(160), pow(y, 0.7)).mul(this.thick).add(swirl.mul(this.thick)).max(5), opd = d.mul(2.66).mul(c.mul(c).mul(0.43).add(0.57).sqrt()), irid = sin(vec3(Math.PI / 620, Math.PI / 545, Math.PI / 450).mul(opd)).pow(2), fres = pow(float(1).sub(c), 3).mul(0.85).add(0.06), n = normalize(normalWorld), v = normalize(positionWorld.sub(cameraPosition)), env = hallLight(reflect(v, select(n.dot(v).greaterThan(0), n.negate(), n)), 0.05); m.colorNode = Fn(() => { Discard(d.lessThan(4)); return env.mul(irid).mul(fres).mul(2.1).add(irid.mul(fres.add(0.05)).mul(0.16).mul(GLOW)); })(); m.fog = false; m.name = 'soap'; return m;
  }
  private soap(): void {
    const g = new THREE.BufferGeometry(), c = (NR + 1) * (NS + 1), uvs = new Float32Array(c * 2), idx: number[] = []; for (let j = 0; j <= NR; j++) for (let i = 0; i <= NS; i++) { const o = j * (NS + 1) + i; uvs[o * 2] = i / NS; uvs[o * 2 + 1] = j / NR; if (j < NR && i < NS) idx.push(o, o + 1, o + NS + 1, o + 1, o + NS + 2, o + NS + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setIndex(idx);
    this.film = new THREE.Mesh(g, this.filmMaterial(false)); this.film.position.set(FX, FY, 0); this.film.frustumCulled = false; this.film.renderOrder = 3; this.add(this.film); const flat = this.filmMaterial(true); for (let i = 0; i < 2; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(RING, 64).rotateX(-Math.PI / 2), flat); d.renderOrder = 3; this.discs.push(d); } this.discs[0].position.set(FX, FY, 0); this.add(this.discs[0]); this.top.add(this.discs[1]);
    const k = this.kit(); k.torus('brass', RING, 0.0035, [0, 0, 0], { seg: 72, sides: 10 }); k.rod('brass', [0, 0, -RING], [0, 0, -0.17], 0.004, 10); k.cyl('brass', 0.016, 0.034, [0, 0, -0.17], { seg: 20 }); k.sphere('enamelRed', 0.014, [RING + 0.012, 0, 0], 20); this.top.add(k.build('ring')); this.top.position.set(FX, FY + this.gap, 0); this.add(this.top);
    this.handle(this.top, 'y', RING * 1.15, L('тянуть кольцо вверх и вниз', 'pull the ring up and down'), (p) => { this.params.set('gap', THREE.MathUtils.clamp((p.y - FY) / RING, 0.2, 2)); this.ctx.consoles.markDirty(this); });
  }

  // ------------------------------------------------------------ physics
  private goal(i: number): number { const q = LIQUIDS[this.params.str('liquid') as Liquid]; return THREE.MathUtils.clamp(jurin(q.gamma, this.num('theta'), q.rho, 9.81 * this.num('gravity'), BORE[i]) * ZOOM, -DEEP + 0.05, TUBE - LEVEL + 0.05); }
  private look(): void { const l = LOOK[this.params.str('liquid') as Liquid]; (this.tint.value as THREE.Color).set(l.color); this.metal.value = l.metal; this.rough.value = l.rough; const a = (this.num('theta') * Math.PI) / 180; this.bend.value = Math.tan((Math.PI / 2 - a) / 2) * 0.92; this.thick.value = this.num('thin'); }
  protected onParam(key: string): void { if (key === 'liquid') { this.params.set('theta', LIQUIDS[this.params.str('liquid') as Liquid].theta); this.ctx.consoles.markDirty(this); } this.look(); }
  protected onAction(key: string): void { if (key === 'empty') { this.h.fill(0); this.v.fill(0); } else this.dip(); }
  private dip(): void { if (this.num('gap') > 1.25) { this.params.set('gap', 0.95); this.ctx.consoles.markDirty(this); } this.gap = this.num('gap') * RING; this.whole = true; this.r.fill(1); this.rv.fill(0); this.age.value = 0; this.min = 1; this.ctx.audio.blip(this.top.getWorldPosition(new THREE.Vector3()), { freq: 520, dur: 0.12, gain: 0.05, slide: 1.5 }); }
  protected onReset(): void { this.dip(); for (let i = 0; i < BORE.length; i++) this.h[i] = this.goal(i); }
  private shrink(dt: number): void {
    const want = this.num('gap') * RING; this.gap += THREE.MathUtils.clamp(want - this.gap, -0.35 * dt, 0.35 * dt); if (!this.whole) { if (this.gap < 0.26 * RING && (this.wait += dt) > 0.4) this.dip(); return; } this.wait = 0; const sub = 24; for (let k = 0; k < sub && this.whole; k++) { this.min = relaxFilm(this.r, this.rv, this.gap / RING, dt / sub, 5, 9); if (this.min < 0.07) this.snap(); }
  }
  /** The film works in units of the ring radius. */
  private snap(): void { this.whole = false; this.wait = 0; this.ctx.audio.blip(this.film.getWorldPosition(new THREE.Vector3()), { freq: 900, dur: 0.07, gain: 0.16, noise: true, slide: 0.4 }); this.bits.length = 0; for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, s = 0.15 + Math.random() * 0.5; this.bits.push(FX, FY + this.gap * 0.5, 0, Math.cos(a) * s, (Math.random() - 0.3) * 0.7, Math.sin(a) * s, 0.7 + Math.random() * 0.5); } }
  protected tick(dt: number, i: FrameInfo): void {
    if (i.distance > 12) return; for (let n = 0; n < BORE.length; n++) { const g = this.goal(n), w = 2.2 + n * 1.1, d = 1.5 - n * 0.16; this.v[n] += dt * (w * w * (g - this.h[n]) - 2 * d * w * this.v[n]); this.h[n] += dt * this.v[n]; } this.age.value += dt; this.shrink(Math.min(dt, 1 / 30)); for (let b = 0; b < this.bits.length; b += 7) { const B = this.bits; B[b + 4] -= 3 * dt; for (let a = 0; a < 3; a++) B[b + a] += B[b + 3 + a] * dt; B[b + 6] -= dt; }
  }
  protected frame(dt: number, i: FrameInfo): void {
    for (let n = 0; n < BORE.length; n++) { const top = TY + LEVEL + this.h[n], o = this.cols[n], r = BORE[n] * ZOOM; o.scale.y = Math.max(0.002, top - (TY + 0.06) + this.bend.value * r * 0.45); const t = o.userData.top as THREE.Mesh; t.position.y = top; }
    this.top.position.y = FY + this.gap; this.film.visible = this.whole; this.discs[0].visible = this.discs[1].visible = !this.whole;
    if (this.whole) { const g = this.film.geometry, P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array, dz = this.gap / NR; let o = 0; for (let j = 0; j <= NR; j++) { const r = (j === 0 || j === NR ? 1 : this.r[j]) * RING, s = ((this.r[Math.min(NR, j + 1)] - this.r[Math.max(0, j - 1)]) * RING) / (dz * (j === 0 || j === NR ? 1 : 2)), l = 1 / Math.hypot(1, s); for (let q = 0; q <= NS; q++) { const a = (q / NS) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a); P[o] = c * r; P[o + 1] = j * dz; P[o + 2] = e * r; N[o] = c * l; N[o + 1] = -s * l; N[o + 2] = e * l; o += 3; } } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
    let c = 0; const col = new THREE.Color(0xbfe2ff); for (let b = 0; b < this.bits.length; b += 7) if (this.bits[b + 6] > 0) { this.drops.set(c, this.bits[b], this.bits[b + 1], this.bits[b + 2], 0.0022); this.drops.color(c, col, Math.min(1, this.bits[b + 6])); c++; } this.drops.count = c; this.drops.flush();
    this.screen.draw(dt, (g, w, h) => {
      const q = LIQUIDS[this.params.str('liquid') as Liquid], a = this.num('gap'); g.textBaseline = 'middle'; g.font = `600 ${h * 0.12}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.7)'; g.textAlign = 'left'; g.fillText(tr(L('канал, мм', 'bore, mm')), w * 0.03, h * 0.2); g.fillText(tr(L('подъём, мм', 'climb, mm')), w * 0.03, h * 0.44); g.textAlign = 'center'; g.font = `600 ${h * 0.13}px ${FONTS.mono}`; for (let n = 0; n < BORE.length; n++) { const x = w * (0.36 + n * 0.115); g.fillStyle = INK.text; g.fillText(tr(num(BORE[n] * 2000, 1)), x, h * 0.2); g.fillStyle = INK.amber; g.fillText(tr(num(jurin(q.gamma, this.num('theta'), q.rho, 9.81 * this.num('gravity'), BORE[n]) * 1000, 0)), x, h * 0.44); }
      g.textAlign = 'left'; g.font = `600 ${h * 0.12}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(this.whole ? tr(L('плёнка: расстояние', 'film: distance')) : tr(L('плёнка лопнула', 'the film has snapped')), w * 0.03, h * 0.72); const x0 = w * 0.42, ww = w * 0.54; g.fillStyle = 'rgba(223,233,220,.14)'; g.fillRect(x0, h * 0.67, ww, h * 0.1); g.fillStyle = a > CRITICAL_GAP ? INK.amber : INK.teal; g.fillRect(x0, h * 0.67, (ww * a) / 2, h * 0.1); g.fillStyle = INK.text; g.fillRect(x0 + (ww * CRITICAL_GAP) / 2 - 1.5, h * 0.62, 3, h * 0.2); g.font = `500 ${h * 0.1}px ${FONTS.mono}`; g.textAlign = 'center'; g.fillText(tr(L('1,33 R', '1.33 R')), x0 + (ww * CRITICAL_GAP) / 2, h * 0.9);
    }, i.distance < 4.5);
  }
}
