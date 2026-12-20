import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { crystalline, diffraction, symmetry, waves } from '../../science/quasicrystal';
import { INK, Screen, screenCase } from '../../visual/screen';
import { onPlane, write } from './common';

const { Fn, If, Loop, uniform, uniformArray, vec2, vec3, float, int, positionLocal, cos, mix, smoothstep, length, dot, select, texture, uv, fwidth } = TSL;
const MAX = 13, R = 0.82, CY = 1.6, S = 0.3, SX = 1.42, SY = 1.18, NT = 256;

/** Waves from N sides draw a pattern with a symmetry that crystals are not allowed to have. */
export class Quasicrystal extends Experiment {
  private w = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4()), 'vec4'); private n = uniform(5, 'int'); private zoom = uniform(60); private level = uniform(0); private twist = uniform(0); private cut = uniform(0.3); private amp = uniform(0); private face = new THREE.Group(); private ph: number[] = new Array(MAX).fill(0); private shift: [number, number] = [0, 0]; private tex!: THREE.DataTexture; private lamps!: THREE.InstancedMesh; private heads!: THREE.InstancedMesh; private stale = 0; private frames = 0; private screen!: Screen; private grab: [number, number] | null = null; private tour = 0;

  constructor() {
    super({
      id: 'quasicrystal', wing: 'mathart', title: L('Запрещённая симметрия', 'Forbidden symmetry'), category: 'exact', size: { w: 3.4, d: 1.1, h: 2.8 }, console: { x: -1.55, z: 0.95, rot: 0.42 }, view: { x: 0.25, z: 2.5, look: 1.52 }, spot: 0.35,
      card: {
        summary: L('Пять одинаковых волн бегут с пяти сторон. Там, где они складываются, возникает узор с поворотом на одну пятую. Учебники говорили: у кристаллов так не бывает. В 1982 году Дан Шехтман увидел в микроскопе десять пятен по кругу, ему не верили, а потом дали Нобелевскую премию.', 'Five equal waves run in from five sides. Where they add up, a pattern appears that can be turned by one fifth. Textbooks said crystals never do that. In 1982 Dan Shechtman saw ten spots in a circle in his microscope. He was not believed, and later received the Nobel Prize.'),
        change: L('Меняйте число сторон, откуда бегут волны. Тяните экран, ищите место, похожее на центр. Наложите копию узора и поворачивайте её.', 'Change the number of sides the waves come from. Drag the screen and look for a place that resembles the centre. Lay a copy over the pattern and turn it.'),
        observe: L('При 3, 4 и 6 сторонах узор повторяется, как обои. При 5, 7, 8 порядок есть, а повтора нет нигде. Справа картина рассеяния: она состоит из резких точек, значит, порядок настоящий.', 'With 3, 4 or 6 sides the pattern repeats like wallpaper. With 5, 7 or 8 there is order but no repetition anywhere. The screen on the right shows the diffraction: it consists of sharp points, so the order is real.'),
        math: L('h(x) = Σ cos(kⱼ·x + φⱼ),  j = 1…N\nkⱼ: N направлений через 2π/N\nЧётное N: поворот на 1/N\nНечётное N: на 1/N, а рассеяние на 1/2N\nКристаллу можно только 1, 2, 3, 4, 6', 'h(x) = Σ cos(kⱼ·x + φⱼ),  j = 1…N\nkⱼ: N directions, 2π/N apart\nEven N: turn by 1/N\nOdd N: by 1/N, diffraction by 1/2N\nA crystal may only have 1, 2, 3, 4, 6'),
        limits: L('Сумма волн точная. Картина рассеяния посчитана преобразованием Фурье участка 256 × 256 точек, слабые пятна усилены логарифмом. Настоящие квазикристаллы состоят из атомов, здесь атом рисуется там, где волна выше порога.', 'The sum of waves is exact. The diffraction picture is a Fourier transform of a patch of 256 × 256 points, weak spots are raised by a logarithm. Real quasicrystals consist of atoms; here an atom is drawn where the wave exceeds a threshold.'),
      },
      params: {
        waves: { type: 'number', label: L('Стороны', 'Sides'), min: 3, max: MAX, default: 5, step: 1, digits: 0 },
        scale: { type: 'number', label: L('Масштаб', 'Scale'), min: 30, max: 220, default: 82, log: true, digits: 0 },
        drift: { type: 'number', label: L('Фазы плывут', 'Phases drift'), min: 0, max: 1, default: 0.2, digits: 2 },
        atoms: { type: 'number', label: L('Атомы', 'Atoms'), min: 0, max: 1, default: 0, digits: 2 },
        copy: { type: 'bool', label: L('Копия сверху', 'Copy on top'), default: false },
        twist: { type: 'number', label: L('Поворот копии', 'Turn the copy'), min: 0, max: 180, default: 36, unit: '°', digits: 1 },
        centre: { type: 'action', label: L('В центр', 'To the centre') },
      },
    });
  }

  protected build(): void {
    const k = this.kit(), F: [number, number, number] = [Math.PI / 2, 0, 0]; k.block('marbleBlack', 1.3, 0.08, 0.62, [0, 0, -0.1], { bevel: 0.012 }); k.block('walnut', 1.1, 0.42, 0.42, [0, 0.08, -0.1], { bevel: 0.014 }); k.block('brass', 1.12, 0.012, 0.44, [0, 0.5, -0.1], { bevel: 0.003 }); for (const s of [-1, 1]) { k.tube('brass', [[s * 0.42, 0.51, -0.1], [s * 0.5, 0.66, -0.1], [s * 0.64, CY - R * 0.86, -0.1]], 0.024, { smooth: 14, sides: 12 }); k.sphere('brass', 0.032, [s * 0.42, 0.53, -0.1]); }
    k.lathe('enamelBlack', [[R + 0.005, -0.06], [R + 0.17, -0.05], [R + 0.19, -0.03], [R + 0.19, 0.03], [R + 0.16, 0.05], [R + 0.03, 0.05], [R + 0.005, 0.02]], [0, CY, -0.1], { r: F, seg: 120 }); k.torus('brass', R + 0.012, 0.011, [0, CY, -0.06], { r: F, seg: 150 }); k.torus('brass', R + 0.185, 0.01, [0, CY, -0.07], { r: F, seg: 150 }); k.cyl('steelDark', R + 0.1, 0.02, [0, CY, -0.155], { r: F, seg: 90 }); k.collider('box', [0, 1.35, -0.1], [2.0, 2.7, 0.3]); k.collider('box', [0, 0.25, -0.1], [1.3, 0.5, 0.62]);
    // the small screen of the diffraction picture
    k.lathe('brass', [[0.2, 0], [0.2, 0.014], [0.12, 0.034], [0.035, 0.07], [0.024, 0.2], [0.024, SY - S - 0.07], [0.04, SY - S - 0.05], [0.03, SY - S - 0.03]], [SX, 0, 0.1], { seg: 44 }); k.collider('cylinder', [SX, 0.75, 0.1], [0.24, 1.5, 0]); const b = k.at(SX, SY, 0.1, 0, -0.28); b.lathe('enamelBlack', [[0, -0.05], [S + 0.05, -0.045], [S + 0.06, -0.02], [S + 0.055, 0.015], [S + 0.02, 0.024], [S + 0.002, 0.012]], [0, 0, 0], { r: F, seg: 80 }); b.torus('brass', S + 0.006, 0.006, [0, 0, 0.014], { r: F, seg: 90 }); b.label(L('РАССЕЯНИЕ', 'DIFFRACTION'), [0, -S - 0.1, 0.0], 0.04, { font: 'serif', weight: 700, color: '#3a2a12' });
    screenCase(k, 0.8, 0.2, [0, 0.29, 0.124], [0, 0, 0], { mat: 'brassDark', depth: 0.02 }); this.addKit(k); this.screen = new Screen(0.8, 0.2, 1300, 8); this.screen.mesh.position.set(0, 0.29, 0.1265); this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    this.face.position.set(0, CY, -0.085); this.root.add(this.face); const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.006, 128), this.field()); this.face.add(disc);
    this.tex = new THREE.DataTexture(new Uint8Array(NT * NT * 4).fill(0), NT, NT, THREE.RGBAFormat); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true; this.defer(() => this.tex.dispose()); const sm = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 0.4, color: 0x020304 }), v = texture(this.tex, uv()).r, rr = length(uv().sub(0.5)).mul(2); sm.emissiveNode = mix(vec3(0.004, 0.012, 0.016), vec3(0.35, 1, 0.75), v.pow(1.5)).add(vec3(0.6, 0.4, 0.3).mul(v.pow(6))).mul(smoothstep(1, 0.98, rr)).mul(1.1).mul(GLOW); const d2 = new THREE.Mesh(new THREE.CircleGeometry(S, 80), sm); d2.position.set(SX, SY, 0.1); d2.rotation.y = -0.28; d2.translateZ(0.013); this.root.add(d2); this.defer(() => { sm.dispose(); d2.geometry.dispose(); disc.geometry.dispose(); (disc.material as THREE.Material).dispose(); });
    // one lamp per wave, sliding round the rim
    const hg = new THREE.CylinderGeometry(0.03, 0.022, 0.07, 22).translate(0, 0.035, 0), lg = new THREE.SphereGeometry(0.015, 16, 12); this.heads = new THREE.InstancedMesh(hg, this.ctx.lib.get('brass'), MAX); this.lamps = new THREE.InstancedMesh(lg, this.ctx.lib.glow(0xffc870, 3), MAX); this.heads.frustumCulled = this.lamps.frustumCulled = false; this.heads.castShadow = true; this.face.add(this.heads, this.lamps); this.defer(() => { hg.dispose(); lg.dispose(); });
    this.touch({ object: disc, box: new THREE.Box3(new THREE.Vector3(-R, -R, -0.01), new THREE.Vector3(R, R, 0.03)), cursor: 'grab', hint: L('Тянуть узор, колесо меняет масштаб', 'Drag the pattern, wheel to scale'), reach: 4.5, onPress: (i) => { this.grab = onPlane(this.face, i.ray); }, onDrag: (i) => { const q = onPlane(this.face, i.ray); if (q && this.grab) { const z = this.zoom.value as number; this.shift[0] -= (q[0] - this.grab[0]) * z; this.shift[1] -= (q[1] - this.grab[1]) * z; } this.grab = q; }, onRelease: () => { this.grab = null; }, onWheel: (s) => this.params.set('scale', this.num('scale') * 1.06 ** -s) });
  }
  private field(): THREE.Material {
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.2, color: 0x030405 }), p = positionLocal.xy.mul(this.zoom), sum = Fn(([q]: N[]) => { const a = float(0).toVar(); Loop({ start: int(0), end: this.n, type: 'int', condition: '<' }, ({ i }: { i: N }) => { const w = this.w.element(i); a.addAssign(cos(dot(w.xy, q).add(w.z))); }); return a.div(float(this.n)); });
    const ramp = (h: N) => { const v = h.mul(0.5).add(0.5); return mix(mix(mix(vec3(0.004, 0.01, 0.035), vec3(0.01, 0.1, 0.2), smoothstep(0.1, 0.42, v)), vec3(0.42, 0.14, 0.05), smoothstep(0.42, 0.66, v)), vec3(1, 0.7, 0.3), smoothstep(0.66, 1, v)); };
    const out = Fn(() => {
      const h = sum(p).toVar(), c = ramp(h).toVar(); If(this.amp.greaterThan(0), () => { const s = TSL.sin(this.twist), k = cos(this.twist), q = vec2(p.x.mul(k).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(k))), g = sum(q).toVar(); c.assign(mix(c, ramp(h.mul(g).mul(2).clamp(-1, 1).add(h.add(g).mul(0.25)).clamp(-1, 1)), this.amp)); });
      const f = fwidth(h).max(1e-4), cut = this.cut, atom = smoothstep(cut.sub(f), cut.add(f), h), ball = vec3(0.95, 0.6, 0.22).mul(h.sub(cut).div(float(1).sub(cut)).clamp(0, 1).mul(0.9).add(0.25)); return mix(c, mix(vec3(0.006, 0.02, 0.045), ball, atom), select(this.level.greaterThan(0.001), float(1), float(0)));
    })();
    m.emissiveNode = out.mul(0.85).mul(GLOW); return m;
  }
  private sync(): void { const n = this.num('waves'), W = waves(n), A = this.w.array as THREE.Vector4[]; for (let j = 0; j < W.length; j++) A[j].set(W[j][0], W[j][1], this.ph[j] + W[j][0] * this.shift[0] + W[j][1] * this.shift[1], 0); this.n.value = W.length; }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'waves' || key === 'atoms') this.stale = 0; if (key === 'twist') this.params.set('copy', true); }
  protected onAction(): void { this.shift = [0, 0]; this.ph.fill(0); }
  protected onReset(): void { this.onAction(); this.stale = 0; }
  protected getState(): unknown { return { s: this.shift.map((x) => +x.toFixed(3)), p: this.ph.map((x) => +x.toFixed(3)) }; }
  protected setState(s: any): void { if (s?.s?.length === 2 && s?.p?.length === MAX && [...s.s, ...s.p].every(Number.isFinite)) { this.shift = s.s; this.ph = s.p; } }
  protected tick(dt: number): void { const d = this.num('drift'); this.tour += dt; for (let j = 0; j < MAX; j++) this.ph[j] += dt * d * 0.9 * Math.sin(this.tour * 0.13 * (1 + j * 0.37) + j * 2.1); }
  protected frame(dt: number, info: FrameInfo): void {
    this.frames++; this.sync(); this.zoom.value += (this.num('scale') - this.zoom.value) * Math.min(1, dt * 6); this.level.value = this.num('atoms'); this.cut.value = Math.sqrt(0.5 / (this.n.value as number)) * (0.35 + this.num('atoms') * 1.75); this.twist.value = (this.num('twist') * Math.PI) / 180; this.amp.value += ((this.params.bool('copy') ? 1 : 0) - this.amp.value) * Math.min(1, dt * 5); if (this.amp.value < 0.004) this.amp.value = 0; const n = this.num('waves');
    if (this.frames > 8 && info.distance < 12 && (this.stale -= dt) <= 0) { this.stale = 1e9; const f = diffraction(n, this.ph, this.num('atoms') > 0.001 ? (this.cut.value as number) : 0.35, NT), D = this.tex.image.data as Uint8Array; let top = 1e-9; for (const x of f) top = Math.max(top, x); for (let i = 0; i < f.length; i++) { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = Math.max(0, Math.min(255, (f[i] / top) * 255)); D[i * 4 + 3] = 255; } this.tex.needsUpdate = true; }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1); for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2 + Math.PI / 2, x = Math.cos(a), y = Math.sin(a); q.setFromAxisAngle(Z, a + Math.PI / 2); M.compose(new THREE.Vector3(x * (R + 0.135), y * (R + 0.135), 0.035), q, one); this.heads.setMatrixAt(j, M); M.makeTranslation(x * (R + 0.062), y * (R + 0.062), 0.035); this.lamps.setMatrixAt(j, M); } this.heads.count = this.lamps.count = n; this.heads.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
    this.screen.draw(dt, (g, W, H) => {
      const s = symmetry(n), ok = crystalline(n); write(g, String(s), W * 0.1, H * 0.42, H * 0.56, INK.amber, { align: 'center', weight: 700 }); write(g, t(L('поворотов', 'turns')), W * 0.1, H * 0.84, H * 0.13, INK.text, { align: 'center' }); write(g, t(ok ? L('узор повторяется', 'the pattern repeats') : L('повтора нет нигде', 'it never repeats')), W * 0.22, H * 0.34, H * 0.23, INK.white, { weight: 700 }); write(g, t(ok ? L('такой кристалл разрешён', 'such a crystal is allowed') : L('для кристалла запрещено', 'forbidden for a crystal')), W * 0.22, H * 0.7, H * 0.17, ok ? INK.teal : INK.red); write(g, `${n}`, W * 0.96, H * 0.36, H * 0.34, INK.teal, { align: 'right', weight: 700 }); write(g, t(L('сторон', 'sides')), W * 0.96, H * 0.74, H * 0.14, INK.text, { align: 'right' });
    }, info.distance < 6);
  }
}
