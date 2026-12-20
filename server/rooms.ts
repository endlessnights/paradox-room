/**
 * Rooms of group sessions. The server knows who is in a room, where the leader stands, the marks, a short chat history and the
 * controls the leader set on exhibits. It never sees a 3D scene, a physics world or a visitor's movement.
 * Transport-free: a connection is anything with `send` and `close`, so tests drive it without sockets.
 */
import { cleanName, GUEST_MARK_TTL, isRoomId, LIMITS, MARK_TTLS, PROTOCOL, type ChatLine, type ClientMsg, type ErrorCode, type ExhibitState, type Mark, type MemberInfo, type Pose, type Role, type RoomSettings, type ServerMsg } from '../shared/protocol.ts';
import type { Config } from './config.ts';
import { Bucket, checkCode, hashCode, hashToken, leaderCode, memberId, newToken, roomId, Window } from './secure.ts';
import type { Stats } from './stats.ts';

export interface Conn { send(text: string): void; close(code?: number, reason?: string): void; readonly ip: string; buffered(): number }

interface Member {
  id: string; name: string; role: Role; token: string; conn: Conn | null; perm: boolean; ask: boolean; joined: number; seen: number;
  msg: Bucket; pose: Bucket; mark: Bucket; chat: Bucket; ex: Bucket;
}
export interface Room {
  id: string; title: string; created: number; code: { salt: string; hash: string }; members: Map<string, Member>; lead: Member;
  set: RoomSettings; hall: string | null; pose: Pose | null; marks: Map<string, Mark>; chat: ChatLine[]; seq: number; demo: Map<string, ExhibitState>;
  emptySince: number | null; leadAwaySince: number | null; peak: number; tries: Window; markSeq: number;
}
export type RoomStatus = 'active' | 'lead_away' | 'empty';

const finite = (v: unknown, lim: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const vec = (v: unknown, lim: number): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((x) => finite(x, lim));
const idOk = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9-]{1,48}$/.test(s);
const keyOk = (s: unknown): s is string => typeof s === 'string' && /^\$?[A-Za-z0-9_]{1,40}$/.test(s);
/** Positions are centimetres inside a building some 80 m across; anything beyond is junk. */
const SPAN = 20000;

export class Rooms {
  readonly rooms = new Map<string, Room>();
  private byConn = new Map<Conn, { room: Room; m: Member }>();
  private created = new Window(3600, 1); private ipTries: Window;
  private cfg: Config; private stats: Stats; private now: () => number;
  constructor(cfg: Config, stats: Stats, now: () => number = Date.now) { this.cfg = cfg; this.stats = stats; this.now = now; this.created = new Window(3600, cfg.roomsPerIpPerHour); this.ipTries = new Window(cfg.codeWindow, cfg.codeAttemptsPerIp); }

  // ------------------------------------------------------------------ rooms
  create(name: unknown, title: unknown, ip: string): { ok: true; room: string; code: string; token: string; id: string } | { ok: false; code: ErrorCode; retry?: number } {
    const n = cleanName(name), tl = cleanName(title, LIMITS.title); if (!n || !tl) return { ok: false, code: 'bad_name' };
    if (this.rooms.size >= this.cfg.maxRooms) return { ok: false, code: 'rooms_full' };
    if (this.created.blocked(ip, this.now())) return { ok: false, code: 'rate', retry: this.created.retryIn(ip, this.now()) };
    let id = roomId(); while (this.rooms.has(id)) id = roomId();
    const code = leaderCode(), token = newToken(), now = this.now(), lead = this.member(n, 'lead', token, now);
    const room: Room = { id, title: tl, created: now, code: hashCode(code), members: new Map([[lead.id, lead]]), lead, set: { auto: true, mode: 'demo', ttl: 30 }, hall: null, pose: null, marks: new Map(), chat: [], seq: 0, demo: new Map(), emptySince: now, leadAwaySince: now, peak: 0, tries: new Window(this.cfg.codeWindow, this.cfg.codeAttempts), markSeq: 0 };
    this.rooms.set(id, room); this.created.add(ip, now); this.stats.roomCreated(now);
    return { ok: true, room: id, code, token, id: lead.id };
  }
  /** What an invitation shows before joining. No code, no member names. */
  info(id: string): { title: string; lead: string; leadOn: boolean; count: number; max: number; full: boolean } | null {
    const r = isRoomId(id) ? this.rooms.get(id) : undefined; if (!r) return null; const c = this.online(r);
    return { title: r.title, lead: r.lead.name, leadOn: !!r.lead.conn, count: c, max: this.cfg.maxParticipants, full: r.members.size >= this.cfg.maxParticipants };
  }
  private member(name: string, role: Role, token: string, now: number): Member {
    return { id: memberId(), name, role, token: hashToken(token), conn: null, perm: role === 'lead', ask: false, joined: now, seen: now, msg: new Bucket(40, 80, now), pose: new Bucket(12, 12, now), mark: role === 'lead' ? new Bucket(3, 6, now) : new Bucket(0.5, 2, now), chat: new Bucket(0.5, 5, now), ex: new Bucket(30, 60, now) };
  }
  online(r: Room): number { let n = 0; for (const m of r.members.values()) if (m.conn) n++; return n; }
  status(r: Room): RoomStatus { return !this.online(r) ? 'empty' : r.lead.conn ? 'active' : 'lead_away'; }
  get connections(): number { return this.byConn.size; }

  // ------------------------------------------------------------------ connections
  /** The first message of every connection. Returns false when the connection should be closed. */
  hello(conn: Conn, raw: unknown): boolean {
    const m = raw as Extract<ClientMsg, { t: 'hello' }>, now = this.now();
    if (!m || m.t !== 'hello') return this.fail(conn, 'bad_msg');
    if (m.v !== PROTOCOL) return this.fail(conn, 'version');
    const room = isRoomId(m.room) ? this.rooms.get(m.room) : undefined; if (!room) return this.fail(conn, 'no_room');
    let who: Member | undefined, token: string | null = null;
    if (typeof m.token === 'string' && m.token.length <= 64) { const h = hashToken(m.token); for (const x of room.members.values()) if (x.token === h) who = x; if (who) token = m.token; }
    if (!who && typeof m.code === 'string' && m.code.trim()) {
      // restoring the leader with the code: limited per room and per address, failures only
      if (room.tries.blocked(room.id, now) || this.ipTries.blocked(conn.ip, now)) return this.fail(conn, 'locked', Math.max(room.tries.retryIn(room.id, now), this.ipTries.retryIn(conn.ip, now)));
      if (!checkCode(m.code.slice(0, 16), room.code)) { room.tries.add(room.id, now); this.ipTries.add(conn.ip, now); return this.fail(conn, 'bad_code'); }
      who = room.lead; token = newToken(); who.token = hashToken(token); const nm = cleanName(m.name); if (nm) who.name = nm;
      if (who.conn) this.drop(who.conn, 'replaced');
    }
    if (!who) {
      if (m.token && !m.name) return this.fail(conn, 'bad_token');
      const nm = cleanName(m.name); if (!nm) return this.fail(conn, 'bad_name');
      if (room.members.size >= this.cfg.maxParticipants) return this.fail(conn, 'room_full');
      token = newToken(); who = this.member(nm, 'guest', token, now); room.members.set(who.id, who); this.stats.joined(now);
    } else if (who.conn && who.conn !== conn) this.drop(who.conn, 'replaced');
    if (!token) { token = newToken(); who.token = hashToken(token); }
    who.conn = conn; who.seen = now; this.byConn.set(conn, { room, m: who }); room.emptySince = null; if (who.role === 'lead') room.leadAwaySince = null;
    const on = this.online(room); room.peak = Math.max(room.peak, on); this.stats.concurrent(this.byConn.size, now);
    this.send(conn, { t: 'welcome', me: { id: who.id, role: who.role, name: who.name, token }, room: { id: room.id, title: room.title, lead: room.lead.name, leadOn: !!room.lead.conn, max: this.cfg.maxParticipants, count: on, set: room.set }, members: who.role === 'lead' ? this.list(room) : undefined, hall: room.hall, pose: room.pose, marks: [...room.marks.values()], chat: room.chat, demo: Object.fromEntries(room.demo), perm: who.perm, ts: now });
    this.changed(room);
    return true;
  }
  /** One message from a connection that said hello. Returns false when it must be closed. */
  message(conn: Conn, text: string): boolean {
    const at = this.byConn.get(conn); if (!at) return false; const { room, m } = at, now = this.now(); m.seen = now;
    if (text.length > LIMITS.frame) return this.fail(conn, 'bad_msg');
    if (!m.msg.take(now)) { this.send(conn, { t: 'err', code: 'rate' }); return true; }
    let x: ClientMsg; try { x = JSON.parse(text); } catch { return this.fail(conn, 'bad_msg'); } if (!x || typeof x !== 'object' || typeof (x as any).t !== 'string') return this.fail(conn, 'bad_msg');
    const lead = m.role === 'lead', no = () => { this.send(conn, { t: 'err', code: 'forbidden' }); return true; };
    switch (x.t) {
      case 'ping': this.send(conn, { t: 'pong', c: finite(x.c, 1e15) ? x.c : 0, ts: now }); return true;
      case 'pose': {
        if (!lead) return no(); if (!vec(x.p, SPAN) || !finite(x.y, 1000) || !m.pose.take(now)) return true;
        room.pose = { p: x.p.map(Math.round) as [number, number, number], y: Math.round(x.y) }; const out: ServerMsg = { t: 'pose', ...room.pose, c: finite(x.c, 1e15) ? x.c : undefined }; this.guests(room, out, true); return true;
      }
      case 'loc': {
        if (!lead) return no(); if (typeof x.hall !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(x.hall) || !vec(x.p, SPAN) || !finite(x.y, 1000)) return true;
        const moved = x.hall !== room.hall; room.hall = x.hall; room.pose = { p: x.p.map(Math.round) as [number, number, number], y: Math.round(x.y) };
        if (moved && room.marks.size) { const ids = [...room.marks.keys()]; room.marks.clear(); this.all(room, { t: 'unmark', ids }); }
        this.guests(room, { t: 'loc', hall: x.hall, p: room.pose.p, y: room.pose.y, move: !!x.move && room.set.auto }); return true;
      }
      case 'mark': {
        if (!m.perm) return no(); if (!vec(x.p, SPAN) || !vec(x.n, 2)) return true; if (!m.mark.take(now)) { this.send(conn, { t: 'err', code: 'rate' }); return true; }
        const ttl = lead ? ((MARK_TTLS as readonly number[]).includes(x.ttl as number) ? (x.ttl as number) : room.set.ttl) : GUEST_MARK_TTL;
        const old = [...room.marks.values()].filter((k) => k.by === m.id).map((k) => k.id); for (const k of old) room.marks.delete(k);
        const mk: Mark = { id: `${m.id}.${++room.markSeq}`, by: m.id, name: m.name, role: m.role, p: x.p.map(Math.round) as [number, number, number], n: x.n.map((v) => Math.round(v * 100) / 100) as [number, number, number], ttl, at: now };
        room.marks.set(mk.id, mk); if (old.length) this.all(room, { t: 'unmark', ids: old }); this.all(room, { t: 'mark', m: mk }); return true;
      }
      case 'unmark': {
        const who = x.who ?? 'me'; if (who !== 'me' && !lead) return no();
        const ids = [...room.marks.values()].filter((k) => who === 'all' || (who === 'me' ? k.by === m.id : k.role === 'guest')).map((k) => k.id); for (const k of ids) room.marks.delete(k); if (ids.length) this.all(room, { t: 'unmark', ids }); return true;
      }
      case 'ask': if (lead || m.perm || m.ask) return true; m.ask = true; if (room.lead.conn) this.send(room.lead.conn, { t: 'ask', id: m.id, name: m.name }); this.changed(room); return true;
      case 'perm': {
        if (!lead) return no(); const g = room.members.get(String(x.id)); if (!g || g.role !== 'guest') return true; g.perm = !!x.on; g.ask = false;
        if (g.conn) this.send(g.conn, { t: 'perm', on: g.perm }); if (!g.perm) { const ids = [...room.marks.values()].filter((k) => k.by === g.id).map((k) => k.id); for (const k of ids) room.marks.delete(k); if (ids.length) this.all(room, { t: 'unmark', ids }); } this.changed(room); return true;
      }
      case 'kick': { if (!lead) return no(); const g = room.members.get(String(x.id)); if (!g || g.role !== 'guest') return true; this.remove(room, g, 'kicked'); this.changed(room); return true; }
      case 'end': if (!lead) return no(); this.end(room, 'ended'); return false;
      case 'leave': if (lead) { this.disconnect(conn); return false; } this.remove(room, m, null); this.changed(room); return false;
      case 'set': {
        if (!lead || !x.s || typeof x.s !== 'object') return lead ? true : no(); const s = x.s;
        if (typeof s.auto === 'boolean') room.set.auto = s.auto; if (s.mode === 'demo' || s.mode === 'explore') room.set.mode = s.mode; if ((MARK_TTLS as readonly number[]).includes(s.ttl as number)) room.set.ttl = s.ttl as number;
        this.all(room, { t: 'set', s: room.set }); return true;
      }
      case 'ex': {
        if (!lead) return no(); if (!idOk(x.id) || !this.stateOk(x.st) || !m.ex.take(now)) return true;
        const st: ExhibitState = { p: { ...x.st.p }, z: !!x.st.z, s: x.st.s }; if (!room.demo.has(x.id) && room.demo.size >= 400) return true; room.demo.set(x.id, st); this.guests(room, { t: 'ex', id: x.id, st }); return true;
      }
      case 'act': { if (!lead) return no(); if (!idOk(x.id) || !keyOk(x.k) || !m.ex.take(now)) return true; this.guests(room, { t: 'act', id: x.id, k: x.k, ts: now }); return true; }
      case 'chat': {
        if (typeof x.text !== 'string') return true; const text = x.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.chat); if (!text) return true;
        if (!m.chat.take(now)) { this.send(conn, { t: 'err', code: 'rate' }); return true; }
        const line: ChatLine = { seq: ++room.seq, ts: now, by: m.id, name: m.name, role: m.role, text }; room.chat.push(line); if (room.chat.length > this.cfg.chatHistory) room.chat.splice(0, room.chat.length - this.cfg.chatHistory); this.all(room, { t: 'chat', m: line }); return true;
      }
      case 'hello': return true;
      default: return true;
    }
  }
  private stateOk(st: unknown): st is ExhibitState {
    const s = st as ExhibitState; if (!s || typeof s !== 'object' || !s.p || typeof s.p !== 'object' || Array.isArray(s.p) || typeof s.z !== 'boolean' || !finite(s.s, 4) || s.s < 0.1) return false;
    const e = Object.entries(s.p); if (e.length > LIMITS.params) return false;
    return e.every(([k, v]) => keyOk(k) && (typeof v === 'boolean' || finite(v, 1e15) || (typeof v === 'string' && v.length <= LIMITS.value)));
  }
  /** The socket went away: the member keeps their seat for a while. */
  disconnect(conn: Conn): void {
    const at = this.byConn.get(conn); if (!at) return; this.byConn.delete(conn); const { room, m } = at; if (m.conn !== conn) return;
    m.conn = null; m.seen = this.now(); if (m.role === 'lead') room.leadAwaySince = m.seen; if (!this.online(room)) room.emptySince = m.seen; this.changed(room);
  }
  private remove(room: Room, m: Member, why: 'kicked' | null): void {
    if (m.conn) { const c = m.conn; this.byConn.delete(c); m.conn = null; if (why) this.send(c, { t: 'bye', why }); c.close(1000, why ?? 'left'); }
    room.members.delete(m.id); const ids = [...room.marks.values()].filter((k) => k.by === m.id).map((k) => k.id); for (const k of ids) room.marks.delete(k); if (ids.length) this.all(room, { t: 'unmark', ids });
    if (!this.online(room) && room.emptySince === null) room.emptySince = this.now();
  }
  private drop(conn: Conn, why: 'replaced'): void { this.byConn.delete(conn); this.send(conn, { t: 'bye', why }); conn.close(4001, why); }
  /** Ends a room: everybody is told, the slot and every piece of its state are freed, the code stops working. */
  end(room: Room, why: 'ended' | 'expired' | 'closed'): void {
    if (!this.rooms.has(room.id)) return; this.rooms.delete(room.id);
    for (const m of room.members.values()) if (m.conn) { const c = m.conn; this.byConn.delete(c); m.conn = null; this.send(c, { t: 'bye', why }); c.close(1000, why); }
    this.stats.roomEnded((this.now() - room.created) / 1000, room.peak);
    room.members.clear(); room.marks.clear(); room.chat.length = 0; room.demo.clear();
  }
  /** Timers, once a second: marks run out, seats are given up, empty rooms are removed. */
  tick(): void {
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      if (room.emptySince !== null && now - room.emptySince >= this.cfg.emptyRoomTtl * 1000) { this.end(room, 'expired'); continue; }
      if (this.cfg.leaderAbsentTtl > 0 && !room.lead.conn && room.leadAwaySince !== null && now - room.leadAwaySince >= this.cfg.leaderAbsentTtl * 1000) { this.end(room, 'expired'); continue; }
      if (this.cfg.maxRoomAge > 0 && now - room.created >= this.cfg.maxRoomAge * 1000) { this.end(room, 'expired'); continue; }
      const gone = [...room.marks.values()].filter((k) => k.ttl > 0 && now - k.at >= k.ttl * 1000).map((k) => k.id); if (gone.length) { for (const k of gone) room.marks.delete(k); this.all(room, { t: 'unmark', ids: gone }); }
      let left = false; for (const m of [...room.members.values()]) if (m.role === 'guest' && !m.conn && now - m.seen >= this.cfg.reconnectGrace * 1000) { room.members.delete(m.id); left = true; } if (left) this.changed(room);
      room.tries.sweep(now);
    }
    this.created.sweep(now); this.ipTries.sweep(now);
  }

  // ------------------------------------------------------------------ sending
  private list(r: Room): MemberInfo[] { return [...r.members.values()].map((m) => ({ id: m.id, name: m.name, role: m.role, on: !!m.conn, perm: m.perm, ask: m.ask })); }
  /** Members changed: the leader gets the list, everybody else the count. */
  private changed(r: Room): void {
    const n = this.online(r); if (r.lead.conn) this.send(r.lead.conn, { t: 'members', m: this.list(r) });
    this.guests(r, { t: 'count', n, leadOn: !!r.lead.conn, lead: r.lead.name });
  }
  private send(c: Conn, m: ServerMsg): void { try { c.send(JSON.stringify(m)); } catch { /* closed meanwhile */ } }
  private all(r: Room, m: ServerMsg): void { const s = JSON.stringify(m); for (const x of r.members.values()) if (x.conn) try { x.conn.send(s); } catch { /* closed */ } }
  /** To everybody but the leader. `lossy` messages are skipped for a connection that is falling behind. */
  private guests(r: Room, m: ServerMsg, lossy = false): void { const s = JSON.stringify(m); for (const x of r.members.values()) if (x.conn && x.role === 'guest' && !(lossy && x.conn.buffered() > 256 * 1024)) try { x.conn.send(s); } catch { /* closed */ } }
  private fail(conn: Conn, code: ErrorCode, retry?: number): false { this.send(conn, { t: 'err', code, retry }); return false; }

  // ------------------------------------------------------------------ administration
  admin() {
    const now = this.now();
    return [...this.rooms.values()].map((r) => ({ id: r.id, title: r.title, created: new Date(r.created).toISOString(), seconds: Math.round((now - r.created) / 1000), online: this.online(r), seats: r.members.size, peak: r.peak, hall: r.hall, status: this.status(r), lead: r.lead.name, leadOn: !!r.lead.conn, deletesIn: r.emptySince !== null ? Math.max(0, Math.round(this.cfg.emptyRoomTtl - (now - r.emptySince) / 1000)) : null, marks: r.marks.size, chat: r.chat.length }));
  }
  close(id: string): boolean { const r = this.rooms.get(id); if (!r) return false; this.end(r, 'closed'); return true; }
}
