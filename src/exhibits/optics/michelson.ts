import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { GLOW } from '../../rendering/adapt';
import { Lines } from '../../visual/lines';
import { wavelengthColor } from '../../visual/color';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { gasPath, intensity, LASER, SODIUM, tiltPath, type Source } from '../../science/interference';
import { beamMaterial, breadboard, dialTicks, foot, ringMount, solidGlass, tablePlane, whiteSet } from './parts';
import type { ModelKit } from '../../geometry/kit';

const { uniform, uniformArray, uv, vec3, float, int, cos, sin, length, dot, fwidth, smoothstep, Fn, Loop, color, mix } = TSL;
const TY = 0.84, BY = TY + 0.1, R = 0.56, SY = 1.66, SZ = -0.78, CONE = 0.16, BEAM = 10, CELL = 5, TAU = Math.PI * 2, NW = 22;
const BS: [number, number] = [0, 0.02], M1X = 0.72, M2Z = 0.34, LX = -0.66, OUT: [number, number, number] = [0, BY + 0.02, -0.34];

/** Michelson interferometer with a projected fringe field, computed from the path difference in every direction. */
export class Michelson extends Experiment {
  private u = { d: uniform(180), tilt: uniform(new THREE.Vector2()), kind: uniform(0), l: uniform(new THREE.Vector2(0.6328, 0.6328)), w: uniform(new THREE.Vector2(1, 0)), tint: uniform(new THREE.Color(1, 0, 0)), beam: uniform(new THREE.Color(1, 0, 0)), sodium: uniform(0), laser: uniform(1), white: uniform(0) };
  private rays!: Lines; private display!: Screen; private drum = new THREE.Group(); private knobs = [new THREE.Group(), new THREE.Group()]; private carriage = new THREE.Group(); private mirror1 = new THREE.Group(); private needle = new THREE.Group();
  private sweep = 0; private dir = 1; private shake = 0; private gas = 0; private count = 0; private lastD = NaN; private shown = '';

  constructor() {
    super({
      id: 'michelson', wing: 'optics', title: L('Интерферометр Майкельсона', 'The Michelson interferometer'), category: 'exact', size: { w: 2.2, d: 1.9, h: 2.35 }, spot: 0.22, console: { x: 1.45, z: 0.95, rot: -0.5 }, view: { x: -0.1, z: 1.5, look: 1.32 }, sound: { kind: 'crystal', gain: 0.12, pitch: 1 },
      card: {
        summary: L('Луч делится надвое, проходит два плеча и снова встречается сам с собой. Картина на экране меняется, если зеркало сдвинуть на десятитысячную долю миллиметра.', 'A beam is split, travels along two arms and meets itself again. The picture on the screen changes when a mirror moves by a ten-thousandth of a millimetre.'),
        change: L('Вращайте барабан спереди: он двигает зеркало. Два винта справа наклоняют второе зеркало. Выберите источник, накачайте воздух в трубку, толкните стол.', 'Turn the drum in front: it moves a mirror. Two screws on the right tilt the other mirror. Choose the light source, pump air into the tube, knock on the table.'),
        observe: L('Без наклона видны кольца, с наклоном полосы. У натрия полосы исчезают через каждые 0,29 мм: это биение двух близких жёлтых линий. Белый свет даёт полосы, только когда плечи равны с точностью до микрона.', 'Without tilt you see rings, with tilt stripes. Sodium fringes vanish every 0.29 mm: two close yellow lines drift out of step. White light makes fringes only while the arms are equal to within a micron.'),
        math: L('Δ = 2d·cos θ + 2(αx·x + αy·y) + 2(n − 1)l\nI = I₀/2·(1 + V·cos(2πΔ/λ))\nОдна полоса: сдвиг зеркала на λ/2\nНатрий: λ₁λ₂ / 2(λ₂ − λ₁) = 0,29 мм\nГаз: n − 1 = 2,77·10⁻⁴ на 1 бар', 'Δ = 2d·cos θ + 2(αx·x + αy·y) + 2(n − 1)l\nI = I₀/2·(1 + V·cos(2πΔ/λ))\nOne fringe: mirror moved by λ/2\nSodium: λ₁λ₂ / 2(λ₂ − λ₁) = 0.29 mm\nGas: n − 1 = 2.77·10⁻⁴ per bar'),
        limits: L('Плечи считаются скомпенсированными, зеркала идеально плоскими. Сдвиг зеркала на столе не виден глазом, как и в жизни. Натриевая лампа и белый свет в действительности дают картину намного бледнее.', 'The arms are assumed to be compensated and the mirrors perfectly flat. The travel of the mirror is too small to see, as in real life. With a sodium lamp or white light the real picture is far dimmer.'),
      },
      params: {
        source: { type: 'enum', label: L('Источник', 'Source'), default: 'red', options: [{ value: 'red', label: L('633 нм', '633 nm') }, { value: 'green', label: L('532 нм', '532 nm') }, { value: 'sodium', label: L('натрий', 'sodium') }, { value: 'white', label: L('белый', 'white') }] },
        coarse: { type: 'number', label: L('Зеркало', 'Mirror'), min: -400, max: 400, default: 190, step: 1, unit: L('мкм', 'µm'), digits: 0 },
        fine: { type: 'number', label: L('Точно', 'Fine'), min: -3, max: 3, default: 0, step: 0.01, unit: L('мкм', 'µm'), digits: 2 },
        sweep: { type: 'number', label: L('Мотор', 'Motor'), min: 0, max: 1, default: 0.12, unit: L('мкм/с', 'µm/s'), digits: 2 },
        tiltX: { type: 'number', label: L('Наклон X', 'Tilt X'), min: -60, max: 60, default: 0, unit: '″', digits: 0 },
        tiltY: { type: 'number', label: L('Наклон Y', 'Tilt Y'), min: -60, max: 60, default: 0, unit: '″', digits: 0 },
        gas: { type: 'number', label: L('Воздух', 'Air in tube'), min: 0, max: 2, default: 1, unit: L('бар', 'bar'), digits: 2 },
        zero: { type: 'action', label: L('Равные плечи', 'Equal arms'), color: 0x2f7f86 },
        knock: { type: 'action', label: L('Толкнуть', 'Knock'), color: 0xa8321e },
      },
    });
  }

  /** Fringe field at a point of the unit disc, linear RGB. */
  private fringes(p: N): N {
    const { d, tilt, l, w, kind, tint } = this.u, waves = uniformArray(whiteSet(NW).flatMap((q) => [new THREE.Vector4(q.c.r, q.c.g, q.c.b, q.nm / 1000)]), 'vec4');
    return Fn(() => {
      const r2 = dot(p, p), delta = d.mul(2).mul(float(1).sub(r2.mul((CONE * CONE) / 2))).add(dot(tilt, p)).toVar(), fw = fwidth(delta).toVar(), vis = smoothstep(0.75, 0.3, fw.div(l.x)), one = (q: N) => cos(delta.mul(TAU).div(q)).mul(vis).mul(0.5).add(0.5);
      const mono = tint.mul(one(l.x).mul(w.x).add(one(l.y).mul(w.y))).toVar(), sum = vec3(0).toVar();
      TSL.If(kind.greaterThan(0.5), () => {
        const dk = (1 / 0.405 ** 2 - 1 / 0.69 ** 2) / NW;
        Loop({ start: int(0), end: int(NW), type: 'int', condition: '<' }, ({ i }: any) => { const q = waves.element(i).toVar(), x = delta.mul(Math.PI).mul(q.w.mul(dk / 2)).abs().add(1e-4).toVar(), v = sin(x).div(x).mul(smoothstep(0.75, 0.3, fw.div(q.w))); sum.addAssign(q.rgb.mul(cos(delta.mul(TAU).div(q.w)).mul(v).mul(0.5).add(0.5))); });
        mono.assign(sum);
      });
      return mono;
    })();
  }

  protected build(): void {
    const k = this.kit(); this.table(k); this.easel(k); this.optics(k); this.addKit(k); this.add(tablePlane(1.82, 0.86, breadboard(), TY + 0.0008)); this.moving();
    // projected fringes on a round ground glass
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x3c3a36, roughness: 0.7, side: THREE.DoubleSide }), p = uv().sub(0.5).mul(2).toVar(), r = length(p), f = this.fringes(p), edge = smoothstep(1, 0.93, r), vig = mix(float(0.45), float(1), smoothstep(1, 0.1, r));
    m.emissiveNode = f.mul(vig).mul(edge).mul(mix(0.72, 1.2, this.u.kind)).mul(GLOW); m.name = 'fringes'; const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 72), m); disc.position.set(0, SY, SZ + 0.012); disc.receiveShadow = true; this.add(disc);
    // oblique light cone from the projection lens to the screen
    const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], idx: number[] = [], n = 64; for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, e = [Math.cos(a) * R, SY + Math.sin(a) * R, SZ + 0.02]; pos.push(OUT[0], OUT[1], OUT[2], e[0], e[1], e[2]); for (let q = 0; q < 2; q++) nor.push(Math.cos(a), Math.sin(a), 0.5); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(((n + 1) * 4)).fill(0), 2)); g.setIndex(idx); const cone = new THREE.Mesh(g, beamMaterial(this.u.beam, 0.035)); cone.renderOrder = 6; this.add(cone);
    this.rays = new Lines(40, { width: 0.006, minPx: 1.5 }); this.add(this.rays.mesh);
    const w = 0.44, h = 0.25, at: [number, number, number] = [0.62, TY + 0.265, -0.27], rot: [number, number, number] = [-0.12, -0.22, 0], q = this.kit(); screenCase(q, w, h, at, rot, { mat: 'enamelBlack', depth: 0.06 }); for (const s of [-1, 1]) { q.rod('brass', [at[0] + s * 0.14, TY, at[2] - 0.05], [at[0] + s * 0.14, TY + 0.15, at[2] - 0.045], 0.008); q.cyl('steelDark', 0.028, 0.01, [at[0] + s * 0.14, TY + 0.005, at[2] - 0.05]); } this.addKit(q, 'display');
    this.display = new Screen(w, h, 1500, 14); this.display.mesh.position.set(...at); this.display.mesh.rotation.set(...rot); this.add(this.display.mesh); this.defer(() => this.display.dispose());
    this.applySource(); this.gas = this.num('gas');
  }
  private table(k: ModelKit): void {
    k.block('marbleBlack', 1.96, 0.13, 0.98, [0, TY - 0.13, 0], { bevel: 0.012 }); k.box('brass', 1.98, 0.012, 1.0, [0, TY - 0.125, 0], { bevel: 0.003 });
    for (const s of [-1, 1]) { const x = s * 0.72; k.block('concreteDark', 0.34, TY - 0.21, 0.78, [x, 0, 0], { bevel: 0.015 }); k.box('steelDark', 0.36, 0.02, 0.8, [x, 0.01, 0]); k.box('brass', 0.345, 0.01, 0.785, [x, 0.1, 0], { bevel: 0.002 }); for (const z of [-0.25, 0.25]) { k.lathe('rubber', [[0.07, 0], [0.085, 0.015], [0.07, 0.03], [0.085, 0.045], [0.07, 0.06], [0.085, 0.07], [0.07, 0.08]], [x, TY - 0.21, z], { seg: 28 }); k.collider('box', [x, 0.3, 0], [0.34, 0.6, 0.78]); } }
    k.box('brass', 0.46, 0.108, 0.005, [0, TY - 0.064, 0.491], { bevel: 0.002 }); k.box('enamelBlack', 0.445, 0.093, 0.006, [0, TY - 0.064, 0.4925], { bevel: 0.001 }); k.label(L('А. МАЙКЕЛЬСОН · 1881', 'A. MICHELSON · 1881'), [0, TY - 0.05, 0.4962], 0.032, { font: 'serif', weight: 700 }); k.label(L('линейка с ценой деления в полволны', 'a ruler marked in half wavelengths'), [0, TY - 0.086, 0.4962], 0.021, { font: 'serif', italic: true, weight: 600 });
    k.collider('box', [0, TY / 2 + 0.2, 0], [1.96, TY - 0.3, 0.98]);
  }
  private easel(k: ModelKit): void {
    const z = SZ; k.torus('brass', R + 0.022, 0.024, [0, SY, z], { r: [Math.PI / 2, 0, 0], seg: 96, sides: 14 }); k.torus('brassDark', R + 0.006, 0.01, [0, SY, z + 0.02], { r: [Math.PI / 2, 0, 0], seg: 96, sides: 8 }); k.cyl('enamelBlack', R, 0.008, [0, SY, z - 0.006], { r: [Math.PI / 2, 0, 0], seg: 72 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.hexBolt([Math.cos(a) * (R + 0.024), SY + Math.sin(a) * (R + 0.024), z + 0.02], [Math.PI / 2, 0, 0], 0.008, 'steel'); }
    for (const s of [-1, 1]) { const x = s * (R + 0.1); k.box('walnutGloss', 0.06, SY + 0.04, 0.07, [x, (SY + 0.04) / 2, z], { bevel: 0.01, grain: 'y' }); k.box('walnut', 0.09, 0.07, 0.36, [x, 0.035, z], { bevel: 0.015, grain: 'z' }); k.cyl('brass', 0.02, 0.16, [s * (R + 0.09), SY, z], { r: [0, 0, Math.PI / 2], seg: 20 }); k.knob('brass', 0.042, 0.035, [s * (R + 0.132), SY, z], [0, 0, (-s * Math.PI) / 2]); k.sphere('brass', 0.032, [x, SY + 0.07, z], 16); }
    k.box('walnut', 2 * R + 0.2, 0.07, 0.04, [0, 0.4, z], { bevel: 0.01, grain: 'x' }); k.collider('box', [0, SY / 2 + 0.3, z], [2 * R + 0.3, SY + 0.6, 0.12]);
  }
  private optics(k: ModelKit): void {
    const side: { r: [number, number, number] } = { r: [0, 0, Math.PI / 2] }, h = BY - TY, g = k.at(LX - 0.16, BY, BS[1]);
    g.box('enamelBlack', 0.28, 0.07, 0.075, [0, 0, 0], { bevel: 0.01 }); g.cyl('brass', 0.02, 0.03, [0.155, 0, 0], { ...side, seg: 28 }); for (const x of [-0.09, 0.09]) g.box('steelDark', 0.04, h - 0.034, 0.06, [x, -0.035 - (h - 0.034) / 2, 0]); g.label(L('ЛАЗЕР', 'LASER'), [0, 0.002, 0.0382], 0.02, { weight: 700 });
    // lamp house for sodium and white light
    const q = k.at(LX - 0.14, TY, -0.27); q.lathe('brassDark', [[0.075, 0], [0.075, 0.02], [0.062, 0.03], [0.062, 0.21], [0.05, 0.23], [0.035, 0.235], [0.035, 0.255], [0.045, 0.26], [0.045, 0.268], [0, 0.275]], [0, 0, 0], { seg: 36 }); for (let i = 0; i < 5; i++) q.torus('brass', 0.063, 0.003, [0, 0.16 + i * 0.011, 0], { seg: 36, sides: 6 }); q.cyl('brass', 0.024, 0.05, [0.07, BY - TY, 0], { ...side, seg: 24 });
    const lamp = new THREE.MeshBasicNodeMaterial(); lamp.colorNode = mix(vec3(0.02), color(0xff9a1e).mul(3), this.u.sodium).add(vec3(1, 0.9, 0.72).mul(4).mul(this.u.white)).mul(GLOW); lamp.name = 'lamp'; q.cyl(lamp, 0.016, 0.002, [0.0952, BY - TY, 0], { ...side, seg: 24 }); q.sphere(lamp, 0.018, [0, 0.115, 0.051], 14); q.torus('brass', 0.021, 0.004, [0, 0.115, 0.06], { r: [Math.PI / 2, 0, 0], seg: 24 });
    for (const z of [-0.27, BS[1]]) { const p = k.at(-0.46, BY, z); const s = z < -0.1 ? 1 : -1; p.box('mirror', 0.05, 0.05, 0.004, [0, 0, 0], { r: [0, s * (Math.PI / 4) + (s > 0 ? Math.PI / 2 : 0), 0], bevel: 0.0005 }); foot(p.at(0, -0.026, 0), h - 0.026, 0.026); }
    // splitter cube and compensator
    const c = k.at(BS[0], BY, BS[1]), glass = solidGlass(0xcfe2e8, { body: 0.16, rim: 0.4, name: 'cube' }), film = solidGlass(0xe0b070, { body: 0.4, rim: 0.3, name: 'film' }); c.box(glass, 0.08, 0.08, 0.08, [0, 0, 0], { bevel: 0.002 }); c.box(film, 0.112, 0.079, 0.0008, [0, 0, 0], { r: [0, Math.PI / 4, 0], bevel: 0 }); c.block('steelDark', 0.1, h - 0.04, 0.1, [0, -h, 0], { bevel: 0.004 }); c.box('brass', 0.094, 0.005, 0.094, [0, -0.0425, 0]);
    // gas cell in the right arm
    const a = k.at(0.34, BY, BS[1]), tube = solidGlass(0xbfe0e6, { body: 0.08, rim: 0.65, name: 'cell' }); a.lathe(tube, [[0.03, -0.1], [0.03, 0.1]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg: 32 }); for (const s of [-1, 1]) { a.at(s * 0.1, 0, 0).lathe('brass', [[0.02, -0.01], [0.037, -0.01], [0.037, 0.01], [0.02, 0.01], [0.02, -0.01]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg: 32 }); foot(a.at(s * 0.1, -0.037, 0), h - 0.037, 0.024); }
    a.tube('brass', [[0, 0.03, 0], [0, 0.06, 0], [0, 0.085, 0.02], [0, 0.1, 0.02]], 0.004, { smooth: 14 }); a.gaugeCase(0.034, [0, 0.135, 0.03]); dialTicks(a, 0.03, 21, [0, 0.135, 0.0312], { arc: 4.4, mat: 'black', len: 0.004 }); a.label('bar', [0, 0.122, 0.0316], 0.008, { color: '#222222' }); a.tube('rubber', [[0, 0.03, -0.01], [0.02, 0.07, -0.06], [0.03, -0.05, -0.12], [0.02, -h + 0.008, -0.16], [-0.06, -h + 0.008, -0.2]], 0.005, { smooth: 26 }); a.lathe('leatherRed', [[0, -0.055], [0.014, -0.05], [0.03, -0.025], [0.034, 0], [0.028, 0.03], [0.01, 0.05], [0.006, 0.06]], [-0.12, -h + 0.034, -0.2], { r: [0, 0, -Math.PI / 2], seg: 24 });
    // output lens and tilted mirror
    const o = k.at(0, BY, -0.19); ringMount(o.at(0, 0, 0, 0, Math.PI / 2, 0), 0.03, 'brass', 0.018); const lg = solidGlass(0xbfe0e6, { body: 0.12, rim: 0.6, name: 'cell' }); o.sphere(lg, 0.027, [0, 0, 0], 20); foot(o.at(0, -0.037, 0), h - 0.037, 0.028);
    const e = k.at(OUT[0], BY, OUT[2]); e.box('mirror', 0.06, 0.07, 0.004, [0, 0.0, -0.012], { r: [-0.63, 0, 0], bevel: 0 }); e.box('enamelBlack', 0.068, 0.078, 0.008, [0, -0.004, -0.018], { r: [-0.63, 0, 0] }); foot(e.at(0, -0.04, -0.02), h - 0.04, 0.028);
    // way of the moving mirror
    k.box('steelDark', 0.13, 0.016, 0.2, [0, TY + 0.008, M2Z], { bevel: 0.003 }); for (const s of [-1, 1]) k.box('steel', 0.012, 0.012, 0.2, [s * 0.04, TY + 0.021, M2Z]); k.block('steelDark', 0.11, 0.1, 0.022, [0, TY + 0.016, M2Z + 0.1], { bevel: 0.004 }); k.cyl('steel', 0.017, 0.06, [0, BY - 0.012, M2Z + 0.135], { r: [Math.PI / 2, 0, 0], seg: 28 }); k.box('brass', 0.006, 0.001, 0.05, [0, BY + 0.0055, M2Z + 0.135], { bevel: 0 });
  }
  private moving(): void {
    const side: { r: [number, number, number] } = { r: [0, 0, Math.PI / 2] }, h = BY - TY;
    let k = this.kit(); k.box('steelDark', 0.11, 0.018, 0.09, [0, -h + 0.037, 0.02]); k.box('mirror', 0.075, 0.075, 0.005, [0, 0, 0], { bevel: 0.0008 }); k.box('enamelBlack', 0.085, 0.09, 0.014, [0, -0.004, 0.0105], { bevel: 0.003 }); k.box('steelDark', 0.05, 0.05, 0.02, [0, -0.04, 0.02]); this.carriage.add(k.build('carriage')); this.carriage.position.set(0, BY, M2Z); this.add(this.carriage);
    k = this.kit(); k.cyl('brass', 0.034, 0.05, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 48 }); k.knob('brassDark', 0.04, 0.03, [0, 0, 0.022], [Math.PI / 2, 0, 0]); for (let i = 0; i < 50; i++) { const a = (i / 50) * TAU; k.box('black', 0.0009, 0.0008, i % 5 ? 0.008 : 0.014, [Math.cos(a) * 0.0341, Math.sin(a) * 0.0341, -0.024 + (i % 5 ? 0.004 : 0.007)], { r: [0, 0, a + Math.PI / 2], bevel: 0 }); } k.box('ivory', 0.004, 0.03, 0.001, [0, 0.018, 0.0525], { bevel: 0 });
    this.drum.add(k.build('drum')); this.drum.position.set(0, BY - 0.012, M2Z + 0.185); this.add(this.drum);
    this.turnable(this.drum, 0.06, L('барабан: 1 деление = 0,02 мкм', 'drum: one mark = 0.02 µm'), (r) => this.nudge(r * 0.5));
    k = this.kit(); k.box('mirror', 0.005, 0.075, 0.075, [0, 0, 0], { bevel: 0.0008 }); k.box('enamelBlack', 0.014, 0.09, 0.09, [0.0105, 0, 0], { bevel: 0.003 }); this.mirror1.add(k.build('mirror1')); this.mirror1.position.set(M1X, BY, BS[1]); this.add(this.mirror1);
    k = this.kit(); k.box('steelDark', 0.014, 0.1, 0.1, [0.035, 0, 0], { bevel: 0.003 }); k.box('steelDark', 0.08, 0.016, 0.11, [0.03, -h + 0.008, 0]); k.box('steelDark', 0.016, h - 0.05, 0.05, [0.035, -h / 2 - 0.025, 0]); for (const [y, z] of [[0.034, 0.034], [0.034, -0.034], [-0.034, 0.034]]) k.cyl('brass', 0.0035, 0.04, [0.035, y, z], side); const g = k.build('mount1'); g.position.copy(this.mirror1.position); this.add(g);
    [[0.034, -0.034], [-0.034, 0.034]].forEach(([y, z], i) => { const q = this.kit(); q.knob('brass', 0.021, 0.026, [0, 0, 0], [0, 0, -Math.PI / 2]); q.box('ivory', 0.0012, 0.012, 0.002, [0.0265, 0.011, 0], { bevel: 0 }); const o = this.knobs[i]; o.add(q.build('tilt')); o.position.set(M1X + 0.055, BY + y, BS[1] + z); this.add(o); this.turnable(o, 0.032, i ? L('наклон X', 'tilt X') : L('наклон Y', 'tilt Y'), (r) => { const p = i ? 'tiltX' : 'tiltY'; this.params.set(p, this.num(p) + r * 8); this.ctx.consoles.markDirty(this); }); });
    k = this.kit(); k.box('enamelRed', 0.0022, 0.026, 0.0012, [0, 0.01, 0], { bevel: 0 }); k.cyl('brass', 0.004, 0.003, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); this.needle.add(k.build('needle')); this.needle.position.set(0.34, BY + 0.135, BS[1] + 0.033); this.add(this.needle);
  }
  /** Moves the mirror by `um` micrometres, carrying from the fine to the coarse setting. */
  private nudge(um: number): void { let f = this.num('fine') + um; if (Math.abs(f) > 3) { const c = Math.round(f); this.params.set('coarse', this.num('coarse') + c); f -= c; } this.params.set('fine', f); this.ctx.consoles.markDirty(this); }
  private get source(): Source { return this.params.str('source') as Source; }
  private applySource(): void {
    const s = this.source, U = this.u, c = s === 'white' ? new THREE.Color(1, 0.97, 0.9) : wavelengthColor(s === 'sodium' ? 589.3 : LASER[s] * 1000); U.kind.value = s === 'white' ? 1 : 0; U.tint.value.copy(c); U.beam.value.copy(c); U.sodium.value = s === 'sodium' ? 1 : 0; U.white.value = s === 'white' ? 1 : 0; U.laser.value = s === 'red' || s === 'green' ? 1 : 0;
    if (s === 'sodium') { U.l.value.set(SODIUM[0][0], SODIUM[1][0]); U.w.value.set(SODIUM[0][1], SODIUM[1][1]); } else if (s !== 'white') { U.l.value.set(LASER[s], LASER[s]); U.w.value.set(1, 0); } else U.l.value.set(0.55, 0.55);
    const y = BY, b = this.rays.begin().color(c, U.laser.value ? 1.9 : 1.25), z0 = BS[1]; if (U.laser.value) b.move(LX + 0.012, y, z0).to(0, y, z0); else b.move(LX - 0.04, y, -0.27).to(-0.46, y, -0.27).to(-0.46, y, z0).to(0, y, z0);
    b.color(c, U.laser.value ? 1.3 : 0.85); b.move(0, y, z0).to(M1X, y, z0); b.move(0, y, z0).to(0, y, M2Z - 0.003); b.color(c, U.laser.value ? 1.9 : 1.25); b.move(0, y, z0).to(0, y, OUT[2]); b.end(); this.lastD = NaN; this.shown = '';
  }
  /** Air fills both arms, so the tube only counts by the difference from 1 bar. */
  private distance(): number { const j = this.shake > 0.002 ? this.shake * (0.5 * Math.sin(this.time * 97) + 0.32 * Math.sin(this.time * 61 + 1) + 0.2 * Math.sin(this.time * 143)) : 0; return this.num('coarse') + this.num('fine') + this.sweep + gasPath(CELL, this.gas - 1) / 2 + j; }

  protected onParam(key: string, _v: ParamValue): void {
    if (key === 'source') { this.applySource(); if (this.source === 'white') { if (Math.abs(this.num('coarse')) > 2) this.zero(); if (Math.hypot(this.num('tiltX'), this.num('tiltY')) < 6) this.params.set('tiltX', 22); this.ctx.consoles.markDirty(this); } }
  }
  private zero(): void { this.params.set('coarse', 0); this.params.set('fine', 0); this.params.set('gas', 1); this.sweep = 0; this.ctx.consoles.markDirty(this); }
  protected onAction(key: string): void { if (key === 'zero') this.zero(); else { this.shake = 1; this.ctx.audio.blip(this.root.getWorldPosition(new THREE.Vector3()).setY(0.8), { freq: 90, dur: 0.25, gain: 0.5 }); } }
  protected onReset(): void { this.sweep = 0; this.dir = 1; this.shake = 0; this.gas = 1; this.count = 0; this.applySource(); }
  protected getState(): unknown { return { s: +this.sweep.toFixed(3), n: Math.round(this.count), p: ['coarse', 'fine', 'gas', 'tiltX'].map((k) => this.num(k)) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.sweep = THREE.MathUtils.clamp(v.s, -1.6, 1.6); if (Number.isFinite(v?.n)) this.count = v.n; if (Array.isArray(v?.p)) ['coarse', 'fine', 'gas', 'tiltX'].forEach((k, i) => Number.isFinite(v.p[i]) && this.params.set(k, v.p[i])); }
  protected tick(dt: number): void {
    this.sweep += this.dir * this.num('sweep') * dt; if (Math.abs(this.sweep) > 1.5) { this.sweep = Math.sign(this.sweep) * 1.5; this.dir = -Math.sign(this.sweep); }
    this.shake *= Math.exp(-dt * 1.5); this.gas += (this.num('gas') - this.gas) * (1 - Math.exp(-dt * 1.4));
  }
  protected frame(dt: number, i: FrameInfo): void {
    const d = this.distance(), U = this.u; if (!Number.isNaN(this.lastD)) this.count += (2 * (d - this.lastD)) / U.l.value.x; this.lastD = d; U.d.value = d; U.tilt.value.set(tiltPath(BEAM / 2, this.num('tiltX')), tiltPath(BEAM / 2, this.num('tiltY')));
    this.drum.rotation.z = -(this.num('coarse') + this.num('fine') + this.sweep) * 2 * 0.6; this.carriage.position.z = M2Z + this.num('coarse') * 1e-6; this.mirror1.rotation.set(0, this.num('tiltX') * 0.0012, this.num('tiltY') * 0.0012); this.knobs[0].rotation.x = this.num('tiltY') * 0.125; this.knobs[1].rotation.x = this.num('tiltX') * 0.125; this.needle.rotation.z = 2.2 - (Math.min(2, this.gas) / 2) * 4.4;
    if (i.distance < 8) this.display.draw(dt, (g, w, h) => this.draw(g, w, h, d), i.distance < 5);
  }
  private draw(g: CanvasRenderingContext2D, W: number, H: number, d: number): void {
    const s = this.source, u = H / 100, wide = s === 'sodium', span = wide ? 420 : 3, c = wide ? 0 : s === 'white' && Math.abs(d) < 4 ? 0 : d, col = `#${new THREE.Color().copy(this.u.tint.value).getHexString()}`, ink = s === 'white' ? INK.text : col;
    const p = new Plot(g, { x: 16 * u, y: 17 * u, w: W - 26 * u, h: 47 * u }, { min: c - span, max: c + span, ticks: 4, label: t(L('зеркало, мкм', 'mirror, µm')), format: (v) => v.toFixed(wide ? 0 : 1) }, { min: 0, max: 1, ticks: 2 }); p.frame(t(L('СВЕТ В ЦЕНТРЕ ЭКРАНА', 'LIGHT AT THE CENTRE')), 5.6 * u);
    if (wide) p.clip(() => { g.fillStyle = col; const n = 300; for (let i = 0; i < n; i++) { const x = -span + (2 * span * i) / n, e = Math.hypot(1 / 3 + (2 / 3) * Math.cos((2 * Math.PI * x) / 291), (2 / 3) * Math.sin((2 * Math.PI * x) / 291)) / 2; g.globalAlpha = 0.6; g.fillRect(p.X(x), p.Y(0.5 + e), p.r.w / n + 1, p.Y(0.5 - e) - p.Y(0.5 + e)); } g.globalAlpha = 1; });
    else p.fn((x) => intensity(s, 2 * x), ink, 0.9 * u, 360);
    g.strokeStyle = '#fff'; g.lineWidth = 0.5 * u; g.beginPath(); g.moveTo(p.X(d), p.r.y); g.lineTo(p.X(d), p.r.y + p.r.h); g.stroke(); p.dot(d, intensity(s, 2 * d), '#ffffff', 1.7 * u);
    g.font = `500 ${8 * u}px ${FONTS.mono}`; g.textAlign = 'left'; g.fillStyle = INK.amber; g.fillText(`d = ${d.toFixed(2)} ${t(L('мкм', 'µm'))}`, 8 * u, 88 * u); g.textAlign = 'right'; g.fillStyle = INK.teal; g.fillText(`${t(L('полос', 'fringes'))}: ${this.count.toFixed(1)}`, W - 8 * u, 88 * u);
  }
}
