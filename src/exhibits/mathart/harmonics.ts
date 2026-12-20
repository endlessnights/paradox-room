import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { harmonic, pitch } from '../../science/harmonics';
import { INK, Screen, screenCase } from '../../visual/screen';
import { Tones, write, type V3 } from './common';

const { attribute, uniform, varying, vec3, float, mix, abs, smoothstep, fwidth, normalize, transformNormalToView, positionLocal, cross, max } = TSL;
const R = 0.6, CY = 1.72, NU = 176, NV = 112, ROWS = 7, BOARD: V3 = [0, 0.94, 0.62], TILT = -0.72, DX = 0.079, DY = 0.074;

/** A ringing sphere and the whole family of its voices. */
export class Harmonics extends Experiment {
  private ball = new THREE.Group(); private geo!: THREE.BufferGeometry; private a!: THREE.BufferAttribute; private b!: THREE.BufferAttribute; private u = { a: uniform(0.2), b: uniform(0), lobes: uniform(0) }; private prev: [number, number] = [2, 0]; private peak: [number, number] = [1, 1]; private mark!: THREE.Mesh; private mark2!: THREE.Mesh; private ring = 0; private lobes = 0; private clock = 0; private screen!: Screen; private tones!: Tones; private board = new THREE.Group(); private dir: Float32Array = new Float32Array(0); private self = false;

  constructor() {
    super({
      id: 'harmonics', wing: 'mathart', title: L('Голоса шара', 'The voices of a sphere'), category: 'exact', size: { w: 1.6, d: 1.9, h: 2.5 }, console: { x: 1.22, z: 1.05, rot: -0.42 }, view: { x: -0.1, z: 2.25, look: 1.42 }, spot: 0.5,
      card: {
        summary: L('Струна звучит основным тоном и обертонами, и шар тоже. Каждый узор на нём один из его голосов. Теми же узорами описывают звон Солнца, неровности поля Земли, свет новорождённой Вселенной и облака электронов в атоме.', 'A string sounds with a fundamental and overtones, and so does a sphere. Each pattern on it is one of its voices. The same patterns describe the ringing of the Sun, the bumps of Earth’s gravity, the light of the newborn Universe and electron clouds in an atom.'),
        change: L('Нажмите на любую фигурку пирамиды: шар зазвучит этим голосом, а прежний останется вторым. Смешайте два голоса. Поверните шар рукой.', 'Press any figure of the pyramid: the sphere takes up that voice, and the previous one stays as the second. Mix two voices. Turn the sphere by hand.'),
        observe: L('Тёмные линии стоят на месте, когда голос один. Их всегда ровно l: часть идёт по меридианам, остальные по параллелям. Чем ниже ряд пирамиды, тем выше нота. У двух голосов вместе линии начинают бродить.', 'With a single voice the dark lines stand still. There are always exactly l of them: some run along meridians, the others along parallels. The lower the row of the pyramid, the higher the note. With two voices together the lines begin to wander.'),
        math: L('∇²Y = −l(l+1)·Y\nY = N·P_l^|m|(cos θ)·{cos mφ, sin |m|φ}\nl = 0, 1, 2, …   −l ≤ m ≤ l\nВ ряду l всего 2l + 1 голосов\nЧастота: ω ~ √(l(l+1))', '∇²Y = −l(l+1)·Y\nY = N·P_l^|m|(cos θ)·{cos mφ, sin |m|φ}\nl = 0, 1, 2, …   −l ≤ m ≤ l\nRow l holds 2l + 1 voices\nFrequency: ω ~ √(l(l+1))'),
        limits: L('Узоры точные. Частоты взяты как у тонкой натянутой плёнки на шаре, у капли или у Солнца они другие. Размах увеличен, колебание замедлено в сотни раз.', 'The patterns are exact. The frequencies are those of a thin stretched skin on a sphere; a droplet or the Sun has different ones. The motion is exaggerated and slowed down hundreds of times.'),
      },
      params: {
        l: { type: 'number', label: L('Линий всего, l', 'Lines, l'), min: 0, max: 12, default: 4, step: 1, digits: 0 },
        m: { type: 'number', label: L('Меридианы, m', 'Meridians, m'), min: -12, max: 12, default: 3, step: 1, digits: 0 },
        mix: { type: 'number', label: L('Второй голос', 'Second voice'), min: 0, max: 1, default: 0, digits: 2 },
        view: { type: 'enum', label: L('Вид', 'View'), default: 'skin', options: [{ value: 'skin', label: L('плёнка', 'skin') }, { value: 'lobes', label: L('лепестки', 'lobes') }] },
        amp: { type: 'number', label: L('Размах', 'Swing'), min: 0, max: 1, default: 0.55, digits: 2 },
        speed: { type: 'number', label: L('Темп', 'Tempo'), min: 0, max: 2, default: 0.8, digits: 2 },
        sound: { type: 'number', label: L('Звук', 'Sound'), min: 0, max: 1, default: 0.4, digits: 2 },
        tour: { type: 'bool', label: L('Сама играет', 'Plays itself'), default: true },
        hit: { type: 'action', label: L('Ударить', 'Strike') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.plinth(0.42, 0.86, [0, 0, -0.1], { body: 'marbleBlack', trim: 'brass', top: 'walnut' }); k.collider('cylinder', [0, 0.43, -0.1], [0.46, 0.86, 0]); k.lathe('brass', [[0.16, 0.86], [0.16, 0.872], [0.1, 0.884], [0.035, 0.9], [0.03, 0.93], [0.05, 0.95], [0.18, 0.985], [0.215, 1.005], [0.22, 1.02]], [0, 0, -0.1], { seg: 60 }); k.collider('cylinder', [0, CY, -0.1], [0.66, 1.3, 0]);
    // the family tree on a sloping desk
    const b = k.at(...BOARD, TILT), w = DX * (2 * ROWS + 1), h = DY * ROWS + 0.07; b.block('walnut', w + 0.06, 0.035, h + 0.05, [0, 0, -0.037], { r: [Math.PI / 2, 0, 0], bevel: 0.01 }); b.box('enamelBlack', w, h, 0.004, [0, 0, -0.002], { bevel: 0.001 }); for (const s of [-1, 1]) { b.box('brass', 0.004, h, 0.005, [s * w / 2, 0, 0], { bevel: 0 }); b.box('brass', w, 0.004, 0.005, [0, s * h / 2, 0], { bevel: 0 }); }
    for (const s of [-1, 1]) k.lathe('brass', [[0.07, 0], [0.07, 0.01], [0.03, 0.04], [0.016, 0.1], [0.016, 0.6], [0.024, 0.62], [0.016, 0.64], [0.014, 0.86]], [s * 0.4, 0, 0.64], { seg: 26 }); k.collider('box', [0, 0.5, 0.64], [w + 0.06, 1.0, 0.4]);
    for (let l = 0; l < ROWS; l++) b.label(`l = ${l}`, [-w / 2 + 0.06, this.cell(l, 0)[1], 0.0015], 0.02, { font: 'serif', italic: true, color: '#d9b56a' }); b.label('m', [w / 2 - 0.03, this.cell(6, 0)[1], 0.0015], 0.02, { font: 'serif', italic: true, color: '#d9b56a' });
    screenCase(k, 0.74, 0.13, [0, 0.6, 0.8], [-0.3, 0, 0], { mat: 'brassDark', depth: 0.02 }); for (const s of [-1, 1]) k.rod('brassDark', [s * 0.3, 0.6, 0.79], [s * 0.39, 0.6, 0.65], 0.007); this.addKit(k); this.screen = new Screen(0.74, 0.13, 1500, 12); this.screen.mesh.position.set(0, 0.6008, 0.8028); this.screen.mesh.rotation.x = -0.3; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    // the sphere
    const n = (NU + 1) * (NV + 1), pos = new Float32Array(n * 3), east = new Float32Array(n * 3), idx = new Uint32Array(NU * NV * 6); let q = 0; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const th = (j / NV) * Math.PI, ph = (i / NU) * Math.PI * 2, o = (j * (NU + 1) + i) * 3; pos[o] = Math.sin(th) * Math.cos(ph); pos[o + 1] = Math.cos(th); pos[o + 2] = -Math.sin(th) * Math.sin(ph); east[o] = -Math.sin(ph); east[o + 2] = -Math.cos(ph); } for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const c = j * (NU + 1) + i, d = c + NU + 1; idx.set([c, d, d + 1, c, d + 1, c + 1], q); q += 6; }
    const g = (this.geo = new THREE.BufferGeometry()); this.dir = pos; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('east', new THREE.BufferAttribute(east, 3)); g.setAttribute('ya', (this.a = new THREE.BufferAttribute(new Float32Array(n * 3), 3))); g.setAttribute('yb', (this.b = new THREE.BufferAttribute(new Float32Array(n * 3), 3))); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.ball.position.set(0, CY, -0.1); this.root.add(this.ball); const skin = new THREE.Mesh(g, this.skin()); skin.castShadow = skin.receiveShadow = true; skin.frustumCulled = false; this.ball.add(skin); this.turnable(this.ball, R, L('Повернуть шар', 'Turn the sphere'), (x) => { this.ball.rotation.y += x; }, { reach: 4 });
    // the small figures
    this.board.position.set(...BOARD); this.board.rotation.x = TILT; this.root.add(this.board); this.board.add(this.family()); const tg = new THREE.TorusGeometry(0.037, 0.0026, 10, 48); this.mark = new THREE.Mesh(tg, this.ctx.lib.glow(0xffb84a, 2.4)); this.mark2 = new THREE.Mesh(tg, this.ctx.lib.glow(0x3fb6c8, 1.6)); this.board.add(this.mark, this.mark2); this.defer(() => { tg.dispose(); g.dispose(); });
    for (let l = 0; l < ROWS; l++) for (let m = -l; m <= l; m++) { const o = new THREE.Object3D(), [x, y] = this.cell(l, m); o.position.set(x, y, 0.03); this.board.add(o); this.touch({ object: o, radius: 0.037, cursor: 'press', hint: L('Этот голос', 'This voice'), reach: 3, onPress: () => this.choose(l, m) }); }
    this.tones = new Tones(this.ctx, this.root, 4); this.defer(() => this.tones.mute()); this.fill(); this.ring = 0;
  }
  private cell(l: number, m: number): [number, number] { return [m * DX, DY * ((ROWS - 1) / 2 - l) + 0.005]; }
  /** All figures in one mesh: distance from the centre is |Y|, colour its sign. */
  private family(): THREE.Mesh {
    const nu = 30, nv = 20, pos: number[] = [], col: number[] = [], idx: number[] = [], G = new THREE.Color(0xc08a30), B = new THREE.Color(0x1b5f86), g = new THREE.BufferGeometry(); for (let l = 0; l < ROWS; l++) for (let m = -l; m <= l; m++) { const [cx, cy] = this.cell(l, m), base = pos.length / 3; let top = 0; const v: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const y = harmonic(l, m, (j / nv) * Math.PI, (i / nu) * Math.PI * 2)[0]; v.push(y); top = Math.max(top, Math.abs(y)); } let k = 0; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const th = (j / nv) * Math.PI, ph = (i / nu) * Math.PI * 2 + 0.5, y = v[k++] / top, r = 0.003 + 0.03 * Math.abs(y), X = Math.sin(th) * Math.cos(ph) * r, Y = Math.cos(th) * r, Z = -Math.sin(th) * Math.sin(ph) * r; pos.push(cx + X, cy + Y * 0.94 - Z * 0.34, 0.032 + Z * 0.94 + Y * 0.34); const c = y >= 0 ? G : B; col.push(c.r, c.g, c.b); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.35, side: THREE.DoubleSide }); m.colorNode = varying(attribute('tint', 'vec3')); const o = new THREE.Mesh(g, m); o.castShadow = true; this.defer(() => { g.dispose(); m.dispose(); }); return o;
  }
  private skin(): THREE.Material {
    const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.8, clearcoatRoughness: 0.1 }), er = positionLocal, ep = attribute('east', 'vec3'), et = cross(ep, er), A = attribute('ya', 'vec3'), B = attribute('yb', 'vec3'), y = A.mul(this.u.a).add(B.mul(this.u.b)).toVar(), still = A.x.mul(this.u.a).add(B.x.mul(this.u.b));
    const skinR = y.x.mul(0.2).add(1), lob = max(abs(y.x), 0.02), sg = y.x.greaterThan(0).select(float(1), float(-1)), r = mix(skinR, lob, this.u.lobes).toVar(), slope = mix(float(0.2), sg, this.u.lobes), nn = normalize(er.sub(et.mul(y.y.mul(slope).div(r))).sub(ep.mul(y.z.mul(slope).div(r))));
    m.positionNode = er.mul(r.mul(R)); m.normalNode = normalize(varying(transformNormalToView(nn))); const v = varying(still), plus = vec3(0.52, 0.27, 0.06), minus = vec3(0.012, 0.085, 0.17), pale = vec3(0.3, 0.26, 0.2), k = abs(v), base = mix(pale, v.greaterThan(0).select(plus, minus), smoothstep(0, 0.45, k)), px = fwidth(v).max(1e-5), line = smoothstep(px.mul(1.6).add(0.004), px.mul(0.6), k), band = smoothstep(0.75, 0.0, abs(k.mul(6).fract().sub(0.5)).div(px.mul(6).max(0.02))).mul(0.16).mul(smoothstep(0.1, 0.2, k));
    m.colorNode = mix(base.mul(float(1).sub(band)), vec3(0.006, 0.005, 0.004), line); m.metalnessNode = float(0.55).mul(float(1).sub(line)); m.roughnessNode = float(0.3); m.emissiveNode = base.mul(k.mul(k)).mul(0.16).mul(float(1).sub(line)).mul(GLOW); return m;
  }
  private put(at: THREE.BufferAttribute, l: number, m: number): number {
    const o = at.array as Float32Array; let top = 1e-9, k = 0; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const q = harmonic(l, m, (j / NV) * Math.PI, (i / NU) * Math.PI * 2); o[k++] = q[0]; o[k++] = q[1]; o[k++] = q[2]; top = Math.max(top, Math.abs(q[0])); } for (let i = 0; i < o.length; i++) o[i] /= top; at.needsUpdate = true; return top;
  }
  private lm(): [number, number] { const l = this.num('l'); return [l, THREE.MathUtils.clamp(this.num('m'), -l, l)]; }
  private fill(): void { const [l, m] = this.lm(); this.peak = [this.put(this.a, l, m), this.put(this.b, ...this.prev)]; this.ring = 1; this.clock = 0; const mk = (o: THREE.Mesh, a: number, b: number) => { const [x, y] = this.cell(a, b); o.position.set(x, y, 0.006); o.visible = a < ROWS; }; mk(this.mark, l, m); mk(this.mark2, ...this.prev); }
  private choose(l: number, m: number): void { const old = this.lm(); if (old[0] !== l || old[1] !== m) this.prev = old; this.self = true; this.params.set('l', l); this.params.set('m', m); this.self = false; this.rest = 14; this.fill(); }
  private rest = 6;
  protected onParam(key: string, _v: ParamValue): void { if (this.self) return; if (key === 'l' || key === 'm') { const l = this.num('l'); if (Math.abs(this.num('m')) > l) { this.self = true; this.params.set('m', Math.sign(this.num('m')) * l); this.self = false; } this.fill(); } if (key !== 'tour') this.rest = 14; }
  protected onAction(): void { this.ring = 1; this.clock = 0; }
  protected onReset(): void { this.prev = [2, 0]; this.ball.rotation.y = 0; this.rest = 6; this.fill(); }
  protected getState(): unknown { return { p: this.prev }; }
  protected setState(s: any): void { if (Array.isArray(s?.p) && s.p.length === 2 && s.p.every(Number.isInteger) && s.p[0] >= 0 && s.p[0] <= 12 && Math.abs(s.p[1]) <= s.p[0]) { this.prev = s.p; this.fill(); } }
  protected tick(dt: number): void {
    this.clock += dt * this.num('speed'); this.ring *= Math.exp(-dt * 0.22); this.ball.rotation.y += dt * 0.1; if (!this.params.bool('tour')) return; this.rest -= dt; if (this.rest > 0) return; this.rest = 7; const S: [number, number][] = [[4, 3], [2, 0], [3, 2], [5, 0], [5, 5], [6, 3], [3, -1], [6, 4], [4, 0], [5, 2], [6, 6], [1, 0]], [l, m] = this.lm(), i = S.findIndex((q) => q[0] === l && q[1] === m), n = S[(i + 1) % S.length]; this.choose(...n); this.rest = 7;
  }
  protected frame(dt: number, info: FrameInfo): void {
    const [l] = this.lm(), x = this.num('mix'), amp = this.num('amp'), w = (q: number) => Math.max(0.9, pitch(q)) * 1.15 * Math.PI, lob = this.params.str('view') === 'lobes'; this.lobes += ((lob ? 1 : 0) - this.lobes) * Math.min(1, dt * 4); this.u.lobes.value = this.lobes; const still = THREE.MathUtils.lerp(amp, 1, this.lobes); this.u.a.value = (1 - x) * still * Math.cos(w(l) * this.clock * 0.35); this.u.b.value = x * still * Math.cos(w(this.prev[0]) * this.clock * 0.35); if (this.lobes > 0.5 && x === 0) this.u.a.value = 0.72 + 0.28 * Math.cos(w(l) * this.clock * 0.35); this.mark2.visible = x > 0.01 && this.prev[0] < ROWS;
    const near = THREE.MathUtils.clamp(1.6 - info.distance / 3.4, 0, 1), f = (q: number) => 130 * Math.max(1, pitch(q)); this.tones.play(!this.paused && info.tier === 'active' && this.ring > 0.02 ? this.num('sound') * near * 0.14 : 0, [{ f: f(l), a: (1 - x) * this.ring }, { f: f(l) * 2.01, a: (1 - x) * this.ring ** 3 * 0.25 }, { f: f(this.prev[0]), a: x * this.ring }, { f: f(this.prev[0]) * 2.01, a: x * this.ring ** 3 * 0.25 }]);
    this.screen.draw(dt, (g, W, H) => {
      const [a, m] = this.lm(), k = Math.abs(m); write(g, 'Y', W * 0.03, H * 0.5, H * 0.62, INK.amber, { font: 'serif', weight: 700 }); write(g, String(m).replace('-', '−'), W * 0.105, H * 0.28, H * 0.26, INK.amber, { font: 'serif' }); write(g, String(a), W * 0.105, H * 0.72, H * 0.26, INK.amber, { font: 'serif' });
      const c = (n: string, s: string, X: number) => { write(g, n, X, H * 0.4, H * 0.42, INK.white, { align: 'center', weight: 700 }); write(g, s, X, H * 0.8, H * 0.18, INK.text, { align: 'center' }); }; c(String(k), t(L('меридианы', 'meridians')), W * 0.28, ); c(String(a - k), t(L('параллели', 'parallels')), W * 0.48); c(String(2 * a + 1), t(L('голосов в ряду', 'voices in the row')), W * 0.69); c(`${Math.sqrt((a * (a + 1)) / 2).toFixed(2)}`, t(L('частота', 'frequency')), W * 0.89);
    }, info.distance < 5);
  }
}
