import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, L10n, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Lines } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { wavelengthColor } from '../../visual/color';
import { coherentSum, criticalAngle, halfDisc, indexOf, lensShape, place, polygon, prismMinimum, prismOutline, ray, rod, trace, type Glass, type Ray, type ScreenHit, type Surface } from '../../science/rays2d';
import { breadboard, foot, rigParts, ringMount, solidGlass, tablePlane, whiteSet } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { texture, uv, vec2, vec3, float, smoothstep, abs, uniform, exp } = TSL;
const TY = 0.86, H = 0.074, BY = TY + H, W = 3.6, D = 1.9, RACK = -0.585, SLOT_Z = -0.765, DEG = Math.PI / 180, S = 0.17, LH = 0.075, SW = 0.3, CELLS = 256, BLOCK = 0.11, ROD = 0.0125;
const FIBRE: [number, number][] = [[0.06, 0], [0.34, 1.1], [0.34, -1.1], [0.06, 0]];
type Id = 'laser' | 'lamp' | 'mirrorA' | 'mirrorB' | 'concave' | 'prismA' | 'prismB' | 'lensA' | 'lensB' | 'lensC' | 'block' | 'splitter' | 'polA' | 'polB' | 'grating' | 'screen' | 'fibre';
type Place = [x: number, z: number, a: number];
interface Part { id: Id; g: THREE.Bone; x: number; z: number; a: number; tx: number; tz: number; ta: number; park: Place; axis: number; spin: THREE.Bone | null; shape: () => Surface[] }
interface Layout { at: Partial<Record<Id, Place>>; rays: number; width: number; focus?: number; axis?: [number, number] }
const SLOTS: { id: Id; w: number; name: L10n }[] = [
  { id: 'laser', w: 0.11, name: L('ЛАЗЕР', 'LASER') }, { id: 'lamp', w: 0.14, name: L('ЛАМПА', 'LAMP') }, { id: 'prismA', w: 0.18, name: L('ПРИЗМА', 'PRISM') }, { id: 'prismB', w: 0.18, name: L('ПРИЗМА', 'PRISM') },
  { id: 'lensA', w: 0.1, name: L('ЛИНЗА +', 'LENS +') }, { id: 'lensB', w: 0.1, name: L('ЛИНЗА +', 'LENS +') }, { id: 'lensC', w: 0.1, name: L('ЛИНЗА −', 'LENS −') }, { id: 'block', w: 0.14, name: L('ПОЛУДИСК', 'HALF DISC') },
  { id: 'mirrorA', w: 0.1, name: L('ЗЕРКАЛО', 'MIRROR') }, { id: 'mirrorB', w: 0.1, name: L('ЗЕРКАЛО', 'MIRROR') }, { id: 'concave', w: 0.11, name: L('ВОГНУТОЕ', 'CONCAVE') }, { id: 'splitter', w: 0.1, name: L('ДЕЛИТЕЛЬ', 'SPLITTER') },
  { id: 'polA', w: 0.1, name: L('ПОЛЯР. 1', 'POLAR. 1') }, { id: 'polB', w: 0.1, name: L('ПОЛЯР. 2', 'POLAR. 2') }, { id: 'grating', w: 0.1, name: L('РЕШЁТКА', 'GRATING') }, { id: 'screen', w: 0.09, name: L('ЭКРАН', 'SCREEN') }, { id: 'fibre', w: 0.74, name: L('СВЕТОВОД', 'LIGHT GUIDE') }];

/** A laboratory table on which every beam is really traced through every surface. */
export class OpticalBench extends Experiment {
  private parts = new Map<Id, Part>(); private parkAt = new Map<Id, Place>(); private lines!: Lines; private glass = solidGlass(0x9fd6cc, { body: 0.06, rim: 0.5 });
  private spots = new THREE.DataTexture(new Float32Array(CELLS * 4), CELLS, 1, THREE.RGBAFormat, THREE.FloatType); private cells = new Float32Array(CELLS * 4);
  private display!: Screen; private hits = 0; private dirty = true; private touched = false; private lensBody = new Map<Id, THREE.Group>();
  private white = whiteSet(48); private info = { inside: NaN, outside: NaN, rays: 0, paths: 0, delta: 0 }; private leds = { laser: uniform(0), lamp: uniform(0) };

  constructor() {
    super({
      id: 'optical-bench', wing: 'optics', title: L('Оптический стол', 'The optical bench'), category: 'exact', size: { w: 3.9, d: 2.2, h: 2.0 }, spot: 0.35, sound: { kind: 'hum', gain: 0.12, pitch: 1.2 }, console: { x: 2.4, z: 1.2, rot: -0.55 }, view: { x: -0.2, z: 1.75, look: 0.95 },
      card: {
        summary: L('Призмы, линзы и зеркала лежат на столе: берите и ставьте как хотите. Каждый луч честно просчитан через каждую грань стекла.', 'Prisms, lenses and mirrors lie on the table: take them and place them as you like. Every ray is honestly traced through every face of the glass.'),
        change: L('Тащите детали мышью, колесом поворачивайте (Ctrl: точно). Полка у дальнего края служит складом, детали на ней не работают. Готовые схемы выбирает ручка «Опыт».', 'Drag the parts, turn them with the wheel (Ctrl for fine). The rack at the far edge is storage: parts on it are out of play. The “Set-up” knob lays out ready experiments.'),
        observe: L('Синий свет преломляется сильнее красного, поэтому призма раскладывает белый луч. Поверните полудиск в опыте «отражение»: после критического угла луч перестаёт выходить из стекла совсем.', 'Blue light bends more than red, so the prism unfolds the white beam. Turn the half disc in the “total refl.” set-up: past the critical angle no light leaves the glass at all.'),
        math: L('n₁·sin α = n₂·sin β        (Снеллиус)\nsin α_кр = 1/n\n1/f = (n − 1)(1/R₁ − 1/R₂ + …)\nd·(sin β − sin α) = m·λ     (решётка)\nI = I₀·cos²θ               (Малюс)\nn(λ): формула Зельмейера', 'n₁·sin α = n₂·sin β           (Snell)\nsin α_c = 1/n\n1/f = (n − 1)(1/R₁ − 1/R₂ + …)\nd·(sin β − sin α) = m·λ     (grating)\nI = I₀·cos²θ                  (Malus)\nn(λ): Sellmeier formula'),
        limits: L('Лучи живут в одной плоскости. В чистом воздухе луч сбоку не виден: представьте лёгкий туман. Слабые лучи показаны ярче, чем на самом деле. Не ставьте стёкла одно в другое.', 'The rays live in one plane. In clean air a beam is invisible from the side: imagine a light mist. Faint rays are drawn brighter than they are. Do not push one glass into another.'),
      },
      params: {
        preset: { type: 'enum', label: L('Опыт', 'Set-up'), default: 'dispersion', options: [
          { value: 'dispersion', label: L('спектр', 'spectrum') }, { value: 'recombine', label: L('снова белый', 'white again') }, { value: 'focus', label: L('фокус', 'focus') }, { value: 'telescope', label: L('телескоп', 'telescope') }, { value: 'tir', label: L('отражение', 'total refl.') },
          { value: 'fibre', label: L('световод', 'light guide') }, { value: 'michelson', label: L('интерфером.', 'interferom.') }, { value: 'malus', label: L('поляризация', 'polarisers') }, { value: 'grating', label: L('решётка', 'grating') }, { value: 'free', label: L('свободно', 'free') }] },
        glass: { type: 'enum', label: L('Стекло', 'Glass'), default: 'sf10', options: [{ value: 'bk7', label: L('крон', 'crown') }, { value: 'sf10', label: L('флинт', 'flint') }, { value: 'silica', label: L('кварц', 'silica') }, { value: 'water', label: L('вода', 'water') }, { value: 'diamond', label: L('алмаз', 'diamond') }] },
        nm: { type: 'number', label: L('Лазер', 'Laser'), min: 405, max: 690, default: 532, step: 1, unit: L('нм', 'nm'), digits: 0 },
        rays: { type: 'number', label: L('Лучей', 'Rays'), min: 1, max: 13, default: 3, step: 1, digits: 0 },
        width: { type: 'number', label: L('Ширина пучка', 'Beam width'), min: 0, max: 130, default: 5, step: 1, unit: L('мм', 'mm'), digits: 0 },
        focus: { type: 'number', label: L('Фокус линзы', 'Focal length'), min: 0.15, max: 0.9, default: 0.45, unit: L('м', 'm'), digits: 2 },
        grooves: { type: 'number', label: L('Решётка', 'Grating'), min: 100, max: 1200, default: 600, step: 10, unit: L('1/мм', '/mm'), digits: 0 },
        partial: { type: 'bool', label: L('Слабые лучи', 'Faint rays'), default: true },
      },
    });
  }
  private get kind(): Glass { return this.params.str('glass') as Glass; }

  // ------------------------------------------------------------ set-ups
  private layout(name: string): Layout {
    const n = indexOf(this.kind, 550), dev = prismMinimum(Math.min(1.9, n), 60 * DEG).deviation, ex = S / 4, ey = -S / (4 * Math.sqrt(3)); // middle of the right face; the left one is mirrored
    const rot = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    switch (name) {
      case 'dispersion': { const px = -0.42, pz = -0.2, a = dev / 2, far = Math.min(1.5, 0.9 / Math.sin(a)), b = Math.min(1.1, 0.95 / Math.sin(a)); return { rays: 3, width: 5, at: { lamp: [px - ex - b * Math.cos(a), pz + ey + b * Math.sin(a), -a], prismA: [px, pz, 0], screen: [px + ex + far * Math.cos(a) - 0.04 * Math.sin(a), pz + ey + far * Math.sin(a) + 0.04 * Math.cos(a), a] } }; }
      case 'recombine': {
        const f = 0.3, zc = -0.3, p = rot(ex, ey, -dev / 2), q = rot(-ex, ey, -dev / 2), px = -0.575 - p[0], pz = zc - p[1], l = Math.min(0.95, 0.95 / Math.sin(dev)), x = px + q[0], z = pz + q[1], c = Math.cos(dev), s = Math.sin(dev);
        return { rays: 3, width: 6, focus: f, at: { lamp: [x - l * c, z + l * s, -dev], prismA: [px, pz, -dev / 2], lensA: [0, zc, 0], prismB: [-px, pz, dev / 2], screen: [-x + l * c, z + l * s, dev] } };
      }
      case 'focus': return { rays: 7, width: 100, focus: 0.45, at: { laser: [-1.45, 0.3, 0], lensA: [-0.75, 0.3, 0], concave: [0.12, 0.3, 9 * DEG], lamp: [-1.45, -0.28, 0], lensC: [-0.75, -0.28, 0], screen: [1.3, -0.28, 0] } };
      case 'telescope': return { rays: 9, width: 100, focus: 0.75, at: { laser: [-1.5, 0.1, 0], lensA: [-0.85, 0.1, 0], lensB: [0.15, 0.1, 0], screen: [1.3, 0.1, 0] } };
      case 'tir': { const a = Math.min(38 * DEG, criticalAngle(n, 1) - 2.5 * DEG), o = Math.asin(Math.min(0.999, n * Math.sin(a))) - a; return { rays: 1, width: 0, at: { laser: [-1.25, 0.12, 0], block: [-0.25, 0.12, -a], screen: [-0.25 + 1.05 * Math.cos(o), 0.12 + 1.05 * Math.sin(o), o] } }; }
      case 'fibre': return { rays: 3, width: 8, at: { laser: [-1.2, -0.058, 8 * DEG], fibre: [-0.1, 0.22, 0], screen: [0.95, 0.4, 0] } };
      case 'michelson': return { rays: 1, width: 0, at: { laser: [-1.3, 0.12, 0], splitter: [-0.2, 0.12, 45 * DEG], mirrorA: [0.75, 0.12, 0], mirrorB: [-0.2, -0.4, -90 * DEG], screen: [-0.2, 0.7, 90 * DEG] } };
      case 'malus': return { rays: 1, width: 0, axis: [90 * DEG, 30 * DEG], at: { laser: [-1.3, 0.15, 0], polA: [-0.5, 0.15, 0], polB: [0.2, 0.15, 0], screen: [1.1, 0.15, 0] } };
      case 'grating': { const a = Math.asin(Math.min(0.9, 550e-6 * this.num('grooves'))); return { rays: 3, width: 4, at: { lamp: [-1.35, 0.15, 0], grating: [-0.55, 0.15, 0], screen: [-0.55 + 0.95 * Math.cos(a), Math.min(0.8, 0.15 + 0.95 * Math.sin(a)), a] } }; }
      default: return { rays: 3, width: 8, at: { lamp: [-1.4, 0.3, 0], laser: [-1.4, -0.2, 0] } };
    }
  }
  private lay(name: string, params: boolean, now = false): void {
    const l = this.layout(name); this.touched = false;
    if (params) { this.params.set('rays', l.rays); this.params.set('width', l.width); if (l.focus) this.params.set('focus', l.focus); }
    for (const p of this.parts.values()) { [p.tx, p.tz, p.ta] = l.at[p.id] ?? p.park; if (now) { p.x = p.tx; p.z = p.tz; p.a = p.ta; } }
    if (l.axis) { this.parts.get('polA')!.axis = l.axis[0]; this.parts.get('polB')!.axis = l.axis[1]; } this.dirty = true;
  }

  // ------------------------------------------------------------ building
  protected build(): void {
    const k = this.kit(); this.table(k); this.rack(k); this.gantry(k); this.addKit(k); this.add(tablePlane(W - 0.1, D - 0.1, breadboard(), TY + 0.0008));
    this.spots.minFilter = this.spots.magFilter = THREE.LinearFilter; this.spots.needsUpdate = true; this.defer(() => this.spots.dispose());
    this.makeParts(); this.lines = new Lines(9000, { width: 0.0042, minPx: 1.3 }); this.add(this.lines.mesh);
    this.lay(this.params.str('preset'), false, true);
  }
  private table(k: ModelKit): void {
    k.block('steelDark', W - 0.06, 0.1, D - 0.06, [0, TY - 0.1, 0], { bevel: 0.004 });
    for (const s of [-1, 1]) {
      k.box('walnutGloss', W + 0.06, 0.15, 0.05, [0, TY - 0.062, s * (D / 2)], { bevel: 0.012, grain: 'x' }); k.box('walnutGloss', 0.05, 0.15, D - 0.05, [s * (W / 2 + 0.005), TY - 0.062, 0], { bevel: 0.012, grain: 'z' });
      k.box('brass', W - 0.1, 0.006, 0.006, [0, TY - 0.1, s * (D / 2 + 0.026)], { bevel: 0.001 }); k.box('brass', 0.006, 0.006, D - 0.14, [s * (W / 2 + 0.031), TY - 0.1, 0], { bevel: 0.001 });
      for (const u of [-1, 1]) { k.box('brass', 0.12, 0.158, 0.058, [s * (W / 2 - 0.03), TY - 0.062, u * (D / 2)], { bevel: 0.01 }); k.box('brass', 0.058, 0.158, 0.12, [s * (W / 2 + 0.005), TY - 0.062, u * (D / 2 - 0.03)], { bevel: 0.01 }); for (const v of [-1, 1]) k.screw([s * (W / 2 - 0.03) + v * 0.035, TY - 0.062, u * (D / 2 + 0.029)], [(u * Math.PI) / 2, 0, 0], 0.008, 'steel'); }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // pneumatic isolators
      const x = sx * (W / 2 - 0.34), z = sz * (D / 2 - 0.3);
      k.lathe('steelDark', [[0.17, 0], [0.17, 0.02], [0.155, 0.035], [0.13, 0.04]], [x, 0, z], { seg: 36 }); k.lathe('enamelBlack', [[0.125, 0.04], [0.13, 0.06], [0.13, 0.5], [0.12, 0.53], [0.09, 0.54]], [x, 0, z], { seg: 36 });
      for (const y of [0.1, 0.44]) k.lathe('brass', [[0.129, y], [0.136, y + 0.005], [0.136, y + 0.025], [0.129, y + 0.03]], [x, 0, z], { seg: 36 });
      k.lathe('rubber', [[0.088, 0.54], [0.1, 0.56], [0.088, 0.58], [0.1, 0.6], [0.088, 0.62]], [x, 0, z], { seg: 30 }); k.lathe('steel', [[0.075, 0.6], [0.075, 0.7], [0.13, 0.72], [0.13, TY - 0.1]], [x, 0, z], { seg: 30 });
      k.gaugeCase(0.035, [x, 0.3, z + sz * 0.137], [0, sz < 0 ? Math.PI : 0, 0]); k.box('black', 0.003, 0.026, 0.001, [x + 0.006, 0.308, z + sz * 0.139], { r: [0, 0, -0.5], bevel: 0 });
    }
    const ix = W / 2 - 0.34, iz = D / 2 - 0.3; for (const s of [-1, 1]) { k.box('walnut', 2 * ix, 0.09, 0.05, [0, 0.16, s * iz], { bevel: 0.008, grain: 'x' }); k.box('walnut', 0.05, 0.09, 2 * iz, [s * ix, 0.16, 0], { bevel: 0.008, grain: 'z' }); }
    k.box('walnut', 2 * ix - 0.2, 0.025, 2 * iz - 0.05, [0, 0.215, 0], { bevel: 0.006, grain: 'x' });
    for (const [x, w, c] of [[-0.75, 0.42, 'enamelCream'], [-0.2, 0.36, 'enamelGreen'], [0.62, 0.5, 'enamelCream']] as const) { // power supplies on the lower shelf
      k.block(c, w, 0.2, 0.34, [x, 0.228, 0.22], { bevel: 0.012 }); k.gaugeCase(0.042, [x - w * 0.25, 0.35, 0.396]); k.box('black', 0.003, 0.03, 0.001, [x - w * 0.25 - 0.006, 0.36, 0.399], { r: [0, 0, 0.4], bevel: 0 });
      for (let i = 0; i < 3; i++) k.knob('enamelBlack', 0.013, 0.018, [x + w * (0.04 + i * 0.14), 0.3, 0.39], [Math.PI / 2, 0, 0]); k.sphere(this.ctx.lib.glow(0xff7a2a, 2.2), 0.006, [x + w * 0.1, 0.37, 0.391], 10); k.sphere(this.ctx.lib.glow(0x5dff9a, 1.4), 0.006, [x + w * 0.22, 0.37, 0.391], 10);
      k.cable([x, 0.3, 0.05], [x + 0.1, TY - 0.1, -0.5], 0.12, 0.007);
    }
    k.collider('box', [0, TY / 2, 0], [W + 0.06, TY, D + 0.04]);
    for (const s of [0, 1]) k.label(L('СВЕТ ИДЁТ ПУТЁМ, КОТОРЫЙ ЗАНИМАЕТ МЕНЬШЕ ВСЕГО ВРЕМЕНИ · ФЕРМА, 1662', 'LIGHT TAKES THE PATH THAT NEEDS THE LEAST TIME · FERMAT, 1662'), [0, TY - 0.052, (s ? -1 : 1) * (D / 2 + 0.0265)], 0.032, { font: 'serif', weight: 700, r: [0, s * Math.PI, 0] });
  }
  private rack(k: ModelKit): void {
    const sum = SLOTS.reduce((s, q) => s + q.w, 0), gap = (W - 0.16 - sum) / SLOTS.length; let x = -W / 2 + 0.08 + gap / 2;
    k.box('walnutGloss', W - 0.12, 0.012, 0.34, [0, TY + 0.005, SLOT_Z], { bevel: 0.004, grain: 'x' }); k.box('brass', W - 0.12, 0.016, 0.006, [0, TY + 0.007, SLOT_Z + 0.172], { bevel: 0.001 });
    for (const s of SLOTS) { const c = x + s.w / 2; this.parkAt.set(s.id, s.id === 'fibre' ? [c, SLOT_Z, -0.463] : s.id === 'laser' || s.id === 'lamp' ? [c, SLOT_Z - 0.01, Math.PI / 2] : s.id === 'block' ? [c + 0.04, SLOT_Z, 0] : [c, SLOT_Z - 0.01, 0]); k.label(s.name, [c, TY + 0.0118, SLOT_Z + 0.156], 0.0115, { font: 'sans', weight: 700, r: [-Math.PI / 2, 0, 0] }); x += s.w + gap; }
  }
  private gantry(k: ModelKit): void {
    const z = -D / 2 - 0.005, y = 1.93; for (const s of [-1, 1]) { const x = s * 1.1; k.lathe('brass', [[0.045, TY + 0.012], [0.045, TY + 0.025], [0.02, TY + 0.05], [0.016, TY + 0.08]], [x, 0, z], { seg: 28 }); k.cyl('brass', 0.0145, y - TY - 0.07, [x, (y + TY) / 2 + 0.03, z], { seg: 20 }); k.sphere('brass', 0.026, [x, y + 0.01, z], 18); k.torus('brassDark', 0.018, 0.005, [x, 1.42, z], { seg: 20 }); }
    k.rod('brass', [-1.1, y - 0.04, z], [1.1, y - 0.04, z], 0.011, 14); k.rod('steel', [-1.1, 1.42, z], [1.1, 1.42, z], 0.007, 12);
    for (const s of [-1, 1]) { k.rod('brassDark', [s * 0.36, y - 0.04, z], [s * 0.36, y - 0.1, z + 0.01], 0.006); k.torus('brass', 0.015, 0.004, [s * 0.36, y - 0.04, z], { r: [0, 0, Math.PI / 2], seg: 16 }); }
    const w = 0.92, h = 0.36, p: [number, number, number] = [0, 1.645, z + 0.03]; screenCase(k, w, h, p, [0.1, 0, 0], { mat: 'walnut', depth: 0.05 });
    this.display = new Screen(w, h, 1150, 12); this.display.mesh.position.set(...p); this.display.mesh.rotation.x = 0.1; this.add(this.display.mesh); this.defer(() => this.display.dispose());
  }
  /** One component: its model, its optical surfaces, its handle. Origin in the beam plane, optical axis +x. */
  private part(id: Id, model: (k: ModelKit, g: THREE.Object3D, p: Part) => void, shape: (p: Part) => Surface[], o: { r?: number; axis?: boolean } = {}): void {
    const g = new THREE.Bone(), k = this.kit(), park = this.parkAt.get(id)!, axis = !!o.axis, p: Part = { id, g, x: park[0], z: park[1], a: park[2], tx: park[0], tz: park[1], ta: park[2], park, axis: Math.PI / 2, spin: null, shape: () => shape(p) };
    model(k, g, p); g.add(k.build(id)); this.add(g); this.parts.set(id, p); const click = (freq: number, dur: number, gain: number) => this.ctx.audio.blip(g.getWorldPosition(new THREE.Vector3()), { freq, dur, gain, noise: true, q: 3 });
    this.handle(g, 'xz', o.r ?? 0.085, axis ? L('тащить, колесо: повернуть ось', 'drag, wheel turns the axis') : L('тащить, колесо: повернуть', 'drag, wheel turns it'), (q, fine) => {
      const s = fine ? 0.15 : 1; p.tx = THREE.MathUtils.clamp(p.tx + (q.x - p.tx) * s, -W / 2 + 0.07, W / 2 - 0.07); p.tz = THREE.MathUtils.clamp(p.tz + (q.z - p.tz) * s, SLOT_Z, D / 2 - 0.09); p.x = p.tx; p.z = p.tz; this.touched = this.dirty = true;
    }, { onWheel: (n, fine) => { const d = n * (fine ? 0.25 : 4) * DEG; if (axis) p.axis = (p.axis + d + Math.PI) % Math.PI; else { p.ta -= d; p.a = p.ta; } this.touched = this.dirty = true; click(2800, 0.012, 0.05); }, onRelease: () => { if (p.tz < RACK) [p.tx, p.tz, p.ta] = p.park; this.dirty = true; click(420, 0.05, 0.14); } });
  }
  private pedestal(k: ModelKit, r: number): void { // low dark platform under a glass piece
    k.lathe('steelDark', [[0.034, -H], [0.034, -H + 0.007], [0.012, -H + 0.011], [0.01, -0.036], [r, -0.033], [r, -0.0275], [0, -0.0275]], [0, 0, 0], { seg: 32 }); k.torus('brass', r, 0.0016, [0, -0.0285, 0], { seg: 40, sides: 6 });
  }
  private slab(outline: [number, number][], h = 0.05): THREE.Mesh {
    const k = this.kit(); k.extrude(this.glass, outline, h, [0, h / 2, 0], { r: [Math.PI / 2, 0, 0], bevel: 0.0012 }); const m = k.build('glass').children[0] as THREE.Mesh; m.castShadow = false; m.layers.set(1); return m;
  }
  private makeParts(): void {
    const G = () => this.kind, seg = (kind: Surface['kind'], a: number, b: number, x: Partial<Surface> = {}): Surface => ({ kind, a: [0, a], b: [0, b], ...x }), side = { r: [0, 0, Math.PI / 2] as [number, number, number] };
    this.part('laser', (k) => {
      k.box('enamelBlack', 0.25, 0.058, 0.062, [-0.005, 0, 0], { bevel: 0.008 }); for (let i = 0; i < 9; i++) k.box('steelDark', 0.004, 0.062, 0.066, [-0.1 + i * 0.011, 0, 0], { bevel: 0.0008 }); k.cyl('brass', 0.019, 0.03, [0.134, 0, 0], { ...side, seg: 28 }); k.cyl('steelDark', 0.012, 0.006, [0.15, 0, 0], { ...side, seg: 24 });
      k.box('brass', 0.07, 0.0015, 0.03, [0.06, 0.0295, 0], { bevel: 0 }); k.label('LASER', [0.06, 0.0306, 0], 0.016, { weight: 700, color: '#20180c', r: [-Math.PI / 2, 0, 0] }); k.box('steelDark', 0.2, 0.012, 0.05, [0, -0.037, 0]); for (const x of [-0.07, 0.07]) { k.cyl('steel', 0.009, H - 0.045, [x, -0.04 - (H - 0.045) / 2, 0]); k.box('steelDark', 0.05, 0.008, 0.07, [x, -H + 0.004, 0]); }
      const led = new THREE.MeshBasicNodeMaterial(); led.colorNode = vec3(0.2, 1, 0.45).mul(this.leds.laser.mul(1.6).add(0.02)).mul(GLOW); led.name = 'led-laser'; k.sphere(led, 0.004, [-0.115, 0.03, 0], 10);
    }, () => [], { r: 0.12 });
    this.part('lamp', (k) => {
      k.lathe('brass', [[0, -0.1], [0.034, -0.1], [0.042, -0.092], [0.042, 0.04], [0.03, 0.06], [0.028, 0.085], [0.034, 0.088], [0.034, 0.1], [0.014, 0.1]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg: 36 }); for (let i = 0; i < 7; i++) k.cyl('brassDark', 0.047, 0.004, [-0.085 + i * 0.014, 0, 0], { ...side, seg: 32 });
      k.box('steelDark', 0.016, 0.06, 0.06, [0.106, 0, 0], { bevel: 0.003 }); for (const s of [-1, 1]) k.box('steel', 0.004, 0.044, 0.02, [0.116, 0, s * 0.0135], { bevel: 0.0006 }); k.knob('brass', 0.008, 0.014, [0.106, 0.031, 0]); foot(k.at(-0.02, -0.038, 0), H - 0.038, 0.04);
      const hot = new THREE.MeshBasicNodeMaterial(); hot.colorNode = vec3(1, 0.93, 0.8).mul(this.leds.lamp.mul(6).add(0.02)).mul(GLOW); hot.name = 'lamp-slit'; k.box(hot, 0.002, 0.04, 0.006, [0.1155, 0, 0], { bevel: 0 });
    }, () => [], { r: 0.11 });
    for (const id of ['prismA', 'prismB'] as const) this.part(id, (k, g) => { this.pedestal(k, 0.044); g.add(this.slab(prismOutline(S))); }, () => polygon(prismOutline(S), G()), { r: 0.095 });
    for (const id of ['lensA', 'lensB', 'lensC'] as const) this.part(id, (k, g) => { this.pedestal(k, 0.03); const m = new THREE.Group(); m.userData.live = true; g.add(m); this.lensBody.set(id, m); }, () => this.lens(id).surfaces);
    this.part('block', (k, g) => { this.pedestal(k, 0.05); g.add(this.slab(halfDisc(BLOCK, 'bk7').outline)); for (let i = -9; i <= 9; i++) { const a = Math.PI + i * 10 * DEG; k.box('ivory', i % 3 ? 0.006 : 0.011, 0.0006, 0.0009, [Math.cos(a) * 0.102, 0.0256, Math.sin(a) * 0.102], { r: [0, -a, 0], bevel: 0 }); } }, () => halfDisc(BLOCK, G()).surfaces, { r: 0.1 });
    for (const id of ['mirrorA', 'mirrorB'] as const) this.part(id, (k) => {
      k.box('mirror', 0.004, 0.056, 0.13, [0.002, 0, 0], { bevel: 0.0005 }); k.box('enamelBlack', 0.012, 0.064, 0.138, [0.0105, 0, 0], { bevel: 0.003 }); k.box('steelDark', 0.009, 0.064, 0.138, [0.029, 0, 0], { bevel: 0.002 });
      for (const [y, z] of [[0.022, 0.055], [0.022, -0.055], [-0.022, 0.055]]) { k.cyl('brass', 0.003, 0.026, [0.027, y, z], side); k.knob('brass', 0.0085, 0.013, [0.035, y, z], [0, 0, -Math.PI / 2]); } foot(k.at(0.02, -0.03, 0), H - 0.03);
    }, () => [seg('mirror', 0.065, -0.065)]);
    const R = 0.8, arc = Math.asin(0.075 / R);
    this.part('concave', (k) => {
      const pts: [number, number][] = []; for (let i = 0; i <= 16; i++) { const q = -arc + (2 * arc * i) / 16; pts.push([-R + R * Math.cos(q), R * Math.sin(q)]); } pts.push([0.006, 0.075], [0.006, -0.075]);
      k.extrude('mirror', pts, 0.05, [0, 0.025, 0], { r: [Math.PI / 2, 0, 0], bevel: 0 }); k.box('enamelRed', 0.014, 0.06, 0.16, [0.013, 0, 0], { bevel: 0.003 }); k.knob('brass', 0.012, 0.016, [0.02, 0, 0], [0, 0, -Math.PI / 2]); foot(k.at(0.012, -0.028, 0), H - 0.028);
    }, () => [{ kind: 'mirror', c: [-R, 0], r: R, from: -arc, sweep: 2 * arc, out: -1 }]);
    this.part('splitter', (k) => { k.box(solidGlass(0xd8b0a0, { body: 0.3, rim: 0.5, name: 'splitter' }), 0.004, 0.06, 0.13, [0, 0, 0], { bevel: 0 }); for (const s of [-1, 1]) { k.box('brass', 0.01, 0.074, 0.006, [0, 0, s * 0.068], { bevel: 0.001 }); k.box('brass', 0.01, 0.006, 0.142, [0, s * 0.034, 0], { bevel: 0.001 }); } foot(k.at(0, -0.034, 0), H - 0.034); }, () => [seg('split', 0.065, -0.065)]);
    const polaroid = solidGlass(0x3a4048, { body: 0.5, rim: 0.2, name: 'polaroid' });
    for (const id of ['polA', 'polB'] as const) this.part(id, (k, g, p) => {
      foot(k.at(0, -0.054, 0), H - 0.054); ringMount(k, 0.046, 'enamelBlack', 0.014); const s = this.kit(); s.cyl(polaroid, 0.043, 0.002, [0, 0, 0], { ...side, seg: 36 }); ringMount(s, 0.041, 'brass', 0.019);
      for (const q of [-1, 1]) s.box('ivory', 0.0206, 0.0022, 0.01, [0, 0, q * 0.046], { bevel: 0 }); for (let i = 0; i < 5; i++) s.box('steelDark', 0.0032, 0.0007, 0.078 - Math.abs(i - 2) * 0.01, [0, (i - 2) * 0.014, 0], { bevel: 0 }); p.spin = new THREE.Bone(); p.spin.add(s.build('polaroid')); g.add(p.spin);
    }, (p) => [seg('polar', 0.041, -0.041, { axis: p.axis }), seg('absorb', 0.058, 0.0411), seg('absorb', -0.0411, -0.058)], { axis: true, r: 0.075 });
    this.part('grating', (k) => {
      const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x9fb4c8, roughness: 0.12, transparent: true, depthWrite: false, side: THREE.DoubleSide, iridescence: 1, iridescenceIOR: 1.9 }); m.opacity = 0.55; m.name = 'grating'; k.box(m, 0.002, 0.044, 0.07, [0, 0, 0], { bevel: 0 });
      for (const s of [-1, 1]) { k.box('enamelBlack', 0.009, 0.064, 0.012, [0, 0, s * 0.041], { bevel: 0.002 }); k.box('enamelBlack', 0.009, 0.01, 0.082, [0, s * 0.027, 0], { bevel: 0.002 }); } foot(k.at(0, -0.032, 0), H - 0.032);
    }, () => [seg('grating', 0.035, -0.035, { lines: this.num('grooves') }), seg('absorb', 0.047, 0.0351), seg('absorb', -0.0351, -0.047)]);
    this.part('screen', (k, g) => {
      const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xb9b6ac, roughness: 0.75, side: THREE.DoubleSide }), s = texture(this.spots, vec2(uv().x, 0.5)), v = uv().y.sub(0.42).mul(0.19).div(float(0.007).add(s.a.mul(0.042))), core = smoothstep(1, 0.75, abs(v)).add(exp(v.mul(v).mul(-0.9)).mul(0.16)); m.emissiveNode = s.rgb.mul(core).mul(GLOW); m.name = 'bench-screen';
      const f = new THREE.Mesh(new THREE.PlaneGeometry(SW, 0.19), m); f.rotation.y = -Math.PI / 2; f.position.y = 0.0152; f.receiveShadow = true; g.add(f); // u grows with z
      for (const q of [-1, 1]) { k.box('brass', 0.012, 0.206, 0.008, [0, 0.0152, q * (SW / 2 + 0.004)], { bevel: 0.002 }); k.box('brass', 0.012, 0.008, SW + 0.016, [0, 0.0152 + q * 0.099, 0], { bevel: 0.002 }); k.box('steelDark', 0.07, 0.008, 0.03, [0, -H + 0.004, q * 0.1], { bevel: 0.002 }); }
    }, () => [seg('screen', -SW / 2, SW / 2)], { r: 0.12 });
    const F = rod(FIBRE, ROD, 'bk7'), cx = F.end[0] / 2, cy = F.end[1] / 2;
    this.part('fibre', (k, g) => { g.add(this.slab(F.outline.map(([x, y]) => [x - cx, y - cy]), 0.025)); for (const i of [0.12, 0.5, 0.88]) { const c = F.centre[Math.round(i * (F.centre.length - 1))]; k.box('brass', 0.02, 0.006, 0.046, [c[0] - cx, -0.016, c[1] - cy], { bevel: 0.001 }); foot(k.at(c[0] - cx, -0.018, c[1] - cy), H - 0.018, 0.022); } }, () => rod(FIBRE, ROD, G()).surfaces.map((s) => place(s, -cx, -cy, 0)), { r: 0.13 });
    rigParts(this.root, [...this.parts.values()].flatMap((p) => (p.spin ? [p.g, p.spin] : [p.g]) )); this.relens();
  }
  private lens(id: 'lensA' | 'lensB' | 'lensC') { const f = id === 'lensA' ? this.num('focus') : id === 'lensB' ? 0.22 : -0.35; return lensShape(f, LH, f > 0 ? 0.006 : 0.01, this.kind); }
  private relens(): void { for (const id of ['lensA', 'lensB', 'lensC'] as const) { const g = this.lensBody.get(id)!; for (const c of g.children.slice()) { (c as THREE.Mesh).geometry.dispose(); c.removeFromParent(); } g.add(this.slab(this.lens(id).outline)); } }

  // ------------------------------------------------------------ light
  private retrace(): void {
    const P = this.parts, surfaces: Surface[] = [], e = [W / 2 - 0.02, D / 2 - 0.025], on = (id: Id) => P.get(id)!.z > RACK, I = this.info; let id = 1, total = 0; this.hits = 0; I.inside = I.outside = NaN; I.paths = 0;
    for (const p of P.values()) { if (p.z < RACK) continue; for (const s of p.shape()) surfaces.push({ ...place(s, p.x, p.z, p.a), id: p.id === 'block' ? 99 : id }); id++; }
    const c4: [number, number][] = [[-e[0], -e[1]], [e[0], -e[1]], [e[0], e[1]], [-e[0], e[1]]]; c4.forEach((a, i) => surfaces.push({ kind: 'absorb', a, b: c4[(i + 1) % 4] }));
    const n = this.num('rays'), w = n > 1 ? this.num('width') / 1000 : 0, partial = this.params.bool('partial'), ln = this.lines.begin(), c = new THREE.Color(), cells = this.cells.fill(0);
    const shoot = (src: Part, off: number, set: { nm: number; c: THREE.Color }[], power: number, tall: number, coherent: boolean) => {
      if (src.z < RACK) return; const hits: ScreenHit[] = [], rays: Ray[] = [], by = new Map(set.map((q) => [q.nm, q.c])), cs = Math.cos(src.a), sn = Math.sin(src.a);
      for (let i = 0; i < n; i++) { const y = n > 1 ? (i / (n - 1) - 0.5) * w : 0; for (const q of set) rays.push(ray(src.x + cs * off - sn * y, src.z + sn * off + cs * y, src.a, q.nm, 1, i)); }
      total += trace(rays, surfaces, { min: partial ? 0.006 : 0.05, partial, maxDepth: 90, hit: (h) => hits.push(h), bend: (a, b, r, s) => { if (s.id === 99 && s.a && r.n > 1 && Number.isNaN(I.inside)) { I.inside = a; I.outside = b; } },
        segment: (x1, y1, x2, y2, i, nm) => { ln.color(c.copy(by.get(nm)!), power * Math.pow(i, 0.62)); ln.move(x1, BY, y1).to(x2, BY, y2); } });
      const sum = coherent ? coherentSum(hits) : hits.map((h) => ({ s: h.s, i: h.i, nm: h.nm, paths: 1, delta: 0 }));
      for (const h of sum) {
        if (h.paths > 1) { I.paths = h.paths; I.delta = h.delta; } const q = by.get(h.nm)!, m = ((coherent ? 2.4 : 30) * Math.pow(h.i, 0.8)) / (coherent ? 1 : n), sg = coherent ? 2.6 : 2.2, at = h.s * CELLS;
        for (let j = Math.max(0, Math.floor(at - 9)); j <= Math.min(CELLS - 1, at + 9); j++) { const g = m * Math.exp(-(((j + 0.5 - at) / sg) ** 2)); cells[j * 4] += q.r * g; cells[j * 4 + 1] += q.g * g; cells[j * 4 + 2] += q.b * g; cells[j * 4 + 3] = Math.max(cells[j * 4 + 3], tall * Math.min(1, g * 4)); }
      }
      this.hits += hits.length;
    };
    const nm = this.num('nm'); shoot(P.get('laser')!, 0.155, [{ nm, c: wavelengthColor(nm) }], n === 1 ? 3 : 1.4, 0, true); shoot(P.get('lamp')!, 0.118, this.white, n > 4 ? 0.9 : 1.35, 1, false);
    ln.end(); I.rays = total; (this.spots.image.data as Float32Array).set(cells); this.spots.needsUpdate = true; this.display.invalidate(); this.leds.laser.value = on('laser') ? 1 : 0; this.leds.lamp.value = on('lamp') ? 1 : 0;
  }
  private draw(g: CanvasRenderingContext2D, W0: number, H0: number): void {
    const u = H0 / 100, opt = (this.def.params.preset as any).options.find((o: any) => o.value === this.params.str('preset')), C = this.cells, pl = new Plot(g, { x: 11 * u, y: 20 * u, w: 143 * u, h: 62 * u }, { min: -SW * 50, max: SW * 50, label: t(L('место на экране, см', 'place on the screen, cm')), ticks: 6 }, { min: 0, max: 1.12, label: t(L('яркость', 'brightness')), ticks: 3 });
    pl.frame(`${t(L('СВЕТ НА ЭКРАНЕ', 'LIGHT ON THE SCREEN'))} · ${t(opt.label)}`, 4.6 * u); let top = 1e-3; for (let i = 0; i < CELLS; i++) top = Math.max(top, C[i * 4], C[i * 4 + 1], C[i * 4 + 2]);
    const q = new THREE.Color(), px = pl.r.w / CELLS; if (this.hits) for (let i = 0; i < CELLS; i++) { const r = C[i * 4] / top, gg = C[i * 4 + 1] / top, b = C[i * 4 + 2] / top, m = Math.max(r, gg, b); if (m < 0.004) continue; q.setRGB(r / m, gg / m, b / m, THREE.LinearSRGBColorSpace); g.fillStyle = `#${q.getHexString()}`; const h = (m * pl.r.h) / 1.12; g.globalAlpha = 0.9; g.fillRect(pl.r.x + i * px, pl.r.y + pl.r.h - h, px + 0.7, h); }
    g.globalAlpha = 1; if (!this.hits) { g.fillStyle = 'rgba(223,233,220,.45)'; g.font = `500 ${5 * u}px ${FONTS.sans}`; g.textAlign = 'center'; g.fillText(t(L('на экран ничего не попадает', 'no light reaches the screen')), pl.r.x + pl.r.w / 2, pl.r.y + pl.r.h / 2); }
    const G = this.kind, n = indexOf(G, 587.6), x = 163 * u, out = (id: Id) => this.parts.get(id)!.z > RACK; let y = 14 * u;
    const row = (a: string, b: string, c: string = INK.text) => { g.textAlign = 'left'; g.font = `400 ${5 * u}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.62)'; g.fillText(a, x, y); g.textAlign = 'right'; g.font = `500 ${5.4 * u}px ${FONTS.mono}`; g.fillStyle = c; g.fillText(b, W0 - 7 * u, y); y += 9.4 * u; }, deg = (a: number) => (Number.isNaN(a) ? t(L('нет', 'none')) : `${(a / DEG).toFixed(1)}°`);
    row('n (588 nm)', n.toFixed(4), INK.amber); row(t(L('n синего − n красного', 'n blue − n red')), (indexOf(G, 486.1) - indexOf(G, 656.3)).toFixed(4)); row(t(L('критический угол', 'critical angle')), deg(criticalAngle(n, 1)), INK.teal);
    if (out('block')) { row(t(L('угол в стекле', 'angle in the glass')), deg(this.info.inside)); row(t(L('угол снаружи', 'angle outside')), deg(this.info.outside), Number.isNaN(this.info.outside) ? INK.red : INK.text); }
    else if (this.info.paths > 1) { row(t(L('разность хода', 'path difference')), `${(this.info.delta * 1000).toFixed(4)} mm`); row(t(L('в длинах волн', 'in wavelengths')), (this.info.delta / (this.num('nm') * 1e-9)).toFixed(2), INK.green); }
    else if (out('polB')) { const A = this.parts.get('polA')!.axis - this.parts.get('polB')!.axis; row(t(L('угол между осями', 'angle between axes')), deg(Math.acos(Math.abs(Math.cos(A))))); row('cos²θ', (Math.cos(A) ** 2).toFixed(3), INK.green); }
    else if (out('grating')) { row(t(L('шаг решётки', 'groove spacing')), `${(1000 / this.num('grooves')).toFixed(2)} µm`); row(t(L('1-й порядок, 550 нм', '1st order, 550 nm')), deg(Math.asin(Math.min(1, 550e-6 * this.num('grooves'))))); }
    else { row(t(L('фокус линзы', 'focal length')), `${(this.num('focus') * 100).toFixed(0)} cm`); row(t(L('отрезков луча', 'ray segments')), String(this.info.rays)); }
  }

  protected onParam(key: string, _v: ParamValue): void {
    if (key === 'preset') this.lay(this.params.str('preset'), true);
    if (key === 'glass' || key === 'focus') this.relens();
    if (key === 'glass' && !this.touched) this.lay(this.params.str('preset'), false);
    this.dirty = true;
  }
  protected onReset(): void { this.lay('dispersion', false); this.relens(); }
  protected getState(): unknown { return this.touched ? { at: Object.fromEntries([...this.parts.values()].map((p) => [p.id, [p.tx, p.tz, p.ta, p.axis].map((v) => +v.toFixed(4))])) } : undefined; }
  protected setState(s: any): void { if (!s?.at) return; for (const p of this.parts.values()) { const v = s.at[p.id]; if (Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) { [p.tx, p.tz, p.ta, p.axis] = v; p.x = p.tx; p.z = p.tz; p.a = p.ta; } } this.touched = this.dirty = true; }
  protected frame(dt: number, i: FrameInfo): void {
    const k = 1 - Math.exp(-7 * dt); let moved = false;
    for (const p of this.parts.values()) {
      const dx = p.tx - p.x, dz = p.tz - p.z, da = p.ta - p.a, d = Math.abs(dx) + Math.abs(dz) + Math.abs(da); if (d > 1e-6) { const q = d < 4e-4 ? 1 : k; p.x += dx * q; p.z += dz * q; p.a += da * q; moved = true; }
      p.g.position.set(p.x, BY + Math.min(0.05, Math.hypot(dx, dz) * 0.4) + (p.z < RACK ? 0.011 : 0), p.z); p.g.rotation.y = -p.a; if (p.spin) p.spin.rotation.x = p.axis;
    }
    if (this.dirty || moved) { this.dirty = false; this.retrace(); }
    if (i.distance < 9) this.display.draw(dt, (g, w, h) => this.draw(g, w, h), i.distance < 7);
  }
}
