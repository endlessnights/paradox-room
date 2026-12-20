import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { DEEP, Den } from './den';

const { Fn, If, vec2, vec3, float, uniform, mix, smoothstep, normalize, positionWorld, cameraPosition, positionLocal, sin, cos, dot, exp, pow, abs, fract, floor, atan, length, reflect, mx_noise_float } = TSL;
const R = 4.6, H = 3.75, DW = 1.1, DH = 2.05, PW = 1.2, PH = 2.12, TAU = Math.PI * 2;
type Kit = ReturnType<Den['kit']>;

/** A wardrobe with a domed library by the sea inside; a painting on another wall is its back door. */
export class Wardrobe extends Experiment {
  private den!: Den; private hour = uniform(0.45); private clock = uniform(0); private wind = uniform(0.5); private turn = uniform(0); private globe!: THREE.Group; private spin = 0.2; private leaves: THREE.Group[] = []; private open = 1;

  constructor() {
    super({
      id: 'wardrobe', wing: 'noneuclid', title: L('Шкаф, который больше внутри', 'The wardrobe that is bigger inside'), category: 'artistic', size: { w: 2.2, d: 1.1, h: 2.7 }, console: { x: 1.75, z: 1.0, rot: -0.4 }, view: { x: -0.2, z: 3.3, look: 1.3 }, spot: 0.6,
      card: {
        summary: L('Снаружи в шкаф поместятся четыре пальто. Внутри стоит круглая библиотека под куполом, и за её окнами море.', 'From the outside the wardrobe holds four coats. Inside is a round library under a dome, with the sea behind its windows.'),
        change: L('Время суток и ветер над морем, ход звёзд по куполу. Глобус на столе крутится рукой.', 'The time of day and the wind over the sea, the motion of the stars on the dome. Spin the globe on the table by hand.'),
        observe: L('В библиотеке две двери. Выйдите через вторую, и вы шагнёте в зал из картины на соседней стене. Значит, комната соединяет два места и при этом не лежит между ними.', 'The library has two doors. Leave by the second and you step into the hall out of a painting on the next wall. So the room joins two places without lying between them.'),
        math: L('Снаружи: 1.5 × 2.4 × 0.7 м ≈ 2.5 м³\nВнутри: ≈ 400 м³\nВ евклидовом пространстве объём\nвнутри замкнутой поверхности S\nне больше S^(3/2) / (6·√π)', 'Outside: 1.5 × 2.4 × 0.7 m ≈ 2.5 m³\nInside: ≈ 400 m³\nIn Euclidean space the volume inside\na closed surface S is never more\nthan S^(3/2) / (6·√π)'),
        limits: L('Библиотека спрятана под полом музея, дверцы шкафа показывают её через вторую камеру. В искривлённом пространстве такое в принципе возможно, но это не модель искривления, а фокус.', 'The library is hidden under the floor of the museum, and the doors of the wardrobe show it through a second camera. Curved space would allow this in principle, yet what you see is a trick, not a model of curvature.'),
      },
      params: {
        hour: { type: 'number', label: L('Время суток', 'Time of day'), min: 0, max: 1, default: 0.42, digits: 2 },
        wind: { type: 'number', label: L('Ветер', 'Wind'), min: 0, max: 1, default: 0.4, digits: 2 },
        stars: { type: 'number', label: L('Ход звёзд', 'Stars'), min: -1, max: 1, default: 0.2, digits: 2 },
        doors: { type: 'bool', label: L('Дверцы', 'Doors open'), default: true },
      },
    });
  }

  protected build(): void {
    const at = this.root.position; this.den = new Den(this.ctx, this.root, [at.x + 20, DEEP, at.z + 40], [{ at: [0, 2.9, 0], color: 0xffc890, power: 12, range: 11 }, { at: [3.3, 1.9, 0], color: 0xffb890, power: 4, range: 6 }, { at: [-3.3, 1.9, 0], color: 0xffb890, power: 4, range: 6 }], [0xffe8d0, 0x5a3a26, 0.42]); this.defer(() => this.den.dispose());
    this.cupboard(); const k = this.den.kit(); this.library(k); this.addKit(k, 'library', this.den.group); this.annex.push(this.den.box([-7, -1, -7], [7, 8, 7]));
    const outer = new THREE.Object3D(); outer.position.set(0, 0.09, 0.3); this.root.add(outer); const pic = this.painting();
    const P = this.ctx.portals, a = P.pair(outer, this.den.door(0, 0, R, Math.PI), { width: DW, height: DH, fog: 0x1a100a, maxDepth: 2, range: 13 }), b = P.pair(pic, this.den.door(0, 0, -R, 0), { width: PW, height: PH, fog: 0x1a100a, maxDepth: 2, range: 13 }); this.defer(() => { for (const p of [...a, ...b]) P.remove(p); });
  }
  private coat(k: ReturnType<Wardrobe['kit']>, mat: never, x: number, y: number, z: number, r: number): void { k.lathe(mat, [[0.02, 0], [0.06, -0.03], [0.17, -0.1], [0.16, -0.5], [0.19, -1.15], [0.17, -1.16]], [0, 0, 0], { seg: 18 }); void x; void y; void z; void r; }
  private cupboard(): void {
    const k = this.kit(), w = 1.5, h = 2.4, d = 0.72, z = -0.05;
    for (const q of [-1, 1]) { k.box('walnut', 0.08, h, d, [q * (w / 2 - 0.04), h / 2, z], { bevel: 0.008 }); k.box('walnutGloss', 0.02, 1.9, d - 0.2, [q * (w / 2 + 0.004), 1.2, z], { bevel: 0.01 }); k.box('walnutGloss', (w - DW) / 2, DH + 0.15, 0.05, [q * (w + DW) * 0.25, (DH + 0.15) / 2, 0.315], { bevel: 0.006 }); for (const y of [0.35, 1.0, 1.65]) k.sphere('brass', 0.012, [q * (DW / 2 + 0.03), y, 0.345], 12); k.lathe('walnutGloss', [[0.05, 0], [0.06, 0.03], [0.04, 0.07], [0.055, 0.1]], [q * (w / 2 - 0.06), -0.0, 0.3], { seg: 20 }); }
    k.box('walnut', w, h, 0.05, [0, h / 2, z - d / 2], { bevel: 0.004 }); k.box('walnut', w, 0.085, d - 0.02, [0, 0.0425, z], { bevel: 0.004 }); k.box('walnutGloss', w, h - DH - 0.09, 0.05, [0, (h + DH + 0.09) / 2, 0.315], { bevel: 0.006 }); k.box('walnutGloss', w + 0.2, 0.07, d + 0.16, [0, h + 0.03, z], { bevel: 0.022 }); k.box('walnut', w + 0.08, 0.05, d + 0.06, [0, h + 0.09, z], { bevel: 0.014 });
    const crest: [number, number][] = [[-0.7, 0], [0.7, 0], [0.62, 0.06], [0.4, 0.09], [0.2, 0.22], [0, 0.27], [-0.2, 0.22], [-0.4, 0.09], [-0.62, 0.06]]; k.extrude('walnutGloss', crest, 0.05, [0, h + 0.11, 0.22], { bevel: 0.008 }); k.torus('brass', 0.06, 0.008, [0, h + 0.22, 0.278], { r: [Math.PI / 2, 0, 0], seg: 36 }); k.sphere('brass', 0.03, [0, h + 0.22, 0.275], 16);
    k.box('brass', DW, 0.008, 0.06, [0, 0.088, 0.325], { bevel: 0.002 }); for (const q of [-1, 1]) k.collider('box', [q * (w / 2 - 0.08), 1.2, z], [0.2, 2.4, d]); k.collider('box', [0, 0.04, z + 0.05], [w, 0.085, d + 0.2]); k.collider('box', [0, 1.2, -0.42], [w, 2.4, 0.05]); this.addKit(k);
    for (const q of [-1, 1]) { const l = this.kit(); l.box('walnutGloss', DW / 2, DH - 0.01, 0.035, [-q * DW * 0.25, DH / 2, 0], { bevel: 0.006 }); for (const [y, e] of [[0.5, 0.75], [1.45, 0.95]]) { l.box('walnut', DW / 2 - 0.14, e, 0.045, [-q * DW * 0.25, y, 0], { bevel: 0.012 }); l.box('brass', DW / 2 - 0.18, e - 0.04, 0.048, [-q * DW * 0.25, y, 0], { bevel: 0.002 }); l.box('walnutGloss', DW / 2 - 0.19, e - 0.05, 0.052, [-q * DW * 0.25, y, 0], { bevel: 0.01 }); } l.knob('brass', 0.02, 0.03, [-q * (DW / 2 - 0.045), 1.02, 0.018], [Math.PI / 2, 0, 0]); const g = l.build('leaf'); g.position.set(q * (DW / 2 + 0.02), 0.09, 0.36); this.root.add(g); this.leaves.push(g); this.touch({ object: g.children[0] ?? g, radius: 0.6, cursor: 'press', hint: L('Дверцы', 'Doors'), reach: 2.4, onPress: () => this.params.set('doors', !this.params.bool('doors')) } as never); }
  }
  /** The other way in: a gilded picture on the south wall of the gallery. */
  private painting(): THREE.Object3D {
    const g = new THREE.Group(), inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert(); g.applyMatrix4(inv.multiply(new THREE.Matrix4().makeTranslation(18.2, 6, -8.28).multiply(new THREE.Matrix4().makeRotationY(Math.PI)))); this.root.add(g); g.updateWorldMatrix(true, false);
    const k = this.kit(), d = 0.42; for (const q of [-1, 1]) { k.box('walnut', 0.1, PH + 0.1, d, [q * (PW / 2 + 0.05), (PH + 0.1) / 2, d / 2], { bevel: 0.006 }); k.box('gold', 0.16, PH + 0.24, 0.07, [q * (PW / 2 + 0.07), (PH + 0.24) / 2 - 0.04, d + 0.01], { bevel: 0.028 }); k.box('gold', 0.03, PH + 0.1, 0.1, [q * (PW / 2 + 0.005), (PH + 0.1) / 2, d + 0.0], { bevel: 0.012 }); for (let i = 0; i < 22; i++) k.sphere('gold', 0.014, [q * (PW / 2 + 0.075), 0.1 + i * 0.1, d + 0.045], 8); k.collider('box', [q * (PW / 2 + 0.08), 1.2, d / 2], [0.16, 2.4, d]); }
    k.box('walnut', PW + 0.2, 0.1, d, [0, PH + 0.1, d / 2], { bevel: 0.006 }); k.box('gold', PW + 0.36, 0.18, 0.07, [0, PH + 0.13, d + 0.01], { bevel: 0.028 }); k.box('gold', PW + 0.1, 0.03, 0.1, [0, PH + 0.03, d], { bevel: 0.012 }); for (let i = 0; i < 13; i++) k.sphere('gold', 0.014, [(i - 6) * 0.1, PH + 0.135, d + 0.045], 8);
    k.box('brassDark', 0.7, 0.1, 0.012, [0, PH + 0.36, 0.02], { bevel: 0.003 }); k.label(L('«Библиотека у моря», холст, воздух', '“Library by the sea”, air on canvas'), [0, PH + 0.36, 0.028], 0.034, { font: 'serif', italic: true } as never); this.addKit(k, 'painting', g); this.annex.push(new THREE.Box3(new THREE.Vector3(15.5, 5.5, -12.4), new THREE.Vector3(21, 9, -8)));
    const o = new THREE.Object3D(); o.position.set(0, 0.01, d - 0.02); g.add(o); return o;
  }

  private library(k: Kit): void {
    const side = 2 * R * Math.tan(Math.PI / 8) + 0.02, bay = (i: number) => k.at(Math.sin((i * TAU) / 8) * R, 0, Math.cos((i * TAU) / 8) * R, 0, (i * TAU) / 8 + Math.PI), green = this.den.lib.solid(0x1d3a30, 0.6);
    const wall = (q: Kit, w: number, h: number, y0: number) => { // a wall with a centred opening
      const s = (side - w) / 2; for (const e of [-1, 1]) q.box(green, s, H, 0.14, [e * (w + s) / 2, H / 2, -0.07], { bevel: 0 }); q.box(green, w, H - y0 - h, 0.14, [0, (H + y0 + h) / 2, -0.07], { bevel: 0 }); if (y0 > 0) q.box(green, w, y0, 0.14, [0, y0 / 2, -0.07], { bevel: 0 }); };
    for (let i = 0; i < 8; i++) {
      const q = bay(i); q.box('walnut', side, 0.16, 0.04, [0, H - 0.08, 0.02], { bevel: 0.01 }); for (const e of [-1, 1]) { q.box('walnutGloss', 0.16, H, 0.1, [e * (side / 2 - 0.05), H / 2, 0.02], { bevel: 0.02 }); q.box('gold', 0.2, 0.09, 0.14, [e * (side / 2 - 0.05), H - 0.28, 0.02], { bevel: 0.02 }); }
      if (i === 0) {
        wall(q, DW, DH, 0); q.box('walnutGloss', 0.12, DH + 0.06, 0.14, [-DW / 2 - 0.06, DH / 2, 0.02], { bevel: 0.01 }); q.box('walnutGloss', 0.12, DH + 0.06, 0.14, [DW / 2 + 0.06, DH / 2, 0.02], { bevel: 0.01 }); q.box('walnutGloss', DW + 0.36, 0.14, 0.18, [0, DH + 0.1, 0.03], { bevel: 0.02 });
        for (const e of [-1, 1]) { q.rod('brass', [e * 0.85, 1.9, 0.02], [e * 1.6, 1.9, 0.02], 0.01); for (let j = 0; j < 2; j++) { const c = q.at(e * (1.02 + j * 0.36), 1.86, 0.2); c.torus('steel', 0.025, 0.003, [0, 0.03, 0], { r: [Math.PI / 2, 0, 0], seg: 18 }); this.coat(c as never, this.den.lib.solid([0x5a2a1c, 0x2a3350, 0x6a5a3a, 0x3a2438][j + (e > 0 ? 2 : 0)], 0.95) as never, 0, 0, 0, 0); } }
        q.label(L('к шкафу', 'to the wardrobe'), [0, DH + 0.1, 0.122], 0.06, { font: 'serif', italic: true } as never);
      } else if (i === 4) {
        wall(q, PW, PH, 0); for (const e of [-1, 1]) q.box('gold', 0.12, PH + 0.1, 0.08, [e * (PW / 2 + 0.06), PH / 2, 0.02], { bevel: 0.024 }); q.box('gold', PW + 0.24, 0.12, 0.08, [0, PH + 0.06, 0.02], { bevel: 0.024 }); q.label(L('к картине', 'to the painting'), [0, PH + 0.26, 0.004], 0.07, { font: 'serif', italic: true } as never); for (const e of [-1, 1]) this.sconce(q, e * 1.25);
      } else if (i % 2 === 0) {
        const w = 2.7, y0 = 0.45, h = 2.75; wall(q, w, h, y0); q.box('walnutGloss', w + 0.3, 0.06, 0.42, [0, y0, 0.14], { bevel: 0.014 }); q.box('velvet', w - 0.2, 0.07, 0.34, [0, y0 + 0.06, 0.15], { bevel: 0.03 }); q.box('walnut', w, y0 - 0.04, 0.3, [0, (y0 - 0.04) / 2, 0.14], { bevel: 0.01 }); for (const e of [-1, 1]) q.box('walnutGloss', 0.12, h + 0.1, 0.1, [e * (w / 2 + 0.04), y0 + h / 2, 0.0], { bevel: 0.016 }); q.box('walnutGloss', w + 0.2, 0.12, 0.1, [0, y0 + h + 0.04, 0], { bevel: 0.016 });
        for (let j = 1; j < 4; j++) q.box('walnut', 0.035, h, 0.05, [-w / 2 + (w * j) / 4, y0 + h / 2, -0.04], { bevel: 0.006 }); for (const y of [0.95, 1.9]) q.box('walnut', w, 0.035, 0.05, [0, y0 + y, -0.04], { bevel: 0.006 });
        const a = (i * TAU) / 8, p = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.1, h + 0.1), this.view()); p.position.set(Math.sin(a) * (R + 0.12), y0 + h / 2, Math.cos(a) * (R + 0.12)); p.rotation.y = a + Math.PI; this.den.group.add(p);
      } else {
        q.box(green, side, H, 0.14, [0, H / 2, -0.07], { bevel: 0 }); const w = 3.1, n = 8, top = 3.2; for (const e of [-1, 0, 1]) q.box('walnutGloss', 0.06, top, 0.34, [e * (w / 2), top / 2, 0.17], { bevel: 0.01 }); q.box('walnutGloss', w + 0.16, 0.1, 0.4, [0, top + 0.04, 0.18], { bevel: 0.02 });
        for (let r = 0; r <= n; r++) { const y = 0.1 + (r / n) * (top - 0.12); q.box('walnut', w, 0.026, 0.32, [0, y, 0.16], { bevel: 0.004 }); if (r < n) for (const e of [-1, 1]) q.box('books', w / 2 - 0.1, 0.29 + 0.03 * Math.sin(r * 3 + e + i), 0.2, [e * w * 0.25, y + 0.16, 0.14], { bevel: 0 }); }
        if (i === 3) { for (const e of [-1, 1]) q.rod('walnutGloss', [0.6 + e * 0.2, 0, 1.0], [0.6 + e * 0.2, 3.1, 0.38], 0.02); for (let j = 1; j < 10; j++) q.rod('brass', [0.4, j * 0.31, 1.0 - j * 0.062], [0.8, j * 0.31, 1.0 - j * 0.062], 0.012); }
        q.collider('box', [0, 1.7, 0.18], [w + 0.1, 3.4, 0.4]);
      }
      if (i === 0 || i === 4) { const w = i ? PW : DW, s = (side - w) / 2; for (const e of [-1, 1]) q.collider('box', [e * (w + s) / 2, H / 2, -0.07], [s, H, 0.14]); q.collider('box', [0, H / 2, -0.45], [w, H, 0.1]); } else { q.collider('box', [0, H / 2, -0.07], [side, H, 0.14]); if (i % 2 === 0) q.collider('box', [0, 0.24, 0.15], [2.9, 0.5, 0.4]); }
    }
    // floor, cornice and dome
    k.cyl('parquet', 5.2, 0.06, [0, -0.03, 0], { seg: 64 }); k.collider('cylinder', [0, -0.15, 0], [5.6, 0.3, 0]); for (const [r, w] of [[4.0, 0.012], [3.92, 0.004]]) k.torus('brass', r, w, [0, -w * 0.4, 0], { seg: 128, sides: 6 });
    k.lathe('walnutGloss', [[4.2, H + 0.17], [4.26, H + 0.12], [4.28, H + 0.03], [4.36, H - 0.02], [5.2, H - 0.02]], [0, 0, 0], { seg: 96 }); k.torus('gold', 4.27, 0.03, [0, H + 0.1, 0], { seg: 128 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.3, 72, 32, 0, TAU, 0, Math.PI / 2), this.heaven()); dome.scale.y = 0.72; dome.position.y = H + 0.12; this.den.group.add(dome);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, p: [number, number, number][] = []; for (let j = 0; j <= 18; j++) { const t = (j / 18) * (Math.PI / 2 - 0.09); p.push([Math.cos(a) * Math.cos(t) * 4.27, H + 0.12 + Math.sin(t) * 4.27 * 0.72, Math.sin(a) * Math.cos(t) * 4.27]); } k.tube('gold', p, 0.018, { sides: 6 }); } k.torus('gold', 0.4, 0.04, [0, H + 0.12 + 4.25 * 0.72, 0], { seg: 60 });
    // middle of the room
    k.cyl('velvet', 1.9, 0.012, [0, 0.007, 0], { seg: 72 }); k.torus('gold', 1.82, 0.01, [0, 0.008, 0], { seg: 120, sides: 6 }); k.torus('gold', 1.55, 0.006, [0, 0.01, 0], { seg: 120, sides: 6 });
    k.lathe('walnutGloss', [[0.34, 0.012], [0.34, 0.05], [0.12, 0.1], [0.07, 0.2], [0.1, 0.45], [0.06, 0.64], [0.2, 0.7], [0.62, 0.72], [0.64, 0.735], [0.64, 0.755], [0.62, 0.77], [0, 0.77]], [0, 0, 0], { seg: 60 }); k.cyl('leather', 0.55, 0.004, [0, 0.772, 0], { seg: 60 }); k.collider('cylinder', [0, 0.4, 0], [0.6, 0.8, 0]);
    k.lathe('brass', [[0.12, 0.774], [0.12, 0.79], [0.03, 0.82], [0.015, 0.86]], [0, 0, -0.1], { seg: 36 }); k.torus('brass', 0.215, 0.009, [0, 1.07, -0.1], { r: [Math.PI / 2, 0, 0.41], seg: 70 });
    for (let i = 0; i < 4; i++) k.box((['enamelRed', 'leather', 'enamelGreen', 'enamelBlue'] as const)[i], 0.24, 0.036, 0.17, [0.34, 0.792 + i * 0.037, 0.14], { r: [0, 0.3 + i * 0.14, 0], bevel: 0.006 }); k.box('paper', 0.2, 0.004, 0.28, [-0.33, 0.777, 0.16], { r: [0, 0.4, 0], bevel: 0 });
    const g = this.den.kit(); g.sphere('enamelBlue', 0.19, [0, 0, 0], 48); for (let i = 0; i < 6; i++) g.torus('gold', 0.1905, 0.0012, [0, 0, 0], { r: [Math.PI / 2, 0, (i / 6) * Math.PI], seg: 64, sides: 5 }); for (const y of [-0.12, -0.06, 0, 0.06, 0.12]) g.torus('gold', Math.sqrt(0.1905 ** 2 - y * y), 0.0012, [0, y, 0], { seg: 64, sides: 5 }); g.rod('brass', [0, -0.22, 0], [0, 0.22, 0], 0.006); const h = new THREE.Group(); h.position.set(0, 1.07, -0.1); h.rotation.z = 0.41; this.den.group.add(h); this.globe = g.build('globe'); h.add(this.globe); this.turnable(h, 0.26, L('Крутнуть глобус', 'Spin the globe'), (a) => { this.globe.rotation.y += a; this.spin = a * 14; });
    for (const e of [-1, 1]) { const a = e * 1.1, c = k.at(Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5, 0, a + Math.PI); c.box('leatherRed', 0.66, 0.2, 0.62, [0, 0.34, 0], { bevel: 0.06 }); c.box('leatherRed', 0.66, 0.6, 0.16, [0, 0.72, -0.27], { bevel: 0.06, r: [-0.16, 0, 0] }); for (const q of [-1, 1]) { c.box('leatherRed', 0.14, 0.42, 0.66, [q * 0.36, 0.42, 0.01], { bevel: 0.05 }); for (const z of [-0.24, 0.26]) c.lathe('walnutGloss', [[0.03, 0.2], [0.018, 0.04], [0.026, 0]], [q * 0.33, 0, z], { seg: 16 }); } c.collider('box', [0, 0.4, 0], [0.84, 0.8, 0.72]); }
    // chandelier
    const y = 3.3; k.rod('brass', [0, H + 3, 0], [0, y, 0], 0.012); k.torus('brass', 0.62, 0.014, [0, y, 0], { seg: 80 }); k.sphere('brass', 0.06, [0, y, 0], 24); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = Math.cos(a), z = Math.sin(a); k.rod('brass', [0, y, 0], [x * 0.62, y, z * 0.62], 0.006, 8); k.cyl('enamelCream', 0.014, 0.09, [x * 0.62, y + 0.05, z * 0.62], { seg: 14 }); k.sphere(this.ctx.lib.glow(0xffc878, 2.6), 0.02, [x * 0.62, y + 0.12, z * 0.62], 12); }
  }
  private sconce(q: Kit, x: number): void { q.lathe('brass', [[0.05, 0], [0.05, 0.015], [0.015, 0.03]], [x, 1.9, 0.005], { r: [Math.PI / 2, 0, 0], seg: 24 }); q.tube('brass', [[x, 1.9, 0.02], [x, 1.84, 0.1], [x, 1.92, 0.14]], 0.007, { smooth: 12 }); q.lathe('glassFrosted', [[0.02, 0], [0.06, 0.06], [0.07, 0.13], [0.06, 0.14]], [x, 1.92, 0.14], { seg: 24 }); q.sphere(this.ctx.lib.glow(0xffce90, 2), 0.03, [x, 1.98, 0.14], 14); }

  /** Sea and sky, painted by the direction of sight, so the horizon stays infinitely far. */
  private view(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial(), T = this.clock, hr = this.hour, wd = this.wind;
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar(), night = smoothstep(0.62, 0.95, hr), dusk = exp(pow(hr.sub(0.5).div(0.17), 2).negate()), el = float(0.62).sub(hr.mul(1.1)), sun = normalize(vec3(0.95, sin(el), 0.28)).toVar(), moon = normalize(vec3(-0.9, 0.35, 0.2));
      const sky = Fn(([v]: N[]) => {
        const y = v.y.max(0), s = dot(v, sun).max(0), base = mix(vec3(0.62, 0.75, 0.86), vec3(0.14, 0.32, 0.66), smoothstep(0, 0.6, y)), warm = mix(vec3(1.15, 0.42, 0.14), vec3(0.16, 0.14, 0.38), smoothstep(0, 0.42, y)), dark = mix(vec3(0.035, 0.05, 0.1), vec3(0.006, 0.01, 0.03), smoothstep(0, 0.5, y));
        const c = mix(mix(base, warm, dusk.mul(0.95)), dark, night).toVar(), q = v.xz.div(y.add(0.12)), cl = mx_noise_float(vec3(q.mul(1.3).add(vec2(T.mul(0.02).mul(wd.add(0.2)), 0)), 3)).add(mx_noise_float(vec3(q.mul(3.1), T.mul(0.01))).mul(0.5));
        c.assign(mix(c, mix(mix(vec3(0.95), vec3(1.2, 0.5, 0.3), dusk), vec3(0.03, 0.035, 0.06), night), smoothstep(0.1, 0.75, cl).mul(0.6).mul(smoothstep(0.0, 0.15, y))));
        c.addAssign(vec3(1.2, 0.75, 0.4).mul(pow(s, 900).mul(5).add(pow(s, 12).mul(0.35))).mul(float(1).sub(night))); const mo = dot(v, moon).max(0); c.addAssign(vec3(0.7, 0.8, 1).mul(pow(mo, 2600).mul(4).add(pow(mo, 30).mul(0.05))).mul(night));
        const g = v.mul(90), id = floor(g), h = fract(sin(dot(id, vec3(12.9, 78.2, 37.7))).mul(43758.5)); c.addAssign(vec3(smoothstep(0.988, 1, h).mul(smoothstep(0.35, 0, length(fract(g).sub(0.5)))).mul(night).mul(1.5))); return c;
      });
      const c = vec3(0).toVar();
      If(d.y.greaterThan(0), () => { c.assign(sky(d)); }).Else(() => {
        const dist = float(9).div(d.y.negate().max(0.004)), p = d.xz.mul(dist), far = exp(dist.mul(-0.006)), w = wd.mul(0.8).add(0.15);
        const f = (q: N) => mx_noise_float(vec3(q.mul(0.22), T.mul(0.35))).add(mx_noise_float(vec3(q.mul(0.8).add(T.mul(0.3)), T.mul(0.6))).mul(0.35)), e = 0.4, h0 = f(p).toVar(), n = normalize(vec3(h0.sub(f(p.add(vec2(e, 0)))).mul(w), 0.5, h0.sub(f(p.add(vec2(0, e)))).mul(w)).mul(vec3(far, 1, far))), r = reflect(d, n).toVar(); r.y.assign(abs(r.y));
        const fr = pow(float(1).sub(dot(n, d.negate()).max(0)), 4).mul(0.9).add(0.06), deep = mix(mix(vec3(0.02, 0.11, 0.15), vec3(0.05, 0.05, 0.09), dusk), vec3(0.003, 0.008, 0.018), night); c.assign(mix(deep, sky(normalize(r)), fr)); c.addAssign(vec3(0.5).mul(smoothstep(0.75, 1.1, h0.add(wd.mul(0.35)))).mul(wd).mul(far).mul(float(1).sub(night.mul(0.9))));
      });
      return c.mul(0.75).mul(GLOW);
    })(); return m;
  }
  private heaven(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    m.colorNode = Fn(() => {
      const p = normalize(positionLocal).toVar(), a = this.turn, q = vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a)))).toVar(), base = mix(vec3(0.018, 0.034, 0.1), vec3(0.008, 0.014, 0.05), p.y), c = base.mul(mx_noise_float(q.mul(4)).mul(0.35).add(1)).toVar();
      for (const [s, t, r] of [[13, 0.9, 0.2], [26, 0.94, 0.16]]) { const g = q.mul(s), id = floor(g), h = fract(sin(dot(id, vec3(27.1, 61.7, 12.4))).mul(43758.5)), o = vec3(fract(h.mul(91.7)), fract(h.mul(37.3)), fract(h.mul(71.9))).sub(0.5).mul(0.5), l = length(fract(g).sub(0.5).sub(o)); c.addAssign(vec3(1, 0.74, 0.32).mul(smoothstep(r, r * 0.55, l)).mul(smoothstep(t, t + 0.01, h)).mul(0.75)); }
      const el = abs(q.y.sub(q.x.mul(0.43))); c.addAssign(vec3(0.9, 0.62, 0.25).mul(smoothstep(0.006, 0.003, el)).mul(0.5)); void atan; return c.mul(GLOW).mul(1.1);
    })(); return m;
  }

  protected onReset(): void { this.globe.rotation.y = 0; this.spin = 0.2; }
  protected tick(dt: number): void { this.clock.value = (this.clock.value as number) + dt; this.turn.value = (this.turn.value as number) + dt * this.num('stars') * 0.12; this.spin += (0.12 - this.spin) * (1 - Math.exp(-dt * 0.5)); this.globe.rotation.y += this.spin * dt; }
  protected frame(dt: number, _i: FrameInfo): void {
    const k = Math.min(1, dt * 4); this.hour.value = (this.hour.value as number) + (this.num('hour') - (this.hour.value as number)) * k; this.wind.value = (this.wind.value as number) + (this.num('wind') - (this.wind.value as number)) * k;
    this.open += ((this.params.bool('doors') ? 1 : 0) - this.open) * Math.min(1, dt * 3); this.leaves.forEach((l, i) => { l.rotation.y = (i ? 1 : -1) * 1.95 * this.open; }); this.den.update();
  }
}
