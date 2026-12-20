/** The benchmark that anybody can run from the developer menu: the same tour, the same cameras and the same knobs every time. */
import * as THREE from 'three/webgpu';
import type { App } from '../core/app';
import { settings } from '../settings/settings';
import { HANDS_ON, ROUTE_LENGTH, STATIONS, poseAt, type P3 } from './route';
import type { Sample } from './profiler';

export interface BenchPart extends Sample { name: string; seconds: number; gpuMs: number | null }
export interface BenchReport { made: string; complete: boolean; setup: Record<string, unknown>; loadedShaders: number; parts: BenchPart[] }
const KEY = 'paradox-room/benchmarks';
type Pose = (k: number, s: number) => { eye: P3; to: P3 };

export class Benchmark {
  running = false; note = ''; private stop = false;
  constructor(private app: App) {}
  cancel(): void { this.stop = true; }
  /** `full` adds the slow and the fast walk, every station and hands-on exhibits. The first walk meets shaders that were never used, the second one does not. */
  async run(full: boolean, tell: (s: string) => void): Promise<BenchReport> {
    const A = this.app, P = A.player, keep = { p: P.position.clone(), yaw: P.yaw, pitch: P.pitch, fly: P.fly, noclip: P.noclip, adaptive: settings.get('adaptive'), hour: settings.get('timeOfDay'), auto: settings.get('autoTime') }, parts: BenchPart[] = [];
    this.running = true; this.stop = false; const at = new THREE.Vector3();
    const say = (s: string) => { this.note = s; tell(s); };
    try {
      for (let i = 0; !A.allReady; i++) { say(`${A.entries.filter((e) => e.state === 'ready').length} / ${A.entries.length}`); if (this.stop) throw 0; await new Promise((r) => setTimeout(r, 300)); }
      settings.set('adaptive', false, false); settings.set('autoTime', false, false); settings.set('timeOfDay', 15, false); P.fly = P.noclip = true;
      const loaded = A.fast.total.built, part = async (name: string, seconds: number, pose: Pose, record = true): Promise<void> => {
        if (this.stop) throw 0; if (record) say(name); const from = A.profiler.count, t0 = performance.now(), gpu: number[] = [];
        await new Promise<void>((done) => { const f = () => { const s = (performance.now() - t0) / 1000; if (s >= seconds || this.stop) return done(); const q = pose(s / seconds, s); P.teleport(at.set(q.eye[0], q.eye[1] - 1.66, q.eye[2])); P.lookAt(at.set(...q.to)); if (A.profiler.gpu !== null) gpu.push(A.profiler.gpu); requestAnimationFrame(f); }; requestAnimationFrame(f); });
        if (this.stop) throw 0; if (record) parts.push({ name, seconds, gpuMs: gpu.length ? +(gpu.reduce((a, b) => a + b, 0) / gpu.length).toFixed(2) : null, ...A.profiler.sample(from + 1) });
      };
      const walk = (name: string, speed: number) => part(name, ROUTE_LENGTH / speed, (k) => poseAt(k * ROUTE_LENGTH)), stand = async (name: string, eye: P3, to: P3, sec = 3) => { await part('', 1.5, () => ({ eye, to }), false); await part(name, sec, () => ({ eye, to })); };
      await walk('first walk', 5); await walk('second walk', 5); if (full) { await walk('fast walk', 9); await walk('slow walk', 2.5); }
      for (const s of full ? STATIONS : STATIONS.slice(0, 5)) await stand(`standing: ${s.id}`, s.eye, s.to);
      const c = STATIONS[0].eye; await part('turning round', 6, (k) => ({ eye: c, to: [c[0] + Math.sin(k * 2 * Math.PI) * 5, c[1], c[2] + Math.cos(k * 2 * Math.PI) * 5] }));
      for (const id of full ? HANDS_ON : HANDS_ON.slice(0, 2)) await this.hands(id, part);
      const report: BenchReport = { made: new Date().toISOString(), complete: true, setup: await A.profiler.setup(), loadedShaders: loaded, parts }; this.remember(report); return report;
    } catch (e) { if (e !== 0) throw e; return { made: new Date().toISOString(), complete: false, setup: await A.profiler.setup(), loadedShaders: 0, parts }; }
    finally {
      settings.set('adaptive', keep.adaptive, false); settings.set('autoTime', keep.auto, false); settings.set('timeOfDay', keep.hour, false); P.teleport(keep.p); P.yaw = keep.yaw; P.pitch = keep.pitch; P.fly = keep.fly; P.noclip = keep.noclip; this.running = false; say('');
    }
  }
  /** Stands in front of an exhibit and keeps turning its first knob to and fro, as a visitor does. */
  private async hands(id: string, part: (name: string, s: number, pose: Pose, record?: boolean) => Promise<void>): Promise<void> {
    const e = this.app.entry(id); if (!e || e.state !== 'ready') return; const x = e.exp, d = Object.entries(x.def.params).find(([, v]) => v.type === 'number') as [string, any] | undefined, was = d ? x.params.get(d[0]) : 0;
    const c = new THREE.Vector3(...e.at), out = new THREE.Vector3(0, 0, x.def.size.d / 2 + 1.5).applyQuaternion(x.root.quaternion), eye: P3 = [c.x + out.x, e.at[1] + 1.66, c.z + out.z], to: P3 = [c.x, e.at[1] + 1.1, c.z];
    try { await part('', 1.2, () => ({ eye, to }), false); await part(`using: ${id}`, 5, (_k, s) => { if (d) x.params.set(d[0], d[1].min + (d[1].max - d[1].min) * (0.5 + 0.35 * Math.sin(s * 2))); return { eye, to }; }); } finally { if (d) x.params.set(d[0], was as any); }
  }
  /** The last result of every renderer, quality and resolution, for comparison. */
  private remember(r: BenchReport): void { try { const all = this.saved(), s = r.setup as any; all[`${s.backend} ${s.quality} ${s.drawn}`] = r; const keys = Object.keys(all); while (keys.length > 6) delete all[keys.shift()!]; localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage unavailable */ } }
  saved(): Record<string, BenchReport> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
}
