import * as THREE from 'three/webgpu';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { STEP, bagatelle, stepBall, type Table } from '../../science/pinball';
import { Balls, Sparks, Trails } from '../../visual/lines';
import { INK, Plot, Screen, screenCase } from '../../visual/screen';
import { WorkerClient } from '../../workers/call';
import type { ChaosRequest } from '../../workers/chaos.worker';
import { Gate, clearGlass, loose } from './common';

const TW = 0.6, TH = 1.02, OFF = 0.45, CY = 1.36, LEAN = -0.36, LIMIT = 0.03, HOME: [number, number] = [0.055, 0.46], LAMPS = 16, SW = 1.3, SH = 0.4;

/** Twin bagatelle tables that start almost equal, and the instruments that tell when the forecast dies. */
export class Butterfly extends Experiment {
  private worker = new WorkerClient<ChaosRequest, Float32Array>(() => new Worker(new URL('../../workers/chaos.worker.ts', import.meta.url), { type: 'module' })); private dead = false; private want = true; private curve = new Float32Array(16);
  private field: Table = bagatelle(TW, TH, 1.2); private a = new Float64Array(4); private b = new Float64Array(4); private desk = new THREE.Group(); private steel: THREE.Group[] = []; private trails!: Trails; private flash!: Sparks; private lamps!: Balls; private rings!: THREE.InstancedMesh; private caps!: THREE.InstancedMesh; private heat = new Float32Array(30);
  private from = [...HOME]; private acc = 0; private steps = 0; private fail = -1; private after = 0; private held = false; private screen!: Screen; private gate = new Gate(14, 6); private gap = 0;
  constructor() {
    super({
      id: 'butterfly', wing: 'chaos', title: L('Эффект бабочки', 'The butterfly effect'), category: 'simplified', size: { w: 1.9, d: 0.85, h: 2.6 }, console: { x: 1.32, z: 1.0, rot: -0.45 }, view: { x: -0.05, z: 2.25, look: 1.6 }, spot: 0.2,
      card: {
        summary: L('Два одинаковых бильярда, два одинаковых шарика. Второй стоит в стороне на миллионную долю миллионной доли метра, и всё же через несколько секунд они играют в разные игры.', 'Two identical pinball tables, two identical balls. The second one is off by a millionth of a millionth of a metre, and yet within seconds they are playing different games.'),
        change: L('Перетащите шарик и отпустите: повторится то же самое, но с другим сроком. Задайте, сколько цифр начального положения известно верно.', 'Drag the ball and let it go: the same happens again, after a different time. Choose how many digits of the starting position are known correctly.'),
        observe: L('Лампы между столами показывают разницу: каждая следующая означает в десять раз больше. Они загораются почти равномерно. Поэтому каждая лишняя цифра точности покупает лишь ещё доли секунды прогноза.', 'The lamps between the tables show the difference: each next one means ten times more. They light up at an almost steady pace. So every extra digit of precision buys only another fraction of a second of forecast.'),
        math: L('d(t) ≈ d₀·e^(λt)\nСрок прогноза: T ≈ ln(D/d₀) / λ\nЕщё одна верная цифра: + ln 10 / λ\nD = 3 см: «прогноз пропал»\nУдар о круглый столбик увеличивает\nразницу углов примерно в 2l/(R·cos φ) раз', 'd(t) ≈ d₀·e^(λt)\nForecast time: T ≈ ln(D/d₀) / λ\nOne more correct digit: + ln 10 / λ\nD = 3 cm: “the forecast is lost”\nA bounce off a round post multiplies\nthe angle error by about 2l/(R·cos φ)'),
        limits: L('Удары идеально упругие, трения и вращения шарика нет, столы одинаковы до последней цифры. В настоящем автомате всё было бы хуже: там разницу вносит каждый удар, а не только начало.', 'The bounces are perfectly elastic, there is no friction or spin, and the tables are equal to the last digit. A real machine would be worse: there every bounce adds an error, not only the start.'),
      },
      params: {
        digits: { type: 'number', label: L('Верных цифр', 'Known digits'), min: 1, max: 15, default: 12, step: 1, digits: 0 },
        posts: { type: 'number', label: L('Столбики', 'Posts'), min: 0.5, max: 1.35, default: 1, unit: '×', digits: 2 },
        g: { type: 'number', label: L('Наклон', 'Slope'), min: 0.5, max: 8, default: 1.2, unit: L('м/с²', 'm/s²'), digits: 1 },
        push: { type: 'number', label: L('Толчок', 'Launch speed'), min: 0, max: 2, default: 0.45, unit: L('м/с', 'm/s'), digits: 2 },
        angle: { type: 'number', label: L('Угол', 'Angle'), min: -180, max: 180, default: -62, step: 1, unit: '°', digits: 0 },
        pace: { type: 'number', label: L('Темп', 'Pace'), min: 0.1, max: 2, default: 1, unit: '×', digits: 1 },
        go: { type: 'action', label: L('Пуск', 'Launch') },
        random: { type: 'action', label: L('Наугад', 'Random') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.cabinet(1.72, 0.74, 0.62, [0, 0, -0.1], { body: 'walnut', top: 'walnutGloss' });
    for (const s of [-1, 1]) { k.box('iron', 0.03, 0.56, 0.05, [s * 0.8, 1.0, -0.22], { r: [LEAN, 0, 0], bevel: 0.006 }); k.box('walnut', 0.07, 0.8, 0.07, [s * 0.74, 1.94, -0.32], { bevel: 0.01, grain: 'y' }); }
    // back box with the clock
    k.box('walnut', SW + 0.26, SH + 0.2, 0.1, [0, 2.2, -0.31], { bevel: 0.016, grain: 'x' }); k.box('walnutGloss', SW + 0.34, 0.04, 0.16, [0, 2.2 + SH / 2 + 0.12, -0.3], { bevel: 0.012, grain: 'x' }); k.box('brass', SW + 0.2, 0.008, 0.01, [0, 2.2 - SH / 2 - 0.07, -0.258], { bevel: 0.002 }); screenCase(k, SW, SH, [0, 2.2, -0.235], [0, 0, 0], { mat: 'brassDark', depth: 0.035 });
    for (const s of [-1, 1]) k.sphere('brass', 0.028, [s * (SW / 2 + 0.12), 2.2 + SH / 2 + 0.165, -0.3], 18); k.collider('box', [0, 1.2, -0.12], [1.75, 2.4, 0.62]); this.addKit(k);
    this.screen = new Screen(SW, SH, 1200, 20); this.screen.mesh.position.set(0, 2.2, -0.235); this.add(this.screen.mesh);
    this.desk.position.set(0, CY, 0); this.desk.rotation.x = LEAN; this.root.add(this.desk); const d = this.kit(), felt = this.ctx.lib.solid(0x0a2a2b, 0.8, 0), line = 'brassDark' as const;
    d.box('walnut', OFF * 2 + TW + 0.14, TH + 0.14, 0.05, [0, 0, -0.05], { bevel: 0.014, grain: 'y' });
    for (const s of [-1, 1]) {
      const x = s * OFF; d.box(felt, TW, TH, 0.01, [x, 0, -0.018], { bevel: 0 }); for (const q of [-1, 1]) { d.box('walnutGloss', 0.028, TH + 0.056, 0.07, [x + q * (TW / 2 + 0.014), 0, 0.005], { bevel: 0.006, grain: 'y' }); d.box('walnutGloss', TW, 0.028, 0.07, [x, q * (TH / 2 + 0.014), 0.005], { bevel: 0.006, grain: 'x' }); d.box('chrome', 0.004, TH - 0.01, 0.012, [x + q * (TW / 2 - 0.002), 0, 0.006], { bevel: 0 }); for (const e of [-1, 1]) d.screw([x + q * (TW / 2 + 0.014), e * (TH / 2 + 0.014), 0.04], [Math.PI / 2, 0, 0], 0.006); }
      d.box(clearGlass(0x0a1512, 0.015, 0.35), TW, TH, 0.003, [x, 0, 0.036], { bevel: 0 });
      for (const r of [0.2, 0.208, 0.27]) d.torus(line, r, 0.0011, [x, -0.02, -0.0125], { r: [Math.PI / 2, 0, 0], seg: 80, sides: 4 }); // gold inlay
    }
    // the ladder of lamps
    d.box('enamelBlack', 0.13, TH - 0.02, 0.012, [0, 0, 0.0], { bevel: 0.003 }); d.box('brass', 0.14, TH - 0.01, 0.008, [0, 0, -0.004], { bevel: 0.003 }); for (let i = 0; i < LAMPS; i++) { const y = this.lampY(i); d.torus('brass', 0.0135, 0.0028, [-0.034, y, 0.007], { r: [Math.PI / 2, 0, 0], seg: 22, sides: 8 }); d.label(i === 15 ? '1' : `10${String(i - 15).replace('-', '⁻').replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])}`, [0.024, y, 0.0072], 0.021, { font: 'mono', weight: 600 }); } d.label(L('разница, м', 'gap, m'), [0, TH / 2 - 0.032, 0.0072], 0.017, { weight: 700 }); this.desk.add(d.build('tables'));
    this.lamps = new Balls(LAMPS, { metal: 0, rough: 0.35, emissive: 1, shadow: false }); for (let i = 0; i < LAMPS; i++) this.lamps.set(i, -0.034, this.lampY(i), 0.007, 0.011); this.lamps.count = LAMPS; this.add(this.lamps.mesh, this.desk);
    this.posts(); this.trails = new Trails(3, 700, { width: 0.0065, life: 2.6, bright: 0.65 }); this.trails.paint(0, 0xffb24a); this.trails.paint(1, 0x4ab4ff); this.trails.paint(2, new THREE.Color(0xffb24a).multiplyScalar(0.28)); this.add(this.trails.mesh, this.desk); this.flash = new Sparks(30); this.add(this.flash.mesh, this.desk);
    for (let i = 0; i < 2; i++) {
      const b = this.kit(); b.sphere('chrome', this.field.ball, [0, 0, 0], 26); const g = b.build('ball'); this.desk.add(g); this.steel.push(g); const s = i ? 1 : -1;
      loose(this.handle(g, 'xy', 0.05, L('переставить и отпустить', 'move and let go'), (p) => { this.from = this.clampStart(p.x - s * OFF, p.y); this.put(); }, { reach: 3.4, onPress: () => { const w = i ? this.b : this.a; this.from = this.clampStart(w[0], w[1]); this.held = true; this.put(); }, onRelease: () => { this.held = false; this.start(); } }));
    }
    this.shape(); this.start();
  }
  private lampY(i: number): number { return -TH / 2 + 0.05 + (i / (LAMPS - 1)) * (TH - 0.15); }
  private posts(): void {
    const lathe = (p: [number, number][]) => { const g = new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 36); g.rotateX(Math.PI / 2); return g; };
    this.rings = new THREE.InstancedMesh(lathe([[1, -0.013], [1, 0.012], [0.93, 0.017], [0.8, 0.018]]), this.ctx.lib.get('brass'), 30); const red = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.1 }); this.caps = new THREE.InstancedMesh(lathe([[0.84, 0.016], [0.8, 0.021], [0.55, 0.026], [0.24, 0.028], [0, 0.028]]), red, 30); const c = new THREE.Color(); for (let i = 0; i < 30; i++) this.caps.setColorAt(i, c.set(i % 15 < 6 ? (i % 15 === 0 || i % 15 === 5 ? 0xe8dcc0 : 0x9c1a1c) : 0xe8dcc0));
    for (const m of [this.rings, this.caps]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.add(m, this.desk); }
  }
  private shape(): void { this.field = bagatelle(TW, TH, this.num('g')); const k = this.num('posts'), M = new THREE.Matrix4(); this.field.pegs.forEach((p, i) => { p.r *= k; for (const s of [0, 1]) { M.makeScale(p.r, p.r, 1).setPosition(p.x + (s ? OFF : -OFF), p.y, 0); this.rings.setMatrixAt(i + s * 15, M); this.caps.setMatrixAt(i + s * 15, M); } }); this.rings.instanceMatrix.needsUpdate = this.caps.instanceMatrix.needsUpdate = true; this.from = this.clampStart(this.from[0], this.from[1]); }
  /** Keeps the start inside the frame and outside the posts. */
  private clampStart(x: number, y: number): [number, number] { const T = this.field, m = T.ball + 0.004; for (let n = 0; n < 4; n++) { x = Math.max(-T.w / 2 + m, Math.min(T.w / 2 - m, x)); y = Math.max(-T.h / 2 + m, Math.min(T.h / 2 - m, y)); for (const p of T.pegs) { const dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy) || 1e-6, q = p.r + m; if (l < q) { x = p.x + (dx / l) * q; y = p.y + (dy / l) * q; } } } return [x, y]; }
  private velocity(): [number, number] { const a = (this.num('angle') * Math.PI) / 180, v = this.num('push'); return [v * Math.cos(a), v * Math.sin(a)]; }
  private put(): void { this.a.set([this.from[0], this.from[1], ...this.velocity()]); this.b.set(this.a); this.b[0] += 10 ** -this.num('digits'); this.gap = 10 ** -this.num('digits'); this.steps = 0; this.acc = 0; this.fail = -1; this.after = 0; }
  private start(): void { this.put(); this.trails.clear(); this.want = true; }
  private ask(): void { if (!this.want || this.worker.busy || this.dead || this.held) return; this.want = false; const start = [this.from[0], this.from[1], ...this.velocity()]; this.worker.run({ op: 'fail', table: this.field, start, limit: LIMIT, max: 30 }).then((c) => { if (!this.dead) this.curve = c as Float32Array<ArrayBuffer>; }).catch(() => undefined); }
  protected onParam(k: string): void { if (k === 'pace') return; if (k === 'posts' || k === 'g') this.shape(); this.start(); }
  protected onAction(k: string): void { if (k === 'random') this.from = this.clampStart((Math.random() - 0.5) * TW, TH * (0.2 + 0.28 * Math.random())); this.start(); }
  protected onReset(): void { this.from = [...HOME]; this.shape(); this.start(); }
  protected getState(): unknown { return { f: this.from.map((v) => +v.toFixed(4)) }; }
  protected setState(v: any): void { if (Array.isArray(v?.f) && v.f.length === 2 && v.f.every(Number.isFinite)) { this.from = this.clampStart(v.f[0], v.f[1]); this.start(); } }
  protected tick(dt: number): void {
    this.gate.tick(dt); for (let i = 0; i < 30; i++) this.heat[i] = Math.max(0, this.heat[i] - dt * 4); if (this.held) return;
    this.acc += dt * this.num('pace'); const { field: T, a, b } = this, hit = (o: number, s: Float64Array) => (i: number) => { if (i >= 0) this.heat[i + o] = 1; const v = Math.hypot(s[2], s[3]); if (!this.gate.ok()) return; const p = this.desk.localToWorld(new THREE.Vector3(o ? OFF : -OFF, 0, 0)); if (i < 0) this.ctx.audio.blip(p, { freq: 190, dur: 0.05, gain: 0.05 }); else this.ctx.audio.blip(p, { freq: 520 + ((i * 211) % 700), dur: 0.22, gain: Math.min(0.12, 0.05 * v), type: 'sine' }); };
    const ha = hit(0, a), hb = hit(15, b); let n = 0; while (this.acc >= STEP) { this.acc -= STEP; if (n++ > 90) { this.acc = 0; break; } stepBall(T, a, STEP, ha); stepBall(T, b, STEP, hb); this.steps++; if (this.steps % 6 === 0) { const tt = this.time; this.trails.push(0, a[0] - OFF, a[1], 0.004, tt - this.acc); this.trails.push(1, b[0] + OFF, b[1], 0.004, tt - this.acc); this.trails.push(2, a[0] + OFF, a[1], 0.001, tt - this.acc); } const d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.gap = d; if (this.fail < 0 && d > LIMIT) { this.fail = this.steps * STEP; this.ctx.audio.blip(this.desk.getWorldPosition(new THREE.Vector3()), { freq: 110, dur: 0.6, gain: 0.16, type: 'triangle' }); } }
    this.trails.flush(this.time); if (this.fail >= 0) { this.after += dt; if (this.after > 7) this.start(); } else if (this.steps * STEP > 40) this.start();
  }
  protected frame(dt: number, info: FrameInfo): void {
    this.ask(); this.steel[0].position.set(this.a[0] - OFF, this.a[1], 0.002); this.steel[1].position.set(this.b[0] + OFF, this.b[1], 0.002); const c = new THREE.Color(), top = 15 + Math.log10(Math.max(1e-16, this.gap)); for (let i = 0; i < LAMPS; i++) { const on = Math.max(0, Math.min(1, top - i + 1)); c.setHSL(0.09 - 0.09 * (i / 15), 0.95, 0.5).multiplyScalar(0.05 + 1.1 * on); this.lamps.color(i, c); } this.lamps.flush();
    this.flash.count = 30; for (let i = 0; i < 30; i++) { const p = this.field.pegs[i % 15], h = this.heat[i]; this.flash.set(i, p.x + (i < 15 ? -OFF : OFF), p.y, 0.03, h > 0.02 ? p.r * 2.1 + 0.012 : 0); this.flash.color(i, c.set(i < 15 ? 0xffa63c : 0x54b8ff), h * h * 0.8); } this.flash.flush();
    this.screen.draw(dt, (g, W, H) => {
      const f = H / 100, now = this.steps * STEP, lost = this.fail >= 0; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${10 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(t(lost ? L('прогноз пропал через', 'forecast lost after') : L('прогноз ещё верен', 'forecast still holds')), 12 * f, 15 * f); g.font = `700 ${42 * f}px "IBM Plex Mono", monospace`; g.fillStyle = lost ? INK.red : INK.amber; g.fillText((lost ? this.fail : now).toFixed(2), 11 * f, 48 * f); g.font = `600 ${9.5 * f}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; const C = this.curve, per = (C[15] - C[5]) / 10; g.fillText(t(L('секунд', 'seconds')), 12 * f, 77 * f); if (per > 0) { g.fillStyle = INK.teal; g.fillText(`${t(L('цена цифры', 'one digit buys'))}: ${per.toFixed(2)} ${t(L('с', 's'))}`, 12 * f, 90 * f); }
      const hi = Math.max(4, Math.ceil(Math.max(...C) / 2) * 2), p = new Plot(g, { x: W * 0.46, y: 16 * f, w: W * 0.51, h: 62 * f }, { min: 0.4, max: 15.6, ticks: 5, format: (v) => String(Math.round(v)) }, { min: 0, max: hi, ticks: 4 }).frame('', 7 * f), n0 = this.num('digits'); for (let n = 1; n < 16; n++) { g.fillStyle = n === n0 ? (lost ? INK.red : INK.amber) : 'rgba(90,190,175,.55)'; const x0 = p.X(n - 0.33), x1 = p.X(n + 0.33), y = p.Y(C[n]); g.fillRect(x0, y, x1 - x0, p.Y(0) - y); } g.fillStyle = INK.text; g.textAlign = 'left'; g.font = `700 ${7.6 * f}px "PT Sans Narrow", sans-serif`; g.fillText(t(L('срок прогноза, с, при стольких верных цифрах', 'forecast time, s, for so many known digits')), W * 0.46, 8.5 * f);
    }, info.distance < 7);
  }
  protected onDispose(): void { this.dead = true; this.worker.dispose(); this.screen.dispose(); this.trails.dispose(); this.flash.dispose(); this.lamps.dispose(); }
}
