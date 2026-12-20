/** Dust in the sunbeams: specks around the visitor that light up only where the sun really reaches. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { UNREFLECTED } from '../rendering/detail';
import { PLAN } from './plan';
import type { DayState } from './daylight';

const { Fn, vec2, vec3, float, uniform, attribute, fract, sin, positionGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, vec4, varying, dot, normalize, smoothstep, texture, lightShadowMatrix, length, viewportSize, max } = TSL;
const BOX = 9, COUNT = 12000;

export class Dust {
  mesh: THREE.Mesh | null = null;
  private time = uniform(0); private power = uniform(new THREE.Color(0, 0, 0)); private amount = 1; private day: DayState | null = null;
  constructor(private scene: THREE.Scene, private sun: THREE.DirectionalLight) {}

  private build(): void {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), seed = new Float32Array(COUNT * 4); g.index = q.index; g.setAttribute('position', q.attributes.position);
    let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < seed.length; i++) seed[i] = r(); g.setAttribute('speck', new THREE.InstancedBufferAttribute(seed, 4));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), k = attribute('speck', 'vec4'), t = this.time;
    // slow convection: every speck drifts on its own small eddies
    const eddy = vec3(sin(t.mul(0.13).add(k.x.mul(40))).mul(0.35), t.mul(k.w.sub(0.62)).mul(0.035).add(sin(t.mul(0.21).add(k.z.mul(50))).mul(0.12)), sin(t.mul(0.11).add(k.y.mul(60))).mul(0.35));
    const world = fract(k.xyz.add(eddy.add(cameraPosition.negate()).div(BOX))).sub(0.5).mul(BOX).add(cameraPosition), P = varying(world, 'vDust');
    m.vertexNode = Fn(() => {
      const v = cameraViewMatrix.mul(vec4(world, 1)).toVar(), size = float(0.0011).add(k.w.mul(k.w).mul(0.0022)), px = v.z.negate().mul(2).div(cameraProjectionMatrix.element(1).element(1).mul(viewportSize.y));
      v.xy.addAssign(positionGeometry.xy.mul(max(size, px.mul(2)))); return cameraProjectionMatrix.mul(v);
    })();
    const small = varying(k.w.mul(0.75).add(0.25));
    m.colorNode = Fn(() => {
      const c: N = lightShadowMatrix(this.sun).mul(vec4(P, 1)), sc = c.xyz.div(c.w), lit = texture(this.sun.shadow.map!.depthTexture!, vec2(sc.x, sc.y.oneMinus())).compare(sc.z.sub(0.0006)).r;
      const d = P.sub(cameraPosition), dist = length(d), phase = float(0.25).add(dot(normalize(d), normalize(uniform(this.sun.position))).max(0).pow(5).mul(1.6));
      const inside = smoothstep(PLAN.halfX, PLAN.halfX - 0.4, P.x.abs()).mul(smoothstep(PLAN.halfZ, PLAN.halfZ - 0.4, P.z.abs())).mul(smoothstep(18.5, 18, P.y));
      const disc = smoothstep(0.62, 0.2, length(varying(positionGeometry.xy)));
      return this.power.mul(lit).mul(phase).mul(small).mul(disc).mul(inside).mul(smoothstep(BOX * 0.5, BOX * 0.3, dist)).mul(smoothstep(0.25, 0.7, dist));
    })();
    g.instanceCount = Math.round(COUNT * this.amount);
    const mesh = (this.mesh = new THREE.Mesh(g, m)); mesh.name = 'dust'; mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.layers.set(UNREFLECTED); this.scene.add(mesh);
  }
  /** `share` of the specks that are drawn: 0 switches the dust off. */
  setAmount(share: number): void { this.amount = Math.max(0, Math.min(1, share)); if (this.mesh) (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(COUNT * this.amount); }
  apply(d: DayState): void { this.day = d; this.power.value.copy(d.sunColor).multiplyScalar(d.sunI * 2.2); }
  update(time: number, eye: THREE.Vector3): void {
    const on = this.amount > 0 && !!this.day && this.day.sunI > 0.05 && eye.y > -5;
    if (on && !this.mesh && this.sun.shadow.map?.depthTexture) this.build();
    this.time.value = time; if (this.mesh) this.mesh.visible = on;
  }
}
