/** Helpers shared by the hall of waves: pure tones, light from the hall for bent rays, a map of light behind moving water. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import type { AudioEngine } from '../../audio/audio';

const { vec2, vec3, vec4, float, attribute, varying, dFdx, dFdy, abs, normalize, refract, Fn, Discard } = TSL;

/**
 * A tone that follows a simulation: one or several partials with their own level. Silences itself when `set` is not
 * called for a quarter of a second, so an exhibit that falls asleep never leaves a whistle behind.
 */
export class Tone {
  private nodes: { osc: OscillatorNode[]; amp: GainNode[]; out: GainNode; pan: PannerNode; ac: AudioContext } | null = null; private pos = new THREE.Vector3();
  constructor(private audio: AudioEngine, private at: THREE.Object3D, private partials = 1, private type: OscillatorType = 'sine', private ref = 1.1) {}
  private make(): typeof this.nodes {
    const ac = this.audio.context, bus = this.audio.fxBus; if (!ac || !bus || ac.state !== 'running') return null;
    const pan = ac.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = this.ref; pan.rolloffFactor = 1.8; const out = ac.createGain(); out.gain.value = 0; out.connect(pan).connect(bus);
    const osc: OscillatorNode[] = [], amp: GainNode[] = []; for (let i = 0; i < this.partials; i++) { const o = ac.createOscillator(), a = ac.createGain(); o.type = this.type; a.gain.value = 0; o.connect(a).connect(out); o.start(); osc.push(o); amp.push(a); } return (this.nodes = { osc, amp, out, pan, ac });
  }
  /** Frequencies in hertz and levels 0..1 of the partials, overall volume; `glide` is the time to follow, in seconds. */
  set(freq: ArrayLike<number> | number, level: ArrayLike<number> | number, volume: number, glide = 0.03): void {
    if (volume < 1e-4 && !this.nodes) return; const n = this.nodes ?? this.make(); if (!n) return; const t = n.ac.currentTime, f = typeof freq === 'number' ? [freq] : freq, l = typeof level === 'number' ? [level] : level;
    for (let i = 0; i < this.partials; i++) { const v = i < l.length ? l[i] : 0, q = i < f.length ? f[i] : 0; if (q > 0) n.osc[i].frequency.setTargetAtTime(Math.min(16000, q), t, glide); n.amp[i].gain.setTargetAtTime(q > 20 && q < 15000 && Number.isFinite(v) ? v : 0, t, glide); }
    this.at.getWorldPosition(this.pos); n.pan.positionX.value = this.pos.x; n.pan.positionY.value = this.pos.y; n.pan.positionZ.value = this.pos.z;
    n.out.gain.cancelScheduledValues(t); n.out.gain.setTargetAtTime(Math.min(0.5, volume), t, Math.max(0.02, glide)); n.out.gain.setTargetAtTime(0, t + 0.25, 0.06);
  }
  stop(): void { const n = this.nodes; this.nodes = null; if (!n) return; for (const o of n.osc) o.stop(); n.pan.disconnect(); }
}

/** A plucked or struck string: a decaying sum of partials rendered by the browser. */
export function pluckSound(audio: AudioEngine, p: THREE.Vector3, freq: number, amps: ArrayLike<number>, gain = 0.2, decay = 2.2): void {
  const ac = audio.context, bus = audio.fxBus; if (!ac || !bus || ac.state !== 'running') return; const t = ac.currentTime, pan = ac.createPanner(); pan.panningModel = 'HRTF'; pan.refDistance = 1.1; pan.rolloffFactor = 1.5; pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z; pan.connect(bus);
  let sum = 1e-6; for (let i = 0; i < amps.length; i++) sum += Math.abs(amps[i]);
  for (let i = 0; i < Math.min(14, amps.length); i++) { const f = freq * (i + 1), a = (Math.abs(amps[i]) / sum) * gain; if (a < gain * 0.002 || f > 9000) continue; const o = ac.createOscillator(), g = ac.createGain(), d = decay / (1 + i * 0.35); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-5, t + d); o.connect(g).connect(pan); o.start(t); o.stop(t + d + 0.05); }
  setTimeout(() => pan.disconnect(), (decay + 0.5) * 1000);
}

/** Light arriving from the world direction `d`, taken from the reflection cubes of the hall. For shaders that bend rays themselves. */
export function hallLight(d: N, rough: N | number = 0): N {
  const make = (THREE.MeshStandardNodeMaterial.prototype as any).setupEnvironment, node = make.call({ userData: {} }, null) as { env?: { radiance(d: N, r: N): N } } | null;
  return node?.env ? node.env.radiance(d, typeof rough === 'number' ? float(rough) : rough) : vec3(0.1).mul(GLOW);
}

/**
 * Picture that a lamp draws through moving water: every vertex of a fine grid is a ray that is refracted by the surface
 * and lands on a screen `drop` metres lower. Where the net folds, light adds up and caustics appear.
 * `at(p)` looks the picture up at a point of the screen, p = (x, z) in metres.
 */
export class WaterLight {
  readonly target: THREE.RenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mesh: THREE.Mesh; private tex: N;
  constructor(private renderer: THREE.WebGPURenderer, private half: [number, number], size: [number, number], px: number, slope: (p: N) => N, drop: N, through: (p: N) => N) {
    const [hx, hz] = half, g = new THREE.PlaneGeometry(size[0], size[1], Math.round(px * 0.5), Math.round((px * 0.5 * size[1]) / size[0])), w = px, h = Math.round((px * hz) / hx); this.target = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }), p = attribute('position', 'vec3').xy, s = slope(p), t = refract(vec3(0, -1, 0), normalize(vec3(s.x.negate(), 1, s.y.negate())), float(1 / 1.333)), a = t.xz.mul(1.333), hit = p.add(a.div(float(1).sub(a.dot(a)).max(0.05).sqrt()).mul(drop)); // leaves through the flat glass bottom
    m.vertexNode = vec4(hit.x.div(hx), hit.y.div(hz), 0.5, 1); const q = varying(p); m.fragmentNode = Fn(() => { Discard(through(q).lessThan(0.5)); const u = dFdx(q), v = dFdy(q), k = abs(u.x.mul(v.y).sub(u.y.mul(v.x))).div(((2 * hx) / w) * ((2 * hz) / h)); return vec4(vec3(k.min(16)), 1); })(); m.fog = false;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.tex = TSL.texture(this.target.texture);
  }
  at(p: N): N { return this.tex.sample(vec2(p.x.div(this.half[0]).mul(0.5).add(0.5), float(0.5).sub(p.y.div(this.half[1]).mul(0.5)))).x; }
  render(): void { const r = this.renderer, t = r.getRenderTarget(), m = r.getMRT(), c = r.getClearColor(_c), a = r.getClearAlpha(); r.setMRT(null); r.setRenderTarget(this.target); r.setClearColor(0x000000, 1); r.render(this.scene, this.cam); r.setRenderTarget(t); r.setMRT(m); r.setClearColor(c, a); }
  dispose(): void { this.target.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
const _c = new THREE.Color() as any;

/** Number with a decimal comma in Russian. */
export const num = (v: number, d = 1): { ru: string; en: string } => ({ ru: v.toFixed(d).replace('.', ','), en: v.toFixed(d) });

/** Where a ray meets the plane z = `z` of an object, in the coordinates of that object. */
export function onPane(o: THREE.Object3D, ray: THREE.Ray, z = 0): THREE.Vector3 | null { const r = _r.copy(ray).applyMatrix4(_m.copy(o.matrixWorld).invert()), k = (z - r.origin.z) / r.direction.z; return Number.isFinite(k) && k > 0 ? r.origin.clone().addScaledVector(r.direction, k) : null; }
const _r = new THREE.Ray(), _m = new THREE.Matrix4();

/** Small gas flames as cards that turn towards the visitor. `set(i, x, y, z, height)`; the width follows the height. */
export class Flames {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial>; readonly time = TSL.uniform(0); private a: THREE.InstancedBufferAttribute;
  constructor(readonly n: number, width = 0.02, slim = 0.16, bright = 1) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0); g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setIndex(q.index); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('fA', this.a); g.instanceCount = n;
    const { sin, sqrt, smoothstep, mix, pow, positionLocal, cameraPosition, modelWorldMatrixInverse, uv, hash, instanceIndex } = TSL;
    const A = attribute('fA', 'vec4'), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(A.xyz), side = normalize(vec3(eye.z, 0, eye.x.negate())), W = A.w.mul(slim).add(width), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }); m.positionNode = A.xyz.add(side.mul(positionLocal.x.mul(W))).add(vec3(0, positionLocal.y.mul(A.w), 0));
    const seed = varying(hash(instanceIndex)).mul(40), t = this.time, y = uv().y, wob = sin(y.mul(5).sub(t.mul(9)).add(seed)).mul(0.6).add(sin(y.mul(11).sub(t.mul(17)).add(seed.mul(2.3))).mul(0.4)).mul(y).mul(0.14), x = abs(uv().x.sub(0.5).mul(2).add(wob)), w = sqrt(y.mul(7).min(1)).mul(0.62).mul(pow(y.oneMinus().max(0), 0.62)).add(0.001), d = x.div(w), body = smoothstep(1, 0.25, d), core = smoothstep(0.75, 0, d);
    const hot = mix(vec3(1, 0.2, 0.02), vec3(1, 0.62, 0.2), core).mul(body).mul(smoothstep(0.06, 0.42, y)).mul(smoothstep(1, 0.72, y)), blue = vec3(0.04, 0.16, 0.9).mul(smoothstep(1, 0.6, d)).mul(smoothstep(0.02, 0.07, y)).mul(smoothstep(0.42, 0.05, y)).mul(0.55); m.colorNode = hot.mul(1.6).add(blue).mul(bright).mul(GLOW).mul(smoothstep(0.002, 0.012, varying(A.w))); m.fog = false; m.name = 'flame'; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  set(i: number, x: number, y: number, z: number, h: number): void { const A = this.a.array as Float32Array; A[i * 4] = x; A[i * 4 + 1] = y; A[i * 4 + 2] = z; A[i * 4 + 3] = h; }
  flush(): void { this.a.needsUpdate = true; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
