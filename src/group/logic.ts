/** Pure parts of group sessions, free of three.js and the DOM, so they can be tested on their own. */
import type { ChatLine, ExhibitState, Pose } from '../../shared/protocol';
import type { ParamSchema, ParamValue } from '../core/types';

export type V3 = [number, number, number];

// ---------------------------------------------------------------------------- the leader's pose
/** Pose on the wire: centimetres and hundredths of a radian. */
export const toWire = (p: V3, yaw: number): Pose => ({ p: [Math.round(p[0] * 100), Math.round(p[1] * 100), Math.round(p[2] * 100)], y: Math.round(wrap(yaw) * 100) });
export const fromWire = (w: Pose): { p: V3; yaw: number } => ({ p: [w.p[0] / 100, w.p[1] / 100, w.p[2] / 100], yaw: w.y / 100 });
export const wrap = (a: number): number => { const t = Math.PI * 2; return ((((a + Math.PI) % t) + t) % t) - Math.PI; };
/** Send a new pose only when it moved enough, or now and then so a late joiner sees where the leader is. */
export function worthSending(last: { p: V3; yaw: number; at: number } | null, p: V3, yaw: number, now: number, minGap = 0.2): boolean {
  if (!last) return true; const dt = now - last.at; if (dt < minGap) return false;
  const d = Math.hypot(p[0] - last.p[0], p[1] - last.p[1], p[2] - last.p[2]), a = Math.abs(wrap(yaw - last.yaw)); return d > 0.12 || a > 0.06 || dt > 3;
}
/** Smooth motion from a few poses a second: the picture runs `delay` seconds behind and blends the two poses around that moment. */
export class Track {
  private a: { p: V3; yaw: number; t: number } | null = null; private b: { p: V3; yaw: number; t: number } | null = null;
  push(p: V3, yaw: number, t: number): void { if (this.b && Math.hypot(p[0] - this.b.p[0], p[1] - this.b.p[1], p[2] - this.b.p[2]) > 4) this.a = null; else this.a = this.b; this.b = { p, yaw, t }; if (!this.a) this.a = this.b; }
  get known(): boolean { return !!this.b; }
  at(t: number, delay = 0.15): { p: V3; yaw: number; moving: boolean } | null {
    const a = this.a, b = this.b; if (!a || !b) return null; const span = Math.max(1e-3, b.t - a.t), k = Math.min(1, Math.max(0, (t - delay - a.t) / span));
    const p: V3 = [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k];
    return { p, yaw: a.yaw + wrap(b.yaw - a.yaw) * k, moving: k < 1 && Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) > 0.05 };
  }
}

// ---------------------------------------------------------------------------- a free spot next to the leader
export interface Probe {
  /** Distance to the first wall along a ray, or null. */
  ray(from: V3, dir: V3, max: number): number | null;
  /** Is this floor spot in the same hall and clear of exhibits? */
  free(p: V3): boolean;
}
/**
 * A spot beside the leader where a visitor may stand: not inside them, not behind a wall, on a floor, off the exhibits.
 * Tries rings around the leader, in front of them first. Falls back to the leader's own spot only when nothing else fits.
 */
export function safeSpot(lead: V3, yaw: number, probe: Probe): { p: V3; yaw: number } {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), eye = 1.0;
  for (const r of [1.4, 2.0, 2.8]) for (const da of [0.6, -0.6, 1.2, -1.2, 0, 1.9, -1.9, Math.PI]) {
    const a = Math.atan2(fx, fz) + da, dx = Math.sin(a), dz = Math.cos(a), p: V3 = [lead[0] + dx * r, lead[1], lead[2] + dz * r];
    const wall = probe.ray([lead[0], lead[1] + eye, lead[2]], [dx, 0, dz], r + 0.45); if (wall !== null) continue;
    const floor = probe.ray([p[0], lead[1] + 1.2, p[2]], [0, -1, 0], 1.7); if (floor === null || Math.abs(floor - 1.2) > 0.35) continue;
    const head = probe.ray([p[0], lead[1] + 0.3, p[2]], [0, 1, 0], 1.6); if (head !== null) continue;
    if (!probe.free(p)) continue;
    // face the leader
    return { p: [p[0], lead[1] + 1.2 - floor + 0.04, p[2]], yaw: Math.atan2(-(lead[0] - p[0]), -(lead[2] - p[2])) };
  }
  return { p: [lead[0], lead[1] + 0.04, lead[2]], yaw };
}

// ---------------------------------------------------------------------------- chat
const fmts = new Map<string, Intl.DateTimeFormat>();
/** Local wall time of a server timestamp (UTC milliseconds), in the visitor's zone unless one is given. */
export function clock(ts: number, timeZone?: string, locale?: string): string {
  const k = `${timeZone}|${locale}`; let f = fmts.get(k); if (!f) { f = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }); fmts.set(k, f); } return f.format(ts);
}
/** Lines in the order the server numbered them, without repeats (history and live messages may overlap after a reconnect). */
export function mergeChat(have: ChatLine[], add: ChatLine[], max = 200): ChatLine[] {
  const by = new Map<number, ChatLine>(); for (const l of have) by.set(l.seq, l); for (const l of add) by.set(l.seq, l); return [...by.values()].sort((a, b) => a.seq - b.seq).slice(-max);
}

// ---------------------------------------------------------------------------- the controls of an exhibit
export interface Controls { params: { schema: ParamSchema; get(k: string): ParamValue; set(k: string, v: ParamValue): void; toJSON(): Record<string, ParamValue> }; paused: boolean; speed: number }
/** What the leader set: only non-default parameters, so the message stays small. */
export const capture = (x: Controls): ExhibitState => ({ p: x.params.toJSON() as ExhibitState['p'], z: x.paused, s: +x.speed.toFixed(3) });
export const isDefault = (s: ExhibitState): boolean => !Object.keys(s.p).length && !s.z && Math.abs(s.s - 1) < 1e-6;
export const same = (a: ExhibitState | undefined, b: ExhibitState): boolean => !!a && a.z === b.z && a.s === b.s && JSON.stringify(a.p) === JSON.stringify(b.p);
/** Puts an exhibit into the given state: every parameter missing from it goes back to its default. Returns true if anything changed. */
export function applyState(x: Controls, st: ExhibitState): boolean {
  let changed = false;
  for (const [k, d] of Object.entries(x.params.schema)) { if (d.type === 'action') continue; const want = k in st.p ? st.p[k] : d.default; if (x.params.get(k) !== want) { x.params.set(k, want); changed = true; } }
  if (x.paused !== st.z) { x.paused = st.z; changed = true; } const s = Math.min(4, Math.max(0.1, st.s)); if (Math.abs(x.speed - s) > 1e-6) { x.speed = s; changed = true; }
  return changed;
}
