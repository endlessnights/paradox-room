import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { WorkerClient } from '../../workers/call';
import type { Req } from '../../workers/illusions.worker';
import { SpotExhibit } from './common';

const { uniform, vec2, vec3, float, texture, dot, smoothstep, length, max, mix, normalWorld, positionWorld } = TSL;
interface Net { pos: Float32Array; nor: Float32Array; idx: Uint32Array; cover: [number, number, number] }
const C = new THREE.Vector3(0, 1.52, 0), HALF = 0.27, GAP = 0.8, TOP = 0.96, SPAN = 0.44, ARM = 1.02;
interface Lamp { angle: number; dir: THREE.Vector3; cam: THREE.OrthographicCamera; rt: THREE.RenderTarget; vp: N; dirW: N; head: THREE.Group; key: 'left' | 'right' | 'top' }

/** One body, three lamps, three different shadows. */
export class ShadowSculpture extends SpotExhibit {
  private world = new THREE.Group(); private body!: THREE.Mesh; private ghost!: THREE.Mesh; private stage = new THREE.Scene(); private lamps: Lamp[] = []; private client!: WorkerClient<Req, Net>; private cache = new Map<string, Promise<THREE.BufferGeometry>>(); private want = ''; private shown = ''; private fade = 1; private turn = 0; private last = '';
  constructor() {
    super({
      id: 'shadow-sculpture', wing: 'illusions', title: L('Три тени одного тела', 'Three shadows of one body'), category: 'exact', size: { w: 2, d: 2, h: 2.75 }, view: { x: 0, z: 2.1, look: 1.35 }, console: { x: 1.35, z: 1.15, rot: -0.5 }, spot: 0.12,
      card: {
        summary: L('Странный белый предмет освещён тремя лампами и отбрасывает три совершенно разные тени. Ни одна из них не говорит, какой он на самом деле.', 'A strange white object is lit by three lamps and casts three completely different shadows. None of them tells you what it is really like.'),
        change: L('Смените фигуру, поверните её маховичком или отведите одну из ламп: узнаваемая тень сразу расплывётся в кляксу.', 'Change the body, turn it with the hand wheel or swing one of the lamps aside: the familiar shadow melts into a blot at once.'),
        observe: L('Тень помнит только край предмета вдоль луча. Одинаковую тройку теней дают бесконечно много тел, здесь показано самое большое из них.', 'A shadow remembers only the outline along the ray. Infinitely many bodies cast the same three shadows; the one shown is the largest of them.'),
        math: L('Тело = пересечение трёх призм:\nF(x, y) < 0,  S(z, y) < 0,  T(x, z) < 0\nГраница: max(F, S, T) = 0\nНе всякая тройка возможна: в каждой\nстроке y нужны и F, и S', 'Body = intersection of three prisms:\nF(x, y) < 0,  S(z, y) < 0,  T(x, z) < 0\nSurface: max(F, S, T) = 0\nNot every trio is possible: each\nrow y needs both F and S'),
        limits: L('Лампы дают параллельный свет, как через линзу. У набора «МИР» буквы заполнены на 95 %: полностью такая тройка невозможна. Тени тела на самом себе не показаны.', 'The lamps give parallel light, as through a lens. In the set “МИР” the letters are filled to 95 %: the complete trio is impossible. Shadows of the body on itself are not shown.'),
      },
      params: {
        set: { type: 'enum', label: L('Фигура', 'Body'), default: 'zoo', options: [{ value: 'zoo', label: L('зверинец', 'menagerie') }, { value: 'cork', label: L('пробка', 'cork') }, { value: 'home', label: L('звезда', 'star') }, { value: 'love', label: L('сердце', 'heart') }, { value: 'mir', label: L('МИР', 'МИР') }] },
        turn: { type: 'number', label: L('Поворот', 'Turn'), min: -180, max: 180, default: 0, unit: '°', digits: 0 },
        left: { type: 'number', label: L('Лампа слева', 'Left lamp'), min: -60, max: 35, default: 0, unit: '°', digits: 0 },
        right: { type: 'number', label: L('Лампа справа', 'Right lamp'), min: -35, max: 60, default: 0, unit: '°', digits: 0 },
        top: { type: 'number', label: L('Лампа сверху', 'Top lamp'), min: -40, max: 40, default: 0, unit: '°', digits: 0 },
        spin: { type: 'bool', label: L('Крутить', 'Spin'), default: false },
      },
    });
  }
  protected async build(): Promise<void> {
    const k = this.kit(), lib = this.ctx.lib; this.markSpot(k); this.addKit(k, 'mark'); this.world.rotation.y = -Math.PI / 4; this.add(this.world);
    // ---- in the turned frame the screens lie at x = -GAP (left), z = -GAP (right) and y = TOP (table)
    const w = this.kit(), S = 1.36, mid = -GAP + S / 2, yc = TOP + S / 2; w.block('walnutGloss', S + 0.12, 0.07, S + 0.12, [mid, TOP - 0.075, mid], { bevel: 0.014 }); w.block('brass', S + 0.13, 0.01, S + 0.13, [mid, TOP - 0.088, mid], { bevel: 0.003 });
    w.block('marbleBlack', 0.74, 0.1, 0.74, [mid, 0, mid], { bevel: 0.014 }); w.block('walnutGloss', 0.62, TOP - 0.19, 0.62, [mid, 0.1, mid], { bevel: 0.012 }); for (const [x, z] of [[1, 0], [0, 1]]) { w.box('walnut', x ? 0.014 : 0.44, 0.52, x ? 0.44 : 0.014, [mid + x * 0.312, 0.5, mid + z * 0.312], { bevel: 0.005 }); } 
    for (const q of [w.at(mid, yc, -GAP - 0.016), w.at(-GAP - 0.016, yc, mid, 0, Math.PI / 2, 0)]) { q.box('walnutGloss', S + 0.02, S + 0.02, 0.02, [0, 0, -0.006], { bevel: 0.002 }); for (const s of [-1, 1]) { q.box('walnutGloss', 0.035, S + 0.07, 0.045, [s * (S / 2 + 0.0175), 0.0, 0.004], { bevel: 0.009, grain: 'y' }); } q.box('walnutGloss', S + 0.07, 0.035, 0.045, [0, S / 2 + 0.0175, 0.004], { bevel: 0.009, grain: 'x' }); }
    w.rod('brassDark', [-GAP - 0.05, 0.9, -GAP - 0.05], [-GAP - 0.05, 2.62, -GAP - 0.05], 0.018, 18); w.sphere('brass', 0.03, [-GAP - 0.05, 2.63, -GAP - 0.05], 18); w.tube('brassDark', [[-GAP - 0.05, 2.45, -GAP - 0.05], [-0.3, 2.62, -0.3], [0, 2.64, 0]], 0.012, { smooth: 20, sides: 12 }); this.addKit(w, 'cabinet', this.world);
    this.defer(this.ctx.physics.addStatic([{ kind: 'box', center: [0, 1, mid * Math.SQRT2], size: [1.5, 2, 1.4], quat: [0, 0, 0, 1] }], this.root.matrixWorld));
    // ---- lamps
    const ink = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); ink.colorNode = vec3(1); this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), ink); this.ghost.frustumCulled = false; this.ghost.scale.setScalar(HALF); this.stage.add(this.ghost);
    for (const key of ['left', 'right', 'top'] as const) {
      const cam = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 0.1, 4), rt = new THREE.RenderTarget(768, 768, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), q = this.kit();
      q.lathe('enamelGreen', [[0, 0.152], [0.02, 0.15], [0.05, 0.145], [0.062, 0.09], [0.07, 0.0], [0.085, -0.05], [0.088, -0.085], [0.08, -0.085]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); q.lathe('brass', [[0.083, -0.09], [0.094, -0.085], [0.094, -0.068], [0.086, -0.062]].reverse() as [number, number][], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); q.lathe(lib.glow(0xffe2b0, 3.2), [[0.08, -0.084], [0.05, -0.1], [0, -0.107]].reverse() as [number, number][], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36 });
      const head = new THREE.Group(); head.add(q.build(`lamp-${key}`)); this.world.add(head);
      if (key !== 'top') { const a = this.kit(); a.tube('brassDark', [[0, -0.07, 0.02], [0, -0.35, 0.02], [0, -0.61, 0.0], [0, -0.64, -0.08], [0, -0.64, -ARM + 0.3]], 0.012, { smooth: 30, sides: 12 }); a.lathe('brass', [[0.016, -0.09], [0.024, -0.08], [0.024, -0.055], [0.016, -0.045]], [0, 0, 0.02], { seg: 20 }); head.add(a.build('arm')); this.turnable(head, 0.13, key === 'left' ? L('отвести левую лампу', 'swing the left lamp') : L('отвести правую лампу', 'swing the right lamp'), (d) => { const p = this.def.params[key] as { min: number; max: number }; this.params.set(key, Math.min(p.max, Math.max(p.min, this.num(key) + (d * 40) / Math.PI))); }); }
      this.lamps.push({ key, angle: 0, dir: new THREE.Vector3(), cam, rt, vp: uniform(new THREE.Matrix4()), dirW: uniform(new THREE.Vector3(0, 1, 0)), head });
    }
    // ---- screens: each is lit by its own lamp, the shadow is looked up along the ray
    const paper = (l: Lamp): N => { const q = l.vp.mul(TSL.vec4(positionWorld, 1)), u = vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)), s = texture(l.rt.texture, u).r.mul(0.7).add(texture(l.rt.texture, u).level(float(2.2)).r.mul(0.3)), r = length(q.xy), spot = smoothstep(1.0, 0.93, r), inside = smoothstep(1.02, 1.0, max(q.x.abs(), q.y.abs())); const li = dot(normalWorld, l.dirW).max(0); return mix(vec3(0.09, 0.075, 0.06), vec3(1.0, 0.84, 0.6).mul(li).mul(1.05), spot.mul(inside).mul(s.oneMinus().mul(0.955).add(0.045))).mul(GLOW); };
    const flat = (l: Lamp, p: [number, number, number], r: [number, number, number]) => { const m = new THREE.MeshStandardNodeMaterial({ color: 0x16130f, roughness: 0.9 }); m.emissiveNode = paper(l); const s = new THREE.Mesh(new THREE.PlaneGeometry(S, S), m); s.position.set(...p); s.rotation.set(...r); this.world.add(s); };
    flat(this.lamps[1], [mid, yc, -GAP], [0, 0, 0]); flat(this.lamps[0], [-GAP, yc, mid], [0, Math.PI / 2, 0]); flat(this.lamps[2], [mid, TOP + 0.001, mid], [-Math.PI / 2, 0, 0]);
    // ---- the body
    const bm = new THREE.MeshStandardNodeMaterial({ color: 0xb9b1a0, roughness: 0.38 }); let e: N = vec3(0); for (const l of this.lamps) e = e.add(vec3(1, 0.86, 0.64).mul(dot(normalWorld, l.dirW).max(0).pow(1.5)).mul(0.2)); bm.emissiveNode = e.mul(vec3(0.85, 0.82, 0.76)).mul(GLOW); this.body = new THREE.Mesh(new THREE.BufferGeometry(), bm); this.body.castShadow = true; this.body.frustumCulled = false; this.body.position.copy(C); this.world.add(this.body);
    const r = this.kit(); r.rod('brass', [0, TOP, 0], [0, C.y, 0], 0.003, 10); r.lathe('brass', [[0.035, TOP + 0.001], [0.035, TOP + 0.006], [0.006, TOP + 0.014]], [0, 0, 0], { seg: 28 }); this.world.add(r.build('rod'));
    this.handWheel([0.5, TOP - 0.01, 0.16], L('повернуть фигуру', 'turn the body'), (d) => { let v = this.num('turn') + (d * 180) / Math.PI; if (v > 180) v -= 360; if (v < -180) v += 360; this.params.set('turn', v); }, 0.5, 0.055);
    this.client = new WorkerClient(() => new Worker(new URL('../../workers/illusions.worker.ts', import.meta.url), { type: 'module' })); await this.load(this.params.str('set'));
  }
  private async load(set: string): Promise<void> {
    this.want = set; let g = this.cache.get(set);
    if (!g) { g = this.client.run({ op: 'hull', set, n: Math.round(72 + 32 * Math.min(1, this.ctx.quality.simScale)) }).then((m) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); q.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((m.pos.length / 3) * 2), 2)); q.setIndex(new THREE.BufferAttribute(m.idx, 1)); return q; }); this.cache.set(set, g); }
    const geo = await g; if (this.want !== set) return; this.body.geometry = this.ghost.geometry = geo; this.shown = set; this.fade = 0.2; this.last = '';
  }
  protected onParam(k: string, v: ParamValue): void { if (k === 'set') { if (v === this.shown) this.want = this.shown; else void this.load(String(v)); } }
  protected tick(dt: number): void { if (this.params.bool('spin')) { let v = this.num('turn') + dt * 24; if (v > 180) v -= 360; this.params.set('turn', v); } }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-7 * dt), g = Math.PI / 180; let d = ((((this.num('turn') * g - this.turn + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; if (Math.abs(d) < 1e-4) d /= k; this.turn += d * k; this.fade += (1 - this.fade) * k; const s = HALF * Math.max(0.05, this.fade); this.body.rotation.y = this.ghost.rotation.y = this.turn; this.body.scale.setScalar(s); this.ghost.scale.setScalar(s);
    for (const l of this.lamps) { l.angle += (this.num(l.key) * g - l.angle) * k; const a = l.angle; if (l.key === 'left') l.dir.set(Math.cos(a), 0, Math.sin(-a)); else if (l.key === 'right') l.dir.set(Math.sin(a), 0, Math.cos(a)); else l.dir.set(Math.sin(a) * Math.SQRT1_2, Math.cos(a), -Math.sin(a) * Math.SQRT1_2); }
    const state = [this.turn, this.fade, ...this.lamps.map((l) => l.angle)].map((v) => v.toFixed(4)).join() + this.shown; if (state === this.last) return; this.last = state; this.world.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(this.world.matrixWorld).invert(), move = new THREE.Matrix4().makeTranslation(-C.x, -C.y, -C.z);
    const r = this.ctx.renderer, t0 = r.getRenderTarget(), m = r.getMRT(), au = r.autoClear, cc = r.getClearColor(new THREE.Color() as any).clone(), ca = r.getClearAlpha(); r.setMRT(null); r.autoClear = true; r.setClearColor(0x000000, 1);
    for (const l of this.lamps) { l.head.position.copy(C).addScaledVector(l.dir, l.key === 'top' ? 1.02 : ARM); l.head.rotation.set(0, 0, 0); if (l.key === 'top') l.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), l.dir); else l.head.rotation.y = Math.atan2(l.dir.x, l.dir.z); const c = l.cam; c.up.set(0, l.key === 'top' ? 0 : 1, l.key === 'top' ? -1 : 0); c.position.copy(l.dir).multiplyScalar(2); c.lookAt(0, 0, 0); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); r.setRenderTarget(l.rt); r.render(this.stage, c); (l.vp.value as THREE.Matrix4).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(move).multiply(inv); (l.dirW.value as THREE.Vector3).copy(l.dir).transformDirection(this.world.matrixWorld); }
    r.setRenderTarget(t0); r.setMRT(m); r.autoClear = au; r.setClearColor(cc, ca);
  }
  protected onDispose(): void { this.client?.dispose(); for (const l of this.lamps) l.rt.dispose(); for (const g of this.cache.values()) void g.then((q) => q.dispose()); }
}
