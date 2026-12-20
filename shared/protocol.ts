/**
 * Wire protocol of group sessions, shared by the browser and the server. JSON text frames, one object each, `t` is the type.
 * Keep it small: positions in centimetres, angles in hundredths of a radian, short keys. See docs/GROUP_PROTOCOL.md.
 * Only erasable TypeScript here: the server runs this file directly with Node's type stripping.
 */
export const PROTOCOL = 1;

export type Role = 'lead' | 'guest';
export type Mode = 'demo' | 'explore';
/** Lifetime of the leader's marks in seconds; 0 = until removed by hand. */
export const MARK_TTLS = [2, 30, 60, 0] as const;
/** Lifetime of the marks of participants, seconds, whatever they ask for. */
export const GUEST_MARK_TTL = 20;
export const LIMITS = { name: 32, title: 64, chat: 500, history: 60, frame: 8192, params: 64, value: 64 } as const;

export interface RoomSettings { auto: boolean; mode: Mode; ttl: number }
export interface MemberInfo { id: string; name: string; role: Role; on: boolean; perm: boolean; ask: boolean }
export interface Mark { id: string; by: string; name: string; role: Role; p: [number, number, number]; n: [number, number, number]; ttl: number; at: number }
export interface ChatLine { seq: number; ts: number; by: string; name: string; role: Role; text: string }
/** Controls of one exhibit as the leader left them: non-default parameters, paused, speed. */
export interface ExhibitState { p: Record<string, number | boolean | string>; z: boolean; s: number }
/** Where the leader is: hall id and pose (cm, yaw in 1/100 rad). */
export interface Pose { p: [number, number, number]; y: number }

export type ClientMsg =
  | { t: 'hello'; v: number; room: string; token?: string; name?: string; code?: string }
  | { t: 'pose'; p: [number, number, number]; y: number; c?: number }
  | { t: 'loc'; hall: string; p: [number, number, number]; y: number; move: boolean }
  | { t: 'mark'; p: [number, number, number]; n: [number, number, number]; ttl?: number }
  | { t: 'unmark'; who?: 'me' | 'guests' | 'all' }
  | { t: 'ask' } | { t: 'perm'; id: string; on: boolean }
  | { t: 'kick'; id: string } | { t: 'end' } | { t: 'leave' }
  | { t: 'set'; s: Partial<RoomSettings> }
  | { t: 'ex'; id: string; st: ExhibitState }
  | { t: 'act'; id: string; k: string }
  | { t: 'chat'; text: string }
  | { t: 'ping'; c: number };

export type ServerMsg =
  | { t: 'welcome'; me: { id: string; role: Role; name: string; token: string }; room: { id: string; title: string; lead: string; leadOn: boolean; max: number; count: number; set: RoomSettings }; members?: MemberInfo[]; hall: string | null; pose: Pose | null; marks: Mark[]; chat: ChatLine[]; demo: Record<string, ExhibitState>; perm: boolean; ts: number }
  | { t: 'members'; m: MemberInfo[] } | { t: 'count'; n: number; leadOn: boolean; lead: string }
  | { t: 'pose'; p: [number, number, number]; y: number; c?: number }
  | { t: 'loc'; hall: string; p: [number, number, number]; y: number; move: boolean }
  | { t: 'mark'; m: Mark } | { t: 'unmark'; ids: string[] }
  | { t: 'ask'; id: string; name: string } | { t: 'perm'; on: boolean }
  | { t: 'set'; s: RoomSettings }
  | { t: 'ex'; id: string; st: ExhibitState } | { t: 'act'; id: string; k: string; ts: number }
  | { t: 'chat'; m: ChatLine }
  | { t: 'pong'; c: number; ts: number }
  | { t: 'bye'; why: 'ended' | 'kicked' | 'replaced' | 'expired' | 'closed' }
  | { t: 'err'; code: ErrorCode; retry?: number };

export type ErrorCode = 'rooms_full' | 'room_full' | 'no_room' | 'bad_code' | 'locked' | 'bad_token' | 'bad_name' | 'bad_msg' | 'rate' | 'forbidden' | 'version';

/** Leader codes: four digits and two letters, no 0/O/1/I. Case does not matter. */
export const CODE_DIGITS = '23456789', CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const normaliseCode = (s: string): string => s.trim().toUpperCase().replace(/\s+/g, '');
export const isCodeShape = (s: string): boolean => /^[2-9A-HJ-NP-Z]{6}$/.test(s) && (s.match(/[2-9]/g) ?? []).length === 4;
/** Room ids are 8 characters, letters and digits. */
export const isRoomId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9]{8}$/.test(s);
/** Display names: printable, trimmed, at most LIMITS.name characters. */
export function cleanName(s: unknown, max: number = LIMITS.name): string | null {
  if (typeof s !== 'string') return null; const v = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim(); return v.length >= 1 && v.length <= max ? v : null;
}
