import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { SURFACES, curvature, heading, normal, project, trace, type P3, type Surface } from '../../science/geodesics';
import { Lines } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';

const { attribute, mix, smoothstep, vec3, uniform, abs, fwidth, fract, uv } = TSL;
const S = 0.5, Y = 1.36, STEP = 0.012;

/** Porcelain surfaces on a turntable, and the straightest lines that can be drawn on them. */
export class GeodesicTable extends Experiment {
  private table = new THREE.Group(); private body!: THREE.Mesh; private surf: Surface = SURFACES.hill; private p: P3 = [...SURFACES.hill.start]; private lines = new Lines(9000, { width: 0.0055, bright: 1.7 }); private paths: P3[][] = []; private fronts: number[] = []; private mark!: THREE.Group; private grow = 0; private dirty = true; private tint = uniform(1); private screen!: Screen; private spin = 0; private shown = -1;

  constructor() {
    super({
      id: 'geodesics', wing: 'noneuclid', title: L('Прямые на кривом', 'Straight lines on a bent world'), category: 'exact', size: { w: 1.7, d: 1.5, h: 2.1 }, console: { x: 1.4, z: 0.85, rot: -0.4 }, view: { x: -0.15, z: 2.0, look: 1.25 }, spot: 0.2, transport: true,
      card: {
        summary: L('Муравей идёт по фарфору прямо, никуда не сворачивая. Его путь всё равно изгибается, потому что изогнута сама поверхность. Такие пути называют геодезическими.', 'An ant walks straight ahead on porcelain and never turns. Its path bends all the same, because the surface itself is bent. Such paths are called geodesics.'),
        change: L('Перетащите стартовую точку. Поверните веер, расширьте его до полного круга, выберите другую поверхность. Стол можно крутить.', 'Drag the starting point. Turn the fan, widen it to a full circle, choose another surface. The table turns.'),
        observe: L('Красным окрашены места, где прямые сходятся, синим те, где они разбегаются. За холмом лучи пересекаются: он работает как линза. Так же масса искривляет путь света.', 'Where straight lines draw together the surface is red, where they spread it is blue. Behind the hill the rays cross: it works as a lens. Mass bends the path of light in the same way.'),
        math: L('Ускорение только по нормали:\nx″ = −(x′ᵀ·H·x′)/|∇F|² · ∇F\nДлина окружности радиуса r:\nC ≈ 2π·r·(1 − K·r²/6)\nK > 0 меньше 2πr, K < 0 больше', 'Acceleration along the normal only:\nx″ = −(x′ᵀ·H·x′)/|∇F|² · ∇F\nLength of a circle of radius r:\nC ≈ 2π·r·(1 − K·r²/6)\nK > 0 less than 2πr, K < 0 more'),
        limits: L('Пути считаются с шагом около полусантиметра, ошибка намного меньше толщины линии. У края поверхности путь обрывается. Сравнение со светом у звёзд верно по смыслу, но там искривлено и время.', 'The paths are computed in steps of about half a centimetre, the error is far below the width of a line. At the rim a path ends. The comparison with light near stars is right in spirit, yet there time is curved as well.'),
      },
      params: {
        surface: { type: 'enum', label: L('Поверхность', 'Surface'), default: 'hill', options: [{ value: 'hill', label: L('холм', 'hill') }, { value: 'saddle', label: L('седло', 'saddle') }, { value: 'sphere', label: L('сфера', 'sphere') }, { value: 'torus', label: L('тор', 'torus') }, { value: 'horn', label: L('псевдосфера', 'pseudosphere') }, { value: 'waist', label: L('горловина', 'throat') }] },
        angle: { type: 'number', label: L('Направление', 'Direction'), min: 0, max: 360, default: 6, unit: L('°', '°'), digits: 0 },
        fan: { type: 'number', label: L('Веер', 'Fan'), min: 0, max: 360, default: 46, unit: L('°', '°'), digits: 0 },
        rays: { type: 'number', label: L('Путей', 'Paths'), min: 1, max: 41, default: 17, step: 1, digits: 0 },
        length: { type: 'number', label: L('Длина', 'Length'), min: 0.3, max: 8, default: 2.4, digits: 1 },
        fronts: { type: 'bool', label: L('Окружности', 'Circles'), default: true },
        tint: { type: 'number', label: L('Кривизна', 'Curvature'), min: 0, max: 1, default: 0.75, digits: 2 },
        again: { type: 'action', label: L('Пустить снова', 'Run again') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); k.lathe('walnutGloss', [[0.46, 0], [0.46, 0.06], [0.42, 0.1], [0.16, 0.16], [0.11, 0.3], [0.15, 0.48], [0.09, 0.62], [0.14, 0.68], [0.6, 0.7], [0.62, 0.72], [0.62, 0.755], [0.6, 0.77], [0, 0.77]], [0, 0, 0], { seg: 96 }); k.torus('brass', 0.62, 0.01, [0, 0.738, 0], { seg: 140 }); k.torus('brass', 0.45, 0.01, [0, 0.07, 0], { seg: 100 });
    screenCase(k, 0.62, 0.3, [0, 0.36, 0.42], [-0.25, 0, 0], { mat: 'brassDark', depth: 0.03 }); k.collider('cylinder', [0, 0.4, 0], [0.62, 0.8, 0]); k.collider('cylinder', [0, 1.4, 0], [0.5, 1.2, 0]); this.addKit(k);
    this.screen = new Screen(0.62, 0.3, 1300, 10); this.screen.mesh.position.set(0, 0.364, 0.438); this.screen.mesh.rotation.x = -0.25; this.root.add(this.screen.mesh); this.defer(() => this.screen.dispose());
    const q = this.kit(); q.cyl('brass', 0.5, 0.016, [0, 0.784, 0], { seg: 120 }); q.cyl('enamelBlue', 0.44, 0.004, [0, 0.793, 0], { seg: 100 }); for (let i = 0; i < 72; i++) q.at(0, 0, 0, 0, (i / 72) * Math.PI * 2).box('brassDark', 0.0025, 0.002, i % 6 ? 0.02 : 0.04, [0, 0.793, 0.47], { bevel: 0 }); q.lathe('brass', [[0.05, 0.79], [0.05, 0.8], [0.014, 0.83], [0.012, 0.96]], [0, 0, 0], { seg: 30 }); this.table.add(q.build('table')); this.root.add(this.table);
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, clearcoat: 0.35, clearcoatRoughness: 0.1, side: THREE.DoubleSide }), K = attribute('curv', 'float') as N, w = abs(K).mul(0.55), tone = w.div(w.add(1)).mul(1.5).min(1).mul(this.tint), ivory = vec3(0.56, 0.52, 0.44), g = (x: N, n: number) => { const a = abs(fract(x.mul(n).sub(0.5)).sub(0.5)), f = fwidth(x.mul(n)); return smoothstep(f.mul(1.3), f.mul(0.3), a); };
    m.colorNode = mix(mix(ivory, K.greaterThan(0).select(vec3(0.55, 0.07, 0.035), vec3(0.025, 0.14, 0.46)), tone), vec3(0.1, 0.07, 0.05), g(uv().x, 24).max(g(uv().y, 12)).mul(0.35)).mul(0.27).mul(GLOW.pow(0.5));
    this.body = new THREE.Mesh(new THREE.BufferGeometry(), m); this.body.castShadow = this.body.receiveShadow = true; const hold = new THREE.Group(); hold.position.y = Y; hold.scale.setScalar(S); this.table.add(hold); hold.add(this.body, this.lines.mesh); this.defer(() => this.body.geometry.dispose());
    const b = this.kit(); b.sphere('enamelRed', 0.042, [0, 0.03, 0], 24); b.torus('brass', 0.055, 0.009, [0, 0.008, 0], { seg: 40 }); b.rod('brass', [0, 0.03, 0], [0.16, 0.03, 0], 0.008, 10); b.lathe('brass', [[0.024, 0], [0.002, 0.06]], [0.15, 0.03, 0], { r: [0, 0, -Math.PI / 2], seg: 20 }); this.mark = b.build('start'); hold.add(this.mark);
    const rc = new THREE.Raycaster(); this.touch({ object: this.mark, radius: 0.13, cursor: 'grab', hint: L('Передвинуть начало', 'Move the start'), reach: 3.2, onDrag: (i) => { rc.ray.copy(i.ray); const h = rc.intersectObject(this.body, false)[0]; if (h) { const c = hold.worldToLocal(h.point.clone()), x = project(this.surf, [c.x, c.y, c.z]); if (this.surf.inside(x)) { this.p = x; this.dirty = true; } } } });
    this.turnable(this.table, 0.64, L('Повернуть стол', 'Turn the table'), (a) => { this.table.rotation.y += a; this.spin = a * 10; }); this.shape();
  }
  private shape(): void {
    const id = this.params.str('surface'); this.surf = SURFACES[id]; this.p = project(this.surf, [...this.surf.start]); const nu = 128, nv = 72, pos: number[] = [], nor: number[] = [], cur: number[] = [], tex: number[] = [], ix: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = id === 'sphere' ? 0.002 + (j / nv) * 0.996 : j / nv, a = this.surf.at(u, v), n = normal(this.surf, a); pos.push(...a); nor.push(...n); cur.push(curvature(this.surf, a)); tex.push(u, v); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    // triangles must face the way the normals point, or the light comes from the wrong side
    const at = (o: number[], i: number) => new THREE.Vector3().fromArray(o, ix[12000 + i] * 3), A = at(pos, 0); if (at(pos, 1).sub(A).cross(at(pos, 2).sub(A)).dot(at(nor, 0)) < 0) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setAttribute('curv', new THREE.Float32BufferAttribute(cur, 1));
    this.body.geometry.dispose(); this.body.geometry = g; this.dirty = true; this.grow = 0;
  }
  protected onParam(key: string, _v: ParamValue): void { if (key === 'surface') this.shape(); else if (key !== 'tint') this.dirty = true; }
  protected onAction(): void { this.grow = 0; }
  protected onReset(): void { this.shape(); this.table.rotation.y = 0; this.spin = 0; }
  protected getState(): unknown { return { p: this.p.map((x) => +x.toFixed(4)) }; }
  protected setState(s: any): void { if (Array.isArray(s?.p) && s.p.length === 3 && s.p.every(Number.isFinite)) { const q = project(this.surf, s.p); if (this.surf.inside(q) && Number.isFinite(q[0])) { this.p = q; this.dirty = true; } } }
  private solve(): void {
    this.dirty = false; const n = Math.round(this.num('rays')), f = this.num('fan') * (Math.PI / 180), a0 = this.num('angle') * (Math.PI / 180), full = f > 6.2, len = this.num('length'), go = (a: number, l: number, h: number) => trace(this.surf, this.p, heading(this.surf, this.p, a), l, h); this.paths = [];
    for (let i = 0; i < n; i++) this.paths.push(go(a0 + (n < 2 ? 0 : full ? (i / n) * Math.PI * 2 : (i / (n - 1) - 0.5) * f), len, STEP));
    // circumference of circles about the start, against the flat 2πr
    this.fronts = []; const m = 72, R = Array.from({ length: m }, (_, i) => go((i / m) * Math.PI * 2, 1.2, STEP * 2));
    for (let s = 0; s <= 50; s++) { let c = 0; for (let i = 0; i < m; i++) { const u = R[i][s], v = R[(i + 1) % m][s]; if (!u || !v) { c = NaN; break; } c += Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); } if (Number.isNaN(c)) break; this.fronts.push(c * (Math.PI / m / Math.sin(Math.PI / m))); }
    const x = new THREE.Vector3(...heading(this.surf, this.p, a0)), y = new THREE.Vector3(...normal(this.surf, this.p)); this.mark.position.set(...this.p); this.mark.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))); this.shown = -1;
  }
  protected tick(dt: number): void { this.grow = Math.min(this.num('length') + 0.6, this.grow + dt * 0.9); }
  protected frame(dt: number, i: FrameInfo): void {
    if (this.dirty) this.solve(); this.spin *= Math.exp(-dt * 2); this.table.rotation.y += this.spin * dt; this.tint.value = this.num('tint'); const end = Math.floor(Math.min(this.grow, this.num('length')) / STEP);
    if (end !== this.shown) {
      this.shown = end; const g = this.lines, c = new THREE.Color(), up = (p: P3): P3 => { const n = normal(this.surf, p); return [p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012]; }; g.begin(); const every = Math.max(2, Math.ceil((this.paths.length * this.num('length')) / STEP / 6500));
      this.paths.forEach((w, j) => { g.color(c.setHSL(0.09 + 0.06 * Math.cos((j / this.paths.length) * 6.283), 1, 0.52)); const m = Math.min(end, w.length - 1); g.move(...up(w[0])); for (let s = every; s < m + every; s += every) g.to(...up(w[Math.min(s, m)])); });
      if (this.params.bool('fronts')) { g.color(0x8fe8ff, 0.8); const full = this.num('fan') > 355, d = Math.round(0.2 / STEP); for (let s = d; s <= end; s += d) for (let j = 0; j + (full ? 0 : 1) < this.paths.length; j++) { const a = this.paths[j][s], b = this.paths[(j + 1) % this.paths.length][s]; if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.35) g.move(...up(a)).to(...up(b)); } } g.end();
    }
    this.screen.draw(dt, (g, w, h) => {
      g.fillStyle = INK.bg; g.fillRect(0, 0, w, h); const K = curvature(this.surf, this.p); g.textAlign = 'left'; g.fillStyle = Math.abs(K) < 0.02 ? INK.text : K > 0 ? '#ff7a5c' : '#6fb0ff'; g.font = `600 ${h * 0.11}px Inter, sans-serif`; g.fillText(`${t(L('кривизна в точке', 'curvature here'))}  K = ${K.toFixed(2)}`, w * 0.05, h * 0.14); g.font = `500 ${h * 0.075}px Inter, sans-serif`; g.fillStyle = INK.text; g.fillText(t(L('длина окружности против 2πr', 'length of a circle against 2πr')), w * 0.05, h * 0.26);
      const X = (r: number) => w * (0.08 + 0.86 * (r / 1.2)), yy = (c: number) => h * (0.92 - 0.6 * Math.min(1.1, c / 9)); g.strokeStyle = INK.axis; g.lineWidth = h * 0.006; g.beginPath(); g.moveTo(X(0), yy(9)); g.lineTo(X(0), yy(0)); g.lineTo(X(1.2), yy(0)); g.stroke(); g.setLineDash([h * 0.02, h * 0.02]); g.beginPath(); g.moveTo(X(0), yy(0)); g.lineTo(X(1.2), yy(2 * Math.PI * 1.2)); g.stroke(); g.setLineDash([]);
      g.strokeStyle = INK.amber; g.lineWidth = h * 0.014; g.beginPath(); this.fronts.forEach((c, s) => (s ? g.lineTo(X(s * STEP * 2), yy(c)) : g.moveTo(X(0), yy(0)))); g.stroke();
    }, i.distance < 5);
  }
}
