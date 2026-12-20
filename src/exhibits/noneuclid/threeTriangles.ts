import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import type { FrameInfo } from '../../core/types';
import { chart, radius, segment, triangle, type C } from '../../science/mobius';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';

const KS = [1, 0, -1] as const, XS = [-0.86, 0, 0.86], R = 0.33, NI = 42, NJ = 9, Y = 1.42, UNIT = 0.165;
interface Board { k: 1 | 0 | -1; g: THREE.Group; pts: [C, C, C]; pins: THREE.Group[]; line: Lines; fill: THREE.BufferGeometry; dirty: boolean }

/** The same three pins on a globe, on a drawing board and on a map of the hyperbolic plane. */
export class ThreeTriangles extends Experiment {
  private b: Board[] = []; private screen!: Screen;
  constructor() {
    super({
      id: 'three-triangles', wing: 'noneuclid', title: L('Сколько градусов в треугольнике', 'How many degrees in a triangle'), category: 'exact', size: { w: 2.7, d: 0.9, h: 2.0 }, console: { x: 1.85, z: 0.7, rot: -0.45 }, view: { x: 0, z: 2.25, look: 1.25 }, spot: 0.45,
      card: {
        summary: L('Три булавки и три резинки. На доске сумма углов всегда 180°. На глобусе больше, на гиперболической плоскости меньше, и по этой разнице жители узнали бы форму своего мира, не покидая его.', 'Three pins and three rubber bands. On the board the angles always add up to 180°. On the globe they add up to more, on the hyperbolic plane to less, and from that difference its inhabitants could tell the shape of their world without leaving it.'),
        change: L('Перетаскивайте булавки. Со связкой одинаковые булавки двигаются на всех трёх поверхностях сразу. Глобус вращается.', 'Drag the pins. When linked, the same pins move on all three surfaces at once. The globe turns.'),
        observe: L('Сделайте треугольник крошечным: все три суммы сойдутся к 180°. Сделайте огромным: на глобусе сумма дорастёт почти до 540°, а в гиперболическом круге упадёт почти до нуля.', 'Make the triangle tiny and all three sums approach 180°. Make it huge: on the globe the sum grows to nearly 540°, in the hyperbolic disc it falls almost to zero.'),
        math: L('Теорема Гаусса и Бонне:\nα + β + γ = π + K·S\nK = +1 сфера, 0 плоскость,\n−1 гиперболическая плоскость\nПлощадь S не больше π,\nкогда K = −1', 'Gauss and Bonnet:\nα + β + γ = π + K·S\nK = +1 sphere, 0 plane,\n−1 hyperbolic plane\nThe area S never exceeds π\nwhen K = −1'),
        limits: L('Углы и площади точные. Гиперболическая плоскость показана картой Пуанкаре: углы на ней настоящие, а расстояния к краю сильно сжаты, поэтому прямые выглядят дугами.', 'Angles and areas are exact. The hyperbolic plane is shown on the Poincaré map: its angles are true, but distances are strongly squeezed towards the rim, so straight lines look like arcs.'),
      },
      params: {
        link: { type: 'bool', label: L('Связать', 'Link pins'), default: true },
        size: { type: 'number', label: L('Размер', 'Size'), min: 0.1, max: 1.35, default: 1, digits: 2 },
        right: { type: 'action', label: L('Три прямых', 'Three 90°') },
        spread: { type: 'action', label: L('Огромный', 'Huge') },
      },
    });
  }
  /** Point of a board in its own space, and its normal. */
  private at(k: number, z: C): THREE.Vector3 { if (k > 0) { const q = 1 + z[0] ** 2 + z[1] ** 2; return new THREE.Vector3((2 * z[0]) / q, (2 * z[1]) / q, 2 / q - 1).multiplyScalar(R); } const s = k ? R : 2 * UNIT; return new THREE.Vector3(z[0] * s, z[1] * s, 0); }
  private nor(k: number, p: THREE.Vector3): THREE.Vector3 { return k > 0 ? p.clone().normalize() : new THREE.Vector3(0, 0, 1); }

  protected build(): void {
    const k = this.kit(), V: [number, number, number] = [Math.PI / 2, 0, 0]; k.cabinet(2.56, 0.86, 0.62, [0, 0, 0], { top: 'marbleBlack' }); k.collider('box', [0, 0.45, 0], [2.6, 0.9, 0.66]); k.collider('box', [0, 1.4, -0.05], [2.4, 0.9, 0.5]);
    for (const x of [0, 1]) { const f = k.at(XS[x + 1], Y, -0.04, -0.12); f.cyl(x ? 'enamelBlue' : 'enamelCream', R + 0.002, 0.01, [0, 0, -0.005], { r: V, seg: 120 }); f.lathe('walnutGloss', [[0, -0.05], [R, -0.05], [R + 0.045, -0.03], [R + 0.05, 0.01], [R + 0.03, 0.025], [R + 0.004, 0.015], [R + 0.002, -0.005]], [0, 0, 0], { r: V, seg: 140 }); f.torus('brass', R + 0.012, 0.006, [0, 0, 0.02], { r: V, seg: 140 }); }
    for (const x of XS) { k.lathe('brass', [[0.14, 0.9], [0.14, 0.915], [0.03, 0.95], [0.018, 1.0], [0.018, x < 0 ? 1.05 : 1.12]], [x, 0, -0.06], { seg: 48 }); }
    k.torus('brass', R + 0.03, 0.008, [XS[0], Y, -0.04], { r: [Math.PI / 2, 0, 0], seg: 120 }); screenCase(k, 1.9, 0.34, [0, 0.5, 0.325], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.addKit(k);
    this.screen = new Screen(1.9, 0.34, 2000, 12); this.screen.mesh.position.set(0, 0.5, 0.345); this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    KS.forEach((kk, n) => {
      const g = new THREE.Group(); g.position.set(XS[n], Y, -0.04); if (kk <= 0) g.rotation.x = -0.12; this.root.add(g); const q = this.kit();
      if (kk > 0) { q.sphere('enamelBlue', R, [0, 0, 0], 72); for (let i = 0; i < 9; i++) q.torus('brass', R + 0.0004, 0.0011, [0, 0, 0], { r: [Math.PI / 2, 0, (i / 9) * Math.PI], seg: 120, sides: 5 }); for (let i = -3; i < 4; i++) q.torus('brass', R * Math.cos(i * 0.39) + 0.0004, i ? 0.0011 : 0.002, [0, R * Math.sin(i * 0.39), 0], { seg: 120, sides: 5 }); g.add(q.build('globe')); }
      else {
        const l = new Lines(700, { width: 0.0022, bright: 0.28 }); l.begin().color(kk ? 0x9fc4ff : 0x5a3a20); if (!kk) for (let i = -3; i <= 3; i++) { const c = i * UNIT * 0.6, h = Math.sqrt(R * R - c * c) * 0.985; l.move(c, -h, 0.001).to(c, h, 0.001); l.move(-h, c, 0.001).to(h, c, 0.001); }
        else { for (let i = 1; i < 6; i++) { const r = chart(i * 0.6, -1) * R; l.move(r, 0, 0.001); for (let j = 1; j <= 60; j++) { const a = (j / 60) * Math.PI * 2; l.to(r * Math.cos(a), r * Math.sin(a), 0.001); } } for (let j = 0; j < 12; j++) { const a = (j / 12) * Math.PI * 2; l.move(0, 0, 0.001).to(Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985, 0.001); } } l.end(); g.add(l.mesh);
      }
      const fill = new THREE.BufferGeometry(), ix: number[] = []; for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const a = i * (NJ + 1) + j, d = a + NJ + 1; ix.push(a, d, a + 1, a + 1, d, d + 1); } fill.setIndex(ix); fill.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NI + 1) * (NJ + 1) * 3), 3)); const m = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }); m.colorNode = TSL.vec3(1, 0.42, 0.08).mul(0.6).mul(GLOW); const mesh = new THREE.Mesh(fill, m); mesh.frustumCulled = false; g.add(mesh); this.defer(() => fill.dispose());
      const line = new Lines(260, { width: 0.008, bright: 1.5 }); g.add(line.mesh); const b: Board = { k: kk, g, pts: [[0, 0], [0, 0], [0, 0]], pins: [], line, fill, dirty: true }; this.b.push(b);
      for (let i = 0; i < 3; i++) {
        const c = this.kit(); c.sphere((['enamelRed', 'gold', 'enamelGreen'] as const)[i], 0.019, [0, 0, 0.03], 24); c.rod('steel', [0, 0, 0], [0, 0, 0.03], 0.003, 8); const pin = c.build('pin'); g.add(pin); b.pins.push(pin); const ray = new THREE.Ray(), inv = new THREE.Matrix4(), h = new THREE.Vector3(), o = new THREE.Vector3();
        this.touch({ object: pin, radius: 0.05, cursor: 'grab', hint: L('Передвинуть булавку', 'Move the pin'), reach: 3.2, onDrag: (e) => {
          ray.copy(e.ray).applyMatrix4(inv.copy(g.matrixWorld).invert()); let z: C;
          if (kk > 0) { if (!ray.intersectSphere(new THREE.Sphere(o, R), h)) { ray.closestPointToPoint(o, h); h.setLength(R); } h.divideScalar(R); const d = Math.max(0.03, 1 + h.z); z = [h.x / d, h.y / d]; }
          else { if (Math.abs(ray.direction.z) < 1e-4) return; h.copy(ray.direction).multiplyScalar(-ray.origin.z / ray.direction.z).add(ray.origin); const s = kk ? R : 2 * UNIT, l = Math.hypot(h.x, h.y), f = Math.min(1, (R * 0.98) / l); z = [(h.x * f) / s, (h.y * f) / s]; }
          this.put(b, i, z); } });
      }
    });
    this.turnable(this.b[0].g, R, L('Повернуть глобус', 'Turn the globe'), (a) => { this.b[0].g.rotation.y += a; }); this.preset('right');
  }
  /** Moves a pin; linked pins keep the same distance and direction from the middle. */
  private put(b: Board, i: number, z: C): void {
    b.pts[i] = z; b.dirty = true; if (!this.params.bool('link')) return; const d = radius(Math.hypot(...z), b.k), a = Math.atan2(z[1], z[0]);
    for (const o of this.b) if (o !== b) { const r = chart(Math.min(d, o.k > 0 ? 3 : o.k ? 4.6 : (R * 0.97) / UNIT), o.k); o.pts[i] = [r * Math.cos(a), r * Math.sin(a)]; o.dirty = true; }
  }
  private preset(id: string): void {
    const s = this.num('size'), P: [number, number][] = id === 'right' ? [[Math.PI / 2, Math.PI / 2], [Math.PI / 4, Math.PI], [Math.PI / 4, 0]] : [[1.9, Math.PI / 2], [1.9, (7 / 6) * Math.PI], [1.9, (11 / 6) * Math.PI]];
    for (const b of this.b) { P.forEach(([d, a], i) => { const r = chart(id === 'right' ? d * s : b.k > 0 ? 1.56 : b.k ? 4.4 : d, b.k); b.pts[i] = [r * Math.cos(a), r * Math.sin(a)]; }); b.dirty = true; } this.b[0].g.rotation.y = 0;
  }
  protected onParam(key: string): void { if (key === 'size' && this.b.length) this.preset('right'); }
  protected onAction(key: string): void { this.preset(key === 'spread' ? 'huge' : 'right'); }
  protected onReset(): void { this.preset('right'); }
  protected getState(): unknown { return { p: this.b.map((b) => b.pts.map((z) => z.map((x) => +x.toFixed(4)))) }; }
  protected setState(s: any): void { if (s?.p?.length === 3 && s.p.flat(2).every(Number.isFinite)) s.p.forEach((p: [C, C, C], i: number) => { if (p.length === 3 && (KS[i] >= 0 || p.every((z) => Math.hypot(...z) < 0.99))) { this.b[i].pts = p; this.b[i].dirty = true; } }); }
  private redraw(b: Board): void {
    b.dirty = false; const [A, B, D] = b.pts, up = (z: C, h: number) => { const p = this.at(b.k, z); return p.addScaledVector(this.nor(b.k, p), h); }, g = b.line, put = (i: number, v: THREE.Vector3) => (i ? g.to(v.x, v.y, v.z) : g.move(v.x, v.y, v.z)); g.begin().color(0xffd27a);
    for (const [p, q] of [[A, B], [B, D], [D, A]]) segment(p, q, b.k, 40).forEach((z, i) => put(i, up(z, 0.004))); g.color(0x9ff0e0);
    for (const [p, q, r] of [[A, B, D], [B, D, A], [D, A, B]]) {
      const o = up(p, 0.006), dir = (e: C) => { const s = segment(p, e, b.k, 300); return up(s.find((z) => up(z, 0.006).distanceTo(o) > 0.03) ?? s[300], 0.006).sub(o); }, a = dir(q), e = dir(r), an = a.angleTo(e), v = new THREE.Vector3(); if (an < 0.02 || an > 3.1) continue;
      for (let i = 0; i <= 12; i++) { const f = i / 12; put(i, v.copy(a).normalize().multiplyScalar(Math.sin((1 - f) * an)).addScaledVector(e.clone().normalize(), Math.sin(f * an)).setLength(0.042).add(o)); }
    } g.end();
    const pos = b.fill.attributes.position as THREE.BufferAttribute; const E = (p: C, q: C) => segment(p, q, b.k, NI / 3).slice(0, -1), rim = [...E(A, B), ...E(B, D), ...E(D, A), A], mid = (): C => { if (b.k > 0) { const v = this.at(1, A).add(this.at(1, B)).add(this.at(1, D)).normalize(), d = Math.max(0.02, 1 + v.z); return [v.x / d, v.y / d]; } const e = segment(B, D, b.k, 2)[1]; return segment(A, e, b.k, 3)[2]; }, M = mid();
    rim.forEach((q, i) => segment(M, q, b.k, NJ).forEach((z, j) => { const v = up(z, 0.0022); pos.setXYZ(i * (NJ + 1) + j, v.x, v.y, v.z); })); pos.needsUpdate = true;
    b.pins.forEach((p, i) => { const v = this.at(b.k, b.pts[i]); p.position.copy(v); p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.nor(b.k, v)); });
  }
  protected frame(dt: number, i: FrameInfo): void {
    for (const b of this.b) if (b.dirty) this.redraw(b);
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); this.b.forEach((b, n) => {
        const r = triangle(...b.pts, b.k), x = w * (0.5 + (XS[n] / 1.9) * 0.74), deg = r.angles.map((a) => a * 57.29578), sum = deg[0] + deg[1] + deg[2]; g.textAlign = 'center'; g.fillStyle = INK.text; g.font = `600 ${h * 0.095}px Inter, sans-serif`; g.fillText(t(b.k > 0 ? L('СФЕРА', 'SPHERE') : b.k ? L('ГИПЕРБОЛИЧЕСКАЯ ПЛОСКОСТЬ', 'HYPERBOLIC PLANE') : L('ПЛОСКОСТЬ', 'PLANE')), x, h * 0.13); g.font = `500 ${h * 0.115}px Inter, sans-serif`; g.fillText(deg.map((a) => `${a.toFixed(0)}°`).join(' + '), x, h * 0.3);
        g.fillStyle = b.k > 0 ? '#ff8a6a' : b.k ? '#7ab8ff' : INK.amber; g.font = `700 ${h * 0.34}px Inter, sans-serif`; g.fillText(`${sum.toFixed(1)}°`, x, h * 0.66); g.fillStyle = INK.teal; g.font = `500 ${h * 0.11}px Inter, sans-serif`; g.fillText(b.k ? `${t(L('площадь', 'area'))} ${Math.abs(r.excess).toFixed(2)} = |${(sum - 180).toFixed(1)}°|` : t(L('всегда ровно 180°', 'always exactly 180°')), x, h * 0.88);
      });
    }, i.distance < 6);
  }
}
