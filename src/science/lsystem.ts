/** Lindenmayer's rewriting systems and a turtle that walks in space. */
export type Rules = Record<string, string>;
/** Rewrites all symbols at once `n` times; stops early (and says so) when the word would exceed `limit` symbols. */
export function rewrite(axiom: string, rules: Rules, n: number, limit = 200000): { word: string; n: number } {
  let w = axiom;
  for (let i = 0; i < n; i++) { let len = 0; for (const c of w) len += (rules[c] ?? c).length; if (len > limit) return { word: w, n: i }; let s = ''; for (const c of w) s += rules[c] ?? c; w = s; }
  return { word: w, n };
}
/** Number of occurrences of every symbol after n steps, without building the word. */
export function census(axiom: string, rules: Rules, n: number): Map<string, number> {
  let c = new Map<string, number>(); for (const s of axiom) c.set(s, (c.get(s) ?? 0) + 1);
  for (let i = 0; i < n; i++) { const m = new Map<string, number>(); for (const [s, k] of c) for (const q of rules[s] ?? s) m.set(q, (m.get(q) ?? 0) + k); c = m; }
  return c;
}

type V3 = [number, number, number];
/** A drawn line: ends, radii, number of open brackets, place in the order of drawing (0..1). */
export interface Segment { a: V3; b: V3; r0: number; r1: number; depth: number; t: number }
/** Free end of a branch and its direction. */
export interface Tip { p: V3; d: V3; depth: number }
export interface TurtleOptions {
  /** Turn in radians. */
  angle: number;
  /** Length and thickness of the first step. */
  step: number; radius: number;
  /** "!" shortens the step and thins the line by these factors. */
  ratio: number; taper: number;
  /** Random change of angles and lengths, 0..1. */
  jitter?: number; seed?: number;
  /** How strongly branches turn towards the light, 0..1. */
  tropism?: number;
  limit?: number;
}
/**
 * F G: forward with a line, f: forward without, + -: turn left and right, & ^: pitch down and up, / \: roll,
 * |: turn round, [ ]: remember and return, !: shorter and thinner. Other symbols only take part in the rewriting.
 */
export function turtle(word: string, o: TurtleOptions): { seg: Segment[]; tips: Tip[]; cut: boolean } {
  let p: V3 = [0, 0, 0], H = [0, 1, 0], S = [-1, 0, 0], U = [0, 0, 1], len = o.step, r = o.radius, depth = 0, drew = false, seed = o.seed ?? 1, cut = false;
  const limit = o.limit ?? 60000, j = o.jitter ?? 0, seg: Segment[] = [], tips: Tip[] = [], stack: { p: V3; H: number[]; S: number[]; U: number[]; len: number; r: number; depth: number; drew: boolean }[] = [];
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 - 0.5; }, A = () => o.angle * (1 + j * rnd() * 0.9);
  const turn = (a: number[], b: number[], w: number): void => { const c = Math.cos(w), s = Math.sin(w); for (let i = 0; i < 3; i++) { const x = a[i], y = b[i]; a[i] = x * c + y * s; b[i] = y * c - x * s; } };
  const towardsLight = (w: number): void => { H[1] += w; const n = Math.hypot(...H); H = H.map((v) => v / n); let d = H[0] * S[0] + H[1] * S[1] + H[2] * S[2]; S = S.map((v, i) => v - H[i] * d); d = Math.hypot(...S) || 1; S = S.map((v) => v / d); U = [S[1] * H[2] - S[2] * H[1], S[2] * H[0] - S[0] * H[2], S[0] * H[1] - S[1] * H[0]]; };
  for (const c of word) {
    if (c === 'F' || c === 'G' || c === 'f') {
      if (o.tropism && depth) towardsLight(o.tropism * 0.12); const l = len * (1 + j * rnd() * 0.5), q: V3 = [p[0] + H[0] * l, p[1] + H[1] * l, p[2] + H[2] * l];
      if (c !== 'f') { if (seg.length >= limit) { cut = true; break; } seg.push({ a: p, b: q, r0: r, r1: r, depth, t: 0 }); drew = true; } p = q;
    } else if (c === '+') turn(H, S, A()); else if (c === '-') turn(H, S, -A()); else if (c === '&') turn(H, U, -A()); else if (c === '^') turn(H, U, A()); else if (c === '/') turn(S, U, A()); else if (c === '\\') turn(S, U, -A()); else if (c === '|') turn(H, S, Math.PI);
    else if (c === '!') { len *= o.ratio; r *= o.taper; } else if (c === '[') { stack.push({ p, H: [...H], S: [...S], U: [...U], len, r, depth, drew }); depth++; drew = false; }
    else if (c === ']') { if (drew) tips.push({ p, d: [H[0], H[1], H[2]], depth }); const s = stack.pop(); if (s) { p = s.p; H = s.H; S = s.S; U = s.U; len = s.len; r = s.r; depth = s.depth; drew = false; } }
  }
  if (drew && seg.length) tips.push({ p, d: [H[0], H[1], H[2]], depth });
  for (let i = 0; i < seg.length; i++) { const s = seg[i], n = seg[i + 1]; s.t = i / Math.max(1, seg.length - 1); if (n && n.a === s.b) s.r1 = Math.min(s.r0, n.r0); } // a piece ends as thick as its successor begins
  return { seg, tips, cut };
}
/** Centre and half size of the box around the drawing. */
export function bounds(seg: Segment[]): { c: V3; h: V3 } {
  if (!seg.length) return { c: [0, 0, 0], h: [1, 1, 1] }; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of seg) for (const p of [s.a, s.b]) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  return { c: [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2) as V3, h: [0, 1, 2].map((i) => (hi[i] - lo[i]) / 2) as V3 };
}
/** Symbols a rule may use, in the order in which the drums of the desk show them. */
export const SYMBOLS = [' ', 'F', 'G', 'X', 'Y', 'f', '+', '-', '&', '^', '/', '\\', '|', '[', ']', '!'] as const;
