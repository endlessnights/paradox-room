import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, ParamValue } from '../../core/types';
import { dice, gasketCentres, similarityDimension, TETRA, tetraShadow } from '../../science/selfSimilar';
import { big } from './common';

const { attribute, uniform, positionLocal, normalLocal, normalize, varying, vec3, float, transformNormalToView } = TSL;
const S = 0.43, TX = -0.72, TY = 1.62, PLATE = 0.8865, BX = 0.78, BY = 1.42, BW = 1.02, BH = 0.94;
const METAL = [0xb07a22, 0x8a3a1e, 0x1f5a62, 0x8d8a84];

/** A pyramid of pyramids with its true shadow, and a blackboard where dice draw the same pattern. */
export class Sierpinski extends Experiment {
  private body = new THREE.Group(); private shade = new THREE.Group(); private size = uniform(1); private grow = uniform(1); private geo!: THREE.InstancedBufferGeometry; private shown = -1; private q = new THREE.Quaternion(); private phase = 0.35; private free = 0; private board!: Screen; private dots = document.createElement('canvas'); private d!: CanvasRenderingContext2D; private rnd = dice(99); private p = { x: 0.1, y: 0.2 }; private last: [number, number, number, number][] = []; private count = 0; private due = 0; private corners: { x: number; y: number }[] = []; private pegs: THREE.Group[] = []; private fresh = true; private info!: Screen; private home = false;

  constructor() {
    super({
      id: 'sierpinski', wing: 'fractals', title: L('Пирамида Серпинского', 'The Sierpinski pyramid'), category: 'exact', size: { w: 2.9, d: 1.5, h: 2.3 }, console: { x: 1.75, z: 1.0, rot: -0.45 }, view: { x: -0.05, z: 2.5, look: 1.36 }, spot: 0.8, sound: { kind: 'tick', gain: 0.15, pitch: 1.3 },
      card: {
        summary: L('Пирамида, в которой пусто почти всё, отбрасывает сплошную квадратную тень. А рядом игральная кость, ничего не зная о пирамидах, рисует точками такой же узор.', 'A pyramid that is almost nothing but holes throws a solid square shadow. Next to it a die that knows nothing of pyramids draws the same pattern dot by dot.'),
        change: L('Крутите пирамиду рукой и следите за тенью. Добавляйте уровни. На доске двигайте углы, меняйте их число и длину прыжка, сыпьте точки по одной или тысячами.', 'Turn the pyramid by hand and watch the shadow. Add levels. On the board move the corners, change their number and the length of the jump, drop the dots one by one or by the thousand.'),
        observe: L('Когда два ребра лежат горизонтально, тень становится ровным квадратом без единой дырки. На доске порядок появляется сам: точки никогда не попадают в средний треугольник.', 'When two edges lie level, the shadow becomes a perfect square without a single hole. On the board order appears by itself: the dots never land in the middle triangle.'),
        math: L('Пирамида: 4 копии размером 1/2\nразмерность ln 4 / ln 2 = 2\nплощадь граней не меняется: √3·a²\nобъём: (1/2)ⁿ, стремится к 0\nИгра: прыгни к случайному углу\nна долю пути и поставь точку', 'Pyramid: 4 copies of size 1/2\ndimension ln 4 / ln 2 = 2\narea of the faces is constant: √3·a²\nvolume: (1/2)ⁿ, tends to 0\nGame: jump a part of the way to a\nrandom corner and put a dot there'),
        limits: L('Уровней не больше семи, дальше пирамидки меньше пикселя. Тень здесь вычислена для параллельных лучей строго сверху, как от Солнца в зените, настоящие лампы зала её бы размыли. Кость подменяет генератор псевдослучайных чисел.', 'There are at most seven levels, smaller pyramids would be finer than a pixel. The shadow is computed for parallel rays straight from above, as from the Sun at the zenith; the real lamps of the hall would blur it. The die is a pseudo-random number generator.'),
      },
      params: {
        depth: { type: 'number', label: L('Уровни', 'Levels'), min: 0, max: 7, default: 5, step: 1, digits: 0 },
        turn: { type: 'number', label: L('Вращение', 'Rotation'), min: 0, max: 3, default: 1, unit: '×', digits: 1 },
        square: { type: 'action', label: L('К квадрату', 'To the square') },
        corners: { type: 'number', label: L('Углов', 'Corners'), min: 3, max: 6, default: 3, step: 1, digits: 0 },
        jump: { type: 'number', label: L('Прыжок', 'Jump'), min: 0.3, max: 0.8, default: 0.5, digits: 2 },
        rate: { type: 'number', label: L('Точек в с', 'Dots per s'), min: 1, max: 20000, default: 1200, log: true, digits: 0 },
        wipe: { type: 'action', label: L('Стереть', 'Wipe') },
      },
    });
  }
  protected build(): void {
    const k = this.kit();
    // long library table
    k.table(2.75, 0.8, 0.95, [0, 0, 0], { top: 'walnutGloss', legs: 'walnut', trim: 'brass' }); this.contact(0, 0, 2.8, 1.0);
    // shadow plate and gimbal
    k.lathe('marbleBlack', [[0, 0.8], [0.62, 0.8], [0.635, 0.812], [0.63, 0.84], [0.6, 0.856], [0, 0.856]], [TX, 0, 0], { seg: 120 }); k.lathe('brass', [[0.6, 0.856], [0.6, 0.884], [0.612, 0.89], [0.622, 0.884], [0.622, 0.856]], [TX, 0, 0], { seg: 120 }); k.cyl(this.ctx.lib.solid(0x8d8372, 0.75), 0.6, 0.026, [TX, 0.87, 0], { seg: 120 });
    const G = 0.74; for (const s of [-1, 1]) { k.lathe('brass', [[0, 0.8], [0.05, 0.8], [0.055, 0.81], [0.03, 0.83], [0.016, 0.86], [0.013, 1.2], [0.02, 1.22], [0.013, 1.24], [0.013, TY - 0.03], [0.024, TY - 0.02], [0.024, TY + 0.02], [0.012, TY + 0.03], [0, TY + 0.04]], [TX + s * (G - 0.02), 0, 0], { seg: 32 }); k.knob('brassDark', 0.024, 0.03, [TX + s * (G + 0.004), TY, 0], [0, 0, (-s * Math.PI) / 2]); }
    // the lamp of parallel light above
    k.tube('brass', [[TX, 0.8, -0.42], [TX, 2.0, -0.42], [TX, 2.3, -0.3], [TX, 2.36, 0]], 0.014, { smooth: 24, sides: 12 }); k.lathe('brass', [[0.035, 0.09], [0.06, 0.07], [0.13, 0.0], [0.135, -0.005], [0.125, 0], [0.05, 0.06], [0, 0.065]], [TX, 2.28, 0], { seg: 60 }); k.cyl(this.ctx.lib.glow(0xffd8a0, 2), 0.115, 0.004, [TX, 2.283, 0], { seg: 48 }); k.lathe('brass', [[0, 0.8], [0.05, 0.8], [0.05, 0.815], [0.014, 0.83]], [TX, 0, -0.42], { seg: 32 });
    // velvet screen, so that the pyramid is seen against the dark
    k.box('velvet', 1.3, 1.5, 0.02, [TX, 1.6, -0.5], { bevel: 0.002 }); for (const s of [-1, 1]) { k.box('walnutGloss', 0.045, 1.62, 0.05, [TX + s * 0.67, 1.6, -0.5], { bevel: 0.008 }); k.box('walnutGloss', 1.385, 0.045, 0.05, [TX, 1.6 + s * 0.77, -0.5], { bevel: 0.008 }); k.sphere('brass', 0.026, [TX + s * 0.67, 2.435, -0.5], 20); k.box('brass', 0.004, 1.49, 0.006, [TX + s * 0.643, 1.6, -0.484], { bevel: 0 }); k.box('brass', 1.29, 0.004, 0.006, [TX, 1.6 + s * 0.743, -0.484], { bevel: 0 }); }
    // board
    const b = k.at(BX, BY, -0.12, -0.1); screenCase(b, BW, BH, [0, 0, 0], [0, 0, 0], { mat: 'walnut', depth: 0.05 }); for (const s of [-1, 1]) { k.rod('brass', [BX + s * 0.38, 0.8, -0.28], [BX + s * 0.38, BY + 0.1, -0.185], 0.011, 12); k.rod('brass', [BX + s * 0.38, 0.8, 0.02], [BX + s * 0.38, BY - 0.43, -0.12], 0.008, 12); } k.box('walnut', BW + 0.06, 0.03, 0.14, [BX, BY - BH / 2 - 0.075, -0.0], { bevel: 0.006 });
    for (let i = 0; i < 3; i++) { const g = k.at(BX - 0.28 + i * 0.07, BY - BH / 2 - 0.045, 0.02, 0, 0.4 + i, 0); g.box('ivory', 0.03, 0.03, 0.03, [0, 0, 0], { bevel: 0.005 }); for (let j = 0; j <= i; j++) g.sphere('enamelBlack', 0.003, [0, 0.0145, (j - i / 2) * 0.009], 8); }
    screenCase(k.at(TX, 0.715, 0.49, -0.1), 0.6, 0.1, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k);
    const dark = (s: Screen) => { s.mesh.material.clearcoat = 0; s.mesh.material.specularIntensity = 0; return s; };
    this.info = dark(new Screen(0.6, 0.1, 1400, 8)); this.info.mesh.position.set(TX, 0.715, 0.49); this.info.mesh.rotation.x = -0.1; this.add(this.info.mesh);
    this.board = dark(new Screen(BW, BH, 1000, 24)); this.board.mesh.position.set(BX, BY, -0.12); this.board.mesh.rotation.x = -0.1; this.add(this.board.mesh); this.dots.width = this.board.W; this.dots.height = this.board.H; this.d = this.dots.getContext('2d')!;
    // the pyramid: one draw call, and the same geometry pressed flat as its shadow
    const src = new THREE.BufferGeometry(), pos: number[] = []; for (const f of [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]) { const v = f.map((i) => new THREE.Vector3(...TETRA[i])), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); if (n.dot(v[0].clone().add(v[1]).add(v[2])) < 0) v.reverse(); for (const p of v) pos.push(p.x, p.y, p.z); } src.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); src.computeVertexNormals();
    this.geo = new THREE.InstancedBufferGeometry(); this.geo.setAttribute('position', src.attributes.position); this.geo.setAttribute('normal', src.attributes.normal); this.geo.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(4 ** 7 * 3), 3)); this.geo.setAttribute('aV', new THREE.InstancedBufferAttribute(new Float32Array(4 ** 7 * 3), 3)); this.geo.instanceCount = 1;
    const c = attribute('aC', 'vec3'), v = attribute('aV', 'vec3'), tip = c.add(v.mul(this.size)), at = tip.add(c.add(positionLocal.mul(this.size)).sub(tip).mul(this.grow)).mul(S);
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.75, roughness: 0.34 }); m.positionNode = at; m.normalNode = normalize(varying(transformNormalToView(normalLocal)));
    const w = varying(at.div(S)), part = TETRA.map((q) => w.dot(vec3(...q)).add(1).mul(0.25).clamp(0, 1).pow(1.6)), cols = METAL.map((h) => vec3(...new THREE.Color(h).toArray())); m.colorNode = part.reduce((a: any, x: any, i: number) => a.add(cols[i].mul(x)), vec3(0)).div(part.reduce((a: any, x: any) => a.add(x), float(0.001))).mul(1.25);
    const solid = new THREE.Mesh(this.geo, m); solid.frustumCulled = false; solid.castShadow = false; solid.receiveShadow = false; this.body.position.set(TX, TY, 0); this.body.add(solid); this.add(this.body);
    const dm = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); dm.positionNode = tip.add(c.add(positionLocal.mul(this.size).mul(1.025)).sub(tip).mul(this.grow)).mul(S); dm.colorNode = vec3(0.0025, 0.002, 0.003); dm.polygonOffset = true; dm.polygonOffsetFactor = -2; dm.polygonOffsetUnits = -2; dm.normalNode = normalize(transformNormalToView(vec3(0, 1, 0)));
    const flat = new THREE.Mesh(this.geo, dm); flat.frustumCulled = false; this.shade.matrixAutoUpdate = false; this.shade.add(flat); this.add(this.shade);
    const grip = new THREE.Object3D(); grip.position.copy(this.body.position); this.add(grip);
    this.touch({ object: grip, radius: 0.52, cursor: 'turn', hint: L('Повернуть пирамиду', 'Turn the pyramid'), reach: 3.2, onPress: () => { this.home = false; }, onDrag: (i) => { const f = i.fine ? 0.0015 : 0.008, a = new THREE.Quaternion().setFromEuler(new THREE.Euler(i.dy * f, i.dx * f, 0)); this.q.premultiply(a); this.free = 6; }, onWheel: (s, f) => { this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), s * (f ? 0.02 : 0.12))); this.free = 6; } });
    for (let i = 0; i < 6; i++) { const g = new THREE.Group(), q = this.kit(); q.lathe('brass', [[0, 0.03], [0.012, 0.027], [0.016, 0.018], [0.012, 0.008], [0.006, 0]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 24 }); g.add(q.build('peg')); this.pegs.push(g); this.board.mesh.add(g); this.corners.push({ x: 0, y: 0 });
      this.handle(g, 'xy', 0.05, L('Передвинуть угол', 'Move the corner'), (p) => { this.corners[i] = { x: THREE.MathUtils.clamp(p.x, -BW * 0.47, BW * 0.47), y: THREE.MathUtils.clamp(p.y, -BH * 0.4, BH * 0.46) }; this.wipe(); }); }
    this.layout(); this.rebuild();
  }
  private layout(): void { const n = this.num('corners'), r = n === 3 ? 0.46 : 0.42, off = n === 3 ? -0.075 : 0.03; for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0); this.corners[i] = { x: Math.cos(a) * r, y: Math.sin(a) * r + off }; this.pegs[i].visible = i < n; } this.wipe(); }
  private wipe(): void { this.d.clearRect(0, 0, this.dots.width, this.dots.height); this.count = 0; this.last = []; this.fresh = true; this.p = { x: 0.1 - this.rnd() * 0.2, y: 0.1 }; this.board.invalidate(); }
  private rebuild(): void {
    const n = this.num('depth'); if (n === this.shown) return; const up = n > this.shown && this.shown >= 0; this.shown = n; const c = gasketCentres(TETRA, n), A = this.geo.attributes.aC as THREE.InstancedBufferAttribute, B = this.geo.attributes.aV as THREE.InstancedBufferAttribute, s = 0.5 ** n; (A.array as Float32Array).set(c); for (let i = 0; i < c.length / 3; i++) (B.array as Float32Array).set(TETRA[n ? Math.floor(i / 4 ** (n - 1)) : 0], i * 3);
    A.needsUpdate = B.needsUpdate = true; this.geo.instanceCount = 4 ** n; this.size.value = s; this.grow.value = up ? 2 : 1;
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'depth') this.rebuild(); else if (k === 'corners') this.layout(); else if (k === 'jump') this.wipe(); }
  protected onAction(k: string): void { if (k === 'wipe') this.wipe(); else { this.home = true; this.free = 8; } }
  protected onReset(): void { this.phase = 0.35; this.free = 0; this.home = false; this.rnd = dice(99); this.layout(); this.rebuild(); }
  protected getState(): unknown { return { f: +this.phase.toFixed(3), q: this.q.toArray().map((x) => +x.toFixed(4)), free: this.free > 0 }; }
  protected setState(s: any): void { if (Number.isFinite(s?.f)) this.phase = s.f; if (Array.isArray(s?.q) && s.q.length === 4 && s.q.every(Number.isFinite)) { this.q.fromArray(s.q).normalize(); if (s.free) this.free = 6; } }
  /** Nearest orientation with two level edges. */
  private level(): THREE.Quaternion { const inv = this.q.clone().invert(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(inv); let best = new THREE.Vector3(0, 1, 0), d = -2; for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const v = new THREE.Vector3(...a), e = v.dot(up); if (e > d) { d = e; best = v; } } const now = best.applyQuaternion(this.q); return new THREE.Quaternion().setFromUnitVectors(now, new THREE.Vector3(0, 1, 0)).multiply(this.q); }
  protected tick(dt: number): void {
    if (this.grow.value > 1) this.grow.value = Math.max(1, this.grow.value - dt * 1.1);
    if (this.home) { this.q.slerp(this.level(), Math.min(1, dt * 3)); }
    else if (this.free > 0) this.free = this.num('turn') > 0 ? this.free - dt : 6;
    if (this.free <= 0 && !this.home) { this.phase += dt * 0.11 * this.num('turn'); const i = Math.floor(this.phase), f = this.phase - i, e = THREE.MathUtils.smootherstep(f, 0.22, 1), goal = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (i + e) * (Math.PI / 2)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.42 + this.phase * 0.35)); this.q.slerp(goal, Math.min(1, dt * 4)); }
    else if (this.home) { this.free -= dt; if (this.free <= 0 && this.num('turn') > 0) { this.home = false; } else if (this.free <= 0) this.free = 1; }
    this.due += dt * this.num('rate'); let n = Math.min(900, Math.floor(this.due)); this.due = Math.min(this.due - n, 1); const N = this.num('corners'), r = this.num('jump'), W = this.dots.width, H = this.dots.height, ppm = W / BW, slow = this.num('rate') < 30, dot = slow ? 5 : this.count < 3000 ? 2.4 : 1.6; if (this.count > 400000) n = 0;
    if (n) this.fresh = true; for (; n > 0; n--) { const i = Math.floor(this.rnd() * N), c = this.corners[i], x = this.p.x + (c.x - this.p.x) * r, y = this.p.y + (c.y - this.p.y) * r; if (slow) { this.last.push([this.p.x, this.p.y, x, y]); if (this.last.length > 4) this.last.shift(); this.ctx.audio.blip(this.pegs[i].getWorldPosition(new THREE.Vector3()), { freq: 520 + i * 130, dur: 0.05, gain: 0.05 }); } this.p = { x, y }; if (this.count++ > 12) { this.d.fillStyle = ['#ffcf7a', '#ff8a5c', '#6fd8cf', '#b7c6ff', '#e6a8ff', '#b9e27a'][i]; this.d.globalAlpha = slow ? 1 : 0.75; this.d.fillRect(W / 2 + x * ppm - dot / 2, H / 2 - y * ppm - dot / 2, dot, dot); } }
    if (!slow) this.last = [];
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.body.quaternion.copy(this.q); this.shade.matrix.makeRotationFromQuaternion(this.q); const e = this.shade.matrix.elements; for (const i of [1, 5, 9]) e[i] *= 0.0005; e[12] = TX; e[13] = PLATE; e[14] = 0; this.shade.matrixWorldNeedsUpdate = true;
    for (let i = 0; i < 6; i++) this.pegs[i].position.set(this.corners[i].x, this.corners[i].y, 0.002);
    const N = this.num('corners'), r = this.num('jump'); if (this.fresh || this.last.length) this.board.draw(dt, (g, W, H) => {
      this.fresh = false; const u = W / BW, X = (x: number) => W / 2 + x * u, Y = (y: number) => H / 2 - y * u; g.strokeStyle = 'rgba(255,220,160,.16)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < N; i++) g.lineTo(X(this.corners[i].x), Y(this.corners[i].y)); g.closePath(); g.stroke(); g.drawImage(this.dots, 0, 0);
      this.last.forEach(([a, b, c, d], i) => { g.strokeStyle = `rgba(255,255,255,${0.12 + i * 0.16})`; g.lineWidth = 2; g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(c), Y(d)); g.stroke(); });
      g.font = `700 ${W * 0.026}px "PT Sans Narrow", sans-serif`; g.textBaseline = 'alphabetic'; g.fillStyle = INK.text; g.textAlign = 'left'; g.fillText(`${big(this.count)} ${t(L('точек', 'dots'))}`, W * 0.03, H * 0.965); g.textAlign = 'right'; const dim = similarityDimension(N, 1 - r); g.fillStyle = INK.amber; g.fillText(dim < 2 ? `${t(L('размерность', 'dimension'))} ln ${N} / ln ${(1 / (1 - r)).toFixed(2)} = ${dim.toFixed(3)}` : t(L('копии налезают друг на друга', 'the copies overlap')), W * 0.97, H * 0.965);
    }, info.distance < 9);
    const n = this.num('depth'), up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q.clone().invert()), hull = tetraShadow([up.x, up.y, up.z]); this.info.draw(dt, (g, W, H) => {
      const f = H / 100, cell = (x: number, a: string, b: string, c: string) => { g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = INK.text; g.font = `500 ${24 * f}px "PT Sans Narrow", sans-serif`; g.fillText(a, x, 27 * f); g.fillStyle = c; g.font = `700 ${36 * f}px "PT Sans Narrow", sans-serif`; g.fillText(b, x, 67 * f); };
      cell(W * 0.03, t(L('пирамидок', 'pyramids')), big(4 ** n), INK.text); cell(W * 0.36, t(L('объём', 'volume')), `${big(100 * 0.5 ** n)} %`, INK.teal); cell(W * 0.64, t(L('контур тени', 'outline of shadow')), `${Math.round((hull / Math.max(1e-6, tetraShadow([0, 1, 0]))) * 100)} %`, hull / tetraShadow([0, 1, 0]) > 0.995 ? INK.amber : INK.blue);
    }, info.distance < 6);
  }
  protected onDispose(): void { this.board.dispose(); this.info.dispose(); this.geo.dispose(); }
}
