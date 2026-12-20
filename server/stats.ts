/**
 * Visit statistics: counters only, no personal data and no chat. Solo visits are anonymous random ids that live for one visit;
 * their length is the sum of the stretches between heartbeats, so it is an estimate, never an exact measurement.
 * Kept in one small JSON file, written now and then; nothing else is stored.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const KEEP_DAYS = 400, KEEP_SAMPLES = 5000;
export interface StatsFile {
  v: 1;
  solo: { visits: number; days: Record<string, number>; seconds: number[]; closed: number };
  group: { created: number; ended: number; joins: number; days: Record<string, number>; seconds: number[]; peaks: number[]; peakConcurrent: number; peakAt: number };
}
const empty = (): StatsFile => ({ v: 1, solo: { visits: 0, days: {}, seconds: [], closed: 0 }, group: { created: 0, ended: 0, joins: 0, days: {}, seconds: [], peaks: [], peakConcurrent: 0, peakAt: 0 } });
const day = (t: number): string => new Date(t).toISOString().slice(0, 10);
const push = (a: number[], v: number) => { a.push(Math.round(v)); if (a.length > KEEP_SAMPLES) a.splice(0, a.length - KEEP_SAMPLES); };
const bump = (d: Record<string, number>, t: number) => { const k = day(t); d[k] = (d[k] ?? 0) + 1; const keys = Object.keys(d); if (keys.length > KEEP_DAYS) for (const x of keys.sort().slice(0, keys.length - KEEP_DAYS)) delete d[x]; };
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const since = (d: Record<string, number>, days: number, now: number) => { let n = 0; for (let i = 0; i < days; i++) n += d[day(now - i * 86400e3)] ?? 0; return n; };

interface Open { start: number; last: number; active: number }
export class Stats {
  data: StatsFile; private open = new Map<string, Open>(); private dirty = false; private file: string | null; private timeout: number;
  readonly enabled: boolean;
  constructor(enabled: boolean, dir: string, visitTimeoutSeconds: number) {
    this.enabled = enabled; this.timeout = visitTimeoutSeconds * 1000; this.file = enabled && dir ? join(dir, 'stats.json') : null; this.data = empty();
    if (this.file) { try { mkdirSync(dir, { recursive: true }); const d = JSON.parse(readFileSync(this.file, 'utf8')); if (d?.v === 1) this.data = { ...empty(), ...d, solo: { ...empty().solo, ...d.solo }, group: { ...empty().group, ...d.group } }; } catch { /* first start */ } }
  }
  /** Solo visit events: s = start, b = heartbeat, e = end. */
  visit(id: string, e: 's' | 'b' | 'e', now = Date.now()): void {
    if (!this.enabled) return; let v = this.open.get(id);
    if (!v) { if (e !== 's') return; if (this.open.size >= 50000) this.close(this.open.keys().next().value!, now); this.open.set(id, { start: now, last: now, active: 0 }); this.data.solo.visits++; bump(this.data.solo.days, now); this.dirty = true; return; }
    const gap = now - v.last; if (gap <= this.timeout) v.active += gap; v.last = now; if (e === 'e') this.close(id, now);
  }
  private close(id: string, now: number): void { const v = this.open.get(id); if (!v) return; this.open.delete(id); push(this.data.solo.seconds, v.active / 1000); this.data.solo.closed++; this.dirty = true; void now; }
  /** Closes visits whose page went silent: closed tab without a beacon, lost network, or a long absence. */
  sweep(now = Date.now()): void { for (const [id, v] of this.open) if (now - v.last > this.timeout) this.close(id, now); }
  roomCreated(now = Date.now()): void { if (!this.enabled) return; this.data.group.created++; this.dirty = true; void now; }
  joined(now = Date.now()): void { if (!this.enabled) return; this.data.group.joins++; bump(this.data.group.days, now); this.dirty = true; }
  roomEnded(seconds: number, peak: number): void { if (!this.enabled) return; const g = this.data.group; g.ended++; push(g.seconds, seconds); push(g.peaks, peak); this.dirty = true; }
  concurrent(n: number, now = Date.now()): void { if (!this.enabled) return; if (n > this.data.group.peakConcurrent) { this.data.group.peakConcurrent = n; this.data.group.peakAt = now; this.dirty = true; } }
  get openVisits(): number { return this.open.size; }
  summary(now = Date.now()) {
    const s = this.data.solo, g = this.data.group;
    return {
      enabled: this.enabled, note: 'Durations are estimates from heartbeats every 60 s; samples are the last 5000.',
      solo: { visits: s.visits, today: since(s.days, 1, now), week: since(s.days, 7, now), month: since(s.days, 30, now), open: this.open.size, closed: s.closed, meanSeconds: Math.round(mean(s.seconds)), medianSeconds: Math.round(median(s.seconds)) },
      group: { created: g.created, ended: g.ended, joins: g.joins, joinsToday: since(g.days, 1, now), joinsWeek: since(g.days, 7, now), joinsMonth: since(g.days, 30, now), meanSeconds: Math.round(mean(g.seconds)), meanPeak: +mean(g.peaks).toFixed(1), maxPeak: g.peaks.length ? Math.max(...g.peaks) : 0, peakConcurrent: g.peakConcurrent, peakAt: g.peakAt ? new Date(g.peakAt).toISOString() : null },
      days: Object.entries(s.days).sort().slice(-30).map(([d, n]) => ({ day: d, solo: n, group: g.days[d] ?? 0 })),
    };
  }
  save(): void {
    if (!this.file || !this.dirty) return; this.dirty = false; const tmp = `${this.file}.tmp`;
    try { writeFileSync(tmp, JSON.stringify(this.data)); renameSync(tmp, this.file); } catch (e) { console.error('stats: could not save', (e as Error).message); this.dirty = true; }
  }
}
