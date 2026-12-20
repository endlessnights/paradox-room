/** Moves in the hotel with a room for every natural number. Rooms, seats and buses are counted from 1. Pure maths. */
export type Plan = 'primes' | 'diagonal';
export const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71];
/** Room of passenger `n` of bus `m`; the old guests count as bus 0. */
export function room(plan: Plan, m: number, n: number): number { if (plan === 'primes') return (PRIMES[m] ?? Infinity) ** n; const d = m + n; return (d * (d - 1)) / 2 + m + 1; }
/** Who sleeps in room r after the buses have come; null if it stays empty. */
export function lodger(plan: Plan, r: number): { bus: number; seat: number } | null {
  if (plan === 'primes') { for (let i = 0; i < PRIMES.length; i++) if (r % PRIMES[i] === 0) { let k = 0, q = r; while (q % PRIMES[i] === 0) { q /= PRIMES[i]; k++; } return q === 1 ? { bus: i, seat: k } : null; } return null; }
  let d = Math.floor((1 + Math.sqrt(8 * r - 7)) / 2); while ((d * (d - 1)) / 2 >= r) d--; const m = r - 1 - (d * (d - 1)) / 2; return { bus: m, seat: d - m };
}
