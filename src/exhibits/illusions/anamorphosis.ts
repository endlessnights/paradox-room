import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { Lines, Rods } from '../../visual/lines';
import { bounce, voronoi } from '../../science/catoptric';
import type { Face, P2, P3 } from '../../science/perspective';
import { EYE, FaceMesh, SpotExhibit } from './common';
import { emblem, painting } from './paintings';

const { uniform, vec2, vec3, float, texture, positionWorld, positionLocal, cameraPosition, normalWorld, reflect, length, mix, smoothstep, abs, select } = TSL;
const ZE = 1.52, TOP = 0.8, R = 0.165, H = 0.38, CZ = -0.2, RT = 0.74, PW = 0.28, PH = 0.228, PB = 0.008, TAU = Math.PI * 2;
/** Emblem: angular radius, height above the horizon, nearest and farthest shard, height of the frame. */
const AR = 0.272, UP = 0.115, NEAR = 2.62, FAR = 3.95, HT = 3.28, W = 1.27;

/** A painting that only a cylinder can read, and an emblem that falls together from one place. */
export class Anamorphosis extends SpotExhibit {
  private art!: HTMLCanvasElement; private tex!: THREE.CanvasTexture; private plate!: THREE.RenderTarget; private stage = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-RT, RT, RT, -RT, 0, 4); private dirty = 3;
  private mirror = new THREE.Group(); private lift = 0; private liftU = uniform(0); private table!: THREE.Mesh; private hit!: THREE.Mesh; private toRoot = uniform(new THREE.Matrix4()); private rays!: Lines;
  private shards!: FaceMesh; private depths: number[] = []; private open = 1; private shown = NaN; private wires!: Rods; private last: P2 | null = null; private hue = 0;
  constructor() {
    super({
      id: 'anamorphosis', wing: 'illusions', title: L('Анаморфозы', 'Anamorphoses'), category: 'exact', size: { w: 2.7, d: 3.2, h: 3.4 }, view: { x: 0, z: ZE, look: 1.42 }, console: { x: 1.3, z: 0.95, rot: -0.45 }, spot: 0.4,
      card: {
        summary: L('На столе размазана непонятная картина, а в зеркальном цилиндре она собирается в рисунок. За столом висят осколки эмблемы: с отметки они складываются в целый круг.', 'A smeared painting lies on the table, and the mirror cylinder pulls it together into a picture. Behind it hang the shards of an emblem: from the mark they join into a full circle.'),
        change: L('Выберите «свой» рисунок и водите мышью по столу, глядя в зеркало. Поднимите цилиндр. Сдвиньте осколки в одну плоскость и раздвиньте снова.', 'Choose “yours” and draw on the table with the mouse while looking into the mirror. Lift the cylinder. Bring the shards into one plane and spread them again.'),
        observe: L('Прямая в зеркале на столе превращается в дугу. Осколки разной величины: дальние намного больше, хотя с отметки это не заметно.', 'A straight line in the mirror becomes an arc on the table. The shards differ in size: the far ones are much larger, although from the mark you cannot tell.'),
        math: L('r = d − 2(d·n)n: отражение от цилиндра\nТочка стола: луч глаз > зеркало > стол\nОсколок на глубине s:\nP = E + s·(Q − E), размер растёт как s', 'r = d − 2(d·n)n: reflection in the cylinder\nTable point: ray eye > mirror > table\nShard at depth s:\nP = E + s·(Q − E), its size grows as s'),
        limits: L('Обе картины рассчитаны для одного глаза над отметкой. В цилиндре отражаются стол и свет зала, но не сами посетители.', 'Both pictures are computed for a single eye above the mark. The cylinder reflects the table and the light of the hall, but not the visitors.'),
      },
      params: {
        image: { type: 'enum', label: L('Картина', 'Painting'), default: 'cat', options: [{ value: 'cat', label: L('кот', 'cat') }, { value: 'ship', label: L('корабль', 'ship') }, { value: 'grid', label: L('сетка', 'grid') }, { value: 'own', label: L('свой', 'yours') }] },
        lift: { type: 'number', label: L('Цилиндр', 'Cylinder'), min: 0, max: 1, default: 0, digits: 2 },
        spread: { type: 'number', label: L('Осколки', 'Shards'), min: 0, max: 1, default: 1, digits: 2 },
        rays: { type: 'bool', label: L('Лучи', 'Rays'), default: false },
        clear: { type: 'action', label: L('Стереть', 'Wipe'), color: 0xb3261c },
      },
    });
  }
  protected build(): void {
    const k = this.kit(); this.markSpot(k);
    k.lathe('walnutGloss', [[RT + 0.055, TOP - 0.035], [RT + 0.07, TOP - 0.02], [RT + 0.07, TOP + 0.004], [RT + 0.058, TOP + 0.016], [RT + 0.03, TOP + 0.016], [RT + 0.006, TOP + 0.004]], [0, 0, 0], { seg: 96 });
    k.lathe('brass', [[RT + 0.006, TOP + 0.004], [RT + 0.002, TOP + 0.007], [RT - 0.004, TOP + 0.001]], [0, 0, 0], { seg: 96 }); k.lathe('walnut', [[0.1, TOP - 0.07], [RT - 0.02, TOP - 0.045], [RT + 0.055, TOP - 0.035]], [0, 0, 0], { seg: 72 });
    k.lathe('walnutGloss', [[0.16, 0.1], [0.17, 0.12], [0.11, 0.16], [0.075, 0.2], [0.065, 0.27], [0.085, 0.33], [0.1, 0.42], [0.085, 0.52], [0.06, 0.58], [0.07, 0.64], [0.12, 0.7], [0.14, TOP - 0.06]], [0, 0, 0], { seg: 56 }); k.torus('brass', 0.067, 0.008, [0, 0.265, 0], { seg: 40 }); k.torus('brass', 0.062, 0.008, [0, 0.585, 0], { seg: 40 });
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a); k.tube('walnutGloss', [[c * 0.08, 0.16, s * 0.08], [c * 0.22, 0.15, s * 0.22], [c * 0.38, 0.06, s * 0.38], [c * 0.48, 0.035, s * 0.48]], 0.033, { smooth: 24, sides: 14 }); k.sphere('brass', 0.034, [c * 0.48, 0.034, s * 0.48], 18); }
    k.collider('cylinder', [0, TOP / 2, 0], [RT + 0.06, TOP, RT + 0.06]);
    // ---- frame for the shards
    const z0 = ZE - NEAR + 0.12, z1 = ZE - FAR - 0.12;
    for (const x of [-W, W]) { for (const z of [z0, z1]) { k.lathe('steelDark', [[0.11, 0], [0.11, 0.015], [0.04, 0.03], [0.022, 0.06]], [x, 0, z], { seg: 32 }); k.cyl('steelDark', 0.016, HT - 0.02, [x, HT / 2, z], { seg: 16 }); k.sphere('brass', 0.026, [x, HT, z], 16); k.collider('cylinder', [x, 1, z], [0.05, 2, 0.05]); } k.rod('steelDark', [x, HT, z0], [x, HT, z1], 0.014, 14); }
    for (const z of [z0, z1]) k.rod('steelDark', [-W, HT, z], [W, HT, z], 0.014, 14);
    this.contact(0, (z0 + z1) / 2, 1.5, 1.0); k.collider('box', [0, 1.6, (z0 + z1) / 2], [1.9, 2.2, z0 - z1]); this.addKit(k);
    // ---- the painting, drawn into a plate seen from above
    this.art = document.createElement('canvas'); this.art.width = 1024; this.art.height = Math.round((1024 * PH) / PW); this.tex = new THREE.CanvasTexture(this.art); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.draw(this.params.str('image'));
    const n = 110, g = new THREE.BufferGeometry(), P: number[] = [], U: number[] = [], I: number[] = [], e: P3 = [0, EYE - TOP, ZE - CZ];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const b = bounce(e, [(i / n - 0.5) * PW, PB + (j / n) * PH, 0], R)!; P.push(b.table[0], b.table[1], b.table[2] + CZ); U.push(i / n, j / n); if (i < n && j < n) { const a = j * (n + 1) + i; I.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const pm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); pm.colorNode = texture(this.tex).rgb; const pic = new THREE.Mesh(g, pm); pic.frustumCulled = false; pic.position.y = 0.01; this.stage.add(pic);
    this.hit = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); this.hit.position.y = TOP; this.hit.visible = false; this.root.add(this.hit);
    const pq = positionWorld.xz.sub(vec2(0, CZ)), pr = length(pq), line = (d: N) => smoothstep(0.0011, 0.0004, abs(d)), gr = line(TSL.fract(pr.div(0.08)).sub(0.5).mul(0.08)).add(line(TSL.fract(TSL.atan(pq.y, pq.x).mul(36 / TAU)).sub(0.5).mul(TAU / 36).mul(pr))).clamp(0, 1);
    const paper = new THREE.MeshBasicNodeMaterial(); paper.colorNode = mix(vec3(0.7, 0.62, 0.46), vec3(0.45, 0.33, 0.18), gr.mul(0.32).mul(smoothstep(R, R + 0.05, pr))); const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2 * RT, 2 * RT), paper); sheet.rotation.x = -Math.PI / 2; this.stage.add(sheet);
    this.cam.position.set(0, 2, 0); this.cam.up.set(0, 0, -1); this.cam.lookAt(0, 0, 0); this.plate = new THREE.RenderTarget(2048, 2048, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.plate.texture.anisotropy = 8;
    const look = (p: N): N => { const d = length(p.xz.sub(vec2(0, CZ))), shade = smoothstep(0, 0.07, d.sub(R)).mul(0.45).add(0.55), off = mix(shade, float(1), smoothstep(0, 0.2, this.liftU)), fall = float(1.06).sub(length(p.xz).mul(0.42)); return texture(this.plate.texture, vec2(p.x.div(2 * RT).add(0.5), p.z.div(2 * RT).add(0.5))).rgb.mul(off).mul(fall).mul(GLOW); };
    const tm = new THREE.MeshBasicNodeMaterial(); tm.colorNode = look(positionLocal); const disc = new THREE.CircleGeometry(RT + 0.004, 96); disc.rotateX(-Math.PI / 2); this.table = new THREE.Mesh(disc, tm); this.table.position.y = TOP + 0.001; this.add(this.table);
    // ---- the mirror: rays that meet the table are followed exactly, all others see the hall
    const mm = new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.03 }), o = this.toRoot.mul(TSL.vec4(positionWorld, 1)).xyz, d = this.toRoot.mul(TSL.vec4(reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld), 0)).xyz, q = o.add(d.mul(float(TOP).sub(o.y).div(d.y))), on = d.y.lessThan(-0.001).and(length(q.xz).lessThan(RT));
    mm.colorNode = select(on, vec3(0.02), vec3(0.93, 0.94, 0.95)); mm.emissiveNode = select(on, look(q).mul(0.93), vec3(0)); const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 128, 1, true), mm); tube.position.y = H / 2 + 0.004; tube.castShadow = true; this.mirror.add(tube);
    const c = this.kit(); c.lathe('brass', [[R - 0.004, 0], [R + 0.003, 0], [R + 0.003, 0.005], [R, 0.006]], [0, 0, 0], { seg: 96 }); c.lathe('brass', [[R, H - 0.002], [R + 0.006, H + 0.002], [R + 0.006, H + 0.012], [R - 0.02, H + 0.02], [R - 0.05, H + 0.026], [0.02, H + 0.04], [0.012, H + 0.055], [0.022, H + 0.07], [0.016, H + 0.088], [0, H + 0.092]], [0, 0, 0], { seg: 96 }); this.mirror.add(c.build('mirror-cap')); this.mirror.position.set(0, TOP + 0.002, CZ); this.add(this.mirror);
    this.turnable(this.mirror, 0.2, L('поднять цилиндр', 'lift the cylinder'), (r) => this.params.set('lift', Math.min(1, Math.max(0, this.num('lift') + r * 0.4))));
    this.touch({ object: this.table, box: new THREE.Box3(new THREE.Vector3(-RT, -0.02, CZ + R + 0.02), new THREE.Vector3(RT, 0.01, RT)), cursor: 'grab', hint: () => (this.params.str('image') === 'own' ? L('рисовать', 'draw') : L('выберите картину «свой»', 'choose the painting “yours”')), reach: 3, onPress: (i) => { this.last = null; this.hue += 47; this.stroke(i.ray); }, onDrag: (i) => this.stroke(i.ray), onRelease: () => { this.last = null; } });
    this.rays = new Lines(64, { width: 0.004, additive: false }); this.rays.mesh.visible = false; this.add(this.rays.mesh);
    this.hang();
  }
  private hang(): void {
    const sites: P2[] = []; let seed = 7, tries = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (sites.length < 19 && tries++ < 20000) { const p: P2 = [rnd() * 2 - 1, rnd() * 2 - 1]; if (Math.hypot(...p) < 0.95 && sites.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) > 0.36)) sites.push(p); }
    const rim: P2[] = []; for (let i = 0; i < 120; i++) rim.push([Math.cos((i / 120) * TAU), Math.sin((i / 120) * TAU)]);
    // higher shards hang nearer, so from the mark every wire hides behind the shard above it
    const polys = voronoi(sites, rim), order = sites.map((_, i) => i).sort((a, b) => sites[b][1] - sites[a][1]), faces: Face[] = [], E = this.eye, at = (v: P2, s: number): P3 => [E[0] + v[0] * AR * s, E[1] + (UP + v[1] * AR) * s, E[2] - s];
    order.forEach((id, tag) => {
      const c0 = sites[id], f = 1 + (0.012 * tag) / order.length, p = polys[id].map((v): P2 => [c0[0] + (v[0] - c0[0]) * f, c0[1] + (v[1] - c0[1]) * f]); this.depths.push(NEAR + ((FAR - NEAR) * tag) / (order.length - 1));
      faces.push({ tag, p: p.map((v) => at(v, 1)) }, { tag: tag + 100, p: [...p].reverse().map((v) => at(v, 1.01)) }); p.forEach((v, i) => { const w = p[(i + 1) % p.length]; faces.push({ tag: tag + 200, p: [at(w, 1), at(v, 1), at(v, 1.01), at(w, 1.01)] }); });
    });
    const em = new THREE.CanvasTexture(emblem()); em.colorSpace = THREE.SRGBColorSpace; em.anisotropy = 8; this.defer(() => em.dispose());
    const rel = positionLocal.sub(vec3(...E)), uv = vec2(rel.x.div(rel.z.negate()).div(2 * AR), rel.y.div(rel.z.negate()).sub(UP).div(2 * AR)).add(0.5), front = TSL.attribute('tint', 'vec3').x, m = new THREE.MeshStandardNodeMaterial({ roughness: 0.32 });
    m.colorNode = mix(vec3(0.55, 0.36, 0.13), vec3(0.01), front); m.metalnessNode = front.oneMinus(); m.emissiveNode = texture(em, uv).rgb.mul(front).mul(GLOW).mul(0.85);
    this.shards = new FaceMesh(faces, m, (f) => new THREE.Color(f.tag < 100 ? 1 : 0, 0, 0)); this.add(this.shards.mesh); this.wires = new Rods(80, { metal: 1, rough: 0.4, detail: 8 }); this.add(this.wires.mesh);
  }
  private stroke(ray: THREE.Ray): void {
    if (this.params.str('image') !== 'own') return;
    const rc = new THREE.Raycaster(ray.origin, ray.direction, 0, 6); rc.layers.enableAll(); this.hit.updateWorldMatrix(true, false); const h = rc.intersectObject(this.hit, false)[0]; if (!h?.uv) { this.last = null; return; }
    const c = this.art.getContext('2d')!, x = h.uv.x * this.art.width, y = (1 - h.uv.y) * this.art.height; c.strokeStyle = c.fillStyle = `hsl(${this.hue % 360} 70% 38%)`; c.lineWidth = 34; c.lineCap = 'round'; c.beginPath();
    if (this.last) { c.moveTo(...this.last); c.lineTo(x, y); c.stroke(); } else { c.arc(x, y, 17, 0, TAU); c.fill(); } this.last = [x, y]; this.tex.needsUpdate = true; this.dirty = 2;
  }
  private draw(what: string): void { painting(this.art, what); this.tex.needsUpdate = true; this.dirty = 4; }
  private shape(): void {
    this.shown = this.open; const E = this.eye, flat = (NEAR + FAR) / 2, s = this.depths.map((d) => flat + (d - flat) * this.open); this.shards.update((p, f) => { const k = s[f.tag % 100]; return [E[0] + (p[0] - E[0]) * k, E[1] + (p[1] - E[1]) * k, E[2] + (p[2] - E[2]) * k]; });
    let i = 0; const c = new THREE.Color(0x3b3f44);
    for (const f of this.shards.faces) if (f.tag < 100) {
      const k = s[f.tag], cx = f.p.reduce((a, p) => a + p[0], 0) / f.p.length; let y = -9; for (let j = 0; j < f.p.length; j++) { const a = f.p[j], b = f.p[(j + 1) % f.p.length]; if ((a[0] - cx) * (b[0] - cx) <= 0 && Math.abs(a[0] - b[0]) > 1e-9) y = Math.max(y, a[1] + ((b[1] - a[1]) * (cx - a[0])) / (b[0] - a[0])); }
      const z = E[2] - k - 0.008; this.wires.set(i, cx * k, E[1] + (y - E[1]) * k - 0.02, z, cx * k, HT, z, 0.0016); this.wires.color(i++, c); this.wires.set(i, -W, HT, z, W, HT, z, 0.005); this.wires.color(i++, c);
    }
    this.wires.count = i; this.wires.flush();
  }
  protected onParam(k: string, v: ParamValue): void { if (k === 'image') this.draw(String(v)); if (k === 'rays') this.rays.mesh.visible = !!v; }
  protected onAction(k: string): void { if (k !== 'clear') return; if (this.params.str('image') !== 'own') this.params.set('image', 'own'); this.draw('own'); }
  protected onReset(): void { this.draw('cat'); this.rays.mesh.visible = false; }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); (this.toRoot.value as THREE.Matrix4).copy(this.root.matrixWorld).invert(); const k = 1 - Math.exp(-6 * dt);
    this.lift += (this.num('lift') - this.lift) * k; this.liftU.value = this.lift; this.mirror.position.y = TOP + 0.002 + this.lift * 0.34;
    this.open += (this.num('spread') - this.open) * k; if (Math.abs(this.open - this.num('spread')) < 0.001) this.open = this.num('spread'); if (this.open !== this.shown) this.shape();
    if (this.dirty > 0) { this.dirty--; const r = this.ctx.renderer, t = r.getRenderTarget(), m = r.getMRT(), a = r.autoClear; r.setMRT(null); r.autoClear = true; r.setRenderTarget(this.plate); r.render(this.stage, this.cam); r.setRenderTarget(t); r.setMRT(m); r.autoClear = a; }
    if (!this.params.bool('rays')) return; this.rays.begin(); const e: P3 = [0, EYE - TOP, ZE - CZ], a = new THREE.Color(0xffb52e), b = new THREE.Color(0xff5a2a);
    for (const u of [-0.42, -0.2, 0, 0.2, 0.42]) for (const v of [0.15, 0.85]) { const q = bounce(e, [u * PW, PB + v * PH, 0], R)!, m = q.mirror; this.rays.color(a).move(0, EYE, ZE).to(m[0], m[1] + TOP, m[2] + CZ); this.rays.color(b).move(m[0], m[1] + TOP, m[2] + CZ).to(q.table[0], TOP + 0.003, q.table[2] + CZ); }
    this.rays.end();
  }
  protected onDispose(): void { this.plate?.dispose(); this.tex?.dispose(); }
}
