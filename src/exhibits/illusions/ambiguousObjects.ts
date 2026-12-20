import * as THREE from 'three/webgpu';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Lines } from '../../visual/lines';
import type { P3 } from '../../science/perspective';
import { OUTLINES, rim } from '../../science/sugihara';
import { EYE, PlaneMirror, SpotExhibit } from './common';

const ZE = 1.25, ZM = -0.56, H = 1.02, R = 0.2, WALL = 0.17, N = 120, TAU = Math.PI * 2;
const PAIRS: Record<string, [string, string]> = { round: ['circle', 'diamond'], arrow: ['right', 'left'], heart: ['heart', 'heart'], star: ['star', 'hexagon'] };

/** Cylinders that are round in the room and square in the mirror. */
export class AmbiguousObjects extends SpotExhibit {
  private table = new THREE.Group(); private body!: THREE.Mesh; private inner!: THREE.Mesh; private lip!: THREE.Mesh; private legs: THREE.Mesh[] = []; private mirror!: PlaneMirror; private frameM = new THREE.Group(); private trick = 1; private made = ''; private sight!: Lines; private outer: P3[] = [];
  constructor() {
    super({
      id: 'ambiguous-objects', wing: 'illusions', title: L('Двуликие предметы', 'Two-faced objects'), category: 'exact', size: { w: 1.5, d: 1.4, h: 2.1 }, view: { x: 0, z: ZE, look: 1.12 }, console: { x: 1.15, z: 0.6, rot: -0.5 }, spot: 0.5,
      card: {
        summary: L('Круглая банка в зеркале становится квадратной, а стрелка и после поворота на пол-оборота смотрит вправо. Это твёрдые предметы, зеркало честное.', 'A round tin turns square in the mirror, and an arrow still points to the right after half a turn. The objects are solid and the mirror is honest.'),
        change: L('Выберите предмет и медленно крутите столик маховичком. Ручка «Хитрость» превращает край в обычный плоский.', 'Choose an object and turn the table slowly with the hand wheel. The knob “Trick” turns the rim into an ordinary flat one.'),
        observe: L('Сбоку видно, что край волнистый: он поднимается и опускается ровно настолько, чтобы из двух мест казаться двумя плоскими фигурами.', 'From the side you can see that the rim is wavy: it rises and falls just enough to look like two different flat figures from two places.'),
        math: L('Луч глаза E через точку A фигуры 1,\nлуч отражённого глаза E′ через точку B\nфигуры 2. При одинаковом x лучи лежат\nв одной плоскости и пересекаются:\ns = D / (zA − zB + D),  D = zE′ − zE\nP = E + s·(A − E)', 'The ray of eye E through point A of\nfigure 1 and the ray of the mirrored\neye E′ through B of figure 2 share a\nplane when x is equal, so they meet:\ns = D / (zA − zB + D),  D = zE′ − zE\nP = E + s·(A − E)'),
        limits: L('Точно для одного глаза над отметкой. Идею придумал Кокити Сугихара, здесь края посчитаны заново для вашего роста. Посетителя в зеркале нет.', 'Exact for one eye above the mark. The idea is by Kokichi Sugihara; the rims here are computed afresh for this eye height. The visitor is missing from the mirror.'),
      },
      params: {
        shape: { type: 'enum', label: L('Предмет', 'Object'), default: 'round', options: [{ value: 'round', label: L('банка', 'tin') }, { value: 'arrow', label: L('стрелка', 'arrow') }, { value: 'heart', label: L('сердце', 'heart') }, { value: 'star', label: L('звезда', 'star') }] },
        turn: { type: 'number', label: L('Столик', 'Turntable'), min: 0, max: 360, default: 0, unit: '°', digits: 0 },
        trick: { type: 'number', label: L('Хитрость', 'Trick'), min: 0, max: 1, default: 1, digits: 2 },
        sight: { type: 'bool', label: L('Лучи', 'Sight lines'), default: false },
        half: { type: 'action', label: L('Пол-оборота', 'Half a turn'), color: 0xb3261c },
      },
    });
  }
  private ang = 0;
  protected build(): void {
    const k = this.kit(); this.markSpot(k);
    k.plinth(0.36, 0.72, [0, 0, 0], { body: 'marbleGreen', top: 'marbleBlack' }); k.label(L('ЧТО В ЗЕРКАЛЕ?', 'WHAT IS IN THE MIRROR?'), [0, 0.42, 0.345], 0.036, { font: 'serif', weight: 700 });
    // the mirror on its own stand
    const W = 1.16, Y = 1.22, HM = 1.06; for (const s of [-1, 1]) { k.box('walnutGloss', 0.07, HM + 0.14, 0.06, [s * (W / 2 + 0.035), Y, ZM - 0.02], { bevel: 0.016, grain: 'y' }); k.box('walnutGloss', W, 0.07, 0.06, [0, Y + s * (HM / 2 + 0.035), ZM - 0.02], { bevel: 0.016, grain: 'x' }); k.box('brass', 0.008, HM, 0.012, [s * (W / 2 - 0.002), Y, ZM + 0.008], { bevel: 0.002 }); k.box('brass', W, 0.008, 0.012, [0, Y + s * (HM / 2 - 0.002), ZM + 0.008], { bevel: 0.002 }); k.block('walnutGloss', 0.07, Y - HM / 2 - 0.1, 0.06, [s * (W / 2 + 0.035), 0.04, ZM - 0.02], { bevel: 0.008 }); k.block('walnutGloss', 0.1, 0.05, 0.5, [s * (W / 2 + 0.035), 0, ZM - 0.02], { bevel: 0.014 }); k.sphere('brass', 0.03, [s * (W / 2 + 0.035), Y + HM / 2 + 0.1, ZM - 0.02], 20); }
    k.box('walnut', W + 0.02, HM + 0.02, 0.02, [0, Y, ZM - 0.035], { bevel: 0.004 }); k.box('walnutGloss', W, 0.06, 0.05, [0, 0.4, ZM - 0.02], { bevel: 0.012 }); k.collider('box', [0, 0.95, ZM], [W + 0.2, 1.9, 0.12]); this.addKit(k);
    // turntable
    const b = this.kit(); b.lathe('brass', [[0.285, 0.005], [0.29, 0.012], [0.285, 0.026], [0.262, 0.032], [0.258, 0.028]], [0, 0, 0], { seg: 72 }); b.lathe('marbleWhite', [[0.258, 0.028], [0, 0.028]], [0, 0, 0], { seg: 72 }); b.lathe('brassDark', [[0.1, 0], [0.1, 0.006], [0.28, 0.006]], [0, 0, 0], { seg: 48 }); for (let i = 0; i < 24; i++) { const a = (i * TAU) / 24; b.cyl('black', i % 6 ? 0.003 : 0.006, 0.002, [Math.sin(a) * 0.245, 0.0285, Math.cos(a) * 0.245], { seg: 12 }); } this.table.add(b.build('turntable')); this.table.position.y = 0.735; this.add(this.table);
    const lib = this.ctx.lib, g = () => new THREE.BufferGeometry(); this.body = new THREE.Mesh(g(), lib.get('enamelRed')); this.inner = new THREE.Mesh(g(), lib.get('ivory')); this.lip = new THREE.Mesh(g(), lib.get('ivory')); for (const m of [this.body, this.inner, this.lip]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.table.add(m); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 10), lib.get('brass')); m.castShadow = true; this.legs.push(m); this.table.add(m); }
    this.handWheel([0.31, 0.75, 0.24], L('крутить столик', 'turn the table'), (d) => this.params.set('turn', (((this.num('turn') + (d * 180) / Math.PI) % 360) + 360) % 360), 0.45, 0.06);
    this.sight = new Lines(60, { width: 0.0035, additive: false }); this.add(this.sight.mesh);
    this.glow(0xffe2bd, 1.1, 1.6, [0.25, 1.95, -0.42]); this.frameM.position.set(0, Y, ZM); this.add(this.frameM); this.mirror = new PlaneMirror(this.frameM, W, HM, 0.9, 0xeef3f1, this.root); this.shape();
  }
  private shape(): void {
    const key = this.params.str('shape'), [a, b] = PAIRS[key]; this.made = `${key}/${this.trick.toFixed(3)}`; const e1: P3 = [0, EYE, ZE], e2: P3 = [0, EYE, 2 * ZM - ZE], y0 = this.table.position.y;
    const curve = (k: number): P3[] => { const c = rim(e1, e2, H, OUTLINES[a], OUTLINES[b], R, N, k), q: P3[] = []; c.p.forEach((p, i) => { const f = c.a[i], v: P3 = [f[0] + (p[0] - f[0]) * this.trick, f[1] + (p[1] - f[1]) * this.trick - y0, f[2] + (p[2] - f[2]) * this.trick], l = q[q.length - 1]; if (!l || Math.hypot(v[0] - l[0], v[1] - l[1], v[2] - l[2]) > 1e-5) q.push(v); }); const z = q[q.length - 1]; if (Math.hypot(z[0] - q[0][0], z[2] - q[0][2]) < 1e-5) q.pop(); return q; };
    const o = curve(1); this.outer = o; let cx = 0, cz = 0; for (const p of o) { cx += p[0] / o.length; cz += p[2] / o.length; } const n = o.length, nor = o.map((p, i): [number, number] => { const l = o[(i + n - 1) % n], r = o[(i + 1) % n]; let x = -(r[2] - l[2]), z = r[0] - l[0]; const d = Math.hypot(x, z) || 1; return [x / d, z / d]; });
    let area = 0; for (let i = 0; i < n; i++) { const p = o[i], q = o[(i + 1) % n]; area += p[0] * q[2] - q[0] * p[2]; } const sg = area > 0 ? -1 : 1, T = 0.0055, q: P3[] = o.map((p, i) => [p[0] - sg * nor[i][0] * T, p[1], p[2] - sg * nor[i][1] * T]);
    // walls with their own normals on both sides of every corner
    const wall = (c: P3[], out: number): THREE.BufferGeometry => { const P: number[] = [], M: number[] = [], I: number[] = []; for (let i = 0; i < n; i++) { const p = c[i], r = c[(i + 1) % n]; const face = (u: P3, v: P3): [number, number] => { const x = -(v[2] - u[2]) * sg * out, z = (v[0] - u[0]) * sg * out, d = Math.hypot(x, z) || 1; return [x / d, z / d]; }, f = face(p, r), soft = (g: [number, number]): [number, number] => (g[0] * f[0] + g[1] * f[1] > 0.86 ? [g[0] + f[0], g[1] + f[1]] : f), l = soft(face(c[(i + n - 1) % n], p)), m = soft(face(r, c[(i + 2) % n])), k = P.length / 3; for (const [v, w] of [[p, l], [r, m]] as [P3, [number, number]][]) { const d = Math.hypot(...w); P.push(v[0], v[1], v[2], v[0], v[1] - WALL, v[2]); M.push(w[0] / d, 0, w[1] / d, w[0] / d, 0, w[1] / d); } if (sg * out > 0) I.push(k, k + 1, k + 3, k, k + 3, k + 2); else I.push(k, k + 3, k + 1, k, k + 2, k + 3); } return geo(P, M, I); };
    const geo = (P: number[], M: number[], I: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.filter((_, i) => i % 3 !== 2), 2)); g.setIndex(I); return g; };
    const P: number[] = [], M: number[] = [], I: number[] = []; for (const [s, d] of [[1, 0], [-1, WALL]]) { const k = P.length / 3; for (let i = 0; i < n; i++) { P.push(o[i][0], o[i][1] - d + s * 0.0004, o[i][2], q[i][0], q[i][1] - d + s * 0.0004, q[i][2]); M.push(0, s, 0, 0, s, 0); const u = k + 2 * i, v = k + 2 * ((i + 1) % n); if (s * sg > 0) I.push(u, v, v + 1, u, v + 1, u + 1); else I.push(u, v + 1, v, u, u + 1, v + 1); } }
    for (const [m, g] of [[this.body, wall(o, 1)], [this.inner, wall(q, -1)], [this.lip, geo(P, M, I)]] as [THREE.Mesh, THREE.BufferGeometry][]) { m.geometry.dispose(); m.geometry = g; }
    this.legs.forEach((m, i) => { const p = q[Math.round(((i + 0.25) / 3) * n) % n], t = p[1] - WALL + 0.02; m.scale.y = t - 0.028; m.position.set(p[0] + (cx - p[0]) * 0.02, (t + 0.028) / 2, p[2] + (cz - p[2]) * 0.02); });
  }
  protected onAction(k: string): void { if (k === 'half') this.params.set('turn', (this.num('turn') + 180) % 360); }
  protected getState(): unknown { return undefined; }
  protected frame(dt: number, i: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-5 * dt); this.trick += (this.num('trick') - this.trick) * k; if (Math.abs(this.trick - this.num('trick')) < 0.002) this.trick = this.num('trick'); if (this.made !== `${this.params.str('shape')}/${this.trick.toFixed(3)}`) this.shape();
    const d = ((((this.num('turn') - this.ang + 180) % 360) + 360) % 360) - 180; this.ang += Math.abs(d) < 0.05 ? d : (d === -180 ? 180 : d) * (1 - Math.exp(-3 * dt)); this.table.rotation.y = (this.ang * Math.PI) / 180;
    const on = this.params.bool('sight'); this.sight.mesh.visible = on; if (on) { const a = this.table.rotation.y, c = Math.cos(a), s = Math.sin(a), n = this.outer.length; this.sight.begin(); for (let j = 0; j < 8; j++) { const p = this.outer[Math.round((j / 8) * n) % n], x = p[0] * c + p[2] * s, z = p[2] * c - p[0] * s, y = p[1] + 0.735, t = (ZM - z) / (2 * ZM - ZE - z); this.sight.color(0xffb52e).move(0, EYE, ZE).to(x, y, z); this.sight.color(0x3fb6ff).move(x, y, z).to(x * (1 - t), y + (EYE - y) * t, ZM + 0.004).to(0, EYE, ZE); } this.sight.end(); }
    if (i.distance < 9) this.mirror.render(this.ctx.renderer, this.ctx.scene, this.ctx.camera);
  }
  protected onDispose(): void { this.mirror?.dispose(); }
}
