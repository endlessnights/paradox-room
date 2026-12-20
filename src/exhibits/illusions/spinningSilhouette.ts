import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { INK, Screen } from '../../visual/screen';
import { SpotExhibit } from './common';
import { crane } from './figurine';

const { uniform, vec2, vec3, texture, mix, smoothstep, abs, length, normalWorld, positionWorld, uv } = TSL;
const W = 1.36, H = 1.3, Y0 = 0.92, ZF = -0.52, TALL = 0.98, TAU = Math.PI * 2, CUES = ['none', 'shade', 'floor', 'near'];

/** A shadow has no front and no back: which way does the crane turn? */
export class SpinningSilhouette extends SpotExhibit {
  private bird = new THREE.Group(); private stage = new THREE.Scene(); private copy = new THREE.Group(); private ortho = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0.1, 8); private persp = new THREE.PerspectiveCamera(30, W / H, 0.1, 8); private rt!: THREE.RenderTarget; private a = 0.4; private shade = uniform(0); private floorU = uniform(0); private display!: Screen; private log: [number, number, number][] = []; private acc = 0; private keys: THREE.Object3D[] = []; private pitch = 0;
  constructor() {
    super({
      id: 'spinning-silhouette', wing: 'illusions', title: L('Куда кружится журавль?', 'Which way does the crane turn?'), category: 'exact', size: { w: 1.75, d: 1.7, h: 2.5 }, view: { x: 0, z: 2.35, look: 1.5 }, console: { x: 1.3, z: 0.75, rot: -0.35 }, spot: 0.25,
      card: {
        summary: L('За экраном кружится бронзовый журавль, и видна только его тень. Одним кажется, что он кружится по часовой стрелке, другим против, и картина может внезапно смениться.', 'A bronze crane spins behind the screen, and only its shadow is visible. Some see it turn clockwise, others anticlockwise, and the impression can suddenly flip.'),
        change: L('Отметьте кнопками A и B, что видит каждый из вас. Потом включите подсказку: светотень, пол или близкую лампу.', 'Let two people record with the buttons A and B what each of them sees. Then switch on a cue: shading, floor or a near lamp.'),
        observe: L('Без подсказки ответы расходятся, с подсказкой совпадают. Обойдите экран: там видно, как журавль крутится на самом деле.', 'Without a cue the answers differ, with a cue they agree. Walk round the screen to see how the crane really turns.'),
        math: L('Тень от параллельных лучей:\nX = x, Y = y, глубина z пропала.\nx = r·cos(ωt + φ)\nПри −ω и −φ\nполучается та же самая тень', 'Shadow in parallel light:\nX = x, Y = y, depth z is lost.\nx = r·cos(ωt + φ)\nWith −ω and −φ\nthe shadow is exactly the same'),
        limits: L('Тень считается отдельно от света зала. Подсказка «пол» работает, потому что мозг предпочитает смотреть на пол сверху.', 'The shadow is computed separately from the light of the hall. The cue “floor” works because the brain prefers to see a floor from above.'),
      },
      params: {
        cue: { type: 'enum', label: L('Подсказка', 'Cue'), default: 'none', options: [{ value: 'none', label: L('никакой', 'none') }, { value: 'shade', label: L('светотень', 'shading') }, { value: 'floor', label: L('пол', 'floor') }, { value: 'near', label: L('лампа рядом', 'near lamp') }] },
        dir: { type: 'enum', label: L('На деле', 'In truth'), default: 'ccw', options: [{ value: 'ccw', label: L('против', 'anticlockw.') }, { value: 'cw', label: L('по часовой', 'clockwise') }] },
        speed: { type: 'number', label: L('Оборотов', 'Turns'), min: 2, max: 20, default: 9, unit: L('в мин', 'per min'), digits: 0 },
        a: { type: 'bool', label: L('A: по часовой', 'A: clockwise'), default: false },
        b: { type: 'bool', label: L('B: по часовой', 'B: clockwise'), default: true },
        truth: { type: 'bool', label: L('Вся правда', 'Show truth'), default: false },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.markSpot(k); const lib = this.ctx.lib;
    k.block('marbleBlack', W + 0.36, 0.08, 1.5, [0, 0, -0.42], { bevel: 0.012 }); k.block('walnutGloss', W + 0.26, Y0 - 0.2, 1.36, [0, 0.08, -0.42], { bevel: 0.01 }); k.block('brass', W + 0.28, 0.012, 1.38, [0, Y0 - 0.12, -0.42], { bevel: 0.003 }); k.block('walnutGloss', W + 0.34, 0.05, 1.46, [0, Y0 - 0.108, -0.42], { bevel: 0.012 });
    for (const s of [-1, 1]) k.box('walnut', 0.4, 0.44, 0.012, [s * 0.46, 0.4, 0.263], { bevel: 0.005 });
    // proscenium
    const yc = Y0 + H / 2, zs = 0.14; for (const s of [-1, 1]) { k.box('walnutGloss', 0.11, H + 0.2, 0.1, [s * (W / 2 + 0.055), yc + 0.03, zs], { bevel: 0.014, grain: 'y' }); k.lathe('brass', [[0.02, 0], [0.034, 0.012], [0.02, 0.03], [0.03, 0.05], [0.012, 0.075], [0, 0.08]], [s * (W / 2 + 0.055), Y0 + H + 0.2, zs], { seg: 24 }); k.box('brass', 0.008, H, 0.016, [s * (W / 2 + 0.002), yc, zs + 0.05], { bevel: 0.002 }); }
    k.box('walnutGloss', W + 0.3, 0.13, 0.14, [0, Y0 + H + 0.125, zs], { bevel: 0.018, grain: 'x' }); k.box('brass', W, 0.008, 0.016, [0, Y0 + H + 0.052, zs + 0.05], { bevel: 0.002 }); k.label(L('КУДА ОН КРУЖИТСЯ?', 'WHICH WAY DOES IT TURN?'), [0, Y0 + H + 0.125, zs + 0.0712], 0.055, { font: 'serif', weight: 700 }); k.box('walnutGloss', W, 0.06, 0.1, [0, Y0 - 0.02, zs], { bevel: 0.01 });
    for (const s of [-1, 1]) k.surface('velvet', (u0, v) => { const u = s < 0 ? u0 : 1 - u0, g = u * 0.2, pinch = 1 - 0.55 * Math.exp(-(((v - 0.42) / 0.18) ** 2)), x = W / 2 - g * pinch; return [s * x, Y0 + 0.01 + v * (H + 0.02), zs - 0.03 + Math.sin(u * 22 + v * 1.5) * 0.016 * pinch]; }, 60, 40, [0.4, 1.6]); for (const s of [-1, 1]) k.tube('gold', [[s * (W / 2 + 0.002), Y0 + H * 0.45, zs + 0.0], [s * (W / 2 - 0.05), Y0 + H * 0.42, zs + 0.02], [s * (W / 2 - 0.105), Y0 + H * 0.45, zs - 0.0]], 0.008, { smooth: 14 });
    k.surface('velvet', (u, v0) => { const v = 1 - v0, x = (u - 0.5) * W, d = 0.1 + 0.05 * Math.abs(Math.cos(u * Math.PI * 5)); return [x, Y0 + H + 0.06 - v * d, zs + 0.012 + Math.sin(u * 110) * 0.009]; }, 180, 4, [2.6, 0.3]);
    // lamp with a condenser behind the figure
    const zl = -1.02; k.rod('brassDark', [0, Y0 - 0.06, zl], [0, yc - 0.18, zl], 0.014, 14); k.lathe('brass', [[0.07, 0], [0.07, 0.01], [0.02, 0.025]], [0, Y0 - 0.058, zl], { seg: 28 }); const q = k.at(0, yc, zl, Math.PI / 2, 0, 0); q.lathe('enamelGreen', [[0.03, -0.2], [0.06, -0.19], [0.075, -0.12], [0.1, -0.1], [0.17, 0.0], [0.185, 0.02], [0.185, 0.06], [0.175, 0.06]], [0, 0, 0], { seg: 48 }); q.lathe('brass', [[0.18, 0.055], [0.192, 0.06], [0.192, 0.075], [0.17, 0.078]], [0, 0, 0], { seg: 48 }); q.lathe(lib.glow(0xffd9a0, 2.4), [[0.172, 0.062], [0.12, 0.088], [0.06, 0.1], [0, 0.104]], [0, 0, 0], { seg: 40 });
    k.lathe('brass', [[0.3, Y0 - 0.058], [0.3, Y0 - 0.045], [0.285, Y0 - 0.038]], [0, 0, ZF], { seg: 64 }); k.collider('box', [0, 1.2, -0.42], [W + 0.36, 2.4, 1.5]); this.addKit(k);
    // the crane itself
    const b = this.kit(); crane(b, 'copper', 'brassDark'); const body = b.build('crane'); body.scale.setScalar(TALL); const d = this.kit(); d.lathe('marbleBlack', [[0.28, -0.03], [0.28, -0.004], [0.272, 0], [0, 0]], [0, 0, 0], { seg: 64 }); for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; d.cyl('brass', 0.008, 0.004, [Math.cos(a) * 0.25, 0.001, Math.sin(a) * 0.25], { seg: 14 }); } this.bird.add(body, d.build('turntable')); this.bird.position.set(0, Y0 + 0.002, ZF); this.add(this.bird);
    // the same crane in the world of shadows
    const ink = new THREE.MeshBasicNodeMaterial(), n = normalWorld, l = vec3(-0.45, 0.75, 0.6).normalize(); ink.colorNode = mix(vec3(0.0), vec3(0.5, 0.17, 0.055).mul(TSL.dot(n, l).mul(0.5).add(0.5).pow(1.7)).add(vec3(0.012, 0.01, 0.02)).add(vec3(1, 0.85, 0.6).mul(n.z.max(0).oneMinus().pow(3).mul(0.2))), this.shade);
    body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const c = new THREE.Mesh(m.geometry, ink); c.scale.setScalar(TALL); c.frustumCulled = false; this.copy.add(c); } });
    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true }), fp = TSL.positionLocal.xz, r = length(fp), ring = smoothstep(0.006, 0.002, abs(r.sub(0.4))).add(smoothstep(0.004, 0.001, abs(r.sub(0.27)))), chk = smoothstep(0.48, 0.52, TSL.fract(TSL.atan(fp.y, fp.x).mul(12 / TAU)).sub(0.5).abs().mul(2)).mul(smoothstep(0.27, 0.272, r)).mul(smoothstep(0.4, 0.398, r)); fm.colorNode = vec3(0.12, 0.05, 0.02); fm.opacityNode = ring.add(chk.mul(0.55)).add(smoothstep(0.4, 0.398, r).mul(0.16)).clamp(0, 1).mul(this.floorU); const disc = new THREE.CircleGeometry(0.42, 72); disc.rotateX(-Math.PI / 2); const fl = new THREE.Mesh(disc, fm); fl.position.y = -0.002; this.copy.add(fl); this.stage.add(this.copy);
    this.rt = new THREE.RenderTarget(1088, 1040, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const paper = uv(), warm = mix(vec3(1.0, 0.75, 0.42), vec3(0.75, 0.36, 0.12), smoothstep(0.1, 0.85, length(paper.sub(vec2(0.5, 0.52)).mul(vec2(1.1, 1))))), weave = TSL.sin(positionWorld.y.mul(2600)).mul(0.012).add(1), tx = texture(this.rt.texture, vec2(paper.x, paper.y.oneMinus()));
    const sm = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, color: 0x14110d, side: THREE.DoubleSide }); sm.emissiveNode = mix(tx.rgb, warm.mul(weave), tx.a.oneMinus()).mul(GLOW).mul(0.95); const scr = new THREE.Mesh(new THREE.PlaneGeometry(W, H), sm); scr.position.set(0, yc, zs - 0.05); this.add(scr);
    // two voters and their record
    this.display = new Screen(0.56, 0.2, 1400, 6); this.display.mesh.position.set(0, 0.46, 0.272); this.add(this.display.mesh); const f = this.kit(); f.box('brass', 0.6, 0.24, 0.01, [0, 0.46, 0.264], { bevel: 0.003 }); this.addKit(f, 'display-frame');
    (['a', 'b'] as const).forEach((key, i) => { const s = i ? 1 : -1, g = new THREE.Group(), m = this.kit(); m.lathe('brass', [[0.062, 0], [0.062, 0.008], [0.05, 0.014], [0.05, 0.006]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); g.add(m.build('ring')); const c = this.kit(); c.lathe(i ? 'enamelBlue' : 'enamelRed', [[0.047, 0], [0.047, 0.02], [0.04, 0.027], [0, 0.029]], [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 40 }); c.label(key.toUpperCase(), [0, 0, 0.0296], 0.05, { font: 'serif', weight: 700, color: '#f4ead2' }); const cap = c.build('cap'); g.add(cap); this.keys.push(cap); g.position.set(s * 0.46, 0.46, 0.27); this.add(g); this.touch({ object: g, radius: 0.08, cursor: 'press', hint: () => (this.params.bool(key) ? L('вижу: против часовой', 'I see: anticlockwise') : L('вижу: по часовой', 'I see: clockwise')), onPress: () => { cap.position.z = -0.012; this.params.set(key, !this.params.bool(key)); } }); });
    this.persp.position.set(0, 0.62, 1.15);
  }
  protected onParam(_k: string, _v: ParamValue): void { this.display?.invalidate(); }
  protected onReset(): void { this.a = 0.4; this.log = []; }
  protected getState(): unknown { return { a: +this.a.toFixed(2) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.a)) this.a = s.a; }
  protected tick(dt: number): void { const s = this.params.str('dir') === 'cw' ? 1 : -1; this.a = (this.a - s * dt * (this.num('speed') / 60) * TAU) % TAU; if ((this.acc += dt) > 0.2) { this.acc = 0; this.log.push([s, this.params.bool('a') ? 1 : -1, this.params.bool('b') ? 1 : -1]); if (this.log.length > 150) this.log.shift(); } }
  protected frame(dt: number, i: FrameInfo): void {
    this.hold(dt); this.bird.rotation.y = this.copy.rotation.y = this.a; for (const c of this.keys) c.position.z += (0 - c.position.z) * (1 - Math.exp(-9 * dt)); const cue = CUES.indexOf(this.params.str('cue')), k = 1 - Math.exp(-5 * dt), to = (u: { value: number }, v: number) => { u.value += (v - u.value) * k; }; to(this.shade, cue === 1 ? 1 : 0); to(this.floorU, cue === 2 ? 1 : 0); this.pitch += ((cue === 2 ? 0.3 : 0) - this.pitch) * k;
    const c = this.ortho, p = this.pitch; c.position.set(0, 0.5 + Math.sin(p) * 2.5, Math.cos(p) * 2.5); c.lookAt(0, 0.5, 0); const low = -0.5 - 0.06 - 0.13 * Math.sin(p) * 1.0; c.bottom = low; c.top = low + H; c.updateProjectionMatrix(); const q = this.persp; q.fov = 58; q.aspect = W / H; q.position.set(0, 0.45, 1.12); q.lookAt(0, 0.5, 0); q.updateProjectionMatrix();
    const r = this.ctx.renderer, t0 = r.getRenderTarget(), m = r.getMRT(), au = r.autoClear, cc = r.getClearColor(new THREE.Color() as any).clone(), ca = r.getClearAlpha(); r.setMRT(null); r.autoClear = true; r.setClearColor(0x000000, 0); r.setRenderTarget(this.rt); r.render(this.stage, cue === 3 ? q : c); r.setRenderTarget(t0); r.setMRT(m); r.autoClear = au; r.setClearColor(cc, ca);
    this.display.draw(i.realDt, (g, w, h) => {
      const show = this.params.bool('truth'), rows: [string, string, number][] = [['A', INK.red, 1], ['B', INK.blue, 2], [show ? t(L('правда', 'truth')) : '?', INK.amber, 0]]; g.font = `600 ${h * 0.13}px sans-serif`; g.textBaseline = 'middle';
      rows.forEach(([name, col, j], n) => { const y = h * (0.2 + n * 0.25), x0 = w * 0.17, x1 = w * 0.97; g.fillStyle = col; g.textAlign = 'left'; g.fillText(name, w * 0.03, y); g.strokeStyle = INK.grid; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); if (j === 0 && !show) return; g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); this.log.forEach((e, x) => { const X = x1 - ((this.log.length - 1 - x) / 150) * (x1 - x0), Yy = y - e[j] * h * 0.07; if (x) g.lineTo(X, Yy); else g.moveTo(X, Yy); }); g.stroke(); g.lineWidth = 1; });
      const n = this.log.length, same = n ? Math.round((100 * this.log.filter((e) => e[1] === e[2]).length) / n) : 0; g.fillStyle = INK.text; g.textAlign = 'center'; g.font = `500 ${h * 0.11}px sans-serif`; g.fillText(`${t(L('A и B согласны', 'A and B agree'))}: ${same} %    ${t(L('вверх: по часовой', 'up: clockwise'))}`, w / 2, h * 0.91);
    }, i.distance < 8);
  }
  protected onDispose(): void { this.rt?.dispose(); this.display?.dispose(); }
}
