import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import type { Portal } from '../../rendering/portals';

const W = 1.04, H = 2.2, HOME = [{ x: -2.5, z: 0, a: 0.35 }, { x: 2.5, z: 0, a: -0.35 }];

/** Two free-standing doorways in the same hall that are one and the same opening. */
export class TwoDoors extends Experiment {
  private doors: THREE.Group[] = []; private fronts: THREE.Object3D[] = []; private backs: THREE.Object3D[] = []; private portals: Portal[] = []; private aims: THREE.Object3D[] = []; private spin = [0, 0];

  constructor() {
    super({
      id: 'two-doors', wing: 'noneuclid', title: L('Две двери, один проём', 'Two doors, one opening'), category: 'simplified', size: { w: 6.6, d: 2, h: 2.7 }, console: { x: 0, z: 1.1, rot: 0 }, view: { x: -0.2, z: 4.6, look: 1.35 }, spot: 0.5,
      card: {
        summary: L('Две двери стоят в одном зале. Войдите в синюю, и вы выйдете из красной. Между ними пять метров, но для того, кто проходит, расстояние равно нулю.', 'Two doors stand in the same hall. Walk into the blue one and you come out of the red one. They are five metres apart, yet for whoever walks through the distance is zero.'),
        change: L('Поверните двери за ручки на раме или колёсиком. Поставьте их друг против друга. Смените способ, которым они сшиты.', 'Turn the doors by the handles on their frames or with the wheel. Set them face to face. Change the way they are sewn together.'),
        observe: L('Загляните в проём сбоку: виден тот же зал, но с другого места. Если двери сшиты с разворотом и смотрят друг на друга, проёмы выстраиваются в бесконечный ряд. В режиме «в себя» вы входите в дверь и выходите из неё же.', 'Look into the opening from the side: you see the same hall from another place. When the doors are sewn “turned” and face each other, the openings form an endless row. In the mode “to itself” you walk into a door and come out of the very same one.'),
        math: L('Проём А склеен с проёмом Б:\np ∈ A  ~  M·p ∈ Б\nM = Б · R(180°) · A⁻¹, жёсткое движение\nПространство плоское всюду, кроме\nкосяков: обход косяка меняет угол', 'Opening A is glued to opening B:\np ∈ A  ~  M·p ∈ B\nM = B · R(180°) · A⁻¹, a rigid motion\nSpace is flat everywhere except at\nthe jambs: a lap round one shifts the angle'),
        limits: L('Настоящая «кротовая нора» потребовала бы искривить пространство и вещество с отрицательной энергией, которого никто не видел. Здесь это монтаж: вторая камера и мгновенный перенос. Глубина отражений ограничена мощностью видеокарты.', 'A real wormhole would need curved space and matter with negative energy, which nobody has ever seen. Here it is editing: a second camera and an instant transfer. The depth of nested views is limited by the graphics card.'),
      },
      params: {
        sew: { type: 'enum', label: L('Сшито', 'Sewn'), default: 'through', options: [{ value: 'through', label: L('насквозь', 'through') }, { value: 'turned', label: L('с разворотом', 'turned') }, { value: 'self', label: L('в себя', 'to itself') }] },
        blue: { type: 'number', label: L('Синяя', 'Blue'), min: -180, max: 180, default: 20, unit: '°', digits: 0 },
        red: { type: 'number', label: L('Красная', 'Red'), min: -180, max: 180, default: -20, unit: '°', digits: 0 },
        turn: { type: 'number', label: L('Карусель', 'Carousel'), min: -30, max: 30, default: 0, unit: L('°/с', '°/s'), digits: 0 },
        face: { type: 'action', label: L('Лицом к лицу', 'Face to face') },
      },
    });
  }

  protected build(): void {
    for (const i of [0, 1]) {
      const k = this.kit(), mat = i ? 'enamelRed' as const : 'enamelBlue' as const;
      for (const q of [-1, 1]) {
        k.box(mat, 0.12, H + 0.06, 0.17, [q * (W / 2 + 0.06), H / 2 + 0.03, 0], { bevel: 0.012 }); for (const z of [-1, 1]) { k.box(mat, 0.05, H - 0.5, 0.012, [q * (W / 2 + 0.06), H / 2 + 0.12, z * 0.088], { bevel: 0.006 }); k.box('brass', 0.14, 0.02, 0.012, [q * (W / 2 + 0.06), 0.3, z * 0.09], { bevel: 0.004 }); k.screw([q * (W / 2 + 0.06), 0.18, z * 0.088], [z > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], 0.01); }
        k.box('steelDark', 0.2, 0.05, 0.62, [q * (W / 2 + 0.09), 0.025, 0], { bevel: 0.014 }); for (const z of [-1, 1]) k.rod('brass', [q * (W / 2 + 0.1), 0.05, z * 0.27], [q * (W / 2 + 0.1), 0.62, z * 0.08], 0.011); k.sphere('brass', 0.035, [q * (W / 2 + 0.06), H + 0.34, 0], 22);
      }
      k.box(mat, W + 0.36, 0.16, 0.2, [0, H + 0.13, 0], { bevel: 0.014 }); k.box(mat, W + 0.46, 0.05, 0.28, [0, H + 0.235, 0], { bevel: 0.018 }); k.box('brass', W + 0.3, 0.012, 0.212, [0, H + 0.065, 0], { bevel: 0.003 });
      for (const z of [0, Math.PI]) k.at(0, 0, 0, 0, z).label(i ? L('ВЫХОД · ВХОД', 'EXIT · ENTRANCE') : L('ВХОД · ВЫХОД', 'ENTRANCE · EXIT'), [0, H + 0.13, 0.1015], 0.06, { font: 'serif', weight: 700 } as never);
      for (const q of [-1, 1]) for (const z of [-1, 1]) { k.rod('brass', [q * (W / 2 + 0.06), 0.98, z * 0.085], [q * (W / 2 + 0.06), 0.98, z * 0.14], 0.008); k.rod('brass', [q * (W / 2 + 0.06), 1.22, z * 0.085], [q * (W / 2 + 0.06), 1.22, z * 0.14], 0.008); k.rod('walnutGloss', [q * (W / 2 + 0.06), 0.94, z * 0.14], [q * (W / 2 + 0.06), 1.26, z * 0.14], 0.014); }
      const g = k.build(i ? 'door-red' : 'door-blue'); g.position.set(HOME[i].x, 0, HOME[i].z); this.root.add(g); this.doors.push(g); this.contact(HOME[i].x, 0, 1.4, 0.5);
      const f = new THREE.Object3D(), b = new THREE.Object3D(); b.rotation.y = Math.PI; g.add(f, b); this.fronts.push(f); this.backs.push(b);
      const key = i ? 'red' : 'blue', turn = (a: number) => { const v = this.num(key) + a * 57.3; this.params.set(key, ((v + 540) % 360) - 180); };
      for (const q of [-1, 1]) { const o = new THREE.Object3D(); o.position.set(q * (W / 2 + 0.06), 1.1, 0); g.add(o); this.turnable(o, 0.2, L('Повернуть дверь', 'Turn the door'), (a) => { turn(a); this.spin[i] = a * 8; }); }
    }
    const P = this.ctx.portals; for (const f of [this.fronts[0], this.backs[0], this.fronts[1], this.backs[1]]) { const a = new THREE.Object3D(); this.root.add(a); this.aims.push(a); this.portals.push(P.add(f, a, { width: W, height: H, fog: 0x0b0c10, maxDepth: 4, range: 13, oneSided: true })); }
    this.defer(() => { for (const p of this.portals) P.remove(p); }); this.sew();
  }
  /** Where each of the four faces leads. */
  private sew(): void {
    const [fa, ba, fb, bb] = [this.fronts[0], this.backs[0], this.fronts[1], this.backs[1]], m = this.params.str('sew'), to = m === 'through' ? [bb, fb, ba, fa] : m === 'turned' ? [fb, bb, fa, ba] : [fa, ba, fb, bb], inv = new THREE.Matrix4();
    this.doors.forEach((d, i) => { d.rotation.y = THREE.MathUtils.degToRad(this.num(i ? 'red' : 'blue')); }); this.root.updateWorldMatrix(true, true); inv.copy(this.root.matrixWorld).invert();
    this.aims.forEach((a, i) => { a.matrix.multiplyMatrices(inv, to[i].matrixWorld); a.matrix.decompose(a.position, a.quaternion, a.scale); a.updateWorldMatrix(false, false); this.portals[i].refresh(); });
  }
  protected onParam(_k: string, _v: ParamValue): void { this.sew(); }
  protected onAction(): void { this.params.set('turn', 0); this.params.set('sew', 'turned'); this.params.set('blue', 90); this.params.set('red', -90); }
  protected onReset(): void { this.spin = [0, 0]; this.sew(); }
  protected tick(dt: number): void {
    const t = this.num('turn') * dt, w = (v: number) => ((v + 540) % 360) - 180;
    if (Math.abs(t) > 1e-6) { this.params.set('blue', w(this.num('blue') + t)); this.params.set('red', w(this.num('red') - t)); }
    ['blue', 'red'].forEach((k, i) => { if (Math.abs(this.spin[i]) > 0.02) { this.params.set(k, w(this.num(k) + this.spin[i] * dt * 57.3)); this.spin[i] *= Math.exp(-dt * 2.5); } else this.spin[i] = 0; });
  }
  protected frame(_d: number, _i: FrameInfo): void {}
}
