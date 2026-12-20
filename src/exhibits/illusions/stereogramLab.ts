import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { INK, Screen } from '../../visual/screen';
import { WorkerClient } from '../../workers/call';
import type { Req, StereoReq } from '../../workers/illusions.worker';
import { SpotExhibit } from './common';

const { uniform, vec2, vec3, texture, floor, fwidth, clamp, uv, length, smoothstep, abs, mix } = TSL;
const PX = 1600, PY = 900, W = 2.88, H = (W * PY) / PX, YC = 1.82;

/** A picture of nothing but dots, with a turning body hidden inside. */
export class StereogramLab extends SpotExhibit {
  private client!: WorkerClient<Req, { buffer: ArrayBuffer; ms: number }>; private tex!: THREE.DataTexture; private spare: ArrayBuffer | undefined; private busy = false; private yaw = 0.6; private clock = 0; private asked = ''; private wait = 0; private ms = 0; private help!: Screen; private sep = uniform(0.07); private dots = uniform(1); private warm = uniform(0); private train = 0;
  constructor() {
    super({
      id: 'stereogram', wing: 'illusions', title: L('Стереограмма', 'The stereogram'), category: 'exact', size: { w: 3.2, d: 0.6, h: 2.8 }, view: { x: 0, z: 3.3, look: 1.8 }, console: { x: 1.75, z: 1.5, rot: -0.45 }, spot: 0.15,
      card: {
        summary: L('На экране только повторяющийся узор. Но если смотреть сквозь него, вперёд выплывает объёмное тело, и оно поворачивается.', 'There is nothing but a repeating pattern on the screen. Yet if you look through it, a solid body floats out, and it turns.'),
        change: L('Нажмите V, чтобы экран занял всё поле зрения. Расслабьте глаза, пока две точки наверху не станут тремя. Не выходит: включите «Разминку» или уменьшите период.', 'Press V to let the screen fill your view. Relax your eyes until the two dots at the top become three. If it does not work, switch on “Warm-up” or reduce the period.'),
        observe: L('Переключите вид: предмет, карта глубины, стереограмма. Чем ближе точка тела, тем чаще повторяется узор в этом месте.', 'Switch the view: object, depth map, stereogram. The nearer a point of the body, the more tightly the pattern repeats there.'),
        math: L('Пара точек для глубины z:\ns(z) = E·(1 − μz) / (2 − μz)\nz = 0 дальний план, z = 1 ближний.\nВсе пары в строке красятся одинаково,\nесли точку видят оба глаза', 'Pair of dots for the depth z:\ns(z) = E·(1 − μz) / (2 − μz)\nz = 0 far plane, z = 1 near plane.\nEvery pair in a line gets one colour\nif both eyes can see the point'),
        limits: L('Алгоритм Тимблби, Инглиса и Уиттена (1994). Объём видят не все: для этого нужны два одинаково работающих глаза. Если глаза устали, сделайте перерыв.', 'Algorithm by Thimbleby, Inglis and Witten (1994). Not everyone can see the depth: it takes two eyes that work together. If your eyes get tired, take a break.'),
      },
      params: {
        object: { type: 'enum', label: L('Тело', 'Body'), default: 'knot', options: [{ value: 'knot', label: L('узел', 'knot') }, { value: 'heart', label: L('сердце', 'heart') }, { value: 'dino', label: L('ящер', 'dinosaur') }, { value: 'tesseract', label: L('тессеракт', 'tesseract') }, { value: 'text', label: L('надпись', 'text') }] },
        view: { type: 'enum', label: L('Вид', 'View'), default: 'stereo', options: [{ value: 'stereo', label: L('стерео', 'stereo') }, { value: 'depth', label: L('глубина', 'depth map') }, { value: 'object', label: L('предмет', 'object') }] },
        pattern: { type: 'enum', label: L('Узор', 'Pattern'), default: 'leaves', options: [{ value: 'leaves', label: L('листья', 'leaves') }, { value: 'colour', label: L('цветной', 'coloured') }, { value: 'bw', label: L('чёрно-белый', 'black-white') }, { value: 'waves', label: L('волны', 'waves') }] },
        period: { type: 'number', label: L('Период', 'Period'), min: 70, max: 190, step: 2, default: 124, unit: L('точек', 'px'), digits: 0 },
        depth: { type: 'number', label: L('Глубина', 'Depth'), min: 0.05, max: 0.5, default: 0.33, digits: 2 },
        dot: { type: 'number', label: L('Зерно', 'Grain'), min: 1, max: 6, step: 1, default: 2, digits: 0 },
        speed: { type: 'number', label: L('Вращение', 'Rotation'), min: 0, max: 40, default: 12, unit: '°/с', digits: 0 },
        guide: { type: 'bool', label: L('Две точки', 'Guide dots'), default: true },
        warmup: { type: 'bool', label: L('Разминка', 'Warm-up'), default: false },
      },
    });
  }
  protected async build(): Promise<void> {
    const k = this.kit(); this.markSpot(k); const y0 = YC - H / 2;
    k.block('marbleBlack', W + 0.3, 0.1, 0.42, [0, 0, 0], { bevel: 0.012 }); k.block('walnutGloss', W + 0.2, y0 - 0.17, 0.34, [0, 0.1, 0], { bevel: 0.01 }); k.block('walnutGloss', W + 0.28, 0.05, 0.4, [0, y0 - 0.1, 0], { bevel: 0.013 }); for (const s of [-1, 1]) { k.box('walnutGloss', 0.09, H + 0.12, 0.12, [s * (W / 2 + 0.045), YC, 0.04], { bevel: 0.02, grain: 'y' }); k.box('brass', 0.01, H, 0.02, [s * (W / 2 - 0.001), YC, 0.1], { bevel: 0.003 }); k.box('walnutGloss', W + 0.18, 0.09, 0.12, [0, YC + s * (H / 2 + 0.045), 0.04], { bevel: 0.02, grain: 'x' }); k.box('brass', W, 0.01, 0.02, [0, YC + s * (H / 2 - 0.001), 0.1], { bevel: 0.003 }); k.box('walnut', 0.62, y0 - 0.34, 0.014, [s * 1.1, (y0 - 0.17) / 2 + 0.1, 0.173], { bevel: 0.006 }); }
    k.box('enamelBlack', W, H, 0.03, [0, YC, 0.03], { bevel: 0 }); k.box('brass', 1.5, 0.48, 0.012, [0, 0.5, 0.172], { bevel: 0.004 }); k.collider('box', [0, 1.3, 0], [W + 0.3, 2.6, 0.44]); this.addKit(k);
    const first = new Uint8Array(PX * PY * 4); this.tex = new THREE.DataTexture(first, PX, PY, THREE.RGBAFormat, THREE.UnsignedByteType); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.flipY = false; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.magFilter = THREE.LinearFilter; this.tex.anisotropy = 8; this.tex.needsUpdate = true;
    // enlarged pixels keep hard edges: the blend between two texels is exactly one screen pixel wide
    const size = vec2(PX, PY), p = vec2(uv().x, uv().y.oneMinus()).mul(size), seam = floor(p.add(0.5)), q = seam.add(clamp(p.sub(seam).div(fwidth(p).max(1e-5)), -0.5, 0.5)).div(size), m = new THREE.MeshBasicNodeMaterial(); let c = texture(this.tex, q).rgb;
    const at = uv().sub(vec2(0.5, 0.945)).mul(vec2(W, H)), two = length(vec2(abs(at.x).sub(this.sep.mul(0.5)), at.y)), ew = fwidth(at.y), blob = smoothstep(ew, ew.negate(), two.sub(0.013)), plate = smoothstep(ew, ew.negate(), length(vec2(at.x.sub(clamp(at.x, this.sep.mul(-0.5), this.sep.mul(0.5))), at.y)).sub(0.034)); c = mix(c, mix(vec3(0.82, 0.78, 0.68), vec3(0.01), blob), plate.mul(this.dots));
    const gap = this.sep.mul(0.5), centre = vec2(uv().x.sub(0.5).mul(W), uv().y.sub(0.5).mul(H)), ring = (x: typeof gap) => { const r = length(centre.sub(vec2(x, 0))); return smoothstep(ew, ew.negate(), abs(r.sub(0.085)).sub(0.007)).add(smoothstep(ew, ew.negate(), r.sub(0.012))); }, inner = (x: typeof gap, s: number) => { const r = length(centre.sub(vec2(x.add(s), 0))); return smoothstep(ew, ew.negate(), abs(r.sub(0.05)).sub(0.005)); };
    const practice = mix(vec3(0.62, 0.58, 0.48), vec3(0.04, 0.06, 0.08), ring(gap).add(ring(gap.negate())).add(inner(gap, 0.006)).add(inner(gap.negate(), -0.006)).clamp(0, 1)); c = mix(c, practice, this.warm); m.colorNode = c.mul(GLOW).mul(0.8); const scr = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); scr.position.set(0, YC, 0.062); scr.name = 'stereogram'; this.add(scr);
    this.help = new Screen(1.44, 0.42, 900, 4); this.help.mesh.position.set(0, 0.5, 0.181); this.add(this.help.mesh);
    this.client = new WorkerClient(() => new Worker(new URL('../../workers/illusions.worker.ts', import.meta.url), { type: 'module' })); await this.request();
    this.insideView = { label: L('Экран во всё поле зрения', 'The screen fills the view'), fov: 45, update: (cam) => { const d = Math.max(H / 2 / Math.tan((22.5 * Math.PI) / 180), W / 2 / Math.tan((22.5 * Math.PI) / 180) / Math.max(0.5, cam.aspect)) * 1.015; cam.position.copy(this.root.localToWorld(new THREE.Vector3(0, YC, 0.062 + d))); cam.up.set(0, 1, 0); cam.lookAt(this.root.localToWorld(new THREE.Vector3(0, YC, 0.062))); } };
  }
  private get job(): Omit<StereoReq, 'buffer'> { const s = this.params; return { op: 'stereo', w: PX, h: PY, kind: s.str('object'), view: s.str('view') as StereoReq['view'], yaw: +this.yaw.toFixed(3), pitch: 0.22, t: s.str('object') === 'tesseract' ? +this.clock.toFixed(2) : 0, period: Math.round(this.num('period')), mu: this.num('depth'), pattern: s.str('pattern') as StereoReq['pattern'], dot: Math.round(this.num('dot')) }; }
  private async request(): Promise<void> {
    const job = this.job, key = JSON.stringify(job); if (this.busy || key === this.asked) return; this.busy = true; this.asked = key; const b = this.spare; this.spare = undefined;
    try { const r = await this.client.run({ ...job, buffer: b }, b ? [b] : []); this.ms = r.ms; const old = this.tex.image.data as Uint8Array; this.tex.image.data = new Uint8Array(r.buffer) as any; this.spare = old.buffer as ArrayBuffer; this.tex.needsUpdate = true; } catch (e) { console.warn('stereogram', e); } finally { this.busy = false; }
  }
  protected onParam(_k: string, _v: ParamValue): void { this.wait = 0; this.help?.invalidate(); if (_k === 'warmup') this.train = 0; }
  protected onReset(): void { this.yaw = 0.6; this.clock = 0; }
  protected getState(): unknown { return { y: +this.yaw.toFixed(2) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.y)) this.yaw = s.y; }
  protected tick(dt: number): void { const v = this.num('speed'); if (this.params.str('object') === 'text') { this.clock += (dt * v) / 12; this.yaw = Math.sin(this.clock * 0.5) * 0.5; return; } this.yaw = (this.yaw + (dt * v * Math.PI) / 180) % (Math.PI * 2); this.clock += (dt * v) / 12; }
  protected frame(dt: number, i: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-6 * dt), full = (this.num('period') / PX) * W, on = this.params.bool('warmup'); this.train += dt; this.warm.value += ((on ? 1 : 0) - this.warm.value) * k; const go = Math.min(1, (this.train % 16) / 12); this.sep.value = on ? 0.03 + (full - 0.03) * go : full; this.dots.value += ((this.params.bool('guide') && this.params.str('view') === 'stereo' && !on ? 1 : 0) - this.dots.value) * k;
    this.wait -= dt; if (this.wait <= 0 && i.distance < 9) { this.wait = 1 / 14; void this.request(); }
    this.help.draw(i.realDt, (g, w, h) => {
      const steps = [L('Нажмите V', 'Press V'), L('Смотрите вдаль, сквозь экран', 'Look far away, through it'), L('Две точки станут тремя', 'Two dots become three'), L('Держите взгляд, тело всплывёт', 'Hold your gaze, the body appears')]; g.textAlign = 'center';
      steps.forEach((s, n) => { const x = w * (0.125 + n * 0.25), y = h * 0.34, r = h * 0.1; g.strokeStyle = INK.amber; g.lineWidth = 3; g.strokeRect(x - w * 0.085, y - h * 0.22, w * 0.17, h * 0.42); g.fillStyle = INK.white; g.strokeStyle = INK.white;
        if (n === 0) { g.font = `700 ${h * 0.26}px sans-serif`; g.textBaseline = 'middle'; g.fillText('V', x, y); } else if (n === 1) { for (const e of [-1, 1]) { g.beginPath(); g.ellipse(x + e * w * 0.026, y + h * 0.12, w * 0.016, h * 0.035, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x + e * w * 0.026, y + h * 0.08); g.lineTo(x + e * w * 0.012, y - h * 0.18); g.stroke(); } g.strokeStyle = INK.teal; g.beginPath(); g.moveTo(x - w * 0.06, y); g.lineTo(x + w * 0.06, y); g.stroke(); }
        else if (n === 2) for (const e of [-1, 0, 1]) { g.globalAlpha = e ? 0.5 : 1; g.beginPath(); g.arc(x + e * w * 0.034, y, r * 0.42, 0, 7); g.fill(); g.globalAlpha = 1; } else { g.strokeStyle = INK.teal; g.lineWidth = 7; g.beginPath(); for (let a = 0; a <= 90; a++) { const u = (a / 90) * Math.PI * 2, q = r * (1.05 + 0.5 * Math.cos(3 * u)); const X = x + q * Math.cos(2 * u), Y = y + q * Math.sin(2 * u); if (a) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke(); }
        g.fillStyle = INK.text; g.font = `500 ${h * 0.062}px sans-serif`; g.textBaseline = 'alphabetic'; t(s).split(', ').length > 1 ? t(s).split(', ').forEach((q, j) => g.fillText(j ? q : `${n + 1}. ${q},`, x, h * (0.67 + j * 0.075))) : g.fillText(`${n + 1}. ${t(s)}`, x, h * 0.67); });
      g.fillStyle = 'rgba(220,235,220,.6)'; g.font = `400 ${h * 0.058}px sans-serif`; g.fillText(`${PX} × ${PY}  ·  ${t(L('расчёт кадра', 'frame computed in'))} ${this.ms.toFixed(0)} ${t(L('мс', 'ms'))}  ·  ${t(L('период', 'period'))} ${this.num('period').toFixed(0)}  ·  s(1) = ${Math.round((2 * this.num('period') * (1 - this.num('depth'))) / (2 - this.num('depth')))}`, w / 2, h * 0.91);
    }, i.distance < 7);
  }
  protected onDispose(): void { this.client?.dispose(); this.tex?.dispose(); this.help?.dispose(); }
}
