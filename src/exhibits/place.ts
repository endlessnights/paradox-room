import type { Experiment } from '../experiments/experiment';

export interface Placement { make: () => Experiment; at: [number, number, number]; rot: number }
/** Places an exhibit: x, z in metres, `rot` in degrees (0 faces south, 90 faces east, 180 north, -90 west). */
export const place = (cls: new () => Experiment, x: number, y: number, z: number, rot = 0): Placement => ({ make: () => new cls(), at: [x, y, z], rot: (rot * Math.PI) / 180 });
