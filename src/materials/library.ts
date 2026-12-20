import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { bakeTextures, type TexSet, type TextureLibrary } from './bake';
import { GLOW } from '../rendering/adapt';
import { shared, steady } from '../rendering/fastpath';
import { settings } from '../settings/settings';

const { texture, uv, vec2, vec3, float, mix, normalMap, normalView, TBNViewMatrix, positionWorld, positionLocal, uniform, color, Fn, fract, smoothstep, abs, sin, faceDirection } = TSL;

/** Names understood by ModelKit and by every exhibit. */
export type MatName =
  | 'walnut' | 'walnutGloss' | 'parquet' | 'marbleWhite' | 'marbleBlack' | 'marbleGreen' | 'terrazzo' | 'concrete' | 'concreteDark' | 'plaster' | 'plasterDark' | 'plasterMid'
  | 'brass' | 'brassDark' | 'copper' | 'steel' | 'chrome' | 'steelDark' | 'iron' | 'gold'
  | 'leather' | 'leatherRed' | 'velvet' | 'rubber' | 'enamelBlack' | 'enamelCream' | 'enamelRed' | 'enamelGreen' | 'enamelBlue' | 'ivory'
  | 'glass' | 'glassDark' | 'glassFrosted' | 'mirror' | 'paper' | 'books' | 'lampWarm' | 'lampCool' | 'black' | 'screenOff';

/** Unpacks the baked normal map without needing vertex tangents. */
function detailNormal(set: TexSet, uvn: N, scale: number): N {
  const s = texture(set.n, uvn);
  const xy = s.xy.mul(2).sub(1).mul(scale);
  return TBNViewMatrix.mul(vec3(xy, 1).normalize()).normalize();
}

export class MaterialLibrary {
  private cache = new Map<string, THREE.Material>();
  readonly tex: TextureLibrary;
  /** 0 = lamps off, 1 = full; drives the glow of lamp glass. */
  readonly lampWarm = shared(uniform(1));
  readonly lampCool = shared(uniform(1));
  constructor(renderer: THREE.WebGPURenderer) {
    this.tex = bakeTextures(renderer, settings.profile.texSize, settings.profile.anisotropy);
  }

  get(name: MatName | string): THREE.Material {
    let m = this.cache.get(name);
    if (!m) {
      m = this.create(name as MatName);
      // Thick walls cast from both faces, otherwise the sun creeps in along the corners.
      if (/^(plaster|concrete|marble)/.test(name)) m.shadowSide = THREE.DoubleSide;
      m.name = name;
      this.cache.set(name, steady(m));
    }
    return m;
  }

  /** A painted / anodised solid colour, cached by its parameters. */
  solid(hex: number, rough = 0.5, metal = 0, emissive = 0): THREE.MeshStandardNodeMaterial {
    const key = `solid:${hex.toString(16)}:${rough}:${metal}:${emissive}`;
    let m = this.cache.get(key) as THREE.MeshStandardNodeMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness: metal });
      if (emissive > 0) m.emissiveNode = color(hex).mul(emissive);
      m.name = key;
      this.cache.set(key, steady(m));
    }
    return m;
  }

  /** Unlit HDR glow; values above 1 feed the bloom. */
  glow(hex: number, intensity = 3): THREE.MeshBasicNodeMaterial {
    const key = `glow:${hex.toString(16)}:${intensity}`;
    let m = this.cache.get(key) as THREE.MeshBasicNodeMaterial | undefined;
    if (!m) {
      m = new THREE.MeshBasicNodeMaterial();
      m.colorNode = color(hex).mul(intensity).mul(GLOW);
      m.name = key;
      this.cache.set(key, steady(m));
    }
    return m;
  }

  private textured(set: TexSet, tile: number, o: { tint?: number; gain?: number; rough?: number; roughAdd?: number; metal?: number; bump?: number; physical?: boolean; clearcoat?: number; clearcoatRough?: number; map?: (c: N, s: N) => N }): THREE.MeshStandardNodeMaterial {
    const m = o.physical || o.clearcoat ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    const u = uv().mul(1 / tile);
    const s = texture(set.a, u);
    // A second, rotated and larger lookup breaks visible tiling on big surfaces.
    const macro = texture(set.a, vec2(u.y, u.x).mul(0.173)).a;
    let c: N = s.rgb.mul(s.rgb);
    if (o.map) c = o.map(c, s);
    if (o.tint !== undefined) c = c.mul(color(o.tint));
    m.colorNode = c.mul(o.gain ?? 1).mul(macro.sub(0.5).mul(0.22).add(1));
    m.roughnessNode = s.a.mul(o.rough ?? 1).add(o.roughAdd ?? 0).clamp(0.04, 1);
    m.metalnessNode = float(o.metal ?? 0);
    if (o.bump) m.normalNode = detailNormal(set, u, o.bump);
    if (o.clearcoat) { (m as THREE.MeshPhysicalNodeMaterial).clearcoatNode = float(o.clearcoat); (m as THREE.MeshPhysicalNodeMaterial).clearcoatRoughnessNode = float(o.clearcoatRough ?? 0.08); }
    return m;
  }

  private metal(hex: number, rough: number, bump = 0.5, patina?: number): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    const s = texture(this.tex.metal.a, uv().mul(1 / 0.35));
    let c: N = color(hex).mul(s.r.mul(s.r));
    if (patina !== undefined) c = mix(c, color(patina), smoothstep(0.45, 0.85, s.g.mul(s.g)).mul(0.55));
    m.colorNode = c;
    m.metalnessNode = float(1);
    m.roughnessNode = s.a.sub(0.5).mul(0.55).add(rough).clamp(0.05, 1);
    if (bump) m.normalNode = detailNormal(this.tex.metal, uv().mul(1 / 0.35), bump);
    return m;
  }

  private create(name: MatName): THREE.Material {
    const T = this.tex;
    const marble = (base: number, vein: number, cloud: number, rough = 1) => this.textured(T.marble, 2.6, {
      rough, map: (c) => mix(mix(color(base), color(cloud), c.y.mul(0.6)), color(vein), c.x.clamp(0, 1)),
    });
    const enamel = (hex: number, r = 0.28) => {
      const m = new THREE.MeshPhysicalNodeMaterial({ color: hex, roughness: 0.5, metalness: 0, clearcoat: 0.6, clearcoatRoughness: r });
      return m;
    };
    switch (name) {
      case 'walnut': return this.textured(T.walnut, 1, { bump: 0.5 });
      case 'walnutGloss': return this.textured(T.walnut, 0.8, { bump: 0.3, gain: 0.85, clearcoat: 0.7, clearcoatRough: 0.12 });
      case 'parquet': return this.textured(T.floor, 1.12, { bump: 0.55, gain: 0.8 });
      case 'marbleWhite': return marble(0xd9d5cc, 0x6f6a64, 0xbdb8ae);
      case 'marbleBlack': return marble(0x0c0d10, 0xb08a4a, 0x1b1d22);
      case 'marbleGreen': return marble(0x10302a, 0x5f8a72, 0x1f4a3c);
      case 'terrazzo': return this.textured(T.terrazzo, 1.2, {});
      case 'concrete': return this.textured(T.concrete, 2.4, { bump: 0.5, gain: 0.95 });
      case 'concreteDark': return this.textured(T.concrete, 2.4, { bump: 0.5, tint: 0x55585e });
      case 'plaster': return this.textured(T.plaster, 2, { bump: 0.35, tint: 0xd8cfbf });
      case 'plasterDark': return this.textured(T.plaster, 2, { bump: 0.35, tint: 0x2c3540 });
      case 'plasterMid': return this.textured(T.plaster, 2, { bump: 0.35, tint: 0x9a9384 });
      case 'brass': return this.metal(0xd9a84e, 0.24, 0.45);
      case 'brassDark': return this.metal(0x9c7434, 0.38, 0.6, 0x2e2415);
      case 'copper': return this.metal(0xd9825a, 0.26, 0.45, 0x5a2c1c);
      case 'gold': return this.metal(0xffc861, 0.16, 0.2);
      case 'steel': return this.metal(0xb9bec4, 0.3, 0.5);
      case 'chrome': return this.metal(0xe4e7ea, 0.07, 0.08);
      case 'steelDark': return this.metal(0x3a3f46, 0.36, 0.5);
      case 'iron': return this.metal(0x23262a, 0.5, 0.8);
      case 'leather': return this.textured(T.leather, 0.5, { bump: 0.7, tint: 0x3a2317 });
      case 'leatherRed': return this.textured(T.leather, 0.5, { bump: 0.7, tint: 0x5c1a17 });
      case 'velvet': {
        const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x1a2340, roughness: 0.95, metalness: 0, sheen: 1, sheenRoughness: 0.45 });
        m.sheenColor = new THREE.Color(0x4a5fa8); return m;
      }
      case 'rubber': return new THREE.MeshStandardNodeMaterial({ color: 0x101113, roughness: 0.8 });
      case 'enamelBlack': return enamel(0x0b0c0e);
      case 'enamelCream': return enamel(0xe6dcc4);
      case 'enamelRed': return enamel(0x8f1d16);
      case 'enamelGreen': return enamel(0x1d4a38);
      case 'enamelBlue': return enamel(0x16304f);
      case 'ivory': return enamel(0xe9dfc8, 0.35);
      case 'black': return new THREE.MeshStandardNodeMaterial({ color: 0x040405, roughness: 0.95 });
      case 'screenOff': return new THREE.MeshPhysicalNodeMaterial({ color: 0x050607, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
      case 'mirror': return new THREE.MeshStandardNodeMaterial({ color: 0xf2f4f5, roughness: 0.015, metalness: 1 });
      case 'paper': return this.textured(T.plaster, 0.6, { tint: 0xe8dcc0 });
      case 'glass': {
        // Thin architectural glass: additive-looking reflections without a transmission pass.
        const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        const fres = float(1).sub(TSL.dot(normalView, TSL.positionViewDirection).abs()).pow(4);
        m.colorNode = color(0xbfd6d2);
        m.opacityNode = fres.mul(0.5).add(0.045);
        m.specularIntensity = 1; m.ior = 1.5;
        return m;
      }
      case 'glassDark': {
        const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x10202a, roughness: 0.05, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        m.opacityNode = float(1).sub(TSL.dot(normalView, TSL.positionViewDirection).abs()).pow(3).mul(0.4).add(0.45);
        return m;
      }
      case 'glassFrosted': {
        const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xdfe9ea, roughness: 0.6, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        return m;
      }
      case 'books': {
        // Book spines: one hue per cell of the UV grid.
        const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.65 });
        const id = TSL.floor(uv().x.mul(26)).add(TSL.floor(uv().y.mul(2.9)).mul(57));
        const h = fract(sin(id.mul(91.7)).mul(4373.3)), g = fract(h.mul(17.3));
        const base = mix(mix(color(0x5a1c17), color(0x1c3a34), smoothstep(0.3, 0.35, h)), mix(color(0x23304f), color(0x6e5330), smoothstep(0.8, 0.85, h)), smoothstep(0.55, 0.6, h));
        const band = smoothstep(0.02, 0.0, abs(fract(uv().y.mul(2.9)).sub(0.72))).add(smoothstep(0.012, 0.0, abs(fract(uv().y.mul(2.9)).sub(0.3))));
        const edge = smoothstep(0.0, 0.14, TSL.min(fract(uv().x.mul(26)), fract(uv().x.mul(26)).oneMinus()));
        m.colorNode = mix(base.mul(g.mul(0.6).add(0.5)), color(0xc79a4b), band.mul(0.75)).mul(edge.mul(0.8).add(0.2));
        return m;
      }
      case 'lampWarm': case 'lampCool': {
        const m = new THREE.MeshStandardNodeMaterial({ color: 0x8c8478, roughness: 0.4 });
        const warm = name === 'lampWarm';
        m.emissiveNode = color(warm ? 0xffb765 : 0xcfe3ff).mul(warm ? this.lampWarm : this.lampCool).mul(warm ? 5 : 4.5);
        return m;
      }
    }
    console.warn(`Unknown material "${name}"`);
    return new THREE.MeshStandardNodeMaterial({ color: 0xff00ff });
  }

  /** True for shared materials, which exhibits must not dispose. */
  owns(m: THREE.Material): boolean { for (const x of this.cache.values()) if (x === m) return true; return false; }
  stats(): { materials: number } { return { materials: this.cache.size }; }
}
