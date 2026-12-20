import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Rods } from '../../visual/lines';
import { pull, type P3 } from '../../science/perspective';
import { EYE, SpotExhibit, Warped } from './common';
import { doll, type Doll } from './figurine';

const { attribute, vec3, float, floor, fract, abs, mix, smoothstep, dot, length, max, min, exp, step, select } = TSL;
const EX = 0.34, ZE = 2.45, HW = 1.7, YF = EYE - 1.35, YC = EYE + 0.85, ZF = ZE - 1.7, ZB = ZE - 4.1, TALL = 0.74;
/** Reciprocal slide factor 1/k = C + G (x - ex): honest room and Ames room. */
const HONEST = { c: 1 / 0.72, g: 0 }, AMES = { c: 1.463, g: 0.2347 };

/** The distorted room: one eye sees a plain box, two equal figures see it differently. */
export class AmesRoom extends SpotExhibit {
  private warps: Warped[] = []; private m = 1; private built = NaN; private legs!: Rods; private figs: Doll[] = []; private rulers: THREE.Object3D[] = []; private s = 0; private goal = 0; private phase = 0; private wait = 3; private amp = 0;
  constructor() {
    super({
      id: 'ames-room', wing: 'illusions', title: L('Комната Эймса', 'The Ames room'), category: 'exact', size: { w: 3.2, d: 3.3, h: 2.8 }, view: { x: EX, z: ZE, look: 1.5 }, console: { x: 2.1, z: 2.1, rot: -0.35 }, spot: 0.4,
      card: {
        summary: L('Два одинаковых господина меняются углами, и один вырастает почти вдвое. На самом деле комната кривая: левый угол гораздо дальше правого.', 'Two identical gentlemen change corners and one of them grows to almost twice the size. In truth the room is crooked: its left corner is much farther away than the right one.'),
        change: L('Ручка «Форма» превращает честную коробку в кривую комнату прямо у вас на глазах. Через глазок вы этого не заметите: изменится только рост фигур.', 'The knob “Shape” turns an honest box into the crooked room before your eyes. Through the eyepiece you will not notice: only the size of the figures changes.'),
        observe: L('Обойдите комнату: пол наклонён, окна разной величины, задняя стена уходит наискось. Мозг предпочитает верить в прямые углы, а не в постоянный рост людей.', 'Walk round the room: the floor slopes, the windows differ in size, the back wall runs askew. The brain would rather believe in right angles than in people of constant height.'),
        math: L('P\' = E + (P − E) / (c + g·(x − xE))\nКаждая точка скользит по своему лучу.\nПлоскости остаются плоскостями,\nпрямые прямыми, картинка прежней.\nРост на картинке: h / расстояние', 'P\' = E + (P − E) / (c + g·(x − xE))\nEvery point slides along its own ray.\nPlanes stay planes, lines stay lines,\nand the picture stays the same.\nSize in the picture: h / distance'),
        limits: L('Работает для одного глаза у глазка. Освещение внутри нарисовано, как на театральной декорации: иначе тени выдали бы наклон стен.', 'Works for one eye at the eyepiece. The light inside is painted, as on a stage set, otherwise the shading would give the slanted walls away.'),
      },
      params: {
        shape: { type: 'number', label: L('Форма', 'Shape'), min: 0, max: 1, default: 1, digits: 2 },
        swap: { type: 'action', label: L('Поменять', 'Swap'), color: 0xb3261c },
        auto: { type: 'bool', label: L('Сами ходят', 'Keep walking'), default: true },
        rods: { type: 'bool', label: L('Рейки', 'Yardsticks'), default: false },
        pace: { type: 'number', label: L('Шаг', 'Pace'), min: 0.2, max: 2, default: 0.8, digits: 1 },
      },
    });
  }
  /** Painted light of the ideal box, so that the picture never changes. */
  private light(albedo: N): N {
    const p = attribute('ip', 'vec3'), n = attribute('iq', 'vec3'), l = vec3(EX, YC - 0.45, (ZF + ZB) / 2 + 0.1).sub(p), r = length(l), dif = dot(n, l.div(r)).max(0).div(r.mul(r).mul(0.42).add(0.45)), e = (d: N) => float(1).sub(exp(abs(d).mul(-7)).mul(0.3));
    const ao = e(p.y.sub(YF)).mul(e(p.y.sub(YC))).mul(e(p.x.sub(EX - HW))).mul(e(p.x.sub(EX + HW))).mul(e(p.z.sub(ZB)));
    return albedo.mul(vec3(1.0, 0.86, 0.64).mul(dif).mul(1.5).add(vec3(0.5, 0.56, 0.7).mul(0.62)).mul(ao).mul(1.12)).mul(GLOW);
  }
  private paint(name: string, colour: (p: N) => N): THREE.MeshBasicNodeMaterial { const m = new THREE.MeshBasicNodeMaterial(); m.name = `ames-${name}`; m.colorNode = this.light(colour(attribute('ip', 'vec3'))); return m; }
  protected build(): void {
    const c3 = (h: number) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); }, flat = (n: string, h: number) => this.paint(n, () => c3(h));
    const tiles = this.paint('tiles', (p) => { const u = p.x.sub(EX - HW).div(HW / 4), v = p.z.sub(ZB).div(0.4), odd = fract(floor(u).add(floor(v)).mul(0.5)).greaterThan(0.25), j = max(step(0.485, abs(fract(u).sub(0.5))), step(0.485, abs(fract(v).sub(0.5)))), q = fract(TSL.sin(floor(u).mul(12.9).add(floor(v).mul(78.2))).mul(437.5)).mul(0.2).add(0.9); return mix(select(odd, c3(0xd9ccb0), c3(0x22252b)).mul(q), c3(0x0c0c0e), j.mul(0.8)); });
    const paper = (axis: 'x' | 'z') => this.paint(`paper-${axis}`, (p) => { const u = axis === 'x' ? p.x.sub(EX).mul(4.117).add(0.5) : p.z.sub(ZB).mul(4.1667), s = fract(u), y = p.y.sub(YF), band = step(0.5, s), thin = smoothstep(0.03, 0.015, abs(s.sub(0.5))).add(smoothstep(0.03, 0.015, min(s, s.oneMinus()))), q = vec3(fract(u.mul(2)).sub(0.5), fract(y.mul(5)).sub(0.5), 0), orn = smoothstep(0.02, 0.0, abs(length(q.xy.mul(TSL.vec2(1, 1))).sub(0.2).add(TSL.sin(TSL.atan(q.y, q.x).mul(4)).mul(0.06))).sub(0.012)).mul(band); const w = mix(mix(c3(0x1f5048), c3(0x2c6a5e), band), c3(0xc9a35a), thin.mul(0.7).add(orn.mul(0.45)).clamp(0, 1)); return w; });
    const cream = flat('cream', 0xe9dfc6), ceil = flat('ceiling', 0xe3d9c2), brown = flat('brown', 0x5c3018), gold = flat('gold', 0xc8963c), dark = flat('dark', 0x15161a), red = flat('red', 0x8e2018), leaf = flat('leaf', 0x2c5a2e);
    const sky = new THREE.MeshBasicNodeMaterial(); sky.name = 'ames-sky'; { const p = attribute('ip', 'vec3'), h = p.y.sub(YF + 1.0), hill = TSL.sin(p.x.mul(3.1)).mul(0.07).add(TSL.sin(p.x.mul(7.3).add(1)).mul(0.025)).add(0.22); sky.colorNode = mix(mix(c3(0x3d6a4a), c3(0x7fa58a), smoothstep(0, 0.28, h)), mix(c3(0xf3dcb0), c3(0x6ea3cf), smoothstep(0.15, 0.85, h)), smoothstep(-0.006, 0.006, h.sub(hill))).mul(1.5).mul(GLOW); }
    const side = paper('z');
    // ---- the room inside, in its honest shape
    const k = this.kit(), x0 = EX - HW, x1 = EX + HW, quad = (m: THREE.Material, o: P3, u: P3, v: P3, n = 14) => k.surface(m, (a, b) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b], n, n), W = 2 * HW, HH = YC - YF, DD = ZF - ZB;
    quad(tiles, [x0, YF, ZF], [W, 0, 0], [0, 0, -DD], 24); quad(ceil, [x0, YC, ZB], [W, 0, 0], [0, 0, DD], 20); quad(paper('x'), [x0, YF, ZB], [W, 0, 0], [0, HH, 0], 28); quad(side, [x0, YF, ZF], [0, 0, -DD], [0, HH, 0], 20); quad(side, [x1, YF, ZB], [0, 0, DD], [0, HH, 0], 20);
    { const q = k;
      for (const [y, h, d] of [[0.06, 0.12, 0.022], [0.78, 0.045, 0.03], [HH - 0.05, 0.1, 0.05]]) { for (let i = 0; i < 6; i++) q.box(cream, W / 6, h, d, [x0 + (W * (i + 0.5)) / 6, YF + y, ZB + d / 2], { bevel: 0.004 }); for (const s of [0, 1]) for (let i = 0; i < 5; i++) q.box(cream, d, h, DD / 5, [s ? x1 - d / 2 : x0 + d / 2, YF + y, ZB + (DD * (i + 0.5)) / 5], { bevel: 0.004 }); }
      for (let i = 0; i < 7; i++) q.box(cream, W / 7 - 0.07, 0.5, 0.014, [x0 + (W * (i + 0.5)) / 7, YF + 0.44, ZB + 0.007], { bevel: 0.005 });
      for (const s of [-1, 1]) { const x = EX + s * 0.85, y = YF + 1.42, w = 0.68, h = 0.86; q.surface(sky, (a, b) => [x + (a - 0.5) * w, y + (b - 0.5) * h, ZB + 0.012], 8, 8); for (const t of [-1, 1]) { q.box(cream, 0.06, h + 0.12, 0.05, [x + (t * (w + 0.06)) / 2, y, ZB + 0.025]); q.box(cream, w + 0.16, 0.06, t < 0 ? 0.1 : 0.05, [x, y + (t * (h + 0.06)) / 2, ZB + (t < 0 ? 0.05 : 0.025)]); } q.box(cream, 0.03, h, 0.03, [x, y, ZB + 0.02]); q.box(cream, w, 0.03, 0.03, [x, y + 0.12, ZB + 0.02]);
        q.cyl(red, 0.05, 0.08, [x - 0.12, y - h / 2 + 0.07, ZB + 0.07], { top: 0.065, seg: 18 }); for (let i = 0; i < 9; i++) q.sphere(leaf, 0.034, [x - 0.12 + Math.cos(i * 2.4) * 0.045, y - h / 2 + 0.14 + (i % 3) * 0.03, ZB + 0.07 + Math.sin(i * 2.4) * 0.035], 8); }
      const clock = q.at(EX, YF + 1.62, ZB + 0.02); clock.lathe(brown, [[0, 0], [0.17, 0], [0.18, 0.02], [0.165, 0.045], [0.145, 0.045], [0.145, 0.02]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); clock.cyl(cream, 0.146, 0.004, [0, 0, 0.022], { r: [Math.PI / 2, 0, 0], seg: 40 }); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; clock.box(dark, 0.008, 0.024, 0.003, [Math.sin(a) * 0.122, Math.cos(a) * 0.122, 0.026], { bevel: 0, r: [0, 0, -a] }); } clock.box(dark, 0.01, 0.075, 0.004, [0.025, 0.024, 0.028], { bevel: 0, r: [0, 0, -0.82] }); clock.box(dark, 0.007, 0.105, 0.004, [-0.03, 0.04, 0.03], { bevel: 0, r: [0, 0, 0.62] });
      const door = q.at(x0 + 0.015, YF, ZB + 1.15, 0, Math.PI / 2, 0); door.box(brown, 0.8, 1.7, 0.03, [0, 0.85, 0]); for (const y of [0.45, 1.2]) door.box(brown, 0.56, 0.55, 0.02, [0, y, 0.02], { bevel: 0.009 }); for (const t of [-1, 1]) door.box(cream, 0.08, 1.78, 0.05, [t * 0.44, 0.89, 0.01]); door.box(cream, 0.96, 0.08, 0.05, [0, 1.76, 0.01]); door.sphere(gold, 0.028, [0.32, 0.85, 0.05], 14);
      for (const [z, w, h, m] of [[ZB + 0.75, 0.55, 0.7, red], [ZB + 1.6, 0.5, 0.5, leaf]] as const) { const f = q.at(x1 - 0.015, YF + 1.42, z, 0, -Math.PI / 2, 0); f.box(gold, w, h, 0.03, [0, 0, 0], { bevel: 0.012 }); f.box(cream, w - 0.09, h - 0.09, 0.03, [0, 0, 0.004], { bevel: 0 }); const a = w * 0.36, b = h * 0.34; f.extrude(m, [[-a, -b], [a, -b], [a, -b * 0.1], [a * 0.45, b * 0.55], [a * 0.1, b * 0.05], [-a * 0.4, b * 0.9], [-a, -b * 0.2]], 0.004, [0, 0, 0.019], { bevel: 0 }); f.cyl(gold, a * 0.2, 0.004, [a * 0.62, b * 0.75, 0.021], { r: [Math.PI / 2, 0, 0], seg: 24 }); }
      q.rod(gold, [EX, YC, (ZF + ZB) / 2], [EX, YC - 0.3, (ZF + ZB) / 2], 0.012); q.lathe(gold, [[0.03, 0.1], [0.12, 0.07], [0.2, 0]].reverse() as [number, number][], [EX, YC - 0.4, (ZF + ZB) / 2], { seg: 36 }); q.sphere(this.ctx.lib.glow(0xffd08a, 3), 0.07, [EX, YC - 0.42, (ZF + ZB) / 2], 20);
    }
    const room = k.build('ames-inside'); this.attributes(room); this.root.add(room); this.warps.push(new Warped(room));
    // ---- stage carpentry outside
    const o = this.kit(), T = 0.03, flatBack = (p: P3, w: number, h: number, ry: number, rx = 0) => { const q = o.at(p[0], p[1], p[2], rx, ry, 0); q.box('paper', w, h, 0.012, [0, 0, -0.02], { bevel: 0 }); const n = Math.round(w / 0.55); for (let i = 0; i <= n; i++) q.box('walnut', 0.05, h, T, [-w / 2 + 0.025 + ((w - 0.05) * i) / n, 0, -0.042], { bevel: 0.002, grain: 'y' }); for (const y of [-1, 0, 1]) q.box('walnut', w, 0.05, T, [0, y * (h / 2 - 0.025), -0.044], { bevel: 0.002, grain: 'x' }); };
    flatBack([EX, (YF + YC) / 2, ZB], W + 0.1, HH + 0.06, 0); flatBack([x0, (YF + YC) / 2, (ZF + ZB) / 2], DD + 0.06, HH + 0.06, Math.PI / 2); flatBack([x1, (YF + YC) / 2, (ZF + ZB) / 2], DD + 0.06, HH + 0.06, -Math.PI / 2); flatBack([EX, YC, (ZF + ZB) / 2], W + 0.06, DD + 0.06, 0, Math.PI / 2); flatBack([EX, YF, (ZF + ZB) / 2], W + 0.06, DD + 0.06, 0, -Math.PI / 2);
    const shell = o.build('ames-outside'); this.root.add(shell); this.warps.push(new Warped(shell));
    // ---- facade, honest and fixed
    const f = this.kit(), zf = ZE - 0.74; this.markSpot(f, { peep: 0.36, text: true }); const w0 = -1.52, w1 = 1.6, h1 = 2.72, oL = EX - 0.8, oR = EX + 0.8, oB = 0.86, oT = 2.28;
    const wall = (xa: number, xb: number, ya: number, yb: number) => f.box('enamelGreen', xb - xa, yb - ya, 0.06, [(xa + xb) / 2, (ya + yb) / 2, zf], { bevel: 0.003 }); wall(w0, oL, 0.08, h1); wall(oR, w1, 0.08, h1); wall(oL, oR, 0.08, oB); wall(oL, oR, oT, h1);
    for (const x of [oL, oR]) { f.box('brassDark', 0.02, oB - 0.12, 0.012, [x, oB / 2 + 0.04, zf + 0.028], { bevel: 0.003 }); f.box('brassDark', 0.02, h1 - oT - 0.06, 0.012, [x, (h1 + oT) / 2 + 0.04, zf + 0.028], { bevel: 0.003 }); }
    f.block('steelDark', w1 - w0, 0.08, 0.05, [(w0 + w1) / 2, 0, zf], { bevel: 0 });
    for (const [xa, xb, ya, yb] of [[w0 + 0.08, oL - 0.14, 0.22, h1 - 0.14], [oR + 0.14, w1 - 0.08, 0.22, h1 - 0.14], [oL - 0.04, oR + 0.04, 0.22, oB - 0.16]]) for (const [cx, cy, w, h] of [[(xa + xb) / 2, ya, xb - xa, 0.012], [(xa + xb) / 2, yb, xb - xa, 0.012], [xa, (ya + yb) / 2, 0.012, yb - ya], [xb, (ya + yb) / 2, 0.012, yb - ya]]) f.box('brass', w, h, 0.008, [cx, cy, zf + 0.033], { bevel: 0.002 });
    for (const [cx, cy, w, h] of [[EX, oB - 0.03, 1.72, 0.07], [EX, oT + 0.03, 1.72, 0.07], [oL - 0.03, (oB + oT) / 2, 0.07, oT - oB], [oR + 0.03, (oB + oT) / 2, 0.07, oT - oB]]) f.box('walnutGloss', w, h, 0.11, [cx, cy, zf], { bevel: 0.014 });
    f.box('walnutGloss', w1 - w0 + 0.08, 0.07, 0.14, [(w0 + w1) / 2, h1 + 0.03, zf], { bevel: 0.016 }); f.label(L('КОМНАТА ЭЙМСА', 'THE AMES ROOM'), [EX, 2.5, zf + 0.0325], 0.12, { font: 'serif', weight: 700 }); f.label(L('закройте один глаз', 'close one eye'), [EX, 0.46, zf + 0.0325], 0.06, { font: 'serif', italic: true });
    for (const x of [w0 + 0.15, w1 - 0.15]) { f.rod('steelDark', [x, 1.9, zf - 0.03], [x, 0.02, zf - 0.75], 0.016); } f.collider('box', [0.02, 1.3, 0.1], [3.0, 2.6, 3.2]); this.addKit(f);
    this.legs = new Rods(24, { metal: 1, rough: 0.35, detail: 14 }); this.add(this.legs.mesh);
    // ---- the two gentlemen
    const lit = (h: number) => { const m = new THREE.MeshBasicNodeMaterial(), n = TSL.normalWorld, l = TSL.vec3(0.25, 0.9, 0.35).normalize(); m.name = `doll-${h.toString(16)}`; m.colorNode = c3(h).mul(vec3(1.0, 0.88, 0.68).mul(dot(n, l).mul(0.5).add(0.5).pow(1.6)).mul(1.25).add(vec3(0.5, 0.56, 0.7).mul(0.4))).mul(0.95).mul(GLOW); return m; }, skin = lit(0xd8a988), black = lit(0x17181d), brass = lit(0xd9a84e);
    for (const h of [0x9c1f18, 0x1d4780]) { const d = doll(() => this.kit(), lit(h), brass, skin, black); d.group.scale.setScalar(TALL); this.root.add(d.group); this.figs.push(d); }
    const white = lit(0xe8dfc8); for (let i = 0; i < 2; i++) { const r = this.kit(); for (let j = 0; j < 10; j++) r.box(j % 2 ? black : white, 0.035, 0.1, 0.035, [0, 0.05 + j * 0.1, 0], { bevel: 0 }); const g = r.build('yardstick'); g.visible = false; this.root.add(g); this.rulers.push(g); }
    this.m = this.num('shape'); this.morph();
    this.insideView = { label: L('Глазами красного господина', 'Through the eyes of the red gentleman'), fov: 78, update: (cam) => { const a = this.figs[0].group; a.updateWorldMatrix(true, false); cam.position.set(0, 0.87, 0.14).applyMatrix4(a.matrixWorld); const t = this.root.localToWorld(new THREE.Vector3(...this.at([EX - 0.2, EYE - 0.2, ZF]))); cam.up.set(0, 1, 0); cam.lookAt(t); } };
  }
  private attributes(g: THREE.Group): void { g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.setAttribute('ip', m.geometry.attributes.position.clone()); m.geometry.setAttribute('iq', m.geometry.attributes.normal.clone()); m.castShadow = false; }); }
  private get map(): { c: number; g: number } { return { c: HONEST.c + (AMES.c - HONEST.c) * this.m, g: AMES.g * this.m }; }
  private at(p: P3): P3 { const { c, g } = this.map; return pull([EX, EYE, ZE], [g, 0, 0], c)(p); }
  private morph(): void {
    this.built = this.m; const { c, g } = this.map; for (const w of this.warps) w.pull([EX, EYE, ZE], [g, 0, 0], c);
    const steel = new THREE.Color(0x5a6068); let i = 0; for (const x of [-1, 0, 1]) for (const z of [ZF - 0.1, (ZF + ZB) / 2, ZB + 0.05]) { const p = this.at([EX + x * (HW - 0.05), YF - 0.05, z]); this.legs.set(i, p[0], 0, p[2], p[0], p[1], p[2], 0.018); this.legs.color(i++, steel); this.legs.set(i, p[0], 0, p[2], p[0], 0.012, p[2], 0.05); this.legs.color(i++, steel); } this.legs.count = i; this.legs.flush();
  }
  protected onAction(k: string): void { if (k === 'swap') { this.goal = this.goal > 0.5 ? 0 : 1; this.wait = 6; } }
  protected onReset(): void { this.s = this.goal = 0; this.wait = 3; }
  protected getState(): unknown { return { s: +this.s.toFixed(3), g: this.goal }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.s = v.s; if (Number.isFinite(v?.g)) this.goal = v.g; }
  protected tick(dt: number): void {
    const d = this.goal - this.s, v = (this.num('pace') * dt) / 2.4; if (Math.abs(d) > 1e-4) { this.s += Math.sign(d) * Math.min(Math.abs(d), v); this.phase += dt * 7.5 * this.num('pace'); this.amp = Math.min(1, this.amp + dt * 5); } else { this.amp = Math.max(0, this.amp - dt * 5); if (this.params.bool('auto') && (this.wait -= dt) < 0) { this.goal = 1 - this.goal; this.wait = 3.5; } }
  }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); this.m += (this.num('shape') - this.m) * (1 - Math.exp(-4 * dt)); if (Math.abs(this.m - this.num('shape')) < 0.002) this.m = this.num('shape'); if (this.m !== this.built) this.morph();
    const moving = Math.abs(this.goal - this.s) > 1e-4, dir = Math.sign(this.goal - this.s); this.figs.forEach((f, i) => {
      const t = i ? 1 - this.s : this.s, way = (i ? -1 : 1) * dir, u = t * 2 - 1, bend = Math.sqrt(Math.max(0, 1 - u * u)) * 0.36 * (i ? 1 : -1), p: P3 = [EX + u * 1.28, YF, ZB + 0.72 + bend], q = this.at(p), n = this.at([p[0] + way * 0.1, YF, p[2]]);
      f.group.position.set(q[0], q[1] + Math.abs(Math.sin(this.phase)) * 0.012 * this.amp, q[2]); const to = moving ? Math.atan2(n[0] - q[0], n[2] - q[2]) : Math.atan2(EX - q[0], ZE - q[2]), a = f.group.rotation.y, e = ((((to - a + Math.PI) % 6.2832) + 6.2832) % 6.2832) - Math.PI; f.group.rotation.y = a + e * (1 - Math.exp(-7 * dt)); f.stride(this.phase + i * 1.3, this.amp);
      const r = this.rulers[i], c = this.at([EX + (i ? 1.56 : -1.56), YF, ZB + 0.5]); r.visible = this.params.bool('rods'); r.position.set(...c);
    });
  }
}
