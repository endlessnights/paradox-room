/**
 * A group session inside the museum: who leads, where the leader is, the pointer, the chat and the demonstration on the exhibits.
 * Everything heavy stays here on the client; the server only passes small events on. Without a session nothing of this runs.
 */
import * as THREE from 'three/webgpu';
import type { App } from '../core/app';
import { Emitter } from '../core/events';
import { L } from '../core/i18n';
import type { L10n } from '../core/types';
import { Experiment } from '../experiments/experiment';
import { hallAt } from '../environment/plan';
import type { Interactable } from '../interaction/interaction';
import type { ChatLine, ClientMsg, ErrorCode, ExhibitState, Mark, MemberInfo, Pose, Role, RoomSettings, ServerMsg } from '../../shared/protocol';
import { applyState, capture, fromWire, isDefault, mergeChat, safeSpot, same, toWire, Track, worthSending, type V3 } from './logic';
import { api, forget, inviteLink, Link, pathInvites, remember, saved, showRoom, type NetState } from './net';
import { LeaderMarker, Marks } from './visuals';

export const ERRORS: Record<ErrorCode, L10n> = {
  rooms_full: L('Сейчас на сервере заняты все групповые комнаты. Попробуйте позже, а пока можно изучать музей самостоятельно.', 'All group rooms on the server are taken right now. Try again later; meanwhile you can explore on your own.'),
  room_full: L('В комнате уже нет свободных мест.', 'The room has no free places left.'),
  no_room: L('Комната не найдена: занятие уже завершено или ссылка неверна.', 'Room not found: the session has ended or the link is wrong.'),
  bad_code: L('Неверный код ведущего.', 'Wrong leader code.'), locked: L('Слишком много неверных попыток. Подождите и попробуйте снова.', 'Too many wrong attempts. Wait a little and try again.'),
  bad_token: L('Сессия устарела, войдите заново.', 'The session is out of date, please join again.'), bad_name: L('Введите имя от 1 до 32 символов.', 'Enter a name of 1 to 32 characters.'),
  bad_msg: L('Ошибка связи.', 'Connection error.'), rate: L('Слишком часто, подождите немного.', 'Too often, wait a moment.'), forbidden: L('Это может только ведущий.', 'Only the leader can do that.'),
  version: L('Версия музея устарела, обновите страницу.', 'This version of the museum is out of date, reload the page.'),
};
const BYE: Record<string, L10n> = {
  ended: L('Ведущий завершил занятие.', 'The leader has ended the session.'), expired: L('Занятие завершено: в комнате долго никого не было.', 'The session has ended: the room stayed empty too long.'),
  closed: L('Занятие завершено администратором.', 'The session was ended by the administrator.'), kicked: L('Ведущий отключил вас от занятия.', 'The leader has removed you from the session.'),
  replaced: L('Вы вошли в эту комнату с другого устройства или вкладки, здесь сессия закрыта.', 'You joined this room from another device or tab; the session here is closed.'),
};

export interface RoomView { id: string; title: string; lead: string; leadOn: boolean; max: number; count: number; set: RoomSettings }
type Events = { change: void; chat: ChatLine; ended: L10n; error: ErrorCode };

export class Group {
  readonly events = new Emitter<Events>();
  link: Link | null = null; net: NetState = 'closed';
  me: { id: string; role: Role; name: string } | null = null; room: RoomView | null = null; members: MemberInfo[] = []; perm = false; asked = false;
  chat: ChatLine[] = []; pointer = false; asks: { id: string; name: string }[] = [];
  /** Shown once to the leader right after creating the room; never stored. */
  fresh: { code: string; invite: string } | null = null;
  private marker: LeaderMarker | null = null; private marks = new Marks(); private track = new Track(); private leadHall: string | null = null;
  private lastPose: { p: V3; yaw: number; at: number } | null = null; private hall: string | null = null; private jump = 0; private time = 0;
  private dirty = new Set<Experiment>(); private sent = new Map<string, ExhibitState>(); private flushAt = 0; private applying = false; private touched = new Set<Experiment>(); private known = new Set<Experiment>(); private seeding: Experiment[] = [];
  private demo: Record<string, ExhibitState> = {}; private eye = new THREE.Vector3(); private hello: Extract<ClientMsg, { t: 'hello' }> | null = null;
  readonly base: string; private app: App;

  constructor(app: App, base: string) { this.app = app; this.base = base; app.scene.add(this.marks.group); window.addEventListener('online', () => this.link?.nudge()); }
  get active(): boolean { return !!this.link; }
  get lead(): boolean { return this.me?.role === 'lead'; }
  get guest(): boolean { return this.me?.role === 'guest'; }
  get canPoint(): boolean { return this.lead || this.perm; }
  /** A participant in a demonstration does not change the exhibits by accident. */
  get locked(): boolean { return this.guest && this.room?.set.mode === 'demo'; }
  get inviteUrl(): string { return this.room ? inviteLink(this.room.id, location, pathInvites(this.base)) : ''; }

  // ------------------------------------------------------------------ joining
  async info(room: string) { return api<{ title: string; lead: string; leadOn: boolean; count: number; max: number; full: boolean; error?: string }>(this.base, `/api/rooms/${room}`); }
  /** Creates a room; the caller shows the code once. */
  async create(name: string, title: string): Promise<ErrorCode | null> {
    const r = await api<{ room: string; code: string; token: string; error?: ErrorCode }>(this.base, '/api/rooms', { method: 'POST', body: JSON.stringify({ name, title }) });
    if (r.status !== 201 || !r.body) return (r.body?.error as ErrorCode) ?? 'bad_msg';
    remember(r.body.room, { token: r.body.token, role: 'lead', name }); this.fresh = { code: r.body.code, invite: inviteLink(r.body.room, location, pathInvites(this.base)) };
    this.connect({ t: 'hello', v: 1, room: r.body.room, token: r.body.token }); return null;
  }
  join(room: string, name: string, code?: string): void { this.connect({ t: 'hello', v: 1, room, name, code: code?.trim() || undefined }); }
  /** Back into a room this browser was in (a reload, a short drop). */
  resume(room: string): boolean { const s = saved(room); if (!s) return false; this.connect({ t: 'hello', v: 1, room, token: s.token }); return true; }
  private connect(hello: Extract<ClientMsg, { t: 'hello' }>): void {
    this.link?.close(); this.hello = hello; const link = new Link(this.base, () => this.hello!); this.link = link;
    link.events.on('state', (s) => { this.net = s; this.events.emit('change', undefined); });
    link.events.on('msg', (m) => this.receive(m));
  }
  leave(): void { if (this.room) { this.send({ t: 'leave' }); forget(this.room.id); } this.stop(); }
  end(): void { if (!this.lead || !this.room) return; this.send({ t: 'end' }); }
  private stop(): void {
    if (this.room) showRoom(null, pathInvites(this.base)); this.link?.close(); this.link = null; this.me = null; this.room = null; this.members = []; this.chat = []; this.perm = this.asked = this.pointer = false; this.asks = []; this.fresh = null; this.hello = null;
    this.marks.clear(); this.marker?.dispose(); this.marker = null; this.track = new Track(); this.lastPose = null; this.demo = {}; this.sent.clear(); this.dirty.clear(); this.touched.clear(); this.known.clear(); this.seeding = [];
    Experiment.control = null; this.events.emit('change', undefined);
  }
  send(m: ClientMsg): boolean { return !!this.link?.send(m); }

  // ------------------------------------------------------------------ messages
  private receive(m: ServerMsg): void {
    const now = this.time;
    switch (m.t) {
      case 'welcome': {
        const first = !this.me; this.me = { id: m.me.id, role: m.me.role, name: m.me.name }; this.room = { ...m.room }; this.perm = m.perm; this.members = m.members ?? []; this.demo = m.demo;
        remember(m.room.id, { token: m.me.token, role: m.me.role, name: m.me.name }); showRoom(m.room.id, pathInvites(this.base)); this.hello = { t: 'hello', v: 1, room: m.room.id, token: m.me.token };
        this.chat = mergeChat(this.chat, m.chat); this.marks.clear(); for (const k of m.marks) this.marks.add(k, now); this.asks = this.members.filter((x) => x.ask).map((x) => ({ id: x.id, name: x.name }));
        Experiment.control = (x, a) => this.control(x, a);
        if (this.lead) { this.marker?.dispose(); this.marker = null; this.lastPose = null; this.hall = null; this.sent = new Map(Object.entries(m.demo)); this.seed(); }
        else {
          this.marker ??= new LeaderMarker(m.room.lead); this.marker.rename(m.room.lead); this.app.scene.add(this.marker.group); this.leadHall = m.hall;
          if (m.pose) this.track.push(fromWire(m.pose).p, fromWire(m.pose).yaw, now);
          if (m.room.set.mode === 'demo') this.syncDemo(true);
          // a newcomer appears with the leader; after a drop only if the leader moved on to another hall
          if (m.hall && m.pose && (first || this.app.hall?.id !== m.hall)) this.goTo(m.pose, false);
        }
        this.events.emit('change', undefined); return;
      }
      case 'err': {
        this.events.emit('error', m.code);
        const fatal = ['no_room', 'bad_token', 'version', 'room_full', 'bad_code', 'locked', 'bad_name'].includes(m.code);
        if (!fatal) { this.app.hud.toast(ERRORS[m.code]); return; }
        const room = this.hello?.room, was = !!this.me; if (room && (m.code === 'no_room' || m.code === 'bad_token')) forget(room);
        this.stop(); if (was) this.events.emit('ended', ERRORS[m.code]); return;
      }
      case 'bye': { if (this.room) forget(this.room.id); this.stop(); this.events.emit('ended', BYE[m.why] ?? BYE.ended); return; }
      case 'members': this.members = m.m; this.asks = m.m.filter((x) => x.ask).map((x) => ({ id: x.id, name: x.name })); if (this.room) this.room.count = m.m.filter((x) => x.on).length; this.events.emit('change', undefined); return;
      case 'count': if (this.room) { const was = this.room.leadOn; this.room.count = m.n; this.room.leadOn = m.leadOn; this.room.lead = m.lead; this.marker?.rename(m.lead); if (was !== m.leadOn && this.guest) this.app.hud.toast(m.leadOn ? L('Ведущий снова в сети', 'The leader is back online') : L('Ведущий не в сети. Можно продолжать самостоятельно', 'The leader is offline. You can carry on by yourself')); } this.events.emit('change', undefined); return;
      case 'pose': { const w = fromWire(m); this.track.push(w.p, w.yaw, now); return; }
      case 'loc': {
        const w = fromWire(m), moved = m.hall !== this.leadHall; this.leadHall = m.hall; this.track = new Track(); this.track.push(w.p, w.yaw, now); this.marks.clear();
        if (m.move && moved && this.app.hall?.id !== m.hall) this.goTo(m, true); return;
      }
      case 'mark': this.marks.add(m.m, now); if (m.m.by !== this.me?.id && m.m.role === 'lead' && this.guest) this.app.hud.toast(L(`${m.m.name} показывает на метку`, `${m.m.name} points at a mark`), 1.6); return;
      case 'unmark': this.marks.remove(m.ids); return;
      case 'ask': if (!this.asks.some((a) => a.id === m.id)) this.asks.push({ id: m.id, name: m.name }); this.app.hud.toast(L(`${m.name} просит указку (Tab → Группа)`, `${m.name} asks for the pointer (Tab → Group)`), 4); this.events.emit('change', undefined); return;
      case 'perm': this.perm = m.on; this.asked = false; if (!m.on) this.setPointer(false); this.app.hud.toast(m.on ? L('Ведущий дал вам указку: G — включить', 'The leader gave you the pointer: G to switch it on') : L('Указка снова только у ведущего', 'The pointer is back with the leader'), 4); this.events.emit('change', undefined); return;
      case 'set': {
        if (!this.room) return; const was = this.room.set.mode; this.room.set = m.s;
        if (this.guest && was !== m.s.mode) { if (m.s.mode === 'demo') { this.syncDemo(true); this.app.hud.toast(L('Демонстрация: экспонатами управляет ведущий', 'Demonstration: the leader runs the exhibits'), 3.5); } else this.app.hud.toast(L('Самостоятельное изучение: меняйте параметры, другие этого не увидят', 'Exploring on your own: change anything, nobody else will see it'), 3.5); }
        this.events.emit('change', undefined); return;
      }
      case 'ex': this.demo[m.id] = m.st; if (this.guest && this.room?.set.mode === 'demo') this.applyOne(m.id, m.st); return;
      case 'act': if (this.guest && this.room?.set.mode === 'demo') { const x = this.exp(m.id); if (x) this.quiet(() => { if (m.k === '$reset') x.reset(); else if (m.k === '$step') x.step(); else x.params.trigger(m.k); }); } return;
      case 'chat': this.chat = mergeChat(this.chat, [m.m]); this.events.emit('chat', m.m); return;
      case 'pong': return;
    }
  }

  // ------------------------------------------------------------------ the demonstration
  private exp(id: string): Experiment | null { const e = this.app.entry(id); return e && e.state === 'ready' ? e.exp : null; }
  private quiet(f: () => void): void { this.applying = true; try { f(); } finally { this.applying = false; } }
  private applyOne(id: string, st: ExhibitState): void { const x = this.exp(id); if (x) this.quiet(() => { if (applyState(x, st)) this.app.consoles.markDirty(x); }); }
  /** Brings every exhibit to the leader's demonstration: what the leader set, and the defaults for what they did not touch but this visitor did. */
  private syncDemo(all: boolean): void {
    for (const e of this.app.entries) { if (e.state !== 'ready') continue; const st = this.demo[e.def.id]; if (st) this.applyOne(e.def.id, st); else if (all && (this.touched.has(e.exp) || !isDefault(capture(e.exp)))) this.applyOne(e.def.id, { p: {}, z: false, s: 1 }); }
    this.touched.clear();
  }
  /** Every change of a control. The leader passes it on; a participant only notes what they changed themselves. */
  private control(x: Experiment, action: string | null): void {
    if (this.applying || !this.room) return;
    if (!this.lead) { this.touched.add(x); return; }
    if (action) { this.flush(x); this.send({ t: 'act', id: x.def.id, k: action }); }
    this.dirty.add(x);
  }
  private flush(only?: Experiment): void {
    for (const x of [...this.dirty]) { if (only && x !== only) continue; this.dirty.delete(x); const st = capture(x), id = x.def.id; if (same(this.sent.get(id), st)) continue; if (this.send({ t: 'ex', id, st })) this.sent.set(id, st); else this.dirty.add(x); }
  }
  /** On (re)connecting the leader tells the room about exhibits they had set up before, a few per second. */
  private seed(): void { this.seeding = this.app.entries.filter((e) => e.state === 'ready' && !isDefault(capture(e.exp)) && !same(this.sent.get(e.def.id), capture(e.exp))).map((e) => e.exp); }

  // ------------------------------------------------------------------ moving
  /** Teleports onto a free spot next to the leader, through the usual fade. */
  goTo(pose: Pose, announce: boolean): void {
    const w = fromWire(pose), hall = hallAt(w.p[0], w.p[1] + 0.5, w.p[2])?.id ?? null, P = this.app.physics, ent = this.app.entries, v = new THREE.Vector3(), d = new THREE.Vector3();
    const s = safeSpot(w.p, w.yaw, {
      ray: (o, dir, max) => P.raycast(v.set(...o), d.set(...dir).normalize(), max),
      free: (p) => (hallAt(p[0], p[1] + 0.5, p[2])?.id ?? null) === hall && !ent.some((e) => { const hw = e.def.size.w / 2 + 0.25, hd = e.def.size.d / 2 + 0.25, c = Math.cos(-e.rot), sn = Math.sin(-e.rot), x = p[0] - e.at[0], z = p[2] - e.at[2]; return Math.abs(p[1] - e.at[1]) < 2 && Math.abs(x * c - z * sn) < hw && Math.abs(x * sn + z * c) < hd; }),
    });
    this.app.goto(new THREE.Vector3(...s.p), s.yaw); if (announce) this.app.hud.toast(L('Группа перешла вслед за ведущим', 'The group followed the leader'));
  }
  toLeader(): void { const a = this.track.at(this.time, 0); if (!a) { this.app.hud.toast(L('Ведущий ещё не в зале', 'The leader is not in the hall yet')); return; } this.goTo(toWire(a.p, a.yaw), false); }
  /** The leader went somewhere by the map: the group follows. */
  jumped(): void { this.jump = this.time + 2; }

  // ------------------------------------------------------------------ the pointer
  setPointer(on: boolean): void { this.pointer = on && this.canPoint; this.events.emit('change', undefined); }
  /** A click with the pointer on: the first surface under the cursor (or the middle of the view) gets the mark. */
  place(ray: THREE.Ray): boolean {
    if (!this.pointer || !this.room) return false; const hit = this.app.pick(ray, 40); if (!hit) { this.app.hud.toast(L('Здесь не на что указать', 'Nothing to point at here'), 1.2); return true; }
    const n = hit.normal; this.send({ t: 'mark', p: [Math.round(hit.point.x * 100), Math.round(hit.point.y * 100), Math.round(hit.point.z * 100)], n: [+n.x.toFixed(2), +n.y.toFixed(2), +n.z.toFixed(2)], ttl: this.lead ? this.room.set.ttl : undefined }); return true;
  }
  unmark(who: 'me' | 'guests' | 'all' = 'me'): void { this.send({ t: 'unmark', who }); }
  ask(): void { if (this.asked || this.perm) return; if (this.send({ t: 'ask' })) { this.asked = true; this.app.hud.toast(L('Запрос отправлен ведущему', 'The request went to the leader')); this.events.emit('change', undefined); } }
  allow(id: string, on: boolean): void { this.send({ t: 'perm', id, on }); this.asks = this.asks.filter((a) => a.id !== id); this.events.emit('change', undefined); }
  kick(id: string): void { this.send({ t: 'kick', id }); }
  settings(s: Partial<RoomSettings>): void { this.send({ t: 'set', s }); }
  say(text: string): void { const s = text.trim(); if (s) this.send({ t: 'chat', text: s.slice(0, 500) }); }

  /** Whether a press on this thing goes through. A participant in a demonstration may read the plaques but not turn the knobs. */
  gate(i: Interactable): boolean { if (!this.locked || i.cursor === 'read') return true; this.app.hud.toast(L('Идёт демонстрация: экспонатом управляет ведущий', 'A demonstration is on: the leader runs the exhibit'), 2); return false; }

  // ------------------------------------------------------------------ every frame
  update(dt: number): void {
    this.time += dt; if (!this.room || !this.me) { return; }
    const now = this.time, P = this.app.player; this.app.camera.getWorldPosition(this.eye);
    if (this.lead) {
      const p: V3 = [P.position.x, P.position.y, P.position.z], hall = this.app.hall?.id ?? null;
      if (hall && hall !== this.hall && this.net === 'online') { this.hall = hall; const w = toWire(p, P.yaw); this.send({ t: 'loc', hall, p: w.p, y: w.y, move: now < this.jump }); this.lastPose = { p, yaw: P.yaw, at: now }; this.marks.clear(); }
      else if (this.net === 'online' && worthSending(this.lastPose, p, P.yaw, now)) { const w = toWire(p, P.yaw); if (this.send({ t: 'pose', p: w.p, y: w.y })) this.lastPose = { p, yaw: P.yaw, at: now }; }
      for (const e of this.app.entries) if (e.state === 'ready' && !this.known.has(e.exp)) this.known.add(e.exp);
      if (now >= this.flushAt) { this.flushAt = now + 0.12; this.flush(); for (let i = 0; i < 4 && this.seeding.length; i++) { const x = this.seeding.shift()!; this.dirty.add(x); } }
    } else if (this.marker) {
      const a = this.track.at(now); if (a && this.leadHall) this.marker.place(a.p, a.yaw, this.eye, !this.room.leadOn); else this.marker.hide();
      if (this.room.set.mode === 'demo') for (const e of this.app.entries) if (e.state === 'ready' && !this.known.has(e.exp)) { this.known.add(e.exp); this.applyOne(e.def.id, this.demo[e.def.id] ?? { p: {}, z: false, s: 1 }); } // an exhibit built just now: the leader's state, or the defaults the leader has
    }
    this.marks.update(now, this.eye);
  }
  get markCount(): number { return this.marks.count; }
  get leaderKnown(): boolean { return this.track.known; }
  label(): string { return this.room ? `${this.room.title} · ${this.room.count}/${this.room.max}` : ''; }
}
