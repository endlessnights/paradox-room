import { Emitter } from './events';
import type { NumberParam, ParamDef, ParamSchema, ParamValue } from './types';

export interface ParamEvents { change: { key: string; value: ParamValue; prev: ParamValue }; action: string }

export function clampToDef(def: ParamDef, value: ParamValue): ParamValue {
  switch (def.type) {
    case 'number': {
      let v = typeof value === 'number' && Number.isFinite(value) ? value : def.default;
      if (def.step) v = def.min + Math.round((v - def.min) / def.step) * def.step;
      v = Math.min(def.max, Math.max(def.min, v));
      return +v.toPrecision(12);
    }
    case 'bool': return !!value;
    case 'enum': return def.options.some((o) => o.value === value) ? value : def.default;
    case 'action': return 0;
  }
}

/** Maps a numeric parameter to 0..1 (log-aware) for knobs and sliders. */
export function toUnit(def: NumberParam, v: number): number {
  if (def.log) return Math.log(v / def.min) / Math.log(def.max / def.min);
  return (v - def.min) / (def.max - def.min);
}
export function fromUnit(def: NumberParam, u: number): number {
  const k = Math.min(1, Math.max(0, u));
  if (def.log) return def.min * Math.pow(def.max / def.min, k);
  return def.min + (def.max - def.min) * k;
}
export function formatNumber(def: NumberParam, v: number): string {
  const digits = def.digits ?? (def.step ? Math.max(0, Math.min(4, -Math.floor(Math.log10(def.step) + 1e-9))) : def.max - def.min > 50 ? 0 : def.max - def.min > 5 ? 1 : 2);
  return v.toFixed(digits);
}

/** Schema-driven parameter storage shared by every exhibit. */
export class ParamStore {
  readonly events = new Emitter<ParamEvents>();
  private values: Record<string, ParamValue> = {};
  constructor(readonly schema: ParamSchema) {
    for (const [k, d] of Object.entries(schema)) if (d.type !== 'action') this.values[k] = d.default;
  }
  num(key: string): number { return this.values[key] as number; }
  bool(key: string): boolean { return this.values[key] as boolean; }
  str(key: string): string { return this.values[key] as string; }
  get(key: string): ParamValue { return this.values[key]; }
  set(key: string, value: ParamValue): void {
    const def = this.schema[key];
    if (!def || def.type === 'action') return;
    const v = clampToDef(def, value);
    const prev = this.values[key];
    if (v === prev) return;
    this.values[key] = v;
    this.events.emit('change', { key, value: v, prev });
  }
  trigger(key: string): void {
    if (this.schema[key]?.type === 'action') this.events.emit('action', key);
  }
  resetAll(): void {
    for (const [k, d] of Object.entries(this.schema)) if (d.type !== 'action') this.set(k, d.default);
  }
  toJSON(): Record<string, ParamValue> {
    const out: Record<string, ParamValue> = {};
    for (const [k, d] of Object.entries(this.schema)) if (d.type !== 'action' && this.values[k] !== d.default) out[k] = this.values[k];
    return out;
  }
  fromJSON(data: Record<string, ParamValue> | undefined): void {
    if (!data || typeof data !== 'object') return;
    for (const [k, v] of Object.entries(data)) if (k in this.schema) this.set(k, v);
  }
}
