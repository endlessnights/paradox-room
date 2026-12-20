/** Where the group server is, and the one WebSocket to it with reconnection. No server configured: nothing here ever touches the network. */
import { Emitter } from '../core/events';
import { PROTOCOL, type ClientMsg, type ServerMsg } from '../../shared/protocol';

/**
 * `VITE_GROUP_SERVER` at build time: empty = client only, `same-origin` = the server that serves the page, or a URL like https://group.example.org.
 * `?server=` overrides it for testing. The public build sets the open server of the project here.
 */
export function serverUrl(loc: { search: string; origin: string; pathname: string } = location): string | null {
  const q = new URLSearchParams(loc.search).get('server'), v = (q ?? (import.meta.env.VITE_GROUP_SERVER as string | undefined) ?? '').trim();
  if (!v || v === 'off') return null; if (v === 'same-origin') return loc.origin;
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.origin + u.pathname.replace(/\/+$/, '') : null; } catch { return null; }
}
export const statsEnabled = (): boolean => (import.meta.env.VITE_STATS as string | undefined) !== 'off';

/** Room id from /room/<id>, ?room=<id> or #room=<id>. */
export function inviteRoom(loc: { pathname: string; search: string; hash: string } = location): string | null {
  const m = /\/room\/([A-Za-z0-9]{8})\/?$/.exec(loc.pathname) ?? /[?&#]room=([A-Za-z0-9]{8})\b/.exec(loc.search + loc.hash); return m ? m[1] : null;
}
/** Address of the invitation: the page itself under /room/<id>. */
export function inviteLink(room: string, loc: { origin: string; pathname: string } = location, path = true): string {
  const base = loc.pathname.replace(/\/room\/[A-Za-z0-9]{8}\/?$/, '/').replace(/[^/]*$/, ''); return path ? `${loc.origin}${base}room/${room}` : `${loc.origin}${base}?room=${room}`;
}
/** /room/<id> needs a server that answers it with the page: ours does. A museum on some other static host gets ?room=<id>, which works anywhere. */
export const pathInvites = (server: string, loc: { origin: string } = location): boolean => server === loc.origin;
/** Keeps the room in the address bar, so a reload comes back into it; and takes it out again when the session is over. */
export function showRoom(room: string | null, path: boolean): void {
  try {
    const u = new URL(location.href); u.pathname = u.pathname.replace(/\/room\/[A-Za-z0-9]{8}\/?$/, '/'); u.searchParams.delete('room');
    if (room) { if (path) u.pathname = u.pathname.replace(/[^/]*$/, '') + `room/${room}`; else u.searchParams.set('room', room); }
    if (u.href !== location.href) history.replaceState(history.state, '', u.href);
  } catch { /* sandboxed */ }
}

/** Saved credentials of a room: the leader's in localStorage (survive closing the browser), a participant's in sessionStorage (survive a reload). */
export interface Saved { token: string; role: 'lead' | 'guest'; name: string }
const key = (room: string) => `paradox-group:${room}`;
export const saved = (room: string): Saved | null => { for (const s of [localStorage, sessionStorage]) { try { const v = JSON.parse(s.getItem(key(room)) ?? 'null'); if (v?.token) return v; } catch { /* broken entry */ } } return null; };
export function remember(room: string, v: Saved): void { try { forget(room); (v.role === 'lead' ? localStorage : sessionStorage).setItem(key(room), JSON.stringify(v)); } catch { /* storage full or blocked */ } }
export function forget(room: string): void { try { localStorage.removeItem(key(room)); sessionStorage.removeItem(key(room)); } catch { /* blocked */ } }

export async function api<T>(base: string, path: string, init?: RequestInit): Promise<{ status: number; body: T | null }> {
  try { const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } }); return { status: r.status, body: await r.json().catch(() => null) }; } catch { return { status: 0, body: null }; }
}

export type NetState = 'connecting' | 'online' | 'offline' | 'closed';
/** One socket, reopened with growing pauses after a drop, until `close`. Messages sent while offline are dropped: state is resent on welcome. */
export class Link {
  readonly events = new Emitter<{ msg: ServerMsg; state: NetState }>();
  state: NetState = 'connecting'; rtt = 0;
  private ws: WebSocket | null = null; private tries = 0; private timer = 0; private pinger = 0; private closed = false;
  private url: string; private hello: () => Extract<ClientMsg, { t: 'hello' }>;
  constructor(base: string, hello: () => Extract<ClientMsg, { t: 'hello' }>) { this.url = base.replace(/^http/, 'ws') + '/ws'; this.hello = hello; this.open(); }
  private open(): void {
    if (this.closed) return; this.set('connecting'); let ws: WebSocket; try { ws = new WebSocket(this.url); } catch { this.retry(); return; } this.ws = ws;
    ws.onopen = () => { ws.send(JSON.stringify({ ...this.hello(), v: PROTOCOL })); };
    ws.onmessage = (e) => { let m: ServerMsg; try { m = JSON.parse(String(e.data)); } catch { return; } if (m.t === 'welcome') { this.tries = 0; this.set('online'); } if (m.t === 'pong') this.rtt = Date.now() - m.c; this.events.emit('msg', m); };
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; if (this.closed) { this.set('closed'); return; } this.set('offline'); this.retry(); };
    ws.onerror = () => { /* close follows */ };
    clearInterval(this.pinger); this.pinger = window.setInterval(() => this.send({ t: 'ping', c: Date.now() }), 15000);
  }
  private retry(): void { clearTimeout(this.timer); const d = Math.min(8000, 400 * 2 ** this.tries++) * (0.75 + Math.random() * 0.5); this.timer = window.setTimeout(() => this.open(), d); }
  private set(s: NetState): void { if (this.state !== s) { this.state = s; this.events.emit('state', s); } }
  send(m: ClientMsg): boolean { const ws = this.ws; if (!ws || ws.readyState !== 1 || this.state !== 'online') return false; ws.send(JSON.stringify(m)); return true; }
  /** Stops for good: no more reconnections. */
  close(): void { this.closed = true; clearTimeout(this.timer); clearInterval(this.pinger); const ws = this.ws; this.ws = null; try { ws?.close(1000); } catch { /* already */ } this.set('closed'); }
  /** Reconnect now (the browser came back online). */
  nudge(): void { if (!this.closed && this.state === 'offline') { clearTimeout(this.timer); this.tries = 0; this.open(); } }
}
