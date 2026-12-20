/** HTTP and WebSocket front of the group server. One process, no database, no broker. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { LIMITS } from '../shared/protocol.ts';
import type { Config } from './config.ts';
import { Rooms, type Conn } from './rooms.ts';
import { sameSecret, Window } from './secure.ts';
import { Stats } from './stats.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.bin': 'application/octet-stream', '.ico': 'image/x-icon' };
const ADMIN = readFileSync(new URL('./admin.html', import.meta.url), 'utf8');

export interface Running { close(): Promise<void>; port: number; rooms: Rooms; stats: Stats }

export async function start(cfg: Config): Promise<Running> {
  const stats = new Stats(cfg.statsEnabled, cfg.dataDir, cfg.visitTimeout), rooms = new Rooms(cfg, stats);
  const visits = new Window(60, 30), adminFails = new Window(600, 10), infoHits = new Window(60, 120);
  const ipOf = (req: IncomingMessage): string => { const f = cfg.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : ''; return f || req.socket.remoteAddress || '?'; };
  const originOk = (o: string | undefined) => !cfg.allowedOrigins.length || !o || cfg.allowedOrigins.includes(o);
  const cors = (req: IncomingMessage, res: ServerResponse) => { const o = req.headers.origin; if (o && originOk(o)) { res.setHeader('Access-Control-Allow-Origin', cfg.allowedOrigins.length ? o : '*'); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Headers', 'content-type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); } };
  const json = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const body = (req: IncomingMessage, max = 4096): Promise<any> => new Promise((ok) => { let s = ''; req.setEncoding('utf8'); req.on('data', (c) => { s += c; if (s.length > max) { req.destroy(); ok(null); } }); req.on('end', () => { try { ok(JSON.parse(s || 'null')); } catch { ok(null); } }); req.on('error', () => ok(null)); });
  const admin = (req: IncomingMessage): 'ok' | 'off' | 'no' | 'locked' => {
    if (!cfg.adminToken) return 'off'; const ip = ipOf(req); if (adminFails.blocked(ip)) return 'locked';
    const h = String(req.headers.authorization ?? ''), t = h.startsWith('Bearer ') ? h.slice(7) : ''; if (t && sameSecret(t, cfg.adminToken)) return 'ok'; adminFails.add(ip); return 'no';
  };

  const http = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x'), p = url.pathname, ip = ipOf(req);
    res.setHeader('x-content-type-options', 'nosniff');
    try {
      if (p.startsWith('/api/')) {
        cors(req, res); if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
        if (req.headers.origin && !originOk(req.headers.origin)) return json(res, 403, { error: 'origin' });
        if (p === '/api/health') return json(res, 200, { ok: true, rooms: rooms.rooms.size, maxRooms: cfg.maxRooms, maxParticipants: cfg.maxParticipants, stats: stats.enabled });
        if (p === '/api/rooms' && req.method === 'POST') {
          const b = await body(req), r = rooms.create(b?.name, b?.title, ip);
          if (!r.ok) return json(res, r.code === 'rooms_full' ? 503 : r.code === 'rate' ? 429 : 400, { error: r.code, retry: r.retry });
          return json(res, 201, { room: r.room, code: r.code, token: r.token, invite: `${cfg.publicUrl}/room/${r.room}` });
        }
        const m = /^\/api\/rooms\/([A-Za-z0-9]{8})$/.exec(p);
        if (m && req.method === 'GET') { if (infoHits.blocked(ip)) return json(res, 429, { error: 'rate' }); infoHits.add(ip); const i = rooms.info(m[1]); return i ? json(res, 200, i) : json(res, 404, { error: 'no_room' }); }
        if (p === '/api/visit' && req.method === 'POST') {
          if (!stats.enabled || visits.blocked(ip)) { res.writeHead(204); res.end(); return; } visits.add(ip);
          const b = await body(req, 256); if (b && typeof b.id === 'string' && /^[A-Za-z0-9_-]{16,40}$/.test(b.id) && ['s', 'b', 'e'].includes(b.e)) stats.visit(b.id, b.e); res.writeHead(204); res.end(); return;
        }
        if (p.startsWith('/api/admin/')) {
          const a = admin(req); if (a !== 'ok') return json(res, a === 'off' ? 404 : a === 'locked' ? 429 : 401, { error: a === 'off' ? 'admin_disabled' : a });
          if (p === '/api/admin/stats') return json(res, 200, { ...stats.summary(), live: { rooms: rooms.rooms.size, maxRooms: cfg.maxRooms, connections: rooms.connections } });
          if (p === '/api/admin/rooms') return json(res, 200, rooms.admin());
          if (p === '/api/admin/metrics') { const mu = process.memoryUsage(), cu = process.cpuUsage(); return json(res, 200, { rss: mu.rss, heapUsed: mu.heapUsed, heapTotal: mu.heapTotal, external: mu.external, cpuUser: cu.user, cpuSystem: cu.system, uptime: process.uptime(), rooms: rooms.rooms.size, connections: rooms.connections }); }
          if (p === '/api/admin/gc' && req.method === 'POST') { (globalThis as any).gc?.(); return json(res, 200, { heapUsed: process.memoryUsage().heapUsed, gc: !!(globalThis as any).gc }); }
          const c = /^\/api\/admin\/rooms\/([A-Za-z0-9]{8})\/close$/.exec(p); if (c && req.method === 'POST') return json(res, rooms.close(c[1]) ? 200 : 404, {});
          return json(res, 404, { error: 'not_found' });
        }
        return json(res, 404, { error: 'not_found' });
      }
      if (p === '/admin' || p === '/admin/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'", 'x-frame-options': 'DENY' }); res.end(ADMIN); return; }
      if (cfg.staticDir) return serveStatic(cfg.staticDir, p, res);
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Paradox Room group server');
    } catch (e) { console.error('http', (e as Error).message); if (!res.headersSent) json(res, 500, { error: 'server' }); else res.end(); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.frame, perMessageDeflate: false });
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x'); if (url.pathname !== '/ws' || !originOk(req.headers.origin)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, ipOf(req)));
  });
  const attach = (ws: WebSocket, ip: string) => {
    const conn: Conn = { ip, send: (s) => { if (ws.readyState === 1) ws.send(s); }, close: (code, reason) => { try { ws.close(code, reason); } catch { ws.terminate(); } }, buffered: () => ws.bufferedAmount };
    let ready = false, alive = true; const wait = setTimeout(() => { if (!ready) ws.terminate(); }, 10_000);
    ws.on('pong', () => { alive = true; }); (ws as any).alive = () => { if (!alive) { ws.terminate(); return; } alive = false; ws.ping(); };
    ws.on('message', (data, binary) => {
      if (binary) { ws.close(1003); return; } const text = data.toString();
      if (!ready) { let m: unknown; try { m = JSON.parse(text); } catch { m = null; } ready = rooms.hello(conn, m); clearTimeout(wait); if (!ready) setTimeout(() => ws.close(1008), 50); return; }
      if (!rooms.message(conn, text)) setTimeout(() => { if (ws.readyState === 1) ws.close(1000); }, 50);
    });
    ws.on('close', () => { clearTimeout(wait); rooms.disconnect(conn); });
    ws.on('error', () => ws.terminate());
  };
  const timers = [setInterval(() => rooms.tick(), 1000), setInterval(() => stats.sweep(), 30_000), setInterval(() => stats.save(), 60_000), setInterval(() => { for (const ws of wss.clients) (ws as any).alive?.(); }, 20_000), setInterval(() => { visits.sweep(); adminFails.sweep(); infoHits.sweep(); }, 60_000)];
  await new Promise<void>((ok) => http.listen(cfg.port, cfg.host, ok));
  const port = (http.address() as any).port as number;
  return {
    port, rooms, stats,
    close: async () => { for (const t of timers) clearInterval(t); for (const r of [...rooms.rooms.values()]) rooms.end(r, 'closed'); stats.sweep(); stats.save(); for (const ws of wss.clients) ws.terminate(); wss.close(); await new Promise<void>((ok) => http.close(() => ok())); },
  };
}

/** The museum itself, with the invitation path /room/<id> answered by the page; files under /room/ map to the root. */
function serveStatic(dir: string, path: string, res: ServerResponse): void {
  const root = resolve(dir); let rel = decodeURIComponent(path); const inv = /^\/room\/[A-Za-z0-9]{8}(\/.*)?$/.exec(rel); if (inv) rel = inv[1] && inv[1] !== '/' ? inv[1] : '/';
  let file = normalize(join(root, rel)); if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = existsSync(join(file, 'index.html')) ? join(file, 'index.html') : join(root, 'index.html');
  const type = TYPES[extname(file)] ?? 'application/octet-stream', hashed = /\/assets\//.test(file);
  res.writeHead(200, { 'content-type': type, 'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' }); createReadStream(file).pipe(res);
}
