/** Shared vocabulary types. No three.js imports here on purpose. */

export type Lang = 'ru' | 'en';
export type L10n = { ru: string; en: string };

/** How honest the exhibit is about the phenomenon it shows. */
export type Category =
  | 'exact' // 1. mathematically correct model
  | 'simplified' // 2. simplified physical simulation
  | 'artistic'; // 3. artistic visualisation or analogy

export type WingId =
  | 'atrium' | 'topology' | 'fourd' | 'optics' | 'quantum' | 'illusions'
  | 'noneuclid' | 'chaos' | 'fractals' | 'cosmos' | 'waves' | 'mathart' | 'lounge';

export interface NumberParam {
  type: 'number'; label: L10n; min: number; max: number; default: number;
  step?: number; unit?: string | L10n; log?: boolean; digits?: number;
}
export interface BoolParam { type: 'bool'; label: L10n; default: boolean }
export interface EnumParam { type: 'enum'; label: L10n; default: string; options: { value: string; label: L10n }[] }
export interface ActionParam { type: 'action'; label: L10n; color?: number }
export type ParamDef = NumberParam | BoolParam | EnumParam | ActionParam;
export type ParamSchema = Record<string, ParamDef>;
export type ParamValue = number | boolean | string;

export interface ScienceCard {
  /** One or two plain-language sentences. */
  summary: L10n;
  /** What the visitor can change. */
  change: L10n;
  /** What to watch for. */
  observe: L10n;
  /** Optional mathematical model (plain unicode maths). */
  math?: L10n;
  /** Limits of the simulation used. */
  limits: L10n;
}

export interface ExperimentDef {
  id: string;
  wing: WingId;
  title: L10n;
  category: Category;
  card: ScienceCard;
  params: ParamSchema;
  /** Approximate size in metres: width (x), depth (z), height (y). */
  size: { w: number; d: number; h: number };
  /** Where the control console stands, in exhibit-local space. `false` = no console. */
  console?: { x: number; z: number; rot?: number; y?: number } | false;
  /** Strength of the gallery spotlight aimed at the exhibit (1 = normal, 0 = exhibit wants darkness). */
  spot?: number;
  /** Best viewing point in exhibit-local space; defaults to the front centre. `look` is the height to look at. */
  view?: { x: number; z: number; y?: number; look?: number };
  /** Hidden from the map (furniture, decoration). */
  hidden?: boolean;
  /** Default `true`: show transport controls (pause, step, speed). */
  transport?: boolean;
  /** Ambient machine sound. */
  sound?: { kind: 'hum' | 'tick' | 'water' | 'spark' | 'motor' | 'crystal' | 'air' | 'deep'; gain?: number; pitch?: number };
}

/** 0 = compatibility ... 5 = cinematic */
export type QualityLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type QualityName = 'compatibility' | 'performance' | 'balanced' | 'high' | 'ultra' | 'cinematic';

/** Simulation activity tier assigned by the scheduler. */
export type Tier = 'active' | 'near' | 'far' | 'sleep';

export interface FrameInfo {
  /** Scheduler tier of this exhibit. */
  tier: Tier;
  /** Activity level: 0 in use, 1 nearby, 2 distant, 3 standing still, 4 out of sight. */
  level?: number;
  /** Distance from the visitor in metres. */
  distance: number;
  /** Real (unscaled) seconds since the previous update of this exhibit. */
  realDt: number;
  /** Frame counter. */
  frame: number;
}
