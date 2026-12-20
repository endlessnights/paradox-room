// Load test of the group server: node tools/group-load.mjs [--rooms=3] [--people=48] [--seconds=60] [--json=out.json]
// Starts its own server (with --expose-gc), fills the rooms with virtual participants over real sockets and plays a lesson:
// the leader walks (5 poses a second), changes location, points, turns knobs; participants chat. It measures what the server
// process uses, the traffic, the delivery delay of events, a mass reconnection and memory after many rooms come and go.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import WebSocket from 'ws';

const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const ROOMS = +(opt.rooms ?? 3), PEOPLE = +(opt.people ?? 48), SECONDS = +(opt.seconds ?? 60), PORT = 18787, BASE = `http://127.0.0.1:${PORT}`, ADMIN = 'load-test-admin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

const srv = spawn(process.execPath, ['--expose-gc', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', ADMIN_TOKEN: ADMIN, MAX_ACTIVE_ROOMS: String(ROOMS), MAX_ROOM_PARTICIPANTS: String(PEOPLE), ROOMS_PER_IP_PER_HOUR: '100000', DATA_DIR: '/tmp/paradox-load', STATS_ENABLED: 'true' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => srv.stdout.on('data', (d) => { if (String(d).includes('group server')) ok(); }));
const admin = async (path, method = 'GET') => (await fetch(BASE + path, { method, headers: { authorization: `Bearer ${ADMIN}` } })).json();
const metrics = () => admin('/api/admin/metrics');
const ps = () => { try { const [rss, cpu] = execFileSync('ps', ['-o', 'rss=,%cpu=', '-p', String(srv.pid)]).toString().trim().split(/\s+/).map(Number); return { rssMB: +(rss / 1024).toFixed(1), cpu }; } catch { return null; } };

const traffic = { up: 0, down: 0, msgsDown: 0 }; const delays = { pose: [], ex: [], chat: [] };
class Peer {
  constructor(hello) { this.hello = hello; this.token = null; this.got = 0; this.ready = this.open(); }
  open() {
    return new Promise((ok, no) => {
      const ws = (this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`)); let done = false;
      ws.on('open', () => this.send(this.token ? { t: 'hello', v: 1, room: this.hello.room, token: this.token } : { t: 'hello', v: 1, ...this.hello }));
      ws.on('message', (d) => {
        const s = String(d); traffic.down += s.length; traffic.msgsDown++; const m = JSON.parse(s);
        if (m.t === 'welcome') { this.token = m.me.token; this.id = m.me.id; if (!done) { done = true; ok(this); } }
        else if (m.t === 'err' && !done) { done = true; no(new Error(m.code)); }
        else if (m.t === 'pose' && m.c) delays.pose.push(Date.now() - m.c);
        else if (m.t === 'ex' && m.st.p.sent) delays.ex.push(Date.now() - m.st.p.sent);
        else if (m.t === 'chat' && /^t=\d+/.test(m.m.text)) delays.chat.push(Date.now() - +m.m.text.slice(2));
      });
      ws.on('error', (e) => { if (!done) { done = true; no(e); } });
    });
  }
  send(m) { if (this.ws.readyState !== 1) return; const s = JSON.stringify(m); traffic.up += s.length; this.ws.send(s); }
}

const report = { config: { rooms: ROOMS, peoplePerRoom: PEOPLE, seconds: SECONDS, node: process.version, cpus: (await import('node:os')).cpus().length } };
const m0 = await metrics(); report.idle = { heapMB: +(m0.heapUsed / 2 ** 20).toFixed(1), rssMB: +(m0.rss / 2 ** 20).toFixed(1) };

// ---------------------------------------------------------------- fill the rooms, everybody at once
const rooms = [];
let t = Date.now();
for (let r = 0; r < ROOMS; r++) {
  const c = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ name: `Lead ${r}`, title: `Room ${r}` }), headers: { 'content-type': 'application/json' } })).json();
  rooms.push({ id: c.room, code: c.code, lead: new Peer({ room: c.room, token: c.token }) });
}
const extra = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ name: 'X', title: 'X' }), headers: { 'content-type': 'application/json' } }); report.fourthRoom = extra.status;
for (const r of rooms) await r.lead.ready;
const joins = []; for (const r of rooms) { r.guests = Array.from({ length: PEOPLE - 1 }, (_, i) => new Peer({ room: r.id, name: `Guest ${i}` })); joins.push(...r.guests.map((g) => g.ready)); }
const joined = await Promise.allSettled(joins); report.connect = { people: joined.filter((x) => x.status === 'fulfilled').length + ROOMS, failed: joined.filter((x) => x.status === 'rejected').length, ms: Date.now() - t };
const over = new Peer({ room: rooms[0].id, name: 'one too many' }); report.oneTooMany = await over.ready.then(() => 'accepted', (e) => e.message);

// ---------------------------------------------------------------- a lesson
const cpu0 = await metrics(); const wall0 = Date.now(); traffic.up = traffic.down = traffic.msgsDown = 0; for (const k in delays) delays[k] = [];
const samples = []; const sampler = setInterval(async () => { const m = await metrics(); samples.push({ ...ps(), heapMB: m.heapUsed / 2 ** 20 }); }, 2000);
const timers = [];
for (const r of rooms) {
  let x = 0, step = 0; const halls = ['atrium', 'waves', 'quantum', 'lounge'];
  timers.push(setInterval(() => { x += 0.25; r.lead.send({ t: 'pose', p: [Math.round(Math.sin(x) * 500), 0, Math.round(Math.cos(x) * 500)], y: Math.round(x * 100) % 628, c: Date.now() }); }, 200));
  timers.push(setInterval(() => { step++; r.lead.send({ t: 'loc', hall: halls[step % 4], p: [0, 0, 0], y: 0, move: true }); }, 10_000));
  timers.push(setInterval(() => r.lead.send({ t: 'mark', p: [100, 120, -300], n: [0, 0, 1], ttl: 30 }), 3000));
  timers.push(setInterval(() => r.lead.send({ t: 'ex', id: 'pendulum-wave', st: { p: { amp: 3 + Math.floor(Math.random() * 27), sent: Date.now() }, z: false, s: 1 } }), 500));
  r.guests.forEach((g, i) => timers.push(setTimeout(() => timers.push(setInterval(() => g.send({ t: 'chat', text: `t=${Date.now()}` }), 20_000)), (i * 397) % 20_000)));
  timers.push(setInterval(() => r.lead.send({ t: 'chat', text: `t=${Date.now()}` }), 7000));
}
await sleep(SECONDS * 1000);
for (const x of timers) { clearInterval(x); clearTimeout(x); } clearInterval(sampler);
const cpu1 = await metrics(), wall = (Date.now() - wall0) / 1000;
report.lesson = {
  seconds: +wall.toFixed(1),
  cpuPercentOfOneCore: +((((cpu1.cpuUser - cpu0.cpuUser) + (cpu1.cpuSystem - cpu0.cpuSystem)) / 1e6 / wall) * 100).toFixed(2),
  rssMB: { mean: +(samples.reduce((s, v) => s + (v?.rssMB ?? 0), 0) / samples.length).toFixed(1), max: Math.max(...samples.map((v) => v?.rssMB ?? 0)) },
  heapMB: { max: +Math.max(...samples.map((v) => v.heapMB)).toFixed(1) },
  traffic: { serverOutKBps: +(traffic.down / wall / 1024).toFixed(1), serverInKBps: +(traffic.up / wall / 1024).toFixed(2), messagesOutPerSecond: Math.round(traffic.msgsDown / wall), perParticipantOutBps: Math.round(traffic.down / wall / (ROOMS * PEOPLE)), note: 'payload bytes of WebSocket messages; TCP, TLS and frame headers come on top' },
  delayMs: Object.fromEntries(Object.entries(delays).filter(([, a]) => a.length).map(([k, a]) => [k, { n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: Math.max(...a) }])),
};

// ---------------------------------------------------------------- everybody drops at once and comes back
const all = rooms.flatMap((r) => r.guests); t = Date.now(); for (const g of all) g.ws.terminate(); await sleep(300);
const back = await Promise.allSettled(all.map((g) => g.open())); const mAfter = await metrics();
report.massReconnect = { people: all.length, back: back.filter((x) => x.status === 'fulfilled').length, failed: back.filter((x) => x.status === 'rejected').map((x) => x.reason?.message).slice(0, 5), ms: Date.now() - t - 300, connectionsAfter: mAfter.connections };
// leaders restored by code from "another device"
const restored = await Promise.allSettled(rooms.map((r) => new Peer({ room: r.id, name: 'Lead again', code: r.code.toLowerCase() }).ready)); report.leaderByCode = restored.filter((x) => x.status === 'fulfilled').length;

// ---------------------------------------------------------------- end the rooms, then many rooms come and go
for (const r of rooms) { const p = await restored[rooms.indexOf(r)].value; p?.send({ t: 'end' }); } await sleep(500);
const roomsLeft = (await admin('/api/admin/rooms')).length;
const heapAt = async () => { await admin('/api/admin/gc', 'POST'); await sleep(100); await admin('/api/admin/gc', 'POST'); return (await metrics()).heapUsed / 2 ** 20; };
const cycle = async (n) => { for (let i = 0; i < n; i++) { const c = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ name: 'L', title: `C${i}` }), headers: { 'content-type': 'application/json' } })).json(); const lead = await new Peer({ room: c.room, token: c.token }).ready; const gs = await Promise.all(Array.from({ length: 10 }, (_, k) => new Peer({ room: c.room, name: `g${k}` }).ready)); gs[0].send({ t: 'chat', text: 'hello' }); lead.send({ t: 'mark', p: [1, 2, 3], n: [0, 1, 0], ttl: 0 }); lead.send({ t: 'ex', id: 'well', st: { p: { w: 1 }, z: false, s: 1 } }); await sleep(5); lead.send({ t: 'end' }); await sleep(5); for (const g of gs) g.ws.terminate(); lead.ws.terminate(); } };
const CHURN = +(opt.churn ?? 300), ROUNDS = +(opt.rounds ?? 4); await cycle(50); const heap = [+(await heapAt()).toFixed(2)]; for (let i = 0; i < ROUNDS; i++) { await cycle(CHURN); heap.push(+(await heapAt()).toFixed(2)); } const fin = await metrics();
report.churn = { rooms: 50 + CHURN * ROUNDS, guestsPerRoom: 10, heapMBAfterEachRound: heap, roundSize: CHURN, roomsLeftAfterLesson: roomsLeft, roomsNow: fin.rooms, connectionsNow: fin.connections, rssMB: +(fin.rss / 2 ** 20).toFixed(1) };

srv.kill('SIGTERM'); await sleep(300);
console.log(JSON.stringify(report, null, 2)); if (opt.json) writeFileSync(opt.json, JSON.stringify(report, null, 2));
process.exit(0);
