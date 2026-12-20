/**
 * Measures the museum from inside. Numbers go into fixed arrays of the last 30 seconds, so that measuring
 * costs nothing worth mentioning and leaves no garbage; statistics are worked out only when somebody looks.
 */
import type { App } from '../core/app';
import { settings } from '../settings/settings';
import { frameStats, type FrameStats } from './route';

/** Parts of the processor time of one frame. `other` is what is left of it. */
export const PARTS = ['simulations', 'physics', 'culling', 'consoles', 'shadows', 'reflections', 'portals', 'main view', 'finishing', 'other'] as const;
const SIZE = 8192, WINDOW = 30000;
export interface Sample { frame: FrameStats; cpu: FrameStats; parts: Record<string, number>; calls: number; tris: number; passes: number; alloc: number | null; shaders: number; waited: number }

export class Profiler {
  private at = new Float64Array(SIZE); private ms = new Float32Array(SIZE); private cpu = new Float32Array(SIZE); private calls = new Uint32Array(SIZE); private tris = new Float32Array(SIZE); private heap = new Float64Array(SIZE); private runs = new Uint16Array(SIZE); private built = new Uint16Array(SIZE); private waits = new Uint16Array(SIZE);
  private parts = PARTS.map(() => new Float32Array(SIZE));
  private n = 0; private lastBuilt = 0;
  private begun = 0; private marks: Record<string, number> = {};
  readonly longTasks: { at: number; ms: number }[] = [];
  /** Milliseconds the graphics card needed for the last measured frame; null = not measured. */
  gpu: number | null = null; private gpuOn = false; private gpuBusy = false;
  constructor(private app: App) {
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { this.longTasks.push({ at: e.startTime, ms: e.duration }); if (this.longTasks.length > 200) this.longTasks.shift(); } }).observe({ entryTypes: ['longtask'] }); } catch { /* not offered by this browser */ }
  }
  /** Start of a frame, then the end of each part. */
  begin(): void { this.begun = performance.now(); for (const k in this.marks) this.marks[k] = 0; }
  mark(part: (typeof PARTS)[number]): void { const t = performance.now(); this.marks[part] = (this.marks[part] ?? 0) + t - this.begun; this.begun = t; }
  end(raw: number): void {
    const A = this.app, i = this.n++ % SIZE, F = A.fast, pass = (...names: string[]) => { let s = 0; for (const k of names) s += F.passes.get(k)?.ms ?? 0; return s; };
    this.at[i] = performance.now(); this.ms[i] = raw; this.cpu[i] = A.frameStats.cpu; this.calls[i] = A.frameStats.calls; this.tris[i] = A.frameStats.tris; this.heap[i] = (performance as any).memory?.usedJSHeapSize ?? 0;
    let runs = 0; for (const p of F.passes.values()) runs += p.runs; this.runs[i] = runs; this.built[i] = Math.min(65535, F.total.built + F.total.async - this.lastBuilt); this.lastBuilt = F.total.built + F.total.async; this.waits[i] = F.stats.deferred + F.stats.waiting;
    const v: Record<string, number> = { simulations: A.scheduler.lastMs, physics: this.marks.physics ?? 0, culling: Math.max(0, (this.marks.culling ?? 0) - A.scheduler.lastMs), consoles: this.marks.consoles ?? 0, shadows: pass('sun shadow', 'spot shadow'), reflections: pass('floor reflection', 'probe'), portals: pass('portals'), 'main view': pass('main'), finishing: pass('post') };
    let known = 0; PARTS.forEach((k, j) => { if (k === 'other') this.parts[j][i] = Math.max(0, A.frameStats.cpu - known); else { known += v[k]; this.parts[j][i] = v[k]; } });
    if (this.gpuOn) this.askGpu();
  }
  // ------------------------------------------------------------------ graphics card
  /** Timestamps cost a little time themselves, so they are taken only while somebody watches. Returns false when the browser does not offer them. */
  measureGpu(on: boolean): boolean {
    const b = (this.app.renderer as any).backend; let can = false; try { can = this.app.backend === 'webgpu' && b.hasFeature('timestamp-query') === true; } catch { can = false; }
    this.gpuOn = on && can; b.trackTimestamp = this.gpuOn; if (!this.gpuOn) this.gpu = null; return can;
  }
  private askGpu(): void {
    if (this.gpuBusy || this.n % 8) return; this.gpuBusy = true; const r = this.app.renderer as any;
    Promise.all([r.resolveTimestampsAsync('render'), r.resolveTimestampsAsync('compute')]).then(() => { const i = r.info, ms = (i.render.timestamp ?? 0) + (i.compute.timestamp ?? 0); if (this.gpuOn && ms > 0 && ms < 2000) this.gpu = ms; }).catch(() => { this.gpuOn = false; this.gpu = null; }).finally(() => { this.gpuBusy = false; });
  }
  // ---------------------------------------------------------------------- reading
  get count(): number { return this.n; }
  /** Indices of the frames since frame number `from`, or of the last 30 seconds. */
  private span(from?: number): number[] { const out: number[] = [], now = performance.now(); for (let k = Math.max(from ?? 0, this.n - SIZE, 0); k < this.n; k++) { const i = k % SIZE; if (from === undefined && now - this.at[i] > WINDOW) continue; if (this.ms[i] < 5000) out.push(i); } return out; }
  /** The last `n` frame times for the graph. */
  recent(n: number, put: (k: number, ms: number) => void): void { const m = Math.min(n, this.n, SIZE); for (let k = 0; k < m; k++) put(n - m + k, this.ms[(this.n - m + k) % SIZE]); }
  sample(from?: number): Sample {
    const ix = this.span(from), mean = (a: ArrayLike<number>) => { let s = 0; for (const i of ix) s += a[i]; return ix.length ? s / ix.length : 0; }, r = (v: number) => +v.toFixed(2);
    let up = 0; for (let k = 1; k < ix.length; k++) { const d = this.heap[ix[k]] - this.heap[ix[k - 1]]; if (d > 0) up += d; } let sec = 0; for (const i of ix) sec += this.ms[i] / 1000;
    const parts: Record<string, number> = {}; PARTS.forEach((k, j) => { parts[k] = r(mean(this.parts[j])); });
    let shaders = 0; for (const i of ix) shaders += this.built[i];
    return { frame: frameStats(ix.map((i) => this.ms[i])), cpu: frameStats(ix.map((i) => this.cpu[i])), parts, calls: Math.round(mean(this.calls)), tris: Math.round(mean(this.tris)), passes: r(mean(this.runs)), alloc: up && sec ? r(up / sec / 1048576) : null, shaders, waited: r(mean(this.waits)) };
  }
  /** Exhibits by what they cost the processor, in milliseconds a frame. */
  heaviest(n = 10): { id: string; ms: number; level: number }[] { return this.app.scheduler.entries.filter((e) => e.level < 3).sort((a, b) => b.lastCost - a.lastCost).slice(0, n).map((e) => ({ id: e.exp.id, ms: +e.lastCost.toFixed(3), level: e.level })); }
  /** Which machine and which settings a figure belongs to. */
  async setup(): Promise<Record<string, unknown>> {
    const A = this.app, c = A.renderer.domElement; let gpu = '';
    try { const i = (await (navigator as any).gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.info; if (i) gpu = [i.vendor, i.architecture, i.description].filter(Boolean).join(' '); } catch { /* no WebGPU */ }
    if (!gpu) try { const g = document.createElement('canvas').getContext('webgl2'), x = g?.getExtension('WEBGL_debug_renderer_info'); if (g && x) gpu = String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)); } catch { /* hidden by the browser */ }
    const { name, level, ...profile } = settings.profile; void level;
    return { build: import.meta.env.PROD ? 'production' : 'development', backend: A.backend, gpu: gpu || 'unknown', threads: navigator.hardwareConcurrency, browser: navigator.userAgent, window: `${innerWidth}x${innerHeight}`, pixelRatio: devicePixelRatio, drawn: `${Math.round(c.width * A.governor.scale)}x${Math.round(c.height * A.governor.scale)}`, quality: settings.get('quality'), preset: name, adaptive: settings.get('adaptive'), hour: settings.get('timeOfDay'), lamps: settings.get('lamps'), profile };
  }
  async report(): Promise<Record<string, unknown>> {
    const A = this.app, S = A.scheduler, F = A.fast;
    return { made: new Date().toISOString(), setup: await this.setup(), last30s: this.sample(), gpuMs: this.gpu, longTasks: this.longTasks.slice(-50), heaviest: this.heaviest(), levels: [...S.stats.levels], transitions: S.stats.transitions, passes: [...F.passes.values()].map(({ name, ms, draws, fast, runs }) => ({ name, ms: +ms.toFixed(2), draws, fast, runs })), shaders: { ...F.total }, errors: [...F.errors], governor: { scale: A.governor.scale, relief: A.governor.relief } };
  }
}
/** Hands a JSON file to the visitor. */
export function saveJson(name: string, data: unknown): void { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
