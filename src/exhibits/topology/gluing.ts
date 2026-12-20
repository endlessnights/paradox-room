import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { ParamSurface } from '../../visual/surface';
import { INK, Screen, screenCase } from '../../visual/screen';
import { FONTS } from '../../geometry/labels';
import { rayPlane } from '../../interaction/interaction';

const { uniform, vec3, sin, cos, float, mix, sqrt, smoothstep, max, texture, vec2 } = TSL;
const TAU = Math.PI * 2, W = 1.3, H = 0.62, KINDS = ['cylinder', 'moebius', 'torus', 'klein', 'sphere', 'projective'] as const; type Kind = (typeof KINDS)[number];
const NAMES: Record<Kind, [ReturnType<typeof L>, string]> = { cylinder: [L('цилиндр', 'cylinder'), 'a · a⁻¹'], moebius: [L('лента Мёбиуса', 'Möbius strip'), 'a · a'], torus: [L('тор', 'torus'), 'a b a⁻¹ b⁻¹'], klein: [L('бутылка Клейна', 'Klein bottle'), 'a b a b⁻¹'], sphere: [L('сфера', 'sphere'), 'a a⁻¹'], projective: [L('проективная плоскость', 'projective plane'), 'a b a b'] };

/** One rubber sheet, six worlds: edges are glued and the inhabitant of the map explores the result. */
export class Gluing extends Experiment {
  private w = KINDS.map(() => uniform(0)); private s1 = uniform(0); private s2 = uniform(0); private kind: Kind = 'torus'; private s = 0; private sheet!: ParamSurface; private map!: Screen; private body = new THREE.Group(); private spin = 0;
  private b = { u: 0.3, v: 0.4, a: 0.5, m: 1 }; private trail: [number, number, number][] = []; private target: [number, number] | null = null; private jumps = 0;
  constructor() {
    super({
      id: 'gluing', wing: 'topology', title: L('Мастерская склеек', 'The gluing workshop'), category: 'exact', size: { w: 2.4, d: 1.1, h: 2 }, console: { x: 1.6, z: 0.85, rot: -0.4 }, view: { x: -0.1, z: 2.0, look: 1.25 }, spot: 0.9,
      card: {
        summary: L('Любую замкнутую поверхность можно склеить из плоского листа. Жук на карте живёт по простому правилу: ушёл за край и появился на парном крае.', 'Every closed surface can be glued from a flat sheet. The beetle on the map follows a simple rule: leave over one edge, appear at its partner.'),
        change: L('Выберите склейку и ведите листы ручкой «Склеить». Подзовите жука пальцем на карте, он повернёт к вам.', 'Choose a gluing and close the sheet with the “Glue” knob. Call the beetle with your finger on the map and it turns towards you.'),
        observe: L('Одинаковые стрелки на карте склеиваются так, чтобы направления совпали. Если одна из них перевёрнута, жук возвращается зеркальным: красный бок меняется местами с синим.', 'Matching arrows on the map are glued so that their directions agree. If one of them is reversed, the beetle comes back mirrored: its red side trades places with the blue one.'),
        math: L('Слова по краю квадрата:\na b a⁻¹ b⁻¹ : тор,  χ = 0\na b a b⁻¹  : бутылка Клейна,  χ = 0\na b a b    : проективная плоскость,  χ = 1\na a⁻¹ b b⁻¹ : сфера,  χ = 2\nКлассификация: каждая замкнутая поверхность\nэто сфера с ручками или с плёнками Мёбиуса.', 'Words along the edge of the square:\na b a⁻¹ b⁻¹ : torus,  χ = 0\na b a b⁻¹  : Klein bottle,  χ = 0\na b a b    : projective plane,  χ = 1\na a⁻¹ b b⁻¹ : sphere,  χ = 2\nClassification: every closed surface is a\nsphere with handles or with crosscaps.'),
        limits: L('Лист резиновый: при сворачивании он растягивается. Бутылка Клейна и проективная плоскость в трёх измерениях проходят сквозь себя. Для сферы верхний и нижний края стянуты в точки.', 'The sheet is rubber and stretches as it closes. In three dimensions the Klein bottle and the projective plane pass through themselves. For the sphere the top and bottom edges shrink to points.'),
      },
      params: {
        kind: { type: 'enum', label: L('Склейка', 'Gluing'), default: 'torus', options: KINDS.map((k) => ({ value: k, label: k === 'moebius' ? L('Мёбиус', 'Möbius') : k === 'klein' ? L('Клейн', 'Klein') : k === 'projective' ? L('проективная', 'projective') : NAMES[k][0] })) },
        glue: { type: 'number', label: L('Склеить', 'Glue'), min: 0, max: 1, default: 1, digits: 2 },
        speed: { type: 'number', label: L('Жук', 'Beetle'), min: 0, max: 1, default: 0.3, digits: 2 },
        steer: { type: 'number', label: L('Поворот', 'Steering'), min: -1, max: 1, default: 0.1, digits: 2 },
        clear: { type: 'action', label: L('Стереть след', 'Clear trail') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.table(2.3, 0.82, 0.86, [0, 0, 0], { top: 'walnutGloss', legs: 'steelDark' }); screenCase(k, 0.98, 0.468, [-0.56, 1.09, -0.02], [-0.27, 0, 0], { mat: 'walnut', depth: 0.05 }); for (const s of [-1, 1]) k.box('brass', 0.03, 0.2, 0.02, [-0.56 + s * 0.36, 0.91, -0.1], { bevel: 0.004 });
    k.lathe('brass', [[0.17, 0.82], [0.17, 0.833], [0.07, 0.85], [0.02, 0.88], [0.014, 0.94], [0.014, 1.0], [0, 1.0]], [0.62, 0, -0.05], { seg: 44 }); k.box('steel', 0.02, 0.004, 0.16, [0.2, 0.824, 0.26], { bevel: 0.001 }); k.lathe('glassFrosted', [[0, 0.82], [0.032, 0.82], [0.032, 0.88], [0.018, 0.9], [0.018, 0.91]], [0.12, 0, 0.3], { seg: 28 }); k.lathe('brass', [[0.02, 0.905], [0.02, 0.925], [0.005, 0.93], [0.005, 0.965], [0, 0.965]], [0.12, 0, 0.3], { seg: 24 }); k.label(L('клей', 'glue'), [0.12, 0.85, 0.3335], 0.016, { italic: true, font: 'serif' } as any); this.addKit(k);
    this.map = new Screen(0.98, 0.468, 1050, 24); this.map.mesh.position.set(-0.56, 1.09, -0.019); this.map.mesh.rotation.x = -0.27; this.map.bright.value = 0.5; this.add(this.map.mesh); this.defer(() => this.map.dispose());
    const [wc, wm, wt, wk, ws, wp] = this.w, s1 = this.s1, s2 = this.s2, bend = (x: N, y: N, z: N, k2: N): N => { const r = float(1).div(k2), a = x.mul(k2); return vec3(r.sub(z).mul(sin(a)), y, r.sub(z).mul(cos(a)).sub(r).negate()); }, K2 = s2.mul(TAU / W).max(1e-3), K1 = s1.mul(TAU / H).max(1e-3);
    const fn = (u: N, v: N): N => {
      const x = u.sub(0.5).mul(W).toVar(), y = v.sub(0.5).mul(H).toVar(), center = float(1).div(K2).mul(smoothstep(0.02, 1, s2));
      const cyl = bend(x, y, float(0), K2).sub(vec3(0, 0, center)); const ty = y.mul(0.55), an = s1.mul(Math.PI).mul(u.sub(0.5)), mob = bend(x, ty.mul(cos(an)), ty.mul(sin(an)), K2).sub(vec3(0, 0, center));
      const a1 = y.mul(K1), rr = float(1).div(K1), tY = sin(a1).mul(rr), tZ = rr.sub(cos(a1).mul(rr)).sub(rr.mul(smoothstep(0.1, 1, s1))), tor = bend(x, tY, tZ, K2).sub(vec3(0, 0, center));
      const tube = vec3(x, tY, tZ), U = u.mul(Math.PI), Q = v.mul(TAU).add(Math.PI / 2), c = cos(U).toVar(), s = sin(U).toVar(), q = cos(Q).toVar(), c2 = c.mul(c).toVar(), c4 = c2.mul(c2).toVar(), c6 = c4.mul(c2).toVar(), c3 = c2.mul(c), c5 = c4.mul(c), c7 = c6.mul(c);
      const bx = c.mul(-2 / 15).mul(q.mul(3).sub(s.mul(30)).add(c4.mul(s).mul(90)).sub(c6.mul(s).mul(60)).add(c.mul(q).mul(s).mul(5))), by = s.mul(-1 / 15).mul(q.mul(3).sub(c2.mul(q).mul(3)).sub(c4.mul(q).mul(48)).add(c6.mul(q).mul(48)).sub(s.mul(60)).add(c.mul(q).mul(s).mul(5)).sub(c3.mul(q).mul(s).mul(5)).sub(c5.mul(q).mul(s).mul(80)).add(c7.mul(q).mul(s).mul(80))).sub(2), kl = mix(tube, vec3(bx, by, float(2 / 15).mul(c.mul(s).mul(5).add(3)).mul(sin(Q))).mul(0.2), s2);
      const la = v.mul(Math.PI), lo = u.sub(0.5).mul(TAU), sph = mix(bend(x, y, float(0), s1.mul(TAU / W).max(1e-3)).sub(vec3(0, 0, float(1).div(s1.mul(TAU / W).max(1e-3)).mul(smoothstep(0.02, 1, s1)))), vec3(sin(la).mul(sin(lo)), cos(la).negate(), sin(la).mul(cos(lo)).negate()).mul(0.28), s2);
      const A = u.mul(2).sub(1), B = v.mul(2).sub(1), dx = A.mul(sqrt(float(1).sub(B.mul(B).mul(0.5)))), dy = B.mul(sqrt(float(1).sub(A.mul(A).mul(0.5)))), r2 = dx.mul(dx).add(dy.mul(dy)).min(1), dz = sqrt(max(float(1).sub(r2), 0)), hemi = vec3(dx, dy, dz).mul(0.34).sub(vec3(0, 0, 0.1)), cap = vec3(dx.mul(dy).mul(1.0), dy.mul(dy).sub(dx.mul(dx)).mul(0.5), dy.mul(dz)).mul(0.62), pro = mix(mix(vec3(x, y, 0), hemi, s1), cap, s2);
      return cyl.mul(wc).add(mob.mul(wm)).add(tor.mul(wt)).add(kl.mul(wk)).add(sph.mul(ws)).add(pro.mul(wp)); };
    const tx = this.map.texture; this.sheet = new ParamSurface({ nu: 200, nv: 100, fn, front: 0xffffff, back: 0xffffff, metal: 0, rough: 0.35, clearcoat: 0.6, paint: (u, v) => texture(tx, vec2(u, v)).rgb.mul(0.8) }); this.sheet.glow.value = 0.12; this.body.position.set(0.62, 1.36, -0.05); this.root.add(this.body); this.add(this.sheet.mesh, this.body);
    this.touch({ object: this.map.mesh, radius: 0.5, cursor: 'grab', hint: L('Позвать жука', 'Call the beetle'), reach: 2.8, onPress: (i) => this.call(i.ray), onDrag: (i) => this.call(i.ray), onRelease: () => { this.target = null; } });
    const g = new THREE.Object3D(); g.position.copy(this.body.position); this.root.add(g); this.turnable(g, 0.36, L('Повернуть', 'Turn'), (a) => { this.spin = a * 14; this.body.rotation.y += a; }); this.kind = this.params.str('kind') as Kind;
  }
  private call(ray: THREE.Ray): void { const m = this.map.mesh, n = new THREE.Vector3(0, 0, 1).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion())), h = rayPlane(ray, m.getWorldPosition(new THREE.Vector3()), n, new THREE.Vector3()); if (!h) return; m.worldToLocal(h); const u = h.x / this.map.w + 0.5, v = h.y / this.map.h + 0.5; this.target = u > -0.1 && u < 1.1 && v > -0.1 && v < 1.1 ? [u, v] : null; }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'kind') { this.trail = []; } }
  protected onAction(k: string): void { if (k === 'clear') this.trail = []; }
  protected onReset(): void { this.b = { u: 0.3, v: 0.4, a: 0.5, m: 1 }; this.trail = []; this.jumps = 0; this.spin = 0; }
  /** Moves the beetle and applies the gluing rules at the edges. */
  private walk(dt: number): void {
    const b = this.b, v = this.num('speed') * 0.6 * dt; if (this.target) { const want = Math.atan2((this.target[1] - b.v) * H, (this.target[0] - b.u) * W), d = Math.atan2(Math.sin(want - b.a), Math.cos(want - b.a)); if (Math.hypot((this.target[1] - b.v) * H, (this.target[0] - b.u) * W) > 0.04) b.a += THREE.MathUtils.clamp(d, -4 * dt, 4 * dt); } else b.a += this.num('steer') * b.m * dt * 1.6;
    b.u += (Math.cos(b.a) * v) / W; b.v += (Math.sin(b.a) * v) / H; const k = this.kind, flipX = k === 'moebius' || k === 'klein' || k === 'projective', j0 = this.jumps;
    if (b.u < 0 || b.u >= 1) { b.u -= Math.floor(b.u); if (flipX) { b.v = 1 - b.v; b.a = -b.a; b.m = -b.m; } this.jumps++; }
    if (b.v < 0 || b.v >= 1) { if (k === 'cylinder' || k === 'moebius') { b.v = THREE.MathUtils.clamp(b.v, 0, 0.9999); b.a = -b.a; } else if (k === 'sphere') { b.v = THREE.MathUtils.clamp(b.v, 0, 0.9999); b.u = (b.u + 0.5) % 1; b.a += Math.PI; this.jumps++; } else { b.v -= Math.floor(b.v); if (k === 'projective') { b.u = 1 - b.u; b.a = Math.PI - b.a; b.m = -b.m; } this.jumps++; } }
    const l = this.trail[this.trail.length - 1]; if (!l || Math.hypot((l[0] - b.u) * W, (l[1] - b.v) * H) > 0.012) { this.trail.push([b.u, b.v, this.jumps]); if (this.trail.length > 900) this.trail.shift(); } if (j0 !== this.jumps) this.ctx.audio.blip(this.map.mesh.getWorldPosition(new THREE.Vector3()), { freq: b.m > 0 ? 990 : 740, dur: 0.12, gain: 0.06 });
  }
  protected tick(dt: number): void { this.walk(dt); }
  protected frame(dt: number, info: FrameInfo): void {
    const want = this.params.str('kind') as Kind, goal = want === this.kind ? this.num('glue') : 0; this.s += THREE.MathUtils.clamp(goal - this.s, -dt * 1.1, dt * 0.38); if (want !== this.kind && this.s <= 0.001) { this.kind = want; this.b.m = 1; this.map.invalidate(); } this.w.forEach((u, i) => { u.value = KINDS[i] === this.kind ? 1 : 0; });
    const e = (x: number) => THREE.MathUtils.smootherstep(x, 0, 1), s = this.s; if (this.kind === 'cylinder') { this.s2.value = e(s); this.s1.value = 0; } else if (this.kind === 'moebius') { this.s1.value = e(s); this.s2.value = e(s); } else { this.s1.value = e(Math.min(1, s * 2)); this.s2.value = e(Math.max(0, s * 2 - 1)); }
    this.spin *= Math.exp(-dt * 1.4); const turn = this.spin * 0.5 + (this.paused ? 0 : 0.22 * e(s)); this.body.rotation.y += turn * dt; if (s < 0.05) this.body.rotation.y += Math.atan2(Math.sin(-this.body.rotation.y), Math.cos(-this.body.rotation.y)) * Math.min(1, dt * 3); this.body.rotation.x = -0.25 * (1 - e(s)) + (this.kind === 'torus' || this.kind === 'moebius' ? 0.5 * e(s) : 0.08);
    this.map.draw(dt, (g, w, h) => this.draw(g, w, h), info.distance < 10);
  }
  private draw(g: CanvasRenderingContext2D, w: number, h: number): void {
    const k = this.kind; for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#c9a868' : '#8d6230'; g.fillRect((i / 16) * w, (j / 8) * h, w / 16 + 1, h / 8 + 1); }
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#5c1410'; g.lineWidth = 6; g.beginPath(); this.trail.forEach((p, i) => { const q = this.trail[i - 1]; if (!q || q[2] !== p[2]) g.moveTo(p[0] * w, (1 - p[1]) * h); else g.lineTo(p[0] * w, (1 - p[1]) * h); }); g.stroke();
    const arrow = (x: number, y: number, a: number, c: string, n: number) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(24 - i * 30, 0); g.lineTo(-10 - i * 30, -17); g.lineTo(-10 - i * 30, 17); g.fill(); } g.restore(); }, edge = (x0: number, y0: number, x1: number, y1: number, c: string) => { g.strokeStyle = c; g.lineWidth = 18; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const A = '#0e7a6e', B = '#c2401c', f = k === 'moebius' || k === 'klein' || k === 'projective'; edge(0, 0, 0, h, A); edge(w, 0, w, h, A); arrow(17, h / 2, -Math.PI / 2, A, 1); arrow(w - 17, h / 2, f ? Math.PI / 2 : -Math.PI / 2, A, 1);
    if (k === 'torus' || k === 'klein' || k === 'projective') { edge(0, 0, w, 0, B); edge(0, h, w, h, B); arrow(w / 2, h - 17, 0, B, 2); arrow(w / 2, 17, k === 'projective' ? Math.PI : 0, B, 2); } if (k === 'sphere') { edge(0, 0, w, 0, '#2a2420'); edge(0, h, w, h, '#2a2420'); }
    const b = this.b; g.save(); g.translate(b.u * w, (1 - b.v) * h); g.rotate(-b.a); g.scale(1.15, 1.15 * b.m); g.fillStyle = '#111'; g.beginPath(); g.ellipse(0, 0, 33, 24, 0, 0, 7); g.fill(); g.beginPath(); g.arc(32, 0, 13, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 4; for (const s of [-1, 1]) { for (const x of [-16, 0, 16]) { g.beginPath(); g.moveTo(x, s * 18); g.lineTo(x + 5, s * 35); g.stroke(); } g.beginPath(); g.moveTo(40, s * 5); g.lineTo(54, s * 13); g.stroke(); }
    g.fillStyle = '#d8321a'; g.beginPath(); g.ellipse(-2, 0, 28, 20, 0, Math.PI, 0); g.fill(); g.fillStyle = '#1f62c9'; g.beginPath(); g.ellipse(-2, 0, 28, 20, 0, 0, Math.PI); g.fill(); g.fillStyle = '#111'; for (const [x, y] of [[-12, -9], [6, -10], [-12, 9], [6, 10]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } g.restore();
    const tx = t(NAMES[k][0]); g.font = `700 ${h * 0.085}px ${FONTS.serif}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(25,16,8,.8)'; g.fillText(tx, 34, h * 0.1); g.textAlign = 'right'; g.fillText(NAMES[k][1], w - 34, h * 0.1); void INK;
  }
}
