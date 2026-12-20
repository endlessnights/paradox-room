/** Entry point: `node server/index.ts` (Node 22.18+ runs TypeScript directly). */
import { loadConfig } from './config.ts';
import { start } from './server.ts';

const cfg = loadConfig();
const s = await start(cfg);
console.log(`Paradox Room group server on :${s.port} — rooms ≤ ${cfg.maxRooms}, people per room ≤ ${cfg.maxParticipants}, empty room kept ${cfg.emptyRoomTtl} s, stats ${cfg.statsEnabled ? 'on' : 'off'}, admin ${cfg.adminToken ? 'on' : 'off'}${cfg.staticDir ? `, serving ${cfg.staticDir}` : ''}`);
let closing = false;
const stop = async () => { if (closing) return; closing = true; await s.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
