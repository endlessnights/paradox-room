import { Emitter } from '../core/events';
import { legal, type TuneKey } from './advanced';
import type { Lang, QualityLevel, QualityName } from '../core/types';

export interface QualityProfile {
  name: QualityName;
  level: QualityLevel;
  pixelRatio: number;
  minScale: number;
  msaa: number;
  ao: boolean;
  aoSamples: number;
  bloom: boolean;
  godrays: boolean;
  smaa: boolean;
  shadowSize: number;
  shadowSpots: number;
  reflections: number; // planar reflection resolution scale, 0 = off
  portalScale: number;
  portalDepth: number;
  raySteps: number; // multiplier for ray marchers
  simScale: number; // multiplier for grid / particle counts
  dust: number;
  // --- finer settings; the presets differ only in some of them
  maxDpr: number; /** 0 = none */ fpsCap: number; target: number; maxScale: number;
  detail: number; viewDistance: number;
  shadows: boolean; shadowSoft: number; shadowEvery: number; contact: boolean;
  aoScale: number; raySlices: number; haze: number;
  bloomPower: number; vignette: number; grain: number; fringe: number; sharpen: number; toneMap: number; ev: number;
  screenRate: number;
  activeRadius: number; nearRadius: number; stillRadius: number; farHz: number; budget: number; pauseHidden: boolean; prime: boolean; culling: number; fullSim: boolean;
  texSize: number; anisotropy: number;
}

const COMMON = {
  maxDpr: 2, fpsCap: 0, target: 60, maxScale: 1, detail: 1, viewDistance: 60, shadows: true, shadowSoft: 2.5, shadowEvery: 4, contact: true, aoScale: 0.5, raySlices: 30, haze: 1,
  bloomPower: 0.32, vignette: 0.22, grain: 1, fringe: 0, sharpen: 0, toneMap: 0, ev: 0, screenRate: 1,
  activeRadius: 3.5, nearRadius: 16, stillRadius: 36, farHz: 15, budget: 4, pauseHidden: true, prime: true, culling: 2, fullSim: false, texSize: 1024, anisotropy: 8,
};
type Own = Omit<QualityProfile, keyof typeof COMMON> & Partial<typeof COMMON>;
const P = (p: Own): QualityProfile => ({ ...COMMON, ...p });
export const PROFILES: QualityProfile[] = [
  P({ name: 'compatibility', level: 0, pixelRatio: 0.75, minScale: 0.6, msaa: 0, ao: false, aoSamples: 8, bloom: false, godrays: false, smaa: false, shadowSize: 1024, shadowSpots: 0, reflections: 0, portalScale: 0.5, portalDepth: 1, raySteps: 0.5, simScale: 0.5, dust: 0.2, detail: 0.55, texSize: 512, anisotropy: 4, stillRadius: 24, farHz: 8, budget: 2.5, shadowEvery: 8 }),
  P({ name: 'performance', level: 1, pixelRatio: 0.85, minScale: 0.6, msaa: 0, ao: false, aoSamples: 8, bloom: true, godrays: false, smaa: true, shadowSize: 2048, shadowSpots: 1, reflections: 0, portalScale: 0.5, portalDepth: 1, raySteps: 0.65, simScale: 0.65, dust: 0.4, detail: 0.55, texSize: 512, stillRadius: 28, farHz: 10, budget: 3, shadowEvery: 8 }),
  P({ name: 'balanced', level: 2, pixelRatio: 1, minScale: 0.65, msaa: 0, ao: true, aoSamples: 8, bloom: true, godrays: false, smaa: true, shadowSize: 2048, shadowSpots: 2, reflections: 0.35, portalScale: 0.6, portalDepth: 1, raySteps: 0.85, simScale: 0.85, dust: 0.7 }),
  P({ name: 'high', level: 3, pixelRatio: 1, minScale: 0.7, msaa: 4, ao: true, aoSamples: 12, bloom: true, godrays: true, smaa: false, shadowSize: 4096, shadowSpots: 3, reflections: 0.5, portalScale: 0.8, portalDepth: 2, raySteps: 1, simScale: 1, dust: 1 }),
  P({ name: 'ultra', level: 4, pixelRatio: 1.25, minScale: 0.8, msaa: 4, ao: true, aoSamples: 16, bloom: true, godrays: true, smaa: true, shadowSize: 4096, shadowSpots: 3, reflections: 0.75, portalScale: 1, portalDepth: 3, raySteps: 1.25, simScale: 1.25, dust: 1.2, aoScale: 0.75, raySlices: 48, farHz: 24, budget: 5, stillRadius: 44, shadowEvery: 2 }),
  P({ name: 'cinematic', level: 5, pixelRatio: 1.5, minScale: 1, msaa: 4, ao: true, aoSamples: 24, bloom: true, godrays: true, smaa: true, shadowSize: 8192, shadowSpots: 4, reflections: 1, portalScale: 1, portalDepth: 4, raySteps: 1.6, simScale: 1.5, dust: 1.5, aoScale: 0.75, raySlices: 48, farHz: 30, budget: 8, stillRadius: 60, shadowEvery: 1 }),
];

export type LampMode = 'auto' | 'gallery' | 'warm' | 'dim' | 'off';

export interface SettingsData {
  lang: Lang;
  quality: QualityName | 'custom';
  /** The preset that the hand-made profile started from, and what was changed. */
  base: QualityName;
  custom: Partial<Record<TuneKey, number | boolean>>;
  adaptive: boolean;
  timeOfDay: number; // hours 0..24
  autoTime: boolean;
  lamps: LampMode;
  fov: number;
  sensitivity: number;
  invertY: boolean;
  headBob: boolean;
  volMaster: number;
  volMusic: number;
  volFx: number;
  showHints: boolean;
  /** The developer panel: timings, statistics, benchmark. */
  dev: boolean;
  backend: 'auto' | 'webgpu' | 'webgl2';
}

const KEY = 'paradox-room/settings';

function systemLang(): Lang {
  return typeof navigator !== 'undefined' && /^(ru|be|uk|kk|uz|ky)/i.test(navigator.language) ? 'ru' : 'en';
}

export const DEFAULTS: SettingsData = {
  lang: systemLang(), quality: 'high', base: 'high', custom: {}, adaptive: true, timeOfDay: 16.4, autoTime: false, lamps: 'auto',
  fov: 68, sensitivity: 1, invertY: false, headBob: true, volMaster: 0.8, volMusic: 0.45, volFx: 0.8, showHints: true, dev: false, backend: 'auto',
};

class Settings {
  readonly events = new Emitter<{ change: keyof SettingsData; tune: TuneKey }>();
  data: SettingsData;
  constructor() {
    this.data = { ...DEFAULTS };
    try {
      const raw = globalThis.localStorage?.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        for (const k of Object.keys(DEFAULTS) as (keyof SettingsData)[]) if (typeof saved[k] === typeof DEFAULTS[k]) (this.data as any)[k] = saved[k];
        this.repair();
      }
    } catch { /* storage unavailable */ }
  }
  get<K extends keyof SettingsData>(k: K): SettingsData[K] { return this.data[k]; }
  set<K extends keyof SettingsData>(k: K, v: SettingsData[K], persist = true): void {
    if (this.data[k] === v) return;
    this.data[k] = v;
    if (persist) this.save();
    this.events.emit('change', k);
  }
  save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignore */ } }
  /** Drops whatever a foreign or older version may have stored. */
  private repair(): void {
    const d = this.data, known = (q: string) => PROFILES.some((p) => p.name === q), c: SettingsData['custom'] = {}; if (!known(d.base)) d.base = 'high'; if (d.quality !== 'custom' && !known(d.quality)) d.quality = 'high';
    for (const [k, v] of Object.entries(d.custom ?? {})) { const x = legal(k as TuneKey, v); if (x !== undefined) c[k as TuneKey] = x; } d.custom = c;
  }
  private memo: { key: string; p: QualityProfile } | null = null;
  get profile(): QualityProfile {
    const d = this.data, preset = (n: string) => PROFILES.find((p) => p.name === n) ?? PROFILES[3]; if (d.quality !== 'custom') return preset(d.quality);
    const key = d.base + JSON.stringify(d.custom); if (this.memo?.key !== key) this.memo = { key, p: { ...preset(d.base), ...d.custom } as QualityProfile }; return this.memo.p;
  }
  /** Changes one setting of the profile by hand: the profile becomes "Custom". */
  tune(k: TuneKey, v: number | boolean): void {
    const x = legal(k, v), d = this.data; if (x === undefined || this.profile[k] === x) return;
    if (d.quality !== 'custom') { d.base = d.quality; d.custom = {}; d.quality = 'custom'; }
    d.custom = { ...d.custom, [k]: x }; this.save(); this.events.emit('tune', k);
  }
}
export const settings = new Settings();
