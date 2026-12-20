import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { bounds, rewrite, SYMBOLS, turtle, type Rules, type Segment } from '../../science/lsystem';
import { big, WHEEL_PARAM, Wheel } from './common';

const { Fn, attribute, uniform, varying, vec3, float, mix, smoothstep, normalize, cross, abs, select, sin, cos, transformNormalToView } = TSL;
interface Plant { axiom: string; rules: Rules; angle: number; depth: number; ratio: number; jitter: number; up: number; alive: boolean }
const PLANTS: Record<string, Plant> = {
  tree: { axiom: 'FFX', rules: { X: 'FF[&!X]/////[&!X]/////[&!X]' }, angle: 27.5, depth: 7, ratio: 0.84, jitter: 0.45, up: 0.5, alive: true },
  spruce: { axiom: 'FX', rules: { X: 'F/[&&&!Y]/////[&&&!Y]/////[&&&!Y]!X', Y: 'F[+!!F][-!!F]!!Y' }, angle: 27.5, depth: 12, ratio: 0.9, jitter: 0.2, up: 0.12, alive: true },
  bush: { axiom: 'X', rules: { X: 'F/-[[X]+X]+F[+FX]-X', F: 'FF' }, angle: 25, depth: 5, ratio: 1, jitter: 0.15, up: 0, alive: true },
  hilbert: { axiom: 'X', rules: { X: '^\\XF^\\XFX-F^//XFX&F+//XFX-F/X-/' }, angle: 90, depth: 3, ratio: 1, jitter: 0, up: 0, alive: false },
  dragon: { axiom: 'FX', rules: { X: 'X+YF+', Y: '-FX-Y' }, angle: 90, depth: 11, ratio: 1, jitter: 0, up: 0, alive: false },
  gosper: { axiom: 'FX', rules: { X: 'X+YF++YF-FX--FXFX-YF+', Y: '-FX+YFYF++YF+FX--FX-Y' }, angle: 60, depth: 4, ratio: 1, jitter: 0, up: 0, alive: false },
  arrow: { axiom: 'YF', rules: { X: 'YF+XF+Y', Y: 'XF-YF-X' }, angle: 60, depth: 7, ratio: 1, jitter: 0, up: 0, alive: false },
};
const PX = 0.15, PZ = -0.35, SOIL = 0.43, POT = 0.6, CAP = 9000, LEAVES = 9000, BLOOMS = 2600, COLS = 18, DW = 1.06, DH = 0.74;
const KEYS: readonly string[] = SYMBOLS.filter((s) => s !== ' '), ROWS = ['X', 'Y', 'F'] as const, SLOTS = COLS * 2;
const dyn = (n: number, s: number): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
const send = (n: number, ...list: THREE.InstancedBufferAttribute[]): void => { for (const x of list) { x.clearUpdateRanges(); x.addUpdateRange(0, Math.max(1, n) * x.itemSize); x.needsUpdate = true; } };
type Cloud = THREE.Mesh<THREE.InstancedBufferGeometry>;

/** A potted tree grown by rewriting a word. The rules stand on a desk and can be changed symbol by symbol. */
export class FractalTree extends Experiment {
  private rules: Rules = {}; private axiom = 'X'; private dirty = true; private loading = false; private wheel = new Wheel('peacock');
  private alive = uniform(1); private grown = uniform(1.2); private season = uniform(0.5); private fall = uniform(0.5); private clock = uniform(0); private wind = uniform(0.3); private leafSize = uniform(0.06); private sway = uniform(0.1); private snow = uniform(0); private ever = uniform(0);
  /** Time added to the season by the passing year; the extra lets leaves that have let go reach the ground when the year stops. */
  private year = 0; private extra = 0; private last = 0.5;
  private sg!: THREE.InstancedBufferGeometry; private leaf!: Cloud; private bloom!: Cloud; private stem!: THREE.Mesh; private desk = new THREE.Group(); private screen!: Screen;
  private sel = { row: 0, i: 0 }; private hot = -1; private stats = { len: 0, n: 0, seg: 0, ends: 0, asked: 0 };

  constructor() {
    super({
      id: 'fractal-tree', wing: 'fractals', title: L('Дерево из слова', 'The tree that grew from a word'), category: 'exact', size: { w: 3.2, d: 2.6, h: 3.4 }, console: { x: 1.6, z: 1.25, rot: -0.45 }, view: { x: 0.05, z: 2.9, look: 1.65 }, spot: 0.8, sound: { kind: 'air', gain: 0.25, pitch: 0.8 },
      card: {
        summary: L('Это дерево выросло из одной буквы. На каждом шаге все буквы слова сразу заменяются по правилу, а потом черепашка читает готовое слово как приказы: вперёд, поверни, ветвись.', 'This tree grew from a single letter. At every step all letters of the word are replaced at once by a rule, and then a turtle reads the finished word as orders: forward, turn, branch.'),
        change: L('Меняйте угол, отношение и число шагов. На пульте слева стоят сами правила: выберите клетку и нажмите другой знак. Списком можно перейти к кусту, ели и кривым, которые сажает та же грамматика.', 'Change the angle, the ratio and the number of steps. The desk on the left holds the rules themselves: choose a cell and press another sign. The list leads to a bush, a spruce and the curves that the same grammar grows.'),
        observe: L('Одна замена знака в правиле меняет дерево на всех уровнях сразу. Толщина ветвей следует наблюдению Леонардо: сечение ветви равно сумме сечений всего, что из неё растёт. За год проходят цветение, листва, листопад и снег.', 'One changed sign in a rule alters the tree on all levels at once. The thickness follows a remark of Leonardo: the section of a limb equals the sum of the sections of all that grows from it. The year brings blossom, leaves, leaf fall and snow.'),
        math: L('слово(n+1) = правило(слово(n))\nF вперёд   + − влево, вправо\n& ^ вниз, вверх   / \\ вокруг себя\n[ ] запомнить, вернуться   ! короче\nr² = r₁² + r₂² + …  (Леонардо)\nЛинденмайер 1968', 'word(n+1) = rule(word(n))\nF forward   + − left, right\n& ^ down, up   / \\ roll\n[ ] remember, return   ! shorter\nr² = r₁² + r₂² + …  (Leonardo)\nLindenmayer 1968'),
        limits: L('Слово растёт в геометрической прогрессии, поэтому рисуется не больше 9000 отрезков: лишние шаги не делаются, и пульт об этом пишет. Дерево всегда подгоняется под высоту зала. Настоящие деревья ещё спорят за свет и ломаются под снегом, здесь этого нет.', 'The word grows geometrically, so at most 9000 pieces are drawn: further steps are left out, and the desk says so. The tree is always scaled to fit the hall. Real trees also compete for light and break under snow, which is not modelled.'),
      },
      params: {
        plant: { type: 'enum', label: L('Саженец', 'Seedling'), default: 'tree', options: [{ value: 'tree', label: L('дерево', 'tree') }, { value: 'spruce', label: L('ель', 'spruce') }, { value: 'bush', label: L('куст', 'bush') }, { value: 'hilbert', label: L('Гильберт 3D', 'Hilbert 3D') }, { value: 'dragon', label: L('дракон', 'dragon') }, { value: 'gosper', label: L('Госпер', 'Gosper') }, { value: 'arrow', label: L('стрела', 'arrowhead') }] },
        angle: { type: 'number', label: L('Угол', 'Angle'), min: 5, max: 120, default: 27.5, unit: '°', digits: 1 },
        ratio: { type: 'number', label: L('Отношение', 'Ratio'), min: 0.5, max: 1, default: 0.84, digits: 2 },
        depth: { type: 'number', label: L('Шаги', 'Steps'), min: 0, max: 12, step: 1, default: 7, digits: 0 },
        jitter: { type: 'number', label: L('Случайность', 'Chance'), min: 0, max: 1, default: 0.45, digits: 2 },
        wind: { type: 'number', label: L('Ветер', 'Wind'), min: 0, max: 1, default: 0.3, digits: 2 },
        season: { type: 'number', label: L('Время года', 'Season'), min: 0, max: 4, default: 0.62, digits: 2 },
        year: { type: 'bool', label: L('Год идёт', 'Year passes'), default: true },
        colours: WHEEL_PARAM('peacock'),
        grow: { type: 'action', label: L('Вырастить', 'Grow') },
        restore: { type: 'action', label: L('Вернуть слово', 'Restore rules') },
      },
    });
  }
  /** Movement of a point at path distance q (0 root, 1 tips). The same for wood and leaves, so nothing comes apart. */
  private blow(p: N, q: N): N {
    const w = this.wind.mul(this.sway).mul(q.mul(q)), c = this.clock;
    return vec3(sin(c.mul(1.1).add(p.y.mul(0.9))).mul(0.6).add(sin(c.mul(2.7).add(p.x.mul(3)).add(p.z.mul(2))).mul(0.35)).add(0.5), sin(c.mul(3.1).add(p.x.mul(4))).mul(-0.12).sub(0.1), cos(c.mul(1.7).add(p.x.mul(2))).mul(0.4)).mul(w);
  }
  protected build(): void {
    const k = this.kit();
    k.lathe('marbleGreen', [[0, 0.02], [0.44, 0.02], [0.47, 0.05], [0.47, 0.08], [0.45, 0.1], [0.5, 0.16], [0.58, 0.28], [0.62, 0.4], [0.655, 0.42], [0.66, 0.46], [0.64, 0.485], [0.605, 0.48], [0.595, 0.45], [0.59, 0.4]], [PX, 0, PZ], { seg: 96 });
    k.torus('brass', 0.475, 0.008, [PX, 0.065, PZ], { seg: 96, sides: 8 }); k.torus('brass', 0.652, 0.007, [PX, 0.44, PZ], { seg: 96, sides: 8 }); k.collider('cylinder', [PX, 0.6, PZ], [0.66, 1.2, 0.66]); this.contact(PX, PZ, 1.3, 1.3, true);
    const DX = -1.38, DZ = 0.75, RY = 0.42, TX = -0.62, d = k.at(DX, 0, DZ, 0, RY, 0);
    d.lathe('brassDark', [[0, 0], [0.2, 0], [0.2, 0.014], [0.17, 0.028], [0.04, 0.045], [0.028, 0.07], [0.028, 0.78], [0, 0.78]], [0, 0, -0.04], { seg: 40 }); d.torus('brass', 0.03, 0.006, [0, 0.4, -0.04], { seg: 32, sides: 8 });
    d.rod('brassDark', [0, 0.77, -0.04], [0, 0.95, -0.03], 0.024, 20); screenCase(d.at(0, 0.98, 0, TX), DW, DH, [0, 0, 0], [0, 0, 0], { mat: 'walnut', depth: 0.05 }); d.collider('box', [0, 0.6, 0], [0.9, 1.2, 0.4]); this.contact(DX, DZ, 0.5, 0.5, true); this.addKit(k);
    this.desk.position.set(DX, 0, DZ); this.desk.rotation.y = RY; this.add(this.desk); const face = new THREE.Group(); face.position.set(0, 0.98, 0); face.rotation.x = TX; this.desk.add(face);
    this.screen = new Screen(DW, DH, 1300, 12); this.screen.mesh.material.clearcoat = 0; this.screen.mesh.material.specularIntensity = 0; face.add(this.screen.mesh);
    const at = (r: THREE.Ray): [number, number] | null => { const o = face.worldToLocal(r.origin.clone()), e = face.worldToLocal(r.origin.clone().add(r.direction)).sub(o); if (e.z > -1e-6) return null; o.addScaledVector(e, -o.z / e.z); return [(o.x / DW + 0.5) * 100, (0.5 - o.y / DH) * 100]; };
    this.touch({
      object: face, box: new THREE.Box3(new THREE.Vector3(-DW / 2, -DH / 2, -0.02), new THREE.Vector3(DW / 2, DH / 2, 0.02)), cursor: 'press', hint: L('Клетка, потом знак. Колесо перебирает знаки', 'Cell first, then a sign. The wheel runs through the signs'), reach: 3.4,
      onPress: (i) => { const h = at(i.ray); if (h) this.press(h[0], h[1]); },
      onWheel: (s) => { const h = at(this.ctx.interaction.ray), c = h && this.cell(h[0], h[1]); if (!c) return; this.sel = c; const w = this.rules[ROWS[c.row]] ?? ''; if (c.i < w.length) this.put(KEYS[(KEYS.indexOf(w[c.i]) + (s > 0 ? 1 : KEYS.length - 1)) % KEYS.length]); },
    });
    // soil with snow
    const sm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), gr: N = TSL.mx_fractal_noise_float(TSL.positionLocal.xy.mul(22), 3);
    sm.colorNode = mix(vec3(0.035, 0.022, 0.014).mul(gr.mul(0.6).add(1)), vec3(0.6, 0.65, 0.72), smoothstep(0.25, 0.6, this.snow.add(gr.mul(0.18))));
    const soil = new THREE.Mesh(new THREE.CircleGeometry(POT, 64), sm); soil.rotation.x = -Math.PI / 2; soil.position.set(PX, SOIL, PZ); soil.receiveShadow = true; this.add(soil);
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 12), this.ctx.lib.get('brass')); this.stem.castShadow = true; this.add(this.stem);
    this.wood(); this.leaf = this.foliage(false); this.bloom = this.foliage(true); this.load(this.params.str('plant'), false); this.make();
  }
  private wood(): void {
    const src = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false), g = (this.sg = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); g.setIndex(src.index); g.setAttribute('sA', dyn(CAP, 4)); g.setAttribute('sB', dyn(CAP, 4)); g.setAttribute('sC', dyn(CAP, 3)); g.instanceCount = 0;
    // sC: path distance at the start, length along the path, colour
    const A = attribute('sA', 'vec4'), B = attribute('sB', 'vec4'), C = attribute('sC', 'vec3'), p0: N = TSL.positionGeometry, n0: N = TSL.normalGeometry;
    const life = this.grown.sub(C.x).div(C.y.max(1e-5)).clamp(0, 1), b = mix(A.xyz, B.xyz, life), a1 = A.xyz.add(this.blow(A.xyz, C.x)), b1 = b.add(this.blow(b, C.x.add(C.y.mul(life))));
    const T = normalize(b1.sub(a1).add(vec3(1e-7, 2e-7, 0))), ref = select(abs(T.y).lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)), U = normalize(cross(T, ref)), W = cross(T, U), q = p0.y.add(0.5);
    const young = this.grown.sub(C.x.add(C.y.mul(q))).mul(4).clamp(0.12, 1), r = mix(A.w, B.w, q).mul(young).mul(TSL.step(0.0001, life));
    const m = new THREE.MeshStandardNodeMaterial(), nw = U.mul(n0.x).add(W.mul(n0.z)).add(T.mul(n0.y)); m.positionNode = mix(a1, b1, q).add(U.mul(p0.x.mul(r))).add(W.mul(p0.z.mul(r))); m.normalNode = normalize(varying(transformNormalToView(nw)));
    const up = varying(nw.y), thick = varying(A.w), hue = varying(C.z), pos = varying(mix(A.xyz, B.xyz, q)), bark = mix(vec3(0.075, 0.062, 0.026), vec3(0.07, 0.045, 0.032), smoothstep(0.002, 0.012, thick)).mul(TSL.mx_noise_float(pos.mul(vec3(70, 16, 70))).mul(0.45).add(1)), white = smoothstep(0.1, 0.45, up).mul(this.snow);
    m.colorNode = mix(this.wheel.at(hue).mul(0.75).add(0.01), mix(bark, vec3(0.62, 0.67, 0.74), white), this.alive); m.emissiveNode = this.wheel.at(hue).mul(GLOW).mul(0.35).mul(float(1).sub(this.alive)); m.roughnessNode = mix(float(0.28), float(0.88), this.alive); m.metalnessNode = mix(float(0.45), float(0), this.alive);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(PX, SOIL, PZ); this.add(mesh);
  }
  /** Leaves or blossoms. Their whole life, budding, falling, lying and fading, is a function of the season, so the slider can run it backwards. */
  private foliage(flower: boolean): Cloud {
    const v: number[] = [], ix: number[] = [];
    if (flower) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, o = v.length / 3, P = (r: number, w: number, h: number) => v.push(Math.sin(a + w) * r, Math.cos(a + w) * r, h); P(0, 0, 0); P(0.62, -0.5, 0.12); P(1, 0, 0.22); P(0.62, 0.5, 0.12); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    else { v.push(0, 0, 0, -0.3, 0.42, 0.1, 0, 0.45, 0, 0.3, 0.42, 0.1, 0, 1.15, -0.06); ix.push(0, 2, 1, 1, 2, 4, 0, 3, 2, 3, 4, 2); }
    const keep = (a: N, b: number): N => (flower ? a : mix(a, float(b), this.ever)), g = new THREE.InstancedBufferGeometry(), n = flower ? BLOOMS : LEAVES; g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.setAttribute('lP', dyn(n, 4)); g.setAttribute('lD', dyn(n, 4)); g.instanceCount = 0;
    const P = attribute('lP', 'vec4'), D = attribute('lD', 'vec4'), o: N = TSL.positionGeometry, S = this.season, R = D.w, R2 = R.mul(17.31).fract(), R3 = R.mul(43.7).fract();
    const born = flower ? smoothstep(0, 0.16, S.sub(R2.mul(0.28)).sub(0.08)) : keep(smoothstep(0, 0.4, S.sub(R2.mul(0.3)).sub(0.42)), 1), drop = flower ? R.mul(0.5).add(0.72) : keep(R.mul(0.75).add(2.25), 9), gone = flower ? float(1).sub(smoothstep(1.35, 1.6, S)) : keep(float(1).sub(smoothstep(3.0, 3.35, S.sub(R3.mul(0.1)))), 1);
    // the fall: from the twig to a place on the soil or on the floor, swinging on the way
    const f = this.fall.sub(drop).div(0.13).clamp(0, 1).mul(TSL.step(drop, S)), hang = P.xyz.add(this.blow(P.xyz, P.w)), ang = R3.mul(6.283), out = vec3(cos(ang), 0, sin(ang)).mul(R2.mul(0.5).add(0.05)).add(vec3(this.wind.mul(0.5), 0, 0)), lx = hang.x.add(out.x), lz = hang.z.add(out.z);
    const ground = select(lx.mul(lx).add(lz.mul(lz)).lessThan(POT * POT * 0.96), float(0.006), float(0.008 - SOIL)), sw = f.mul(float(1).sub(f)).mul(4);
    const c = vec3(mix(hang.x, lx, f).add(sin(f.mul(11).add(ang)).mul(0.11).mul(sw)), mix(hang.y, ground.add(R2.mul(0.004)), f.pow(1.25)), mix(hang.z, lz, f).add(cos(f.mul(9).add(ang)).mul(0.09).mul(sw)));
    const flutter = sin(this.clock.mul(R2.mul(4).add(5)).add(R.mul(60))).mul(this.wind).mul(0.35), d0 = normalize(D.xyz.add(vec3(0, flutter.mul(0.5), flutter))), d1 = normalize(vec3(cos(ang.mul(3)), 0.02, sin(ang.mul(3))));
    const d = normalize(mix(d0, d1, f).add(vec3(sin(f.mul(17)), cos(f.mul(13)), sin(f.mul(15).add(ang))).mul(sw).mul(0.8)).add(vec3(1e-5, 0, 0))), hint = normalize(mix(vec3(R2.sub(0.5), 1.1, R3.sub(0.5)), vec3(0.01, 1, 0), f)), side = normalize(cross(d, hint).add(vec3(1e-5, 0, 1e-5))), nn = cross(side, d);
    const sc = this.leafSize.mul(R3.mul(0.5).add(0.75)).mul(born).mul(gone).mul(smoothstep(0, 0.08, this.grown.sub(P.w))).mul(this.alive).mul(flower ? 0.62 : 1), pos = flower ? side.mul(o.x).add(d.mul(o.z)).add(nn.mul(o.y)) : side.mul(o.x.mul(keep(float(1), 0.28))).add(d.mul(o.y)).add(nn.mul(o.z));
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), nrm = normalize(varying(transformNormalToView(flower ? mix(d, nn, f) : nn.add(side.mul(o.x.mul(-0.9)))))); m.positionNode = c.add(pos.mul(sc)); m.normalNode = nrm.mul(TSL.faceDirection);
    const r1 = varying(R), r3 = varying(R3), tip = varying(o.xy.length()), lid = varying(abs(nn.y));
    m.colorNode = Fn(() => {
      if (flower) return mix(vec3(0.5, 0.08, 0.16), mix(vec3(0.72, 0.42, 0.5), vec3(0.78, 0.66, 0.68), r3), smoothstep(0.05, 0.6, tip));
      const fresh = mix(vec3(0.16, 0.3, 0.04), vec3(0.045, 0.15, 0.03), smoothstep(0.7, 1.4, S)).mul(r3.mul(0.6).add(0.7)), gold = mix(mix(vec3(0.6, 0.33, 0.03), vec3(0.55, 0.14, 0.015), smoothstep(0.25, 0.6, r3)), vec3(0.32, 0.025, 0.015), smoothstep(0.6, 0.95, r3)), turn = smoothstep(0, 0.35, S.sub(1.8).sub(r1.mul(0.4)));
      const needle = mix(mix(vec3(0.018, 0.07, 0.035), vec3(0.04, 0.11, 0.04), r3), vec3(0.6, 0.66, 0.74), smoothstep(0.55, 0.9, lid).mul(this.snow).mul(0.8));
      return mix(mix(mix(fresh, gold, turn), vec3(0.11, 0.055, 0.02), smoothstep(2.9, 3.3, S).mul(0.8)), needle, this.ever);
    })();
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = !flower; mesh.receiveShadow = true; mesh.position.set(PX, SOIL, PZ); this.add(mesh); return mesh;
  }
  private load(name: string, push: boolean): void {
    const p = PLANTS[name] ?? PLANTS.tree; this.rules = { ...p.rules }; this.axiom = p.axiom; this.sel = { row: 0, i: 0 }; this.dirty = true; if (!push) return;
    this.loading = true; this.params.set('angle', p.angle); this.params.set('ratio', p.ratio); this.params.set('depth', p.depth); this.params.set('jitter', p.jitter); this.loading = false; this.grown.value = 0;
  }
  /** Word, turtle, thickness, leaves. Runs only when something changed. */
  private make(): void {
    this.dirty = false; const name = this.params.str('plant'), p = PLANTS[name] ?? PLANTS.tree, asked = Math.round(this.num('depth')), cap = Math.round(CAP * Math.min(1, Math.max(0.5, this.ctx.quality.simScale))), lines = (s: string) => { let c = 0; for (const q of s) if (q === 'F' || q === 'G') c++; return c; };
    let w = rewrite(this.axiom, this.rules, asked); while (w.n > 0 && lines(w.word) > cap) w = rewrite(this.axiom, this.rules, w.n - 1);
    const { seg } = turtle(w.word, { angle: THREE.MathUtils.degToRad(this.num('angle')), step: 1, radius: 1, ratio: this.num('ratio'), taper: 1, jitter: this.num('jitter'), seed: 71, tropism: p.up, limit: cap }), n = seg.length;
    // parents by shared ends, then the pipe model: the section of a limb is the sum of the ends it feeds
    const end = new Map<unknown, number>(), par = new Int32Array(n), dist = new Float32Array(n), feed = new Float32Array(n), kids = new Uint16Array(n), size = new Float32Array(n); let far = 1e-6, ends = 0; const len = (s: Segment) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
    seg.forEach((s, i) => { size[i] = len(s); const q = (par[i] = end.get(s.a) ?? -1); if (q >= 0) kids[q]++; end.set(s.b, i); dist[i] = q >= 0 ? dist[q] + size[q] : 0; far = Math.max(far, dist[i] + size[i]); });
    for (let i = n - 1; i >= 0; i--) { if (!kids[i]) { feed[i] += 1; ends++; } if (par[i] >= 0) feed[par[i]] += feed[i]; }
    const b = bounds(seg), plant = p.alive, tall = b.c[1] + b.h[1], half = Math.max(b.h[0], b.h[2], 1e-3), k = plant ? Math.min(2.5 / Math.max(tall, 1e-3), 1.2 / half) : Math.min(0.85 / half, 0.85 / Math.max(b.h[1], 1e-3)), ox = plant ? 0 : -b.c[0] * k, oy = plant ? -0.01 : 1.35 - b.c[1] * k, oz = plant ? 0 : -b.c[2] * k; this.alive.value = plant ? 1 : 0;
    const base = Math.min(0.075, 0.0021 * Math.sqrt(Math.max(1, ends))), r = (i: number) => (plant ? Math.max(0.0018, base * Math.sqrt(feed[i] / Math.max(1, ends))) : THREE.MathUtils.clamp(k * 0.25, 0.0028, 0.03)), next = new Float32Array(n); for (let i = n - 1; i >= 0; i--) if (par[i] >= 0) next[par[i]] = Math.max(next[par[i]], r(i));
    const A = this.sg.getAttribute('sA') as THREE.InstancedBufferAttribute, B = this.sg.getAttribute('sB') as THREE.InstancedBufferAttribute, C = this.sg.getAttribute('sC') as THREE.InstancedBufferAttribute;
    // curves get closed corners: every piece is longer by its radius and has lids (the last part of the index)
    this.sg.setDrawRange(0, plant ? 36 : Infinity);
    seg.forEach((s, i) => { const h = plant ? 0 : (r(i) * 0.9) / (size[i] || 1), X = (s.b[0] - s.a[0]) * h, Y = (s.b[1] - s.a[1]) * h, Z = (s.b[2] - s.a[2]) * h; A.setXYZW(i, s.a[0] * k + ox - X, s.a[1] * k + oy - Y, s.a[2] * k + oz - Z, r(i) * (plant && par[i] < 0 ? 1.35 : 1)); B.setXYZW(i, s.b[0] * k + ox + X, s.b[1] * k + oy + Y, s.b[2] * k + oz + Z, plant ? (kids[i] ? Math.max(next[i], r(i) * 0.75) : 0.0011) : r(i)); C.setXYZ(i, dist[i] / far, size[i] / far, s.t * 0.85 + 0.1); });
    this.sg.instanceCount = n; send(n, A, B, C);
    // leaves at free ends and along the youngest twigs
    const twig: number[] = []; const fir = name === 'spruce'; this.ever.value = fir ? 1 : 0; if (plant) for (let i = 0; i < n; i++) if (feed[i] <= (fir ? 40 : ends > 700 ? 1 : 3) && !(fir && par[i] === i - 1 && feed[i] > ends * 0.06)) twig.push(i); let seed = 99; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const [mesh, most, per] of [[this.leaf, LEAVES, fir ? 14 : 5], [this.bloom, BLOOMS, 2]] as const) {
      const each = Math.max(1, Math.min(per, Math.floor(most / Math.max(1, twig.length)))), keep = Math.min(1, most / Math.max(1, twig.length * each)), lp = mesh.geometry.getAttribute('lP') as THREE.InstancedBufferAttribute, ld = mesh.geometry.getAttribute('lD') as THREE.InstancedBufferAttribute, q = new THREE.Vector3(); let m = 0;
      for (const i of twig) for (let e = 0; e < each; e++) {
        if (rnd() > keep || m >= most) continue; const s = seg[i], f = kids[i] || fir ? rnd() : 1 - (e / each) * 0.8, l = size[i] || 1; lp.setXYZW(m, (s.a[0] + (s.b[0] - s.a[0]) * f) * k + ox, (s.a[1] + (s.b[1] - s.a[1]) * f) * k + oy, (s.a[2] + (s.b[2] - s.a[2]) * f) * k + oz, (dist[i] + l * f) / far);
        q.set((s.b[0] - s.a[0]) / l + (rnd() - 0.5) * 2.2, (s.b[1] - s.a[1]) / l + (rnd() - 0.35) * 1.6, (s.b[2] - s.a[2]) / l + (rnd() - 0.5) * 2.2).normalize(); ld.setXYZW(m++, q.x, q.y, q.z, rnd());
      }
      mesh.geometry.instanceCount = m; send(m, lp, ld);
    }
    this.leafSize.value = fir ? 0.062 : THREE.MathUtils.clamp(2.6 / Math.sqrt(Math.max(60, twig.length)), 0.034, 0.1); this.sway.value = plant ? 0.22 : 0;
    // curves stand on a brass stem under their lowest point
    const low = (b.c[1] - b.h[1]) * k + oy; this.stem.visible = !plant && n > 0 && low > 0.02;
    if (this.stem.visible) { const away = (s: Segment) => Math.abs(s.a[0] - b.c[0]) + Math.abs(s.a[2] - b.c[2]), s = seg.reduce((x, y) => (y.a[1] < x.a[1] - 1e-6 || (Math.abs(y.a[1] - x.a[1]) < 1e-6 && away(y) < away(x)) ? y : x)), h = s.a[1] * k + oy; this.stem.scale.y = h; this.stem.position.set(PX + s.a[0] * k + ox, SOIL + h / 2, PZ + s.a[2] * k + oz); }
    this.stats = { len: w.word.length, n: w.n, seg: n, ends, asked }; this.screen.invalidate();
  }
  // ---- desk: positions in per cent of the panel
  private cellBox(row: number, i: number): [number, number, number, number] { return [11 + (i % COLS) * 4.8, 13 + row * 21.5 + Math.floor(i / COLS) * 9.6, 4.5, 9]; }
  private cell(x: number, y: number): { row: number; i: number } | null { for (let row = 0; row < ROWS.length; row++) for (let i = 0; i < SLOTS; i++) { const [a, b, w, h] = this.cellBox(row, i); if (x >= a && x < a + w + 0.3 && y >= b && y < b + h + 0.4) return { row, i }; } return null; }
  private keyBox(i: number): [number, number, number, number] { return i < KEYS.length ? [2.6 + i * 5.1, 78.5, 4.7, 10] : [2.6 + KEYS.length * 5.1 + (i - KEYS.length) * 9.3, 78.5, 8.8, 10]; }
  private press(x: number, y: number): void {
    const c = this.cell(x, y); if (c) { const w = this.rules[ROWS[c.row]] ?? ''; this.sel = { row: c.row, i: Math.min(c.i, w.length) }; this.screen.invalidate(); this.click(420); return; }
    for (let i = 0; i < KEYS.length + 2; i++) {
      const [a, b, w, h] = this.keyBox(i); if (x < a || x > a + w || y < b || y > b + h) continue; this.hot = i;
      if (i < KEYS.length) { this.put(KEYS[i]); this.sel.i = Math.min(this.sel.i + 1, (this.rules[ROWS[this.sel.row]] ?? '').length, SLOTS - 1); } else this.edit(i === KEYS.length); return;
    }
  }
  private click(freq: number): void { const p = this.desk.getWorldPosition(new THREE.Vector3()); p.y += 1; this.ctx.audio.blip(p, { freq, dur: 0.05, gain: 0.08 }); }
  private write(w: string): void { const r = { ...this.rules }, k = ROWS[this.sel.row]; if (w) r[k] = w; else delete r[k]; this.rules = r; this.dirty = true; this.screen.invalidate(); this.click(620); }
  private put(s: string): void { const w = this.rules[ROWS[this.sel.row]] ?? '', i = Math.min(this.sel.i, w.length); if (i < SLOTS) this.write(w.slice(0, i) + s + w.slice(i + 1)); }
  private edit(add: boolean): void {
    const w = this.rules[ROWS[this.sel.row]] ?? '', i = Math.min(this.sel.i, w.length); if (add) { if (w.length < SLOTS) this.write(w.slice(0, i) + 'F' + w.slice(i)); return; }
    if (w.length) { const j = Math.min(i, w.length - 1); this.write(w.slice(0, j) + w.slice(j + 1)); this.sel.i = Math.max(0, Math.min(j, w.length - 2)); }
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'plant') this.load(this.params.str('plant'), true); else if (k === 'colours') this.wheel.set(this.params.str('colours')); else if (k === 'season') { this.year = 0; } else if (['angle', 'ratio', 'depth', 'jitter'].includes(k) || this.loading) this.dirty = true; }
  protected onAction(k: string): void { if (k === 'grow') this.grown.value = 0; else this.load(this.params.str('plant'), true); }
  protected onReset(): void { this.load(this.params.str('plant'), false); this.grown.value = 1.2; this.year = 0; this.extra = 0; }
  protected onQuality(): void { this.dirty = true; }
  protected getState(): unknown { return { r: this.rules, y: this.year }; }
  protected setState(s: any): void {
    if (s?.r && typeof s.r === 'object') { const r: Rules = {}; for (const k of ROWS) if (typeof s.r[k] === 'string') r[k] = [...(s.r[k] as string)].filter((c) => KEYS.includes(c)).slice(0, SLOTS).join(''); this.rules = r; }
    if (Number.isFinite(s?.y)) this.year = s.y; this.grown.value = 1.2; this.dirty = true;
  }
  protected tick(dt: number): void { if (this.grown.value < 1.2) this.grown.value = Math.min(1.2, (this.grown.value as number) + dt * 0.17); if (this.params.bool('year')) this.year = (this.year + dt * 0.025) % 4; this.clock.value = this.time % 6283.185; }
  protected frame(dt: number, info: FrameInfo): void {
    if (this.dirty) this.make(); const s = (this.num('season') + this.year) % 4, ds = s - this.last, S = THREE.MathUtils.smoothstep; this.last = s; this.extra = Math.abs(ds) > 1 ? 0 : THREE.MathUtils.clamp(this.extra + dt * 0.03 - Math.max(0, ds), 0, 0.13);
    this.season.value = s; this.fall.value = s + this.extra; this.wind.value = this.num('wind'); this.snow.value = S(s, 2.95, 3.3) * (1 - S(s, 3.72, 3.98));
    const plant = this.alive.value === 1; this.leaf.visible = plant && (this.ever.value === 1 || (s > 0.4 && s < 3.5)) && this.leaf.geometry.instanceCount > 0; this.bloom.visible = plant && this.params.str('plant') !== 'spruce' && s > 0.05 && s < 1.62 && this.bloom.geometry.instanceCount > 0;
    this.screen.draw(dt, (g, W, H) => this.paint(g, W, H), info.distance < 6);
  }
  private paint(g: CanvasRenderingContext2D, W: number, H: number): void {
    const X = (x: number) => (x / 100) * W, Y = (y: number) => (y / 100) * H, f = H / 100, sans = (w: number, s: number) => { g.font = `${w} ${s * f}px "PT Sans Narrow", sans-serif`; }, mono = () => { g.font = `700 ${7.5 * f}px "PT Mono", Consolas, monospace`; };
    g.textBaseline = 'middle'; g.textAlign = 'left'; sans(700, 5.4); g.fillStyle = INK.amber; g.fillText(`${t(L('Начало', 'Start'))}: ${this.axiom}`, X(2.6), Y(6.5)); g.textAlign = 'right'; g.fillStyle = INK.text; g.fillText(t(L('каждый знак заменяется по своему правилу', 'every sign is replaced by its rule')), X(97.4), Y(6.5));
    ROWS.forEach((name, row) => {
      const w = this.rules[name] ?? ''; g.textAlign = 'left'; mono(); g.fillStyle = INK.amber; g.fillText(`${name} =`, X(2.2), Y(this.cellBox(row, 0)[1] + 4.7));
      for (let i = 0; i < SLOTS; i++) {
        const [a, b, cw, ch] = this.cellBox(row, i), on = this.sel.row === row && this.sel.i === i, s = w[i]; g.fillStyle = on ? 'rgba(255,180,74,.28)' : s ? 'rgba(120,200,180,.13)' : 'rgba(255,255,255,.025)'; g.fillRect(X(a), Y(b), X(cw), Y(ch)); if (on) { g.strokeStyle = INK.amber; g.lineWidth = 0.5 * f; g.strokeRect(X(a), Y(b), X(cw), Y(ch)); }
        if (s) { g.textAlign = 'center'; g.fillStyle = s === '[' || s === ']' ? INK.red : 'XY'.includes(s) ? INK.amber : 'FGf'.includes(s) ? INK.green : INK.teal; g.fillText(s === '-' ? '−' : s, X(a + cw / 2), Y(b + ch / 2 + 0.4)); }
      }
    });
    for (let i = 0; i < KEYS.length + 2; i++) { const [a, b, kw, kh] = this.keyBox(i), sign = i < KEYS.length; g.fillStyle = i === this.hot ? 'rgba(255,180,74,.35)' : 'rgba(223,233,220,.16)'; g.beginPath(); g.roundRect(X(a), Y(b), X(kw), Y(kh), 1.2 * f); g.fill(); g.textAlign = 'center'; g.fillStyle = INK.white; if (sign) mono(); else sans(700, 4.6); g.fillText(sign ? (KEYS[i] === '-' ? '−' : KEYS[i]) : t(i === KEYS.length ? L('вставить', 'insert') : L('убрать', 'delete')), X(a + kw / 2), Y(b + kh / 2 + 0.4), X(kw * 0.88)); }
    this.hot = -1; const q = this.stats, short = q.n < q.asked; g.textAlign = 'left'; sans(500, 5); g.fillStyle = short ? INK.red : INK.text; g.fillText(t(short ? L(`Шаг ${q.n} из ${q.asked}: дальше слишком много отрезков`, `Step ${q.n} of ${q.asked}: beyond it too many pieces`) : L(`Шаг ${q.n}`, `Step ${q.n}`)), X(2.6), Y(94.5));
    g.textAlign = 'right'; g.fillStyle = INK.teal; g.fillText(`${t(L('знаков', 'signs'))} ${big(q.len)}   ${t(L('отрезков', 'pieces'))} ${big(q.seg)}   ${t(L('концов', 'ends'))} ${big(q.ends)}`, X(97.4), Y(94.5));
  }
  protected onDispose(): void { this.wheel.dispose(); this.screen.dispose(); }
}
