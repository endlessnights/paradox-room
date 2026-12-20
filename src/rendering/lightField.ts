/**
 * Indirect lighting of the building.
 *
 * Diffuse: an L2 spherical-harmonic probe volume. Light transport is linear, so
 * `npm run bake` stores one volume per light source group ("basis") and the
 * runtime mixes them on the CPU whenever the time of day or the lamps change.
 *
 * Specular: one prefiltered cube map per hall, cross-faded as the visitor walks,
 * and re-scaled by the local irradiance so a probe captured in a bright spot
 * does not light up a dark corner.
 */
import * as THREE from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { lightProbeGridIrradiance } from 'three/addons/tsl/lighting/LightProbeGridNode.js';
import { TSL, type N } from './tsl';
import { shared } from './fastpath';

const { uniform, pmremTexture, positionWorld, normalView, normalWorld, positionViewDirection, cameraWorldMatrix, roughness, clearcoatRoughness, clearcoatNormalView, pow4, mix, float, vec3, luminance, If, Fn } = TSL;

export const GI_BOX = { min: new THREE.Vector3(-36, 0, -24), max: new THREE.Vector3(36, 18, 24) };
export const GI_RES = new THREE.Vector3(36, 9, 24);
export const ATLAS_DEPTH = 7 * (GI_RES.z + 2);
export const GI_FLOATS = GI_RES.x * GI_RES.y * ATLAS_DEPTH * 4;
/** Order of the volumes inside public/gi.bin. */
export const GI_BASIS = ['sky', 'sun0', 'sun1', 'sun2', 'sun3', 'sun4', 'lampsWarm', 'lampsCool'] as const;
export type GiBasis = (typeof GI_BASIS)[number];
/** Sun elevations/azimuths of the sun basis volumes, hours of the day. */
export const SUN_HOURS = [7.2, 9.8, 12.5, 15.4, 18.0];

export class GiVolume {
  readonly grid: LightProbeGrid;
  readonly texture: THREE.Data3DTexture;
  private basis: Uint16Array[] = [];
  private mixed = new Float32Array(GI_FLOATS);
  loaded = false;

  constructor() {
    this.grid = new LightProbeGrid(72, 18, 48, GI_RES.x, GI_RES.y, GI_RES.z);
    this.grid.position.set(0, 9, 0);
    this.grid.updateBoundingBox();
    const tex = new THREE.Data3DTexture(new Uint16Array(GI_FLOATS), GI_RES.x, GI_RES.y, ATLAS_DEPTH);
    tex.format = THREE.RGBAFormat; tex.type = THREE.HalfFloatType;
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    this.texture = tex;
    (this.grid as any).texture = tex;
  }

  async load(url: string): Promise<boolean> {
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const buf = new Uint16Array(await res.arrayBuffer());
      if (buf.length !== GI_FLOATS * GI_BASIS.length) return false;
      this.basis = GI_BASIS.map((_, i) => buf.subarray(i * GI_FLOATS, (i + 1) * GI_FLOATS));
      return (this.loaded = true);
    } catch { return false; }
  }

  /** Mixes the basis volumes; each weight is an RGB tint. */
  mix(weights: Partial<Record<GiBasis, THREE.Color>>, fill?: THREE.Color): void {
    const m = this.mixed.fill(0);
    const from = THREE.DataUtils.fromHalfFloat, to = THREE.DataUtils.toHalfFloat;
    if (!this.loaded) {
      // No bake available: constant ambient, so the room is never black.
      const c = new THREE.Color(0, 0, 0);
      for (const w of Object.values(weights)) c.add(w!);
      const layer = GI_RES.x * GI_RES.y * 4;
      for (let z = 0; z < GI_RES.z + 2; z++) for (let i = 0; i < layer; i += 4) {
        const o = z * layer + i; m[o] = c.r * 0.4; m[o + 1] = c.g * 0.4; m[o + 2] = c.b * 0.4;
      }
    } else {
      // The seven RGBA sub-volumes hold nine RGB coefficients back to back,
      // so the colour channel of each float depends on its sub-volume.
      const layer = GI_RES.x * GI_RES.y * 4 * (GI_RES.z + 2);
      for (let b = 0; b < GI_BASIS.length; b++) {
        const w = weights[GI_BASIS[b]];
        if (!w || w.r + w.g + w.b <= 1e-5) continue;
        const src = this.basis[b], rgb = [w.r, w.g, w.b];
        for (let s = 0; s < 7; s++) {
          const k0 = rgb[(s * 4) % 3], k1 = rgb[(s * 4 + 1) % 3], k2 = rgb[(s * 4 + 2) % 3], k3 = rgb[(s * 4 + 3) % 3];
          for (let i = s * layer, e = i + layer; i < e; i += 4) {
            m[i] += from(src[i]) * k0; m[i + 1] += from(src[i + 1]) * k1; m[i + 2] += from(src[i + 2]) * k2; m[i + 3] += from(src[i + 3]) * k3;
          }
        }
      }
    }
    // A little uniform fill stands in for the bounces the bake leaves out.
    if (fill && this.loaded) for (let i = 0, e = GI_RES.x * GI_RES.y * 4 * (GI_RES.z + 2); i < e; i += 4) { m[i] += fill.r; m[i + 1] += fill.g; m[i + 2] += fill.b; }
    const out = this.texture.image.data as unknown as Uint16Array;
    for (let i = 0; i < GI_FLOATS; i++) out[i] = to(Math.max(-60000, Math.min(60000, m[i])));
    this.texture.needsUpdate = true;
  }

  /** CPU lookup of the mean irradiance (L0), used for exposure and probe scaling. */
  sampleL0(p: THREE.Vector3, target = new THREE.Color()): THREE.Color {
    const cl = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v)));
    const ix = cl(((p.x + 36) / 72) * GI_RES.x, GI_RES.x), iy = cl((p.y / 18) * GI_RES.y, GI_RES.y), iz = cl(((p.z + 24) / 48) * GI_RES.z, GI_RES.z);
    const o = ((iz + 1) * GI_RES.x * GI_RES.y + iy * GI_RES.x + ix) * 4, m = this.mixed;
    return target.setRGB(m[o] * 0.886227, m[o + 1] * 0.886227, m[o + 2] * 0.886227);
  }
}

/** Specular part: cross-faded PMREM pair. */
export class RoomEnvironment {
  readonly blend = shared(uniform(0));
  readonly lumA = shared(uniform(1));
  readonly lumB = shared(uniform(1));
  readonly intensity = shared(uniform(1));
  private readonly nodeA: N;
  private readonly nodeB: N;
  useGi = true;
  constructor(readonly gi: GiVolume, initial: THREE.Texture) {
    this.nodeA = pmremTexture(initial);
    this.nodeB = pmremTexture(initial);
  }
  /** Returns true when another texture has to be bound. */
  setPair(a: THREE.Texture, b: THREE.Texture): boolean {
    const change = this.nodeA.value !== a || this.nodeB.value !== b;
    if (this.nodeA.value !== a) this.nodeA.value = a;
    if (this.nodeB.value !== b) this.nodeB.value = b;
    return change;
  }
  /** Reflected radiance along world direction `dir`. */
  radiance(dir: N, rough: N): N {
    const ctx = { getUV: () => dir, getTextureLevel: () => rough };
    const a = this.nodeA.context(ctx).rgb, b = this.nodeB.context(ctx).rgb;
    let col = mix(a, b, this.blend);
    if (this.useGi) {
      const local = luminance(lightProbeGridIrradiance(this.gi.grid, positionWorld, dir as any) as any);
      const ref = mix(this.lumA, this.lumB, this.blend);
      col = col.mul(local.div(ref.max(0.001)).clamp(0.12, 2.2));
    }
    return col.mul(this.intensity);
  }
}

/** Lighting node injected into every standard material that has no own environment. */
export class RoomEnvNode extends THREE.LightingNode {
  static get type() { return 'RoomEnvNode'; }
  constructor(private env: RoomEnvironment) { super(); }
  setup(builder: any): any {
    const dirFor = (r: N, n: N) => {
      const refl = positionViewDirection.negate().reflect(n);
      return pow4(r).mix(refl, n).normalize().transformDirection(cameraWorldMatrix);
    };
    builder.context.radiance.addAssign(this.env.radiance(dirFor(roughness, normalView).toVar(), roughness));
    const cc = builder.context.lightingModel.clearcoatRadiance;
    if (cc) cc.addAssign(this.env.radiance(dirFor(clearcoatRoughness, clearcoatNormalView).toVar(), clearcoatRoughness));
  }
}

/** Makes `env` the default environment of all MeshStandard/Physical node materials. */
export function installRoomEnvironment(env: RoomEnvironment): void {
  const proto = THREE.MeshStandardNodeMaterial.prototype as any;
  const base = proto.__baseSetupEnvironment ?? (proto.__baseSetupEnvironment = proto.setupEnvironment);
  proto.setupEnvironment = function (builder: any) {
    if (this.envNode || this.envMap) return base.call(this, builder);
    if (this.userData?.noRoomEnv) return null;
    return new RoomEnvNode(env);
  };
}
