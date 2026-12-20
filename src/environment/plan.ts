/**
 * The floor plan. Pure data: the architecture, the GI bake, the probes, the
 * exhibit layout and the map all read the same numbers.
 *
 * x: west(-) to east(+), z: north(-) to south(+), y: up. Metres.
 */
import { L } from '../core/i18n';
import type { L10n, WingId } from '../core/types';

export const PLAN = {
  halfX: 36, halfZ: 24,
  /** Side strips start at |x| = innerX. */
  innerX: 14,
  /** Central volume along z: cosmos hall | atrium | south hall. */
  cosmosZ: -10, southZ: 12,
  /** Cross walls that divide each side strip into three halls. */
  crossZ: 8,
  groundCeil: 5.6, galleryY: 6, galleryCeil: 12.4, centreCeil: 16,
  domeR: 9, domeY: 16, domeH: 6, domeZ: 1,
  wall: 0.5,
} as const;

export interface HallSpec {
  id: WingId | 'southGallery';
  name: L10n;
  min: [number, number, number];
  max: [number, number, number];
  /** Where the reflection probe of the hall is captured. */
  probe: [number, number, number];
  /** Floor finish, also used for footsteps. */
  floor: 'stone' | 'wood' | 'metal' | 'carpet';
  /** Relative brightness of the artificial light. */
  lamp: number;
  lampTone: 'warm' | 'cool';
}

const { halfX: X, halfZ: Z, innerX: I, crossZ: C, groundCeil: G, galleryY: U, galleryCeil: V } = PLAN;

export const HALLS: HallSpec[] = [
  { id: 'atrium', name: L('Атриум', 'Atrium'), min: [-I, 0, PLAN.cosmosZ], max: [I, 22, PLAN.southZ], probe: [0, 4.5, 7], floor: 'stone', lamp: 1, lampTone: 'warm' },
  { id: 'lounge', name: L('Южный зал', 'South hall'), min: [-I, 0, PLAN.southZ], max: [I, 16, Z], probe: [0, 4, 18], floor: 'stone', lamp: 1, lampTone: 'warm' },
  { id: 'cosmos', name: L('Зал космоса', 'Hall of the cosmos'), min: [-I, 0, -Z], max: [I, 16, PLAN.cosmosZ], probe: [0, 4, -14], floor: 'stone', lamp: 0.35, lampTone: 'cool' },
  { id: 'optics', name: L('Оптическая лаборатория', 'Optics laboratory'), min: [-X, 0, C], max: [-I, G, Z], probe: [-25, 2.8, 16], floor: 'wood', lamp: 0.55, lampTone: 'warm' },
  { id: 'topology', name: L('Зал топологии', 'Hall of topology'), min: [-X, 0, -C], max: [-I, G, C], probe: [-25, 2.8, 0], floor: 'wood', lamp: 1, lampTone: 'warm' },
  { id: 'quantum', name: L('Квантовая лаборатория', 'Quantum laboratory'), min: [-X, 0, -Z], max: [-I, G, -C], probe: [-25, 2.8, -16], floor: 'wood', lamp: 0.55, lampTone: 'cool' },
  { id: 'illusions', name: L('Зал иллюзий', 'Hall of illusions'), min: [I, 0, C], max: [X, G, Z], probe: [25, 2.8, 16], floor: 'wood', lamp: 1, lampTone: 'warm' },
  { id: 'chaos', name: L('Зал хаоса', 'Hall of chaos'), min: [I, 0, -C], max: [X, G, C], probe: [25, 2.8, 0], floor: 'wood', lamp: 0.85, lampTone: 'warm' },
  { id: 'waves', name: L('Зал волн и полей', 'Hall of waves and fields'), min: [I, 0, -Z], max: [X, G, -C], probe: [25, 2.8, -16], floor: 'wood', lamp: 0.75, lampTone: 'cool' },
  { id: 'mathart', name: L('Галерея математического искусства', 'Gallery of mathematical art'), min: [-X, U, -C], max: [-I, V, Z], probe: [-25, 8.8, 8], floor: 'wood', lamp: 0.95, lampTone: 'warm' },
  { id: 'fourd', name: L('Галерея четвёртого измерения', 'Gallery of the fourth dimension'), min: [-X, U, -Z], max: [-I, V, -C], probe: [-25, 8.8, -16], floor: 'wood', lamp: 0.6, lampTone: 'cool' },
  { id: 'fractals', name: L('Галерея фракталов', 'Gallery of fractals'), min: [I, U, -C], max: [X, V, Z], probe: [25, 8.8, 8], floor: 'wood', lamp: 0.7, lampTone: 'warm' },
  { id: 'noneuclid', name: L('Неевклидово крыло', 'Non-Euclidean wing'), min: [I, U, -Z], max: [X, V, -C], probe: [25, 8.8, -16], floor: 'wood', lamp: 0.8, lampTone: 'cool' },
];

export function hallAt(x: number, y: number, z: number): HallSpec | null {
  for (const h of HALLS) if (x >= h.min[0] && x < h.max[0] && y >= h.min[1] - 0.6 && y < h.max[1] + 0.4 && z >= h.min[2] && z < h.max[2]) return h;
  return null;
}

const CENTRE = ['atrium', 'lounge', 'cosmos'], SIDE = [['optics', 'topology', 'quantum'], ['illusions', 'chaos', 'waves']], GALLERY = [['mathart', 'fourd'], ['fractals', 'noneuclid']];
/** Which halls can be seen from a hall through its doorways, over its railing and across the atrium. Walls hide the rest. */
export function hallsInSight(from: string): Set<string> {
  const out = new Set<string>([from]);
  if (CENTRE.includes(from)) { for (const g of [CENTRE, ...SIDE, ...GALLERY]) for (const h of g) out.add(h); return out; }
  SIDE.forEach((row, k) => { const i = row.indexOf(from); if (i < 0) return; for (const h of [...CENTRE, ...row, ...(i === 1 ? SIDE[1 - k] : [SIDE[1 - k][i], SIDE[1 - k][1]]), GALLERY[1 - k][0]]) out.add(h); });
  GALLERY.forEach((row, k) => { const i = row.indexOf(from); if (i < 0) return; for (const h of [...CENTRE, ...row, ...(i ? [GALLERY[1 - k][0]] : GALLERY[1 - k])]) out.add(h); if (i === 0) for (const h of SIDE[1 - k]) out.add(h); });
  return out;
}
