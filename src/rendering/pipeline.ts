import * as THREE from 'three/webgpu';
import { alone } from './views';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { TSL, type N } from './tsl';
import type { QualityProfile } from '../settings/settings';

const { pass, uniform, vec3, vec4, float, mix, smoothstep, luminance, renderOutput, screenUV, hash, time, screenCoordinate, interleavedGradientNoise, fract, dot } = TSL;

/** Scene pass plus the post-processing chain, rebuilt when the quality profile changes. */
export class Pipeline {
  readonly exposure = uniform(1);
  readonly bloomStrength = uniform(0.32);
  readonly vignette = uniform(0.22);
  readonly grain = uniform(1);
  readonly fringe = uniform(0);
  readonly sharpen = uniform(0);
  readonly focus = uniform(3);
  readonly focalRange = uniform(2);
  readonly bokeh = uniform(0);
  readonly godrayStrength = uniform(0);
  readonly saturation = uniform(1.07);
  readonly contrast = uniform(1.06);
  readonly fade = uniform(1);
  private rp: THREE.RenderPipeline | null = null;
  private scenePass: any = null;
  private dofOn = false; private scale = 1;
  private profile!: QualityProfile;

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight, private webgpu: boolean) {}

  build(profile: QualityProfile, useDof = this.dofOn): void {
    this.profile = profile; this.dofOn = useDof;
    this.rp?.dispose(); this.scenePass?.dispose?.();
    const samples = this.webgpu ? profile.msaa : 0;
    const sp = (this.scenePass = pass(this.scene, this.camera, { samples })); sp.setResolutionScale(this.scale);
    const color = sp.getTextureNode('output'), depth = sp.getTextureNode('depth');
    let c: N = color.rgb;
    if (profile.ao && this.webgpu) {
      const a: any = ao(depth, null as any, this.camera);
      a.resolutionScale = profile.aoScale;
      a.radius.value = 0.45; a.thickness.value = 0.6; a.distanceExponent.value = 1.4; a.scale.value = 1.15; a.samples.value = profile.aoSamples;
      // Glowing things keep their full brightness.
      const k = mix(a.getTextureNode().r, float(1), smoothstep(0.9, 2.2, luminance(color.rgb)));
      c = c.mul(k);
    }
    if (profile.godrays && this.webgpu) {
      const g: any = godrays(depth, this.camera, this.sun);
      g.density.value = 0.55; g.maxDensity.value = 0.45; g.distanceAttenuation.value = 1.5; g.raymarchSteps.value = profile.raySlices;
      c = c.add(g.getTextureNode().r.mul(this.godrayStrength).mul(uniform(this.sun.color)));
    }
    c = c.mul(this.exposure);
    if (useDof) c = (dof(vec4(c, 1), sp.getViewZNode(), this.focus as any, this.focalRange as any, this.bokeh as any) as any).rgb;
    this.rp = this.finish(c, profile);
  }
  /** The same lens, grading and film for an image that is already there (path tracing). */
  developed(image: THREE.Texture): THREE.RenderPipeline { return this.finish(TSL.texture(image).rgb.mul(this.exposure), { ...this.profile, bloom: true, smaa: false }); }
  private finish(c: N, profile: QualityProfile): THREE.RenderPipeline {
    if (profile.bloom) {
      const b: any = bloom(vec4(c, 1), 0.3, 0.55, 0.95);
      c = c.add(b.rgb.mul(this.bloomStrength));
    }
    // grading in linear light, then tone mapping
    const l = luminance(c);
    c = mix(vec3(l), c, this.saturation).max(0);
    const d = screenUV.sub(0.5);
    c = c.mul(float(1).sub(dot(d, d).mul(this.vignette).mul(2)));
    this.renderer.toneMapping = [THREE.AgXToneMapping, THREE.ACESFilmicToneMapping, THREE.NeutralToneMapping][profile.toneMap] ?? THREE.AgXToneMapping;
    let out: N = renderOutput(vec4(c, 1));
    if (profile.smaa) out = smaa(out);
    if (profile.fringe > 0 || profile.sharpen > 0) out = this.lens(out);
    const mid = out.rgb.sub(0.5).mul(this.contrast).add(0.5);
    const grain = interleavedGradientNoise(screenCoordinate.add(fract(time).mul(61))).sub(0.5).mul(this.grain).mul(1 / 170);
    const rp = new THREE.RenderPipeline(this.renderer);
    rp.outputColorTransform = false;
    rp.outputNode = vec4(mid.add(grain).mul(this.fade), 1);
    return rp;
  }
  /** Colour fringes that grow towards the edge, and sharpening held within the range of the neighbours, so that edges get no halo. */
  private lens(image: N): N {
    const tex: N = TSL.convertToTexture(image), uv = screenUV, px = TSL.vec2(1).div(TSL.screenSize), shift = uv.sub(0.5).mul(dot(uv.sub(0.5), uv.sub(0.5))).mul(this.fringe).mul(0.03), at = (u: N): N => tex.sample(u).rgb;
    const m = vec3(at(uv.add(shift)).r, at(uv).g, at(uv.sub(shift)).b), a = at(uv.add(px.mul(TSL.vec2(1, 0)))), b = at(uv.sub(px.mul(TSL.vec2(1, 0)))), c = at(uv.add(px.mul(TSL.vec2(0, 1)))), d = at(uv.sub(px.mul(TSL.vec2(0, 1))));
    const lo = TSL.min(m, TSL.min(TSL.min(a, b), TSL.min(c, d))), hi = TSL.max(m, TSL.max(TSL.max(a, b), TSL.max(c, d)));
    return vec4(m.add(m.mul(4).sub(a).sub(b).sub(c).sub(d).mul(this.sharpen).mul(0.45)).clamp(lo, hi), 1);
  }
  /** Strength of everything that needs no new shader. */
  grade(p: QualityProfile): void { this.bloomStrength.value = p.bloomPower; this.vignette.value = p.vignette; this.grain.value = p.grain; this.fringe.value = p.fringe; this.sharpen.value = p.sharpen; }
  /** Share of the window's resolution at which the museum is drawn; the picture is stretched to the window afterwards. */
  setScale(k: number): void { this.scale = k; this.scenePass?.setResolutionScale(k); }
  setDof(on: boolean): void { if (on !== this.dofOn) this.build(this.profile, on); }
  /** Compiles the pipelines of everything visible on worker threads instead of stalling the first frame. */
  async precompile(): Promise<void> { await this.scenePass.compileAsync(this.renderer); }
  /** Same for one freshly built exhibit, a few materials at a time, so that the museum stays walkable meanwhile. */
  async precompileObject(o: THREE.Object3D, pause?: () => Promise<void>): Promise<void> {
    const r = this.renderer, p = this.scenePass, all: THREE.Object3D[] = [], seen = new Set<THREE.Material>(), first: THREE.Object3D[] = [], rest: THREE.Object3D[] = [];
    // the exhibit stays hidden until everything is compiled, or the next frame would compile it on the spot
    o.visible = true; o.traverseVisible((x) => { if ((x as any).isMesh || (x as any).isPoints || (x as any).isLine || (x as any).isSprite) all.push(x); });
    o.visible = false;
    for (const x of all) { const m = (x as THREE.Mesh).material as THREE.Material; if (seen.has(m)) rest.push(x); else { seen.add(m); first.push(x); } }
    let t0 = performance.now();
    for (const x of [...first, ...rest]) {
      await alone(() => {
        const t = r.getRenderTarget(), m = r.getMRT(), kids = x.children;
        r.setRenderTarget(p.renderTarget); r.setMRT(p._mrt); x.children = []; // one object at a time
        try { return (r as any).compileAsync(x, this.camera, this.scene); } finally { x.children = kids; r.setRenderTarget(t); r.setMRT(m); }
      });
      this.release();
      if (pause && performance.now() - t0 > 12) { await pause(); t0 = performance.now(); }
    }
    o.visible = true;
  }
  /** compileAsync leaves its own target bound whenever it pauses, so every frame starts by letting go of it. */
  release(): void { this.renderer.setRenderTarget(null); this.renderer.setMRT(null); }
  render(): void { this.rp!.render(); }
}
