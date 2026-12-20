/**
 * The heart of the building: a seven-metre sculpture whose real body is four-
 * dimensional. Hanging projectors throw its three-dimensional shadow into the
 * atrium; six flywheels on the desk turn it in the six planes of 4D space.
 */
import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { PLANES, PLANE_NAMES, apply4, orthonormalize4, rotatePlane, type V4 } from '../../science/math4';
import { cellEdges, cliffordFigure, hopfFigure, kleinFigure, polytope, polytopeFigure, slice, type Figure4, type Polytope, type PolytopeName } from '../../science/polytopes';
import { Dust4, Edges4, Faces4, Section4, Verts4, View4 } from '../../visual/figure4';

const C = new THREE.Vector3(0, 7.15, 0), R = 3.45;
type Form = PolytopeName | 'hopf' | 'clifford' | 'klein';
const FORMS: { id: Form; name: ReturnType<typeof L>; thick: number; poly: boolean }[] = [
  { id: '8', name: L('Тессеракт', 'Tesseract'), thick: 0.05, poly: true }, { id: '16', name: L('16-ячейник', '16-cell'), thick: 0.05, poly: true }, { id: '24', name: L('24-ячейник', '24-cell'), thick: 0.036, poly: true },
  { id: '600', name: L('600-ячейник', '600-cell'), thick: 0.021, poly: true }, { id: '120', name: L('120-ячейник', '120-cell'), thick: 0.017, poly: true }, { id: '5', name: L('5-ячейник', '5-cell'), thick: 0.058, poly: true },
  { id: 'hopf', name: L('Гиперсфера', 'Hypersphere'), thick: 0.026, poly: false }, { id: 'clifford', name: L('Тор Клиффорда', 'Clifford torus'), thick: 0.016, poly: false }, { id: 'klein', name: L('Бутылка Клейна', 'Klein bottle'), thick: 0.02, poly: false },
];
const WHEEL_R = 0.125, WHEELS_X = [-1.02, -0.66, -0.3, 0.3, 0.66, 1.02], ORDER = [0, 1, 3, 2, 4, 5]; // ordinary planes on the left, planes through w on the right

export class HyperSculpture extends Experiment {
  private view4 = new View4();
  private edges = new Edges4(this.view4, 1200, { segments: 9, sides: 8, emissive: 0.9 });
  private verts = new Verts4(this.view4, 600, 12);
  private faces = new Faces4(this.view4);
  private dust = new Dust4(this.view4, 2600, 0.04);
  private section = new Section4(2600);
  private omega = new Float64Array(6);
  private angle = new Float64Array(6);
  private wheels: { spin: THREE.Object3D; needle: THREE.Object3D; held: boolean; vel: number; hover: boolean }[] = [];
  private lights: THREE.PointLight[] = [];
  private beams = TSL.uniform(0.6);
  private form: Form = '8';
  private from: Form | null = null;
  private morphT = 1;
  private cycleT = 0;
  private roundNow = 0; private stereo = 0; private orthoNow = 0; private eyeNow = 2; private thickNow = 0.05; private facesNow = 0; private secNow = 0;
  private selfSet = false;
  private rotated: V4[] = [];
  private cellCache = new Map<string, [number, number][][]>();
  private hue = new THREE.Color();

  constructor() {
    super({
      id: 'hypersculpture', wing: 'atrium', title: L('Тень четырёхмерного тела', 'The Shadow of a Four-Dimensional Body'), category: 'exact',
      size: { w: 8.4, d: 8.4, h: 12.5 }, spot: 0, view: { x: 0, z: 8.55, look: 5.2 }, console: { x: 2.35, z: 7.55, rot: -0.2 },
      sound: { kind: 'crystal', gain: 0.9 },
      card: {
        summary: L('Куб отбрасывает плоскую тень. Точно так же тело из четырёхмерного пространства отбрасывает объёмную. Здесь висит такая тень: предмет целиком в наш зал не помещается.', 'A cube casts a flat shadow. In the same way a body from four-dimensional space casts a solid one. This is such a shadow: the whole object does not fit into our hall.'),
        change: L('Раскрутите штурвалы: три левых вращают в обычных плоскостях, три медных через четвёртую ось W. На пульте: форма, вид проекции, сечение, скругление рёбер.', 'Spin the handwheels: the three on the left turn the body in ordinary planes, the three copper ones turn it through the fourth axis W. The console sets the form, the projection, the section and the rounding of edges.'),
        observe: L('Крутите только XW: фигура выворачивается, внутренний куб становится наружным. Ни одно ребро при этом не меняет длины, меняется только тень. Включите сечение и двигайте W: так тело проходило бы сквозь наш мир.', 'Turn only XW: the figure turns inside out and the inner cube becomes the outer one. No edge changes its length, only the shadow changes. Switch the section on and move W: this is how the body would pass through our world.'),
        math: L('v ∈ R⁴,  v\' = R·v,  R ∈ SO(4)\nR = произведение вращений в XY, XZ, XW, YZ, YW, ZW\nПерспектива: p = xyz · √(D²−1) / (D − w)\nПараллельная: p = xyz\nСтереографическая: D > 1 у самого полюса\nСечение: тело ∩ {w = c}, каждая ячейка режется точно\nГиперсфера: окружности Хопфа\n(cos α·e^i(t+φ), sin α·e^it)', 'v ∈ R⁴,  v\' = R·v,  R ∈ SO(4)\nR = product of rotations in XY, XZ, XW, YZ, YW, ZW\nPerspective: p = xyz · √(D²−1) / (D − w)\nParallel: p = xyz\nStereographic: D just above the pole, D > 1\nSection: body ∩ {w = c}, every cell is cut exactly\nHypersphere: Hopf circles\n(cos α·e^i(t+φ), sin α·e^it)'),
        limits: L('Координаты вершин и вращения точные (64 бита на процессоре, 32 на видеокарте). Толщина рёбер, цвет и блеск добавлены художником. Превращение одной фигуры в другую: красивый перелёт рёбер, а не непрерывная деформация многогранника. Сечение есть только у шести многогранников.', 'Vertices and rotations are exact (64-bit on the CPU, 32-bit on the GPU). Edge thickness, colour and shine are artistic. The change from one figure to another is a graceful flight of edges, not a continuous deformation of the polytope. Only the six polytopes can be sectioned.'),
      },
      params: {
        form: { type: 'enum', label: L('Форма', 'Form'), default: '8', options: FORMS.map((f) => ({ value: f.id, label: f.name })) },
        proj: { type: 'enum', label: L('Проекция', 'Projection'), default: 'persp', options: [{ value: 'persp', label: L('Перспектива', 'Perspective') }, { value: 'ortho', label: L('Параллельная', 'Parallel') }, { value: 'stereo', label: L('Стереограф.', 'Stereographic') }] },
        eye: { type: 'number', label: L('Глаз в 4D', '4D eye'), min: 1.25, max: 8, default: 1.9, log: true, digits: 2 },
        round: { type: 'number', label: L('Скругление', 'Roundness'), min: 0, max: 1, default: 0, digits: 2 },
        section: { type: 'enum', label: L('Сечение', 'Section'), default: 'off', options: [{ value: 'off', label: L('нет', 'none') }, { value: 'both', label: L('внутри тени', 'in shadow') }, { value: 'only', label: L('только оно', 'alone') }] },
        w: { type: 'number', label: L('Срез по W', 'Slice at W'), min: -1, max: 1, default: 0, digits: 2 },
        sweep: { type: 'bool', label: L('Водить срез', 'Sweep slice'), default: false },
        cycle: { type: 'bool', label: L('Сам меняется', 'Self-changing'), default: true },
        drift: { type: 'number', label: L('Дрейф', 'Drift'), min: 0, max: 2, default: 0.6, digits: 2 },
        inertia: { type: 'number', label: L('Выбег колёс', 'Flywheel run'), min: 0, max: 1, default: 0.86, digits: 2 },
        faces: { type: 'number', label: L('Грани', 'Faces'), min: 0, max: 1, default: 0.3, digits: 2 },
        thick: { type: 'number', label: L('Толщина', 'Thickness'), min: 0.3, max: 2.5, default: 1, digits: 2 },
        scheme: { type: 'enum', label: L('Цвет', 'Colour'), default: 'depth', options: [{ value: 'depth', label: L('глубина W', 'depth W') }, { value: 'dir', label: L('направление', 'direction') }] },
        dust: { type: 'bool', label: L('Пыль S³', 'S³ dust'), default: true },
        align: { type: 'action', label: L('Выпрямить', 'Align'), color: 0x2f6f9e },
        stop: { type: 'action', label: L('Стоп', 'Stop'), color: 0xb3261c },
      },
    });
  }

  protected build(): void {
    this.hangings(); this.desk();
    const g = new THREE.Group(); g.position.copy(C); this.root.add(g);
    this.view4.scale.value = R;
    g.add(this.faces.mesh, this.edges.mesh, this.verts.mesh, this.dust.mesh, this.section.mesh, this.section.rim);
    // the same geometry again, as a table model under the bell jar
    const mini = new THREE.Group(); mini.position.set(0, 1.56, 6.6); mini.scale.setScalar(0.048);
    for (const m of [this.faces.mesh, this.edges.mesh, this.verts.mesh]) { const c = new THREE.Mesh(m.geometry, m.material); c.frustumCulled = false; c.renderOrder = m.renderOrder; mini.add(c); this.mini.push([c, m]); }
    this.root.add(mini);
    for (const c of [0xffb25e, 0xffe2b8, 0x5aa2ff]) { const l = this.glow(c, 0, 17, [0, C.y, 0]); this.lights.push(l); }
    rotatePlane(this.view4.matrix, 0, 2, 0.5); rotatePlane(this.view4.matrix, 1, 2, 0.32); rotatePlane(this.view4.matrix, 0, 3, 0.35);
    this.show(this.form);
    this.insideView = { label: L('Вы в центре четырёхмерного тела', 'You are at the centre of the four-dimensional body'), fov: 88, update: (cam) => { const P = this.ctx.player; cam.position.copy(this.root.position).add(C); cam.quaternion.setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ')); } };
  }
  private mini: [THREE.Mesh, THREE.Mesh][] = [];

  /** Ring truss under the dome with eight projector arms. */
  private hangings(): void {
    const k = this.kit(), n = 8, y = 11.5, r = 4.55;
    for (const [rr, yy, t] of [[r, y, 0.05], [r, y - 0.42, 0.04], [r - 0.34, y - 0.2, 0.034]]) k.torus('steelDark', rr, t, [0, yy, 0], { seg: 96, sides: 10 });
    k.torus('brass', r + 0.052, 0.013, [0, y, 0], { seg: 96, sides: 6 }); k.torus('brass', r + 0.042, 0.011, [0, y - 0.42, 0], { seg: 96, sides: 6 });
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, b = ((i + 0.5) / 48) * Math.PI * 2, p = (q: number, rr: number, yy: number): [number, number, number] => [Math.cos(q) * rr, yy, Math.sin(q) * rr]; k.rod('steel', p(a, r, y), p(b, r, y - 0.42), 0.011, 6); k.rod('steel', p(b, r, y - 0.42), p(a + (Math.PI * 2) / 48, r, y), 0.011, 6); k.rod('steel', p(a, r, y), p(a, r - 0.34, y - 0.2), 0.009, 6); k.rod('steel', p(a, r, y - 0.42), p(a, r - 0.34, y - 0.2), 0.009, 6); }
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, s = k.at(0, 0, 0, 0, -a, 0);
      // hangers to the dome ring
      s.rod('steel', [r, y + 0.03, 0], [8.55, 16.05, 0.35], 0.011, 6); s.rod('steel', [r, y + 0.03, 0], [8.55, 16.05, -0.35], 0.011, 6);
      s.lathe('brass', [[0.02, 0], [0.05, 0.02], [0.05, 0.09], [0.025, 0.12]], [r, y - 0.02, 0], { seg: 18 });
      // arm
      s.tube('brassDark', [[r, y - 0.42, 0], [r + 0.5, y - 1.1, 0], [r + 0.62, y - 2.0, 0], [r + 0.3, y - 2.75, 0]], 0.042, { smooth: 26, sides: 12 });
      for (const t of [0.25, 0.5, 0.75]) s.torus('brass', 0.05, 0.012, [r + [0.4, 0.585, 0.57][[0.25, 0.5, 0.75].indexOf(t)], y - 0.42 - 2.33 * t, 0], { seg: 18, sides: 8 });
      s.cable([r + 0.1, y - 0.5, 0.05], [r + 0.42, y - 2.7, 0.05], -0.16, 0.009);
      // projector head, aimed at the centre
      const hx = r + 0.22, hy = y - 2.9, tilt = Math.atan2(hy - C.y, hx), q = s.at(hx, hy, 0, 0, 0, Math.PI / 2 + tilt);
      q.lathe('enamelBlack', [[0, -0.2], [0.1, -0.2], [0.14, -0.15], [0.14, 0.02], [0.1, 0.07]], [0, 0, 0], { seg: 28 });
      q.lathe('brass', [[0.145, -0.13], [0.152, -0.12], [0.152, -0.09], [0.145, -0.08]], [0, 0, 0], { seg: 28 });
      for (let c = 0; c < 6; c++) q.torus('copper', 0.083 - c * 0.004, 0.0085, [0, 0.08 + c * 0.02, 0], { seg: 28, sides: 7 });
      q.lathe('chrome', [[0.062, 0.2], [0.07, 0.21], [0.07, 0.235], [0.055, 0.245]], [0, 0, 0], { seg: 28 });
      q.lathe(this.ctx.lib.glow(0x9fd0ff, 2.4), [[0.054, 0.236], [0.03, 0.262], [0, 0.27]], [0, 0, 0], { seg: 20 });
    }
    k.noShadow('steel'); this.addKit(k, 'hyper-frame');
    // faint projector beams
    const { uv, float, color, smoothstep, normalView, positionViewDirection, dot, abs } = TSL, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const edge = abs(dot(normalView, positionViewDirection)).pow(1.6); m.colorNode = color(0x6fb0ff).mul(edge).mul(smoothstep(0, 0.9, uv().y).mul(0.9).add(0.02)).mul(this.beams).mul(float(0.09));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, from = new THREE.Vector3(Math.cos(a) * (r + 0.2), y - 2.9, Math.sin(a) * (r + 0.2)), d = C.clone().sub(from), len = d.length();
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 1.5, len, 32, 1, true), m); cone.position.copy(from).addScaledVector(d, 0.5); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()); cone.renderOrder = 3; this.add(cone);
    }
  }

  /** The flywheel desk south of the sculpture. */
  private desk(): void {
    const k = this.kit(), d = k.at(0, 0, 6.95), tilt = 0.62;
    const prof: [number, number][] = [[-0.34, 0.06], [0.2, 0.06], [0.26, 0.72], [0.36, 0.78], [0.36, 0.84], [-0.1, 1.22], [-0.34, 1.22]];
    for (const s of [-1, 1]) d.extrude('walnut', prof.map(([z, y]) => [z * s, y] as [number, number]), 0.06, [s * 1.32, 0, 0], { r: [0, (s * -Math.PI) / 2, 0], bevel: 0.008 });
    d.block('steelDark', 2.62, 0.07, 0.5, [0, 0, -0.06], { bevel: 0.004 });
    d.box('walnut', 2.6, 0.64, 0.46, [0, 0.4, -0.04], { grain: 'x', bevel: 0.004 });
    for (let i = 0; i < 4; i++) { const x = -0.96 + i * 0.64; d.box('walnut', 0.54, 0.5, 0.02, [x, 0.4, 0.2], { bevel: 0.01, grain: 'y', r: [-0.09, 0, 0] }); d.box('brass', 0.46, 0.005, 0.005, [x, 0.6, 0.232], { bevel: 0 }); d.box('brass', 0.46, 0.005, 0.005, [x, 0.2, 0.196], { bevel: 0 }); }
    d.box('walnut', 2.6, 0.5, 0.3, [0, 0.97, -0.19], { bevel: 0.01, grain: 'x' });
    d.box('walnutGloss', 2.72, 0.035, 0.36, [0, 1.235, -0.2], { bevel: 0.012, grain: 'x' }); d.box('brass', 2.66, 0.01, 0.33, [0, 1.214, -0.2], { bevel: 0.002 });
    d.box('brass', 2.62, 0.02, 0.02, [0, 0.83, 0.35], { bevel: 0.006 });
    // sloping instrument face
    const f = d.at(0, 1.03, 0.14, tilt - Math.PI / 2 + Math.PI / 2, 0, 0), face = f.at(0, 0, 0, 0.28, 0, 0);
    face.box('enamelBlack', 2.56, 0.03, 0.6, [0, 0, 0], { bevel: 0.006 }); face.screws4(2.46, 0.52, 0.015, 0.008);
    for (const s of [-1, 1]) { face.box('brass', 1.12, 0.004, 0.006, [s * 0.66, 0.0165, -0.262], { bevel: 0 }); face.box('brass', 1.12, 0.004, 0.006, [s * 0.66, 0.0165, 0.262], { bevel: 0 }); }
    face.label(L('Обычные повороты', 'Ordinary turns'), [-0.66, 0.017, -0.236], 0.026, { font: 'serif', color: '#e9d8a9', r: [-Math.PI / 2, 0, 0], weight: 700 });
    face.label(L('Повороты через ось W', 'Turns through the W axis'), [0.66, 0.017, -0.236], 0.026, { font: 'serif', color: '#f0b48a', r: [-Math.PI / 2, 0, 0], weight: 700 });
    const faceObj = new THREE.Group(); faceObj.position.set(0, 1.03, 6.95 + 0.14); faceObj.rotation.x = tilt + 0.28; this.root.add(faceObj);
    ORDER.forEach((plane, i) => {
      const x = WHEELS_X[i], four = i >= 3, metal = four ? 'copper' : 'steel', p = face.at(x, 0.015, 0.02);
      p.lathe('brass', [[0.032, 0], [0.032, 0.02], [0.02, 0.028], [0.012, 0.06]], [0, 0, 0], { seg: 24 });
      p.torus('brassDark', WHEEL_R + 0.03, 0.004, [0, 0.002, 0], { seg: 56, sides: 6 });
      for (let t = 0; t < 36; t++) { const a = (t / 36) * Math.PI * 2; p.box('ivory', t % 9 ? 0.002 : 0.0035, 0.002, t % 9 ? 0.009 : 0.015, [Math.sin(a) * (WHEEL_R + 0.016), 0.0015, Math.cos(a) * (WHEEL_R + 0.016)], { bevel: 0, r: [0, a, 0] }); }
      p.label(PLANE_NAMES[plane], [0, 0.002, -0.195], 0.052, { font: 'serif', weight: 700, color: four ? '#ffb98c' : '#e9e4d6', r: [-Math.PI / 2, 0, 0] });
      // speed dial
      const dial = face.at(x, 0.016, 0.222); dial.cyl('brass', 0.034, 0.004, [0, 0.001, 0], { seg: 28 }); dial.cyl('enamelCream', 0.03, 0.003, [0, 0.003, 0], { seg: 28, bevel: 0 });
      for (let t = -4; t <= 4; t++) { const a = t * 0.27; dial.box('black', 0.0012, 0.001, t % 4 ? 0.005 : 0.009, [Math.sin(a) * 0.024, 0.005, -Math.cos(a) * 0.024], { bevel: 0, r: [0, -a, 0] }); }
      const needle = new THREE.Group(); needle.position.set(x, 0.0215, 0.222); { const nk = this.kit(); nk.box('enamelRed', 0.0016, 0.001, 0.024, [0, 0, -0.011], { bevel: 0 }); nk.cyl('brass', 0.004, 0.003, [0, 0, 0], { seg: 12 }); needle.add(nk.build('needle')); } faceObj.add(needle);
      // the wheel itself
      const wk = this.kit(); wk.torus(metal, WHEEL_R, 0.0125, [0, 0, 0], { seg: 72, sides: 14 }); wk.torus('brass', WHEEL_R - 0.013, 0.004, [0, 0.004, 0], { seg: 60, sides: 6 });
      for (let s = 0; s < 5; s++) { const a = (s / 5) * Math.PI * 2; wk.tube(metal, [[Math.cos(a) * 0.02, 0.004, Math.sin(a) * 0.02], [Math.cos(a + 0.22) * 0.07, -0.006, Math.sin(a + 0.22) * 0.07], [Math.cos(a) * (WHEEL_R - 0.006), 0, Math.sin(a) * (WHEEL_R - 0.006)]], 0.0072, { smooth: 10, sides: 8 }); }
      wk.lathe('brass', [[0.026, -0.012], [0.03, 0], [0.026, 0.016], [0.012, 0.024], [0, 0.026]], [0, 0, 0], { seg: 24 });
      wk.lathe('walnutGloss', [[0.006, 0.01], [0.012, 0.02], [0.0155, 0.045], [0.012, 0.066], [0, 0.07]], [WHEEL_R, 0, 0], { seg: 18 });
      const spin = new THREE.Group(); spin.position.set(x, 0.078, 0.02); spin.add(wk.build('wheel')); faceObj.add(spin);
      const st = { spin, needle, held: false, vel: 0, hover: false }; this.wheels[plane] = st;
      const hit = new THREE.Object3D(); hit.position.copy(spin.position); faceObj.add(hit);
      this.touch({
        object: hit, box: new THREE.Box3(new THREE.Vector3(-0.15, -0.05, -0.15), new THREE.Vector3(0.15, 0.09, 0.15)), cursor: 'turn', hint: L(`${PLANE_NAMES[plane]}: раскрутить мышью или колесом`, `${PLANE_NAMES[plane]}: spin with the mouse or the wheel`),
        onPress: () => { st.held = true; st.vel = 0; }, onDrag: (e) => { st.vel += (e.dx - e.dy) * (e.fine ? 0.002 : 0.011); }, onRelease: () => { st.held = false; }, onWheel: (s, fine) => { this.omega[plane] = THREE.MathUtils.clamp(this.omega[plane] + s * (fine ? 0.06 : 0.3), -6, 6); },
      });
    });
    // table model
    d.plinth(0.2, 0.1, [0, 1.25, -0.35], { body: 'brassDark', top: 'marbleBlack', collide: false, seg: 40 }); d.bellJar(0.19, 0.42, [0, 1.35, -0.35]); d.box('walnut', 0.5, 1.25, 0.16, [0, 0.625, -0.42], { bevel: 0.01, grain: 'y' });
    d.collider('box', [0, 0.62, -0.02], [2.7, 1.24, 0.72]);
    this.addKit(k, 'hyper-desk');
  }

  private static figures = new Map<Form, Figure4>();
  private figure(f: Form): Figure4 {
    let g = HyperSculpture.figures.get(f);
    if (!g) HyperSculpture.figures.set(f, (g = f === 'hopf' ? hopfFigure() : f === 'clifford' ? cliffordFigure() : f === 'klein' ? kleinFigure() : polytopeFigure(f)));
    return g;
  }
  private poly(): Polytope | null { const f = FORMS.find((x) => x.id === this.form)!; return f.poly ? polytope(this.form as PolytopeName) : null; }
  private show(f: Form): void { const g = this.figure(f); this.view4.morph.value = 0; this.edges.show(g); this.verts.show(g); this.faces.show(FORMS.find((x) => x.id === f)!.poly ? polytope(f as PolytopeName) : null); this.from = null; this.morphT = 1; }
  private go(f: Form): void {
    if (f === this.form && this.morphT >= 1) return;
    if (this.morphT < 1) this.show(this.form);
    this.from = this.form; this.form = f; this.morphT = 0; this.cycleT = 0;
    this.edges.transition(this.figure(this.from), this.figure(f)); this.verts.transition(this.figure(this.from), this.figure(f)); this.view4.morph.value = 0;
    this.ctx.audio.blip(this.root.localToWorld(C.clone()), { freq: 220, dur: 2.2, gain: 0.25, slide: 1.5 });
  }

  protected onParam(key: string, value: ParamValue): void {
    if (key === 'form') { this.go(value as Form); if (!this.selfSet) this.params.set('cycle', false); }
  }
  protected onAction(key: string): void {
    if (key === 'stop') { this.omega.fill(0); this.params.set('drift', 0); }
    if (key === 'align') { this.omega.fill(0); this.view4.matrix.fill(0); for (let i = 0; i < 4; i++) this.view4.matrix[i * 5] = 1; rotatePlane(this.view4.matrix, 0, 2, 0.5); rotatePlane(this.view4.matrix, 1, 2, 0.32); this.params.set('drift', 0); }
  }
  protected onReset(): void { this.omega.fill(0); this.form = '8'; this.show('8'); this.cycleT = 0; }
  protected getState(): unknown { return { m: Array.from(this.view4.matrix, (x) => +x.toFixed(6)), o: Array.from(this.omega, (x) => +x.toFixed(4)) }; }
  protected setState(s: any): void { if (Array.isArray(s?.m) && s.m.length === 16 && s.m.every(Number.isFinite)) orthonormalize4(this.view4.matrix.fill(0) && (this.view4.matrix.set(s.m), this.view4.matrix)); if (Array.isArray(s?.o)) for (let i = 0; i < 6; i++) this.omega[i] = THREE.MathUtils.clamp(+s.o[i] || 0, -6, 6); this.form = this.params.str('form') as Form; this.show(this.form); }

  protected tick(dt: number): void {
    const P = this.params, M = this.view4.matrix, drift = P.num('drift'), base = [0.07, 0.045, 0.21, 0, 0.06, 0.13], damp = P.num('inertia') > 0.995 ? 0 : 2.4 * (1 - P.num('inertia')) ** 1.7;
    for (let i = 0; i < 6; i++) {
      const w = this.wheels[i];
      if (w?.held) { const goal = THREE.MathUtils.clamp(w.vel / Math.max(dt, 1 / 240), -7, 7); this.omega[i] += (goal - this.omega[i]) * 0.35; w.vel = 0; } else this.omega[i] *= Math.exp(-damp * dt);
      const a = this.omega[i] * dt; this.angle[i] += a; rotatePlane(M, PLANES[i][0], PLANES[i][1], a * 0.6 + base[i] * drift * dt);
    }
    orthonormalize4(M);
    this.dust.clock.value += dt;
    if (this.morphT < 1) { this.morphT = Math.min(1, this.morphT + dt / 3.4); if (this.morphT >= 1) this.show(this.form); }
    if (P.bool('cycle')) { this.cycleT += dt; if (this.cycleT > 26) { this.cycleT = 0; const i = FORMS.findIndex((f) => f.id === this.form); this.selfSet = true; P.set('form', FORMS[(i + 1) % FORMS.length].id); this.selfSet = false; } }
    if (P.bool('sweep')) P.set('w', Math.sin(this.time * 0.35) * 0.98);
  }

  protected frame(dt: number, info: FrameInfo): void {
    const P = this.params, V = this.view4, k = 1 - Math.exp(-4.5 * dt), f = FORMS.find((x) => x.id === this.form)!, g = this.from ? FORMS.find((x) => x.id === this.from)! : f;
    V.sync();
    const m = this.morphT < 1 ? this.morphT * this.morphT * (3 - 2 * this.morphT) : 0; V.morph.value = m;
    const proj = P.str('proj'), onlySec = P.str('section') === 'only' && f.poly, shape = this.form === 'hopf' || this.form === 'clifford' ? 1 : this.form === 'klein' ? 0 : P.num('round');
    this.roundNow += (shape - this.roundNow) * k; this.stereo += ((proj === 'stereo' ? 1 : 0) - this.stereo) * k; this.orthoNow += ((proj === 'ortho' ? 1 : 0) - this.orthoNow) * k; this.eyeNow += ((proj === 'stereo' ? 1.07 : P.num('eye')) - this.eyeNow) * k;
    V.round.value = this.roundNow; V.ortho.value = this.orthoNow; V.eye.value = this.eyeNow; V.scale.value = R * (1 + this.stereo * 0.95); V.limit.value = 1.45 - this.stereo * 0.83;
    V.scheme.value += ((P.str('scheme') === 'dir' ? 1 : 0) - V.scheme.value) * k;
    this.thickNow += ((this.morphT < 1 ? g.thick + (f.thick - g.thick) * m : f.thick) * P.num('thick') * (onlySec ? 0.22 : 1) - this.thickNow) * k;
    this.edges.thickness.value = this.thickNow; this.verts.size.value = this.thickNow * (f.id === '120' ? 1.7 : 2.1);
    this.facesNow += ((this.morphT < 1 || !f.poly || this.roundNow > 0.15 || onlySec ? 0 : P.num('faces') * (f.id === '120' || f.id === '600' ? 0.22 : f.id === '24' ? 0.5 : 1)) - this.facesNow) * k * 1.6;
    this.faces.opacity.value = this.facesNow; this.faces.mesh.visible = this.facesNow > 0.004;
    this.dust.mesh.visible = P.bool('dust'); this.dust.bright.value = 0.7;
    for (const [c, o] of this.mini) { c.geometry = o.geometry; c.visible = o.visible && info.distance < 12; }
    // section
    const poly = this.poly(), want = P.str('section') !== 'off' && poly && this.morphT >= 1 ? 1 : 0; this.secNow += (want - this.secNow) * k * 1.4;
    if (poly && this.secNow > 0.02 && this.morphT >= 1) {
      let ce = this.cellCache.get(poly.name); if (!ce) this.cellCache.set(poly.name, (ce = cellEdges(poly)));
      while (this.rotated.length < poly.vertices.length) this.rotated.push([0, 0, 0, 0]);
      poly.vertices.forEach((v, i) => apply4(V.matrix, v, this.rotated[i]));
      const w = P.num('w'), D = this.eyeNow, mag = (1 - this.orthoNow) * (Math.sqrt(D * D - 1) / (D - w)) + this.orthoNow, n = poly.cells.length;
      this.section.update(slice(this.rotated.slice(0, poly.vertices.length), ce, w), V.scale.value * mag * (onlySec ? 1.02 : 1) * Math.min(1, this.secNow * 1.02), (c) => this.hue.setHSL((c * 0.618 + 0.05 * Math.sin(c)) % 1, 0.62, n > 100 ? 0.5 : 0.46));
    } else this.section.mesh.visible = this.section.rim.visible = false;
    // desk
    for (let i = 0; i < 6; i++) { const q = this.wheels[i]; if (!q) continue; q.spin.rotation.y = -this.angle[i]; q.needle.rotation.y = -THREE.MathUtils.clamp(this.omega[i] / 5, -1, 1) * 1.1; }
    const t = this.time * 0.23; this.lights.forEach((l, i) => { const a = t + (i * Math.PI * 2) / 3; l.position.set(Math.cos(a) * 1.6, C.y - 0.4 + Math.sin(a * 1.3) * 0.9, Math.sin(a) * 1.6); l.intensity = 46; });
    this.beams.value = 0.5 + 0.2 * Math.sin(this.time * 1.7);
  }
}
