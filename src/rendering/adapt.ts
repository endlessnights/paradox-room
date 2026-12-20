import { TSL } from './tsl';
/**
 * Compensation for eye adaptation. Multiply the brightness of anything that glows by
 * this, so it stays rich in colour when the pupil opens in a dark hall.
 */
export const GLOW = TSL.uniform(1);
