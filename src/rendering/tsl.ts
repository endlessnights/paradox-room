/**
 * TSL with relaxed typing. The generated typings of `three/tsl` cannot express
 * most swizzles and loops, so shader code works with `any` nodes on purpose.
 */
import * as TSLNS from 'three/tsl';
export const TSL = TSLNS as any;
export type N = any;
