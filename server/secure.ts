/** Random identifiers, tokens, leader codes and rate limits. Everything random comes from the operating system's CSPRNG. */
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { CODE_DIGITS, CODE_LETTERS, isCodeShape, normaliseCode } from '../shared/protocol.ts';

const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const roomId = (): string => Array.from({ length: 8 }, () => B62[randomInt(62)]).join('');
export const memberId = (): string => randomBytes(6).toString('base64url');
/** Session token: 256 random bits. Only its hash is kept. */
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (t: string): string => createHash('sha256').update(t).digest('base64url');

/** Four digits and two letters in random places, e.g. 47K82M. */
export function leaderCode(): string {
  const c = [0, 1, 2, 3].map(() => CODE_DIGITS[randomInt(CODE_DIGITS.length)]).concat([0, 1].map(() => CODE_LETTERS[randomInt(CODE_LETTERS.length)]));
  for (let i = c.length - 1; i > 0; i--) { const j = randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}
/** Salted scrypt of a code. The plain code is never stored or logged. */
export function hashCode(code: string): { salt: string; hash: string } { const salt = randomBytes(16).toString('base64url'); return { salt, hash: scryptSync(normaliseCode(code), salt, 32).toString('base64url') }; }
export function checkCode(input: string, stored: { salt: string; hash: string }): boolean {
  const s = normaliseCode(input); if (!isCodeShape(s)) return false; const a = scryptSync(s, stored.salt, 32), b = Buffer.from(stored.hash, 'base64url'); return a.length === b.length && timingSafeEqual(a, b);
}
export const sameSecret = (a: string, b: string): boolean => { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y) && a.length === b.length; };

/** Token bucket: `rate` per second, at most `burst` at once. */
export class Bucket {
  private tokens: number; private at: number; private rate: number; private burst: number;
  constructor(rate: number, burst: number, now = Date.now()) { this.rate = rate; this.burst = burst; this.tokens = burst; this.at = now; }
  take(now = Date.now(), n = 1): boolean { this.tokens = Math.min(this.burst, this.tokens + ((now - this.at) / 1000) * this.rate); this.at = now; if (this.tokens < n) return false; this.tokens -= n; return true; }
}
/** Counts events per key within a sliding window; forgets keys that went quiet. */
export class Window {
  private hits = new Map<string, number[]>(); private seconds: number; private max: number;
  constructor(seconds: number, max: number) { this.seconds = seconds; this.max = max; }
  blocked(key: string, now = Date.now()): boolean { return this.recent(key, now).length >= this.max; }
  add(key: string, now = Date.now()): void { const r = this.recent(key, now); r.push(now); this.hits.set(key, r); }
  retryIn(key: string, now = Date.now()): number { const r = this.recent(key, now); return r.length ? Math.max(1, Math.ceil((r[0] + this.seconds * 1000 - now) / 1000)) : 0; }
  private recent(key: string, now: number): number[] { const r = (this.hits.get(key) ?? []).filter((t) => now - t < this.seconds * 1000); if (r.length) this.hits.set(key, r); else this.hits.delete(key); return r; }
  sweep(now = Date.now()): void { for (const k of [...this.hits.keys()]) this.recent(k, now); }
  get size(): number { return this.hits.size; }
}
