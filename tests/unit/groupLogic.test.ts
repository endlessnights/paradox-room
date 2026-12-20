import { describe, expect, it } from 'vitest';
import { applyState, capture, clock, fromWire, isDefault, mergeChat, safeSpot, toWire, Track, worthSending, type Probe, type V3 } from '../../src/group/logic';
import { inviteLink, inviteRoom, serverUrl } from '../../src/group/net';
import { ParamStore } from '../../src/core/params';
import { L } from '../../src/core/i18n';
import type { ChatLine } from '../../shared/protocol';

/** A floor at y = 0 with one wall along x = 2 and an exhibit box around (0, 0, -2). */
const room: Probe = {
  ray: (o, d, max) => { let best: number | null = null; if (d[1] < -0.5) best = o[1]; if (d[0] > 0) { const t = (2 - o[0]) / d[0]; if (t >= 0 && t <= max) best = Math.min(best ?? Infinity, t); } return best !== null && best <= max ? best : null; },
  free: (p) => !(Math.abs(p[0]) < 0.8 && Math.abs(p[2] + 2) < 0.8) && Math.abs(p[0]) < 10 && Math.abs(p[2]) < 10,
};

describe('group: a spot next to the leader', () => {
  it('never inside the leader, not through the wall, not on the exhibit, facing the leader', () => {
    for (const yaw of [0, 1, 2, -1.5, Math.PI]) for (const lead of [[0, 0, 0], [1.2, 0, 0.5], [-3, 0, 4]] as V3[]) {
      const s = safeSpot(lead, yaw, room), d = Math.hypot(s.p[0] - lead[0], s.p[2] - lead[2]);
      expect(d).toBeGreaterThan(1); expect(s.p[0]).toBeLessThan(2); expect(room.free(s.p)).toBe(true); expect(Math.abs(s.p[1] - 0.04)).toBeLessThan(1e-9);
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw); expect(fx * (lead[0] - s.p[0]) + fz * (lead[2] - s.p[2])).toBeCloseTo(d, 6);
    }
  });
  it('falls back to the leader’s own spot only when nothing around is free', () => { const s = safeSpot([0, 0, 0], 0, { ray: () => 0.1, free: () => false }); expect(s.p).toEqual([0, 0.04, 0]); });
});

describe('group: the leader’s motion', () => {
  it('poses on the wire are centimetres and hundredths of a radian', () => { const w = toWire([1.234, 0.05, -7.891], 7); expect(w).toEqual({ p: [123, 5, -789], y: Math.round((7 - 2 * Math.PI) * 100) }); expect(fromWire(w).p).toEqual([1.23, 0.05, -7.89]); });
  it('only real moves are sent, at most five a second, and a keep-alive', () => {
    expect(worthSending(null, [0, 0, 0], 0, 0)).toBe(true); const last = { p: [0, 0, 0] as V3, yaw: 0, at: 10 };
    expect(worthSending(last, [1, 0, 0], 0, 10.1)).toBe(false); expect(worthSending(last, [0.05, 0, 0], 0.01, 11)).toBe(false); expect(worthSending(last, [0.3, 0, 0], 0, 10.25)).toBe(true); expect(worthSending(last, [0, 0, 0], 0.2, 10.3)).toBe(true); expect(worthSending(last, [0, 0, 0], 0, 13.1)).toBe(true);
  });
  it('interpolates between poses, takes the short way round, and jumps instead of gliding through walls', () => {
    const t = new Track(); t.push([0, 0, 0], 3.1, 0); t.push([1, 0, 0], -3.1, 0.2); const m = t.at(0.25, 0.15)!; expect(m.p[0]).toBeCloseTo(0.5, 6); expect(Math.abs(m.yaw)).toBeGreaterThan(3.1); expect(m.moving).toBe(true);
    t.push([30, 0, 0], 0, 0.4); expect(t.at(0.41)!.p[0]).toBe(30);
  });
});

describe('group: chat', () => {
  it('shows the same server time in each visitor’s own zone', () => {
    const ts = Date.UTC(2026, 11, 20, 13, 32); expect(clock(ts, 'UTC', 'ru')).toBe('13:32'); expect(clock(ts, 'Europe/Belgrade', 'ru')).toBe('14:32'); expect(clock(ts, 'Asia/Tokyo', 'ru')).toBe('22:32'); expect(clock(ts, 'America/New_York', 'en-GB')).toBe('08:32');
  });
  it('keeps the server’s order and drops repeats after a reconnect', () => {
    const l = (seq: number): ChatLine => ({ seq, ts: seq, by: 'a', name: 'A', role: 'guest', text: String(seq) });
    expect(mergeChat([l(1), l(2), l(3)], [l(2), l(5), l(4)]).map((x) => x.seq)).toEqual([1, 2, 3, 4, 5]); expect(mergeChat([], Array.from({ length: 300 }, (_, i) => l(i)), 200)[0].seq).toBe(100);
  });
});

describe('group: the controls of an exhibit', () => {
  const schema = { amp: { type: 'number', label: L('a', 'a'), min: 3, max: 30, default: 17 }, planet: { type: 'enum', label: L('p', 'p'), default: 'earth', options: [{ value: 'earth', label: L('e', 'e') }, { value: 'moon', label: L('m', 'm') }] }, trail: { type: 'bool', label: L('t', 't'), default: false }, go: { type: 'action', label: L('g', 'g') } } as any;
  it('only what differs from the defaults is sent; applying puts the rest back to defaults', () => {
    const x = { params: new ParamStore(schema), paused: false, speed: 1 }; expect(isDefault(capture(x))).toBe(true); x.params.set('amp', 30); x.params.set('planet', 'moon'); x.paused = true;
    const st = capture(x); expect(st).toEqual({ p: { amp: 30, planet: 'moon' }, z: true, s: 1 });
    const y = { params: new ParamStore(schema), paused: false, speed: 2 }; y.params.set('trail', true); expect(applyState(y, st)).toBe(true); expect(capture(y)).toEqual(st); expect(applyState(y, st)).toBe(false);
    applyState(y, { p: { amp: 999 }, z: false, s: 99 }); expect(y.params.num('amp')).toBe(30); expect(y.speed).toBe(4); // clamped by the schema, as any knob
  });
});

describe('group: addresses', () => {
  it('invitation links work at the root and under a sub-path, also as ?room= and #room=', () => {
    expect(inviteRoom({ pathname: '/room/Ab7kP9x2', search: '', hash: '' })).toBe('Ab7kP9x2'); expect(inviteRoom({ pathname: '/museum/room/Ab7kP9x2/', search: '', hash: '' })).toBe('Ab7kP9x2');
    expect(inviteRoom({ pathname: '/', search: '?room=Ab7kP9x2', hash: '' })).toBe('Ab7kP9x2'); expect(inviteRoom({ pathname: '/', search: '', hash: '#room=Ab7kP9x2' })).toBe('Ab7kP9x2'); expect(inviteRoom({ pathname: '/room/short', search: '', hash: '' })).toBeNull();
    expect(inviteLink('Ab7kP9x2', { origin: 'https://museum.example.com', pathname: '/' })).toBe('https://museum.example.com/room/Ab7kP9x2'); expect(inviteLink('Zz9kP9x2', { origin: 'https://x.org', pathname: '/museum/room/Ab7kP9x2' })).toBe('https://x.org/museum/room/Zz9kP9x2'); expect(inviteLink('Zz9kP9x2', { origin: 'https://x.org', pathname: '/museum/index.html' })).toBe('https://x.org/museum/room/Zz9kP9x2');
  });
  it('without a configured server the museum stays offline', () => { expect(serverUrl({ search: '', origin: 'https://a', pathname: '/' })).toBeNull(); expect(serverUrl({ search: '?server=same-origin', origin: 'https://a.org', pathname: '/' })).toBe('https://a.org'); expect(serverUrl({ search: '?server=https://g.example.org/', origin: 'https://a', pathname: '/' })).toBe('https://g.example.org'); expect(serverUrl({ search: '?server=javascript:alert(1)', origin: 'https://a', pathname: '/' })).toBeNull(); });
});
