import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Lines } from '../../visual/lines';
import { wavelengthColor } from '../../visual/color';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { WorkerClient } from '../../workers/call';
import { fresnelNumber, slitFar, type Shape } from '../../science/diffraction';
import type { DiffractionRequest, DiffractionResult } from '../../workers/optics.worker';
import { ringMount, whiteSet } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { texture, uv, uniform, float, mix, smoothstep, max, exp } = TSL;
const G = 1.12, CY = 1.56, GZ = 0.36, BED = 0.86, BACK = -1.36, ZN = 0.02, ZF = -0.94, FOLDS = 17, FH = 0.2;
const SHAPES: { value: Shape; label: ReturnType<typeof L> }[] = [
  { value: 'slit', label: L('щель', 'slit') }, { value: 'double', label: L('две щели', 'two slits') }, { value: 'circle', label: L('круг', 'round hole') }, { value: 'grating', label: L('решётка', 'grating') },
  { value: 'square', label: L('квадрат', 'square') }, { value: 'hex', label: L('диафрагма', 'iris') }, { value: 'random', label: L('случайная', 'random') }, { value: 'disc', label: L('диск', 'disc') }];

/** Opening, slit spacing, distance and exposure that suit each shape. */
const SETUP: Record<Shape, [number, number, number, number]> = { slit: [0.1, 0.6, 1.6, 14], double: [0.1, 0.4, 3, 8], circle: [0.3, 0.6, 2, 45], grating: [0.1, 0.28, 10, 9], square: [0.2, 0.6, 1.6, 60], hex: [0.25, 0.6, 1.6, 34], random: [0.12, 0.6, 7, 18], disc: [1, 0.6, 0.6, 1.6] };
const KEYS = ['size', 'gap', 'z', 'gain'];

/** A studio camera of the 1890s whose ground glass shows the diffraction pattern of a tiny opening. */
export class Diffraction extends Experiment {
  private worker = new WorkerClient<DiffractionRequest, DiffractionResult>(() => new Worker(new URL('../../workers/optics.worker.ts', import.meta.url), { type: 'module' }));
  private tex: THREE.DataTexture[] = []; private nodes: any[] = []; private fade = uniform(1); private gain = uniform(6); private tint = uniform(new THREE.Color()); private cur = 0;
  private want = true; private busy = false; private fine = false; private gone = false; private last: DiffractionResult | null = null; private maskCanvas = document.createElement('canvas');
  private front = new THREE.Group(); private bellows!: THREE.Mesh; private wheel = new THREE.Group(); private beam!: Lines; private display!: Screen; private zNow = 0;

  constructor() {
    super({
      id: 'diffraction', wing: 'optics', title: L('Камера дифракции', 'The diffraction camera'), category: 'exact', size: { w: 1.5, d: 2.1, h: 2.25 }, spot: 0.3, console: { x: 1.2, z: 1.05, rot: -0.5 }, view: { x: -0.55, z: 1.85, look: 1.4 }, sound: { kind: 'hum', gain: 0.08, pitch: 1.5 },
      card: {
        summary: L('Свет проходит сквозь отверстие тоньше волоса и отказывается рисовать его тень. Чем уже щель, тем шире расходится свет.', 'Light passes an opening thinner than a hair and refuses to draw its shadow. The narrower the slit, the wider the light spreads.'),
        change: L('Вращайте диск с отверстиями, меняйте их размер и длину волны. Потяните переднюю стенку камеры: расстояние до стекла изменится от двух сантиметров до десяти метров.', 'Turn the wheel of openings, change their size and the wavelength. Pull the front of the camera: the distance to the glass runs from two centimetres to ten metres.'),
        observe: L('Рядом с отверстием виден почти чёткий силуэт с рябью по краям. Дальше он расплывается в узор, который уже не меняет форму, а только растёт. В центре тени круглого диска горит яркая точка.', 'Close to the opening there is almost a clear outline with ripples at its edges. Farther away it melts into a pattern that keeps its shape and only grows. A bright point burns in the middle of the shadow of a round disc.'),
        math: L('U(x,y) = 1/(iλz)·∬ M(ξ,η)\n   · exp(iπ[(x−ξ)² + (y−η)²]/λz) dξ dη\nЩель вдали: I = (sin β/β)², β = πax/λz\nКруг: первый тёмный радиус 1,22·λz/D\nЧисло Френеля: F = a²/4λz', 'U(x,y) = 1/(iλz)·∬ M(ξ,η)\n   · exp(iπ[(x−ξ)² + (y−η)²]/λz) dξ dη\nSlit, far away: I = (sin β/β)², β = πax/λz\nRound hole: first dark radius 1.22·λz/D\nFresnel number: F = a²/4λz'),
        limits: L('Интеграл Френеля считается точно, но он сам годится для малых углов и отверстий намного крупнее волны. Рельс камеры размечен в логарифмическом масштабе, а узор на стекле увеличен: ширина поля указана на приборе.', 'The Fresnel integral is computed exactly, yet it holds only for small angles and openings much larger than the wavelength. The camera rail has a logarithmic scale and the pattern on the glass is magnified: the instrument shows the width of the field.'),
      },
      params: {
        shape: { type: 'enum', label: L('Отверстие', 'Opening'), default: 'hex', options: SHAPES },
        size: { type: 'number', label: L('Размер', 'Size'), min: 0.04, max: 1, default: 0.25, log: true, unit: L('мм', 'mm'), digits: 2 },
        gap: { type: 'number', label: L('Шаг щелей', 'Slit spacing'), min: 0.1, max: 2, default: 0.6, log: true, unit: L('мм', 'mm'), digits: 2 },
        z: { type: 'number', label: L('Расстояние', 'Distance'), min: 0.02, max: 10, default: 1.6, log: true, unit: L('м', 'm'), digits: 2 },
        nm: { type: 'number', label: L('Волна', 'Wavelength'), min: 410, max: 680, default: 590, step: 1, unit: L('нм', 'nm'), digits: 0 },
        white: { type: 'bool', label: L('Белый свет', 'White light'), default: false },
        gain: { type: 'number', label: L('Выдержка', 'Exposure'), min: 1, max: 400, default: 34, log: true, unit: '×', digits: 0 },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); this.stand(k); this.back(k); this.addKit(k); this.makeFront(); this.makeBellows();
    const blank = () => { const d = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); d.needsUpdate = true; return d; }; this.tex = [blank(), blank()]; this.nodes = this.tex.map((x) => texture(x)); this.defer(() => { this.tex.forEach((x) => x.dispose()); this.gone = true; this.worker.dispose(); });
    const p = uv(), img = mix(this.nodes[0].rgb, this.nodes[1].rgb, this.fade).mul(this.gain), lit = float(1).sub(exp(max(img.r, max(img.g, img.b)).negate())).toVar(), hue = img.div(max(img.r, max(img.g, img.b)).add(1e-5)), q = p.sub(0.5).abs(), edge = smoothstep(0.5, 0.492, max(q.x, q.y));
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x2c2b28, roughness: 0.62 }); m.emissiveNode = hue.mul(lit).mul(edge).mul(0.95).mul(GLOW); m.name = 'ground-glass';
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(G, G), m); glass.position.set(0, CY, GZ + 0.012); glass.receiveShadow = true; this.add(glass);
    this.beam = new Lines(8, { width: 0.016, minPx: 1.5 }); this.add(this.beam.mesh);
    const w = G, h = 0.27, at: [number, number, number] = [0, 0.775, GZ + 0.115], rot: [number, number, number] = [-0.52, 0, 0], c = this.kit(); screenCase(c, w, h, at, rot, { mat: 'walnut', depth: 0.07 }); this.addKit(c, 'display');
    this.display = new Screen(w, h, 1150, 12); this.display.mesh.position.set(...at); this.display.mesh.rotation.set(...rot); this.add(this.display.mesh); this.defer(() => this.display.dispose());
    this.zNow = this.railZ(); this.colour(); this.request();
  }
  /** Place of the front standard on the logarithmic rail. */
  private railZ(): number { const z = this.num('z'); return ZN + (ZF - ZN) * (Math.log(z / 0.02) / Math.log(10 / 0.02)); }
  private stand(k: ModelKit): void {
    for (const s of [-1, 1]) { k.box('walnutGloss', 0.07, 0.09, GZ - BACK + 0.1, [s * 0.2, BED, (GZ + BACK) / 2], { bevel: 0.01, grain: 'z' }); k.box('brass', 0.018, 0.012, GZ - BACK + 0.04, [s * 0.2, BED + 0.05, (GZ + BACK) / 2], { bevel: 0.002 }); }
    for (const z of [BACK + 0.12, -0.45, GZ - 0.12]) { k.box('walnut', 0.46, 0.05, 0.08, [0, BED - 0.06, z], { bevel: 0.008, grain: 'x' }); }
    for (const z of [BACK + 0.24, GZ - 0.16]) { // turned columns on cast feet
      for (const s of [-1, 1]) { k.lathe('walnutGloss', [[0.05, 0.13], [0.056, 0.15], [0.04, 0.2], [0.034, 0.34], [0.046, 0.5], [0.032, 0.66], [0.044, 0.74], [0.05, 0.78]], [s * 0.2, 0, z], { seg: 24 }); k.torus('brass', 0.037, 0.006, [s * 0.2, 0.22, z], { seg: 24 }); }
      k.box('iron', 0.72, 0.06, 0.1, [0, 0.1, z], { bevel: 0.014 }); for (const s of [-1, 1]) { k.cyl('iron', 0.05, 0.03, [s * 0.31, 0.05, z + 0.06], { r: [0, 0, Math.PI / 2], seg: 24 }); k.cyl('brass', 0.016, 0.04, [s * 0.31, 0.05, z + 0.06], { r: [0, 0, Math.PI / 2], seg: 16 }); k.box('iron', 0.05, 0.08, 0.05, [s * 0.31, 0.085, z + 0.03], { bevel: 0.006 }); }
    }
    k.rod('brass', [0, 0.3, BACK + 0.24], [0, 0.3, GZ - 0.16], 0.012); k.collider('box', [0, 0.62, (GZ + BACK) / 2], [0.6, 1.24, GZ - BACK + 0.1]); k.collider('box', [0, 1.25, GZ], [1.3, 2.0, 0.16]);
    for (const [v, s] of [[0.02, '2 cm'], [0.1, '10 cm'], [1, '1 m'], [10, '10 m']] as const) { const z = ZN + (ZF - ZN) * (Math.log(v / 0.02) / Math.log(500)); for (const q of [-1, 1]) { k.box('ivory', 0.001, 0.03, 0.003, [q * 0.2355, BED + 0.02, z], { bevel: 0 }); k.label(s, [q * 0.2362, BED - 0.012, z], 0.022, { r: [0, (q * Math.PI) / 2, 0], weight: 700 }); } }
    // laser at the far end
    const l = k.at(0, CY - 0.26, BACK + 0.16); l.lathe('brass', [[0, -0.17], [0.05, -0.17], [0.062, -0.16], [0.062, 0.1], [0.05, 0.13], [0.036, 0.15], [0.036, 0.18], [0.02, 0.18]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 }); for (let i = 0; i < 6; i++) l.torus('brassDark', 0.063, 0.004, [0, 0, -0.14 + i * 0.016], { r: [Math.PI / 2, 0, 0], seg: 36, sides: 6 });
    l.box('steelDark', 0.13, 0.03, 0.2, [0, -0.07, -0.02], { bevel: 0.005 }); k.lathe('brass', [[0.06, BED + 0.045], [0.06, BED + 0.06], [0.03, BED + 0.09], [0.024, CY - 0.35]], [0, 0, BACK + 0.14], { seg: 28 }); k.box('walnut', 0.46, 0.03, 0.2, [0, BED + 0.035, BACK + 0.14], { bevel: 0.006, grain: 'x' });
  }
  private back(k: ModelKit): void {
    const b = 0.075, o = G / 2 + b / 2; for (const s of [-1, 1]) { k.box('walnutGloss', G + 2 * b, b, 0.09, [0, CY + s * o, GZ - 0.02], { bevel: 0.01, grain: 'x' }); k.box('walnutGloss', b, G, 0.09, [s * o, CY, GZ - 0.02], { bevel: 0.01, grain: 'y' }); k.box('brass', G + 0.008, 0.006, 0.008, [0, CY + (s * (G + 0.006)) / 2, GZ + 0.022], { bevel: 0.001 }); k.box('brass', 0.006, G + 0.008, 0.008, [(s * (G + 0.006)) / 2, CY, GZ + 0.022], { bevel: 0.001 }); }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { k.box('brass', 0.14, 0.04, 0.096, [sx * (o - 0.03), CY + sy * (o + 0.019), GZ - 0.02], { bevel: 0.004 }); k.box('brass', 0.04, 0.14, 0.096, [sx * (o + 0.019), CY + sy * (o - 0.03), GZ - 0.02], { bevel: 0.004 }); k.screw([sx * o, CY + sy * o, GZ + 0.026], [Math.PI / 2, 0, 0], 0.009, 'brass'); }
    k.box('black', G + 0.04, G + 0.04, 0.01, [0, CY, GZ - 0.02], { bevel: 0 }); for (const s of [-1, 1]) { k.box('walnut', 0.05, CY - G / 2 - BED, 0.07, [s * 0.2, (CY - G / 2 + BED) / 2 - 0.02, GZ - 0.02], { bevel: 0.006, grain: 'y' }); k.rod('brass', [s * 0.48, CY - G / 2 - 0.06, GZ - 0.04], [s * 0.2, BED, GZ - 0.32], 0.011); }
    k.box('brass', 0.5, 0.05, 0.004, [0, CY + o, GZ + 0.027], { bevel: 0.001 }); k.box('enamelBlack', 0.485, 0.037, 0.005, [0, CY + o, GZ + 0.028], { bevel: 0.001 }); k.label(L('ТЕНЬ ВОЛНЫ', 'THE SHADOW OF A WAVE'), [0, CY + o, GZ + 0.0312], 0.028, { font: 'serif', weight: 700 });
  }
  private makeFront(): void {
    const k = this.kit(), y = CY - 0.26; k.box('walnutGloss', 0.44, 0.46, 0.03, [0, y, 0], { bevel: 0.008, grain: 'y' }); for (const s of [-1, 1]) { k.box('walnutGloss', 0.05, y - BED + 0.2, 0.05, [s * 0.245, (y + BED + 0.2) / 2, 0], { bevel: 0.006, grain: 'y' }); k.box('brass', 0.06, 0.05, 0.16, [s * 0.215, BED + 0.072, 0], { bevel: 0.006 }); k.knob('brass', 0.026, 0.024, [s * 0.272, y, 0], [0, 0, (-s * Math.PI) / 2]); k.knob('brassDark', 0.018, 0.02, [s * 0.246, BED + 0.072, 0], [0, 0, (-s * Math.PI) / 2]); }
    ringMount(k.at(0, y, -0.03, 0, Math.PI / 2, 0), 0.045, 'brass', 0.03, 48); this.front.add(k.build('front')); this.add(this.front);
    const w = this.kit(); w.cyl('brass', 0.15, 0.008, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 64 }); w.torus('brassDark', 0.15, 0.006, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 64 }); w.knob('enamelBlack', 0.022, 0.02, [0, 0, -0.004], [-Math.PI / 2, 0, 0]); SHAPES.forEach((s, i) => { const a = Math.PI / 2 - (i / 8) * Math.PI * 2; w.cyl('black', 0.02, 0.0095, [Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0], { r: [Math.PI / 2, 0, 0], seg: 24, bevel: 0 }); w.label(s.label, [Math.cos(a) * 0.137, Math.sin(a) * 0.137, -0.0045], 0.012, { r: [0, Math.PI, 0], color: '#241805', weight: 700 }); });
    this.wheel.add(w.build('wheel')); this.wheel.position.set(0, y - 0.105, -0.055); this.front.add(this.wheel);
    let acc = 0; this.turnable(this.wheel, 0.16, L('диск с отверстиями', 'wheel of openings'), (r) => { acc += r; if (Math.abs(acc) > 0.35) { const i = SHAPES.findIndex((s) => s.value === this.params.str('shape')); this.params.set('shape', SHAPES[(i + (acc > 0 ? 1 : 7)) % 8].value); acc = 0; this.ctx.consoles.markDirty(this); } }, { step: 0.4, reach: 3.4 });
    const grip = new THREE.Object3D(); grip.position.set(0, y + 0.17, 0); this.front.add(grip); // pulls the whole front
    const proxy = new THREE.Object3D(); this.root.add(proxy); this.touch({ object: grip, box: new THREE.Box3(new THREE.Vector3(-0.3, -0.36, -0.03), new THREE.Vector3(0.3, 0.09, 0.06)), cursor: 'grab', hint: L('расстояние: тянуть', 'distance: pull'), reach: 3.4, onDrag: (i) => { const v = this.front.getWorldDirection(new THREE.Vector3()).applyQuaternion(this.ctx.camera.quaternion.clone().invert()), s = (i.dx * v.x - i.dy * v.y) * (i.fine ? 0.001 : 0.005); this.pull(s); }, onWheel: (s) => this.pull(s * 0.04) });
  }
  private pull(m: number): void { this.params.set('z', this.num('z') * Math.exp((m / (ZF - ZN)) * Math.log(500))); this.ctx.consoles.markDirty(this); }
  /** Leather bellows from the front board to the ground glass, one unit long and stretched with the rail. */
  private makeBellows(): void {
    const k = this.kit(), n = FOLDS * 2, y0 = CY - 0.26, pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [], P = (i: number, c: number): THREE.Vector3 => { const u = i / n, s = (i % 2 ? 0.93 : 1) * (FH + (G / 2 - FH) * u), e = s * 0.9, C = [[-e, -s], [e, -s], [s, -e], [s, e], [e, s], [-e, s], [-s, e], [-s, -e]][c % 8]; return new THREE.Vector3(C[0], y0 + (CY - y0) * u + C[1], u); };
    for (let i = 0; i < n; i++) for (let c = 0; c < 8; c++) { const a = P(i, c), b = P(i, c + 1), d = P(i + 1, c), e = P(i + 1, c + 1), N = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize(), o = pos.length / 3; for (const v of [a, b, d, e]) { pos.push(v.x, v.y, v.z); nor.push(N.x, N.y, N.z); uvs.push(c % 4 < 2 ? v.x : v.y, v.z * 0.7); } idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    k.raw('leatherRed', { pos, nor, uv: uvs, idx }); this.bellows = k.build('bellows').children[0] as THREE.Mesh; this.add(this.bellows);
  }

  // ------------------------------------------------------------ picture
  private colour(): void { const c = this.params.bool('white') ? new THREE.Color(1, 0.96, 0.9) : wavelengthColor(this.num('nm')); this.tint.value.copy(c); }
  private request(): void {
    this.want = true; if (this.busy || this.gone) return; this.want = false; this.busy = true; const white = this.params.bool('white'), hi = this.fine, k = this.ctx.quality.simScale, c = wavelengthColor(this.num('nm')), q = hi && k >= 1 ? 512 : white && k < 1 ? 160 : 256; this.fine = false;
    const waves = white ? whiteSet(9).map((w) => ({ nm: w.nm, rgb: [w.c.r, w.c.g, w.c.b] as [number, number, number] })) : [{ nm: this.num('nm'), rgb: [c.r, c.g, c.b] as [number, number, number] }];
    this.worker.run({ shape: this.params.str('shape') as Shape, a: this.num('size'), gap: this.num('gap'), z: this.num('z'), waves, n: q, out: q }).then((r) => { if (this.gone) return; this.show(r); this.busy = false; if (this.want) this.request(); else if (!hi && k >= 1) { this.fine = true; this.request(); } }, (e) => { this.busy = false; if (!this.gone) console.warn('diffraction worker', e); });
  }
  /** Frames drawn by the museum. Before that the shaders are still compiling, and a change of textures would break them. */
  private shown = 0; private early: DiffractionResult | null = null;
  private show(r: DiffractionResult): void {
    if (this.shown < 4) { this.early = r; return; }
    const i = (this.cur = 1 - this.cur), d = new THREE.DataTexture(r.pixels, r.out, r.out, THREE.RGBAFormat, THREE.HalfFloatType); d.minFilter = d.magFilter = THREE.LinearFilter; d.needsUpdate = true; const old = this.tex[i]; this.tex[i] = d; this.nodes[i].value = d; old.dispose(); this.fade.value = i ? 0 : 1; this.last = r;
    const c = this.maskCanvas; c.width = c.height = r.maskN; const g = c.getContext('2d')!, im = g.createImageData(r.maskN, r.maskN); for (let k = 0; k < r.mask.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = r.mask[k]; im.data[k * 4 + 3] = 255; } g.putImageData(im, 0, 0); this.display.invalidate();
  }
  private draw(g: CanvasRenderingContext2D, W: number, H: number): void {
    const u = H / 100, r = this.last; if (!r) return; const a = this.num('size'), z = this.num('z'), nm = this.num('nm'), white = this.params.bool('white'), col = `#${this.tint.value.getHexString()}`, half = r.win / 2, mm = t(L('мм', 'mm'));
    const p = new Plot(g, { x: 16 * u, y: 16 * u, w: 262 * u, h: 62 * u }, { min: -half, max: half, ticks: 8, label: t(L('поперёк стекла, мм', 'across the glass, mm')) }, { min: 0, max: 1.05, ticks: 2 }); p.frame(t(L('ЯРКОСТЬ ЧЕРЕЗ ЦЕНТР', 'BRIGHTNESS THROUGH THE CENTRE')), 5.6 * u);
    const s = this.params.str('shape'); if (!white && (s === 'slit' || s === 'square')) p.fn((x) => slitFar(a, x, z, nm), 'rgba(255,255,255,.28)', 0.7 * u, 400);
    p.line(r.row.length, (i) => [((i + 0.5) / r.row.length - 0.5) * r.win, r.row[i]], white ? INK.text : col, 1 * u); p.line(r.row.length, (i) => [((i + 0.5) / r.row.length - 0.5) * r.win, 1 - Math.exp(-this.num('gain') * r.row[i])], 'rgba(255,180,74,.35)', 0.5 * u, false);
    const x = 292 * u, b = 60 * u; g.imageSmoothingEnabled = true; g.drawImage(this.maskCanvas, x, 12 * u, b, b); g.strokeStyle = INK.axis; g.lineWidth = 0.6 * u; g.strokeRect(x, 12 * u, b, b); g.textAlign = 'center'; g.font = `500 ${6 * u}px ${FONTS.mono}`; g.fillStyle = INK.text; g.fillText(`${r.maskSize.toFixed(2)} ${mm}`, x + b / 2, 80 * u);
    const F = fresnelNumber(a, z, white ? 550 : nm); g.textAlign = 'left'; g.font = `500 ${6.6 * u}px ${FONTS.mono}`; let y = 18 * u; const row = (k: string, v: string, c: string) => { g.fillStyle = 'rgba(223,233,220,.6)'; g.font = `400 ${5.6 * u}px ${FONTS.sans}`; g.fillText(k, 362 * u, y); g.fillStyle = c; g.font = `500 ${6.8 * u}px ${FONTS.mono}`; g.fillText(v, 362 * u, y + 8 * u); y += 22 * u; };
    row(t(L('ширина стекла', 'width of the glass')), `${r.win < 10 ? r.win.toFixed(1) : r.win.toFixed(0)} ${mm}`, INK.amber); row(t(L('число Френеля', 'Fresnel number')), F < 0.01 ? F.toExponential(0) : F.toFixed(2), INK.teal); row(t(F > 1 ? L('ближняя зона', 'near field') : F > 0.05 ? L('переход', 'in between') : L('дальняя зона', 'far field')), F > 1 ? t(L('тень', 'shadow')) : F > 0.05 ? t(L('Френель', 'Fresnel')) : t(L('Фраунгофер', 'Fraunhofer')), INK.violet);
  }

  protected onParam(key: string, _v: ParamValue): void { if (key === 'gain') { this.display.invalidate(); return; } if (key === 'nm' || key === 'white') this.colour(); if (key === 'shape') { const q = SETUP[this.params.str('shape') as Shape]; KEYS.forEach((k, i) => this.params.set(k, q[i])); this.ctx.consoles.markDirty(this); } this.fine = false; this.request(); }
  /** Saved in full: choosing an opening also changes these four. */
  protected getState(): unknown { return KEYS.map((k) => this.num(k)); }
  protected setState(v: any): void { if (Array.isArray(v)) KEYS.forEach((k, i) => Number.isFinite(v[i]) && this.params.set(k, v[i])); }
  protected frame(dt: number, i: FrameInfo): void { if (this.shown < 4 && ++this.shown === 4 && this.early) { this.show(this.early); this.early = null; }
    const goal = this.railZ(); this.zNow += (goal - this.zNow) * (1 - Math.exp(-9 * dt)); this.front.position.z = this.zNow; this.bellows.position.z = this.zNow + 0.014; this.bellows.scale.z = GZ - 0.03 - this.zNow - 0.014;
    const k = SHAPES.findIndex((s) => s.value === this.params.str('shape')), a = (k / 8) * Math.PI * 2; this.wheel.rotation.z += Math.atan2(Math.sin(a - this.wheel.rotation.z), Math.cos(a - this.wheel.rotation.z)) * (1 - Math.exp(-8 * dt));
    this.gain.value = this.num('gain'); const w = this.cur ? 1 : 0; this.fade.value += (w - this.fade.value) * (1 - Math.exp(-16 * dt));
    const y = CY - 0.26; this.beam.begin().color(this.tint.value, 1.1).move(0, y, BACK + 0.34).to(0, y, this.zNow - 0.06).end();
    if (i.distance < 8) this.display.draw(dt, (g, W, H) => this.draw(g, W, H), i.distance < 6);
  }
}
