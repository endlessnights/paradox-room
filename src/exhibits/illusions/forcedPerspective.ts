import * as THREE from 'three/webgpu';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { depthPull, pull, type Face, type P3 } from '../../science/perspective';
import { EYE, FaceMesh, SpotExhibit, Warped } from './common';
import { doll, type Doll } from './figurine';

const ZF = 1.62, D0 = 1.5, ZE = ZF + D0, LONG = 8.7, BAYS = 8, HW = 0.82, COL = 1.86, TOP = 2.06, TALL = 0.78;

/** A colonnade that looks almost nine metres deep and is about three. */
export class ForcedPerspective extends SpotExhibit {
  private gallery!: Warped; private base!: FaceMesh; private real = 3.1; private built = NaN; private walker!: Doll; private twin!: Doll; private u = 0.02; private dir = 1; private phase = 0; private amp = 0; private last = 0;
  constructor() {
    super({
      id: 'forced-perspective', wing: 'illusions', title: L('Ложная перспектива', 'False perspective'), category: 'exact', size: { w: 2.5, d: 3.6, h: 3.2 }, view: { x: 0, z: ZE, look: 1.5 }, console: { x: 1.75, z: 2.05, rot: -0.35 }, spot: 0.5,
      card: {
        summary: L('Колоннада кажется почти девятиметровой. На самом деле от арки до вазы чуть больше трёх метров, а сама она вам по пояс. Борромини построил такую в римском палаццо Спада в 1653 году.', 'The colonnade looks almost nine metres long. In fact the vase stands just over three metres behind the arch and reaches your waist. Borromini built one like this in the Palazzo Spada in Rome in 1653.'),
        change: L('Меняйте настоящую глубину: с отметки галерея остаётся прежней. Отправьте господина в цилиндре на прогулку.', 'Change the real depth: from the mark the gallery stays the same. Send the gentleman in the top hat for a walk.'),
        observe: L('Уходя вдаль, господин растёт до капителей. Включите двойника: он уменьшается так, как требует обман, и рядом видно, чей рост настоящий.', 'Walking away, the gentleman grows up to the capitals. Switch on his double, who shrinks the way the deception demands, and compare the two.'),
        math: L('Глубина d от глаза сжимается:\nd\' = d / (c + g·d)\nНачало галереи остаётся на месте,\nконец с 10,2 м переезжает на 4,6 м.\nВсё остальное сжимается к глазу:\nпол поднимается, свод опускается', 'Depth d from the eye is compressed:\nd\' = d / (c + g·d)\nThe entrance stays where it is,\nthe end moves from 10.2 m to 4.6 m.\nAll the rest shrinks towards the eye:\nthe floor rises, the vault comes down'),
        limits: L('Обман точен для одного глаза у входа. У Борромини колоннада длиннее, около 8 метров, и кажется примерно 35-метровой. Настоящие тени и блики здесь не подправлены.', 'The deception is exact for one eye at the entrance. Borromini’s colonnade is longer, about 8 metres, and seems to be some 35. Real shadows and highlights are not corrected here.'),
      },
      params: {
        depth: { type: 'number', label: L('Глубина', 'Real depth'), min: 1.2, max: 3.3, default: 3.1, unit: L('м', 'm'), digits: 1 },
        walk: { type: 'bool', label: L('Прогулка', 'Stroll'), default: true },
        place: { type: 'number', label: L('Где он', 'Where he is'), min: 0, max: 1, default: 0, digits: 2 },
        pace: { type: 'number', label: L('Шаг', 'Pace'), min: 0.2, max: 2, default: 0.8, digits: 1 },
        twin: { type: 'bool', label: L('Двойник', 'His double'), default: false },
      },
    });
  }
  protected build(): void {
    const E = ZF - LONG, bay = LONG / BAYS, k = this.kit(), lib = this.ctx.lib;
    // ---- gallery at its apparent size
    for (let j = 0; j < BAYS * 2; j++) for (let i = 0; i < 4; i++) k.surface((i + j) % 2 ? 'marbleWhite' : 'marbleGreen', (u, v) => [-HW - 0.14 + ((i + u) * (2 * HW + 0.28)) / 4, 0.06, ZF - ((j + v) * LONG) / (BAYS * 2)], 3, 3, [0.5, 0.55]);
    const prof: [number, number][] = [[0.15, 0], [0.15, 0.06], [0.135, 0.065], [0.145, 0.085], [0.135, 0.11], [0.12, 0.118], [0.118, 0.14], [0.121, 0.5], [0.116, 1.0], [0.1, COL - 0.2], [0.112, COL - 0.19], [0.112, COL - 0.17], [0.1, COL - 0.16], [0.102, COL - 0.12], [0.135, COL - 0.075], [0.14, COL - 0.06]];
    for (let j = 0; j <= BAYS; j++) for (const s of [-1, 1]) { const z = ZF - 0.16 - j * ((LONG - 0.32) / BAYS); k.block('marbleWhite', 0.32, 0.05, 0.32, [s * HW, 0.06, z], { bevel: 0.006 }); k.lathe('marbleWhite', prof.map(([r, y]) => [r, y + 0.11] as [number, number]), [s * HW, 0, z], { seg: 26 }); k.block('marbleWhite', 0.3, 0.06, 0.3, [s * HW, COL + 0.05, z], { bevel: 0.006 }); k.torus('brass', 0.1065, 0.0075, [s * HW, COL - 0.075, z], { seg: 26, sides: 8 });
      if (s < 0) { const arc: P3[] = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI; arc.push([Math.cos(a) * (HW - 0.12), TOP + 0.14 + Math.sin(a) * (HW - 0.12), z]); } k.tube('marbleWhite', arc, 0.035, { sides: 8 }); } }
    for (const s of [-1, 1]) { for (let j = 0; j < BAYS; j++) { const z = ZF - (j + 0.5) * bay; k.box('marbleWhite', 0.3, 0.12, bay, [s * HW, TOP - 0.02, z], { bevel: 0 }); k.box('marbleWhite', 0.38, 0.035, bay, [s * HW, TOP + 0.06, z], { bevel: 0 }); k.box('plaster', 0.28, 0.06, bay, [s * HW, TOP + 0.1, z], { bevel: 0 }); for (let i = 0; i < 6; i++) k.box('marbleWhite', 0.022, 0.03, 0.06, [s * (HW - 0.17), TOP + 0.028, z - bay / 2 + ((i + 0.5) * bay) / 6], { bevel: 0.002 }); } }
    const R = HW - 0.1; k.surface('plaster', (u, v) => [Math.cos(Math.PI * (1 - u)) * R, TOP + 0.13 + Math.sin(Math.PI * (1 - u)) * R, ZF - v * LONG], 28, BAYS * 4, [2.2, LONG]); k.surface('plasterMid', (u, v) => [Math.cos(Math.PI * u) * (R + 0.05), TOP + 0.13 + Math.sin(Math.PI * u) * (R + 0.05), ZF - v * LONG], 28, BAYS * 4, [2.2, LONG]);
    for (let j = 0; j < BAYS; j++) for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * Math.PI, z = ZF - (j + 0.5) * bay - 0.02, q = k.at(Math.cos(a) * (R - 0.004), TOP + 0.13 + Math.sin(a) * (R - 0.004), z, 0, 0, a + Math.PI / 2); for (const [x, zz, w, d] of [[0, -0.36, 0.3, 0.03], [0, 0.36, 0.3, 0.03], [-0.15, 0, 0.03, 0.75], [0.15, 0, 0.03, 0.75]]) q.box('marbleWhite', w, 0.02, d, [x, 0, zz], { bevel: 0 }); q.lathe('gold', [[0.055, 0], [0.04, 0.018], [0.015, 0.02], [0, 0.028]], [0, 0, 0], { seg: 12 }); }
    // the end: apse, light and statue
    const z1 = E - 0.02, glow = lib.glow(0xffc98a, 0.75); for (let i = 0; i < 1; i++) { k.surface(glow, (u, v) => [(u - 0.5) * 2 * (HW + 0.18), 0.06 + v * (TOP + 0.1), z1 - 0.35], 4, 4); k.surface(glow, (u, v) => { const a = Math.PI * (1 - u); return [Math.cos(a) * (R + 0.04) * v, TOP + 0.12 + Math.sin(a) * (R + 0.04) * v, z1 - 0.35]; }, 20, 2); }
    k.block('marbleGreen', 0.46, 0.5, 0.46, [0, 0.06, z1 - 0.02], { bevel: 0.02 }); k.block('marbleWhite', 0.54, 0.05, 0.54, [0, 0.56, z1 - 0.02], { bevel: 0.012 });
    k.lathe('marbleBlack', [[0.12, 0], [0.12, 0.03], [0.05, 0.07], [0.045, 0.12], [0.13, 0.2], [0.2, 0.34], [0.21, 0.48], [0.17, 0.6], [0.1, 0.68], [0.09, 0.74], [0.15, 0.82], [0.16, 0.85], [0.12, 0.85]], [0, 0.61, z1 - 0.02], { seg: 36 }); for (const s of [-1, 1]) k.tube('gold', [[s * 0.195, 1.05, z1], [s * 0.3, 1.12, z1], [s * 0.27, 1.26, z1], [s * 0.12, 1.28, z1]], 0.016, { smooth: 16 }); k.sphere('gold', 0.1, [0, 1.5, z1 - 0.02], 20);
    const g = k.build('gallery'); this.root.add(g); this.gallery = new Warped(g);
    // ---- facade, true size
    const f = this.kit(); this.markSpot(f); const zf = ZF + 0.07, W = 1.22, H = 3.1, shape = new THREE.Shape(), hole = new THREE.Path(), r = R - 0.02, sp = TOP + 0.13; shape.moveTo(-W, 0); shape.lineTo(W, 0); shape.lineTo(W, H); shape.lineTo(-W, H); shape.closePath(); hole.moveTo(-r, 0.06); hole.lineTo(-r, sp); hole.absarc(0, sp, r, Math.PI, 0, true); hole.lineTo(r, 0.06); hole.closePath(); shape.holes.push(hole);
    f.extrude('marbleWhite', shape, 0.13, [0, 0, ZF + 0.005], { bevel: 0.008, curve: 40 }); f.block('marbleBlack', 2 * W + 0.1, 0.06, 0.34, [0, 0, zf + 0.06], { bevel: 0.01 });
    const arch: P3[] = [[-r - 0.035, 0.06, zf + 0.075]]; for (let i = 0; i <= 28; i++) { const a = Math.PI * (1 - i / 28); arch.push([Math.cos(a) * (r + 0.035), sp + Math.sin(a) * (r + 0.035), zf + 0.075]); } arch.push([r + 0.035, 0.06, zf + 0.075]); f.tube('brass', arch, 0.016, { sides: 10 });
    for (const s of [-1, 1]) { f.block('marbleGreen', 0.26, 0.3, 0.06, [s * (W - 0.18), 0.06, zf + 0.09], { bevel: 0.01 }); f.block('marbleGreen', 0.2, 2.2, 0.035, [s * (W - 0.18), 0.36, zf + 0.08], { bevel: 0.008 }); f.block('marbleWhite', 0.27, 0.09, 0.07, [s * (W - 0.18), 2.56, zf + 0.085], { bevel: 0.016 }); f.box('brass', 0.22, 0.012, 0.045, [s * (W - 0.18), 2.54, zf + 0.085]); }
    f.box('marbleWhite', 2 * W + 0.12, 0.08, 0.24, [0, H, zf + 0.02], { bevel: 0.018 }); f.box('marbleWhite', 2 * W + 0.04, 0.05, 0.19, [0, H - 0.06, zf + 0.02], { bevel: 0.01 });
    f.collider('box', [0, 1.5, -0.05], [2 * HW + 0.5, 3, 3.4]); f.collider('box', [0, 1.5, zf], [2 * W, 3, 0.2]);
    for (const s of [-1, 1]) f.rod('brass', [s * (HW - 0.1), 0.72, zf + 0.1], [s * (HW - 0.1) * 0.02, 0.6, zf + 0.12], 0.014, 14); f.sphere('brass', 0.024, [0, 0.6, zf + 0.12], 16); this.addKit(f);
    // ---- masonry that carries the rising floor
    const a = -HW - 0.16, b = HW + 0.16; const q: Face[] = [{ tag: 0, p: [[b, 0, ZF], [b, 0, E - 0.4], [b, 0.061, E - 0.4], [b, 0.061, ZF]] }, { tag: 1, p: [[a, 0, E - 0.4], [a, 0, ZF], [a, 0.061, ZF], [a, 0.061, E - 0.4]] }, { tag: 2, p: [[b, 0, E - 0.4], [a, 0, E - 0.4], [a, 0.061, E - 0.4], [b, 0.061, E - 0.4]] }];
    this.base = new FaceMesh(q, lib.get('plasterMid'), undefined, (p, fc) => [fc.tag === 2 ? p[0] : p[2] * 0.35, p[1] > 0.01 ? 0.8 : 0]); this.add(this.base.mesh);
    const m = (h: number, ro = 0.5, me = 0) => lib.solid(h, ro, me); const mk = (c: number) => doll(() => this.kit(), m(c), lib.get('brass'), m(0xd9a988), m(0x15161b)); this.walker = mk(0x9c1f18); this.twin = mk(0x1d4780); this.walker.group.scale.setScalar(TALL); this.root.add(this.walker.group, this.twin.group); this.twin.group.visible = false;
    this.real = this.num('depth'); this.shape();
  }
  private get map(): { g: number; c: number } { return depthPull(D0, D0 + LONG, D0 + this.real); }
  private shape(): void { this.built = this.real; const { g, c } = this.map, e: P3 = [0, EYE, ZE], f = pull(e, [0, 0, -g], c); this.gallery.pull(e, [0, 0, -g], c); this.base.update((p) => { const q = f([p[0], 0.061, p[2]]); return p[1] > 0.01 ? q : [q[0], 0, q[2]]; }); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'twin') this.twin.group.visible = !!v; if (k === 'place' && !this.params.bool('walk')) this.u = this.num('place'); }
  protected onReset(): void { this.u = 0.02; this.dir = 1; this.twin.group.visible = false; }
  protected getState(): unknown { return { u: +this.u.toFixed(3), d: this.dir }; }
  protected setState(s: any): void { if (Number.isFinite(s?.u)) this.u = s.u; if (s?.d) this.dir = s.d; }
  protected tick(dt: number): void {
    const p = this.num('pace'), was = this.u; if (this.params.bool('walk')) { this.u += (this.dir * dt * p * 0.8) / LONG; if (this.u > 1) { this.u = 1; this.dir = -1; } if (this.u < 0) { this.u = 0; this.dir = 1; } } else this.u += (this.num('place') - this.u) * (1 - Math.exp(-4 * dt));
    const v = Math.abs(this.u - was) * LONG; this.phase += v * 9; this.last = this.params.bool('walk') ? this.dir : Math.abs(this.num('place') - this.u) > 0.004 ? Math.sign(this.num('place') - this.u) : 0; this.amp += ((v > 1e-4 ? 1 : 0) - this.amp) * (1 - Math.exp(-8 * dt));
  }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); this.real += (this.num('depth') - this.real) * (1 - Math.exp(-5 * dt)); if (Math.abs(this.real - this.num('depth')) < 0.002) this.real = this.num('depth'); if (this.real !== this.built) this.shape();
    const { g, c } = this.map, f = pull([0, EYE, ZE], [0, 0, -g], c), z = ZF - 0.35 - this.u * (LONG - 1.0), both = this.params.bool('twin'); const to = this.last > 0 ? Math.PI : 0;
    for (const [d, x, tw] of [[this.walker, both ? -0.26 : 0, 0], [this.twin, 0.26, 1]] as const) { const q = f([x, 0.062, z]), G = d.group; G.position.set(q[0], q[1] + Math.abs(Math.sin(this.phase)) * 0.012 * this.amp, q[2]); if (tw) G.scale.setScalar(TALL * 1.55 * ((ZE - q[2]) / (ZE - z))); const e = ((((to - G.rotation.y + Math.PI) % 6.2832) + 6.2832) % 6.2832) - Math.PI; G.rotation.y += e * (1 - Math.exp(-6 * dt)); d.stride(this.phase + tw, this.amp); }
  }
}
