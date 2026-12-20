import { describe, expect, it } from 'vitest';
import { blocks, freeSpans, wallCuts, wallSpecs } from '../../src/environment/furnishing';
import { hallsInSight, HALLS } from '../../src/environment/plan';
const ex = (x: number, z: number, w = 1, d = 1, rot = 0, y = 0) => ({ def: { size: { w, d, h: 2 }, console: false, view: { x: 0, z: 1.5 } } as never, at: [x, y, z] as [number, number, number], rot });
describe('furnishing', () => {
  it('cuts a wall into free stretches', () => { expect(freeSpans(0, 10, [[2, 3], [2.5, 5], [9, 12]])).toEqual([[0, 2], [5, 9]]); expect(freeSpans(0, 1, [[-1, 2]])).toEqual([]); });
  it('keeps exhibits by the wall free and ignores those in the middle or on the other floor', () => {
    const w = wallSpecs().find((q) => q.hall === 'quantum' && q.axis === 'x' && q.normal === 1)!, near = blocks([ex(-25, -23)]), far = blocks([ex(-25, -16)]), up = blocks([ex(-25, -23, 1, 1, 0, 6)]);
    expect(wallCuts(w, near, 0.75, 0.3).length).toBe(1); expect(wallCuts(w, far, 0.75, 0.3)).toEqual([]); expect(wallCuts(w, up, 0.75, 0.3)).toEqual([]);
  });
  it('turned exhibits take their rotated footprint', () => { const b = blocks([ex(0, 0, 4, 1, Math.PI / 2)])[0]; expect(b.x1 - b.x0).toBeCloseTo(1, 5); expect(b.z1 - b.z0).toBeCloseTo(4, 5); });
  it('every side hall has four walls, large galleries are open to the atrium', () => { const n = (h: string) => wallSpecs().filter((w) => w.hall === h).length; expect(n('topology')).toBe(4); expect(n('fourd')).toBe(4); expect(n('mathart')).toBe(3); });
  it('halls see each other symmetrically', () => { const ids = HALLS.map((h) => h.id as string); for (const a of ids) for (const b of hallsInSight(a)) expect(hallsInSight(b).has(a), `${a} ${b}`).toBe(true); });
});
