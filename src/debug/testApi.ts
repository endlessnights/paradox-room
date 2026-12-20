/** Scripting surface for automated checks and screenshots (`window.paradox`). */
import * as THREE from 'three/webgpu';
import type { App } from '../core/app';

export function mountTestApi(app: App): void {
  const frames = (n: number) => new Promise<void>((r) => { const f = () => (n-- <= 0 ? r() : requestAnimationFrame(f)); f(); });
  (window as any).paradox = {
    app, THREE, frames,
    ready: () => app.allReady, failed: () => app.entries.filter((e) => e.state === 'failed').map((e) => `${e.def.id}: ${e.error}`),
    list: () => app.entries.map((e) => ({ id: e.def.id, wing: e.def.wing, title: e.def.title, category: e.def.category, state: e.state })),
    teleport: (id: string) => app.teleport(id),
    cam: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => { app.player.fly = app.player.noclip = true; app.player.teleport(new THREE.Vector3(x, y - 1.66, z)); app.player.lookAt(new THREE.Vector3(tx, ty, tz)); },
    /** Camera in the local frame of an exhibit. */
    view: (id: string, x: number, y: number, z: number, tx: number, ty: number, tz: number) => { const e = app.entry(id)!; const a = new THREE.Vector3(x, y, z).applyMatrix4(e.exp.root.matrixWorld), b = new THREE.Vector3(tx, ty, tz).applyMatrix4(e.exp.root.matrixWorld); (window as any).paradox.cam(a.x, a.y, a.z, b.x, b.y, b.z); },
    set: (id: string, k: string, v: any) => app.entry(id)!.exp.params.set(k, v), trigger: (id: string, k: string) => app.entry(id)!.exp.params.trigger(k),
    get: (id: string, k: string) => app.entry(id)!.exp.params.get(k),
    test: (id: string) => app.selfTest(id),
    stats: () => ({ ...app.frameStats, sims: app.scheduler.lastMs, active: app.scheduler.activeCount, lum: app.lum, exposure: app.pipe.exposure.value, fast: { ...app.fast.stats, passes: Object.fromEntries([...app.fast.passes].filter(([, p]) => p.runs).map(([k, p]) => [k, [+p.ms.toFixed(2), p.runs, p.draws, p.fast]])) }, hall: app.hall?.id, backend: app.backend }),
  };
}
