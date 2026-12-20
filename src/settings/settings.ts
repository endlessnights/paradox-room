import { Emitter } from '../core/events';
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
  transmission: boolean;
  raySteps: number; // multiplier for ray marchers
  simScale: number; // multiplier for grid / particle counts
  dust: number;
  giSpecular: boolean;
}

const P = (p: QualityProfile) => p;
export const PROFILES: QualityProfile[] = [
  P({ name: 'compatibility', level: 0, pixelRatio: 0.75, minScale: 0.6, msaa: 0, ao: false, aoSamples: 0, bloom: false, godrays: false, smaa: false, shadowSize: 1024, shadowSpots: 0, reflections: 0, portalScale: 0.5, portalDepth: 1, transmission: false, raySteps: 0.5, simScale: 0.5, dust: 0.2, giSpecular: false }),
  P({ name: 'performance', level: 1, pixelRatio: 0.85, minScale: 0.6, msaa: 0, ao: false, aoSamples: 0, bloom: true, godrays: false, smaa: true, shadowSize: 2048, shadowSpots: 1, reflections: 0, portalScale: 0.5, portalDepth: 1, transmission: false, raySteps: 0.65, simScale: 0.65, dust: 0.4, giSpecular: false }),
  P({ name: 'balanced', level: 2, pixelRatio: 1, minScale: 0.65, msaa: 0, ao: true, aoSamples: 8, bloom: true, godrays: false, smaa: true, shadowSize: 2048, shadowSpots: 2, reflections: 0.35, portalScale: 0.6, portalDepth: 1, transmission: false, raySteps: 0.85, simScale: 0.85, dust: 0.7, giSpecular: true }),
  P({ name: 'high', level: 3, pixelRatio: 1, minScale: 0.7, msaa: 4, ao: true, aoSamples: 12, bloom: true, godrays: true, smaa: false, shadowSize: 4096, shadowSpots: 3, reflections: 0.5, portalScale: 0.8, portalDepth: 2, transmission: true, raySteps: 1, simScale: 1, dust: 1, giSpecular: true }),
  P({ name: 'ultra', level: 4, pixelRatio: 1.25, minScale: 0.8, msaa: 4, ao: true, aoSamples: 16, bloom: true, godrays: true, smaa: true, shadowSize: 4096, shadowSpots: 3, reflections: 0.75, portalScale: 1, portalDepth: 3, transmission: true, raySteps: 1.25, simScale: 1.25, dust: 1.2, giSpecular: true }),
  P({ name: 'cinematic', level: 5, pixelRatio: 1.5, minScale: 1, msaa: 4, ao: true, aoSamples: 24, bloom: true, godrays: true, smaa: true, shadowSize: 8192, shadowSpots: 4, reflections: 1, portalScale: 1, portalDepth: 4, transmission: true, raySteps: 1.6, simScale: 1.5, dust: 1.5, giSpecular: true }),
];

export type LampMode = 'auto' | 'gallery' | 'warm' | 'dim' | 'off';

export interface SettingsData {
  lang: Lang;
  quality: QualityName;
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
  backend: 'auto' | 'webgpu' | 'webgl2';
}

const KEY = 'paradox-room/settings';

function systemLang(): Lang {
  return typeof navigator !== 'undefined' && /^(ru|be|uk|kk|uz|ky)/i.test(navigator.language) ? 'ru' : 'en';
}

export const DEFAULTS: SettingsData = {
  lang: systemLang(), quality: 'high', adaptive: true, timeOfDay: 16.4, autoTime: false, lamps: 'auto',
  fov: 68, sensitivity: 1, invertY: false, headBob: true, volMaster: 0.8, volMusic: 0.45, volFx: 0.8, showHints: true, backend: 'auto',
};

class Settings {
  readonly events = new Emitter<{ change: keyof SettingsData }>();
  data: SettingsData;
  constructor() {
    this.data = { ...DEFAULTS };
    try {
      const raw = globalThis.localStorage?.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        for (const k of Object.keys(DEFAULTS) as (keyof SettingsData)[]) if (typeof saved[k] === typeof DEFAULTS[k]) (this.data as any)[k] = saved[k];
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
  get profile(): QualityProfile { return PROFILES.find((p) => p.name === this.data.quality) ?? PROFILES[3]; }
}
export const settings = new Settings();
