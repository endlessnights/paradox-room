import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import { INK, Screen, screenCase } from '../../visual/screen';
import type { FrameInfo, L10n, ParamValue } from '../../core/types';
import { formatFixed, fromNum, parseFixed, toNum } from '../../science/deepZoom';
import { big, julia, WHEEL_PARAM, Wheel } from './common';
import { DEEPEST, DeepView, WIDEST } from './deepView';

const W = 3.24, H = 2.16, CY = 1.86, Z = -0.17;
/** Centres of tiny copies of the whole set, found by computing the period of a window and solving for the centre. */
const PLACES: Record<string, [string, string, number]> = {
  rosette: ['-0.746785627572092754468191191363854793', '0.111727429565925721226170176600631439', 4e-29],
  needle: ['-1.768443675594224076306625076676731647', '0.003660684645547078755011137906672841', 1.6e-29],
  knots: ['-1.250721973412387198646231313982669871', '0.020152651230311920282827249978285878', 1.2e-27],
  star: ['-0.745753737282299128449933167584843588', '0.112817363181958803842489884156281227', 1.3e-28],
  elephants: ['0.275836870820180591543370687673851428', '0.006682550810907572619696509764666650', 1.6e-28],
};
/** Things to compare the size of the whole set with, in metres. */
const THINGS: [number, L10n][] = [
  [3, L('эта картина', 'this picture')], [60, L('дом', 'a house')], [330, L('Эйфелева башня', 'the Eiffel tower')], [8800, L('Эверест', 'Mount Everest')], [4e5, L('Швейцария', 'Switzerland')], [1.27e7, L('Земля', 'the Earth')], [3.8e8, L('путь до Луны', 'the way to the Moon')], [1.4e9, L('Солнце', 'the Sun')], [3e11, L('орбита Земли', 'the orbit of the Earth')],
  [9e12, L('орбита Нептуна', 'the orbit of Neptune')], [4e16, L('путь до ближайшей звезды', 'the way to the nearest star')], [4e18, L('Плеяды от нас', 'the way to the Pleiades')], [1e21, L('Млечный Путь', 'the Milky Way')], [2.4e22, L('путь до Андромеды', 'the way to Andromeda')], [5e24, L('сверхскопление Ланиакея', 'the Laniakea supercluster')], [8.8e26, L('видимая Вселенная', 'the visible universe')],
];

/** A wall picture of the Mandelbrot set that can be enlarged 10^30 times. */
export class Mandelbrot extends Experiment {
  private deep!: DeepView; private wheel = new Wheel('night'); private panel!: THREE.Mesh; private screen!: Screen; private crank = new THREE.Group(); private pin!: THREE.Group; private flying = 0; private from = { x: 0, y: 0, r: 1.25 }; private pace = 0; private down = { u: 0, v: 0, moved: 0, on: false }; private seen = -1; private pull = { f: 0, u: 0, v: 0 }; private warn = 0; private idle = 0;

  /** Frames drawn at any distance, so that the panel is never black from across the hall. */
  private first = 300;

  constructor() {
    super({
      id: 'mandelbrot', wing: 'fractals', title: L('Множество Мандельброта', 'The Mandelbrot set'), category: 'exact', size: { w: 3.7, d: 0.9, h: 3.2 }, console: { x: 1.75, z: 1.35, rot: -0.45 }, view: { x: -0.1, z: 2.5, look: 1.72 }, spot: 0, sound: { kind: 'deep', gain: 0.25, pitch: 0.8 },
      card: {
        summary: L('Карта всех чисел c, для которых повторение «возведи в квадрат и прибавь c» не убегает в бесконечность. Короткое правило рисует границу, которую нельзя рассмотреть до конца.', 'A map of all numbers c for which “square it and add c”, repeated for ever, does not run away to infinity. This short rule draws a border that can never be seen to the end.'),
        change: L('Колесо мыши над картиной приближает, перетаскивание двигает, латунный штурвал погружает плавно. Выберите место и нажмите «Погружение». Щелчок по картине передаёт точку соседнему зеркалу Жюлиа.', 'The mouse wheel above the picture zooms, dragging moves it, the brass wheel dives smoothly. Choose a place and press Dive. A click on the picture sends that point to the Julia mirror next to it.'),
        observe: L('На дне каждого погружения ждёт крошечная копия всего множества. По дороге узор удваивается: сначала две спирали, потом четыре, восемь, шестнадцать.', 'At the bottom of every dive waits a tiny copy of the whole set. On the way the pattern doubles: two spirals first, then four, eight, sixteen.'),
        math: L('z′ = z² + c, начиная с z = 0\nЧёрное: |z| остаётся ≤ 2 навсегда\nЦвет: сколько шагов до побега\nСосед c + δ: ε′ = 2Zε + ε² + δ\n(Z: одна точная орбита на картину)', 'z′ = z² + c, starting from z = 0\nBlack: |z| stays ≤ 2 for ever\nColour: how many steps to escape\nNeighbour c + δ: ε′ = 2Zε + ε² + δ\n(Z: one exact orbit per picture)'),
        limits: L('Обычные 32-битные числа видеокарты сдаются при увеличении в сто тысяч раз, 64-битные около 10¹³. Здесь одна орбита считается с 60 знаками, а пиксели хранят лишь отличие от неё, поэтому доступно 10³⁰. Дальше сами отличия становятся меньше, чем умеет записать 32-битное число. Число шагов конечно: чёрным бывает и то, что убежало бы позже. Цвета условны.', 'The ordinary 32-bit numbers of a graphics chip give up at a magnification of a hundred thousand, 64-bit numbers near 10¹³. Here one orbit is computed with 60 digits and the pixels store only their difference from it, which allows 10³⁰. Beyond that the differences themselves become smaller than a 32-bit number can hold. The number of steps is finite, so some black points would escape later. The colours are free.'),
      },
      params: {
        place: { type: 'enum', label: L('Место', 'Place'), default: 'rosette', options: [{ value: 'rosette', label: L('розетка', 'rosette') }, { value: 'needle', label: L('игла', 'needle') }, { value: 'knots', label: L('узлы', 'knots') }, { value: 'star', label: L('звезда', 'star') }, { value: 'elephants', label: L('слоны', 'elephants') }] },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0.2, max: 3, default: 1, unit: '×', digits: 1 },
        detail: { type: 'number', label: L('Шаги', 'Steps'), min: 0.2, max: 2.5, default: 1, unit: '×', digits: 2 },
        colours: WHEEL_PARAM('night'),
        bands: { type: 'number', label: L('Полосы', 'Bands'), min: 0.3, max: 6, default: 2.2, digits: 1 },
        shift: { type: 'number', label: L('Сдвиг цвета', 'Colour shift'), min: 0, max: 1, default: 0, digits: 2 },
        relief: { type: 'number', label: L('Рельеф', 'Relief'), min: 0, max: 1, default: 0.6, digits: 2 },
        dive: { type: 'action', label: L('Погружение', 'Dive') },
        whole: { type: 'action', label: L('Всё целиком', 'The whole') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), q = Math.min(1, Math.max(0.6, this.ctx.quality.simScale));
    this.deep = new DeepView(this.ctx.renderer, Math.round((1020 * q) / 4) * 4, Math.round((680 * q) / 4) * 4, this.wheel);
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x020203, roughness: 0.85, specularIntensity: 0 }), uv = TSL.uv(), px = TSL.fwidth(uv).mul(0.25); let c = this.deep.colour(uv.add(px)); for (const [a, b] of [[-1, 1], [1, -1], [-1, -1]]) c = c.add(this.deep.colour(uv.add(px.mul(TSL.vec2(a, b))))); m.emissiveNode = c.mul(0.25).mul(GLOW).mul(0.95);
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); this.panel.position.set(0, CY, Z); this.add(this.panel);
    // moulded frame
    const prof: [number, number, number, 'brass' | 'walnutGloss' | 'walnut' | 'brassDark'][] = [[0, 0.018, 0.03, 'brass'], [0.018, 0.055, 0.055, 'walnutGloss'], [0.073, 0.012, 0.07, 'brassDark'], [0.085, 0.075, 0.085, 'walnut'], [0.16, 0.016, 0.065, 'brass']];
    for (const [a, w, d, mat] of prof) for (const s of [-1, 1]) { k.box(mat, W + 2 * (a + w), w, d, [0, CY + s * (H / 2 + a + w / 2), Z - 0.05 + d / 2], { bevel: 0.006 }); k.box(mat, w, H + 2 * a, d, [s * (W / 2 + a + w / 2), CY, Z - 0.05 + d / 2], { bevel: 0.006 }); }
    k.box('walnut', W + 0.34, H + 0.34, 0.05, [0, CY, Z - 0.06], { bevel: 0.004 }); for (const x of [-1, 1]) for (const y of [-1, 1]) { k.lathe('brass', [[0, 0], [0.05, 0], [0.056, 0.01], [0.04, 0.022], [0.03, 0.02], [0.016, 0.032], [0, 0.036]], [x * (W / 2 + 0.12), CY + y * (H / 2 + 0.12), Z + 0.035], { r: [Math.PI / 2, 0, 0], seg: 40 }); }
    // console table under the picture with read-out and hand wheel
    k.cabinet(W + 0.1, 0.56, 0.42, [0, 0, 0.0], { body: 'walnut', top: 'marbleBlack', trim: 'brass' }); this.contact(0, 0, W + 0.2, 0.5);
    const d = k.at(-0.28, 0.63, 0.1, -0.75); d.box('brassDark', 1.5, 0.225, 0.02, [0, 0, -0.035], { bevel: 0.006 }); screenCase(d, 1.44, 0.17, [0, 0, 0], [0, 0, 0], { mat: 'brassDark', depth: 0.03 }); this.screen = new Screen(1.44, 0.17, 1250, 12); this.screen.mesh.position.set(-0.28, 0.63, 0.1); this.screen.mesh.rotation.x = -0.75; this.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    k.lathe('brass', [[0, 0], [0.07, 0], [0.075, 0.012], [0.05, 0.03], [0.026, 0.05], [0.024, 0.11], [0, 0.11]], [1.25, 0.6, 0.0], { seg: 40 }); k.box('brass', 0.07, 0.07, 0.11, [1.25, 0.73, 0.04], { bevel: 0.01 }); this.addKit(k);
    const w = this.kit(); w.torus('walnutGloss', 0.12, 0.013, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 64, sides: 14 }); w.torus('brass', 0.12, 0.0135, [0, 0, 0.001], { r: [Math.PI / 2, 0, 0], seg: 64, sides: 4 }); w.cyl('brass', 0.026, 0.04, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 28, bevel: 0.004 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); w.rod('brass', [x * 0.02, y * 0.02, 0], [x * 0.112, y * 0.112, 0], 0.005, 10); w.rod('walnutGloss', [x * 0.125, y * 0.125, 0], [x * 0.165, y * 0.165, 0], 0.009, 12); w.sphere('walnutGloss', 0.0115, [x * 0.168, y * 0.168, 0], 12); }
    this.crank.position.set(1.25, 0.76, 0.13); this.crank.rotation.x = -0.35; this.crank.add(w.build('wheel')); this.add(this.crank);
    this.turnable(this.crank, 0.19, L('Штурвал: глубже или выше', 'Wheel: deeper or higher'), (a) => { this.touched(); this.crank.rotation.z -= a; this.pull = { f: this.pull.f + a * 0.35, u: 0, v: 0 }; }, { step: 0.5 });
    // the point given to the Julia set
    this.pin = new THREE.Group(); const p = this.kit(); p.torus('brass', 0.02, 0.0028, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 36, sides: 8 }); p.sphere(this.ctx.lib.glow(0xff5a20, 2.5), 0.0055, [0, 0, 0], 14); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, x = Math.cos(a), y = Math.sin(a); p.rod('brass', [x * 0.02, y * 0.02, 0], [x * 0.034, y * 0.034, 0], 0.0018, 8); } this.pin.add(p.build('pin')); this.add(this.pin);
    const hit = (ray: THREE.Ray): [number, number] | null => { const g = this.panel.worldToLocal(ray.origin.clone()), e = this.panel.worldToLocal(ray.origin.clone().add(ray.direction)).sub(g); if (e.z >= -1e-6) return null; g.addScaledVector(e, -g.z / e.z); return [g.x / (W / 2), g.y / (H / 2)]; };
    this.touch({ object: this.panel, box: new THREE.Box3(new THREE.Vector3(-W / 2, -H / 2, -0.02), new THREE.Vector3(W / 2, H / 2, 0.02)), cursor: 'grab', hint: L('Колесо: ближе. Тянуть: двигать. Щелчок: Жюлиа', 'Wheel: zoom. Drag: move. Click: Julia'), reach: 6,
      onPress: (i) => { const h = hit(i.ray); if (!h) return; this.touched(); this.down = { u: h[0], v: h[1], moved: 0, on: true }; },
      onDrag: (i) => { const h = hit(i.ray); if (!h || !this.down.on) return; const a = h[0] - this.down.u, b = h[1] - this.down.v; this.down.moved += Math.abs(a) + Math.abs(b); if (this.down.moved > 0.02) { this.deep.pan(a, b); this.down.u = h[0]; this.down.v = h[1]; } },
      onRelease: () => { if (this.down.on && this.down.moved <= 0.02) { const c0 = this.deep.at(this.down.u, this.down.v); julia.set(toNum(c0.x), toNum(c0.y)); this.ctx.audio.blip(this.pin.getWorldPosition(new THREE.Vector3()), { freq: 880, dur: 0.12, gain: 0.12 }); } this.down.on = false; },
      onWheel: (s, fine) => { const h = hit(this.ctx.interaction.ray) ?? [0, 0]; this.touched(); this.pull = { f: this.pull.f + s * (fine ? 0.08 : 0.3), u: h[0], v: h[1] }; } });
    this.screen.mesh.material.clearcoat = 0; this.screen.mesh.material.specularIntensity = 0; this.look(); this.aim(); this.deep.view.x = fromNum(-0.6);
  }
  private touched(): void { this.flying = 0; this.idle = 0; }
  private look(): void { this.wheel.set(this.params.str('colours')); this.deep.bands.value = this.num('bands'); this.deep.shift.value = this.num('shift'); this.deep.relief.value = this.num('relief'); this.deep.detail = this.num('detail'); this.deep.recolour(); }
  private aim(): { x: bigint; y: bigint; r: number } { const p = PLACES[this.params.str('place')] ?? PLACES.rosette, a = { x: parseFixed(p[0]), y: parseFixed(p[1]) }; this.deep.target = a; return { ...a, r: p[2] }; }
  private dive(): void { const a = this.aim(), v = this.deep.view; if (v.r < 1 && Math.hypot(toNum(v.x - a.x), toNum(v.y - a.y)) > v.r * 3) this.home(); this.from = { x: toNum(v.x - a.x), y: toNum(v.y - a.y), r: v.r }; this.flying = 1; this.idle = 0; }
  private home(): void { this.deep.view.x = fromNum(-0.6); this.deep.view.y = 0n; this.deep.view.r = 1.25; }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'place') { this.home(); this.dive(); } else if (k !== 'speed') this.look(); }
  protected onAction(k: string): void { if (k === 'dive') this.dive(); else if (k === 'whole') { this.flying = -1; } }
  protected onReset(): void { this.flying = 0; this.pull.f = 0; this.pace = 0; this.home(); this.look(); this.aim(); }
  protected getState(): unknown { const v = this.deep.view; return { x: formatFixed(v.x, 40), y: formatFixed(v.y, 40), r: v.r, c: [julia.x, julia.y] }; }
  protected setState(s: any): void { if (typeof s?.x !== 'string' || typeof s?.y !== 'string' || !/^-?[\d.]{1,60}$/.test(s.x) || !/^-?[\d.]{1,60}$/.test(s.y) || !(s.r >= DEEPEST && s.r <= WIDEST)) return; this.deep.view.x = parseFixed(s.x); this.deep.view.y = parseFixed(s.y); this.deep.view.r = s.r; this.flying = 0; if (Array.isArray(s.c) && s.c.every(Number.isFinite)) julia.set(s.c[0], s.c[1]); }
  protected tick(dt: number): void {
    this.pace += ((this.flying ? this.num('speed') : 0) - this.pace) * Math.min(1, dt * 2); const v = this.deep.view, go = this.pace * 0.95 * dt;
    if (this.flying > 0) {
      const a = this.aim(); v.r = Math.max(a.r, v.r * Math.exp(-go)); const s = v.r / this.from.r, e = s * s ** 0.35; v.x = a.x + fromNum(this.from.x * e); v.y = a.y + fromNum(this.from.y * e); this.crank.rotation.z -= go * 1.4; if (v.r <= a.r * 1.0001) this.flying = 0;
    } else if (this.flying < 0) { v.r = Math.min(1.25, v.r * Math.exp(go * 2.4)); const near = THREE.MathUtils.smoothstep(Math.log(v.r), Math.log(0.02), Math.log(1.25)); v.x += BigInt(Math.round(Number(fromNum(-0.6) - v.x) * Math.min(1, near * dt * 5))); v.y += BigInt(Math.round(Number(-v.y) * Math.min(1, near * dt * 5))); this.crank.rotation.z += go * 3; if (v.r >= 1.2499 && Math.abs(toNum(v.x) + 0.6) < 0.01) { this.home(); this.flying = 0; } }
  }
  protected frame(dt: number, info: FrameInfo): void {
    if (Math.abs(this.pull.f) > 1e-3) { const s = this.pull.f * Math.min(1, dt * 7); this.pull.f -= s; if (!this.deep.zoom(Math.exp(-s), this.pull.u, this.pull.v)) { this.pull.f = 0; this.warn = 2.5; } } this.warn -= dt;
    const near = info.distance < 14 || this.first-- > 0, q = this.ctx.quality.simScale; if (near) this.deep.update(Math.max(2, Math.round((this.flying || Math.abs(this.pull.f) > 0.01 || this.down.on ? 9 : 4) * q)), this.flying ? 1 : 6);
    const [u, v] = this.deep.where(fromNum(julia.x), fromNum(julia.y)); this.pin.visible = Math.abs(u) < 0.995 && Math.abs(v) < 0.99; if (this.pin.visible) this.pin.position.set((u * W) / 2, CY + (v * H) / 2, Z + 0.012);
    this.voice?.setLevel(this.flying ? 1 : 0.35);
    const M = this.deep.magnification, digits = Math.max(4, Math.min(34, Math.ceil(Math.log10(M)) + 4)), size = (2.5 / (2 * this.deep.view.r * this.deep.aspect)) * W; let like = THINGS[0][1]; for (const [s, n] of THINGS) if (size >= s * 0.8) like = n;
    this.screen.draw(dt, (g, GW, GH) => {
      const f = GH / 100; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `500 ${19 * f}px "PT Mono", Consolas, monospace`; g.fillStyle = INK.teal; const s = (a: bigint) => { const x = formatFixed(a, digits); return x.startsWith('-') ? x : ` ${x}`; }; g.fillText(`Re ${s(this.deep.view.x)}`, 16 * f, 20 * f); g.fillText(`Im ${s(this.deep.view.y)}`, 16 * f, 45 * f);
      g.textAlign = 'right'; g.font = `700 ${25 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.amber; g.fillText(`× ${big(M, 2)}`, GW - 16 * f, 20 * f); g.font = `500 ${16 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(`${this.deep.limit} ${t(L('шагов', 'steps'))}`, GW - 16 * f, 45 * f);
      const x0 = 16 * f, w0 = GW - 32 * f, y0 = 63 * f, X = (e: number) => x0 + (w0 * e) / 30.2; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x0, y0, w0, 8 * f); g.fillStyle = this.warn > 0 ? INK.red : INK.teal; g.fillRect(x0, y0, Math.max(2, X(Math.max(0, Math.log10(M))) - x0), 8 * f);
      g.fillStyle = INK.text; for (const e of [5, 13]) g.fillRect(X(e), y0 - 3 * f, 2 * f, 14 * f); g.font = `500 ${14 * f}px "PT Sans Narrow", sans-serif`; g.textAlign = 'left'; g.globalAlpha = 0.7; g.fillText(t(L('32 бита', '32 bits')), X(5) + 5 * f, 84 * f); g.fillText(t(L('64 бита', '64 bits')), X(13) + 5 * f, 84 * f); g.globalAlpha = 1;
      g.textAlign = 'right'; g.font = `700 ${16 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = this.warn > 0 ? INK.red : INK.amber; g.fillText(this.warn > 0 ? t(this.deep.view.r < 1 ? L('глубже нельзя: дальше кончаются 32-битные числа', 'no deeper: 32-bit numbers end here') : L('это всё множество', 'this is the whole set')) : `${t(L('всё множество было бы как', 'the whole set would be like'))}: ${t(like)}`, GW - 16 * f, 84 * f);
    }, info.distance < 7);
  }
  protected onDispose(): void { this.deep.dispose(); this.wheel.dispose(); }
}
