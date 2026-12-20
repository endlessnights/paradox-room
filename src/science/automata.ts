/** Cellular automata: Wolfram's 256 elementary rules and the Life family in the plane. */

/** Next row of an elementary automaton on a ring. Bit `4 l + 2 c + r` of `rule` is the new cell. */
export function stepElementary(rule: number, row: Uint8Array, out: Uint8Array): void {
  const n = row.length; for (let i = 0; i < n; i++) out[i] = (rule >> ((row[i ? i - 1 : n - 1] << 2) | (row[i] << 1) | row[i + 1 < n ? i + 1 : 0])) & 1;
}
/** The same rule seen in a mirror, and with black and white swapped. */
export const mirrorRule = (r: number): number => (r & 0b10100101) | ((r & 0b00000010) << 3) | ((r & 0b00010000) >> 3) | ((r & 0b00001000) << 3) | ((r & 0b01000000) >> 3);
export const complementRule = (r: number): number => { let o = 0; for (let i = 0; i < 8; i++) if (!((r >> (7 - i)) & 1)) o |= 1 << i; return o; };

export interface LifeRule { born: number; stay: number }
/** "B3/S23" to bit masks. */
export function parseRule(s: string): LifeRule { const [b, t] = s.toUpperCase().split('/'), f = (q: string) => [...q.slice(1)].reduce((a, c) => a | (1 << +c), 0); return { born: f(b), stay: f(t) }; }
export const LIFE_RULES = { life: 'B3/S23', highlife: 'B36/S23', daynight: 'B3678/S34678', seeds: 'B2/S', maze: 'B3/S12345', replicator: 'B1357/S1357' } as const;
/** One generation on a torus w x h. Returns the population. */
export function stepLife(r: LifeRule, a: Uint8Array, out: Uint8Array, w: number, h: number): number {
  let pop = 0;
  for (let y = 0; y < h; y++) {
    const u = (y ? y - 1 : h - 1) * w, c = y * w, d = (y + 1 < h ? y + 1 : 0) * w;
    for (let x = 0; x < w; x++) { const l = x ? x - 1 : w - 1, q = x + 1 < w ? x + 1 : 0, n = a[u + l] + a[u + x] + a[u + q] + a[c + l] + a[c + q] + a[d + l] + a[d + x] + a[d + q], v = ((a[c + x] ? r.stay : r.born) >> n) & 1; out[c + x] = v; pop += v; }
  }
  return pop;
}
/** Run length encoded patterns, the common exchange format of the Life community. */
export const PATTERNS = {
  glider: 'bob$2bo$3o!', lwss: 'bo2bo$o4b$o3bo$4o!', blinker: '3o!', rpentomino: 'b2o$2ob$bo!', acorn: 'bo5b$3bo3b$2o2b3o!', diehard: '6bob$2o6b$bo3b3o!',
  pulsar: '2b3o3b3o2b2$o4bobo4bo$o4bobo4bo$o4bobo4bo$2b3o3b3o2b2$2b3o3b3o2b$o4bobo4bo$o4bobo4bo$o4bobo4bo2$2b3o3b3o!',
  gun: '24bo$22bobo$12b2o6b2o12b2o$11bo3bo4b2o12b2o$2o8bo5bo3b2o$2o8bo3bob2o4bobo$10bo5bo7bo$11bo3bo$12b2o!',
  pentadeca: '2bo4bo$2ob4ob2o$2bo4bo!', replicator: '2b3o$bo2bo$o3bo$o2bo$3o!',
} as const;
export function parseRle(s: string): { w: number; h: number; cells: [number, number][] } {
  const cells: [number, number][] = []; let x = 0, y = 0, n = 0, w = 0;
  for (const c of s) { if (c >= '0' && c <= '9') n = n * 10 + +c; else { const k = n || 1; n = 0; if (c === 'b') x += k; else if (c === 'o') { for (let i = 0; i < k; i++) cells.push([x++, y]); w = Math.max(w, x); } else if (c === '$') { y += k; x = 0; } else if (c === '!') break; } }
  return { w, h: y + 1, cells };
}
export function stamp(grid: Uint8Array, w: number, h: number, pattern: string, cx: number, cy: number): void { const p = parseRle(pattern), ox = Math.round(cx - p.w / 2), oy = Math.round(cy - p.h / 2); for (const [x, y] of p.cells) grid[((((oy + y) % h) + h) % h) * w + ((((ox + x) % w) + w) % w)] = 1; }
