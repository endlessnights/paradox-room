import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { HALLS, PLAN } from '../../environment/plan';
import { INK, Screen, screenCase } from '../../visual/screen';

const S = 1 / 38, Y = 0.96, OPEN = 0.42;
const TONE: Record<string, number> = { atrium: 0xd8c090, lounge: 0xc8a878, cosmos: 0x2c3a78, optics: 0xc0562c, topology: 0x2e7a5c, quantum: 0x2a70a0, illusions: 0xa83a4a, chaos: 0xc08a28, waves: 0x208090, mathart: 0x8a5aa8, fourd: 0x4a52b0, fractals: 0x3a8a3a, noneuclid: 0x2a4a8a };

/** The museum inside the museum: a model with a light for every exhibit. Touch a light and you are there. */
export class MuseumModel extends Experiment {
  private upper = new THREE.Group(); private roof = new THREE.Group(); private lift = 1; private lamps!: THREE.InstancedMesh; private list: { id: string; title: { ru: string; en: string }; up: boolean; p: THREE.Vector3 }[] = []; private hit = new THREE.Object3D(); private over = -1; private me!: THREE.Group; private screen!: Screen; private hall = '';

  constructor() {
    super({
      id: 'museum-model', wing: 'lounge', title: L('Музей внутри музея', 'The museum inside the museum'), category: 'exact', size: { w: 2.2, d: 1.7, h: 2.2 }, console: { x: 1.75, z: 0.8, rot: -0.45 }, view: { x: 0, z: 2.0, look: 1.0 }, spot: 0.5,
      card: {
        summary: L('Макет здания, в котором вы стоите. Каждый огонёк здесь обозначает экспонат, а красная фигурка показывает вас. Где-то в южном зале макета стоит, разумеется, ещё один макет.', 'A model of the building you are standing in. Every light is an exhibit, and the red figure is you. Somewhere in the south hall of the model there is, of course, another model.'),
        change: L('Наведите взгляд на огонёк и прочтите название. Нажмите, и вы окажетесь рядом с экспонатом. Галереи второго яруса поднимаются, чтобы открыть нижние залы.', 'Look at a light to read its name. Press it and you stand beside the exhibit. The upper galleries rise to uncover the halls below.'),
        observe: L('Макет в макете тоже имеет макет. Если продолжать без конца, фигурка окажется в единственной точке, которая совпадает с самой собой на всех уровнях.', 'The model in the model has a model too. Go on without end and you arrive at the single point that coincides with itself on every level.'),
        math: L('Масштаб 1 : 38\nТеорема Банаха о сжатии:\nкарта, лежащая на местности,\nимеет ровно одну неподвижную точку\nx* = lim fⁿ(x)', 'Scale 1 : 38\nBanach fixed-point theorem:\na map lying on the ground it shows\nhas exactly one fixed point\nx* = lim fⁿ(x)'),
        limits: L('Стены срезаны, чтобы было видно внутрь. Переход к экспонату мгновенный, это удобство, а не физика.', 'The walls are cut so that you can look inside. The jump to an exhibit is instant, which is a convenience and not physics.'),
      },
      params: { open: { type: 'bool', label: L('Раскрыть', 'Open up'), default: true }, home: { type: 'action', label: L('В атриум', 'To the atrium') } },
    });
  }
  private slab(k: ReturnType<MuseumModel['kit']>, id: string, y: number): void {
    const h = HALLS.find((x) => x.id === id)!, w = (h.max[0] - h.min[0]) * S, d = (h.max[2] - h.min[2]) * S, x = ((h.max[0] + h.min[0]) / 2) * S, z = ((h.max[2] + h.min[2]) / 2) * S, c = new THREE.Color(TONE[id] ?? 0x888888).lerp(new THREE.Color(0x6a5038), 0.35).multiplyScalar(0.17); k.box(this.ctx.lib.solid(c.getHex(), 0.42), w - 0.012, 0.012, d - 0.012, [x, y, z], { bevel: 0.002 }); for (const q of [0.03, 0.036]) for (const e of [-1, 1]) { k.box('brass', w - 2 * q, 0.0012, 0.0012, [x, y + 0.0062, z + e * (d / 2 - q)], { bevel: 0 }); k.box('brass', 0.0012, 0.0012, d - 2 * q, [x + e * (w / 2 - q), y + 0.0062, z], { bevel: 0 }); } k.label(h.name, [x, y + 0.0068, z + d / 2 - 0.065], 0.021, { font: 'serif', weight: 600, color: '#e8cf98', r: [-Math.PI / 2, 0, 0] } as never); k.box('brass', w - 0.004, 0.008, d - 0.004, [x, y - 0.004, z], { bevel: 0.001 });
    const tall = 0.045, wall = (a: number, b: number, len: number, turn: boolean) => k.box('walnutGloss', turn ? 0.008 : len, tall, turn ? len : 0.008, [a, y + tall / 2, b], { bevel: 0.0015 });
    for (const s of [-1, 1]) { const gap = 0.1; for (const q of [-1, 1]) { const lw = (w - gap) / 2, ld = (d - gap) / 2; if (id !== 'atrium') { wall(x + q * (gap / 2 + lw / 2), z + s * (d / 2 - 0.004), lw, false); wall(x + s * (w / 2 - 0.004), z + q * (gap / 2 + ld / 2), ld, true); } } }
  }
  protected build(): void {
    const k = this.kit(), W = PLAN.halfX * 2 * S, D = PLAN.halfZ * 2 * S; k.cabinet(W + 0.16, Y - 0.06, D + 0.16, [0, 0, 0], { top: 'walnutGloss' }); k.box('velvet', W + 0.06, 0.012, D + 0.06, [0, Y - 0.056, 0], { bevel: 0.002 }); k.box('concrete', W + 0.02, 0.02, D + 0.02, [0, Y - 0.04, 0], { bevel: 0.004 });
    for (const h of HALLS) if (h.min[1] < 1) this.slab(k, h.id, Y - 0.02); for (const x of [-8.2, 8.2]) for (const z of [13.2, -8.6]) k.rod('marbleGreen', [x * S, Y - 0.02, z * S], [x * S, Y + 0.1, z * S], 0.011, 12); for (const e of [-1, 1]) for (let i = 0; i < 12; i++) k.box('walnut', 0.06, 0.006, 0.02, [e * 12.2 * S, Y + i * 0.013 - 0.01, (12.6 + i * 0.85) * S], { bevel: 0 });
    screenCase(k, 1.05, 0.2, [0, 0.62, D / 2 + 0.085], [-0.1, 0, 0], { mat: 'brassDark', depth: 0.025 }); this.addKit(k); this.screen = new Screen(1.05, 0.2, 1500, 12); this.screen.mesh.position.set(0, 0.622, D / 2 + 0.101); this.screen.mesh.rotation.x = -0.1; this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const u = this.kit(); for (const h of HALLS) if (h.min[1] > 1) this.slab(u, h.id, 0); for (const e of [-1, 1]) for (const z of [-8.5, 11.5]) u.box('steelDark', 14 * S * 1.02, 0.006, 0.045, [e * 7 * S, -0.002, z * S], { bevel: 0.001 }); this.upper.add(u.build('galleries')); this.root.add(this.upper); const posts = this.kit(); for (const x of [-1, 1]) for (const z of [-1, 1]) posts.rod('brass', [x * (W / 2 + 0.03), Y - 0.05, z * (D / 2 + 0.03)], [x * (W / 2 + 0.03), Y + OPEN + 0.22, z * (D / 2 + 0.03)], 0.006, 12); posts.noShadow('brass'); this.root.add(posts.build('posts'));
    const r = this.kit(), R = PLAN.domeR * S; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, pts: [number, number, number][] = []; for (let j = 0; j <= 10; j++) { const b = (j / 10) * Math.PI * 0.49; pts.push([Math.cos(a) * Math.cos(b) * R, Math.sin(b) * PLAN.domeH * S, Math.sin(a) * Math.cos(b) * R]); } r.tube('brass', pts, 0.0022, { sides: 6 }); } for (const q of [0, 0.5, 0.95]) r.torus('brass', R * Math.cos(q), 0.0026, [0, Math.sin(q) * PLAN.domeH * S, 0], { seg: 60, sides: 6 }); this.roof.add(r.build('dome')); this.roof.position.set(0, 0, PLAN.domeZ * S); this.root.add(this.roof);
    this.list = this.ctx.museum.exhibits.filter((e) => !e.def.hidden).map((e) => ({ id: e.def.id, title: e.def.title as { ru: string; en: string }, up: e.at[1] > 3, p: new THREE.Vector3(e.at[0] * S, 0.03, e.at[2] * S) }));
    const g = new THREE.SphereGeometry(0.0105, 14, 10); this.lamps = new THREE.InstancedMesh(g, this.ctx.lib.glow(0xffffff, 2.2), Math.max(1, this.list.length)); this.lamps.frustumCulled = false; this.root.add(this.lamps); this.defer(() => g.dispose());
    const m = this.kit(); m.lathe('enamelRed', [[0.012, 0], [0.012, 0.004], [0.005, 0.01], [0.008, 0.03], [0.004, 0.04], [0, 0.041]], [0, 0, 0], { seg: 20 }); m.sphere('enamelRed', 0.008, [0, 0.047, 0], 16); m.box('enamelRed', 0.003, 0.003, 0.02, [0, 0.03, -0.014], { bevel: 0 }); this.me = m.build('you'); this.root.add(this.me);
    this.root.add(this.hit); this.touch({ object: this.hit, box: new THREE.Box3(new THREE.Vector3(-W / 2, Y - 0.05, -D / 2), new THREE.Vector3(W / 2, Y + OPEN + 0.1, D / 2)), cursor: 'press', reach: 3.2, hint: () => (this.over >= 0 ? this.list[this.over].title : L('выберите огонёк', 'choose a light')), onPress: () => { if (this.over >= 0) { const id = this.list[this.over].id; if (id !== this.id) this.ctx.museum.go(id); } } });
  }
  protected onAction(): void { this.ctx.museum.goHall('atrium'); }
  protected frame(dt: number, i: FrameInfo): void {
    this.lift += ((this.params.bool('open') ? 1 : 0) - this.lift) * Math.min(1, dt * 3); const up = Y + 0.115 + this.lift * (OPEN - 0.115); this.upper.position.y = up; this.roof.position.y = up + 0.16 + this.lift * 0.14;
    const P = this.ctx.player.position, feet = P.y, hi = feet > 3; this.me.position.set(P.x * S, (hi ? up + (feet - 6) * S : Y - 0.014 + Math.max(0, feet) * S) + 0.006, P.z * S); this.me.visible = feet > -5 && Math.abs(P.x) < 37; const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.ctx.camera.quaternion); this.me.rotation.y = Math.atan2(-fwd.x, -fwd.z);
    const ray = this.ctx.interaction.ray.clone().applyMatrix4(new THREE.Matrix4().copy(this.root.matrixWorld).invert()), m = new THREE.Matrix4(), c = new THREE.Color(), v = new THREE.Vector3(); let best = -1, bd = 0.035; const near = this.ctx.interaction.hovered?.object === this.hit;
    this.list.forEach((e, n) => { v.copy(e.p); v.y += e.up ? up : Y - 0.02; const d = ray.distanceToPoint(v); if (near && d < bd) { bd = d; best = n; } }); this.over = best;
    this.list.forEach((e, n) => { v.copy(e.p); v.y += e.up ? up : Y - 0.02; const s = n === best ? 1.9 : 1, me = e.id === this.id; m.makeScale(s, s, s).setPosition(v); this.lamps.setMatrixAt(n, m); this.lamps.setColorAt(n, c.set(me ? 0xff4030 : 0xffb050).multiplyScalar(n === best ? 3 : 1.1 + 0.2 * Math.sin(this.time * 1.4 + n * 2.1))); }); this.lamps.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    const h = HALLS.find((x) => P.x >= x.min[0] && P.x < x.max[0] && P.z >= x.min[2] && P.z < x.max[2] && feet >= x.min[1] - 0.6 && feet < x.max[1]); this.hall = h ? t(h.name) : '';
    this.screen.draw(dt, (g, w, H) => { g.fillStyle = INK.bg; g.fillRect(0, 0, w, H); g.textAlign = 'center'; const e = this.list[this.over]; g.fillStyle = e ? INK.amber : INK.text; g.font = `600 ${H * 0.25}px Inter, sans-serif`; g.fillText(e ? t(e.title) : t(L('Наведите на огонёк', 'Point at a light')), w / 2, H * 0.45, w * 0.94); g.fillStyle = INK.teal; g.font = `500 ${H * 0.15}px Inter, sans-serif`; g.fillText(`${t(L('экспонатов', 'exhibits'))}: ${this.list.length}   ·   ${t(L('вы здесь', 'you are here'))}: ${this.hall}`, w / 2, H * 0.8, w * 0.94); }, i.distance < 5);
  }
}
