import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { detailState, surfaceArea } from '../../src/rendering/detail';
import { clampToDef, formatNumber, fromUnit, ParamStore, toUnit } from '../../src/core/params';
import { parseSave } from '../../src/core/persistence';
import { Governor } from '../../src/core/adaptive';
import { hzFor, levelFor, Scheduler, tierFor } from '../../src/scheduler/scheduler';
import { dayState, giWeights, sunDirection } from '../../src/environment/daylight';
import type { NumberParam, ParamSchema } from '../../src/core/types';

const name = { ru: 'а', en: 'a' };
const schema = { r: { type: 'number', label: name, min: 1, max: 100, default: 10, log: true }, n: { type: 'number', label: name, min: 0, max: 9, step: 3, default: 3 }, on: { type: 'bool', label: name, default: true }, k: { type: 'enum', label: name, default: 'a', options: [{ value: 'a', label: name }, { value: 'b', label: name }] }, go: { type: 'action', label: name } } as unknown as ParamSchema;

describe('parameters', () => {
  it('clamps, snaps and rejects nonsense', () => {
    expect(clampToDef(schema.n, 4)).toBe(3); expect(clampToDef(schema.n, 99)).toBe(9); expect(clampToDef(schema.n, NaN)).toBe(3); expect(clampToDef(schema.k, 'zzz')).toBe('a'); expect(clampToDef(schema.on, 1)).toBe(true);
  });
  it('maps logarithmic knobs both ways', () => {
    const d = schema.r as NumberParam; expect(toUnit(d, 10)).toBeCloseTo(0.5); for (const u of [0, 0.13, 0.5, 0.9, 1]) expect(toUnit(d, fromUnit(d, u))).toBeCloseTo(u, 9); expect(fromUnit(d, 7)).toBeCloseTo(100);
  });
  it('prints as many digits as the step needs', () => { expect(formatNumber({ ...(schema.n as NumberParam), step: 0.05 }, 0.5)).toBe('0.50'); });
  it('reports changes once and stores only what differs from the default', () => {
    const p = new ParamStore(schema), seen = vi.fn(), act = vi.fn(); p.events.on('change', seen); p.events.on('action', act);
    p.set('r', 20); p.set('r', 20); p.set('k', 'b'); p.trigger('go'); p.trigger('r'); p.set('missing', 1); expect(seen).toHaveBeenCalledTimes(2); expect(act).toHaveBeenCalledTimes(1);
    const json = p.toJSON(); expect(json).toEqual({ r: 20, k: 'b' });
    const q = new ParamStore(schema); q.fromJSON(JSON.parse(JSON.stringify(json))); expect(q.toJSON()).toEqual(json); q.fromJSON({ r: 1e9, evil: 3 } as any); expect(q.num('r')).toBe(100); q.resetAll(); expect(q.toJSON()).toEqual({});
  });
});

describe('saved state', () => {
  it('reads what was written', () => { const s = { v: 1, player: { p: [1, 2, 3], yaw: 0.1, pitch: 0 }, exps: { moebius: { p: { a: 1 } } }, seen: true }; expect(parseSave(JSON.stringify(s))).toEqual(s); });
  it('falls back on damaged or foreign data', () => {
    for (const bad of [null, '', '{', '[]', '{"v":2,"exps":{}}', '{"v":1,"exps":null}']) expect(parseSave(bad)).toEqual({ v: 1, exps: {} });
    expect(parseSave('{"v":1,"exps":{},"player":{"p":[1,null,3],"yaw":0,"pitch":0}}').player).toBeUndefined();
  });
});

describe('quality governor', () => {
  const L = { target: 60, min: 0.6, max: 1 }, run = (g: Governor, s: number, frame: (g: Governor) => number, work: number | ((g: Governor) => number)) => { let n = 0; for (let t = 0; t < s;) { const f = frame(g); if (g.update(f, typeof work === 'number' ? work : work(g), f / 1000, L)) n++; t += f / 1000; } return n; };
  it('gives up pixels when the graphics card is the bottleneck, step by step', () => { const g = new Governor(); run(g, 9, () => 30, 8); expect(g.relief).toBe(0); expect(g.scale).toBeLessThan(1); expect(g.scale).toBeGreaterThan(0.7); run(g, 60, () => 30, 8); expect(g.scale).toBeCloseTo(0.6); });
  it('gives up distant work, not pixels, when the processor is', () => { const g = new Governor(); run(g, 9, () => 30, 28); expect(g.scale).toBe(1); expect(g.relief).toBeGreaterThan(0); });
  it('settles instead of swinging', () => { const g = new Governor(), load = (q: Governor) => Math.max(16.7, 24 * q.scale * q.scale); run(g, 60, load, 6); const n = run(g, 600, load, 6); expect(n).toBeLessThan(14); });
  it('does not react to single spikes or to a hidden tab', () => { const g = new Governor(); let i = 0; expect(run(g, 60, () => (i++ % 60 === 0 ? 120 : 16.7), 6)).toBe(0); for (let k = 0; k < 100; k++) g.update(900, 5, 0.1, L); expect(g.scale).toBe(1); });
  it('gives everything back when the load is gone', () => { const g = new Governor(); run(g, 40, () => 30, 28); run(g, 400, () => 16.7, 5); expect(g.scale).toBe(1); expect(g.relief).toBe(0); });
});

const fake = (id: string, x: number, o: any = {}) => { const root = new THREE.Group(); root.position.set(x, 0, 0); return { id, root, ready: true, wake: () => {}, annex: [], console: null, def: { size: { w: 2, d: 2, h: 2 } }, update: vi.fn(), ...o } as any; };
const view = (x = 0, z = 6) => { const c = new THREE.PerspectiveCamera(60, 1.6, 0.05, 500); c.position.set(x, 1.6, z); c.lookAt(x, 1, 0); c.updateMatrixWorld(); return c; };
const open = { raycast: () => null } as any;

describe('simulation scheduler', () => {
  it('lowers the rate with distance and loses no simulated time', () => {
    const s = new Scheduler(open), near = fake('near', 0), far = fake('far', 4), c = view(0, 6); far.root.position.z = -24; s.add(near); s.add(far);
    for (let i = 0; i < 80; i++) s.update(c, 1 / 60);
    const sum = (f: any) => f.update.mock.calls.reduce((a: number, b: any) => a + b[1].realDt, 0);
    expect(near.update.mock.calls.length).toBe(80); expect(far.update.mock.calls.length).toBeLessThan(25); expect(sum(far)).toBeGreaterThan(80 / 60 - 0.2);
  });
  it('puts exhibits behind a wall to sleep, and wakes them through a portal', () => {
    const s = new Scheduler({ raycast: () => 0.5 } as any), e = fake('e', 0), c = view(0, 12); s.add(e); for (let i = 0; i < 80; i++) s.update(c, 1 / 60);
    const n = e.update.mock.calls.length; expect(s.entries[0].tier).toBe('sleep'); expect(e.root.visible).toBe(false); s.update(c, 1 / 60); expect(e.update.mock.calls.length).toBe(n);
    e.annex = [new THREE.Box3(new THREE.Vector3(90, -60, 90), new THREE.Vector3(95, -50, 95))]; s.viewpoints.push(new THREE.Vector3(92, -55, 92)); s.update(c, 1 / 60); expect(s.entries[0].tier).not.toBe('sleep');
  });
  it('a crashing exhibit is stopped and the others go on', () => {
    const s = new Scheduler(open), bad = fake('bad', 0, { update: () => { throw new Error('x'); } }), ok = fake('ok', 1), mute = vi.spyOn(console, 'error').mockImplementation(() => {}); s.add(bad); s.add(ok); s.update(view(), 0.016); s.update(view(), 0.016); mute.mockRestore();
    expect(bad.ready).toBe(false); expect(ok.update).toHaveBeenCalledTimes(2);
  });
  it('stands still when time is frozen', () => { const s = new Scheduler(open), e = fake('e', 0); s.add(e); s.freeze = true; s.update(view(), 0.016); expect(e.update).not.toHaveBeenCalled(); });
  it('tiers have hysteresis', () => { expect(tierFor(7, true, 'active')).toBe('active'); expect(tierFor(7, true, 'near')).toBe('near'); expect(tierFor(1, false, 'active')).toBe('sleep'); expect(hzFor(4, 1)).toBe(Infinity); });
  it('levels: one exhibit in use, hysteresis between the others, out of sight is dormant', () => {
    expect(levelFor(2, true, false, true, 1)).toBe(0); expect(levelFor(2, true, false, false, 1)).toBe(1); expect(levelFor(50, false, true, false, 4)).toBe(0);
    expect(levelFor(17, true, false, false, 1)).toBe(1); expect(levelFor(17, true, false, false, 2)).toBe(2); expect(levelFor(37, true, false, false, 2)).toBe(2); expect(levelFor(37, true, false, false, 3)).toBe(3); expect(levelFor(1, false, false, false, 0)).toBe(4);
  });
  it('the exhibit in use never waits for the budget', () => {
    const busy = () => { const t = performance.now(); while (performance.now() - t < 3); }, s = new Scheduler(open), all = [0, 3, 6, 9].map((x, i) => fake(`e${i}`, x, { update: vi.fn(busy) })), c = view(0, 3.5); for (const e of all) s.add(e); s.tune.budget = 4;
    for (let i = 0; i < 40; i++) s.update(c, 1 / 60); expect(s.entries[0].level).toBe(0); expect(all[0].update).toHaveBeenCalledTimes(40); expect(all[1].update.mock.calls.length + all[2].update.mock.calls.length).toBeLessThan(80); expect(s.stats.background).toBeLessThan(8);
  });
  it('tells a woken exhibit how long it slept', () => {
    const s = new Scheduler(open), e = fake('e', 0, { wake: vi.fn() }), c = view(0, 5), away = view(0, 5); away.lookAt(0, 1.6, 50); away.updateMatrixWorld(); s.tune.prime = false; s.add(e); s.update(c, 1 / 60);
    for (let i = 0; i < 600; i++) s.update(away, 1 / 60); s.update(c, 1 / 60); expect(e.wake).toHaveBeenCalledTimes(1); expect(e.wake.mock.calls[0][0]).toBeGreaterThan(8.5);
  });
});

describe('daylight', () => {
  it('the sun rises in the east, stands in the south and sets in the west', () => {
    const noon = sunDirection(12.6); expect(noon.z).toBeGreaterThan(0.4); expect(noon.y).toBeCloseTo(Math.sin(((90 - 46.5 + 14) * Math.PI) / 180), 5); expect(Math.sign(sunDirection(8).x)).toBe(-Math.sign(sunDirection(17).x)); expect(sunDirection(0.6).y).toBeLessThan(0);
  });
  it('blends the baked volumes so that their weights add up', () => { for (const h of [7.5, 11, 14.2, 17.9]) { const d = dayState(h, 'auto'), w = giWeights(d); let s = 0; for (let i = 0; i < 5; i++) s += (w as any)[`sun${i}`]?.r ?? 0; expect(s).toBeCloseTo(d.sunColor.r * d.sunI * 2.1, 5); } });
  it('lamp modes', () => { expect(dayState(12, 'off').lampW).toBe(0); expect(dayState(23, 'auto').lampW).toBeCloseTo(1); expect(dayState(23, 'auto').night).toBe(1); });
});

describe('level of detail by visible size', () => {
  const px = 0.0019;
  it('keeps what can be seen and drops what cannot', () => { expect(detailState(1, 3, 10, px)).toBe(2); expect(detailState(0.01, 0.001, 30, px)).toBe(0); expect(detailState(1.5, 0.02, 35, px)).toBe(0); expect(detailState(0.1, 0.12, 14, px)).toBe(1); });
  it('never drops anything close by', () => { expect(detailState(0.01, 0.0012, 1, px)).toBeGreaterThan(0); });
  it('measures the surface of a mesh', () => { expect(surfaceArea(new THREE.SphereGeometry(1, 64, 48))).toBeCloseTo(4 * Math.PI, 0); expect(surfaceArea(new THREE.BoxGeometry(1, 2, 3))).toBeCloseTo(22, 6); });
});
