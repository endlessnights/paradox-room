import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import type { View4 } from '../../visual/figure4';
import { GLOW } from '../../rendering/adapt';

const { attribute, uniform, varying, normalize, cross, dFdx, dFdy, positionView, positionViewDirection, float, abs, dot } = TSL;
/** Tinted glass walls whose corners move in 4D; written by the CPU, projected by the GPU. */
export class Walls4 {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>; readonly opacity = uniform(0.3); private p: THREE.BufferAttribute; private c: THREE.BufferAttribute; private n = 0;
  constructor(view: View4, quads: number) {
    const g = new THREE.BufferGeometry(), idx: number[] = []; for (let i = 0; i < quads; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 12), 3)); g.setAttribute('p4', (this.p = new THREE.BufferAttribute(new Float32Array(quads * 16), 4).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('cc', (this.c = new THREE.BufferAttribute(new Float32Array(quads * 12), 3).setUsage(THREE.DynamicDrawUsage)));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), q = view.project(attribute('p4', 'vec4')); m.positionNode = q.xyz.mul(view.scale); const n = normalize(cross(dFdx(positionView), dFdy(positionView))), f = float(1).sub(abs(dot(n, positionViewDirection)));
    m.colorNode = varying(attribute('cc', 'vec3')).mul(f.pow(1.7).mul(1.1).add(0.22)).mul(this.opacity).mul(GLOW); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  begin(): void { this.n = 0; }
  quad(v: ArrayLike<number>[], c: THREE.Color): void { v.forEach((q, i) => { (this.p.array as Float32Array).set(q, this.n * 16 + i * 4); c.toArray(this.c.array as Float32Array, this.n * 12 + i * 3); }); this.n++; }
  end(): void { this.mesh.geometry.setDrawRange(0, this.n * 6); this.p.needsUpdate = this.c.needsUpdate = true; }
}
