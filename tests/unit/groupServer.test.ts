import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { loadConfig } from '../../server/config.ts';
import { start, type Running } from '../../server/server.ts';
import type { ServerMsg } from '../../shared/protocol.ts';

let srv: Running, base = '';
const dir = mkdtempSync(join(tmpdir(), 'paradox-group-')), site = join(dir, 'site');
mkdirSync(join(site, 'assets'), { recursive: true }); writeFileSync(join(site, 'index.html'), '<!doctype html><title>museum</title>'); writeFileSync(join(site, 'assets', 'app.js'), 'console.log(1)');

/** A test visitor on a real socket. */
class Client {
  ws: WebSocket; got: ServerMsg[] = []; private waits: { f: (m: ServerMsg) => boolean; ok: (m: ServerMsg) => void }[] = []; open: Promise<void>; closed = false;
  constructor() { this.ws = new WebSocket(base.replace('http', 'ws') + '/ws'); this.open = new Promise((ok, no) => { this.ws.once('open', () => ok()); this.ws.once('error', no); }); this.ws.on('message', (d) => { const m = JSON.parse(String(d)); this.got.push(m); this.waits = this.waits.filter((w) => (w.f(m) ? (w.ok(m), false) : true)); }); this.ws.on('close', () => { this.closed = true; }); }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  wait<T extends ServerMsg['t']>(t: T, f: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 4000): Promise<Extract<ServerMsg, { t: T }>> {
    const have = this.got.find((m) => m.t === t && f(m as any)); if (have) return Promise.resolve(have as any);
    return new Promise((ok, no) => { const timer = setTimeout(() => no(new Error(`no ${t}`)), ms); this.waits.push({ f: (m) => m.t === t && f(m as any), ok: (m) => { clearTimeout(timer); ok(m as any); } }); });
  }
  async hello(m: object): Promise<ServerMsg> { await this.open; this.send({ t: 'hello', v: 1, ...m }); return Promise.race([this.wait('welcome'), this.wait('err')]); }
  close() { this.ws.terminate(); }
}
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
const create = async (name = 'Alex', title = 'Физика') => (await post('/api/rooms', { name, title })).json() as Promise<{ room: string; code: string; token: string; invite: string; error?: string }>;

beforeAll(async () => { srv = await start(loadConfig({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir, ADMIN_TOKEN: 'admin-secret', STATIC_DIR: site, ROOMS_PER_IP_PER_HOUR: '1000', PUBLIC_URL: 'https://museum.example.com' })); base = `http://127.0.0.1:${srv.port}`; });
afterAll(async () => { await srv.close(); });

describe('group server over HTTP and WebSocket', () => {
  it('creates rooms, shows invitations without secrets, refuses the fourth room', async () => {
    const a = await create(); expect(a.room).toMatch(/^[A-Za-z0-9]{8}$/); expect(a.invite).toBe(`https://museum.example.com/room/${a.room}`);
    const info = await (await fetch(`${base}/api/rooms/${a.room}`)).json(); expect(info).toMatchObject({ title: 'Физика', lead: 'Alex', count: 0, max: 48 }); expect(JSON.stringify(info)).not.toContain(a.code);
    const b = await create('B', 'B'), c = await create('C', 'C'), d = await post('/api/rooms', { name: 'D', title: 'D' }); expect(d.status).toBe(503); expect((await d.json()).error).toBe('rooms_full');
    for (const r of [a, b, c]) expect((await post(`/api/admin/rooms/${r.room}/close`, {}, { authorization: 'Bearer admin-secret' })).status).toBe(200);
    expect((await (await fetch(`${base}/api/health`)).json()).rooms).toBe(0);
  });
  it('60 people at once into a room of 48: exactly 47 get in besides the leader', async () => {
    const r = await create(), lead = new Client(); await lead.hello({ room: r.room, token: r.token });
    const crowd = Array.from({ length: 60 }, () => new Client()), res = await Promise.all(crowd.map((c, i) => c.hello({ room: r.room, name: `p${i}` })));
    expect(res.filter((m) => m.t === 'welcome')).toHaveLength(47); expect(res.filter((m) => m.t === 'err' && m.code === 'room_full')).toHaveLength(13);
    await lead.wait('members', (m) => m.m.filter((x) => x.on).length === 48);
    for (const c of crowd) c.close(); lead.send({ t: 'end' }); await lead.wait('bye');
  });
  it('the network drops: a participant comes back with the same seat, the leader with the role', async () => {
    const r = await create(), lead = new Client(); await lead.hello({ room: r.room, token: r.token }); lead.send({ t: 'loc', hall: 'waves', p: [120, 0, -340], y: 10, move: true });
    const g = new Client(), w = (await g.hello({ room: r.room, name: 'Anna' })) as Extract<ServerMsg, { t: 'welcome' }>; g.close(); lead.close();
    await new Promise((ok) => setTimeout(ok, 100));
    const g2 = new Client(), w2 = (await g2.hello({ room: r.room, token: w.me.token })) as Extract<ServerMsg, { t: 'welcome' }>; expect(w2.me.id).toBe(w.me.id); expect(w2.hall).toBe('waves'); expect(w2.room.leadOn).toBe(false);
    const l2 = new Client(), wl = (await l2.hello({ room: r.room, token: r.token })) as Extract<ServerMsg, { t: 'welcome' }>; expect(wl.me.role).toBe('lead'); await g2.wait('count', (m) => m.leadOn);
    const t0 = Date.now(); l2.send({ t: 'pose', p: [1, 2, 3], y: 4 }); const p = await g2.wait('pose'); expect(p.p).toEqual([1, 2, 3]); expect(Date.now() - t0).toBeLessThan(500);
    l2.send({ t: 'end' }); await g2.wait('bye'); g2.close(); l2.close();
  });
  it('a participant cannot become leader by the invitation, by a forged token or by guessing', async () => {
    const r = await create(), g = new Client(); expect((await g.hello({ room: r.room, token: 'x'.repeat(43) })).t).toBe('err');
    const h = new Client(); const e = await h.hello({ room: r.room, name: 'Eve', code: '23AB45' }); expect(e).toMatchObject({ t: 'err', code: 'bad_code' });
    const ok = new Client(); const w = (await ok.hello({ room: r.room, name: 'Alex', code: r.code })) as Extract<ServerMsg, { t: 'welcome' }>; expect(w.me.role).toBe('lead'); ok.send({ t: 'end' }); await ok.wait('bye'); ok.close();
  });
  it('administration needs its token and limits guessing; statistics and the forced end work', async () => {
    expect((await fetch(`${base}/api/admin/stats`)).status).toBe(401); expect((await fetch(`${base}/api/admin/rooms`, { headers: { authorization: 'Bearer nope' } })).status).toBe(401);
    const s = await (await fetch(`${base}/api/admin/stats`, { headers: { authorization: 'Bearer admin-secret' } })).json(); expect(s.group.created).toBeGreaterThan(0); expect(s.group.ended).toBeGreaterThan(0);
    const r = await create(), g = new Client(); await g.hello({ room: r.room, name: 'A' }); const list = await (await fetch(`${base}/api/admin/rooms`, { headers: { authorization: 'Bearer admin-secret' } })).json(); expect(list[0]).toMatchObject({ id: r.room, online: 1, status: 'lead_away' });
    await post(`/api/admin/rooms/${r.room}/close`, {}, { authorization: 'Bearer admin-secret' }); expect((await g.wait('bye')).why).toBe('closed');
    const page = await (await fetch(`${base}/admin`)).text(); expect(page).toContain('ADMIN_TOKEN'); expect(page).not.toContain('admin-secret');
  });
  it('anonymous visits by beacon', async () => { const id = 'v'.repeat(24); for (const e of ['s', 'b', 'e']) expect((await fetch(`${base}/api/visit`, { method: 'POST', body: JSON.stringify({ id, e }), headers: { 'content-type': 'text/plain' } })).status).toBe(204); expect(srv.stats.data.solo.visits).toBeGreaterThan(0); });
  it('serves the museum and the invitation path, assets under /room/<id>/ included, nothing outside', async () => {
    expect(await (await fetch(`${base}/room/Ab7kP9x2`)).text()).toContain('museum'); expect(await (await fetch(`${base}/room/Ab7kP9x2/assets/app.js`)).text()).toBe('console.log(1)');
    const r = await fetch(`${base}/..%2f..%2fetc%2fpasswd`); expect(await r.text()).not.toContain('root:');
  });
});
