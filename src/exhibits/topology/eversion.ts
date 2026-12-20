import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { spine, stripTo, type Spine } from '../../science/eversion';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';

const { uniform, uv, select, mix, float, vec2, fract, fwidth, abs, smoothstep, min, faceDirection, normalLocal, transformNormalToView, normalize, varying } = TSL;
const TAU = Math.PI * 2, R = 0.66, CY = 1.86, NU = 132, NV = 44;
const STAGES = [L('складки', 'corrugate'), L('полюса навстречу', 'push the poles'), L('поворот', 'twist'), L('полюса наружу', 'pull the poles'), L('разглаживание', 'smooth out')];

/** A sphere turned inside out without a crease: Thurston's corrugations. */
export class Eversion extends Experiment {
  private pos!: THREE.BufferAttribute; private nor!: THREE.BufferAttribute; private mesh!: THREE.InstancedMesh; private ball = new THREE.Group(); private wheel!: THREE.Group; private needle!: THREE.Group;
  private s = 0; private dir = 1; private hold = 1.5; private spin = 0; private built = ''; private grid = uniform(1); private film = uniform(0); private screen!: Screen;
  private spines: Spine[] = []; private P = new Float32Array((NU + 1) * (NV + 3) * 3);

  constructor() {
    super({
      id: 'eversion', wing: 'topology', title: L('Выворачивание сферы', 'Turning a sphere inside out'), category: 'exact', size: { w: 2.4, d: 2.4, h: 3 }, sound: { kind: 'crystal', gain: 0.25, pitch: 0.7 }, console: { x: 1.4, z: 1.35, rot: -0.4 }, view: { x: -0.1, z: 2.9, look: 1.6 }, spot: 1,
      card: {
        summary: L('Сферу можно вывернуть наизнанку, не проколов и не сломав. Материалу разрешено проходить сквозь себя, но запрещено образовывать складки-изломы. Долгое время в это не верили даже математики.', 'A sphere can be turned inside out without a hole or a crease. The material may pass through itself, but it must never form a sharp fold. For a long time even mathematicians did not believe it.'),
        change: L('Крутите большое колесо: оно ведёт превращение вперёд и назад. Раздвиньте полосы, чтобы заглянуть внутрь. Сферу можно повернуть рукой, клавиша V перенесёт вас в её центр.', 'Turn the large wheel to run the change forwards and backwards. Open the strips to look inside. Turn the sphere by hand, press V to stand at its centre.'),
        observe: L('Сначала золото снаружи, в конце снаружи синева. Найдите хотя бы один острый излом: его нет ни в один момент. Экран показывает срез по экватору.', 'Gold is outside at the start, blue at the end. Try to find a single sharp crease: there is none at any moment. The screen shows the cut along the equator.'),
        math: L('Стивен Смейл, 1957: все погружения S² в R³\nрегулярно гомотопны, π₂(V₂(R³)) = 0.\nЗдесь способ Уильяма Тёрстона (1974):\nсфера из n гофрированных полос\nf(u, v, t),  ∂f/∂u × ∂f/∂v ≠ 0 при всех t\nОкружность на плоскости так не вывернуть:\nчисло оборотов +1 не переходит в −1.', 'Stephen Smale, 1957: all immersions of S²\nin R³ are regularly homotopic, π₂(V₂(R³)) = 0.\nThis is William Thurston\'s way (1974):\na sphere of n corrugated strips\nf(u, v, t),  ∂f/∂u × ∂f/∂v ≠ 0 for all t\nA circle in the plane cannot do it:\nturning number +1 never becomes −1.'),
        limits: L('Поверхность вычислена точно, сетка полос показана приближённо. Настоящая резина сквозь себя не проходит, поэтому опыт существует только в математике.', 'The surface is computed exactly, the mesh of strips approximates it. Real rubber cannot pass through itself, so this experiment exists only in mathematics.'),
      },
      params: {
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 1, default: 0.28, digits: 2 },
        strips: { type: 'number', label: L('Полос', 'Strips'), min: 4, max: 14, default: 8, step: 1, digits: 0 },
        open: { type: 'number', label: L('Раскрыть', 'Open up'), min: 0, max: 0.9, default: 0, digits: 2 },
        auto: { type: 'bool', label: L('Само', 'Automatic'), default: true },
        grid: { type: 'bool', label: L('Сетка', 'Grid'), default: true },
      },
    });
  }

  protected build(): void {
    const k = this.kit(); k.plinth(0.82, 0.42, [0, 0, 0], { body: 'marbleBlack', top: 'marbleWhite' });
    k.lathe('brass', [[0.42, 0.42], [0.42, 0.44], [0.3, 0.46], [0.12, 0.5], [0.07, 0.58], [0.055, 0.66], [0.075, 0.7], [0.11, 0.72], [0.13, 0.76], [0.13, 0.8], [0.1, 0.83], [0, 0.83]], [0, 0, 0], { seg: 56 });
    // the meridian ring with two levitation coils at the poles
    const rr = 1.06; k.torus('brass', rr, 0.02, [0, CY, 0], { r: [Math.PI / 2, 0, 0], seg: 120, sides: 14 }); k.torus('brassDark', rr - 0.032, 0.008, [0, CY, 0], { r: [Math.PI / 2, 0, 0], seg: 120, sides: 8 }); k.torus('brass', rr - 0.02, 0.008, [0, CY, 0], { seg: 120, sides: 10 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, big = i % 6 === 0; k.at(Math.cos(a) * (rr + 0.016), CY + Math.sin(a) * (rr + 0.016), 0, 0, 0, a - Math.PI / 2).box('steel', 0.0025, big ? 0.022 : 0.012, 0.012, [0, 0, 0.012], { bevel: 0 }); }
    for (const s of [-1, 1]) { const c = k.at(0, CY + s * rr, 0, s < 0 ? 0 : Math.PI, 0, 0); c.lathe('brassDark', [[0, -0.06], [0.07, -0.06], [0.1, -0.03], [0.1, 0.01], [0.085, 0.02]], [0, 0, 0], { seg: 40 }); for (let j = 0; j < 7; j++) c.torus('copper', 0.083 - j * 0.0035, 0.006, [0, 0.026 + j * 0.0105, 0], { seg: 40, sides: 8 }); c.cyl('steel', 0.045, 0.1, [0, 0.06, 0], { top: 0.018, seg: 28, bevel: 0.004 }); c.sphere(this.ctx.lib.glow(0x8fc8ff, 3), 0.012, [0, 0.112, 0], 14); }
    for (const s of [-1, 1]) { k.tube('brass', [[s * 0.1, 0.78, 0], [s * 0.45, 0.8, 0], [s * 0.86, 1.06, 0], [s * 1.0, 1.46, 0]], 0.019, { smooth: 30, sides: 12 }); k.sphere('brass', 0.034, [s * 1.0, 1.47, 0], 18); k.cable([s * 0.09, CY - rr - 0.04, -0.02], [s * 0.2, 0.46, -0.2], 0.08, 0.006); }
    // desk in front: wheel, stage dial, screen
    const d = k.at(0, 0, 0.98); d.cabinet(0.86, 0.72, 0.4, [0, 0, 0], { top: 'walnutGloss' });
    d.at(0.23, 0.72, -0.02).lathe('brass', [[0.04, 0], [0.04, 0.012], [0.014, 0.02], [0.014, 0.12], [0, 0.12]], [0, 0, 0], { seg: 24 });
    screenCase(d, 0.4, 0.225, [-0.19, 0.878, -0.06], [-0.42, 0, 0], { mat: 'walnut' });
    this.addKit(k);
    this.screen = new Screen(0.4, 0.225, 1600, 20); this.screen.mesh.position.set(-0.19, 0.878, 0.92); this.screen.mesh.rotation.x = -0.42; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const w = this.kit(); w.torus('brass', 0.115, 0.011, [0, 0, 0], { seg: 48, sides: 12 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; w.rod('brass', [0, 0, 0], [Math.cos(a) * 0.112, 0, Math.sin(a) * 0.112], 0.0055); } w.lathe('brassDark', [[0.026, -0.012], [0.03, 0], [0.024, 0.014], [0, 0.018]], [0, 0, 0], { seg: 24 }); w.lathe('walnutGloss', [[0.006, 0.01], [0.013, 0.02], [0.016, 0.045], [0.01, 0.066], [0, 0.07]], [0.112, 0, 0], { seg: 18 });
    this.wheel = w.build('wheel'); this.wheel.position.set(0.23, 0.845, 0.96); this.wheel.rotation.x = 0.35; this.add(this.wheel);
    this.turnable(this.wheel, 0.15, L('Колесо превращения', 'Wheel of change'), (a) => { this.params.set('auto', false); this.s = THREE.MathUtils.clamp(this.s + a * 0.3, 0, 5); this.clicks(); });
    this.ball.position.set(0, CY, 0); this.root.add(this.ball); const grip = new THREE.Object3D(); grip.position.set(0, CY, 0); this.root.add(grip); this.turnable(grip, R * 1.05, L('Повернуть сферу', 'Turn the sphere'), (a) => { this.spin = a * 14; this.ball.rotation.y += a; }, { reach: 3.4 });
    this.buildSphere(); this.needle = new THREE.Group();
    this.insideView = { label: L('Из центра сферы', 'From the centre'), fov: 88, update: (cam) => { const a = this.time * 0.16; cam.position.set(Math.sin(a) * 0.03, CY, Math.cos(a) * 0.03).applyMatrix4(this.root.matrixWorld); cam.up.set(0, 1, 0); cam.lookAt(this.root.localToWorld(new THREE.Vector3(Math.sin(a) * 2, CY + Math.sin(a * 0.7) * 0.8, Math.cos(a) * 2))); } };
  }
  private buildSphere(): void {
    const g = new THREE.BufferGeometry(), n = (NU + 1) * (NV + 1), q = new Float32Array(n * 2), idx: number[] = [];
    for (let i = 0, o = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { q[o++] = i / NU; q[o++] = j / NV; if (i < NU && j < NV) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } }
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('uv', new THREE.BufferAttribute(q, 2)); g.setIndex(idx);
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, clearcoat: 0.6, clearcoatRoughness: 0.12 }), out = faceDirection.greaterThan(0), U = uv();
    const c = vec2(U.x.mul(36), U.y.mul(8)), e = abs(fract(c.sub(0.5)).sub(0.5)).div(fwidth(c)), line = smoothstep(1.5, 0.5, min(e.x, e.y)).mul(this.grid), seam = smoothstep(0.012, 0.004, min(U.y, float(1).sub(U.y)));
    const gold = TSL.color(0xb9701c), blue = TSL.color(0x15306e); m.colorNode = mix(select(out, gold, blue), select(out, TSL.color(0x5a2c08), TSL.color(0x86a4d8)), line.mul(0.55).add(seam.mul(0.35)).clamp(0, 1)); m.metalnessNode = select(out, float(0.75), float(0.45)); m.roughnessNode = float(0.3);
    m.normalNode = normalize(varying(transformNormalToView(normalLocal))).mul(faceDirection); void this.film;
    this.mesh = new THREE.InstancedMesh(g, m, 14); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.ball.add(this.mesh); this.shape();
  }
  /** Recomputes one strip and places its copies. The axis of the mathematics (z) stands upright here. */
  private shape(): void {
    const n = Math.round(this.num('strips')), open = this.num('open'), key = `${this.s.toFixed(4)}|${n}|${open}`; if (key === this.built) return; this.built = key;
    const P = this.P, W = (NV + 3) * 3, S = this.spines; for (let i = 0; i <= NU; i++) { S[i] = spine((i / NU) * 2, this.s, n); for (let j = -1; j <= NV + 1; j++) stripTo(S[i], j / NV, n, P, i * W + (j + 1) * 3); }
    const A = this.pos.array as Float32Array, N = this.nor.array as Float32Array; let o = 0;
    for (let i = 0; i <= NU; i++) for (let j = 1; j <= NV + 1; j++) {
      const ii = i === 0 ? 1 : i === NU ? NU - 1 : i, c = ii * W + j * 3, a = i * W + j * 3, u0 = c - W, u1 = c + W, v0 = c - 3, v1 = c + 3;
      const ax = P[u1] - P[u0], ay = P[u1 + 1] - P[u0 + 1], az = P[u1 + 2] - P[u0 + 2], bx = P[v1] - P[v0], by = P[v1 + 1] - P[v0 + 1], bz = P[v1 + 2] - P[v0 + 2];
      let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      A[o] = P[a] * R; A[o + 1] = P[a + 2] * R; A[o + 2] = -P[a + 1] * R; N[o] = x; N[o + 1] = z; N[o + 2] = -y; o += 3;
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    const show = Math.max(1, Math.round(n * (1 - open))), M = new THREE.Matrix4(); this.mesh.count = show; for (let i = 0; i < show; i++) this.mesh.setMatrixAt(i, M.makeRotationY(((i - show / 2 + 0.5) / n) * TAU + Math.PI)); this.mesh.instanceMatrix.needsUpdate = true;
  }
  private last = 0;
  private clicks(): void { const n = Math.round(this.s * 12); if (n !== this.last) { this.last = n; this.ctx.audio.blip(this.wheel.getWorldPosition(new THREE.Vector3()), { freq: n % 12 ? 900 : 420, dur: 0.05, gain: 0.07, noise: true }); } }
  protected onParam(key: string, v: ParamValue): void { if (key === 'grid') this.grid.value = v ? 1 : 0; }
  protected onReset(): void { this.s = 0; this.dir = 1; this.hold = 1.5; this.spin = 0; this.ball.rotation.set(0, 0, 0); }
  protected getState(): unknown { return { s: +this.s.toFixed(3) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.s = THREE.MathUtils.clamp(v.s, 0, 5); }
  protected tick(dt: number): void {
    if (!this.params.bool('auto')) return; if (this.hold > 0) { this.hold -= dt; return; }
    this.s += this.dir * dt * this.num('speed'); if (this.s >= 5 || this.s <= 0) { this.s = THREE.MathUtils.clamp(this.s, 0, 5); this.dir = this.s >= 5 ? -1 : 1; this.hold = 2.5; }
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.spin *= Math.exp(-dt * 1.4); this.ball.rotation.y += this.spin * dt * 0.5 + (this.paused ? 0 : dt * 0.12); this.wheel.rotation.y = -this.s * 3.2; this.shape();
    this.screen.draw(dt, (g, W, H) => this.section(g, W, H), info.distance < 8);
  }
  private section(g: CanvasRenderingContext2D, W: number, H: number): void {
    const n = Math.round(this.num('strips')), sp = spine(1, this.s, n), p = [0, 0, 0], cx = H * 0.52, cy = H * 0.5, k = H * 0.33; g.lineJoin = 'round';
    const path = () => { g.beginPath(); for (let i = 0; i < n; i++) for (let j = 0; j < 48; j++) { stripTo(sp, j / 48, n, p, 0); const a = (i / n) * TAU, x = p[0] * Math.cos(a) + p[1] * Math.sin(a), y = -p[0] * Math.sin(a) + p[1] * Math.cos(a); if (i + j > 0) g.lineTo(cx + x * k, cy - y * k); else g.moveTo(cx + x * k, cy - y * k); } g.closePath(); };
    g.strokeStyle = INK.grid; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, k, 0, 7); g.stroke(); path(); g.strokeStyle = INK.amber; g.globalAlpha = 0.25; g.lineWidth = 9; g.stroke(); g.globalAlpha = 1; g.lineWidth = 2.6; g.stroke();
    const st = Math.min(4, Math.floor(this.s)); g.textAlign = 'left'; g.textBaseline = 'middle';
    STAGES.forEach((x, i) => { const y = H * (0.17 + i * 0.15), on = i === st; g.font = `${on ? 700 : 500} ${H * 0.072}px ${FONTS.sans}`; g.fillStyle = on ? INK.amber : 'rgba(223,233,220,.5)'; g.fillText(t(x), W * 0.6, y); g.fillStyle = on ? INK.amber : 'rgba(223,233,220,.2)'; const f = THREE.MathUtils.clamp(this.s - i, 0, 1); g.fillRect(W * 0.6, y + H * 0.052, W * 0.34 * f, 3); });
  }
}
