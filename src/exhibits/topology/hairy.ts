import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { comb, crowns, hairField, icoSphere, relax, setDir, torusMesh, type Crown, type HairField } from '../../science/hair';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { GLOW } from '../../rendering/adapt';

const { attribute, uniform, vec3, float, mix, positionLocal, normalize, cross, varying, transformNormalToView, sin, smoothstep, hash, instanceIndex } = TSL;
const R = 0.46, Y = 1.42;

/** A furry sphere nobody can comb flat, and a furry doughnut anybody can. */
export class HairyBall extends Experiment {
  private f!: HairField; private fur!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshPhysicalNodeMaterial>; private dir!: THREE.InstancedBufferAttribute; private body = new THREE.Group(); private skin!: THREE.Mesh; private marks: THREE.Mesh[] = []; private plus!: THREE.Material; private minus!: THREE.Material;
  private lenU = uniform(0.14); private wind = uniform(0); private clock = uniform(0); private found: Crown[] = []; private screen!: Screen; private last: THREE.Vector3 | null = null; private brush!: THREE.Group; private tired = 0; private wait = 0; private spin = 0; private kind = 'ball';
  constructor() {
    super({
      id: 'hairy-ball', wing: 'topology', title: L('Волосатый шар', 'The hairy ball'), category: 'exact', size: { w: 1.4, d: 1.3, h: 2 }, console: { x: 1.1, z: 1.0, rot: -0.4 }, view: { x: -0.1, z: 2.05, look: 1.3 }, spot: 1,
      card: {
        summary: L('Шар, покрытый шерстью, нельзя причесать без макушек. Каждый может проверить: вот щётка. А лохматый бублик причёсывается идеально.', 'A ball covered with fur cannot be combed without a crown. Anyone may check: here is the brush. A furry doughnut, however, can be combed perfectly.'),
        change: L('Проводите по шерсти, как щёткой. Выберите шар или бублик, дайте шерсти улечься, растрепите её.', 'Stroke the fur as with a brush. Choose ball or doughnut, let the fur settle, or ruffle it.'),
        observe: L('Счётчик находит завихрения: у золотых индекс +1, у синих −1. Их число меняется, сумма для шара всегда 2, для бублика 0. Поэтому на Земле в любую минуту есть место, где ветер не дует вдоль поверхности.', 'The counter finds the whorls: golden ones have index +1, blue ones −1. Their number changes, but the sum is always 2 for the ball and 0 for the doughnut. That is why at any moment there is a place on Earth without horizontal wind.'),
        math: L('Теорема Пуанкаре и Хопфа:\nΣ индексов нулей поля = χ\nСфера: χ = 2,  тор: χ = 0\nИндекс: сколько оборотов делает волосок\nпри обходе вокруг точки.', 'Poincaré-Hopf theorem:\nΣ indices of the zeros of the field = χ\nSphere: χ = 2,  torus: χ = 0\nIndex: how many turns a hair makes\nwhen you walk round the point.'),
        limits: L('Направление задано в тысячах точек, индекс считается по треугольникам между ними и всегда целый. Теорема верна для непрерывного поля; настоящую шерсть можно обмануть пробором.', 'The direction is given at thousands of points, the index is counted on the triangles between them and is always whole. The theorem holds for a continuous field; real fur can cheat with a parting.'),
      },
      params: {
        body: { type: 'enum', label: L('Тело', 'Body'), default: 'ball', options: [{ value: 'ball', label: L('шар', 'ball') }, { value: 'torus', label: L('бублик', 'doughnut') }] },
        length: { type: 'number', label: L('Длина шерсти', 'Hair length'), min: 0.04, max: 0.2, default: 0.14, unit: L('м', 'm'), digits: 2 },
        brush: { type: 'number', label: L('Щётка', 'Brush size'), min: 0.06, max: 0.3, default: 0.17, unit: L('м', 'm'), digits: 2 },
        settle: { type: 'number', label: L('Укладка', 'Settling'), min: 0, max: 1, default: 0.25, digits: 2 },
        wind: { type: 'number', label: L('Ветерок', 'Breeze'), min: 0, max: 1, default: 0.35, digits: 2 },
        marks: { type: 'bool', label: L('Макушки', 'Show crowns'), default: true },
        ruffle: { type: 'action', label: L('Растрепать', 'Ruffle') },
        flat: { type: 'action', label: L('Причесать', 'Comb flat') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.plinth(0.5, 0.66, [0, 0, 0], { body: 'marbleWhite', top: 'walnutGloss' }); k.lathe('brass', [[0.2, 0.66], [0.2, 0.675], [0.09, 0.69], [0.03, 0.73], [0.022, 0.86], [0.03, 0.97], [0, 0.98]], [0, 0, 0], { seg: 44 });
    screenCase(k, 0.34, 0.17, [0, 0.47, 0.515], [-0.16, 0, 0], { mat: 'brassDark', depth: 0.05 }); this.addKit(k); this.screen = new Screen(0.34, 0.17, 1600, 10); this.screen.mesh.position.set(0, 0.47, 0.516); this.screen.mesh.rotation.x = -0.16; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.body.position.set(0, Y, 0); this.body.rotation.x = 0.35; this.root.add(this.body); this.plus = this.ctx.lib.glow(0xffa030, 2.4); this.minus = this.ctx.lib.glow(0x3a8cff, 2.4); for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0045, 8, 40), this.plus); m.visible = false; this.marks.push(m); this.body.add(m); }
    const b = this.kit(); b.box('walnutGloss', 0.05, 0.026, 0.12, [0, 0.085, 0], { bevel: 0.01 }); b.box('walnutGloss', 0.026, 0.022, 0.13, [0, 0.09, 0.115], { bevel: 0.009 }); for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) b.cyl('ivory', 0.0016, 0.034, [-0.0165 + i * 0.011, 0.056, -0.048 + j * 0.012], { seg: 5 }); this.brush = b.build('brush'); this.brush.visible = false; this.root.add(this.brush);
    const hit = new THREE.Object3D(); hit.position.set(0, Y, 0); this.root.add(hit); this.touch({ object: hit, radius: 0.62, cursor: 'grab', hint: L('Причёсывать', 'Comb'), reach: 3, onPress: (i) => { this.last = this.pick(i.ray); }, onDrag: (i) => this.stroke(i.ray, i.dx), onRelease: () => { this.last = null; this.brush.visible = false; } }); this.grow();
  }
  private grow(): void {
    this.kind = this.params.str('body'); if (this.fur) { this.fur.geometry.dispose(); (this.fur.material as THREE.Material).dispose(); this.fur.removeFromParent(); this.skin.geometry.dispose(); this.skin.removeFromParent(); }
    const q = this.ctx.quality.simScale, ball = this.kind === 'ball', g = ball ? icoSphere(Math.round(22 * Math.sqrt(q))) : torusMesh(Math.round(84 * Math.sqrt(q)), Math.round(44 * Math.sqrt(q)), 0.4, 0.17), p = ball ? g.p.map((x) => x.map((v) => v * R)) : g.p, n = ball ? g.p : (g as any).n; this.f = hairField(p, n, g.tri, ball ? (x) => [-x[2] + 0.1, 0.25, x[0]] : (x) => [-x[2], 0.1, x[0]]);
    const N = p.length, copies = 7, G = new THREE.InstancedBufferGeometry(), seg = 4, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= seg; i++) { const w = 1 - (i / seg) ** 1.6; pos.push(-w, i / seg, 0, w, i / seg, 0); if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } } G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); G.setIndex(idx);
    const A = new Float32Array(N * copies * 3), B = new Float32Array(N * copies * 3); this.dir = new THREE.InstancedBufferAttribute(new Float32Array(N * copies * 3), 3).setUsage(THREE.DynamicDrawUsage); const s = ball ? (R * 1.15) / Math.sqrt(N / 12.6) : 0.028; for (let i = 0; i < N; i++) for (let c = 0; c < copies; c++) { const o = (i * copies + c) * 3, nn = n[i], j = [0, 1, 2].map(() => (Math.random() - 0.5) * s * 1.9), d = j[0] * nn[0] + j[1] * nn[1] + j[2] * nn[2]; let v = [0, 1, 2].map((a) => p[i][a] + j[a] - d * nn[a]); if (ball) { const l = Math.hypot(...v); v = v.map((x) => (x / l) * R); } A.set(v, o); B.set(nn, o); }
    G.setAttribute('hP', new THREE.InstancedBufferAttribute(A, 3)); G.setAttribute('hN', new THREE.InstancedBufferAttribute(B, 3)); G.setAttribute('hD', this.dir); G.instanceCount = N * copies;
    const P = attribute('hP', 'vec3'), Nn = normalize(attribute('hN', 'vec3')), D = attribute('hD', 'vec3'), h = positionLocal.y, rnd = hash(instanceIndex), rnd2 = hash(instanceIndex.add(7919)), side = normalize(cross(Nn, D).add(vec3(1e-5, 0, 0))), l = this.lenU.mul(rnd.mul(0.45).add(0.75)), lay = h.pow(0.75), sway = sin(this.clock.mul(1.7).add(P.x.mul(7)).add(P.z.mul(5)).add(rnd2.mul(1.2))).mul(this.wind).mul(0.16).mul(h.mul(h)), DD = normalize(D.add(side.mul(rnd2.sub(0.5).mul(0.35))));
    const tip = P.add(Nn.mul(l.mul(h.mul(0.62).sub(h.mul(h).mul(0.34)).add(0.004)))).add(DD.mul(l).mul(lay.mul(h).mul(0.92))).add(side.mul(sway.mul(l))).add(side.mul(positionLocal.x.mul(0.0027))), T: N = normalize(mix(Nn, DD, h.mul(0.75).add(0.2)));
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5 }); m.positionNode = tip; m.normalNode = normalize(varying(transformNormalToView(normalize(Nn.mul(0.9).add(cross(side, T).mul(0.35)))))); const tone = varying(rnd2), hh = varying(h); m.colorNode = mix(vec3(0.1, 0.035, 0.012), mix(vec3(0.55, 0.22, 0.06), vec3(0.8, 0.42, 0.14), tone), smoothstep(0.05, 0.95, hh)); m.aoNode = hh.mul(0.75).add(0.25); m.sheen = 0.5; m.sheenColor = new THREE.Color(0xffc890); m.sheenRoughness = 0.4; void float; void GLOW;
    this.fur = new THREE.Mesh(G, m); this.fur.frustumCulled = false; this.fur.receiveShadow = true; this.fur.castShadow = true; this.fur.name = 'fur'; this.add(this.fur, this.body); const sk = new THREE.MeshStandardNodeMaterial({ color: 0x1d0c05, roughness: 0.9 }); this.skin = new THREE.Mesh(ball ? new THREE.SphereGeometry(R * 0.995, 48, 32) : new THREE.TorusGeometry(0.4, 0.169, 24, 72).rotateX(Math.PI / 2), sk); this.skin.castShadow = true; this.add(this.skin, this.body); this.body.traverse((o) => o.layers.set(1));
    if (ball) this.onAction('flat'); this.upload(); this.count();
  }
  private upload(): void { const D = this.dir.array as Float32Array, d = this.f.d, c = D.length / d.length; for (let i = 0, o = 0; i < d.length; i += 3) for (let k = 0; k < c; k++, o += 3) { D[o] = d[i]; D[o + 1] = d[i + 1]; D[o + 2] = d[i + 2]; } this.dir.needsUpdate = true; }
  private count(): void {
    this.found = crowns(this.f); const on = this.params.bool('marks'), v = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1); this.marks.forEach((m, i) => { const c = this.found[i]; m.visible = on && !!c; if (!c) return; const a = this.f.tri[c.tri * 3] * 3; v.set(this.f.n[a], this.f.n[a + 1], this.f.n[a + 2]); m.position.set(c.x, c.y, c.z).addScaledVector(v, this.num('length') * 0.62); m.quaternion.setFromUnitVectors(z, v); m.material = c.index > 0 ? this.plus : this.minus; });
  }
  private pick(ray: THREE.Ray): THREE.Vector3 | null {
    const r = ray.clone().applyMatrix4(this.body.matrixWorld.clone().invert()); if (this.kind === 'ball') return r.intersectSphere(new THREE.Sphere(new THREE.Vector3(), R + 0.03), new THREE.Vector3());
    const q = new THREE.Vector3(); let s = r.origin.length() - 0.65; for (let i = 0; i < 70; i++) { r.at(s, q); const d = Math.hypot(Math.hypot(q.x, q.z) - 0.4, q.y) - 0.2; if (d < 0.002) return q; s += d; if (s > 6) break; } return null;
  }
  private stroke(ray: THREE.Ray, dx: number): void {
    const h = this.pick(ray); this.brush.visible = !!h && !!this.last; if (!h || !this.last) { if (!this.last) this.body.rotation.y += dx * 0.008; return; } const d = h.clone().sub(this.last), l = d.length(); const w = this.body.localToWorld(h.clone()), nn = this.kind === 'ball' ? h.clone().normalize() : new THREE.Vector3(h.x - (h.x / Math.hypot(h.x, h.z)) * 0.4, h.y, h.z - (h.z / Math.hypot(h.x, h.z)) * 0.4).normalize();
    this.brush.position.copy(this.root.worldToLocal(w)); const up = nn.clone().applyQuaternion(this.body.quaternion); if (l > 0.004) { d.divideScalar(l); comb(this.f, h.toArray(), d.toArray(), this.num('brush'), Math.min(0.75, l * 9)); this.tired = 1; this.last.copy(h); const f = d.clone().applyQuaternion(this.body.quaternion), x = f.clone().cross(up).normalize(), z = x.clone().cross(up).normalize(); this.brush.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.copy(x).cross(z).length() ? z.clone().negate() : z, up, x.negate())); this.wait = Math.min(this.wait, 0.02); }
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'body') this.grow(); if (key === 'marks') this.count(); }
  protected onAction(k: string): void {
    const f = this.f, N = f.d.length / 3; if (k === 'ruffle') { for (let i = 0; i < N; i++) { const a = i * 3, x = f.p[a] * 7, y = f.p[a + 1] * 7, z = f.p[a + 2] * 7, s = this.time * 3.1 + 1.7; setDir(f, i, [Math.sin(y * 1.3 + s) + Math.cos(z * 1.7 - s), Math.sin(z * 1.1 + s * 1.3) + Math.cos(x * 1.9 + s), Math.sin(x * 1.5 - s * 0.7) + Math.cos(y * 1.6 + s)]); } this.tired = 1; }
    if (k === 'flat') { const c = this.kind === 'ball'; for (let i = 0; i < N; i++) { const a = i * 3; setDir(f, i, c ? [-f.p[a + 2], 0.32 * R, f.p[a]] : [-f.p[a + 2], 0, f.p[a]]); } this.tired = 0.2; } this.upload(); this.count();
  }
  protected onReset(): void { this.onAction('flat'); this.body.rotation.y = 0; }
  protected onDispose(): void { this.marks.forEach((m) => m.geometry.dispose()); }
  protected tick(dt: number): void { this.clock.value += dt; this.wait -= dt; if (this.tired > 0.01 && this.wait <= 0) { this.wait = 0.04; const s = this.num('settle'); if (s > 0) { relax(this.f, s * 0.6); this.tired *= 1 - s * 0.02; } this.upload(); this.count(); } if (!this.last) { this.spin = 0.08; this.body.rotation.y += dt * this.spin; } }
  protected frame(dt: number, info: FrameInfo): void { const e = 1 - Math.exp(-dt * 6); this.lenU.value += (this.num('length') - this.lenU.value) * e; this.wind.value = this.num('wind'); this.fur.geometry.instanceCount = Math.round((this.dir.count) * (info.distance > 8 ? 0.45 : 1)); this.screen.draw(dt, (g, W, H) => this.panel(g, W, H), info.distance < 6); }
  private panel(g: CanvasRenderingContext2D, W: number, H: number): void {
    const a = this.found.filter((c) => c.index > 0).length, b = this.found.filter((c) => c.index < 0).length, s = this.found.reduce((q, c) => q + c.index, 0); g.textBaseline = 'middle'; const cell = (x: number, v: string, n: string, c: string) => { g.textAlign = 'center'; g.fillStyle = c; g.font = `600 ${H * 0.42}px ${FONTS.mono}`; g.fillText(v, x, H * 0.44); g.font = `600 ${H * 0.13}px ${FONTS.sans}`; g.fillStyle = 'rgba(223,233,220,.75)'; g.fillText(n, x, H * 0.82); };
    cell(W * 0.17, `${a}`, t(L('вихрей +1', 'whorls +1')), INK.amber); cell(W * 0.5, `${b}`, t(L('сёдел −1', 'saddles −1')), INK.blue); cell(W * 0.83, `${s}`, t(L('сумма', 'sum')), INK.white); g.strokeStyle = INK.grid; g.lineWidth = 2; for (const x of [0.335, 0.665]) { g.beginPath(); g.moveTo(W * x, H * 0.15); g.lineTo(W * x, H * 0.88); g.stroke(); }
  }
}
