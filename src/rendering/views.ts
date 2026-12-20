/**
 * Second looks at the museum: mirrors, doorways, the camera obscura. Each of them needs its own set of
 * shaders for everything in sight. They are prepared on worker threads before the first picture is
 * taken; drawn straight away they would hold the whole museum up for seconds.
 */
import * as THREE from 'three/webgpu';

const known = new WeakMap<THREE.RenderTarget, Map<THREE.Camera, { done: boolean }>>();
const pending = new Set<Promise<void>>();

/** The renderer keeps the state of a preparation in one place: two at a time mix up their targets and leave it broken. */
let busy = false;
/** Runs a preparation alone. `start` is called at once if nothing else is being prepared, otherwise later. */
export async function alone(start: () => Promise<unknown>): Promise<void> {
  while (busy || pending.size) await (pending.size ? Promise.all([...pending]) : breath());
  busy = true; try { await start(); } finally { busy = false; }
}

/** True once the view of `camera` into `target` can be drawn without a stall. The first call starts the preparation. */
export function viewReady(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.RenderTarget): boolean {
  let m = known.get(target); if (!m) known.set(target, (m = new Map()));
  const s = m.get(camera); if (s) return s.done;
  if (busy || pending.size) return false; // its turn comes in a later frame
  const state = { done: false }, t = renderer.getRenderTarget(), mrt = renderer.getMRT(); m.set(camera, state);
  renderer.setMRT(null); renderer.setRenderTarget(target);
  let job: Promise<unknown>; try { job = (renderer as any).compileAsync(scene, camera); } finally { renderer.setRenderTarget(t); renderer.setMRT(mrt); }
  const p: Promise<void> = job.catch(() => {}).then(() => { renderer.setRenderTarget(null); renderer.setMRT(null); state.done = true; pending.delete(p); });
  pending.add(p); return false;
}
/** Resolves when no view is being prepared. */
export async function viewsSettled(): Promise<void> { while (pending.size) await Promise.all([...pending]); }
/** Lets the museum draw a frame in the middle of long preparations. */
export const breath = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
