import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import type { ModelKit } from '../../geometry/kit';
import { heliocentric, kepler, orbitXY, PLANETS } from '../../science/orbits';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { planetMaterial, saturnRing, starMaterial, type Planet } from './bodies';

const { attribute, uniform, vec3, mix, abs, fract, select } = TSL;
type P3 = [number, number, number];
/** Plane of the planets, graduated ring, distances of the two layshafts, gear thickness. */
const PY = 1.3, RR = 1.24, RY = 0.97, DA = 0.2, DB = 0.24, TH = 0.011, TAU = Math.PI * 2, YEAR = 365.25, EPOCH = Date.UTC(2000, 0, 1, 12);
/** Radius of each orbit in the model; distances are squeezed, eccentricities are true. Teeth: planet wheel, its driver. Shaft 0 turns once a year, shaft 1 once in ten. */
const MODEL: { a: number; r: number; teeth: [number, number]; shaft: 0 | 1 }[] = [
  { a: 0.185, r: 0.018, teeth: [33, 137], shaft: 0 }, { a: 0.3, r: 0.031, teeth: [48, 78], shaft: 0 }, { a: 0.435, r: 0.033, teeth: [60, 60], shaft: 0 }, { a: 0.585, r: 0.025, teeth: [79, 42], shaft: 0 }, { a: 0.8, r: 0.074, teeth: [51, 43], shaft: 1 }, { a: 1.07, r: 0.056, teeth: [109, 37], shaft: 1 },
];
/** Comet Encke: real elements, orbit scaled to fit. */
const ENCKE = { a: 0.575, e: 0.848, period: 3.3, t0: 2000.69 - 2000, incl: 0.206, node: 5.84, arg: 3.255 };
const MONTHS = [L('янв', 'Jan'), L('фев', 'Feb'), L('мар', 'Mar'), L('апр', 'Apr'), L('май', 'May'), L('июн', 'Jun'), L('июл', 'Jul'), L('авг', 'Aug'), L('сен', 'Sep'), L('окт', 'Oct'), L('ноя', 'Nov'), L('дек', 'Dec')];
const angle = (lon: number): number => lon; // seen from the north the planets run anticlockwise: x = cos, z = -sin

/** Brass orrery driven by real wheel work: true periods, eccentric orbits, dates and Kepler's equal areas. */
export class Orrery extends Experiment {
  private years = 0; private tubes: THREE.Group[] = []; private carriers: THREE.Group[] = []; private globes: THREE.Mesh[] = []; private shaftA!: THREE.Group; private shaftB!: THREE.Group; private idler!: THREE.Group; private moon!: THREE.Group; private comet = new THREE.Group(); private tail!: Lines; private crank = new THREE.Group(); private screen!: Screen; private areas!: THREE.Mesh; private areaPos!: THREE.BufferAttribute; private now = uniform(0); private coast = 0; private marks!: Lines;
  constructor() {
    super({
      id: 'orrery', wing: 'cosmos', title: L('Латунная Солнечная система', 'The brass Solar System'), category: 'simplified', size: { w: 2.7, d: 2.7, h: 1.55 }, console: { x: 1.15, z: 1.5, rot: -0.35 }, view: { x: -0.25, z: 2.15, look: 1.1 }, spot: 0.45, sound: { kind: 'motor', gain: 0.1, pitch: 0.6 },
      card: {
        summary: L('Планетарий XVIII века, в котором всё честно: числа зубьев дают настоящие периоды планет, а стрелка показывает настоящую дату. Сейчас планеты стоят так, как в небе сегодня.', 'An eighteenth century orrery that tells the truth: the numbers of teeth give the real periods of the planets, and the dial gives the real date. Right now the planets stand as they do in the sky today.'),
        change: L('Крутите рукоятку спереди: время пойдёт вперёд или назад. Выберите год, скорость хода и орбиту, на которой показать равные площади.', 'Turn the crank at the front: time runs forward or back. Choose the year, the speed and the orbit on which to show equal areas.'),
        observe: L('Меркурий успевает четыре раза обежать Солнце, пока Земля делает круг. Комета Энке у Солнца мчится, а вдали еле ползёт, но каждый цветной сектор она заметает за одно и то же время.', 'Mercury runs round the Sun four times while the Earth goes round once. Comet Encke races near the Sun and crawls far away, yet it sweeps every coloured sector in the same time.'),
        math: L('Период = отношение чисел зубьев:\n  Меркурий 33/137 = 0,2409 года\n  Венера 48/78 = 0,6154\n  Марс 79/42 = 1,881\n  Юпитер 10·51/43 = 11,86\n  Сатурн 10·109/37 = 29,46\nЗакон площадей: r²·dφ/dt = const\nУравнение Кеплера: M = E − e·sin E', 'Period = ratio of the numbers of teeth:\n  Mercury 33/137 = 0.2409 years\n  Venus 48/78 = 0.6154\n  Mars 79/42 = 1.881\n  Jupiter 10·51/43 = 11.86\n  Saturn 10·109/37 = 29.46\nLaw of areas: r²·dφ/dt = const\nKepler’s equation: M = E − e·sin E'),
        limits: L('Расстояния сжаты, размеры планет сильно увеличены, наклоны орбит планет не показаны. Колёса дают средний ход; неравномерность по Кеплеру добавлена в ступицах и вычислена, а не сцеплена зубьями.', 'Distances are squeezed, planets are much enlarged, tilts of planetary orbits are left out. The wheels give the mean motion; the Kepler correction is added in the hubs and computed, not made by teeth.'),
      },
      params: {
        speed: { type: 'number', label: L('Ход времени', 'Time rate'), min: -2, max: 2, default: 0.12, unit: L('лет/с', 'yr/s'), digits: 2 },
        year: { type: 'number', label: L('Год', 'Year'), min: 1800, max: 2050, default: 2026, step: 1, digits: 0 },
        areas: { type: 'enum', label: L('Площади', 'Equal areas'), default: 'comet', options: [{ value: 'off', label: L('Нет', 'Off') }, { value: 'mercury', label: L('Меркурий', 'Mercury') }, { value: 'mars', label: L('Марс', 'Mars') }, { value: 'comet', label: L('Комета', 'Comet') }] },
        parts: { type: 'number', label: L('Секторов', 'Sectors'), min: 4, max: 24, default: 12, step: 1, digits: 0 },
        orbits: { type: 'bool', label: L('Орбиты', 'Orbits'), default: true },
        today: { type: 'action', label: L('Сегодня', 'Today') },
      },
    });
  }
  private static gear(k: ModelKit, n: number, r: number, p: P3, phase = 0): void {
    const o: [number, number][] = [], m = (2 * r) / n, hi = r + m * 0.9, lo = r - m * 1.05; for (let i = 0; i < n; i++) for (const [f, q] of [[-0.3, lo], [-0.13, hi], [0.13, hi], [0.3, lo]]) { const a = ((i + f) / n) * TAU + phase; o.push([Math.cos(a) * q, Math.sin(a) * q]); }
    const holes: [number, number][][] = [], inner = 0.03, outer = lo - Math.max(0.01, r * 0.1); if (outer - inner > 0.02) for (let s = 0; s < 5; s++) { const a0 = (s / 5) * TAU + 0.1 + phase, a1 = ((s + 1) / 5) * TAU - 0.1 + phase, h: [number, number][] = []; for (let j = 0; j <= 8; j++) { const a = a0 + ((a1 - a0) * j) / 8; h.push([Math.cos(a) * outer, Math.sin(a) * outer]); } for (let j = 5; j >= 0; j--) { const a = a0 + 0.16 + ((a1 - a0 - 0.32) * j) / 5; h.push([Math.cos(a) * inner, Math.sin(a) * inner]); } holes.push(h); }
    k.extrude('brass', o, TH, [p[0], p[1] - TH / 2, p[2]], { r: [-Math.PI / 2, 0, 0], bevel: 0, holes }); k.cyl('brassDark', Math.min(0.022, r * 0.5), TH * 1.7, p, { seg: 20 });
  }
  private level(i: number): number { return 0.71 + i * 0.033; }
  private readonly A = new THREE.Vector2(-DA, 0); private readonly B = new THREE.Vector2(DB * Math.cos(1.15), DB * Math.sin(1.15)); private I = new THREE.Vector2();
  protected build(): void {
    const k = this.kit(), lib = this.ctx.lib;
    // pedestal: stone drum, turned column, three long legs for the graduated ring
    k.lathe('marbleGreen', [[0.5, 0], [0.5, 0.05], [0.47, 0.075], [0.47, 0.1], [0, 0.1]], [0, 0, 0], { seg: 72 }); k.lathe('brass', [[0.2, 0.1], [0.205, 0.115], [0.15, 0.14], [0.075, 0.19], [0.055, 0.26], [0.07, 0.3], [0.05, 0.33], [0.045, 0.46], [0.075, 0.53], [0.06, 0.555], [0.12, 0.61], [0.2, 0.632]], [0, 0, 0], { seg: 56 }); k.torus('brassDark', 0.072, 0.007, [0, 0.3, 0], { seg: 48 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3, c = Math.cos(a), s = Math.sin(a); k.tube('brassDark', [[c * 0.3, 0.1, s * 0.3], [c * 0.5, 0.2, s * 0.5], [c * 0.76, 0.5, s * 0.76], [c * 1.1, 0.78, s * 1.1], [c * RR, RY - 0.02, s * RR]], 0.014, { smooth: 30, sides: 12 }); k.sphere('brass', 0.024, [c * 0.3, 0.115, s * 0.3], 16); k.sphere('brass', 0.021, [c * RR, RY - 0.03, s * RR], 16); }
    k.collider('cylinder', [0, 0.6, 0], [0.5, 1.2, 0.5]); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.collider('box', [Math.cos(a) * 1.18, 0.9, Math.sin(a) * 1.18], [0.22, 0.3, 1.0], [0, -a, 0]); } this.contact(0, 0, 2, 2, true);
    k.lathe('brass', [[RR - 0.055, -0.012], [RR + 0.055, -0.012], [RR + 0.062, -0.004], [RR + 0.058, 0.01], [RR + 0.048, 0.013], [RR - 0.052, 0.013], [RR - 0.06, 0.006], [RR - 0.055, -0.012]], [0, RY, 0], { seg: 200 }); k.lathe('enamelBlack', [[RR + 0.04, 0.0132], [RR - 0.044, 0.0132]], [0, RY, 0], { seg: 200 });
    const earth = PLANETS[2], base = 26.0; for (let mth = 0; mth < 12; mth++) for (let d = 0; d < 30; d += mth === 1 && d > 27 ? 9 : 5) { const y = base + (mth + d / 30.4) / 12, a = angle(heliocentric(earth, y).lon), big = d === 0; k.box('brass', big ? 0.05 : 0.018, 0.0008, big ? 0.0026 : 0.0014, [Math.cos(a) * (RR + (big ? 0.012 : 0.028)), RY + 0.0137, -Math.sin(a) * (RR + (big ? 0.012 : 0.028))], { bevel: 0, r: [0, a, 0] }); }
    MONTHS.forEach((name, i) => { const a = angle(heliocentric(earth, base + (i + 0.5) / 12).lon); k.label(name, [Math.cos(a) * (RR - 0.012), RY + 0.0142, -Math.sin(a) * (RR - 0.012)], 0.042, { font: 'serif', weight: 600, r: [-Math.PI / 2, 0, a + Math.PI / 2] }); });
    // frame of the wheel work
    k.lathe('brassDark', [[0, 0.632], [0.4, 0.632], [0.41, 0.638], [0.41, 0.65], [0.4, 0.656], [0, 0.656]], [0, 0, 0], { seg: 96 }); const top = this.level(6) + 0.012; for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 2.35, c = Math.cos(a) * 0.37, s = Math.sin(a) * 0.37; k.lathe('brass', [[0.018, 0], [0.011, 0.012], [0.009, 0.09], [0.013, 0.14], [0.009, 0.19], [0.011, top - 0.67], [0.018, top - 0.656]], [c, 0.656, s], { seg: 18 }); k.box('brassDark', 0.37, 0.01, 0.026, [c / 2, top + 0.004, s / 2], { r: [0, -a, 0], bevel: 0.002 }); k.screw([c, top + 0.009, s], [0, 0, 0], 0.009, 'steel'); }
    k.lathe('brassDark', [[0.034, 0], [0.05, 0], [0.05, 0.012], [0.034, 0.012]], [0, top - 0.002, 0], { seg: 36 });
    for (const [q, n] of [[this.A, 0], [this.B, 1]] as const) { k.cyl('steelDark', 0.017, 0.012, [q.x, 0.66, q.y]); k.cyl('brass', 0.019, 0.02, [q.x, top + 0.004, q.y]); void n; }
    k.cyl('steel', 0.0055, PY - 0.65, [0, (PY + 0.65) / 2, 0], { seg: 14 });
    // crank at the front, with its bevel drive
    k.rod('steel', [this.A.x, 0.585, 0.0], [this.A.x, 0.585, 0.9], 0.009, 12); k.rod('steel', [this.A.x, 0.585, 0], [this.A.x, 0.68, 0], 0.011, 12); k.lathe('brass', [[0.04, 0], [0.034, 0.012], [0.012, 0.03]], [this.A.x, 0.585, 0.04], { r: [Math.PI / 2, 0, 0], seg: 24 }); k.lathe('brassDark', [[0.012, 0], [0.034, 0.018], [0.038, 0.024]], [this.A.x, 0.6, 0], { seg: 24 }); k.rod('brassDark', [this.A.x, 0.585, 0.86], [this.A.x, 0.36, 0.54], 0.009, 10); k.cyl('brass', 0.022, 0.04, [this.A.x, 0.585, 0.86], { r: [Math.PI / 2, 0, 0] });
    const W = 0.5, H = 0.19; screenCase(k, W, H, [0.28, 0.72, 1.31], [-0.62, 0, 0], { mat: 'brass', depth: 0.05 }); for (const s of [-1, 1]) k.tube('brassDark', [[0.28 + s * 0.15, 0.72, 1.26], [0.28 + s * 0.15, 0.86, 1.23], [0.28 + s * 0.14, RY - 0.01, 1.2]], 0.008, { smooth: 10 }); this.addKit(k);
    this.screen = new Screen(W, H, 1300, 8); this.screen.mesh.position.set(0.28, 0.72, 1.31); this.screen.mesh.rotation.x = -0.62; this.add(this.screen.mesh);
    // shafts with their fixed wheels
    const a = this.kit(), b = this.kit(), m = this.kit(); a.cyl('steel', 0.009, top - 0.64, [0, (top + 0.65) / 2, 0]); b.cyl('steel', 0.009, top - 0.64, [0, (top + 0.65) / 2, 0]); m.cyl('steel', 0.008, 0.05, [0, 0.675, 0]);
    const rot = (q: THREE.Vector2) => Math.atan2(-q.y, q.x); // direction of the meshing point, used for the tooth phase
    MODEL.forEach((p, i) => { const D = p.shaft ? DB : DA, r1 = (D * p.teeth[0]) / (p.teeth[0] + p.teeth[1]); Orrery.gear(p.shaft ? b : a, p.teeth[1], D - r1, [0, this.level(i), 0], rot(p.shaft ? this.B : this.A) + Math.PI + Math.PI / p.teeth[1]); });
    const rA = 0.02, rI = 0.075, rB = 0.2, AB = this.A.distanceTo(this.B), u = ((rA + rI) ** 2 - (rI + rB) ** 2 + AB * AB) / (2 * AB), v = Math.sqrt(Math.max(0, (rA + rI) ** 2 - u * u)), e = this.B.clone().sub(this.A).normalize(), c1 = this.A.clone().addScaledVector(e, u).add(new THREE.Vector2(-e.y, e.x).multiplyScalar(v)), c2 = this.A.clone().addScaledVector(e, u).add(new THREE.Vector2(e.y, -e.x).multiplyScalar(v)); this.I.copy(c1.length() > c2.length() ? c1 : c2);
    Orrery.gear(a, 16, rA, [0, 0.676, 0]); Orrery.gear(m, 60, rI, [0, 0.676, 0], Math.PI / 60); Orrery.gear(b, 160, rB, [0, 0.676, 0]);
    this.shaftA = a.build('year'); this.shaftB = b.build('decade'); this.idler = m.build('idler'); this.shaftA.position.set(this.A.x, 0, this.A.y); this.shaftB.position.set(this.B.x, 0, this.B.y); this.idler.position.set(this.I.x, 0, this.I.y); for (const g of [this.shaftA, this.shaftB, this.idler]) this.root.add(g);
    // concentric tubes with wheel, arm and planet
    MODEL.forEach((p, i) => {
      const q = this.kit(), D = p.shaft ? DB : DA, y0 = this.level(i), y1 = PY - 0.1 - i * 0.028, rt = 0.0085 + i * 0.0036, reach = p.a * (1 + PLANETS[i].e) + 0.05; Orrery.gear(q, p.teeth[0], (D * p.teeth[0]) / (p.teeth[0] + p.teeth[1]), [0, y0, 0], rot(p.shaft ? this.B : this.A)); q.cyl(i % 2 ? 'brassDark' : 'brass', rt, y1 - y0, [0, (y0 + y1) / 2, 0], { seg: 20 });
      q.cyl('brass', rt + 0.012, 0.016, [0, y1, 0], { seg: 24 }); q.box('brass', reach, 0.006, 0.013, [reach / 2, y1, 0], { bevel: 0.0015 }); q.box('brass', 0.1, 0.006, 0.009, [-0.05, y1, 0], { bevel: 0.0015 }); q.sphere('brassDark', 0.011 + i * 0.002, [-0.1, y1, 0], 14); for (let j = 1; j < reach / 0.05; j++) q.cyl('black', 0.0014, 0.0005, [j * 0.05, y1 + 0.0032, 0], { seg: 8, bevel: 0 });
      const g = q.build(`tube${i}`); this.root.add(g); this.tubes.push(g);
      const c = this.kit(), yb = y1 - PY; c.box('steelDark', 0.026, 0.014, 0.02, [0, yb, 0], { bevel: 0.002 }); c.rod('steel', [0, yb, 0], [0, -p.r * 0.9, 0], 0.0028, 10); const car = c.build('carrier'); car.position.y = PY; g.add(car); this.carriers.push(car);
      const kind = PLANETS[i].id as Planet, s = new THREE.Mesh(new THREE.SphereGeometry(p.r, i > 3 ? 64 : 40, i > 3 ? 40 : 28), planetMaterial(kind)); s.castShadow = true; const tiltAxis = new THREE.Group(); tiltAxis.rotation.z = [0, 0.05, 0.41, 0.44, 0.05, 0.47][i]; tiltAxis.add(s); car.add(tiltAxis); this.globes.push(s); if (i === 5) tiltAxis.add(saturnRing(0.072, 0.128));
    });
    const mo = this.kit(); mo.box('brass', 0.07, 0.003, 0.004, [0.03, -0.045, 0], { bevel: 0 }); mo.rod('steel', [0.062, -0.045, 0], [0.062, -0.006, 0], 0.0012, 6); this.moon = mo.build('moon'); const ms = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 24, 16), planetMaterial('moon')); ms.position.x = 0.062; this.moon.add(ms); this.carriers[2].add(this.moon);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(0.062, 56, 36), starMaterial(0xffa52e, 1.5)); sun.position.y = PY; this.add(sun); this.glow(0xffc27a, 2.4, 3.2, [0, PY, 0]);
    // comet on its wire
    const w = this.kit(), pts: P3[] = []; for (let i = 0; i < 160; i++) pts.push(this.encke((i / 160) * TAU)); w.tube('steel', pts, 0.0022, { closed: true, sides: 6 }); for (const f of [0.5, 0.36, 0.64]) { const [x, y, z] = this.encke(f * TAU); w.rod('steel', [x, y, z], [x, RY, z], 0.0016, 6); void y; } w.noShadow('steel'); const wire = w.build('wire'); this.add(wire);
    const ck = this.kit(); ck.sphere('ivory', 0.0115, [0, 0, 0], 18); ck.cyl('brass', 0.0055, 0.016, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); this.comet.add(ck.build('comet')); this.root.add(this.comet); this.tail = new Lines(120, { width: 0.005, color: (c, _a, q) => c.mul(q.oneMinus().pow(1.7)) }); this.add(this.tail.mesh);
    this.marks = new Lines(900, { width: 0.0016, additive: false, color: (c) => c }); this.add(this.marks.mesh); this.drawOrbits();
    const N = 24 * 12 * 3, g = new THREE.BufferGeometry(); this.areaPos = new THREE.BufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('position', this.areaPos); g.setAttribute('sector', new THREE.BufferAttribute(Float32Array.from({ length: N }, (_, i) => Math.floor(i / 36)), 1));
    const am = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), sec = TSL.varying(attribute('sector', 'float')), odd = select(fract(sec.add(0.25).mul(0.5)).lessThan(0.5), vec3(0.95, 0.55, 0.16), vec3(0.1, 0.55, 0.62)), cur = select(abs(sec.sub(this.now)).lessThan(0.5), TSL.float(1), TSL.float(0)); am.colorNode = mix(odd.mul(0.22), odd.mul(0.9).add(0.05), cur).mul(GLOW); am.opacityNode = mix(TSL.float(0.26), TSL.float(0.6), cur); this.areas = new THREE.Mesh(g, am); this.areas.frustumCulled = false; this.areas.renderOrder = 6; this.add(this.areas);
    const h = this.kit(); h.box('brass', 0.018, 0.13, 0.01, [0, 0.055, 0], { bevel: 0.003 }); h.cyl('brass', 0.02, 0.022, [0, 0, 0], { r: [Math.PI / 2, 0, 0] }); h.lathe('walnutGloss', [[0.006, 0], [0.013, 0.008], [0.017, 0.035], [0.012, 0.062], [0, 0.066]], [0, 0.11, 0.004], { r: [Math.PI / 2, 0, 0], seg: 20 }); this.crank.add(h.build('crank')); this.crank.position.set(this.A.x, 0.585, 0.905); this.root.add(this.crank);
    this.turnable(this.crank, 0.17, L('крутить время', 'turn time'), (r) => { this.years += r * 0.16; this.coast = r * 4; }, { step: 0.2 }); this.defer(() => { this.tail.dispose(); this.marks.dispose(); this.screen.dispose(); }); this.toToday(); this.drawAreas();
  }
  /** Point of the comet's orbit for a mean anomaly. */
  private encke(M: number): P3 { const [x, y] = orbitXY(ENCKE.a, ENCKE.e, M), c = Math.cos(ENCKE.arg), s = Math.sin(ENCKE.arg), X = x * c - y * s, Y = x * s + y * c, C = Math.cos(ENCKE.node), S = Math.sin(ENCKE.node), ci = Math.cos(ENCKE.incl), si = Math.sin(ENCKE.incl); return [X * C - Y * ci * S, PY + Y * si, -(X * S + Y * ci * C)]; }
  private cometM(): number { return ((this.years - ENCKE.t0) / ENCKE.period) * TAU; }
  private drawOrbits(): void { const K = this.marks.begin().color(0xc79a52, 0.55); if (this.params.bool('orbits')) PLANETS.forEach((p, i) => { const n = 120, w = (p.peri * Math.PI) / 180; for (let j = 0; j <= n; j++) { const [x, y] = orbitXY(MODEL[i].a, p.e, (j / n) * TAU), X = x * Math.cos(w) - y * Math.sin(w), Y = x * Math.sin(w) + y * Math.cos(w); if (j) K.to(X, PY, -Y); else K.move(X, PY, -Y); } }); K.end(); }
  private at(i: number, M: number): P3 { const p = PLANETS[i], w = (p.peri * Math.PI) / 180, [x, y] = orbitXY(MODEL[i].a, p.e, M); return [x * Math.cos(w) - y * Math.sin(w), PY, -(x * Math.sin(w) + y * Math.cos(w))]; }
  private drawAreas(): void {
    const id = this.params.str('areas'), n = Math.round(this.num('parts')); this.areas.visible = id !== 'off'; if (id === 'off') return; const f = (M: number): P3 => (id === 'comet' ? this.encke(M) : this.at(id === 'mercury' ? 0 : 3, M)), A = this.areaPos.array as Float32Array; let o = 0;
    for (let s = 0; s < n; s++) for (let j = 0; j < 12; j++) { const a = f(((s + j / 12) / n) * TAU), b = f(((s + (j + 1) / 12) / n) * TAU); for (const q of [[0, PY, 0], a, b]) { A[o++] = q[0]; A[o++] = q[1]; A[o++] = q[2]; } } this.areaPos.needsUpdate = true; this.areas.geometry.setDrawRange(0, o / 3);
  }
  private toToday(): void { this.years = (Date.now() - EPOCH) / 864e5 / YEAR; this.coast = 0; }
  protected onAction(): void { this.toToday(); }
  protected onParam(k: string, v: ParamValue): void { if (k === 'year') { const f = this.years - Math.floor(this.years); this.years = (v as number) - 2000 + f; } else if (k === 'orbits') this.drawOrbits(); else if (k === 'areas' || k === 'parts') this.drawAreas(); }
  protected onReset(): void { this.toToday(); this.drawAreas(); this.drawOrbits(); }
  protected getState(): unknown { return { y: +this.years.toFixed(5) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.y)) this.years = THREE.MathUtils.clamp(v.y, -400, 400); }
  protected tick(dt: number): void { this.years += dt * (this.num('speed') + this.coast); this.coast *= Math.exp(-3 * dt); if (this.years > 50 || this.years < -200) this.years = THREE.MathUtils.clamp(this.years, -200, 50); }
  protected frame(dt: number, info: FrameInfo): void {
    const y = this.years, yearly = (PLANETS[2].L * Math.PI) / 180 + y * TAU; this.shaftA.rotation.y = -(y * TAU); this.shaftB.rotation.y = -(y * TAU) / 10; this.idler.rotation.y = (y * TAU * 16) / 60; void yearly;
    PLANETS.forEach((p, i) => { const h = heliocentric(p, y), g = this.tubes[i]; g.rotation.y = angle(h.lon); this.carriers[i].position.x = (h.r / p.a) * MODEL[i].a; this.globes[i].rotation.y = this.time * [0.3, -0.2, 1.2, 1.15, 2.2, 2][i]; });
    this.moon.rotation.y = y * TAU * 13.37 - this.tubes[2].rotation.y; const M = this.cometM(), c = this.encke(M); this.comet.position.set(...c);
    const d = new THREE.Vector3(c[0], c[1] - PY, c[2]), r = d.length(), len = Math.min(0.42, 0.034 / r), K = this.tail.begin(); d.normalize(); const s = new THREE.Vector3(0, 1, 0).cross(d).normalize(), u = s.clone().cross(d); for (let i = 0; i < 26; i++) { const a = i * 2.4, q = Math.sqrt(i / 26) * 0.14, e = len * (1 - 0.3 * ((i * 7) % 10) / 10), k = 0.8 * Math.min(1, 0.14 / r); K.color(i % 3 ? 0x9fd4ff : 0xffe2b0, k * 0.45); K.move(c[0], c[1], c[2], 0.02); const tx = d.x + (s.x * Math.cos(a) + u.x * Math.sin(a)) * q, ty = d.y + (s.y * Math.cos(a) + u.y * Math.sin(a)) * q, tz = d.z + (s.z * Math.cos(a) + u.z * Math.sin(a)) * q; K.to(c[0] + tx * e * 0.5, c[1] + ty * e * 0.5, c[2] + tz * e * 0.5, 0.5); K.to(c[0] + tx * e, c[1] + ty * e, c[2] + tz * e, 1); } K.end();
    const id = this.params.str('areas'), n = Math.round(this.num('parts')), Mi = id === 'comet' ? M : id === 'off' ? 0 : ((PLANETS[id === 'mercury' ? 0 : 3].L - PLANETS[id === 'mercury' ? 0 : 3].peri + (PLANETS[id === 'mercury' ? 0 : 3].rate * y) / 100) * Math.PI) / 180, f = Mi / TAU; this.now.value = Math.floor((f - Math.floor(f)) * n); this.crank.rotation.z = -y * TAU * 4; if (info.tier !== 'far') this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), info.distance < 6); void kepler;
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const d = new Date(EPOCH + this.years * YEAR * 864e5), e = heliocentric(PLANETS[2], this.years), m = heliocentric(PLANETS[3], this.years), au = Math.sqrt(e.r * e.r + m.r * m.r - 2 * e.r * m.r * Math.cos(e.lon - m.lon)); g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = INK.amber; g.font = `700 ${H * 0.4}px ${FONTS.mono}`; g.fillText(`${d.getUTCDate()} ${t(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()}`, W / 2, H * 0.34);
    g.font = `700 ${H * 0.15}px ${FONTS.sans}`; g.fillStyle = INK.text; g.fillText(t(L(`до Марса ${au.toFixed(2).replace('.', ',')} а. е., свет идёт ${(au * 8.317).toFixed(0)} мин`, `Mars at ${au.toFixed(2)} au, light takes ${(au * 8.317).toFixed(0)} min`)), W / 2, H * 0.76);
  }
}
