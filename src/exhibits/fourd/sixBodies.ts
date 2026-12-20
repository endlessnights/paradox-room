import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, L10n } from '../../core/types';
import { dist4, orthonormalize4, rotatePlane, type V4 } from '../../science/math4';
import { polytope, polytopeFigure, type Figure4, type PolytopeName } from '../../science/polytopes';
import { Edges4, Faces4, Verts4, View4 } from '../../visual/figure4';

const LIST: { id: PolytopeName; name: L10n; sym: string; like: L10n; t: number; v: number; hue: [number, number, number] }[] = [
  { id: '5', name: L('5-ячейник', '5-cell'), sym: '{3, 3, 3}', like: L('родня тетраэдра', 'kin to the tetrahedron'), t: 0.0125, v: 0.024, hue: [0xff9a3c, 0xf0d2a0, 0x8a3c14] },
  { id: '8', name: L('Тессеракт', 'Tesseract'), sym: '{4, 3, 3}', like: L('родня куба', 'kin to the cube'), t: 0.0105, v: 0.02, hue: [0xffc060, 0xe8d8b0, 0x3c6cc8] },
  { id: '16', name: L('16-ячейник', '16-cell'), sym: '{3, 3, 4}', like: L('родня октаэдра', 'kin to the octahedron'), t: 0.0105, v: 0.02, hue: [0x58d8c0, 0xc8e4d4, 0x145a70] },
  { id: '24', name: L('24-ячейник', '24-cell'), sym: '{3, 4, 3}', like: L('родни в 3D нет', 'no kin in 3D'), t: 0.0072, v: 0.0145, hue: [0xff6a50, 0xf0c0a8, 0x7a2050] },
  { id: '120', name: L('120-ячейник', '120-cell'), sym: '{5, 3, 3}', like: L('родня додекаэдра', 'kin to the dodecahedron'), t: 0.0032, v: 0, hue: [0xffd070, 0xd8d0b8, 0x2a58b0] },
  { id: '600', name: L('600-ячейник', '600-cell'), sym: '{3, 3, 5}', like: L('родня икосаэдра', 'kin to the icosahedron'), t: 0.0038, v: 0, hue: [0x9ad0ff, 0xc8d8f0, 0x4a3aa8] },
];
const DX = 0.86, R = 0.3, Y = 1.48;

/** The dual body: its vertices sit in the middle of the cells. */
function inner(id: PolytopeName): Figure4 {
  const p = polytope(id), points = p.cells.map((c) => { const m: V4 = [0, 0, 0, 0]; for (const i of c) for (let k = 0; k < 4; k++) m[k] += p.vertices[i][k] / c.length; return m; });
  let d = Infinity; for (let i = 1; i < points.length; i++) d = Math.min(d, dist4(points[0], points[i]));
  const edges: [number, number][] = []; for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) if (dist4(points[i], points[j]) < d * 1.001) edges.push([j, i]);
  return { points, edges, spherical: false, showVertices: false };
}

/** All regular bodies of four-dimensional space, side by side. */
export class SixBodies extends Experiment {
  private v = LIST.map(() => new View4());
  private dv = LIST.map(() => new View4());
  private films: Faces4[] = []; private duals: Edges4[] = [];
  private push = LIST.map(() => [0, 0]); private held = -1;

  constructor() {
    super({
      id: 'six-bodies', wing: 'fourd', title: L('Шесть совершенных тел', 'The six perfect bodies'), category: 'exact', size: { w: 5.6, d: 1.1, h: 2.4 }, console: { x: 3.2, z: 1.0, rot: -0.5 }, view: { x: 0.35, z: 3.6, look: 1.3 }, spot: 0.5,
      card: {
        summary: L('У нас пять правильных многогранников, в четырёх измерениях их шесть, а во всех следующих всего по три. 24-ячейник не похож ни на что известное в трёх измерениях.', 'We have five regular solids, in four dimensions there are six, and in every higher dimension only three. The 24-cell resembles nothing known in three dimensions.'),
        change: L('Возьмите любое тело мышью и крутите: вбок через XW, вверх через YW. Выберите вид вращения, проекцию, покажите двойника внутри.', 'Grab any body and turn it: sideways through XW, up through YW. Choose the kind of rotation, the projection, or show the dual inside.'),
        observe: L('При изоклинном вращении все точки тела движутся по одинаковым кругам, такого в нашем пространстве не бывает. Вершины двойника сидят в серединах ячеек: 120 и 600, 8 и 16 меняются ролями, 5 и 24 двойственны сами себе.', 'In an isoclinic rotation all points of the body travel along equal circles, which cannot happen in our space. The vertices of the dual sit in the middle of the cells: 120 and 600, 8 and 16 trade places, 5 and 24 are their own duals.'),
        math: L('Вершины, рёбра, грани, ячейки:\n5: 5, 10, 10, 5      8: 16, 32, 24, 8\n16: 8, 24, 32, 16    24: 24, 96, 96, 24\n120: 600, 1200, 720, 120\n600: 120, 720, 1200, 600\nВсегда В − Р + Г − Я = 0\nИзоклинное: равные углы в XW и YZ', 'Vertices, edges, faces, cells:\n5: 5, 10, 10, 5      8: 16, 32, 24, 8\n16: 8, 24, 32, 16    24: 24, 96, 96, 24\n120: 600, 1200, 720, 120\n600: 120, 720, 1200, 600\nAlways V − E + F − C = 0\nIsoclinic: equal angles in XW and YZ'),
        limits: L('Все тела вписаны в одинаковую гиперсферу, толщина рёбер подобрана для красоты. Видите вы тени, а не сами тела.', 'All bodies are inscribed in the same hypersphere, edge thickness is chosen for beauty. What you see are shadows, not the bodies themselves.'),
      },
      params: {
        motion: { type: 'enum', label: L('Вращение', 'Rotation'), default: 'iso', options: [{ value: 'simple', label: L('простое', 'simple') }, { value: 'double', label: L('двойное', 'double') }, { value: 'iso', label: L('изоклинное', 'isoclinic') }] },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 2, default: 0.5, digits: 2 },
        eye: { type: 'number', label: L('Глаз D', 'Eye D'), min: 1.25, max: 5, default: 1.9, log: true, digits: 2 },
        ortho: { type: 'bool', label: L('Паралл. вид', 'Parallel view'), default: false },
        dual: { type: 'bool', label: L('Двойник', 'Dual inside'), default: false },
        films: { type: 'number', label: L('Грани', 'Faces'), min: 0, max: 1, default: 0.35, digits: 2 },
        align: { type: 'action', label: L('Выпрямить', 'Align') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.cabinet(5.4, 0.86, 0.72, [0, 0, 0], { top: 'marbleBlack' });
    LIST.forEach((b, i) => {
      const x = (i - 2.5) * DX, p = polytope(b.id), F = polytopeFigure(b.id), small = F.edges.length < 100;
      k.lathe('brass', [[0.19, 0.86], [0.19, 0.878], [0.12, 0.9], [0.04, 0.94], [0.022, 1.0], [0.022, 1.05], [0.06, 1.09], [0.11, 1.115], [0.114, 1.125], [0.104, 1.125]], [x, 0, 0], { seg: 52 }); k.torus('brass', R * 1.13, 0.0065, [x, Y, 0], { r: [Math.PI / 2, 0, 0], seg: 96 }); k.cyl('brass', 0.012, 0.03, [x, Y - R * 1.13, 0], { seg: 18 });
      k.box('brassDark', 0.6, 0.2, 0.012, [x, 0.62, 0.372], { bevel: 0.004 }); k.label(b.name, [x, 0.678, 0.3795], 0.042, { font: 'serif' } as never); k.label(b.sym, [x, 0.628, 0.3795], 0.026, { font: 'serif', italic: true } as never);
      k.label(`${p.vertices.length} · ${p.edges.length} · ${p.faces.length} · ${p.cells.length}`, [x, 0.59, 0.3795], 0.024, {}); k.label(b.like, [x, 0.554, 0.3795], 0.02, { italic: true } as never); for (const s of [-1, 1]) k.screw([x + s * 0.28, 0.7, 0.379], [Math.PI / 2, 0, 0], 0.005);
      const V = this.v[i], g = new THREE.Group(); g.position.set(x, Y, 0); this.root.add(g); V.limit.value = 99; V.near.value.set(b.hue[0]); V.mid.value.set(b.hue[1]); V.far.value.set(b.hue[2]);
      const E = new Edges4(V, F.edges.length, { segments: 1, sides: F.edges.length > 400 ? 5 : 8, metal: 0.5, rough: 0.25, emissive: 0.75 }); E.thickness.value = b.t; E.show(F); this.add(E.mesh, g);
      if (b.v) { const S = new Verts4(V, F.points.length, 12); S.size.value = b.v; S.show(F); this.add(S.mesh, g); }
      const M = new Faces4(V); M.show(small ? p : null); this.films.push(M); if (small) this.add(M.mesh, g);
      const D = this.dv[i], I = inner(b.id), Q = new Edges4(D, I.edges.length, { segments: 1, sides: 5, metal: 0.2, rough: 0.3, emissive: 1 }); D.limit.value = 99; D.near.value.set(0x60e0d0); D.mid.value.set(0x48b0a8); D.far.value.set(0x205880); Q.thickness.value = b.t * 0.75; Q.show(I); Q.mesh.visible = false; this.duals.push(Q); this.add(Q.mesh, g);
      const h = new THREE.Object3D(); h.position.set(x, Y, 0); this.root.add(h);
      this.touch({ object: h, radius: 0.33, cursor: 'grab', hint: b.name, reach: 4, onPress: () => { this.held = i; }, onDrag: (q) => { this.push[i] = [q.dx * 0.3, -q.dy * 0.3]; rotatePlane(V.matrix, 0, 3, q.dx * 0.007); rotatePlane(V.matrix, 1, 3, -q.dy * 0.007); }, onRelease: () => { this.held = -1; }, onWheel: (s) => { rotatePlane(V.matrix, 0, 2, s * 0.15); } });
    });
    this.addKit(k); for (const x of [-1.5, 1.5]) this.glow(0xbfd4ff, 1.1, 3, [x, 1.9, 0.6]); this.straight(true);
  }
  private straight(tilt = false): void { for (const V of this.v) { const m = V.matrix; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; rotatePlane(m, 0, 2, 0.42); rotatePlane(m, 1, 2, 0.3); if (tilt) rotatePlane(m, 0, 3, 0.2); } this.push = LIST.map(() => [0, 0]); }
  protected onAction(): void { this.straight(); }
  protected onReset(): void { this.straight(true); }
  protected getState(): unknown { return { m: this.v.map((V) => [...V.matrix].map((x) => +x.toFixed(6))) }; }
  protected setState(s: any): void { if (s?.m?.length === 6) s.m.forEach((m: number[], i: number) => this.v[i].matrix.set(m)); }
  protected tick(dt: number): void {
    const kind = this.params.str('motion'), a = this.num('speed') * dt * 0.8;
    this.v.forEach((V, i) => { const m = V.matrix, p = this.push[i]; if (this.held !== i) { rotatePlane(m, 0, 3, a + p[0] * dt); rotatePlane(m, 1, 3, p[1] * dt); if (kind !== 'simple') rotatePlane(m, 1, 2, kind === 'iso' ? a : a * 0.382); } p[0] *= Math.exp(-dt * 1.2); p[1] *= Math.exp(-dt * 1.2); orthonormalize4(m); });
  }
  protected frame(dt: number, info: FrameInfo): void {
    const e = Math.min(1, dt * 5), dual = this.params.bool('dual') && info.distance < 12;
    this.v.forEach((V, i) => {
      V.eye.value += (this.num('eye') - V.eye.value) * e; V.ortho.value += ((this.params.bool('ortho') ? 1 : 0) - V.ortho.value) * e;
      const D = V.eye.value; V.scale.value = R * 1.04; V.sync();
      const q = this.dv[i]; q.matrix.set(V.matrix); q.eye.value = D; q.ortho.value = V.ortho.value; q.scale.value = V.scale.value; q.sync(); this.duals[i].mesh.visible = dual; this.films[i].opacity.value = this.num('films') * 0.5;
    });
  }
}
