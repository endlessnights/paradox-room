import { viewReady } from '../../rendering/views';
import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import type { ModelKit } from '../../geometry/kit';
import { GLOW } from '../../rendering/adapt';

const { uniform, uniformArray, uv, vec2, vec3, float, int, texture, sin, cos, sqrt, max, log2, smoothstep, hash, floor, time, Loop, Fn, positionLocal, normalLocal } = TSL;
/** Inner half width, depth, height; hole height; screen size. */
const HW = 1.02, HD = 1.36, TH = 2.42, WALL = 0.07, PY = 1.52, SW = 1.56, SH = 1.17, RX = 0.91, HOLE_Z = HD + WALL, DOOR = [-1.28, -0.34], GAP = 0.055, FOCUS = 0.8;
const HOLES: [number, number][][] = [[[0, 0]], [[-0.5, 0], [0.5, 0]], [[0, 0.58], [-0.5, -0.29], [0.5, -0.29]], [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]], [[0, 0], [-0.75, 0.75], [0.75, 0.75], [-0.75, -0.75], [0.75, -0.75]]];

/** A dark room with a hole in the wall. The picture on the screen is the hall outside, seen from the hole. */
export class CameraObscura extends Experiment {
  private rt!: THREE.RenderTarget; private cam = new THREE.PerspectiveCamera(); private u = { blur: uniform(0), gain: uniform(0.5), aspect: uniform(SW / SH), n: uniform(1), off: uniformArray(Array.from({ length: 5 }, () => new THREE.Vector2()), 'vec2'), noise: uniform(0), dist: uniform(0.85) };
  private easel = new THREE.Group(); private iris = new THREE.Group(); private dots: THREE.Object3D[] = []; private lens!: THREE.Object3D; private shotAt = -1; private wait = 0; private eyePoint = new THREE.Vector3(); private dist = 0.85; private warm = false; private lastPush = -1;

  constructor() {
    super({
      id: 'camera-obscura', wing: 'optics', title: L('Камера-обскура', 'Camera obscura'), category: 'simplified', size: { w: 2.3, d: 3.0, h: 3.3 }, spot: 0.15, console: { x: 1.62, z: 0.75, rot: 0.55 }, view: { x: 0, z: -0.85, look: 1.52 }, sound: { kind: 'air', gain: 0.05, pitch: 0.6 },
      card: {
        summary: L('Тёмная комната с отверстием в стене рисует на экране весь зал: живой, цветной и вверх ногами. Линзы здесь нет, только прямые лучи.', 'A dark room with a hole in its wall paints the whole hall on a screen: live, in colour and upside down. There is no lens, only straight rays.'),
        change: L('Войдите внутрь через занавес. Крутите кольцо у отверстия, двигайте экран за ручки, вставьте линзу или проколите ещё несколько дырочек.', 'Step inside past the curtain. Turn the ring of the hole, move the screen by its handles, put in the lens or prick a few more holes.'),
        observe: L('Маленькая дырочка даёт резкую, но тёмную картинку, большая даёт яркую и размытую. Совсем крошечная снова размывает: вмешивается дифракция. Каждое новое отверстие добавляет ещё одну картинку.', 'A small hole gives a sharp but dark picture, a large one a bright and blurred picture. A tiny one blurs again: diffraction steps in. Every extra hole adds one more picture.'),
        math: L('Размер картинки: h′ = h·L/s\nРазмытие: b = d·(1 + L/s) + 2,44·λL/d\nЯркость: E ~ (d/L)²·cos⁴θ\nЛучшая дырочка: d ≈ 1,9·√(λL)\nЛинза: 1/f = 1/L + 1/s', 'Image size: h′ = h·L/s\nBlur: b = d·(1 + L/s) + 2.44·λL/d\nBrightness: E ~ (d/L)²·cos⁴θ\nBest hole: d ≈ 1.9·√(λL)\nLens: 1/f = 1/L + 1/s'),
        limits: L('Картинка снимается настоящей камерой из точки отверстия. Разница яркостей сильно сжата: глазу пришлось бы привыкать к темноте минут десять. Размытие одинаково для близких и далёких предметов.', 'The picture is taken live from the position of the hole. Differences of brightness are strongly compressed: a real eye would need ten minutes to get used to the dark. The blur is the same for near and far things.'),
      },
      params: {
        pin: { type: 'number', label: L('Отверстие', 'Hole'), min: 0.2, max: 40, default: 5, log: true, unit: L('мм', 'mm'), digits: 1 },
        dist: { type: 'number', label: L('До экрана', 'To screen'), min: 40, max: 130, default: 85, unit: L('см', 'cm'), digits: 0 },
        holes: { type: 'number', label: L('Сколько дыр', 'How many'), min: 1, max: 5, default: 1, step: 1, digits: 0 },
        lens: { type: 'bool', label: L('Линза f = 80', 'Lens f = 80'), default: false },
      },
    });
  }

  protected build(): void {
    const q = this.ctx.quality.simScale, h = q < 0.75 ? 360 : 540; this.rt = new THREE.RenderTarget(Math.round((h * SW) / SH), h, { type: THREE.HalfFloatType, samples: this.ctx.quality.msaa, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.defer(() => this.rt.dispose());
    const k = this.kit(); this.booth(k); this.addKit(k); this.makeIris(); this.makeScreen(); this.curtain();
  }
  private booth(k: ModelKit): void {
    const inner = new THREE.MeshBasicNodeMaterial(), to = vec3(0, PY, float(HOLE_Z).sub(this.u.dist)).sub(positionLocal).toVar(), r2 = to.dot(to).add(0.12); inner.colorNode = vec3(1, 0.86, 0.7).mul(normalLocal.dot(to.normalize()).max(0).div(r2).mul(this.u.gain).mul(0.011).add(0.0011)).mul(GLOW); inner.name = 'lampblack'; const W = HW + WALL, D = HD + WALL, t = WALL * 0.62, o = WALL - t, y0 = 0.14;
    // black lining and the outer joinery; the door is in the +x side near the back
    const lining = (w: number, h: number, d: number, x: number, y: number, z: number) => k.box(inner, w, h, d, [x, y, z], { bevel: 0 }), slab = (w: number, h: number, d: number, x: number, y: number, z: number, g: 'x' | 'y' | 'z' = 'y') => k.box('walnut', w, h, d, [x, y, z], { bevel: 0.003, grain: g });
    const H = TH, dz = DOOR[1] - DOOR[0], dc = (DOOR[0] + DOOR[1]) / 2, front = D - DOOR[1], fc = (D + DOOR[1]) / 2, back = DOOR[0] + D, bc = (DOOR[0] - D) / 2, lintel = H - 2.08;
    for (const [z, s] of [[HD + o / 2, 1], [-HD - o / 2, -1]]) { if (s < 0) { lining(2 * HW, H, o, 0, H / 2, z); slab(2 * W, H, t, 0, H / 2, -D + t / 2); } else { const r = 0.16; for (const q of [-1, 1]) { lining(HW - r, H, o, q * (HW + r) / 2, H / 2, z); slab(W - r, H, t, q * (W + r) / 2, H / 2, D - t / 2); } for (const [a, b] of [[0, PY - r], [PY + r, H]]) { lining(2 * r, b - a, o, 0, (a + b) / 2, z); slab(2 * r, b - a, t, 0, (a + b) / 2, D - t / 2); } } }
    lining(o, H, 2 * HD, -HW - o / 2, H / 2, 0); slab(t, H, 2 * D, -W + t / 2, H / 2, 0); lining(o, H, front - WALL, HW + o / 2, H / 2, fc - WALL / 2); slab(t, H, front, W - t / 2, H / 2, fc); lining(o, H, back - WALL, HW + o / 2, H / 2, bc + WALL / 2); slab(t, H, back, W - t / 2, H / 2, bc); lining(o, lintel, dz, HW + o / 2, H - lintel / 2, dc); slab(t, lintel, dz, W - t / 2, H - lintel / 2, dc, 'z');
    lining(2 * HW, 0.02, 2 * HD, 0, H - 0.01, 0); lining(2 * HW, 0.012, 2 * HD, 0, 0.006, 0);
    // plinth, cornice, roof
    for (const s of [-1, 1]) { k.box('walnutGloss', 2 * W + 0.08, y0, 0.05, [0, y0 / 2, s * (D + 0.01)], { bevel: 0.01, grain: 'x' }); k.box('brass', 2 * W + 0.06, 0.01, 0.02, [0, y0 + 0.01, s * (D + 0.01)], { bevel: 0.002 }); } k.box('walnutGloss', 0.05, y0, 2 * D, [-W - 0.01, y0 / 2, 0], { bevel: 0.01, grain: 'z' }); k.box('walnutGloss', 0.05, y0, front, [W + 0.01, y0 / 2, fc], { bevel: 0.01, grain: 'z' });
    k.box('walnutGloss', 2 * W + 0.08, 0.07, 2 * D + 0.08, [0, H + 0.035, 0], { bevel: 0.015, grain: 'x' }); k.box('brass', 2 * W + 0.11, 0.014, 2 * D + 0.11, [0, H + 0.076, 0], { bevel: 0.004 }); k.box('walnutGloss', 2 * W + 0.18, 0.05, 2 * D + 0.18, [0, H + 0.107, 0], { bevel: 0.018, grain: 'x' });
    k.surface('enamelBlack', (u, v) => { const a = u * Math.PI * 2 + Math.PI / 4, s = 1 - v, c = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), p = s ** 1.5 * 0.95 + s * 0.05; return [(Math.cos(a) / c) * W * p, H + 0.13 + 0.6 * v, (Math.sin(a) / c) * D * p]; }, 64, 14); k.lathe('brass', [[0.07, 0], [0.075, 0.02], [0.03, 0.05], [0.02, 0.07], [0.045, 0.1], [0.045, 0.12], [0.012, 0.16], [0, 0.24]], [0, H + 0.71, 0], { seg: 28 });
    // corner posts and panels outside
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('walnutGloss', 0.1, H, 0.1, [sx * (W - 0.02), H / 2, sz * (D - 0.02)], { bevel: 0.014, grain: 'y' }); for (const y of [0.32, H - 0.14]) k.box('brass', 0.106, 0.012, 0.106, [sx * (W - 0.02), y, sz * (D - 0.02)], { bevel: 0.003 }); }
    const panel = (x: number, z: number, ry: number, w: number, y: number, h: number) => { const p = k.at(x, y, z, 0, ry, 0); p.box('walnutGloss', w, h, 0.022, [0, 0, 0.006], { bevel: 0.009, grain: 'y' }); for (const s of [-1, 1]) { p.box('brass', w - 0.06, 0.004, 0.004, [0, s * (h / 2 - 0.03), 0.018], { bevel: 0 }); p.box('brass', 0.004, h - 0.06, 0.004, [s * (w / 2 - 0.03), 0, 0.018], { bevel: 0 }); } };
    for (const i of [-1, 0, 1]) panel(-W, i * 0.86, -Math.PI / 2, 0.76, 1.28, 1.9); for (const i of [0, 1]) panel(W, DOOR[1] + 0.48 + i * 0.82, Math.PI / 2, 0.74, 1.28, 1.9); for (const s of [-1, 1]) panel(s * 0.66, D, 0, 0.5, 1.28, 1.9); panel(0, D, 0, 0.64, 0.72, 0.78);
    // title board and eye
    k.box('brass', 0.74, 0.15, 0.012, [0, 2.16, D + 0.006], { bevel: 0.004 }); k.box('enamelBlack', 0.72, 0.13, 0.014, [0, 2.16, D + 0.0075], { bevel: 0.003 }); k.label(L('КАМЕРА-ОБСКУРА', 'CAMERA OBSCURA'), [0, 2.185, D + 0.0152], 0.058, { font: 'serif', weight: 700 }); k.label(L('вход за занавесом справа', 'the way in is behind the curtain'), [0, 2.128, D + 0.0152], 0.026, { font: 'serif', italic: true });
    // hole plate
    const p = k.at(0, PY, D); p.lathe('brass', [[0.236, 0], [0.236, 0.016], [0.17, 0.02], [0.15, 0.03], [0.115, 0.03], [0.11, 0.012], [0.026, 0.012]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 72 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.hexBolt([Math.cos(a) * 0.212, Math.sin(a) * 0.212, 0.016], [Math.PI / 2, 0, 0], 0.008, 'steel'); } p.lathe('brassDark', [[0.236, -0.002], [0.25, 0.002], [0.25, 0.01], [0.236, 0.012]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 72 }); lining(0.36, 0.36, 0.006, 0, PY, HD - 0.004);
    // rails for the screen
    for (const s of [-1, 1]) { k.rod('brassDark', [s * RX, 0.12, -0.1], [s * RX, 0.12, HD], 0.012); k.rod('brassDark', [s * RX, TH - 0.06, -0.1], [s * RX, TH - 0.06, HD], 0.01); }
    const wall = (cx: number, cz: number, w: number, d: number, y = H / 2, h = H) => k.collider('box', [cx, y, cz], [w, h, d]); wall(0, HD + WALL / 2, 2 * W, WALL); wall(0, -HD - WALL / 2, 2 * W, WALL); wall(-HW - WALL / 2, 0, WALL, 2 * D); wall(HW + WALL / 2, fc, WALL, front); wall(HW + WALL / 2, bc, WALL, back); wall(HW + WALL / 2, dc, WALL, dz, H - lintel / 2, lintel);
    for (const z of DOOR) k.box('walnutGloss', 0.1, 2.1, 0.045, [W - 0.03, 1.05, z], { bevel: 0.008, grain: 'y' }); k.box('walnutGloss', 0.1, 0.06, dz + 0.05, [W - 0.03, 2.11, dc], { bevel: 0.008, grain: 'z' }); k.rod('brass', [W + 0.05, 2.06, DOOR[0] - 0.04], [W + 0.05, 2.06, DOOR[1] + 0.1], 0.011); for (const z of [DOOR[0] - 0.05, DOOR[1] + 0.11]) k.sphere('brass', 0.02, [W + 0.05, 2.06, z], 14);
  }
  private curtain(): void {
    const k = this.kit(), x = HW + WALL + 0.05, z1 = DOOR[1] + 0.07, z0 = DOOR[1] - 0.3; k.surface('velvet', (u, v) => { const y = 2.04 * (1 - v) + 0.03 * v, tie = Math.exp(-(((y - 1.05) / 0.28) ** 2)), w = (z1 - z0) * (1 - 0.55 * tie), z = z1 - u * w, f = Math.sin(u * 46) * 0.018 * (0.6 + 0.4 * v) * (1 - 0.4 * tie); return [x + f, y, z]; }, 120, 40); k.surface('velvet', (u, v) => { const y = 0.03 * (1 - v) + 2.04 * v, tie = Math.exp(-(((y - 1.05) / 0.28) ** 2)), w = (z1 - z0) * (1 - 0.55 * tie), z = z1 - u * w, f = Math.sin(u * 46) * 0.018 * (0.6 + 0.4 * (1 - v)) * (1 - 0.4 * tie); return [x + f - 0.002, y, z]; }, 120, 40); k.torus('brass', 0.088, 0.007, [x, 1.05, z1 - 0.085], { seg: 24, sides: 8 }); for (let i = 0; i < 7; i++) k.torus('brass', 0.016, 0.0025, [x, 2.056, z1 - 0.02 - i * 0.055], { r: [Math.PI / 2, 0, 0], seg: 16, sides: 6 }); this.addKit(k, 'curtain');
  }
  private makeIris(): void {
    const k = this.kit(), z = HOLE_Z; k.torus('brassDark', 0.088, 0.011, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 64, sides: 12 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.knob('brass', 0.008, 0.012, [Math.cos(a) * 0.099, Math.sin(a) * 0.099, 0], [0, 0, a - Math.PI / 2]); } this.iris.add(k.build('iris')); this.iris.position.set(0, PY, z + 0.034); this.add(this.iris);
    // the same control inside, on the screen side of the wall
    const w = this.kit(); w.torus('brass', 0.07, 0.008, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 48, sides: 10 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; w.rod('brass', [0, 0, 0], [Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0], 0.005); } w.rod('brassDark', [0, 0, 0], [0, 0, 0.5], 0.006); const inside = new THREE.Group(); inside.add(w.build('remote')); inside.position.set(-0.86, 1.15, 0.02); this.add(inside); this.remote = inside; const br = this.kit(); br.box('brassDark', 0.16, 0.026, 0.022, [-0.94, 1.15, 0.12], { bevel: 0.003 }); br.cyl('brass', 0.015, 0.03, [-0.86, 1.15, 0.12], { r: [Math.PI / 2, 0, 0], seg: 20, bevel: 0.002 }); this.addKit(br, 'bracket');
    const turn = (r: number) => { this.params.set('pin', this.num('pin') * Math.exp(r * 0.8)); this.ctx.consoles.markDirty(this); }; this.turnable(this.iris, 0.13, L('кольцо отверстия', 'ring of the hole'), turn); this.turnable(inside, 0.1, L('размер отверстия', 'size of the hole'), turn);
    const disc = new THREE.CircleGeometry(1, 40), black = new THREE.MeshBasicNodeMaterial(); black.colorNode = vec3(0.0005); black.name = 'hole'; for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(disc, black); m.position.set(0, PY, z + 0.0245); this.add(m); this.dots.push(m); }
    const pk = this.kit(); pk.cyl('brassDark', 0.1, 0.008, [0, PY, z + 0.02], { r: [Math.PI / 2, 0, 0], seg: 48, bevel: 0.001 }); this.addKit(pk, 'plate'); const g = this.kit(); g.lathe('glass', [[0.03, 0], [0.026, 0.006], [0.014, 0.01], [0, 0.011]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 }); g.torus('brass', 0.032, 0.004, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 }); this.lens = g.build('lens'); this.lens.position.set(0, PY, z + 0.026); this.add(this.lens);
  }
  private remote!: THREE.Group;
  private makeScreen(): void {
    const k = this.kit(), b = 0.035, w = SW / 2 + b / 2, h = SH / 2 + b / 2; for (const s of [-1, 1]) { k.box('walnutGloss', SW + 2 * b, b, 0.03, [0, s * h, 0], { bevel: 0.004, grain: 'x' }); k.box('walnutGloss', b, SH, 0.03, [s * w, 0, 0], { bevel: 0.004, grain: 'y' }); k.rod('brassDark', [s * RX, 0.1 - PY, 0], [s * RX, TH - 0.04 - PY, 0], 0.012); k.box('brassDark', 0.06, 0.05, 0.04, [s * (RX - 0.03), 0, 0], { bevel: 0.004 }); k.rod('brass', [s * (RX - 0.02), -0.12, -0.05], [s * (RX - 0.02), 0.12, -0.05], 0.011); for (const y of [-0.11, 0.11]) k.rod('brass', [s * (RX - 0.02), y, -0.05], [s * (RX - 0.01), y, 0], 0.006); } this.easel.add(k.build('easel')); this.easel.position.set(0, PY, HOLE_Z - 0.85); this.add(this.easel);
    const U = this.u, m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), tex = texture(this.rt.texture), TAPS = 20;
    m.colorNode = Fn(() => {
      const p = uv().toVar(), q = vec2(p.x.oneMinus(), p.y).toVar(), sum = vec3(0).toVar(), r = U.blur, lod = max(log2(r.mul(this.rt.height).mul(0.32).add(1e-5)), 0).toVar(), spin = hash(floor(p.mul(900)).dot(vec2(1, 913))).mul(6.283).toVar();
      Loop({ start: int(0), end: int(5), type: 'int', condition: '<', name: 'ih' }, ({ ih }: any) => { TSL.If(float(ih).lessThan(U.n), () => { const c = q.add(U.off.element(ih)).toVar(); Loop({ start: int(0), end: int(TAPS), type: 'int', condition: '<', name: 'it' }, ({ it }: any) => { const f = float(it).add(0.5).div(TAPS), a = float(it).mul(2.39996).add(spin), o = vec2(cos(a).div(U.aspect), sin(a)).mul(sqrt(f)).mul(r), s = c.add(o), on = smoothstep(0, 0.004, s.x).mul(smoothstep(1, 0.996, s.x)).mul(smoothstep(0, 0.004, s.y)).mul(smoothstep(1, 0.996, s.y)); sum.addAssign(tex.sample(s).level(lod).rgb.mul(on)); }); }); });
      const x = p.sub(0.5).mul(vec2(SW, SH)), c4 = U.dist.mul(U.dist).div(U.dist.mul(U.dist).add(x.dot(x))).pow(2), grain = hash(floor(p.mul(vec2(780, 585))).dot(vec2(1, 701)).add(floor(time.mul(24)).mul(17.3))).sub(0.5).mul(U.noise);
      return sum.div(TAPS).mul(c4).mul(U.gain).mul(grain.add(1)).add(vec3(0.004, 0.0035, 0.003).mul(GLOW).mul(grain.add(1)));
    })(); m.name = 'obscura-screen';
    const s = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), m); s.rotation.y = Math.PI; s.userData.live = true; this.easel.add(s); s.onBeforeRender = () => { this.shotAt = performance.now(); const v = this.ctx.portals.viewpoints; if (this.lastPush !== this.ctx.renderer.info.frame) { this.lastPush = this.ctx.renderer.info.frame; v.push(this.eyePoint.clone()); } };
    for (const x of [0.02 - RX, RX - 0.02]) { const g = new THREE.Object3D(); g.position.set(x, 0, -0.05); this.easel.add(g); this.touch({ object: g, box: new THREE.Box3(new THREE.Vector3(-0.1, -0.2, -0.05), new THREE.Vector3(0.1, 0.2, 0.06)), cursor: 'grab', hint: L('двигать экран', 'move the screen'), reach: 2.6, onDrag: (i) => this.shift(i.dy * (i.fine ? 0.05 : 0.25)), onWheel: (n, f) => this.shift(-n * (f ? 0.5 : 2.5)) }); }
  }
  private shift(cm: number): void { this.params.set('dist', this.num('dist') + cm); this.ctx.consoles.markDirty(this); }

  // ------------------------------------------------------------ life
  protected frame(dt: number, i: FrameInfo): void {
    const U = this.u, e = 1 - Math.exp(-8 * dt); this.dist += (this.num('dist') / 100 - this.dist) * e; const Ld = this.dist, lens = this.params.bool('lens'), n = lens ? 1 : Math.round(this.num('holes')), d = (lens ? 45 : this.num('pin')) / 1000, far = 7; this.easel.position.z = HOLE_Z - Ld; U.dist.value = Ld; U.n.value = n;
    const b = lens ? d * Math.abs(1 + Ld / far - Ld / FOCUS) + 0.0004 : d * (1 + Ld / far) + (2.44 * 550e-9 * Ld) / d; U.blur.value = b / 2 / SH; HOLES[n - 1].forEach(([x, y], j) => (U.off.array[j] as THREE.Vector2).set((-x * GAP * (1 + Ld / far)) / SW, (-y * GAP * (1 + Ld / far)) / SH));
    const light = (d / 0.005) ** 2 * (0.85 / Ld) ** 2; U.gain.value = Math.min(1.7, 0.7 * light ** 0.24); U.noise.value = Math.min(0.5, 0.05 / light ** 0.4);
    const r = this.num('pin') / 2000; this.iris.rotation.z = -Math.log(this.num('pin')) * 0.8; this.remote.rotation.z = this.iris.rotation.z; this.lens.visible = lens; this.dots.forEach((m, j) => { m.visible = j < n; if (j < n) { const [x, y] = HOLES[n - 1][j]; m.position.x = x * GAP; m.position.y = PY + y * GAP; m.scale.setScalar(lens ? 0.026 : Math.max(0.0012, r)); } });
    this.shoot(dt, i);
  }
  /** Takes the picture from the hole, only while somebody can see the screen. */
  private shoot(dt: number, i: FrameInfo): void {
    const r = this.ctx.renderer, c = this.cam, base = this.ctx.camera; this.wait -= dt; this.eyePoint.set(0, PY, HOLE_Z + 0.05).applyMatrix4(this.root.matrixWorld); if (i.distance > 4 || this.wait > 0 || (this.warm && performance.now() - this.shotAt > 400)) return; this.wait = 1 / 15;
    c.coordinateSystem = base.coordinateSystem; (c as any)._reversedDepth = (base as any)._reversedDepth; c.layers.mask = base.layers.mask; c.near = 0.06; c.far = 30; c.aspect = SW / SH; c.fov = (2 * Math.atan(SH / 2 / this.dist) * 180) / Math.PI; c.updateProjectionMatrix(); c.position.copy(this.eyePoint); c.up.set(0, 1, 0); c.lookAt(_v.set(0, PY, HOLE_Z + 1.05).applyMatrix4(this.root.matrixWorld)); c.updateMatrixWorld(true);
    const t = r.getRenderTarget(), mrt = r.getMRT(), was = this.lens.visible; r.setMRT(null); r.setRenderTarget(this.rt); this.lens.visible = this.easel.visible = false; try { if ((this.warm = viewReady(r, this.ctx.scene, c, this.rt))) { r.setRenderTarget(this.rt); r.render(this.ctx.scene, c); } } finally { this.lens.visible = was; this.easel.visible = true; r.setRenderTarget(t); r.setMRT(mrt); }
  }
}
const _v = new THREE.Vector3();
