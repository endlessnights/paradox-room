import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L, t } from '../../core/i18n';
import type { FrameInfo } from '../../core/types';
import { Flock, type FlockRules } from '../../science/boids';
import { Sparks } from '../../visual/lines';
import { INK, Screen, screenCase } from '../../visual/screen';
import { clearGlass } from './common';

const { attribute, uniform, positionLocal, normalLocal, vec3, float, mix, smoothstep, sin, cross, normalize, varying, transformNormalToView, abs, uv } = TSL;
const R = 1.04, Y0 = 0.62, Y1 = 2.78, WATER = 2.62, H = WATER - Y0 - 0.1, MID = Y0 + 0.08 + H / 2, MAXN = 1300, STEP = 1 / 30, BUB = 46;

/** One fish, nose along +X, about 1 unit long: an oval body, a forked tail and two fins. */
function fishGeometry(rings: number, sides: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const half = (s: number) => 0.16 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.85) + 0.012, wide = (s: number) => half(s) * 0.5;
  for (let i = 0; i <= rings; i++) { const s = i / rings, x = 0.5 - s * 0.82, h = i === 0 ? 0.002 : half(Math.min(0.97, s)), w = i === 0 ? 0.002 : wide(Math.min(0.97, s)); for (let j = 0; j < sides; j++) { const a = (j / sides) * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a); pos.push(x, c * h, q * w); const l = Math.hypot(c / h, q / w) || 1, slope = i < rings * 0.35 ? 0.35 : -0.2, n = [slope, c / h / l, q / w / l], m = Math.hypot(n[0], n[1], n[2]); nor.push(n[0] / m, n[1] / m, n[2] / m); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + ((j + 1) % sides); idx.push(a, a + sides, b, b, a + sides, b + sides); }
  const fin = (p: number[][]) => { for (const side of [1, -1]) { const o = pos.length / 3; for (const v of p) { pos.push(v[0], v[1], v[2]); nor.push(0, 0.1, side); } for (let i = 1; i + 1 < p.length; i++) if (side > 0) idx.push(o, o + i, o + i + 1); else idx.push(o, o + i + 1, o + i); } };
  fin([[-0.28, 0.012, 0], [-0.5, 0.17, 0], [-0.43, 0, 0], [-0.5, -0.17, 0], [-0.28, -0.012, 0]]); fin([[0.14, 0.14, 0], [-0.1, 0.215, 0], [-0.13, 0.1, 0]]); fin([[-0.02, -0.13, 0], [-0.14, -0.2, 0], [-0.16, -0.08, 0]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

/** A shoal in a tall aquarium: no leader, three simple wishes per fish. */
export class Shoal extends Experiment {
  private flock!: Flock; private a!: THREE.InstancedBufferAttribute; private v!: THREE.InstancedBufferAttribute; private mesh!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshPhysicalNodeMaterial>; private hunter!: THREE.Mesh; private hv = uniform(new THREE.Vector4(1, 0, 0, 0)); private clock = uniform(0); private acc = 0; private calm = new Float32Array(MAXN * 3); private beat = new Float32Array(MAXN);
  private bubbles!: Sparks; private screen!: Screen; private fear = 0; private max = MAXN; private tank!: THREE.Object3D; private ray = new THREE.Ray(); private inv = new THREE.Matrix4(); private hist: number[] = []; private histT = 0; private eye = new THREE.Vector3(); private look = new THREE.Vector3(1, 0, 0);
  private rules: FlockRules = { separation: 1, alignment: 1, cohesion: 1, view: 0.28, speed: 0.5, fear: 1, finger: -1 };
  constructor() {
    super({
      id: 'boids', wing: 'chaos', title: L('Стая без вожака', 'The shoal without a leader'), category: 'simplified', size: { w: 2.5, d: 2.5, h: 3.1 }, console: { x: 1.55, z: 0.95, rot: -0.5 }, view: { x: -0.15, z: 3.05, look: 1.5 }, spot: 0.12, sound: { kind: 'water', gain: 0.25, pitch: 0.9 },
      card: {
        summary: L('Никто не командует этими рыбами. Каждая видит только соседок и хочет трёх вещей: не столкнуться, плыть туда же, держаться рядом. Из этого складывается стая, похожая на единое существо.', 'Nobody commands these fish. Each sees only its neighbours and wants three things: not to collide, to swim the same way, to stay close. Out of this comes a shoal that seems to be one creature.'),
        change: L('Коснитесь стекла и ведите рукой: рыбы отпрянут или потянутся к пальцу. Выпустите хищника. Уберите выравнивание и посмотрите, что останется от стаи.', 'Touch the glass and move your hand: the fish shy away or follow the finger. Let the predator out. Take alignment away and see what remains of the shoal.'),
        observe: L('Перед хищником стая раскрывается и смыкается за ним, хотя такого правила нет. Прибор внизу показывает согласие: при слабом выравнивании оно держится около нуля, а затем резко растёт.', 'The shoal opens before the predator and closes behind it, though no rule says so. The instrument below shows the agreement: with weak alignment it stays near zero, then it rises sharply.'),
        math: L('a = s·Σ отталкивание (ближние)\n  + c·(центр соседей − x)\n  + m·(средняя скорость − v)\nСоседи: не дальше R, не больше 24\nСогласие: |Σ v/|v|| / N\nКрейг Рейнольдс, «Boids», 1987', 'a = s·Σ repulsion (near ones)\n  + c·(centre of neighbours − x)\n  + m·(mean velocity − v)\nNeighbours: within R, at most 24\nAgreement: |Σ v/|v|| / N\nCraig Reynolds, “Boids”, 1987'),
        limits: L('Настоящие рыбы чувствуют ещё и течение воды боковой линией, устают и узнают друг друга. Здесь вода ничего не весит, а рыбы не различают, где у соседки голова.', 'Real fish also feel the flow of the water with their lateral line, get tired and know each other. Here the water weighs nothing, and the fish cannot tell one neighbour from another.'),
      },
      params: {
        separation: { type: 'number', label: L('Не толкаться', 'Separation'), min: 0, max: 4, default: 2, digits: 2 },
        alignment: { type: 'number', label: L('Выравнивание', 'Alignment'), min: 0, max: 3, default: 1.6, digits: 2 },
        cohesion: { type: 'number', label: L('Сплочённость', 'Cohesion'), min: 0, max: 3, default: 0.32, digits: 2 },
        view: { type: 'number', label: L('Зоркость', 'Eyesight'), min: 0.1, max: 0.5, default: 0.36, unit: L('м', 'm'), digits: 2 },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0.1, max: 1.2, default: 0.5, unit: L('м/с', 'm/s'), digits: 2 },
        count: { type: 'number', label: L('Рыб', 'Fish'), min: 20, max: MAXN, default: 760, step: 20, digits: 0 },
        finger: { type: 'number', label: L('Ваш палец', 'Your finger'), min: -2, max: 2, default: -1, digits: 1 },
        hunter: { type: 'bool', label: L('Хищник', 'Predator'), default: true },
        knock: { type: 'action', label: L('Постучать', 'Knock') },
      },
    });
  }
  protected build(): void {
    const k = this.kit(), seg = 110, up = Y1;
    k.lathe('marbleBlack', [[1.16, 0], [1.18, 0.02], [1.18, 0.09], [1.12, 0.12], [1.08, 0.12]], [0, 0, 0], { seg }); k.lathe('walnut', [[1.08, 0.12], [1.08, 0.5]], [0, 0, 0], { seg });
    k.lathe('brass', [[1.08, 0.5], [1.11, 0.505], [1.13, 0.53], [1.13, 0.56], [1.1, 0.58], [1.09, 0.6], [1.09, Y0 + 0.03], [R - 0.02, Y0 + 0.03], [R - 0.02, Y0 - 0.02]], [0, 0, 0], { seg }); k.torus('brass', 1.085, 0.009, [0, 0.155, 0], { seg });
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * 6.2832; k.box('walnutGloss', 0.05, 0.32, 0.016, [Math.sin(a) * 1.086, 0.32, Math.cos(a) * 1.086], { r: [0, a, 0], bevel: 0.005, grain: 'y' }); k.sphere('brass', 0.013, [Math.sin(a) * 1.097, 0.45, Math.cos(a) * 1.097], 12); }
    k.cyl(clearGlass(0x0c2422, 0.03, 0.6), R + 0.012, up - Y0, [0, (up + Y0) / 2, 0], { seg });
    k.lathe('brass', [[R - 0.03, up], [R + 0.05, up], [R + 0.05, up + 0.02], [R + 0.07, up + 0.04], [R + 0.07, up + 0.07], [R, up + 0.1], [0.6, up + 0.19], [0.22, up + 0.25], [0.1, up + 0.26], [0.05, up + 0.29], [0.065, up + 0.33], [0, up + 0.37]], [0, 0, 0], { seg }); k.cyl(this.ctx.lib.glow(0x9fd8d4, 0.16), R - 0.06, 0.01, [0, up + 0.004, 0], { seg: 72 }); k.collider('cylinder', [0, 1.4, 0], [1.14, 2.8, 1.14]);
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * 0.95; k.rod('brass', [Math.cos(a) * (R + 0.03), Y0, Math.sin(a) * (R + 0.03)], [Math.cos(a) * (R + 0.03), up, Math.sin(a) * (R + 0.03)], 0.014); }
    // sand, stones and weeds
    const sand = this.ctx.lib.solid(0x705431, 0.95, 0), bump = (x: number, z: number) => 0.03 * Math.sin(x * 5 + 1) * Math.cos(z * 4) + 0.014 * Math.sin(x * 13 + z * 11);
    const bed = new THREE.RingGeometry(0.0005, R - 0.004, 72, 18), bp = bed.attributes.position; for (let i = 0; i < bp.count; i++) bp.setZ(i, bump(bp.getX(i), -bp.getY(i))); bed.computeVertexNormals(); k.geo(sand, bed, { p: [0, Y0 + 0.085, 0], r: [-Math.PI / 2, 0, 0] }); k.cyl(sand, R - 0.006, 0.07, [0, Y0 + 0.01, 0], { seg: 72 });
    const rock = this.ctx.lib.solid(0x2b3130, 0.9, 0), weed = this.ctx.lib.solid(0x1d5a35, 0.7, 0), weed2 = this.ctx.lib.solid(0x7a2233, 0.7, 0);
    for (const [x, z, r, sy] of [[-0.45, -0.3, 0.2, 1.1], [-0.2, -0.45, 0.15, 0.8], [-0.62, -0.05, 0.12, 0.7], [0.5, -0.4, 0.17, 1.4], [0.66, -0.2, 0.1, 0.8], [0.15, 0.35, 0.07, 0.6]]) k.surface(rock, (u, v) => { const a = u * 2 * Math.PI, b = v * Math.PI, q = r * (1 + 0.2 * Math.sin(a * 3 + x * 9) * Math.sin(b * 2 + z * 7) + 0.1 * Math.sin(a * 7 + b * 5)); return [x + q * Math.sin(b) * Math.cos(a), Y0 + 0.07 + q * sy * Math.cos(b), z + q * Math.sin(b) * Math.sin(a)]; }, 22, 14);
    for (let i = 0; i < 26; i++) { const c = i % 2 ? [-0.55, -0.42] : [0.58, -0.42], a = i * 2.4, r = 0.03 + 0.016 * i * 0.7, x = c[0] + r * Math.cos(a), z = c[1] + r * 0.6 * Math.sin(a), h = 0.35 + ((i * 0.37) % 1) * 0.85, w = 0.012 + 0.006 * (i % 3), ph = i; if (Math.hypot(x, z) > 0.92) continue; k.surface(i % 5 === 0 ? weed2 : weed, (u, v) => { const s = (u - 0.5) * 2 * w * Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.85)), sway = 0.05 * v * v * Math.sin(v * 5 + ph), tw = ph + v * 2; return [x + sway + s * Math.cos(tw), Y0 + 0.04 + v * h, z + sway * 0.6 + s * Math.sin(tw)]; }, 1, 14); k.surface(i % 5 === 0 ? weed2 : weed, (u, v) => { const s = (0.5 - u) * 2 * w * Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.85)), sway = 0.05 * v * v * Math.sin(v * 5 + ph), tw = ph + v * 2; return [x + sway + s * Math.cos(tw), Y0 + 0.04 + v * h, z + sway * 0.6 + s * Math.sin(tw)]; }, 1, 14); }
    const SW = 0.6, SH = 0.2; screenCase(k, SW, SH, [0, 0.33, 1.1], [-0.12, 0, 0], { mat: 'brassDark', depth: 0.04 }); this.addKit(k); this.screen = new Screen(SW, SH, 1400, 8); this.screen.mesh.position.set(0, 0.33, 1.1); this.screen.mesh.rotation.x = -0.12; this.add(this.screen.mesh);
    this.water(); this.max = Math.round(MAXN * Math.min(1, this.ctx.quality.simScale)); this.flock = new Flock(this.max, R - 0.05, H); this.school();
    this.bubbles = new Sparks(BUB); this.add(this.bubbles.mesh); this.glow(0xbfeee6, 1.0, 2.6, [0, up - 0.25, 0.1]);
    this.tank = new THREE.Object3D(); this.tank.position.y = MID; this.root.add(this.tank); const box = new THREE.Box3(new THREE.Vector3(-R, -H / 2, -R), new THREE.Vector3(R, H / 2, R)), f = this.flock;
    const at = (w: THREE.Ray) => { this.ray.copy(w).applyMatrix4(this.inv.copy(this.tank.matrixWorld).invert()); const o = this.ray.origin, d = this.ray.direction, A = d.x * d.x + d.z * d.z, s = -(o.x * d.x + o.z * d.z) / A, q = s - 0.35; f.finger.set([o.x + d.x * q, Math.max(-H / 2, Math.min(H / 2, o.y + d.y * q)), o.z + d.z * q]); };
    this.touch({ object: this.tank, box, cursor: 'drag', hint: L('коснуться стекла', 'touch the glass'), reach: 3.4, onPress: (i) => { at(i.ray); f.touching = true; }, onDrag: (i) => at(i.ray), onRelease: () => { f.touching = false; } });
    this.insideView = { label: L('Глазами рыбы', 'Through a fish’s eyes'), fov: 92, update: (cam, dt) => { const c = this.calm, p = f.pos, s = this.acc; this.look.lerp(new THREE.Vector3(c[0], c[1] * 0.6, c[2]).normalize(), 1 - Math.exp(-dt * 3)).normalize(); this.eye.set(p[0] + f.vel[0] * s, p[1] + f.vel[1] * s + MID, p[2] + f.vel[2] * s).addScaledVector(this.look, 0.06).add(new THREE.Vector3(0, 0.035, 0)).applyMatrix4(this.root.matrixWorld); cam.position.copy(this.eye); cam.up.set(0, 1, 0); cam.lookAt(this.eye.clone().add(this.look.clone().transformDirection(this.root.matrixWorld))); } };
    this.onParam();
  }
  /** Deep water behind the fish and the rippling surface above them. */
  private water(): void {
    const g = new THREE.CylinderGeometry(R - 0.006, R - 0.006, Y1 - Y0, 64, 1, true, Math.PI * 0.35, Math.PI * 1.3), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), v = uv().y, x = uv().x, shafts = sin(x.mul(34).add(this.clock.mul(0.35)).add(sin(x.mul(11).sub(this.clock.mul(0.22))).mul(2))).mul(0.5).add(0.5).pow(3).mul(v.pow(2)).mul(0.35);
    m.colorNode = mix(vec3(0.002, 0.018, 0.026), vec3(0.03, 0.2, 0.2), v.pow(1.7)).mul(float(1).add(shafts)).mul(smoothstep(1, 0.92, v).mul(0.9).add(0.1)).mul(GLOW).mul(0.5); const back = new THREE.Mesh(g, m); back.position.y = (Y0 + Y1) / 2; this.add(back); const shell = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.016, R + 0.016, Y1 - Y0, 64, 1, true, Math.PI * 0.35, Math.PI * 1.3), this.ctx.lib.solid(0x10201f, 0.5, 0.2)); shell.position.y = (Y0 + Y1) / 2; shell.castShadow = true; this.add(shell);
    const s = new THREE.MeshPhysicalNodeMaterial({ color: 0x1d6a66, roughness: 0.08, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }), p = positionLocal, wob = sin(p.x.mul(9).add(this.clock)).add(sin(p.y.mul(11).sub(this.clock.mul(1.3)))).mul(0.06); s.normalNode = normalize(transformNormalToView(vec3(wob, wob.mul(0.7), 1))); const top = new THREE.Mesh(new THREE.CircleGeometry(R - 0.004, 72), s); top.rotation.x = -Math.PI / 2; top.position.y = WATER; this.add(top);
  }
  private school(): void {
    const base = fishGeometry(this.ctx.quality.simScale < 0.6 ? 6 : 9, this.ctx.quality.simScale < 0.6 ? 6 : 8), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal); g.instanceCount = this.max;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.v = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); for (const b of [this.a, this.v]) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', this.a); g.setAttribute('iVel', this.v);
    const make = (pos: any, vel: any, size: any, seed: any, phase: any, big: boolean) => {
      const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.45, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.25 }), f = normalize(vel), side = normalize(cross(f, vec3(0, 1, 0))), up = cross(side, f), P = TSL.positionGeometry, tail = smoothstep(0.35, -0.5, P.x), bend = sin(phase.add(P.x.mul(4.2))).mul(tail.mul(tail).mul(0.13).add(0.008)), l = vec3(P.x, P.y, P.z.add(bend));
      m.positionNode = pos.add(f.mul(l.x).add(up.mul(l.y)).add(side.mul(l.z)).mul(size)); const N = normalLocal; const nv = varying(normalize(transformNormalToView(f.mul(N.x).add(up.mul(N.y)).add(side.mul(N.z))))); m.normalNode = normalize(nv); m.clearcoatNormalNode = normalize(nv);
      const q = varying(P), s = varying(seed), back = smoothstep(-0.05, 0.1, q.y), stripe = smoothstep(0.035, 0.02, abs(q.y.sub(0.02))).mul(smoothstep(-0.36, -0.2, q.x)), eye = smoothstep(0.026, 0.02, TSL.length(q.xy.sub(TSL.vec2(0.39, 0.025)))), fin = smoothstep(-0.28, -0.32, q.x);
      const warm = mix(vec3(0.5, 0.045, 0.004), vec3(0.62, 0.15, 0.008), s), body = big ? mix(vec3(0.2, 0.23, 0.24), vec3(0.02, 0.03, 0.04), back) : mix(vec3(0.42, 0.17, 0.05), warm, back.mul(0.85).add(0.1)), col = big ? mix(body, vec3(0.5, 0.06, 0.03), fin.mul(0.7)) : mix(mix(body, vec3(0.5, 0.62, 0.66), stripe.mul(0.75)), warm.mul(0.75), fin); const skin = mix(col, vec3(0.01, 0.01, 0.012), eye); m.colorNode = skin; m.emissiveNode = skin.mul(big ? 0.02 : 0.05).mul(GLOW); return m;
    };
    const ip = attribute('iPos', 'vec4'), iv = attribute('iVel', 'vec4'); this.mesh = new THREE.Mesh(g, make(ip.xyz, iv.xyz, ip.w, TSL.fract(ip.w.mul(931.7)), iv.w, false)); this.mesh.position.y = MID; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.add(this.mesh);
    const hp = vec3(0, 0, 0), h = this.hv, hm = make(hp, h.xyz, float(0.46), float(0.5), h.w, true); this.hunter = new THREE.Mesh(base, hm); this.hunter.frustumCulled = false; this.add(this.hunter); this.flock.hunter[0] = 0.5; for (let i = 0; i < MAXN; i++) this.beat[i] = Math.random() * 6.28;
  }
  protected onParam(): void { const r = this.rules; r.separation = this.num('separation'); r.alignment = this.num('alignment'); r.cohesion = this.num('cohesion'); r.view = this.num('view'); r.speed = this.num('speed'); r.finger = this.num('finger'); this.flock.count = Math.min(this.max, this.num('count')); this.flock.hunting = this.params.bool('hunter'); this.hunter.visible = this.flock.hunting; this.mesh.geometry.instanceCount = this.flock.count; }
  protected onAction(): void { this.fear = 0.55; this.flock.finger.set([0, 0, 0.5]); const p = this.root.getWorldPosition(new THREE.Vector3()); p.y = 1.5; this.ctx.audio.blip(p, { freq: 160, dur: 0.12, gain: 0.3 }); this.ctx.audio.blip(p, { freq: 900, dur: 0.05, gain: 0.12, noise: true, q: 3 }); }
  protected onReset(): void { this.flock.scatter(); this.hist.length = 0; }
  protected tick(dt: number, info: FrameInfo): void {
    if (info.tier === 'far') return; const f = this.flock; this.clock.value += dt; this.acc += dt; if (this.fear > 0) this.fear -= dt;
    while (this.acc >= STEP) { this.acc -= STEP; const keep = f.touching; if (this.fear > 0) f.touching = true; f.step(STEP, this.fear > 0 ? { ...this.rules, finger: -4 } : this.rules); f.touching = keep; }
    const e = 1 - Math.exp(-dt * 8), c = this.calm, v = f.vel; for (let i = 0; i < f.count; i++) { const o = i * 3; for (let j = 0; j < 3; j++) c[o + j] += (v[o + j] - c[o + j]) * e; this.beat[i] += dt * (5 + 22 * Math.hypot(v[o], v[o + 1], v[o + 2])); }
    const q = f.hunter; this.hunter.position.set(q[0] + q[3] * this.acc, MID + q[1] + q[4] * this.acc, q[2] + q[5] * this.acc); const h = this.hv.value as THREE.Vector4; h.x += (q[3] - h.x) * e * 0.5; h.y += (q[4] - h.y) * e * 0.5; h.z += (q[5] - h.z) * e * 0.5; h.w += dt * (4 + 9 * Math.hypot(q[3], q[4], q[5]));
    this.histT += dt; if (this.histT > 0.12) { this.histT = 0; this.hist.push(f.order()); if (this.hist.length > 120) this.hist.shift(); } this.voice?.setLevel(0.5);
  }
  protected frame(dt: number, info: FrameInfo): void {
    const f = this.flock, A = this.a.array as Float32Array, V = this.v.array as Float32Array, s = this.acc; for (let i = 0; i < f.count; i++) { const o = i * 3, k = i * 4; A[k] = f.pos[o] + f.vel[o] * s; A[k + 1] = f.pos[o + 1] + f.vel[o + 1] * s; A[k + 2] = f.pos[o + 2] + f.vel[o + 2] * s; A[k + 3] = 0.074 + 0.026 * ((i * 0.618) % 1); V[k] = this.calm[o] + 1e-5; V[k + 1] = this.calm[o + 1]; V[k + 2] = this.calm[o + 2]; V[k + 3] = this.beat[i]; }
    for (const b of [this.a, this.v]) { b.clearUpdateRanges(); b.addUpdateRange(0, f.count * 4); b.needsUpdate = true; }
    const c = new THREE.Color(0x9fe6e0), T = this.clock.value as number; for (let i = 0; i < BUB; i++) { const u = (T * (0.11 + 0.05 * ((i * 0.37) % 1)) + i * 0.618) % 1, r = 0.02 + 0.05 * u; this.bubbles.set(i, 0.1 + r * Math.sin(i * 3 + u * 14), Y0 + 0.08 + u * (WATER - Y0 - 0.1), -0.62 + r * Math.cos(i * 5 + u * 11), 0.006 + 0.006 * u); this.bubbles.color(i, c, 0.3); } this.bubbles.flush();
    this.screen.draw(dt, (g, W, Hh) => { const h = this.hist, v = h.length ? h[h.length - 1] : 0, u = Hh / 100; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${19 * u}px "PT Sans Narrow", sans-serif`; g.fillStyle = INK.text; g.fillText(t(L('согласие стаи', 'agreement')), 12 * u, 24 * u); g.font = `700 ${42 * u}px "IBM Plex Mono", monospace`; g.fillStyle = INK.amber; g.fillText(`${Math.round(v * 100)}%`, 12 * u, 66 * u); g.strokeStyle = INK.teal; g.lineWidth = 2.6 * u; g.beginPath(); h.forEach((q, i) => { const x = W * 0.45 + (i / 120) * W * 0.51, y = Hh * (0.9 - 0.8 * q); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); g.strokeStyle = INK.grid; g.strokeRect(W * 0.45, Hh * 0.1, W * 0.51, Hh * 0.8); }, info.distance < 5);
  }
  protected onDispose(): void { this.bubbles.dispose(); this.screen.dispose(); }
}
