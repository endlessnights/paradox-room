import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { orthonormalize4, rotatePlane } from '../../science/math4';
import { View4 } from '../../visual/figure4';
import { ParamSurface } from '../../visual/surface';

const { uniform, vec4, sin, cos, length, mix, varying, uv, vec3, smoothstep } = TSL;
const KINDS = ['torus', 'l21', 'l31', 'l32'] as const, MK = [[1, 1], [2, 1], [3, 1], [3, 2]], C = new THREE.Vector3(0, 2.15, 0);
/** Surfaces that live in the curved 3-sphere, seen through a stereographic lens while the sphere turns. */
export class Clifford extends Experiment {
  private view4 = new View4(); private w = KINDS.map((_, i) => uniform(i ? 0 : 1)); private alpha = uniform(Math.PI / 4); private skin!: ParamSurface; private body = new THREE.Group(); private push = [0, 0]; private cutR = uniform(1.9); private open = uniform(0);
  constructor() {
    super({
      id: 'clifford', wing: 'fourd', title: L('Тор наизнанку', 'The torus inside out'), category: 'exact', size: { w: 3.2, d: 3.2, h: 4 }, console: { x: 1.75, z: 1.75, rot: -0.4 }, view: { x: -0.2, z: 3.35, look: 1.85 }, spot: 1.1,
      card: {
        summary: L('Этот тор жёсткий. Он лежит на гиперсфере и просто поворачивается, ни один его сантиметр не растягивается. Наизнанку выворачивается только его тень.', 'This torus is rigid. It lies on a hypersphere and simply turns, not one centimetre of it is stretched. Only its shadow turns inside out.'),
        change: L('Вращайте в плоскостях XW и ZW, сдвигайте «глаз» к полюсу, меняйте толщину тора или выберите поверхность Лоусона.', 'Turn it in the planes XW and ZW, move the “eye” towards the pole, change the thickness of the torus or choose a Lawson surface.'),
        observe: L('Через четверть оборота медная сторона становится внутренней, а патина наружной. Дырка и тело тора меняются местами: на гиперсфере они совершенно одинаковы.', 'After a quarter turn the copper side is inside and the green one outside. The hole and the body of the torus trade places: on the hypersphere they are exactly alike.'),
        math: L('Тор Клиффорда в S³ ⊂ R⁴:\n(cos α·e^iu, sin α·e^iv),  α = 45°\nКривизна K = 0: он плоский, как лист\nПоверхности Лоусона τ(m, k):\n(cos mx·cos y, sin mx·cos y,\n cos kx·sin y, sin kx·sin y)\nПроекция: p = xyz·√(D²−1) / (D − w)', 'Clifford torus in S³ ⊂ R⁴:\n(cos α·e^iu, sin α·e^iv),  α = 45°\nCurvature K = 0: flat as a sheet of paper\nLawson surfaces τ(m, k):\n(cos mx·cos y, sin mx·cos y,\n cos kx·sin y, sin kx·sin y)\nProjection: p = xyz·√(D²−1) / (D − w)'),
        limits: L('Всё, что проекция уносит дальше двух метров, обрезано. τ(2, 1) это бутылка Клейна: пересечения у неё есть и на гиперсфере.', 'Whatever the projection throws farther than two metres is cut off. τ(2, 1) is a Klein bottle that crosses itself on the hypersphere too.'),
      },
      params: {
        kind: { type: 'enum', label: L('Поверхность', 'Surface'), default: 'torus', options: [{ value: 'torus', label: L('Клиффорд', 'Clifford') }, { value: 'l21', label: L('Клейн τ(2,1)', 'Klein τ(2,1)') }, { value: 'l31', label: 'τ(3, 1)' as never }, { value: 'l32', label: 'τ(3, 2)' as never }].map((o) => ({ value: o.value, label: typeof o.label === 'string' ? L(o.label, o.label) : o.label })) },
        xw: { type: 'number', label: L('Вращение XW', 'Turn XW'), min: -1.5, max: 1.5, default: 0.35, digits: 2 },
        zw: { type: 'number', label: L('Вращение ZW', 'Turn ZW'), min: -1.5, max: 1.5, default: 0, digits: 2 },
        eye: { type: 'number', label: L('Глаз D', 'Eye D'), min: 1.06, max: 5, default: 1.3, log: true, digits: 2 },
        alpha: { type: 'number', label: L('Толщина α', 'Thickness α'), min: 5, max: 85, default: 45, unit: '°', digits: 0 },
        window: { type: 'number', label: L('Вырез', 'Opening'), min: 0, max: 0.6, default: 0, digits: 2 },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
        align: { type: 'action', label: L('Выпрямить', 'Align') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.plinth(1.0, 0.22, [0, 0, 0], { body: 'marbleGreen', top: 'marbleBlack' }); k.torus('brass', 0.86, 0.016, [0, 0.235, 0], { seg: 96 }); k.torus('brass', 0.5, 0.01, [0, 0.23, 0], { seg: 80 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, r = i % 6 ? 0.8 : 0.76; k.rod('brass', [Math.cos(a) * r, 0.226, Math.sin(a) * r], [Math.cos(a) * 0.84, 0.226, Math.sin(a) * 0.84], 0.0025, 5); }
    for (let i = 0; i < 4; i++) { const a = ((i + 0.5) / 4) * Math.PI * 2, s = k.at(0, 0, 0, 0, -a, 0); s.lathe('brassDark', [[0.06, 0.22], [0.06, 0.24], [0.035, 0.26], [0.03, 0.3]], [0.66, 0, 0], { seg: 24 }); s.lathe('enamelBlack', [[0, 0.29], [0.04, 0.29], [0.055, 0.32], [0.055, 0.38], [0.045, 0.4]], [0.66, 0, 0], { seg: 24 }); s.lathe(this.ctx.lib.glow(0xffd9a0, 2.2), [[0.043, 0.395], [0.03, 0.407], [0, 0.41]], [0.66, 0, 0], { seg: 20 }); } this.addKit(k);
    const V = this.view4, TAU = Math.PI * 2; V.scale.value = 0.82; V.limit.value = 99;
    const p4 = (u: N, v: N): N => { const x = u.mul(Math.PI).toVar(), y = v.mul(TAU).toVar(), X = u.mul(TAU); let p: N = vec4(cos(X).mul(cos(this.alpha)), sin(X).mul(cos(this.alpha)), cos(y).mul(sin(this.alpha)), sin(y).mul(sin(this.alpha))).mul(this.w[0]); for (let i = 1; i < 4; i++) { const [m, k2] = MK[i]; p = p.add(vec4(cos(x.mul(m)).mul(cos(y)), sin(x.mul(m)).mul(cos(y)), cos(x.mul(k2)).mul(sin(y)), sin(x.mul(k2)).mul(sin(y))).mul(this.w[i])); } return p; };
    const fn = (u: N, v: N): N => { const q = V.project(p4(u, v)); return q.xyz.mul(V.scale).xzy; }, w4 = varying(V.project(p4(uv().x, uv().y)).w);
    this.skin = new ParamSurface({ nu: 260, nv: 200, fn, front: 0xb8581c, back: 0x0d6a5e, metal: 0.82, rough: 0.24, clearcoat: 0.5, iridescence: 0.35, grid: [36, 36], gridColor: 0x140b05, cut: (u, v, p) => length(p).greaterThan(this.cutR).or(u.greaterThan(this.open.oneMinus())), paint: (_u, _v, base) => base.mul(mix(vec3(0.55, 0.6, 0.85), vec3(1.15, 1.05, 0.95), smoothstep(-1, 1, w4))) });
    this.body.position.copy(C); this.root.add(this.body); this.add(this.skin.mesh, this.body); this.glow(0xffb070, 3, 5, [0, 0.8, 0.9]); this.glow(0x6fb0ff, 2, 5, [0, 3.9, -0.7]);
    const g = new THREE.Object3D(); g.position.copy(C); this.root.add(g); this.touch({ object: g, radius: 1.0, cursor: 'grab', hint: L('Толкнуть в 4D', 'Push in 4D'), reach: 4.6, onDrag: (i) => { rotatePlane(this.view4.matrix, 0, 3, i.dx * 0.006); rotatePlane(this.view4.matrix, 2, 3, i.dy * 0.006); this.push = [i.dx * 0.12, i.dy * 0.12]; }, onWheel: (s) => { this.body.rotation.y += s * 0.15; } }); this.start();
  }
  private start(): void { const m = this.view4.matrix; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; rotatePlane(m, 0, 3, 0.25); this.push = [0, 0]; }
  protected onAction(): void { this.start(); }
  protected onReset(): void { this.start(); this.body.rotation.y = 0; }
  protected getState(): unknown { return { m: [...this.view4.matrix] }; }
  protected setState(s: any): void { if (s?.m?.length === 16) this.view4.matrix.set(s.m); }
  protected tick(dt: number): void { const m = this.view4.matrix; rotatePlane(m, 0, 3, this.num('xw') * dt); rotatePlane(m, 2, 3, this.num('zw') * dt); this.push = this.push.map((p) => p * Math.exp(-dt * 1.2)); rotatePlane(m, 0, 3, this.push[0] * dt); rotatePlane(m, 2, 3, this.push[1] * dt); orthonormalize4(m); this.body.rotation.y += dt * 0.05; }
  protected frame(dt: number, _i: FrameInfo): void {
    const e = 1 - Math.exp(-dt * 3), n = KINDS.indexOf(this.params.str('kind') as never); this.w.forEach((u, i) => { u.value += ((i === n ? 1 : 0) - u.value) * e; if (Math.abs(u.value - (i === n ? 1 : 0)) < 1e-3) u.value = i === n ? 1 : 0; }); this.alpha.value += ((this.num('alpha') * Math.PI) / 180 - this.alpha.value) * e; this.view4.eye.value += (this.num('eye') - this.view4.eye.value) * e; this.open.value += (this.num('window') - this.open.value) * e; this.skin.gridMix.value += ((this.params.bool('grid') ? 0.8 : 0) - this.skin.gridMix.value) * e; this.view4.sync();
  }
  protected onDispose(): void { this.skin.dispose(); }
}
