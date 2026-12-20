import type { SavedExperiment } from '../experiments/experiment';

export interface SaveFile { v: 1; player?: { p: [number, number, number]; yaw: number; pitch: number; fly?: boolean }; exps: Record<string, SavedExperiment>; seen?: boolean }
const KEY = 'paradox-room/state';

export function parseSave(raw: string | null): SaveFile {
  const empty: SaveFile = { v: 1, exps: {} };
  if (!raw) return empty;
  try {
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || typeof d.exps !== 'object' || d.exps === null) return empty;
    const p = d.player, ok = p && Array.isArray(p.p) && p.p.length === 3 && p.p.every(Number.isFinite) && Number.isFinite(p.yaw) && Number.isFinite(p.pitch);
    return { v: 1, exps: d.exps, player: ok ? p : undefined, seen: !!d.seen };
  } catch { return empty; }
}
export function loadState(): SaveFile { try { return parseSave(localStorage.getItem(KEY)); } catch { return parseSave(null); } }
export function saveState(s: SaveFile): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ } }
export function clearState(): void { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
