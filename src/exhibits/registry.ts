/** Every wing of the building. Wings load on demand, so one can be worked on alone with `?wing=<id>`. */
import type { WingId } from '../core/types';
import type { Placement } from './place';

type Wing = () => Promise<{ default: Placement[] }>;
export const WINGS: Partial<Record<WingId, Wing>> = {
  atrium: () => import('./atrium'),
  topology: () => import('./topology'),
  fourd: () => import('./fourd'),
  optics: () => import('./optics'),
  quantum: () => import('./quantum'),
  illusions: () => import('./illusions'),
  noneuclid: () => import('./noneuclid'),
  chaos: () => import('./chaos'),
  fractals: () => import('./fractals'),
  cosmos: () => import('./cosmos'),
  waves: () => import('./waves'),
  mathart: () => import('./mathart'),
  lounge: () => import('./lounge'),
};
export async function loadPlacements(only: string[] | null): Promise<Placement[]> {
  const list = (Object.entries(WINGS) as [string, Wing][]).filter(([id]) => !only || only.includes(id));
  return (await Promise.all(list.map(([, f]) => f()))).flatMap((m) => m.default);
}
