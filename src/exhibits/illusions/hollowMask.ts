import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L } from '../../core/i18n';
import type { FrameInfo, ParamValue } from '../../core/types';
import { WorkerClient } from '../../workers/call';
import type { Req } from '../../workers/illusions.worker';
import { SpotExhibit } from './common';

const { uniform, vec3, float, mix, dot, normalize, normalWorld, positionWorld, attribute, smoothstep, abs, reflect, cameraPosition, faceDirection, select, pow } = TSL;
const Y = 1.52, S = 0.86, TAU = Math.PI * 2;

/** A hollow face that refuses to look hollow. */
export class HollowMask extends SpotExhibit {
  private head = new THREE.Group(); private spin = new THREE.Group(); private ang = Math.PI + 0.35; private t = 0; private light = uniform(new THREE.Vector3(0, 0.6, 1)); private laser = uniform(0); private cam = uniform(new THREE.Vector4(1, 0, 0, 0)); private skin = uniform(0); private stick!: THREE.Group; private lamp!: THREE.Group; private level = 0.4; private sun = 0.6;
  constructor() {
    super({
      id: 'hollow-mask', wing: 'illusions', title: L('Вогнутая маска', 'The hollow mask'), category: 'exact', size: { w: 1.5, d: 1.3, h: 2.25 }, view: { x: 0, z: 2.35, look: Y }, console: { x: 1.2, z: 1.0, rot: -0.4 }, spot: 0.35,
      card: {
        summary: L('Лицо медленно поворачивается. Когда к вам обращена его вогнутая сторона, вы всё равно видите выпуклое лицо, и крутится оно в обратную сторону.', 'The face turns slowly. When its hollow side faces you, you still see a bulging face, and it seems to turn the wrong way.'),
        change: L('Остановите маску вогнутой стороной к себе и пройдите мимо: взгляд последует за вами. Переставьте лампу вниз и вверх. Включите лазер.', 'Stop the mask with the hollow side towards you and walk past: the gaze follows. Move the lamp below or above. Switch on the laser.'),
        observe: L('Лазерная линия не обманывается: на выпуклом лице она выгнута в одну сторону, на вогнутом в другую. Красный шарик закреплён на маске и крутится честно.', 'The laser line is not fooled: it bends one way on the convex face and the other way on the hollow one. The red ball is fixed to the mask and turns honestly.'),
        math: L('Свет сверху на вогнутой форме даёт\nте же тени, что свет снизу на выпуклой:\nI = max(0, n·l),  (x, y, −z) ~ (x, −y, z)\nМозг выбирает лицо: вогнутых лиц\nон никогда не встречал', 'Light from above on a hollow shape gives\nthe same shading as light from below\non a convex one: I = max(0, n·l),\n(x, y, −z) ~ (x, −y, z).\nThe brain votes for a face: it has\nnever met a hollow one'),
        limits: L('Сильнее всего иллюзия издали и одним глазом. Около двух метров и ближе стереозрение помогает её разрушить. Собственные тени внутри маски не рассчитаны.', 'The illusion is strongest from afar and with one eye. Within about two metres stereo vision helps to break it. Shadows cast by the mask on itself are not computed.'),
      },
      params: {
        motion: { type: 'enum', label: L('Движение', 'Motion'), default: 'full', options: [{ value: 'full', label: L('кругом', 'full turn') }, { value: 'rock', label: L('качается', 'rocking') }, { value: 'stop', label: L('стоит', 'still') }] },
        side: { type: 'enum', label: L('Сторона', 'Side'), default: 'hollow', options: [{ value: 'hollow', label: L('вогнутая', 'hollow') }, { value: 'convex', label: L('выпуклая', 'convex') }] },
        speed: { type: 'number', label: L('Скорость', 'Speed'), min: 0, max: 60, default: 18, unit: '°/с', digits: 0 },
        light: { type: 'number', label: L('Лампа', 'Lamp height'), min: -80, max: 80, default: 35, unit: '°', digits: 0 },
        stone: { type: 'enum', label: L('Материал', 'Material'), default: 'marble', options: [{ value: 'marble', label: L('мрамор', 'marble') }, { value: 'bronze', label: L('бронза', 'bronze') }, { value: 'painted', label: L('роспись', 'painted') }] },
        laser: { type: 'bool', label: L('Лазер', 'Laser line'), default: false },
        ball: { type: 'bool', label: L('Шарик', 'Red ball'), default: false },
      },
    });
  }
  protected async build(): Promise<void> {
    const k = this.kit(); this.markSpot(k);
    k.plinth(0.46, 0.5, [0, 0, 0], { body: 'marbleBlack', top: 'marbleBlack' }); k.label(L('КТО НА КОГО СМОТРИТ', 'WHO IS WATCHING WHOM'), [0, 0.3, 0.441], 0.033, { font: 'serif', weight: 700 });
    k.lathe('brass', [[0.2, 0.5], [0.2, 0.515], [0.1, 0.535], [0.05, 0.57], [0.042, 0.62], [0.042, 0.7], [0.062, 0.71], [0.062, 0.735], [0.04, 0.745]], [0, 0, 0], { seg: 48 });
    // lamp arm
    k.rod('brassDark', [-0.36, 0.5, 0.12], [-0.62, Y, 0.16], 0.009, 12); k.cyl('brass', 0.02, 0.05, [-0.62, Y, 0.16], { r: [0, 0, Math.PI / 2], seg: 20 }); k.lathe('brass', [[0.03, 0], [0.03, 0.008], [0.012, 0.02]], [-0.36, 0.5, 0.12], { seg: 24 });
    this.addKit(k);
    this.root.add(this.spin); const r = this.kit(), a = 0.45 * S + 0.03, b = 0.61 * S + 0.035, ring: [number, number, number][] = []; for (let i = 0; i < 96; i++) { const t = (i / 96) * TAU; ring.push([Math.cos(t) * a, Y + 0.026 + Math.sin(t) * b * (1 + 0.02 * Math.sin(t)), -0.13 * S]); }
    r.tube('brass', ring, 0.017, { sides: 14, closed: true }); r.rod('brass', [0, 0.735, 0], [0, Y - b + 0.03, -0.11], 0.017, 16); r.sphere('brass', 0.026, [0, Y - b + 0.03, -0.112], 20); r.lathe('brass', [[0.012, 0], [0.02, 0.012], [0.012, 0.03], [0.02, 0.05], [0, 0.085]], [0, Y + b + 0.03, -0.112], { seg: 24 }); this.spin.add(r.build('gimbal'));
    const client = new WorkerClient<Req, { pos: Float32Array; nor: Float32Array; ao: Float32Array; idx: Uint32Array; rim: Float32Array }>(() => new Worker(new URL('../../workers/illusions.worker.ts', import.meta.url), { type: 'module' })); const q = this.ctx.quality.simScale; const f = await client.run({ op: 'face', rings: Math.round(270 * q), segs: Math.round(400 * q) }); client.dispose();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(f.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(f.nor, 3)); g.setAttribute('ao', new THREE.BufferAttribute(f.ao, 1)); g.setIndex(new THREE.BufferAttribute(f.idx, 1)); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material()); mesh.castShadow = true; this.head.add(mesh); this.head.scale.setScalar(S); this.head.position.y = Y; this.spin.add(this.head);
    const edge = this.kit(), pts: [number, number, number][] = []; for (let i = 0; i < f.rim.length; i += 4) pts.push([f.rim[i] * S, Y + f.rim[i + 1] * S, -0.072 * S]); edge.tube('brass', pts, 0.0065, { closed: true, sides: 10 }); for (const t of [0, Math.PI]) { const i = Math.round((t / TAU) * (f.rim.length / 2)) * 2; edge.rod('brass', [f.rim[i] * S, Y + 0.026, -0.072 * S], [Math.cos(t) * a, Y + 0.026, -0.13 * S], 0.006, 10); } const top = Math.round(f.rim.length / 8) * 2, bot = Math.round((f.rim.length * 3) / 8) * 2; edge.rod('brass', [0, Y + f.rim[top + 1] * S, -0.072 * S], [0, Y + b + 0.026, -0.13 * S], 0.006, 10); edge.rod('brass', [0, Y + f.rim[bot + 1] * S, -0.072 * S], [0, Y - b + 0.04, -0.13 * S], 0.006, 10); this.spin.add(edge.build('rim'));
    const s = this.kit(); for (const z of [1, -1]) { s.rod('steel', [0, Y - 0.1 * S, 0.43 * S], [0, Y - 0.1 * S, z > 0 ? 0.68 : -0.24], 0.0035, 8); s.sphere('enamelRed', 0.028, [0, Y - 0.1 * S, z > 0 ? 0.69 : -0.25], 24); } this.stick = s.build('pointer'); this.stick.visible = false; this.spin.add(this.stick);
    const l = this.kit(); l.rod('brassDark', [0, 0, 0], [0, 0, 0.62], 0.006, 10); l.rod('brassDark', [0, 0, 0.62], [0.07, 0, 0.62], 0.006, 10); l.lathe('brass', [[0.014, -0.05], [0.03, -0.03], [0.05, 0.02], [0.052, 0.03], [0.047, 0.03]], [0.1, 0, 0.62], { seg: 28, r: [0, 0, Math.PI / 2 + Math.PI] }); l.sphere(this.ctx.lib.glow(0xffd9a0, 4), 0.024, [0.112, 0, 0.62], 16); this.lamp = l.build('lamp'); this.lamp.position.set(-0.62, Y, 0.16); this.add(this.lamp);
    const p = this.kit(); p.box('enamelBlack', 0.06, 0.06, 0.13, [0, 0, 0], { bevel: 0.008 }); p.cyl('brass', 0.014, 0.02, [0, 0, -0.07], { r: [Math.PI / 2, 0, 0], seg: 18 }); p.rod('steel', [0, -0.03, 0.02], [0, -0.48, 0.12], 0.008, 10); const pr = p.build('laser'); pr.position.set(0.43, 1.0, 0.36); pr.lookAt(this.root.localToWorld(new THREE.Vector3(0.43 + (0.43 - 0), 1.0 + (1.0 - Y), 0.36 + 0.36))); this.add(pr);
  }
  private material(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), n = normalize(normalWorld).toVar(), v = normalize(cameraPosition.sub(positionWorld)), l = normalize(this.light), p = TSL.positionLocal, ao = attribute('ao', 'float'), concave = faceDirection.lessThan(0);
    const N0 = n, dif = dot(N0, l).mul(0.82).add(0.18).max(0), sky = N0.y.mul(0.5).add(0.5), h = normalize(l.add(v)), nh = dot(N0, h).max(0), fr = pow(float(1).sub(dot(N0, v).max(0)), 4), r = reflect(v.negate(), N0);
    const tex = TSL.texture((this.ctx.lib.tex as any).marble.a, p.xy.mul(0.42).add(0.13)), vein = tex.r.mul(tex.r).mul(0.5), eye = smoothstep(0.05, 0.045, TSL.length(TSL.vec2(abs(p.x).sub(0.14), p.y.sub(0.058)))).mul(smoothstep(0.23, 0.24, p.z)), iris = smoothstep(0.026, 0.024, TSL.length(TSL.vec2(abs(p.x).sub(0.138), p.y.sub(0.06)))), pupil = smoothstep(0.012, 0.0105, TSL.length(TSL.vec2(abs(p.x).sub(0.138), p.y.sub(0.06)))), lip = smoothstep(0.034, 0.024, abs(p.y.add(0.266).add(p.x.mul(p.x).mul(0.5)))).mul(smoothstep(0.1, 0.075, abs(p.x))), hair = smoothstep(0.325, 0.345, TSL.length(TSL.vec2(p.x.mul(0.97), p.y.sub(0.13).max(0).mul(1.02).add(p.y.sub(0.13).min(0).mul(0.2))))), brow = smoothstep(0.02, 0.01, abs(p.y.sub(0.172).add(abs(p.x).sub(0.13).pow(2).mul(1.6)))).mul(smoothstep(0.03, 0.05, abs(p.x))).mul(smoothstep(0.25, 0.22, abs(p.x)));
    const marble = mix(vec3(0.74, 0.7, 0.63), vec3(0.4, 0.37, 0.34), vein), bronze = mix(vec3(0.5, 0.27, 0.11), vec3(0.12, 0.26, 0.21), smoothstep(0.75, 0.35, ao).mul(0.7)), paint = mix(mix(mix(mix(mix(vec3(0.78, 0.5, 0.36), vec3(0.72, 0.26, 0.2), lip.mul(0.8)), vec3(0.12, 0.06, 0.03), brow.mul(0.85)), vec3(0.85, 0.82, 0.76), eye), vec3(0.1, 0.25, 0.3), iris.mul(eye)), vec3(0.01), pupil.mul(eye)), painted = mix(paint, vec3(0.16, 0.075, 0.03), hair);
    const base = select(this.skin.lessThan(0.5), marble, select(this.skin.lessThan(1.5), bronze, painted)), gloss = select(this.skin.lessThan(0.5), float(0.16), select(this.skin.lessThan(1.5), float(0.75), float(0.1))), env = mix(vec3(0.1, 0.07, 0.05), vec3(0.8, 0.85, 0.95), smoothstep(-0.3, 0.9, r.y));
    const occ = select(concave, float(0.94), ao), lit = base.mul(vec3(1, 0.88, 0.7).mul(dif).mul(1.25).add(mix(vec3(0.15, 0.11, 0.09), vec3(0.28, 0.32, 0.4), sky).mul(0.7)).mul(occ)).add(vec3(1, 0.92, 0.78).mul(pow(nh, 38)).mul(gloss).mul(occ)).add(env.mul(fr.mul(0.6).add(0.05)).mul(gloss).mul(occ));
    const q = abs(dot(positionWorld, this.cam.xyz).sub(this.cam.w)), beam = smoothstep(0.0034, 0.0016, q).add(smoothstep(0.02, 0.0, q).mul(0.12)).mul(this.laser); m.colorNode = lit.mul(float(1).sub(this.laser.mul(0.45))).add(vec3(1, 0.06, 0.03).mul(beam).mul(2.4)).mul(GLOW).mul(0.62); return m;
  }
  protected onParam(k: string, _v: ParamValue): void { if (k === 'ball') this.stick.visible = this.params.bool('ball'); }
  protected onReset(): void { this.ang = Math.PI + 0.35; this.t = 0; this.stick.visible = false; }
  protected getState(): unknown { return { a: +this.ang.toFixed(3) }; }
  protected setState(s: any): void { if (Number.isFinite(s?.a)) this.ang = s.a; }
  protected tick(dt: number): void {
    const m = this.params.str('motion'), v = (this.num('speed') * Math.PI) / 180, home = this.params.str('side') === 'hollow' ? Math.PI : 0; if (m === 'full') { this.ang = (this.ang + v * dt) % TAU; return; }
    this.t += dt * v; const goal = home + (m === 'rock' ? Math.sin(this.t * 1.6) * 0.62 : 0), d = ((((goal - this.ang + Math.PI) % TAU) + TAU) % TAU) - Math.PI; this.ang += d * (1 - Math.exp(-3 * dt));
  }
  protected frame(dt: number, _i: FrameInfo): void {
    this.hold(dt); this.spin.rotation.y = this.ang; const k = 1 - Math.exp(-5 * dt); this.sun += ((this.num('light') * Math.PI) / 180 - this.sun) * k; this.level += ((this.params.bool('laser') ? 1 : 0) - this.level) * k; this.laser.value = this.level; this.skin.value = ['marble', 'bronze', 'painted'].indexOf(this.params.str('stone'));
    this.lamp.rotation.x = -this.sun; const q = this.root.quaternion; (this.light.value as THREE.Vector3).set(-0.32, Math.sin(this.sun), Math.cos(this.sun)).applyQuaternion(q).normalize();
    // the laser sheet: a vertical plane through the projector and the axis
    const n = new THREE.Vector3(0.36, 0, -0.43).normalize().applyQuaternion(q), p = this.root.localToWorld(new THREE.Vector3(0, Y, 0)); (this.cam.value as THREE.Vector4).set(n.x, n.y, n.z, n.dot(p));
  }
}
