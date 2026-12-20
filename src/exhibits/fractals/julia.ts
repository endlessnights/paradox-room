import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { cardioid, direct } from '../../science/deepZoom';
import { big, julia, WHEEL_PARAM, Wheel } from './common';

const { Fn, If, Loop, Break, uniform, vec2, vec3, vec4, float, int, dot, log, log2, mix, min, select, smoothstep, length } = TSL;
const R = 0.78, CY = 1.62, WIDE = 1.62, NEAREST = WIDE / 2e4, MAP = 0.25, MX = 0, MY = 0.83, MZ = 0.56, TILT = -0.62;
/** Map window: centre and half size in the plane of c. */
const M0 = -0.65, MS = 1.45;

/** A round mirror that shows the Julia set of the point c chosen on the dish below it or on the Mandelbrot picture. */
export class JuliaMirror extends Experiment {
  private wheel = new Wheel('peacock'); private field!: Field2D; private map!: Field2D; private draw!: Pass; private drawMap!: Pass; private cU = uniform(new THREE.Vector2()); private at = uniform(new THREE.Vector2()); private r = uniform(WIDE); private jit = uniform(new THREE.Vector2()); private mixU = uniform(1); private bands = uniform(1.6); private shift = uniform(0); private steps = uniform(260, 'int');
  private c = { x: -0.8, y: 0.156 }; private view = { x: 0, y: 0, r: WIDE }; private samples = 0; private key = ''; private mapKey = ''; private version = -1; private a = 0.6; private tray = new THREE.Group(); private pin!: THREE.Group; private path!: Lines; private screen!: Screen; private pull = { f: 0, u: 0, v: 0 }; private down = { u: 0, v: 0 }; private warn = 0; private life = 0; private hand = false;

  /** Frames drawn at any distance, so that the panel is never black from across the hall. */
  private first = 300;

  constructor() {
    super({
      id: 'julia', wing: 'fractals', title: L('Зеркало Жюлиа', 'The Julia mirror'), category: 'exact', size: { w: 1.9, d: 1.5, h: 2.5 }, console: { x: 1.3, z: 0.95, rot: -0.45 }, view: { x: -0.05, z: 2.25, look: 1.42 }, spot: 0.2, sound: { kind: 'crystal', gain: 0.2, pitch: 0.8 },
      card: {
        summary: L('Множество Мандельброта это карта, а каждая точка карты открывает собственную фигуру: множество Жюлиа. Блюдо внизу это карта, зеркало показывает, что спрятано под булавкой.', 'The Mandelbrot set is a map, and every point of the map opens a figure of its own: a Julia set. The dish below is the map, the mirror shows what hides under the pin.'),
        change: L('Водите булавку по блюду. Выберите тропу, и точка c пойдёт сама. Зеркало приближается колесом и двигается рукой. Щелчок по большой картине рядом тоже переставляет булавку.', 'Move the pin over the dish. Choose a path and the point c will walk by itself. Zoom the mirror with the wheel and drag it. A click on the big picture next to it moves the pin too.'),
        observe: L('Пока булавка внутри чёрного, фигура цельная. Стоит перейти берег, и она рассыпается в пыль. У самого берега узор зеркала похож на узор карты в том же месте.', 'While the pin is inside the black, the figure is in one piece. Cross the shore and it falls into dust. Close to the shore the pattern in the mirror resembles the map at the same spot.'),
        math: L('z′ = z² + c\nкарта: старт z = 0, меняется c\nзеркало: c одно, меняется старт z\nЦельная, если c в множестве\nМандельброта (Жюлиа и Фату, 1918)', 'z′ = z² + c\nmap: start at z = 0, vary c\nmirror: one c, vary the start z\nOne piece if c belongs to the\nMandelbrot set (Julia, Fatou, 1918)'),
        limits: L('Здесь обычные 32-битные числа, поэтому зеркало останавливается при увеличении в 20 000 раз. Больше 260 шагов не считается (при увеличении до 900), и медленные точки у берега выглядят внутренними. Цвета условны, внутри они показывают, как близко к нулю подходит точка.', 'Ordinary 32-bit numbers are used here, so the mirror stops at a magnification of 20,000. No more than 260 steps are counted (up to 900 when enlarged), so slow points near the shore look like inner ones. The colours are free; inside they show how close the point comes to zero.'),
      },
      params: {
        path: { type: 'enum', label: L('Тропа c', 'Path of c'), default: 'shore', options: [{ value: 'none', label: L('стоит', 'stays') }, { value: 'shore', label: L('берег', 'shore') }, { value: 'disc', label: L('левый круг', 'left disc') }, { value: 'axis', label: L('ось', 'axis') }, { value: 'ring', label: L('кольцо', 'ring') }] },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 3, default: 1, unit: '×', digits: 1 },
        off: { type: 'number', label: L('От берега', 'Off shore'), min: -0.1, max: 0.1, default: 0.012, digits: 3 },
        colours: WHEEL_PARAM('peacock'),
        bands: { type: 'number', label: L('Полосы', 'Bands'), min: 0.2, max: 5, default: 1.4, digits: 1 },
        shift: { type: 'number', label: L('Сдвиг цвета', 'Colour shift'), min: 0, max: 1, default: 0.05, digits: 2 },
        whole: { type: 'action', label: L('Всё целиком', 'The whole') },
      },
    });
  }
  /** Smooth colour of a start value z (Julia) or of c (map). */
  private shade(z0: N, c: N, d0: number, steps: N): N {
    const z = z0.toVar(), dz = vec2(d0, 0).toVar(), n = float(0).toVar(), r2 = float(0).toVar(), trap = float(9).toVar(), out = float(0).toVar(), W = this.wheel;
    Loop({ start: int(0), end: steps, type: 'int', condition: '<' }, () => {
      dz.assign(vec2(z.x.mul(dz.x).sub(z.y.mul(dz.y)), z.x.mul(dz.y).add(z.y.mul(dz.x))).mul(2).add(vec2(1 - d0, 0))); z.assign(vec2(z.x.mul(z.x).sub(z.y.mul(z.y)), z.x.mul(z.y).mul(2)).add(c)); r2.assign(dot(z, z)); n.addAssign(1); trap.assign(min(trap, r2)); If(r2.greaterThan(1e4), () => { out.assign(1); Break(); });
    });
    const mu = n.add(1).sub(log2(log2(r2.max(1.01)).mul(0.5))), dist = r2.sqrt().mul(log(r2.max(1.01))).div(length(dz).max(1e-9)), line = smoothstep(0, 1, dist.div(this.r.mul(0.004))), col = W.at(log(mu.max(0).add(2.5)).mul(this.bands).add(this.shift)).mul(line.mul(0.82).add(0.18)), inner = W.at(trap.sqrt().mul(0.9).add(0.42)).pow(1.5).mul(0.13).add(vec3(0.002, 0.003, 0.004)); return select(out.greaterThan(0.5), col, inner);
  }
  protected build(): void {
    const k = this.kit(), S = Math.round(760 * Math.min(1.1, Math.max(0.6, this.ctx.quality.simScale)) / 4) * 4; this.field = new Field2D(this.ctx.renderer, S, S); this.map = new Field2D(this.ctx.renderer, 512, 512);
    this.draw = this.field.pass((s: CellAccess) => Fn(() => vec4(mix(s.at(0, 0).rgb, this.shade(this.at.add(s.uv.add(this.jit).mul(2).sub(1).mul(this.r)), this.cU, 1, this.steps), this.mixU), 1))());
    this.drawMap = this.map.pass((s: CellAccess) => Fn(() => { const c = s.uv.add(this.jit).mul(2).sub(1).mul(MS).add(vec2(M0, 0)), o = length(s.uv.mul(2).sub(1)); return vec4(mix(s.at(0, 0).rgb, this.shade(c, c, 0, int(220)).mul(0.75).mul(smoothstep(1.0, 0.97, o)), this.mixU), 1); })());
    const glass = (f: Field2D, k1: number) => { const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x020203, roughness: 0.8, specularIntensity: 0 }), uv = TSL.uv(), px = TSL.fwidth(uv).mul(0.25); let c: N = vec3(0); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) c = c.add(f.sample(uv.add(px.mul(vec2(a, b)))).rgb); m.emissiveNode = c.mul(0.25 * k1).mul(GLOW); return m; };
    const mirror = this.add(new THREE.Mesh(new THREE.CircleGeometry(R, 160), glass(this.field, 0.95))); mirror.position.set(0, CY, 0.004);
    // ring, fork and pedestal of a large telescope mirror
    k.cyl('steelDark', R + 0.012, 0.05, [0, CY, -0.03], { r: [Math.PI / 2, 0, 0], seg: 128 }); k.lathe('brass', [[R - 0.004, 0.012], [R + 0.03, 0.02], [R + 0.044, 0], [R + 0.044, -0.05], [R + 0.02, -0.066], [R - 0.02, -0.066]], [0, CY, 0], { r: [Math.PI / 2, 0, 0], seg: 160 });
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; k.screw([Math.cos(a) * (R + 0.028), CY + Math.sin(a) * (R + 0.028), 0.016], [Math.PI / 2, 0, 0], 0.007, 'steel'); }
    const F = R + 0.1, arc: [number, number, number][] = []; for (let i = 0; i <= 28; i++) { const a = -Math.PI * (i / 28); arc.push([Math.cos(a) * F, CY + Math.sin(a) * F, -0.03]); } k.tube('iron', arc, 0.026, { sides: 12 });
    for (const s of [-1, 1]) { k.cyl('brass', 0.045, 0.06, [s * F, CY, -0.03], { r: [0, 0, Math.PI / 2], seg: 32, bevel: 0.006 }); k.knob('brassDark', 0.04, 0.05, [s * (F + 0.03), CY, -0.03], [0, 0, (-s * Math.PI) / 2]); k.rod('steel', [s * (R + 0.02), CY, -0.03], [s * F, CY, -0.03], 0.014, 14); }
    k.lathe('iron', [[0, 0], [0.4, 0], [0.42, 0.02], [0.4, 0.045], [0.2, 0.075], [0.12, 0.13], [0.085, 0.28], [0.07, 0.5], [0.085, CY - F - 0.04], [0.06, CY - F + 0.01], [0, CY - F + 0.02]], [0, 0, -0.03], { seg: 64 }); k.torus('brass', 0.078, 0.008, [0, 0.4, -0.03], { seg: 48, sides: 8 }); k.torus('brass', 0.4, 0.007, [0, 0.046, -0.03], { seg: 96, sides: 6 }); k.collider('cylinder', [0, 1.2, -0.03], [0.42, 2.4, 0.42]); this.contact(0, 0, 0.84, 0.84, true);
    // the dish with the map on an arm
    k.tube('iron', [[0, 0.5, 0.03], [0, 0.55, 0.25], [0, 0.66, 0.42], [0, MY - 0.06, MZ - 0.03]], 0.02, { smooth: 18, sides: 12 });
    const d = k.at(MX, MY, MZ, TILT + Math.PI / 2 - Math.PI / 2); d.cyl('brass', MAP + 0.03, 0.03, [0, 0, -0.02], { r: [Math.PI / 2, 0, 0], seg: 96, bevel: 0.006 }); d.torus('brassDark', MAP + 0.014, 0.011, [0, 0, 0.002], { r: [Math.PI / 2, 0, 0], seg: 120, sides: 10 }); for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, l = i % 3 ? 0.006 : 0.011; d.box('ivory', l, 0.0015, 0.001, [Math.cos(a) * (MAP + 0.0135), Math.sin(a) * (MAP + 0.0135), 0.0132], { bevel: 0, r: [0, 0, a] }); }
    screenCase(k.at(0, 0.52, MZ + 0.06, -0.5), 0.4, 0.1, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); k.rod('brass', [0, 0.5, MZ - 0.0], [0, MY - 0.08, MZ - 0.02], 0.009, 12); this.addKit(k); this.screen = new Screen(0.4, 0.1, 1600, 10); this.screen.mesh.material.clearcoat = 0; this.screen.mesh.material.specularIntensity = 0; this.screen.mesh.position.set(0, 0.52, MZ + 0.06); this.screen.mesh.rotation.x = -0.5; this.add(this.screen.mesh);
    this.tray.position.set(MX, MY, MZ); this.tray.rotation.x = TILT; this.add(this.tray); const dish = new THREE.Mesh(new THREE.CircleGeometry(MAP, 96), glass(this.map, 0.8)); dish.position.z = 0.002; this.tray.add(dish);
    this.path = new Lines(400, { width: 0.0016, bright: 0.8 }); this.path.mesh.position.z = 0.006; this.tray.add(this.path.mesh);
    this.pin = new THREE.Group(); const p = this.kit(); p.sphere(this.ctx.lib.glow(0xff5a20, 2.5), 0.011, [0, 0, 0.05], 20); p.rod('steel', [0, 0, 0.045], [0, 0, 0.002], 0.0016, 8); p.torus('brass', 0.009, 0.0014, [0, 0, 0.004], { r: [Math.PI / 2, 0, 0], seg: 24, sides: 6 }); this.pin.add(p.build('pin')); this.tray.add(this.pin);
    const grip = new THREE.Object3D(); grip.position.z = 0.03; this.pin.add(grip);
    const put = (x: number, y: number) => { const l = Math.hypot(x, y) / (MAP * 0.97); if (l > 1) { x /= l; y /= l; } this.params.set('path', 'none'); julia.set((x / MAP) * MS + M0, (y / MAP) * MS); };
    const ray = (o: THREE.Object3D, r: THREE.Ray, lift = 0): [number, number] | null => { const g = o.worldToLocal(r.origin.clone()), e = o.worldToLocal(r.origin.clone().add(r.direction)).sub(g); if (e.z > -1e-6) return null; g.addScaledVector(e, (lift - g.z) / e.z); return [g.x, g.y]; };
    this.touch({ object: this.tray, radius: MAP * 1.02, cursor: 'grab', hint: L('Переставить булавку c', 'Place the pin c'), reach: 3, onPress: (i) => { const h = ray(this.tray, i.ray); if (h) { this.hand = true; put(h[0], h[1]); } }, onDrag: (i) => { const h = ray(this.tray, i.ray); if (!h) return; if (i.fine) { const q = this.where(); put(q[0] + (h[0] - q[0]) * 0.06, q[1] + (h[1] - q[1]) * 0.06); } else put(h[0], h[1]); }, onRelease: () => { this.hand = false; } });
    this.touch({ object: mirror, box: new THREE.Box3(new THREE.Vector3(-R, -R, -0.02), new THREE.Vector3(R, R, 0.02)), cursor: 'grab', hint: L('Колесо: ближе. Тянуть: двигать', 'Wheel: zoom. Drag: move'), reach: 5,
      onPress: (i) => { const h = ray(mirror, i.ray); if (h) this.down = { u: h[0] / R, v: h[1] / R }; }, onDrag: (i) => { const h = ray(mirror, i.ray); if (!h) return; const u = h[0] / R, v = h[1] / R; this.view.x -= (u - this.down.u) * this.view.r; this.view.y -= (v - this.down.v) * this.view.r; this.down = { u, v }; this.hold(); },
      onWheel: (s, f) => { const h = ray(mirror, this.ctx.interaction.ray) ?? [0, 0]; this.pull = { f: this.pull.f + s * (f ? 0.08 : 0.28), u: h[0] / R, v: h[1] / R }; } });
    this.apply();
  }
  private hold(): void { const v = this.view; v.x = THREE.MathUtils.clamp(v.x, -1.7, 1.7); v.y = THREE.MathUtils.clamp(v.y, -1.5, 1.5); }
  private where(): [number, number] { return [((this.c.x - M0) / MS) * MAP, (this.c.y / MS) * MAP]; }
  /** Point of the chosen path. */
  private walk(a: number): [number, number] {
    const e = this.num('off'); switch (this.params.str('path')) { case 'shore': { const [x, y] = cardioid(a), [x1, y1] = cardioid(a + 1e-3), l = Math.hypot(x1 - x, y1 - y) || 1; return [x + ((y1 - y) / l) * e, y - ((x1 - x) / l) * e]; } case 'disc': return [-1 + (0.25 + e) * Math.cos(a), (0.25 + e) * Math.sin(a)]; case 'axis': return [-0.75 + 1.15 * Math.cos(a), e]; default: return [(0.7885 + e) * Math.cos(a), (0.7885 + e) * Math.sin(a)]; }
  }
  private apply(): void {
    this.wheel.set(this.params.str('colours')); this.bands.value = this.num('bands'); this.shift.value = this.num('shift'); this.samples = 0; this.mapKey = '';
    const b = this.path.begin().color(0xffd9a0, 0.55); if (this.params.str('path') !== 'none') for (let i = 0; i <= 260; i++) { const [x, y] = this.walk((i / 260) * Math.PI * 2 + 1e-4), u = ((x - M0) / MS) * MAP, v = (y / MS) * MAP; if (i) b.to(u, v, 0); else b.move(u, v, 0); } b.end();
  }
  protected onParam(_k: string, _v: ParamValue): void { this.apply(); }
  protected onAction(): void { this.view = { x: 0, y: 0, r: WIDE }; }
  protected onReset(): void { this.a = 0.6; this.view = { x: 0, y: 0, r: WIDE }; this.pull.f = 0; this.apply(); }
  protected getState(): unknown { return { a: +this.a.toFixed(4), c: [this.c.x, this.c.y], v: [this.view.x, this.view.y, this.view.r] }; }
  protected setState(s: any): void { const n = (q: any, k: number) => Array.isArray(q) && q.length === k && q.every(Number.isFinite); if (Number.isFinite(s?.a)) this.a = s.a; if (n(s?.c, 2)) julia.set(s.c[0], s.c[1]); if (n(s?.v, 3)) { this.view = { x: s.v[0], y: s.v[1], r: THREE.MathUtils.clamp(s.v[2], NEAREST, WIDE * 1.3) }; this.hold(); } }
  protected tick(dt: number): void { if (this.params.str('path') !== 'none' && !this.hand) { this.a = (this.a + dt * 0.055 * this.num('speed')) % (Math.PI * 2); } }
  protected frame(dt: number, info: FrameInfo): void {
    if (julia.version !== this.version) { if (this.version >= 0 && !this.hand && this.params.str('path') !== 'none') this.params.set('path', 'none'); this.version = julia.version; }
    const on = this.params.str('path') !== 'none', g = on ? this.walk(this.a) : [julia.x, julia.y], e = on ? 1 : Math.min(1, dt * 14); this.c.x += (g[0] - this.c.x) * e; this.c.y += (g[1] - this.c.y) * e; if (Math.abs(g[0] - this.c.x) + Math.abs(g[1] - this.c.y) < 1e-7) { this.c.x = g[0]; this.c.y = g[1]; }
    if (on) { julia.x = this.c.x; julia.y = this.c.y; } // the pin on the big picture walks along
    const v = this.view; this.warn -= dt; if (Math.abs(this.pull.f) > 1e-3) { const s = this.pull.f * Math.min(1, dt * 8), r = THREE.MathUtils.clamp(v.r * Math.exp(-s), NEAREST, WIDE * 1.3); this.pull.f -= s; if (r === v.r) { this.pull.f = 0; if (r === NEAREST) this.warn = 2.5; } v.x += this.pull.u * (v.r - r); v.y += this.pull.v * (v.r - r); v.r = r; this.hold(); }
    const q = this.where(); this.pin.position.set(q[0], q[1], 0);
    if (info.distance < 16 || this.first-- > 0) {
      const key = `${this.c.x},${this.c.y},${v.x},${v.y},${v.r}`; if (key !== this.key) { this.key = key; this.samples = 0; }
      const h = (b: number, i: number) => { let f = 1, o = 0, n = i; while (n > 0) { f /= b; o += f * (n % b); n = Math.floor(n / b); } return o; };
      if (this.samples < 10) { const i = this.samples, J = this.jit.value as THREE.Vector2; J.set(((i ? h(2, i) : 0.5) - 0.5) / this.field.w, ((i ? h(3, i) : 0.5) - 0.5) / this.field.w); (this.cU.value as THREE.Vector2).set(this.c.x, this.c.y); (this.at.value as THREE.Vector2).set(v.x, v.y); this.r.value = v.r; this.mixU.value = 1 / (i + 1); this.steps.value = Math.round(THREE.MathUtils.clamp(260 + 65 * Math.log2(WIDE / v.r), 200, 900)); this.field.run(this.draw); this.samples++; }
      const mk = `${this.params.str('colours')}${this.num('bands')}${this.num('shift')}`; if (mk !== this.mapKey) { this.mapKey = mk; this.r.value = MS; for (let i = 0; i < 6; i++) { (this.jit.value as THREE.Vector2).set((h(2, i) - 0.5) / 512, (h(3, i) - 0.5) / 512); this.mixU.value = 1 / (i + 1); this.map.run(this.drawMap); } }
    }
    this.life = direct(this.c.x, this.c.y, 1500); this.screen.draw(dt, (c, W, H) => {
      const f = H / 100; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `500 ${25 * f}px "PT Mono", Consolas, monospace`; c.fillStyle = INK.teal; c.fillText(`c = ${this.c.x.toFixed(4)} ${this.c.y < 0 ? '−' : '+'} ${Math.abs(this.c.y).toFixed(4)}i`, 12 * f, 26 * f);
      c.font = `700 ${22 * f}px "PT Sans Narrow", sans-serif`; c.fillStyle = this.warn > 0 ? INK.red : this.life < 0 ? INK.amber : INK.blue; c.fillText(t(this.warn > 0 ? L('ближе нельзя: кончились цифры', 'no nearer: out of digits') : this.life < 0 ? L('цельная фигура', 'one piece') : L('пыль из отдельных точек', 'dust of separate points')), 12 * f, 70 * f); c.textAlign = 'right'; c.fillStyle = INK.text; c.fillText(`× ${big(WIDE / v.r, 1)}`, W - 12 * f, 70 * f);
    }, info.distance < 6);
  }
  protected onDispose(): void { this.field.dispose(); this.map.dispose(); this.wheel.dispose(); this.path.dispose(); this.screen.dispose(); }
}
