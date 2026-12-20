import { plateModes, type PlateModes, type PlateShape } from '../science/plate';
import { serve } from './call';

export interface PlateRequest { shape: PlateShape; grid: number; count: number }
/** Modes of a free plate; takes a few hundred milliseconds, so it stays off the main thread. */
serve<PlateRequest, PlateModes>((q) => { const m = plateModes(q.shape, q.grid, q.count, 0.33, 20); return [m, [m.shape.buffer as ArrayBuffer, m.lambda.buffer as ArrayBuffer, m.inside.buffer as ArrayBuffer]]; });
