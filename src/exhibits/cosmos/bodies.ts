/** Surfaces of stars and planets, computed per pixel. Meshes are spheres centred at their origin. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';

const { Fn, vec3, float, mix, smoothstep, normalize, positionLocal, normalView, positionViewDirection, dot, sin, abs, length, time, mx_fractal_noise_float, mx_worley_noise_float } = TSL;
const noise = (p: N, oct: number, gain = 0.55): N => mx_fractal_noise_float(p, oct, 2.1, gain, 1);
const rgb = (h: number): N => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };

/** Glowing photosphere with granules, a few spots and limb darkening. `tint` and `power` may be numbers or nodes. */
export function starMaterial(tint: number | N, power: number | N = 1, scale = 1): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial(), c: N = typeof tint === 'number' ? rgb(tint) : tint;
  m.colorNode = Fn(() => {
    const d = normalize(positionLocal).mul(scale).toVar(), mu = dot(normalView, positionViewDirection).clamp(0, 1), n = noise(d.mul(9).add(time.mul(0.05)), 4).toVar(), spots = smoothstep(0.42, 0.62, noise(d.mul(2.3).add(7.1), 3));
    const limb = mix(float(0.45), float(1), mu.pow(0.5)), k = n.mul(0.2).add(1).mul(float(1).sub(spots.mul(0.3)));
    return mix(c.mul(c).add(c.mul(0.1)), c.mul(0.8).add(vec3(0.3, 0.24, 0.14)), mu.pow(1.6).mul(0.75)).mul(limb).mul(k).mul(float(power as N)).mul(GLOW).mul(2.3);
  })();
  return m;
}

export type Planet = 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'moon';
export function planetMaterial(kind: Planet): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 }), d = normalize(positionLocal);
  const craters = (f: number) => { const w = mx_worley_noise_float(d.mul(f)); return smoothstep(0.12, 0.3, w).mul(0.55).add(0.45).add(smoothstep(0.26, 0.32, w).mul(smoothstep(0.42, 0.34, w)).mul(0.35)); };
  const cap = (y: number) => smoothstep(y, y + 0.05, abs(d.y).add(noise(d.mul(6), 3).mul(0.05)));
  m.colorNode = Fn(() => {
    if (kind === 'mercury' || kind === 'moon') { const g = noise(d.mul(2.2), 5).mul(0.5).add(0.55), mare = kind === 'moon' ? smoothstep(0.05, 0.35, noise(d.mul(1.4).add(3.3), 3)).mul(0.5) : float(0); return mix(rgb(kind === 'moon' ? 0xb9b4aa : 0xa8957f), rgb(0x55504a), mare).mul(g).mul(craters(5)).mul(craters(11)); }
    if (kind === 'venus') { const w = noise(vec3(d.x.mul(1.3), d.y.mul(4).add(abs(d.y).mul(2)), d.z.mul(1.3)).add(noise(d.mul(2), 3).mul(0.5)), 4); return mix(rgb(0xc98f45), rgb(0xf6e3b4), w.add(0.5).clamp(0, 1)); }
    if (kind === 'mars') { const a = noise(d.mul(2).add(9.1), 5), c = mix(rgb(0x6b2c17), rgb(0xd0764a), a.add(0.55).clamp(0, 1)).mul(craters(9).mul(0.3).add(0.7)); return mix(c, rgb(0xf2ece4), cap(0.92)); }
    if (kind === 'earth') { const h = noise(d.mul(1.7).add(4.7), 6, 0.6).add(0.02).toVar(), land = smoothstep(0.02, 0.05, h), dry = smoothstep(0.35, 0.1, abs(abs(d.y).sub(0.35))), green = mix(rgb(0x2f5a24), rgb(0xa98a4e), dry.mul(0.75).mul(noise(d.mul(4), 3).add(0.6)).clamp(0, 1)), sea = mix(rgb(0x1566a8), rgb(0x0a2a66), smoothstep(0, -0.35, h)), c = mix(mix(sea, green, land), rgb(0xf4f7fa), cap(0.9)), cl = smoothstep(0.12, 0.5, noise(vec3(d.x.mul(2.6), d.y.mul(4.6), d.z.mul(2.6)).add(noise(d.mul(3), 3)), 5)); return mix(c, vec3(0.95), cl.mul(0.9)); }
    const jup = kind === 'jupiter', swirl = noise(vec3(d.x.mul(3), d.y.mul(9), d.z.mul(3)), 5).mul(jup ? 0.055 : 0.012), y = d.y.add(swirl).toVar(), b = sin(y.mul(jup ? 13 : 11)).mul(0.3).add(sin(y.mul(jup ? 29 : 23).add(1.3)).mul(0.2)).add(sin(y.mul(47).add(4)).mul(0.1)).add(0.55).clamp(0, 1), pole = smoothstep(0.6, 1, abs(d.y));
    let c: N = jup ? mix(rgb(0xa0663f), rgb(0xe6d2b4), b) : mix(rgb(0xcaa468), rgb(0xf3e2b8), b); c = mix(c, jup ? rgb(0x7d6a5c) : rgb(0xa9a07e), pole.mul(0.7));
    if (jup) { const q = d.sub(vec3(0.78, -0.36, 0.5).normalize()), r = length(vec3(q.x.mul(1.1), q.y.mul(2), q.z.mul(1.1))); c = mix(c, rgb(0xb5401f), smoothstep(0.26, 0.17, r)); c = mix(c, rgb(0xf6ead2), smoothstep(0.36, 0.29, r).mul(smoothstep(0.23, 0.28, r)).mul(0.8)); }
    return c;
  })();
  if (kind === 'earth') m.roughnessNode = mix(float(0.28), float(0.8), smoothstep(0.02, 0.05, noise(d.mul(1.7).add(4.7), 6, 0.6).add(0.02)));
  return m;
}
/** Flat ring of Saturn with the Cassini division; geometry lies in the local XZ plane. */
export function saturnRing(inner: number, outer: number): THREE.Mesh {
  const g = new THREE.RingGeometry(inner, outer, 96, 1).rotateX(-Math.PI / 2), m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, roughness: 0.9 }), r = length(positionLocal.xz).sub(inner).div(outer - inner);
  const bands = noise(vec3(r.mul(34), 0.3, 0.7), 3).mul(0.35).add(0.72); m.colorNode = rgb(0xd9c39a).mul(bands); m.opacityNode = smoothstep(0, 0.04, r).mul(smoothstep(1, 0.97, r)).mul(float(1).sub(smoothstep(0.62, 0.64, r).mul(smoothstep(0.71, 0.69, r)).mul(0.93))).mul(mix(float(0.45), float(0.95), smoothstep(0.1, 0.45, r)));
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 4; return mesh;
}
