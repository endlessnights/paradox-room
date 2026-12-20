import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { SpotExhibit } from './common';

const { uniform, vec2, vec3, float, abs, length, max, min, dot, normalize, smoothstep, mix, select, atan, sin, Fn, Loop, If, Break } = TSL;
const HW = 0.68, HH = 0.98, CY = 1.42, ZG = 0.12, TAU = Math.PI * 2;
const SHAPES = ['gate', 'circle', 'hex', 'star'], COLORS = ['warm', 'rainbow', 'ice'];

/** Two facing mirrors and one frame of lights: the reflections of reflections are followed ray by ray. */
export class InfiniteCorridor extends SpotExhibit {
  private tilt = uniform(new THREE.Vector2()); private gap = uniform(0.3); private mirror = uniform(0.9); private shape = uniform(0); private pal = uniform(0); private flow = uniform(0); private ball = uniform(new THREE.Vector4(0, 0, 0, 0)); private inv = uniform(new THREE.Matrix4()); private back!: THREE.Group; private swing = 0; private size = 0; private lamp!: THREE.PointLight;
  constructor() {
    super({
      id: 'infinite-corridor', wing: 'illusions', title: L('Бесконечный коридор', 'The infinite corridor'), category: 'exact', size: { w: 1.8, d: 0.7, h: 2.6 }, view: { x: 0, z: 2.2, look: 1.42 }, console: { x: 1.3, z: 0.75, rot: -0.35 }, spot: 0.2,
      card: {
        summary: L('Два зеркала смотрят друг на друга, и одна рамка огней превращается в бесконечный коридор. Загляните сбоку: весь шкаф тоньше полуметра.', 'Two mirrors face each other, and one frame of lights becomes an endless corridor. Look from the side: the whole cabinet is less than half a metre deep.'),
        change: L('Наклоните заднее зеркало: коридор изогнётся дугой. Раздвиньте зеркала, смените узор, пустите шарик качаться.', 'Tilt the rear mirror and the corridor bends into an arc. Move the mirrors apart, change the pattern, let the ball swing.'),
        observe: L('Шарик спереди красный, сзади белый. В коридоре цвета чередуются: каждое второе отражение видит его со спины.', 'The ball is red in front and white behind. Along the corridor the colours alternate: every second reflection sees it from the back.'),
        math: L('n-е отражение: глубина 2·n·g\nЯркость после n кругов: Rⁿ\nПри R = 0,9 половина остаётся\nпосле 7 кругов, 1 % после 44.\nНаклон α: радиус дуги ≈ g / α', 'n-th reflection: depth 2·n·g\nBrightness after n trips: Rⁿ\nWith R = 0.9 half is left after\n7 trips and 1 % after 44.\nTilt α: radius of the arc ≈ g / α'),
        limits: L('Считаются первые 48 кругов луча, дальше почти темно и у настоящих зеркал. Отражений посетителя внутри нет: стекло пропускает свет только наружу.', 'The first 48 round trips of every ray are followed; beyond that real mirrors are almost dark too. The visitor is not reflected inside the tunnel.'),
      },
      params: {
        shape: { type: 'enum', label: L('Узор', 'Pattern'), default: 'gate', options: [{ value: 'gate', label: L('ворота', 'gate') }, { value: 'circle', label: L('круг', 'circle') }, { value: 'hex', label: L('соты', 'hexagon') }, { value: 'star', label: L('звезда', 'star') }] },
        color: { type: 'enum', label: L('Цвет', 'Colour'), default: 'warm', options: [{ value: 'warm', label: L('тёплый', 'warm') }, { value: 'rainbow', label: L('радуга', 'rainbow') }, { value: 'ice', label: L('лёд', 'ice') }] },
        tiltX: { type: 'number', label: L('Вбок', 'Sideways'), min: -5, max: 5, default: 0, unit: '°', digits: 1 },
        tiltY: { type: 'number', label: L('Вверх', 'Upwards'), min: -5, max: 5, default: 0, unit: '°', digits: 1 },
        gap: { type: 'number', label: L('Зазор', 'Gap'), min: 12, max: 45, default: 26, unit: L('см', 'cm'), digits: 0 },
        mirror: { type: 'number', label: L('Зеркало', 'Mirror'), min: 50, max: 98, default: 91, unit: '%', digits: 0 },
        ball: { type: 'bool', label: L('Шарик', 'Ball'), default: true },
      },
    });
  }
  /** Distance to the line of lights and a coordinate 0..1 along it. */
  private outline(p: N): { d: N; u: N } {
    const box = (q: N, b: N) => { const e = abs(q).sub(b); return length(max(e, 0)).add(min(max(e.x, e.y), 0)); }, gate = abs(box(p, vec2(HW - 0.14, HH - 0.14)).sub(0.04)), circle = abs(length(p).sub(0.58));
    const h0 = abs(p), k = vec2(-0.866025, 0.5), h1 = h0.sub(k.mul(min(dot(k, h0), 0).mul(2))), hex = abs(length(h1.sub(vec2(TSL.clamp(h1.x, float(-0.577350269 * 0.53), float(0.577350269 * 0.53)), 0.53))).mul(TSL.sign(h1.y.sub(0.53))));
    const ang = atan(p.x, p.y), m = TSL.mod(ang, TAU / 5).sub(TAU / 10), r = length(p), q = vec2(r.mul(TSL.cos(m)), r.mul(abs(sin(m)))), a = vec2(0.27, 0), b = vec2(0.64 * Math.cos(TAU / 10), 0.64 * Math.sin(TAU / 10)), ba = b.sub(a), t = TSL.clamp(dot(q.sub(a), ba).div(dot(ba, ba)), 0, 1), star = length(q.sub(a.add(ba.mul(t))));
    return { d: select(this.shape.lessThan(0.5), gate, select(this.shape.lessThan(1.5), circle, select(this.shape.lessThan(2.5), hex, star))), u: atan(p.x, p.y).div(TAU).add(0.5) };
  }
  private hue(u: N): N { const r = vec3(0.5).add(vec3(0.5).mul(TSL.cos(u.add(vec3(0, 0.33, 0.67)).mul(TAU)))).pow(1.4); return select(this.pal.lessThan(0.5), mix(vec3(1, 0.42, 0.1), vec3(1, 0.66, 0.3), sin(u.mul(TAU * 2).sub(this.flow)).mul(0.5).add(0.5)), select(this.pal.lessThan(1.5), r, mix(vec3(0.12, 0.45, 1), vec3(0.45, 0.95, 1), sin(u.mul(TAU * 3).sub(this.flow)).mul(0.5).add(0.5)))); }
  private tunnel(): N {
    return Fn(() => {
      const p = this.inv.mul(TSL.vec4(TSL.positionWorld, 1)).xyz.toVar(), d = normalize(this.inv.mul(TSL.vec4(TSL.positionWorld.sub(TSL.cameraPosition), 0)).xyz).toVar(), px = TSL.fwidth(p.x).add(TSL.fwidth(p.y)).mul(0.35).div(length(TSL.positionWorld.sub(TSL.cameraPosition))).toVar(), s = length(TSL.positionWorld.sub(TSL.cameraPosition)).toVar(), w = vec3(0.86).toVar(), col = vec3(0).toVar();
      const nb = normalize(vec3(this.tilt.x, this.tilt.y, 1)), G = this.gap, zl = G.mul(-0.5), tint = vec3(0.985, 1.0, 0.985);
      const half = () => { // one crossing of the cavity: the ball, then the plane of lights
        const oc = p.sub(this.ball.xyz), b = dot(oc, d), c = dot(oc, oc).sub(this.ball.w.mul(this.ball.w)), D = b.mul(b).sub(c), t0 = b.negate().sub(TSL.sqrt(D.max(0))), tl = zl.sub(p.z).div(d.z), hb = this.ball.w.greaterThan(0.001).and(D.greaterThan(0)).and(t0.greaterThan(0)), q = p.add(d.mul(tl)), o = this.outline(q.xy), a = px.mul(s.add(tl)).mul(1.2).add(0.0008);
        const lit = this.hue(o.u), dots = smoothstep(0.2, 0.8, sin(o.u.mul(TAU * 60).sub(this.flow.mul(2))).mul(0.5).add(0.5)), soft = smoothstep(0.02, 0.2, a.mul(20)), core = smoothstep(float(0.011).add(a), float(0.011).sub(a).max(0), o.d).mul(float(0.0185).div(float(0.011).add(a)).min(1)), halo = TSL.exp(o.d.mul(-26)).mul(0.1).add(TSL.exp(o.d.mul(-7)).mul(0.014));
        If(hb, () => { const h = p.add(d.mul(t0)), n = normalize(h.sub(this.ball.xyz)), al = mix(vec3(0.75, 0.05, 0.03), vec3(0.85, 0.82, 0.74), smoothstep(0.02, -0.02, n.z)), band = smoothstep(0.1, 0.085, abs(n.z)), e = float(1).sub(abs(dot(n, d))); col.addAssign(w.mul(mix(al, vec3(0.6, 0.42, 0.15), band)).mul(this.hue(float(0.25)).mul(0.5).add(0.5)).mul(float(0.32).add(e.mul(0.9)))); w.assign(vec3(0)); })
          .Else(() => { col.addAssign(w.mul(lit).mul(core.mul(mix(dots.mul(3.4).add(0.8), float(2.5), soft)).add(halo.mul(1.5)))); w.mulAssign(core.mul(0.85).oneMinus()); });
      };
      Loop({ start: 0, end: 48, type: 'int', condition: '<' }, () => {
        If(max(w.x, w.y).lessThan(0.004), () => { Break(); });
        half();
        // rear mirror, perhaps tilted
        const tb = dot(nb, vec3(0, 0, G.negate()).sub(p)).div(dot(nb, d)), hb = p.add(d.mul(tb)); If(abs(hb.x).greaterThan(HW).or(abs(hb.y).greaterThan(HH)).or(tb.lessThan(0)), () => { w.assign(vec3(0)); Break(); });
        p.assign(hb); s.addAssign(tb); d.assign(d.sub(nb.mul(dot(nb, d).mul(2)))); w.mulAssign(tint.mul(this.mirror));
        If(d.z.lessThan(0.02), () => { w.assign(vec3(0)); Break(); });
        half();
        const tf = p.z.negate().div(d.z), hf = p.add(d.mul(tf)); If(abs(hf.x).greaterThan(HW).or(abs(hf.y).greaterThan(HH)), () => { w.assign(vec3(0)); Break(); });
        p.assign(hf); s.addAssign(tf); d.assign(d.mul(vec3(1, 1, -1))); w.mulAssign(tint.mul(this.mirror));
      });
      return col.mul(GLOW);
    })();
  }
  protected build(): void {
    const k = this.kit(); this.markSpot(k); const W = HW + 0.13, H = HH + 0.13, zb = -0.36;
    k.block('marbleBlack', 2 * W + 0.1, 0.2, 0.62, [0, 0, -0.11], { bevel: 0.012 }); k.block('brass', 2 * W + 0.03, 0.018, 0.55, [0, 0.2, -0.11], { bevel: 0.004 });
    for (const s of [-1, 1]) { k.box('walnutGloss', 0.11, 2 * H, 0.1, [s * (HW + 0.075), CY, ZG - 0.03], { bevel: 0.016, grain: 'y' }); k.box('brass', 0.012, 2 * HH + 0.02, 0.02, [s * (HW + 0.012), CY, ZG + 0.012], { bevel: 0.004 }); k.box('walnutGloss', 2 * W, 0.11, 0.1, [0, CY + s * (HH + 0.075), ZG - 0.03], { bevel: 0.016, grain: 'x' }); k.box('brass', 2 * HW + 0.03, 0.012, 0.02, [0, CY + s * (HH + 0.012), ZG + 0.012], { bevel: 0.004 }); for (const z of [-0.02, -0.18, zb]) k.box('brassDark', 0.012, 2 * H - 0.02, 0.02, [s * (W - 0.008), CY, z], { bevel: 0.003 }); for (const z of [-0.02, -0.18, zb]) k.box('brassDark', 2 * W - 0.02, 0.012, 0.02, [0, CY + s * (H - 0.008), z], { bevel: 0.003 }); }
    for (const s of [-1, 1]) k.box('enamelBlack', 2 * W - 0.05, 0.008, -zb + 0.05, [0, CY + s * (H - 0.022), zb / 2], { bevel: 0 });
    k.box('walnutGloss', 2 * W + 0.08, 0.06, 0.6, [0, CY + H + 0.03, -0.12], { bevel: 0.014 }); k.box('walnutGloss', 2 * W - 0.02, 2 * H - 0.02, 0.02, [0, CY, zb - 0.03], { bevel: 0.004 }); k.block('walnutGloss', 2 * W, CY - H - 0.215, 0.5, [0, 0.218, -0.12], { bevel: 0.008 }); k.label(L('СКОЛЬКО ЗДЕСЬ РАМОК?', 'HOW MANY FRAMES ARE THERE?'), [0, 0.1, 0.201], 0.045, { font: 'serif', weight: 700 }); k.collider('box', [0, 1.3, -0.1], [2 * W, 2.6, 0.6]); this.addKit(k);
    // the pane: a one-way mirror with a faint reflection of the hall
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x020203, roughness: 0.04, metalness: 0 }); m.emissiveNode = this.tunnel(); const pane = new THREE.Mesh(new THREE.PlaneGeometry(2 * HW, 2 * HH), m); pane.position.set(0, CY, ZG); pane.name = 'pane'; this.add(pane);
    // rear mirror: its real plate, seen from the open sides of the cabinet
    const b = this.kit(); b.box('steel', 2 * HW - 0.02, 2 * HH - 0.02, 0.006, [0, 0, -0.004], { bevel: 0 }); b.box('brass', 2 * HW, 2 * HH, 0.004, [0, 0, -0.01], { bevel: 0 }); this.back = b.build('rear-mirror'); this.add(this.back);
    this.lamp = this.glow(0xff9a4a, 2.2, 3.2, [0, CY - 0.1, ZG + 0.4]);
    this.swing = 0; this.gap.value = this.num('gap') / 100; this.mirror.value = this.num('mirror') / 100;
  }
  protected onReset(): void { this.swing = 0; }
  protected getState(): unknown { return { s: +this.swing.toFixed(2) }; }
  protected setState(v: any): void { if (Number.isFinite(v?.s)) this.swing = v.s; }
  protected tick(dt: number): void { this.swing += dt; this.flow.value = this.swing * 0.9; }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); const k = 1 - Math.exp(-5 * dt), to = (u: { value: number }, v: number) => { u.value += (v - u.value) * k; }; to(this.gap, this.num('gap') / 100); to(this.mirror, this.num('mirror') / 100); const t = this.tilt.value as THREE.Vector2, g = Math.PI / 180; t.x += (Math.tan(this.num('tiltX') * g) - t.x) * k; t.y += (Math.tan(this.num('tiltY') * g) - t.y) * k;
    this.shape.value = SHAPES.indexOf(this.params.str('shape')); this.pal.value = COLORS.indexOf(this.params.str('color')); this.lamp.color.setHex([0xff9a4a, 0xffc0d8, 0x6fc4ff][this.pal.value as number]);
    this.size += ((this.params.bool('ball') ? 0.062 : 0) - this.size) * k; const G = this.gap.value as number, a = 0.3 * Math.sin(this.swing * 1.7), len = 0.95; (this.ball.value as THREE.Vector4).set(Math.sin(a) * len, 0.72 - Math.cos(a) * len, -G / 2 - 0.02 * Math.sin(this.swing * 0.9), Math.min(this.size, G * 0.42));
    (this.inv.value as THREE.Matrix4).copy(this.root.matrixWorld).invert().premultiply(new THREE.Matrix4().makeTranslation(0, -CY, -ZG)); this.back.position.set(0, CY, ZG - G - 0.002); this.back.rotation.set(-Math.atan(t.y), Math.atan(t.x), 0);
  }
}
