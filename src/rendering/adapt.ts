import { TSL } from './tsl';
import { shared } from './fastpath';
/**
 * Compensation for eye adaptation. Multiply the brightness of anything that glows by
 * this, so it stays rich in colour when the pupil opens in a dark hall.
 */
export const GLOW = shared(TSL.uniform(1));
