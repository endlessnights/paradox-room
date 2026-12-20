/** Every limit and timeout of the group server, from the environment. See .env.example. */
const num = (env: NodeJS.ProcessEnv, k: string, d: number, min = 0): number => { const v = Number(env[k]); return Number.isFinite(v) && v >= min ? v : d; };
const bool = (env: NodeJS.ProcessEnv, k: string, d: boolean): boolean => (env[k] === undefined || env[k] === '' ? d : /^(1|true|yes|on)$/i.test(env[k]!));

export interface Config {
  port: number; host: string;
  maxRooms: number; maxParticipants: number;
  /** A room with nobody connected is removed after this many seconds. */
  emptyRoomTtl: number;
  /** A room whose leader has been away this long is ended; 0 = never (the room lives while anybody is in it). */
  leaderAbsentTtl: number;
  /** A disconnected participant keeps their seat and name this long, so a reload or a short drop does not lose them. */
  reconnectGrace: number;
  /** Hard cap on the life of a room, seconds; 0 = none. */
  maxRoomAge: number;
  /** Failed leader code attempts per room within `codeWindow` seconds, and per address. */
  codeAttempts: number; codeAttemptsPerIp: number; codeWindow: number;
  roomsPerIpPerHour: number;
  chatHistory: number;
  statsEnabled: boolean; dataDir: string;
  /** A solo visit without a heartbeat for this long is closed at its last heartbeat. */
  visitTimeout: number;
  adminToken: string;
  /** Comma separated origins allowed to use the API and the socket; empty = any. */
  allowedOrigins: string[];
  trustProxy: boolean;
  /** Built client to serve, if this server also hosts the museum. */
  staticDir: string;
  publicUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: num(env, 'PORT', 8787), host: env.HOST || '0.0.0.0',
    maxRooms: num(env, 'MAX_ACTIVE_ROOMS', 3, 1), maxParticipants: num(env, 'MAX_ROOM_PARTICIPANTS', 48, 2),
    emptyRoomTtl: num(env, 'EMPTY_ROOM_TTL_SECONDS', 300), leaderAbsentTtl: num(env, 'LEADER_ABSENT_TTL_SECONDS', 0),
    reconnectGrace: num(env, 'RECONNECT_GRACE_SECONDS', 120), maxRoomAge: num(env, 'MAX_ROOM_AGE_SECONDS', 12 * 3600),
    codeAttempts: num(env, 'LEADER_CODE_ATTEMPTS', 10, 1), codeAttemptsPerIp: num(env, 'LEADER_CODE_ATTEMPTS_PER_IP', 5, 1), codeWindow: num(env, 'LEADER_CODE_WINDOW_SECONDS', 600, 1),
    roomsPerIpPerHour: num(env, 'ROOMS_PER_IP_PER_HOUR', 20, 1), chatHistory: num(env, 'CHAT_HISTORY', 60, 0),
    statsEnabled: bool(env, 'STATS_ENABLED', true), dataDir: env.DATA_DIR || './data', visitTimeout: num(env, 'VISIT_TIMEOUT_SECONDS', 150, 10),
    adminToken: env.ADMIN_TOKEN || '', allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: bool(env, 'TRUST_PROXY', false), staticDir: env.STATIC_DIR || '', publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
  };
}
