import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo, L10n, ParamValue } from '../../core/types';
import { SpotExhibit } from './common';

const { uniform, vec2, vec3, float, abs, length, max, min, floor, fract, smoothstep, mix, select, atan, sin, cos, fwidth, exp, uv } = TSL;
const TAU = Math.PI * 2, S = 0.82, YC = 1.66, STEP = 0.98, TILE = 0.142;
type Key = 'snakes' | 'lilac' | 'munker' | 'checker' | 'spiral' | 'cafe' | 'square';
const KEYS: Key[] = ['snakes', 'lilac', 'munker', 'checker', 'spiral', 'cafe', 'square'];
const NAMES: Record<Key, L10n> = { snakes: L('Змеи', 'Snakes'), lilac: L('Сирень', 'Lilac'), munker: L('Цвет', 'Colour'), checker: L('Тень', 'Shadow'), spiral: L('Спираль', 'Spiral'), cafe: L('Кафе', 'Café wall'), square: L('Квадрат', 'Square') };
const PLATES: Record<Key, L10n> = { snakes: L('картина стоит на месте', 'the picture stands still'), lilac: L('смотрите на крестик', 'look at the cross'), munker: L('все круги одного цвета', 'all discs have one colour'), checker: L('A и B одинаково серые', 'A and B are the same grey'), spiral: L('смотрите в центр 20 секунд', 'watch the centre for 20 seconds'), cafe: L('все швы параллельны', 'all joints are parallel'), square: L('квадрат не меняется', 'the square never changes') };
const rgb = (h: number): N => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };
const step = (edge: N | number, x: N, w: N): N => smoothstep(float(edge).sub(w), float(edge).add(w), x);
const aa = (x: N): N => fwidth(x).mul(0.75).clamp(1e-4, 0.49);

/** A wall of small deceptions. Under every picture sits a slider that shows the truth. */
export class MotionColour extends SpotExhibit {
  private truth = KEYS.map(() => uniform(0)); private want = KEYS.map(() => 0); private amount = KEYS.map(() => uniform(0.5)); private dose = KEYS.map(() => 0.5); private phase = KEYS.map(() => uniform(0)); private knobs: THREE.Group[] = []; private strip!: THREE.Mesh; private chip!: THREE.Mesh; private rest = new THREE.Vector3(0.213, 0.006, 0.284); private clock = 0; private busy = false;
  constructor() {
    super({
      id: 'motion-colour', wing: 'illusions', title: L('Стена обманутых глаз', 'The wall of deceived eyes'), category: 'exact', size: { w: 6.9, d: 0.9, h: 2.4 }, view: { x: 0, z: 3.2, look: 1.6 }, console: { x: 0, z: 1.15, rot: 0 }, spot: 0.35,
      card: {
        summary: L('Семь картин, которые лгут о движении, цвете и прямых линиях. Под каждой есть ползунок правды.', 'Seven pictures that lie about motion, colour and straight lines. Each has a slider of truth below it.'),
        change: L('Потяните ползунок под картиной или выберите её на пульте. «Доза» усиливает или ослабляет обман: частоту полос, сдвиг кирпичей, скорость.', 'Drag the slider below a picture or choose it on the console. “Dose” strengthens or weakens the deception: stripe frequency, brick offset, speed.'),
        observe: L('Обман не исчезает, даже когда вы знаете правду. На доске с тенью перетащите серую фишку с клетки A на клетку B: она сольётся с обеими.', 'The deception does not vanish even when you know the truth. On the shadow board drag the grey chip from square A to square B: it blends into both.'),
        math: L('Тень: тёмная клетка × свет =\nсветлая клетка × тень\n0,30 · 1 = 1 · 0,30\nГлаз оценивает не яркость,\nа краску под предполагаемым светом', 'Shadow: dark tile × light =\nlight tile × shadow\n0.30 · 1 = 1 · 0.30\nThe eye estimates not the brightness\nbut the paint under the assumed light'),
        limits: L('Сила обмана у людей разная, «змей» не видят примерно 5 % зрителей. Если вас беспокоят мелькание и вращение, включите «Спокойно»: всё движение станет очень медленным.', 'People differ in how strongly they are deceived; about 5 % never see the snakes move. If flicker or rotation troubles you, switch on “Calm”: all motion becomes very slow.'),
      },
      params: {
        panel: { type: 'enum', label: L('Картина', 'Picture'), default: 'checker', options: KEYS.map((value) => ({ value, label: NAMES[value] })) },
        truth: { type: 'number', label: L('Правда', 'Truth'), min: 0, max: 1, default: 0, digits: 2 },
        dose: { type: 'number', label: L('Доза', 'Dose'), min: 0, max: 1, default: 0.5, digits: 2 },
        motion: { type: 'bool', label: L('Движение', 'Motion'), default: true },
        calm: { type: 'bool', label: L('Спокойно', 'Calm'), default: false },
      },
    });
  }
  // ---- pictures; p runs over -1..1, T is the truth, A the dose, F the phase
  private snakes(p: N, T: N, A: N): N {
    const cell = (c: N, R: number) => { const q = p.sub(c), r = length(q).div(R), lr = TSL.log(r.max(0.02)).div(Math.log(0.79)), ring = floor(lr), n = floor(mix(float(18), float(40), A)), s = atan(q.y, q.x).div(TAU).mul(n).add(ring.mul(0.5)), u0 = fract(s), still = step(r, T.mul(1.05), float(0.004)), u = mix(u0, abs(u0.mul(2).sub(1)), step(0.5, still, float(0.01))), w = fwidth(s).mul(0.6).clamp(1e-4, 0.2);
      const col = mix(mix(mix(mix(rgb(0x0a0a0c), rgb(0x2848b0), step(0.16, u, w)), rgb(0xfdfcf4), step(0.5, u, w)), rgb(0xd9c02c), step(0.66, u, w)), rgb(0x0a0a0c), step(0.995, u, w)); return { col: select(lr.greaterThan(9), rgb(0x0a0a0c), col), in: step(r, float(1), aa(r)) }; };
    let c: N = mix(rgb(0xd9c02c), rgb(0xe3cf4e), p.y.mul(0.5).add(0.5)); for (const [x, y, R] of [[-0.5, 0.5, 0.485], [0.5, 0.5, 0.485], [-0.5, -0.5, 0.485], [0.5, -0.5, 0.485]]) { const d = cell(vec2(x, y), R); c = mix(c, d.col, d.in); } return c;
  }
  private lilac(p: N, T: N, F: N): N {
    const bg = rgb(0xb9b9bb), a = atan(p.x, p.y).div(TAU).mul(12), i = floor(a.add(0.5)), g = i.div(12).mul(TAU), q = p.sub(vec2(sin(g), cos(g)).mul(0.66)), d = length(q), gap = TSL.mod(floor(F), 12), here = abs(TSL.mod(i.add(12), 12).sub(gap)).lessThan(0.5), blob = exp(d.mul(d).mul(-75)), cross = max(step(max(abs(p.x).mul(0.14), abs(p.y)), float(0.006), float(0.002)), step(max(abs(p.y).mul(0.14), abs(p.x)), float(0.006), float(0.002)));
    const ring = step(abs(d.sub(0.15)), float(0.006), aa(d)).mul(T).mul(select(here, 1, 0)); return mix(mix(mix(bg, rgb(0xe07fd8), select(here, float(0), blob.mul(0.95))), rgb(0x111111), cross), rgb(0x111111), ring);
  }
  private munker(p: N, T: N, A: N): N {
    const s = p.y.mul(mix(float(6), float(16), A)), f = fract(s), w = aa(s), odd = step(0.5, f, w).mul(step(1, f, w).oneMinus()).add(step(f, float(0), w)).clamp(0, 1), blue = rgb(0x1d3fd0), yellow = rgb(0xf4e13a), bars = mix(blue, yellow, odd), disc = rgb(0xd0543e); let c: N = bars;
    for (const [x, y, k] of [[-0.48, 0.48, 0], [0.48, 0.48, 1], [-0.48, -0.48, 1], [0.48, -0.48, 0]]) { const r = length(p.sub(vec2(x, y))), inside = step(r, float(0.36), aa(r)), shown = k ? odd : odd.oneMinus(); c = mix(c, disc, inside.mul(max(shown, T))); } return c;
  }
  private spiral(p: N, T: N, F: N): N {
    const r = length(p), s = atan(p.y, p.x).div(TAU).mul(4).add(TSL.log(r.max(0.01)).mul(1.5)).add(F), w = fwidth(fract(s.add(0.25).div(1)).sub(0.5).abs()).clamp(0.002, 0.2), v = step(0.25, abs(fract(s).sub(0.5)), w.mul(0.9)), disc = step(r, float(0.97), aa(r)), g = min(abs(fract(r.mul(4)).sub(0.5)).div(4), min(abs(p.x), abs(p.y)));
    return mix(mix(rgb(0x2a2622), mix(rgb(0x14161c), rgb(0xf2ead8), mix(float(0.5), v, smoothstep(0.015, 0.05, r))), disc), rgb(0xc0281c), step(g, float(0.005), fwidth(p.x)).mul(T).mul(disc)).add(rgb(0xc0281c).mul(step(r, float(0.018), aa(r))));
  }
  private cafe(p: N, T: N, A: N): N {
    const rows = 9, y = p.y.mul(0.5).add(0.5).mul(rows), j = floor(y), fy = fract(y), shift = abs(TSL.mod(j, 4).sub(2)).mul(mix(float(0), float(0.28), A)), x = p.x.mul(3.6).add(shift), w = aa(x), fx = fract(x), b = abs(fx.sub(0.5)), tile = mix(rgb(0x101216), rgb(0xf3efe4), step(0.25, b, w)), line = step(min(fy, fy.oneMinus()), float(0.045), aa(y)), c = mix(tile, rgb(0x8d8d8d), line);
    const mark = step(min(fy, fy.oneMinus()), float(0.025), aa(y)).mul(step(p.x.mul(0.5).add(0.5), T.mul(1.02), float(0.002))); return mix(c, rgb(0xe02a1c), mark);
  }
  private square(p: N, T: N, F: N): N {
    const q = vec2(p.x.mul(cos(F)).sub(p.y.mul(sin(F))), p.x.mul(sin(F)).add(p.y.mul(cos(F)))), e = max(abs(q.x), abs(q.y)), sq = step(e, float(0.56), aa(e)), o = min(abs(p.x), abs(p.y)), occ = step(0.11, o, aa(o)).mul(step(max(abs(p.x), abs(p.y)), float(0.88), aa(p.x).add(aa(p.y))));
    const r = length(p); return mix(mix(rgb(0xe9e2d0), rgb(0x1d4f86), sq), rgb(0xd08a2c), occ.mul(mix(float(1), float(0.16), T))).mul(step(r, float(0.016), aa(r)).oneMinus());
  }
  protected build(): void {
    const k = this.kit(); this.markSpot(k); const full = 6.86;
    k.block('marbleBlack', full, 0.12, 0.34, [0, 0, 0.02], { bevel: 0.01 }); for (let i = 0; i < 7; i++) { const x = (i - 3) * STEP; k.block('walnutGloss', STEP - 0.012, 0.8, 0.28, [x, 0.12, 0], { bevel: 0.008 }); k.box('walnut', STEP - 0.2, 0.56, 0.014, [x, 0.52, 0.142], { bevel: 0.006 }); } k.block('walnutGloss', full + 0.04, 0.045, 0.4, [0, 0.92, 0.03], { bevel: 0.012 }); k.box('brass', full + 0.02, 0.008, 0.012, [0, 0.915, 0.222], { bevel: 0.002 });
    k.box('walnut', full, 1.36, 0.05, [0, 1.64, -0.1], { bevel: 0.006 }); k.box('walnutGloss', full + 0.08, 0.09, 0.16, [0, 2.36, -0.06], { bevel: 0.018 }); k.box('brass', full + 0.02, 0.01, 0.014, [0, 2.31, 0.0], { bevel: 0.002 });
    KEYS.forEach((key, i) => {
      const x = (i - 3) * STEP, zf = -0.055; k.label(NAMES[key], [x, 1.165, zf - 0.0186], 0.05, { font: 'serif', weight: 700 }); k.label(PLATES[key], [x, 1.105, zf - 0.0186], 0.028, { font: 'serif', italic: true });
      k.box('brass', 0.52, 0.012, 0.012, [x, 1.02, zf - 0.012], { bevel: 0.003 }); for (const s of [-1, 1]) k.sphere('brass', 0.012, [x + s * 0.26, 1.02, zf - 0.012], 14);
      const g = new THREE.Group(), q = this.kit(); q.lathe('ivory', [[0.026, 0], [0.028, 0.008], [0.026, 0.024], [0.014, 0.028], [0, 0.028]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28 }); q.box('enamelRed', 0.003, 0.04, 0.004, [0, 0, 0.0285], { bevel: 0.001 }); g.add(q.build('slider')); g.position.set(x - 0.24, 1.02, zf - 0.004); this.add(g); this.knobs.push(g);
      this.handle(g, 'x', 0.05, L('правда', 'truth'), (p) => { this.pick(key); this.params.set('truth', Math.min(1, Math.max(0, (p.x - x + 0.24) / 0.48))); });
      if (key === 'checker') return; const yc = YC + 0.06, f = S / 2 + 0.028; for (const s of [-1, 1]) { k.box('walnutGloss', 0.05, S + 0.1, 0.05, [x + s * f, yc, zf], { bevel: 0.012, grain: 'y' }); k.box('walnutGloss', S + 0.1, 0.05, 0.05, [x, yc + s * f, zf], { bevel: 0.012, grain: 'x' }); k.box('brass', 0.006, S, 0.008, [x + s * (S / 2 + 0.001), yc, zf + 0.012], { bevel: 0.001 }); k.box('brass', S, 0.006, 0.008, [x, yc + s * (S / 2 + 0.001), zf + 0.012], { bevel: 0.001 }); }
      const p = uv().mul(2).sub(1), T = this.truth[i], A = this.amount[i], F = this.phase[i], m = new THREE.MeshBasicNodeMaterial(); m.colorNode = (key === 'snakes' ? this.snakes(p, T, A) : key === 'lilac' ? this.lilac(p, T, F) : key === 'munker' ? this.munker(p, T, A) : key === 'spiral' ? this.spiral(p, T, F) : key === 'cafe' ? this.cafe(p, T, A) : this.square(p, T, F)).mul(GLOW).mul(0.72);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(S, S), m); pic.position.set(x, yc, zf); pic.name = `picture-${key}`; this.add(pic);
    });
    // ---- the shadow on the chequered board, in the middle
    const board = new THREE.Group(); board.position.set(0, 1.6, 0.14); board.rotation.x = 0.86; this.add(board); for (const s of [-1, 1]) { k.box('walnutGloss', 0.05, S + 0.24, 0.07, [s * (S / 2 + 0.028), YC + 0.1, -0.045], { bevel: 0.012, grain: 'y' }); } k.box('walnutGloss', S + 0.1, 0.05, 0.07, [0, YC + 0.06 + S / 2 + 0.12, -0.045], { bevel: 0.012 }); k.box('velvet', S, S + 0.2, 0.01, [0, YC + 0.07, -0.072], { bevel: 0 });
    const b = this.kit(), w = TILE * 5; b.box('walnutGloss', w + 0.07, 0.035, w + 0.07, [0, -0.0195, 0], { bevel: 0.01 }); b.box('brass', w + 0.014, 0.004, w + 0.014, [0, -0.0015, 0], { bevel: 0.001 }); board.add(b.build('board')); for (const s of [-0.2, 0.2]) k.rod('brassDark', [s, 1.56, 0.12], [s, 1.5, -0.075], 0.012, 12); k.collider('box', [0, 0.6, 0.02], [full, 1.2, 0.38]); this.addKit(k);
    const cx = 0.2, cz = -0.19, p = TSL.positionLocal.xz, ij = floor(p.div(TILE).add(2.5)), light = abs(TSL.mod(ij.x.add(ij.y), 2)).lessThan(0.5), v = p.sub(vec2(cx, cz)), dir = vec2(-0.8, 0.6), along = TSL.dot(v, dir), side = length(v.sub(dir.mul(along.clamp(0, 0.38)))), shade = smoothstep(0.15, 0.112, side), dark = 0.3;
    const tone = (a: N) => a.mul(rgb(0xd9d6cf)).mul(GLOW).mul(0.85), bm = new THREE.MeshBasicNodeMaterial(); bm.colorNode = tone(select(light, float(1), float(dark)).mul(mix(float(1), float(dark), shade))); const top = new THREE.PlaneGeometry(w, w); top.rotateX(-Math.PI / 2); const tm = new THREE.Mesh(top, bm); tm.position.y = 0.0012; board.add(tm);
    const gm = new THREE.MeshBasicNodeMaterial(), n = TSL.normalLocal; gm.colorNode = rgb(0x2f8f55).mul(TSL.dot(n, vec3(0.62, 0.55, -0.45).normalize()).mul(0.5).add(0.5).pow(1.5).mul(1.15).add(0.16)).mul(GLOW); const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 64), gm); cyl.position.set(cx, 0.112, cz); cyl.name = 'cylinder'; board.add(cyl);
    const flat = new THREE.MeshBasicNodeMaterial(); flat.colorNode = tone(float(0.3)); flat.name = 'equal-grey'; const A0 = new THREE.Vector2(-2 * TILE, -TILE), B0 = new THREE.Vector2(0, 0), l = A0.distanceTo(B0); const bar = new THREE.BoxGeometry(l, 0.002, 0.05); this.strip = new THREE.Mesh(bar, flat); this.strip.rotation.y = -Math.atan2(B0.y - A0.y, B0.x - A0.x); this.strip.position.set((A0.x + B0.x) / 2, 0.004, (A0.y + B0.y) / 2); board.add(this.strip);
    this.chip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 40), flat); this.chip.position.copy(this.rest); board.add(this.chip); this.handle(this.chip, 'xz', 0.05, L('передвинуть фишку', 'move the chip'), (q) => { const h = w / 2 - 0.03; this.chip.position.set(Math.min(h, Math.max(-h, q.x)), this.rest.y, Math.min(h, Math.max(-h, q.z))); }, { reach: 4 });
    this.glow(0xffd9ae, 3.2, 4, [-1.9, 2.15, 1.1]); this.glow(0xffd9ae, 3.2, 4, [1.9, 2.15, 1.1]);
    const lb = this.kit(), y = 0.0035, pen = (o: THREE.Vector2, q: [number, number][]) => lb.tube('black', q.map(([u, v]): [number, number, number] => [o.x + 0.048 + u * 0.034, y, o.y + 0.05 - v * 0.034]), 0.0022, { sides: 8 }); pen(A0, [[-0.4, 0], [0, 1], [0.4, 0]]); pen(A0, [[-0.25, 0.35], [0.25, 0.35]]);
    pen(B0, [[-0.3, 0], [-0.3, 1]]); pen(B0, [[-0.3, 1], [0.1, 1], [0.25, 0.88], [0.25, 0.67], [0.1, 0.54], [-0.3, 0.54]]); pen(B0, [[-0.3, 0], [0.15, 0], [0.32, 0.14], [0.32, 0.4], [0.15, 0.54]]); board.add(lb.build('letters'));
  }
  private get index(): number { return KEYS.indexOf(this.params.str('panel') as Key); }
  private pick(key: Key): void { if (this.params.str('panel') !== key) this.params.set('panel', key); }
  protected onParam(k: string, v: ParamValue): void {
    if (this.busy) return; const i = this.index; if (k === 'truth') this.want[i] = v as number; if (k === 'dose') this.dose[i] = v as number;
    if (k === 'panel') { this.busy = true; this.params.set('truth', this.want[i]); this.params.set('dose', this.dose[i]); this.busy = false; }
  }
  protected onReset(): void { this.want.fill(0); this.dose.fill(0.5); this.clock = 0; this.chip.position.copy(this.rest); this.phase.forEach((p) => (p.value = 0)); }
  protected getState(): unknown { return { w: this.want.map((v) => +v.toFixed(2)), d: this.dose.map((v) => +v.toFixed(2)), c: [+this.chip.position.x.toFixed(3), +this.chip.position.z.toFixed(3)] }; }
  protected setState(s: any): void { if (Array.isArray(s?.w)) s.w.forEach((v: number, i: number) => (this.want[i] = v)); if (Array.isArray(s?.d)) s.d.forEach((v: number, i: number) => (this.dose[i] = v)); if (Array.isArray(s?.c)) { this.chip.position.x = s.c[0]; this.chip.position.z = s.c[1]; } }
  protected tick(dt: number): void {
    if (!this.params.bool('motion')) return; const calm = this.params.bool('calm') ? 0.22 : 1; this.clock += dt;
    // one lilac spot pauses at a time; every single spot changes less than once a second
    this.phase[1].value += dt * (3 + 8 * this.dose[1]) * calm * (1 - 0.85 * this.want[1]);
    const run = this.clock % 30 < 22 ? 1 : 0; this.phase[4].value += dt * run * (0.35 + 1.1 * this.dose[4]) * calm; this.phase[6].value += dt * (0.25 + 1.1 * this.dose[6]) * calm;
  }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-9 * dt); KEYS.forEach((_, i) => { const t = this.truth[i], a = this.amount[i]; t.value += (this.want[i] - t.value) * k; a.value += (this.dose[i] - a.value) * k; this.knobs[i].position.x = (i - 3) * STEP - 0.24 + (t.value as number) * 0.48; });
    const t = this.truth[3].value as number; this.strip.visible = t > 0.01; this.strip.scale.x = Math.max(0.01, t); this.strip.position.x = -2 * TILE + TILE * t; this.strip.position.z = -TILE + (TILE / 2) * t;
  }
}
