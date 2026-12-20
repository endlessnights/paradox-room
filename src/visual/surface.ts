/** Parametric surfaces computed in the vertex shader, so every knob can bend them live. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { GLOW } from '../rendering/adapt';

const { uv, uniform, vec2, vec3, float, mix, normalize, cross, length, select, varying, transformNormalToView, faceDirection, fract, fwidth, abs, smoothstep, min, normalView, positionViewDirection, dot } = TSL;

export interface SurfaceLook {
  nu: number; nv: number;
  /** Position for u, v in 0..1 (nodes); metres in mesh space. */
  fn: (u: N, v: N) => N;
  front?: number; back?: number;
  metal?: number; rough?: number; clearcoat?: number; iridescence?: number;
  /** Grid lines across u and v; 0 = none. */
  grid?: [number, number]; gridColor?: number;
  /** Translucent film instead of a solid sheet. */
  film?: boolean;
  /** Extra colouring: receives (u, v, base colour, side +1/-1). */
  paint?: (u: N, v: N, base: N, side: N) => N;
  /** Film only: 0..1 opacity of painted parts, so that drawings on glass stay visible. */
  dense?: (u: N, v: N) => N;
  /** Drops fragments where this is true, e.g. to open a surface. */
  cut?: (u: N, v: N, p: N) => N;
  eps?: number;
}
export class ParamSurface {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  readonly front = uniform(new THREE.Color()); readonly back = uniform(new THREE.Color());
  readonly opacity = uniform(1); readonly glow = uniform(0); readonly gridMix = uniform(1); readonly gridWidth = uniform(1.2);
  readonly gridU = uniform(1); readonly gridV = uniform(1);
  constructor(look: SurfaceLook) {
    const { nu, nv, fn } = look, g = new THREE.BufferGeometry(), n = (nu + 1) * (nv + 1), pos = new Float32Array(n * 3), uvs = new Float32Array(n * 2), idx = new Uint32Array(nu * nv * 6); let k = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { uvs[k++] = i / nu; uvs[k++] = j / nv; } k = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.set([a, a + 1, b + 1, a, b + 1, b], k); k += 6; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    (this.front.value as THREE.Color).set(look.front ?? 0xd8a24c); (this.back.value as THREE.Color).set(look.back ?? 0x2f7f86); [this.gridU.value, this.gridV.value] = look.grid ?? [1, 1];
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, transparent: !!look.film, depthWrite: !look.film }), e = look.eps ?? 1 / 1024, u = uv().x, v = uv().y;
    const f = TSL.Fn(([a, b]: N[]) => fn(a, b)), p = f(u, v).toVar(), du = f(u.add(e), v).sub(f(u.sub(e), v)).toVar(), dv = f(u, v.add(e)).sub(f(u, v.sub(e))).toVar(), c = cross(du, dv).toVar(), l = length(c);
    m.positionNode = p; const nn = select(l.lessThan(1e-12), normalize(p.add(vec3(0, 1e-5, 0))), c.div(l.max(1e-12)));
    m.normalNode = normalize(varying(transformNormalToView(nn))).mul(faceDirection);
    const U = varying(u), V = varying(v), q = vec2(U.mul(this.gridU), V.mul(this.gridV)), a = abs(fract(q.sub(0.5)).sub(0.5)).div(fwidth(q).max(1e-5)), line = look.grid ? smoothstep(this.gridWidth.add(0.6), this.gridWidth.sub(0.4), min(a.x, a.y)).mul(this.gridMix) : float(0);
    const sideC = select(faceDirection.greaterThan(0), this.front, this.back), gc = new THREE.Color(look.gridColor ?? 0x120d08); let base: N = mix(sideC, vec3(gc.r, gc.g, gc.b), line.mul(0.85)); if (look.paint) base = look.paint(U, V, base, faceDirection);
    m.colorNode = base; m.metalnessNode = float(look.metal ?? 0.35); m.roughnessNode = float(look.rough ?? 0.28); m.emissiveNode = base.mul(this.glow).mul(GLOW);
    if (look.clearcoat) { m.clearcoatNode = float(look.clearcoat); m.clearcoatRoughnessNode = float(0.06); }
    if (look.iridescence) { m.iridescence = look.iridescence; m.iridescenceIOR = 1.45; (m as any).iridescenceThicknessMinimum = 160; (m as any).iridescenceThicknessMaximum = 520; }
    if (look.film) m.opacityNode = this.opacity.mul(mix(float(0.35), float(1), float(1).sub(abs(dot(normalView, positionViewDirection))).pow(2))).add(line.mul(0.6)).max(look.dense ? look.dense(U, V) : float(0)).clamp(0, 1);
    if (look.cut) { const P = varying(p); m.maskNode = look.cut(U, V, P).not(); }
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = !look.film; this.mesh.receiveShadow = true; this.mesh.name = 'surface'; if (look.film) this.mesh.renderOrder = 5;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
