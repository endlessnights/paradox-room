import * as THREE from 'three/webgpu';
import { HALLS, type HallSpec } from '../environment/plan';
import type { GiVolume, RoomEnvironment } from './lightField';

interface Probe { hall: HallSpec; rt: THREE.CubeRenderTarget; cam: THREE.CubeCamera; lum: number; stale: boolean; ready: boolean }

/** One reflection cube per hall. Captures are spread over frames, nearest hall first. */
export class ProbeSet {
  private probes: Probe[] = [];
  private current: Probe;
  private previous: Probe;
  private fade = 1;
  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private env: RoomEnvironment, private gi: GiVolume, size = 128) {
    for (const hall of HALLS) {
      const rt = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cam = new THREE.CubeCamera(0.1, 4000, rt);
      cam.position.set(...hall.probe);
      this.probes.push({ hall, rt, cam, lum: 1, stale: true, ready: false });
    }
    this.current = this.previous = this.probes[0];
  }
  invalidate(): void { for (const p of this.probes) p.stale = true; }

  private capture(p: Probe): void {
    p.cam.updateMatrixWorld(true);
    p.cam.update(this.renderer as any, this.scene);
    p.rt.texture.needsPMREMUpdate = true;
    const c = this.gi.sampleL0(p.cam.position);
    p.lum = Math.max(0.004, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    p.stale = false; p.ready = true;
  }
  /** Captures every probe at once (loading, photo mode, tests). */
  captureAll(): void { for (const p of this.probes) this.capture(p); this.bind(); }

  private distance(p: Probe, v: THREE.Vector3): number {
    const { min, max } = p.hall;
    const dx = Math.max(min[0] - v.x, 0, v.x - max[0]), dy = Math.max(min[1] - v.y, 0, v.y - max[1]), dz = Math.max(min[2] - v.z, 0, v.z - max[2]);
    return Math.hypot(dx, dy * 2, dz);
  }
  update(eye: THREE.Vector3, dt: number, allowCapture: boolean): void {
    let best = this.current, bd = this.distance(this.current, eye) - 0.6;
    for (const p of this.probes) { const d = this.distance(p, eye); if (d < bd) { bd = d; best = p; } }
    if (best !== this.current && this.fade >= 1) {
      if (!best.ready) this.capture(best);
      this.previous = this.current; this.current = best; this.fade = 0;
    }
    if (allowCapture) {
      const stale = this.probes.filter((p) => p.stale).sort((a, b) => this.distance(a, eye) - this.distance(b, eye))[0];
      if (stale) this.capture(stale);
    }
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / 0.8);
    this.bind();
  }
  private bind(): void {
    if (this.env.setPair(this.previous.rt.texture, this.current.rt.texture)) this.onChange();
    this.env.lumA.value = this.previous.lum; this.env.lumB.value = this.current.lum;
    this.env.blend.value = this.fade;
  }
  /** Called when other cubes have to be bound. */
  onChange: () => void = () => {};
  get initialTexture(): THREE.Texture { return this.probes[0].rt.texture; }
}
