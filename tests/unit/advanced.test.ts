import { describe, expect, it } from 'vitest';
import { TUNES, TUNE, legal } from '../../src/settings/advanced';
import { PROFILES, settings } from '../../src/settings/settings';

describe('detailed graphics settings', () => {
  it('cover every number of a profile exactly once', () => {
    const keys = TUNES.flatMap((g) => g.items.map((i) => i.key)), own = Object.keys(PROFILES[0]).filter((k) => k !== 'name' && k !== 'level');
    expect(new Set(keys).size).toBe(keys.length); expect([...keys].sort()).toEqual(own.sort());
  });
  it('have a label and a hint in both languages', () => { for (const i of TUNE.values()) for (const s of [i.label, i.hint]) { expect(s.ru.length).toBeGreaterThan(1); expect(s.en.length).toBeGreaterThan(1); } });
  it('can show the values of all presets', () => {
    for (const p of PROFILES) for (const d of TUNE.values()) { const v = p[d.key]; if (d.kind === 'pick') expect(d.options.map((o) => o.v), `${p.name}.${d.key}`).toContain(v); else if (d.kind === 'range') { expect(v as number, `${p.name}.${d.key}`).toBeGreaterThanOrEqual(d.min); expect(v as number).toBeLessThanOrEqual(d.max); } }
  });
  it('refuse nonsense and pull numbers into range', () => {
    expect(legal('pixelRatio', 9)).toBe(2); expect(legal('pixelRatio', NaN)).toBeUndefined(); expect(legal('shadowSize', 3000)).toBeUndefined(); expect(legal('bloom', 1)).toBeUndefined(); expect(legal('name' as any, 'x')).toBeUndefined();
  });
  it('turn a preset into the custom profile and leave the preset alone', () => {
    settings.set('quality', 'balanced', false); const before = PROFILES[2].viewDistance; settings.tune('viewDistance', 30);
    expect(settings.get('quality')).toBe('custom'); expect(settings.get('base')).toBe('balanced'); expect(settings.profile.viewDistance).toBe(30); expect(settings.profile.portalDepth).toBe(PROFILES[2].portalDepth); expect(PROFILES[2].viewDistance).toBe(before);
    settings.set('quality', 'high', false); expect(settings.profile.viewDistance).toBe(PROFILES[3].viewDistance); settings.tune('grain', 2); expect(settings.get('base')).toBe('high'); expect(settings.profile.viewDistance).toBe(PROFILES[3].viewDistance);
  });
});
