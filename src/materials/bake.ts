import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { pcell, pfbm, pnoise, hash22 } from './noise';
const { Fn, vec2, vec3, vec4, float, uv, abs, smoothstep, mix, fract, floor, mod, clamp, pow, max, min, select, texture } = TSL;

export interface TexSet { a: THREE.Texture; n: THREE.Texture } // a: sqrt(albedo).rgb + roughness, n: normal.xy, height, cavity

type SurfaceFn = (p: N) => { color: N; rough: N; height: N; cavity?: N };

/** Renders a tileable procedural surface into two mip-mapped textures. */
function bake(renderer: THREE.WebGPURenderer, size: number, strength: number, surface: SurfaceFn): TexSet {
  const mk = () => {
    const rt = new THREE.RenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping;
    rt.texture.anisotropy = 8;
    return rt;
  };
  const quad = new THREE.QuadMesh(undefined as any);
  const ma = new THREE.NodeMaterial();
  ma.fragmentNode = Fn(() => {
    const s = surface(uv());
    return vec4(s.color.clamp(0, 1).sqrt(), s.rough.clamp(0, 1));
  })();
  // Height goes to its own target first; normals are then cheap texture differences.
  const mh = new THREE.NodeMaterial();
  mh.fragmentNode = Fn(() => { const s = surface(uv()); return vec4(s.height, s.cavity ?? float(1), 0, 1); })();
  const rh = new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rh.texture.wrapS = rh.texture.wrapT = THREE.RepeatWrapping;
  const mn = new THREE.NodeMaterial();
  mn.fragmentNode = Fn(() => {
    const e = 1 / size, p = uv(), h = (x: number, y: number) => texture(rh.texture, p.add(vec2(x, y))).r;
    const dx = h(e, 0).sub(h(-e, 0)), dy = h(0, e).sub(h(0, -e)), c = texture(rh.texture, p);
    const n = vec3(dx.mul(-strength), dy.mul(-strength), 1).normalize();
    return vec4(n.xy.mul(0.5).add(0.5), c.r.mul(0.5).add(0.5), c.g);
  })();
  const ra = mk(), rn = mk();
  const prev = renderer.getRenderTarget(), tm = renderer.toneMapping, cs = renderer.outputColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  for (const [m, rt] of [[ma, ra], [mh, rh], [mn, rn]] as const) { quad.material = m; renderer.setRenderTarget(rt); quad.render(renderer); }
  renderer.setRenderTarget(prev); renderer.toneMapping = tm; renderer.outputColorSpace = cs;
  mh.dispose(); rh.dispose();
  ma.dispose(); mn.dispose();
  return { a: ra.texture, n: rn.texture };
}

const lin = (hex: number) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

/** Wood fibres running along V. `p` tiles on 0..1. */
const woodFigure = (p: N, seed: N, rings = 5): N => {
  const warp = pfbm(vec2(p.x.mul(3), p.y.mul(1)).add(seed), vec2(3, 1), 3);
  const r = p.x.mul(rings).add(warp.mul(1.9)).add(seed.mul ? seed.mul(3) : seed);
  const ring = fract(r);
  return smoothstep(0, 0.75, ring).mul(smoothstep(1, 0.86, ring));
};

export interface TextureLibrary { walnut: TexSet; floor: TexSet; marble: TexSet; concrete: TexSet; plaster: TexSet; metal: TexSet; leather: TexSet; terrazzo: TexSet }

export function bakeTextures(renderer: THREE.WebGPURenderer, hi = 1024, anisotropy = 8): TextureLibrary {
  // 1.0 m tile of walnut boards
  const walnut = bake(renderer, hi, 2.4, (p) => {
    const fig = woodFigure(p, float(0.0), 17);
    const fibre = pfbm(vec2(p.x.mul(180), p.y.mul(4)), vec2(180, 4), 3);
    const pores = smoothstep(0.35, 0.75, pnoise(vec2(p.x.mul(260), p.y.mul(9)), vec2(260, 9)));
    const broad = pfbm(p.mul(vec2(4, 1)), vec2(4, 1), 3);
    const c = mix(lin(0x3a2113), lin(0x6b4226), fig.mul(0.4).add(fibre.mul(0.26)).add(0.26).clamp(0, 1));
    const col = c.mul(float(1).add(broad.mul(0.25))).mul(float(1).sub(pores.mul(0.45)));
    return { color: col, rough: float(0.42).add(pores.mul(0.25)).add(fibre.mul(0.06)), height: fibre.mul(0.12).sub(pores.mul(0.35)) };
  });

  // 1.6 x 1.6 m tile of herringbone oak parquet (plank ratio 4:1)
  const floor_ = bake(renderer, hi, 3.2, (p) => {
    const nCells = 8; // plank width = tile / 8
    const q = p.mul(nCells).toVar();
    const ix = floor(q.x), iy = floor(q.y);
    // Herringbone on an integer grid: plank 1x4.
    const k = mod(ix.sub(iy).add(nCells * 4), 8);
    const horizontal = k.lessThan(4);
    const along = select(horizontal, k.add(fract(q.x)), k.sub(4).oneMinus().add(2).add(fract(q.y))).toVar();
    const across = select(horizontal, fract(q.y), fract(q.x)).toVar();
    const ox = select(horizontal, ix.sub(k), ix), oy = select(horizontal, iy, iy.sub(float(7).sub(k)));
    const id = hash22(mod(vec2(ox, oy).add(nCells * 2), nCells).add(select(horizontal, float(0), float(50)))).toVar();
    const wp = vec2(across.mul(0.22).add(id.x.mul(7)), along.mul(0.3).add(id.y.mul(5)));
    const fig = fract(wp.x.mul(30).add(pnoise(wp.mul(vec2(3, 1.2)), vec2(512)).mul(2.1)));
    const figure = smoothstep(0, 0.8, fig).mul(smoothstep(1, 0.85, fig));
    const fibre = pnoise(vec2(wp.x.mul(160), wp.y.mul(9)), vec2(4096));
    const tone = id.x.mul(0.65).add(0.6);
    const c = mix(lin(0x4a2f1c), lin(0x8a5f3a), figure.mul(0.3).add(fibre.mul(0.2)).add(0.34).clamp(0, 1)).mul(tone);
    const edge = min(min(across, across.oneMinus()), min(along, float(4).sub(along)));
    const gap = smoothstep(0.0, 0.05, edge);
    return { color: c.mul(mix(0.25, 1, gap)), rough: float(0.36).add(id.y.mul(0.14)).add(fibre.mul(0.05)).add(gap.oneMinus().mul(0.4)), height: gap.mul(0.5).add(fibre.mul(0.05)).add(id.y.mul(0.06)), cavity: gap };
  });

  // Marble: r channel of colour is the vein mask, tinted per material
  const marble = bake(renderer, hi, 0.25, (p) => {
    const w = vec2(pfbm(p.mul(3), 3, 5), pfbm(p.mul(3).add(5.2), 3, 5));
    const v1 = abs(pfbm(p.mul(2).add(w.mul(0.75)), 2, 5));
    const v2 = abs(pfbm(p.mul(5).add(w.mul(0.9)).add(3), 5, 4));
    const vein = pow(smoothstep(0.075, 0.0, v1), 1.8).mul(0.9).add(pow(smoothstep(0.03, 0.0, v2), 2).mul(0.35)).clamp(0, 1);
    const cloud = pfbm(p.mul(4).add(w.mul(0.6)), 4, 4).mul(0.5).add(0.5);
    const fine = pfbm(p.mul(40), 40, 2).mul(0.5).add(0.5);
    return { color: vec3(vein, cloud, fine), rough: float(0.1).add(vein.mul(0.1)).add(fine.mul(0.04)), height: vein.mul(-0.4) };
  });

  const concrete = bake(renderer, hi, 2.2, (p) => {
    const blot = pfbm(p.mul(3), 3, 5), fine = pfbm(p.mul(48), 48, 3);
    const c1 = pcell(p.mul(26), vec2(26));
    const hole = smoothstep(0.2, 0.08, c1.x).mul(smoothstep(0.7, 0.9, c1.z));
    const col = lin(0x8d8a84).mul(float(0.92).add(blot.mul(0.22)).add(fine.mul(0.1))).mul(hole.mul(0.55).oneMinus());
    return { color: col, rough: float(0.72).add(blot.mul(0.12)).add(fine.mul(0.06)), height: fine.mul(0.14).add(blot.mul(0.25)).sub(hole.mul(0.8)) };
  });

  const plaster = bake(renderer, hi / 2, 1.6, (p) => {
    const b = pfbm(p.mul(4), 4, 4), f = pfbm(p.mul(30), 30, 3);
    return { color: vec3(float(0.86).add(b.mul(0.06)).add(f.mul(0.03))), rough: float(0.82).add(f.mul(0.08)), height: f.mul(0.25).add(b.mul(0.4)) };
  });

  // Machined metal: fine turned marks, small scratches, smudges in roughness
  const metal = bake(renderer, hi / 2, 0.6, (p) => {
    const lines = pnoise(vec2(p.x.mul(3), p.y.mul(220)), vec2(3, 220)).mul(0.6).add(pnoise(vec2(p.x.mul(6), p.y.mul(90)), vec2(6, 90)).mul(0.4));
    const smudge = pfbm(p.mul(4), 4, 4);
    const scr = smoothstep(0.04, 0.0, abs(pnoise(vec2(p.x.mul(5).add(p.y.mul(9)), p.y.mul(14)), vec2(14, 14)))).mul(smoothstep(0.1, 0.5, pnoise(p.mul(7), vec2(7))));
    return { color: vec3(float(0.94).add(smudge.mul(0.08)).sub(scr.mul(0.08)), smudge.mul(0.5).add(0.5), scr), rough: float(0.5).add(smudge.mul(0.28)).add(lines.mul(0.12)).add(scr.mul(0.18)), height: lines.mul(0.2).sub(scr.mul(0.35)) };
  });

  const leather = bake(renderer, hi / 2, 3, (p) => {
    const c = pcell(p.mul(34), vec2(34)), b = pfbm(p.mul(5), 5, 3);
    const crease = smoothstep(0.0, 0.22, c.y);
    return { color: vec3(mix(0.62, 1, crease).mul(float(1).add(b.mul(0.16)))), rough: mix(float(0.75), float(0.48), crease).add(b.mul(0.08)), height: crease.mul(0.4) };
  });

  // 1.2 m terrazzo tile with brass divider strip, mask in height channel
  const terrazzo = bake(renderer, hi, 0.4, (p) => {
    const base = lin(0x23262b).mul(float(1).add(pfbm(p.mul(6), 6, 3).mul(0.2)));
    const a = pcell(p.mul(30), vec2(30)), b = pcell(p.mul(62).add(0.37), vec2(62));
    const chipA = smoothstep(0.3, 0.26, a.x).mul(smoothstep(0.35, 0.4, a.z));
    const chipB = smoothstep(0.28, 0.22, b.x).mul(smoothstep(0.5, 0.55, b.z));
    const ca = mix(lin(0x6b675f), lin(0x343c44), fract(a.z.mul(7.3))), cb = mix(lin(0x7a6c50), lin(0x45413e), fract(b.z.mul(11.7)));
    const col = mix(mix(base, cb, chipB), ca, chipA);
    return { color: col, rough: float(0.14).add(pfbm(p.mul(8), 8, 3).mul(0.05)), height: float(0) };
  });

  return { walnut, floor: floor_, marble, concrete, plaster, metal, leather, terrazzo };
}
