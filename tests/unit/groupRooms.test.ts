import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../server/config.ts';
import { Rooms, type Conn } from '../../server/rooms.ts';
import { Stats } from '../../server/stats.ts';
import { checkCode, hashCode, leaderCode } from '../../server/secure.ts';
import { isCodeShape, type ServerMsg } from '../../shared/protocol.ts';

/** A connection that keeps what it was sent. */
class Fake implements Conn {
  out: ServerMsg[] = []; closed = false; ip: string;
  constructor(ip = '10.0.0.1') { this.ip = ip; }
  send(s: string) { this.out.push(JSON.parse(s)); } close() { this.closed = true; } buffered() { return 0; }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined { return [...this.out].reverse().find((m) => m.t === t) as any; }
  all<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }>[] { return this.out.filter((m) => m.t === t) as any; }
}
const setup = (env: Record<string, string> = {}) => {
  let now = 1_700_000_000_000; const cfg = loadConfig({ STATS_ENABLED: 'true', DATA_DIR: '', ...env }), stats = new Stats(true, '', cfg.visitTimeout), rooms = new Rooms(cfg, stats, () => now);
  const lead = (title = 'Физика', ip = '1.1.1.1') => { const r = rooms.create('Alex', title, ip); if (!r.ok) throw new Error(r.code); const c = new Fake(); expect(rooms.hello(c, { t: 'hello', v: 1, room: r.room, token: r.token })).toBe(true); return { ...r, c }; };
  const guest = (room: string, name = 'Anna', ip?: string) => { const c = new Fake(ip); const ok = rooms.hello(c, { t: 'hello', v: 1, room, name }); return { c, ok, token: c.last('welcome')?.me.token ?? '' }; };
  const say = (c: Fake, m: object) => rooms.message(c, JSON.stringify(m));
  return { rooms, stats, cfg, lead, guest, say, advance: (s: number) => { now += s * 1000; rooms.tick(); }, get now() { return now; } };
};

describe('group server: limits', () => {
  it('three rooms of 48 fit, the fourth room and the 49th person are refused', () => {
    const t = setup(); const rs = [t.lead('A', '1.0.0.1'), t.lead('B', '1.0.0.2'), t.lead('C', '1.0.0.3')];
    expect(t.rooms.create('X', 'D', '1.0.0.4')).toEqual({ ok: false, code: 'rooms_full' });
    for (const r of rs) for (let i = 0; i < 47; i++) expect(t.guest(r.room, `p${i}`).ok).toBe(true);
    for (const r of rs) { const g = t.guest(r.room, 'late'); expect(g.ok).toBe(false); expect(g.c.last('err')?.code).toBe('room_full'); expect(t.rooms.online(t.rooms.rooms.get(r.room)!)).toBe(48); }
    expect(t.rooms.connections).toBe(144);
  });
  it('limits come from the environment', () => { const t = setup({ MAX_ACTIVE_ROOMS: '1', MAX_ROOM_PARTICIPANTS: '3' }); const r = t.lead(); expect(t.rooms.create('B', 'B', '2.2.2.2')).toMatchObject({ ok: false, code: 'rooms_full' }); expect(t.guest(r.room, 'a').ok).toBe(true); expect(t.guest(r.room, 'b').ok).toBe(true); expect(t.guest(r.room, 'c').ok).toBe(false); });
  it('an empty room waiting for deletion still takes its slot; deleting frees it', () => {
    const t = setup({ MAX_ACTIVE_ROOMS: '1' }); const r = t.rooms.create('A', 'T', '3.3.3.3'); expect(r.ok).toBe(true); expect(t.rooms.create('B', 'T', '3.3.3.4').ok).toBe(false);
    t.advance(299); expect(t.rooms.rooms.size).toBe(1); t.advance(2); expect(t.rooms.rooms.size).toBe(0); expect(t.rooms.create('B', 'T', '3.3.3.4').ok).toBe(true);
  });
  it('room creation per address is limited, and bad names are refused', () => { const t = setup({ ROOMS_PER_IP_PER_HOUR: '2', MAX_ACTIVE_ROOMS: '10' }); expect(t.rooms.create('A', 'T', '9.9.9.9').ok).toBe(true); expect(t.rooms.create('A', 'T', '9.9.9.9').ok).toBe(true); expect(t.rooms.create('A', 'T', '9.9.9.9')).toMatchObject({ ok: false, code: 'rate' }); expect(t.rooms.create('', 'T', '8.8.8.8')).toMatchObject({ code: 'bad_name' }); expect(t.rooms.create('x'.repeat(33), 'T', '8.8.8.8')).toMatchObject({ code: 'bad_name' }); });
});

describe('group server: leader code and tokens', () => {
  it('codes: four digits, two letters, no look-alikes, any case', () => {
    const seen = new Set<string>(); for (let i = 0; i < 3000; i++) { const c = leaderCode(); expect(isCodeShape(c)).toBe(true); expect(c).not.toMatch(/[01OI]/); expect(c.replace(/[^A-Z]/g, '')).toHaveLength(2); seen.add(c); }
    expect(seen.size).toBeGreaterThan(2990); const h = hashCode('47K82M'); expect(checkCode('47k82m', h)).toBe(true); expect(checkCode(' 47K82M ', h)).toBe(true); expect(checkCode('47K82N', h)).toBe(false); expect(h.hash).not.toContain('47K82M');
  });
  it('the invitation gives no leader rights; the code does, and pushes the old leader session out', () => {
    const t = setup(), r = t.lead(); const g = t.guest(r.room, 'Anna'); expect(g.c.last('welcome')!.me.role).toBe('guest');
    expect(t.say(g.c, { t: 'set', s: { mode: 'explore' } })).toBe(true); expect(g.c.last('err')?.code).toBe('forbidden');
    const other = new Fake('5.5.5.5'); expect(t.rooms.hello(other, { t: 'hello', v: 1, room: r.room, name: 'Alex', code: r.code.toLowerCase() })).toBe(true);
    expect(other.last('welcome')!.me.role).toBe('lead'); expect(r.c.last('bye')?.why).toBe('replaced'); expect(r.c.closed).toBe(true);
    // the old token is no longer good for anything
    const stale = new Fake(); expect(t.rooms.hello(stale, { t: 'hello', v: 1, room: r.room, token: r.token })).toBe(false); expect(stale.last('err')?.code).toBe('bad_token');
    // a reload with the new token restores the role without the code
    const reload = new Fake(); expect(t.rooms.hello(reload, { t: 'hello', v: 1, room: r.room, token: other.last('welcome')!.me.token })).toBe(true); expect(reload.last('welcome')!.me.role).toBe('lead'); expect(other.last('bye')?.why).toBe('replaced');
  });
  it('wrong codes are counted and lock out guessing', () => {
    const t = setup({ LEADER_CODE_ATTEMPTS: '10', LEADER_CODE_ATTEMPTS_PER_IP: '5' }), r = t.lead();
    for (let i = 0; i < 5; i++) { const c = new Fake('6.6.6.6'); expect(t.rooms.hello(c, { t: 'hello', v: 1, room: r.room, name: 'X', code: '22AA22' })).toBe(false); expect(c.last('err')?.code).toBe('bad_code'); }
    const c = new Fake('6.6.6.6'); expect(t.rooms.hello(c, { t: 'hello', v: 1, room: r.room, name: 'X', code: r.code })).toBe(false); expect(c.last('err')?.code).toBe('locked');
    for (let i = 0; i < 5; i++) t.rooms.hello(new Fake(`7.7.7.${i}`), { t: 'hello', v: 1, room: r.room, name: 'X', code: '33BB33' });
    const d = new Fake('8.8.8.8'); t.rooms.hello(d, { t: 'hello', v: 1, room: r.room, name: 'X', code: r.code }); expect(d.last('err')?.code).toBe('locked'); // the room itself is locked too
    t.advance(601); const e = new Fake('8.8.8.8'); expect(t.rooms.hello(e, { t: 'hello', v: 1, room: r.room, name: 'X', code: r.code })).toBe(true);
  });
  it('the code is never in public state, the member list or the info of the invitation', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room); const text = JSON.stringify([g.c.out, r.c.out, t.rooms.info(r.room), t.rooms.admin()]); expect(text).not.toContain(r.code); expect(JSON.stringify(t.rooms.info(r.room))).not.toContain(r.token);
  });
});

describe('group server: reconnecting', () => {
  it('a participant keeps seat and name across a drop, and the location', () => {
    const t = setup({ RECONNECT_GRACE_SECONDS: '120' }), r = t.lead(), g = t.guest(r.room, 'Anna'); t.say(r.c, { t: 'loc', hall: 'waves', p: [100, 0, 200], y: 50, move: true });
    t.rooms.disconnect(g.c); t.advance(30); const back = new Fake(); expect(t.rooms.hello(back, { t: 'hello', v: 1, room: r.room, token: g.token })).toBe(true);
    const w = back.last('welcome')!; expect(w.me.name).toBe('Anna'); expect(w.hall).toBe('waves'); expect(w.pose).toEqual({ p: [100, 0, 200], y: 50 }); expect(t.rooms.rooms.get(r.room)!.members.size).toBe(2);
  });
  it('a seat is given up after the grace period', () => { const t = setup({ RECONNECT_GRACE_SECONDS: '60' }), r = t.lead(), g = t.guest(r.room); t.rooms.disconnect(g.c); t.advance(61); expect(t.rooms.rooms.get(r.room)!.members.size).toBe(1); const back = new Fake(); expect(t.rooms.hello(back, { t: 'hello', v: 1, room: r.room, token: g.token })).toBe(false); });
  it('many participants dropping and coming back at once', () => {
    const t = setup(), r = t.lead(), gs = Array.from({ length: 47 }, (_, i) => t.guest(r.room, `p${i}`)); for (const g of gs) t.rooms.disconnect(g.c); t.advance(5);
    const backs = gs.map((g) => { const c = new Fake(); return t.rooms.hello(c, { t: 'hello', v: 1, room: r.room, token: g.token }); }); expect(backs.every(Boolean)).toBe(true); expect(t.rooms.online(t.rooms.rooms.get(r.room)!)).toBe(48); expect(t.rooms.rooms.get(r.room)!.members.size).toBe(48);
  });
});

describe('group server: rights, pointer, demonstration, chat', () => {
  it('only the leader moves the group, sets, demonstrates, removes and ends', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room);
    for (const m of [{ t: 'pose', p: [0, 0, 0], y: 0 }, { t: 'loc', hall: 'x', p: [0, 0, 0], y: 0, move: true }, { t: 'set', s: { auto: false } }, { t: 'ex', id: 'well', st: { p: {}, z: false, s: 1 } }, { t: 'act', id: 'well', k: '$reset' }, { t: 'kick', id: r.id }, { t: 'perm', id: g.c.last('welcome')!.me.id, on: true }, { t: 'end' }, { t: 'unmark', who: 'all' }, { t: 'mark', p: [0, 0, 0], n: [0, 1, 0] }]) {
      g.c.out = []; t.say(g.c, m); expect(g.c.last('err')?.code, m.t).toBe('forbidden');
    }
    expect(t.rooms.rooms.size).toBe(1); expect(r.c.all('pose')).toHaveLength(0);
  });
  it('pointer: the leader marks, a new mark replaces the old, lifetimes 2/30/60 s and by hand', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room);
    for (const ttl of [2, 30, 60]) { t.say(r.c, { t: 'mark', p: [1, 2, 3], n: [0, 1, 0], ttl }); const mk = g.c.last('mark')!.m; expect(mk.ttl).toBe(ttl); expect(mk.role).toBe('lead'); t.advance(ttl - 1); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(1); t.advance(1.01); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(0); expect(g.c.last('unmark')!.ids).toEqual([mk.id]); t.advance(1); }
    t.say(r.c, { t: 'mark', p: [1, 2, 3], n: [0, 1, 0], ttl: 0 }); const a = g.c.last('mark')!.m; t.advance(3600 * 0.1); expect(t.rooms.rooms.get(r.room)!.marks.has(a.id)).toBe(true);
    t.advance(1); t.say(r.c, { t: 'mark', p: [5, 5, 5], n: [0, 1, 0], ttl: 0 }); expect(g.c.last('unmark')!.ids).toEqual([a.id]); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(1);
    t.say(r.c, { t: 'unmark', who: 'me' }); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(0);
  });
  it('pointer of participants: asked, allowed, other colour/role, short life, revoked, cleared, rate limited', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room, 'Anna'), gid = g.c.last('welcome')!.me.id;
    t.say(g.c, { t: 'ask' }); expect(r.c.last('ask')).toMatchObject({ id: gid, name: 'Anna' }); expect(r.c.last('members')!.m.find((x) => x.id === gid)!.ask).toBe(true);
    t.say(r.c, { t: 'perm', id: gid, on: true }); expect(g.c.last('perm')!.on).toBe(true);
    t.say(g.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0], ttl: 0 }); const mk = r.c.last('mark')!.m; expect(mk.role).toBe('guest'); expect(mk.ttl).toBe(20); expect(mk.name).toBe('Anna');
    t.say(g.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0] }); t.say(g.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0] }); expect(g.c.last('err')?.code).toBe('rate');
    t.say(r.c, { t: 'unmark', who: 'guests' }); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(0);
    t.advance(10); t.say(g.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0] }); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(1);
    t.say(r.c, { t: 'perm', id: gid, on: false }); expect(g.c.last('perm')!.on).toBe(false); expect(t.rooms.rooms.get(r.room)!.marks.size).toBe(0); g.c.out = []; t.say(g.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0] }); expect(g.c.last('err')?.code).toBe('forbidden');
  });
  it('changing the location removes the marks; the move follows the leader’s setting', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room); t.say(r.c, { t: 'loc', hall: 'atrium', p: [0, 0, 0], y: 0, move: true }); t.say(r.c, { t: 'mark', p: [1, 1, 1], n: [0, 1, 0], ttl: 0 });
    t.say(r.c, { t: 'loc', hall: 'waves', p: [0, 0, 0], y: 0, move: true }); expect(g.c.last('unmark')!.ids).toHaveLength(1); expect(g.c.last('loc')!.move).toBe(true);
    t.say(r.c, { t: 'set', s: { auto: false } }); t.say(r.c, { t: 'loc', hall: 'optics', p: [0, 0, 0], y: 0, move: true }); expect(g.c.last('loc')!.move).toBe(false);
  });
  it('the demonstration reaches everybody and a latecomer gets the state; malformed states are dropped', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room); t.say(r.c, { t: 'ex', id: 'pendulum-wave', st: { p: { amp: 30, planet: 'moon' }, z: false, s: 1 } }); t.say(r.c, { t: 'act', id: 'pendulum-wave', k: 'release' });
    expect(g.c.last('ex')).toMatchObject({ id: 'pendulum-wave', st: { p: { amp: 30, planet: 'moon' } } }); expect(g.c.last('act')).toMatchObject({ id: 'pendulum-wave', k: 'release' });
    const late = t.guest(r.room, 'late'); expect(late.c.last('welcome')!.demo['pendulum-wave'].p.amp).toBe(30);
    for (const st of [{ p: { 'a b': 1 }, z: false, s: 1 }, { p: { a: 'x'.repeat(65) }, z: false, s: 1 }, { p: {}, z: 1, s: 1 }, { p: {}, z: false, s: 99 }, { p: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`k${i}`, 1])), z: false, s: 1 }]) { g.c.out = []; t.say(r.c, { t: 'ex', id: 'well', st }); expect(g.c.all('ex')).toHaveLength(0); }
    t.say(r.c, { t: 'ex', id: '../../etc', st: { p: {}, z: false, s: 1 } }); expect(t.rooms.rooms.get(r.room)!.demo.has('../../etc')).toBe(false);
  });
  it('chat: numbered by the server, UTC timestamps, same order for all, history for newcomers, limits', () => {
    const t = setup({ CHAT_HISTORY: '5' }), r = t.lead(), a = t.guest(r.room, 'Anna'), b = t.guest(r.room, 'Boris');
    t.say(a.c, { t: 'chat', text: 'Почему маятники снова синхронизируются?' }); t.say(r.c, { t: 'chat', text: 'Обратите внимание на их периоды.' }); t.say(b.c, { t: 'chat', text: '<img src=x onerror=alert(1)>\u0007 ok' });
    const seen = [a, b, r].map((x) => x.c.all('chat').map((m) => m.m.seq)); expect(seen[0]).toEqual([1, 2, 3]); expect(seen[1]).toEqual(seen[0]); expect(seen[2]).toEqual(seen[0]);
    const l = r.c.all('chat'); expect(l[1].m.role).toBe('lead'); expect(l[0].m.ts).toBe(t.now); expect(l[2].m.text).toBe('<img src=x onerror=alert(1)> ok');
    t.say(a.c, { t: 'chat', text: 'x'.repeat(900) }); expect(a.c.last('chat')!.m.text).toHaveLength(500);
    for (let i = 0; i < 6; i++) t.say(a.c, { t: 'chat', text: `spam ${i}` }); expect(a.c.last('err')?.code).toBe('rate');
    const late = t.guest(r.room, 'late'); const h = late.c.last('welcome')!.chat; expect(h.length).toBe(5); expect(h.map((x) => x.seq)).toEqual([...h.map((x) => x.seq)].sort((x, y) => x - y));
  });
  it('the leader removes a participant; participants leave', () => {
    const t = setup(), r = t.lead(), a = t.guest(r.room, 'A'), b = t.guest(r.room, 'B'); t.say(r.c, { t: 'kick', id: a.c.last('welcome')!.me.id }); expect(a.c.last('bye')?.why).toBe('kicked'); expect(a.c.closed).toBe(true);
    expect(t.rooms.hello(new Fake(), { t: 'hello', v: 1, room: r.room, token: a.token })).toBe(false); t.say(b.c, { t: 'leave' }); expect(t.rooms.rooms.get(r.room)!.members.size).toBe(1);
  });
});

describe('group server: life of a room', () => {
  it('the room does not depend on the leader: it lives while anybody is in, the leader can return', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room); t.rooms.disconnect(r.c); expect(g.c.last('count')!.leadOn).toBe(false); expect(t.rooms.status(t.rooms.rooms.get(r.room)!)).toBe('lead_away');
    t.advance(3600); expect(t.rooms.rooms.has(r.room)).toBe(true); t.say(g.c, { t: 'chat', text: 'still here' }); expect(g.c.last('chat')!.m.text).toBe('still here');
    const back = new Fake(); expect(t.rooms.hello(back, { t: 'hello', v: 1, room: r.room, token: r.token })).toBe(true); expect(back.last('welcome')!.me.role).toBe('lead'); expect(back.last('welcome')!.chat).toHaveLength(1); expect(g.c.last('count')!.leadOn).toBe(true);
  });
  it('the empty-room timer starts after creation and after the last one leaves, and a join resets it', () => {
    const t = setup({ EMPTY_ROOM_TTL_SECONDS: '300' }); const r = t.rooms.create('A', 'T', '4.4.4.4'); if (!r.ok) throw 0;
    t.advance(200); const g = t.guest(r.room); t.advance(200); expect(t.rooms.rooms.has(r.room)).toBe(true); t.rooms.disconnect(g.c); expect(t.rooms.status(t.rooms.rooms.get(r.room)!)).toBe('empty'); expect(t.rooms.admin()[0].deletesIn).toBe(300);
    t.advance(250); const h2 = t.guest(r.room, 'B'); t.rooms.disconnect(h2.c); t.advance(299); expect(t.rooms.rooms.has(r.room)).toBe(true); t.advance(2); expect(t.rooms.rooms.has(r.room)).toBe(false);
    // gone means gone: code and tokens no longer work, the slot is free, the session is counted
    expect(t.rooms.hello(new Fake(), { t: 'hello', v: 1, room: r.room, name: 'A', code: r.code })).toBe(false); expect(t.stats.data.group.ended).toBe(1);
  });
  it('a leader’s absence ends the room only when configured to', () => { const t = setup({ LEADER_ABSENT_TTL_SECONDS: '600' }), r = t.lead(), g = t.guest(r.room); t.rooms.disconnect(r.c); t.advance(599); expect(t.rooms.rooms.size).toBe(1); t.advance(2); expect(t.rooms.rooms.size).toBe(0); expect(g.c.last('bye')?.why).toBe('expired'); });
  it('ending by the leader or the administrator frees everything at once', () => {
    const t = setup(), r = t.lead(), g = t.guest(r.room); t.say(r.c, { t: 'end' }); expect(g.c.last('bye')?.why).toBe('ended'); expect(t.rooms.rooms.size).toBe(0); expect(t.rooms.connections).toBe(0);
    const r2 = t.lead('B', '2.0.0.1'), g2 = t.guest(r2.room); expect(t.rooms.close(r2.room)).toBe(true); expect(g2.c.last('bye')?.why).toBe('closed'); expect(t.rooms.connections).toBe(0);
  });
  it('hundreds of rooms created and ended leave nothing behind', () => {
    const t = setup({ MAX_ACTIVE_ROOMS: '3', ROOMS_PER_IP_PER_HOUR: '100000' }); for (let i = 0; i < 300; i++) { const r = t.lead(`R${i}`, `10.${i >> 8}.${i & 255}.1`); for (let k = 0; k < 3; k++) t.guest(r.room, `g${k}`); t.say(r.c, { t: 'chat', text: 'hi' }); t.say(r.c, { t: 'end' }); }
    expect(t.rooms.rooms.size).toBe(0); expect(t.rooms.connections).toBe(0); expect(t.stats.data.group.ended).toBe(300); expect(t.stats.data.group.seconds.length).toBeLessThanOrEqual(5000);
  }, 60_000);
});

describe('visit statistics', () => {
  it('counts visits and estimates their length from heartbeats, closing silent pages', () => {
    let now = 0; const s = new Stats(true, '', 150);
    s.visit('a'.repeat(20), 's', now); for (let i = 1; i <= 10; i++) s.visit('a'.repeat(20), 'b', (now = i * 60_000)); s.visit('a'.repeat(20), 'e', (now += 30_000));
    s.visit('b'.repeat(20), 's', now); s.visit('b'.repeat(20), 'b', now + 60_000); s.sweep(now + 60_000 + 151_000); // closed tab without a beacon
    s.visit('c'.repeat(20), 'b', now); // a heartbeat without a start is ignored
    const x = s.summary(now); expect(x.solo.visits).toBe(2); expect(x.solo.closed).toBe(2); expect(s.data.solo.seconds).toEqual([630, 60]); expect(x.solo.medianSeconds).toBe(345);
  });
  it('a long absence is not counted as presence', () => { const s = new Stats(true, '', 150); s.visit('d'.repeat(20), 's', 0); s.visit('d'.repeat(20), 'b', 60_000); s.visit('d'.repeat(20), 'b', 60_000 + 3600_000); s.visit('d'.repeat(20), 'e', 60_000 + 3660_000); expect(s.data.solo.seconds).toEqual([120]); });
  it('off by configuration: nothing is collected', () => { const s = new Stats(false, '', 150); s.visit('e'.repeat(20), 's'); s.roomCreated(); expect(s.data.solo.visits).toBe(0); expect(s.data.group.created).toBe(0); });
});
