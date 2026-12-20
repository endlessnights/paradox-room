/**
 * Anonymous count of solo visits: a random id made for this page only, a start, a heartbeat a minute while somebody is actually here,
 * and an end by sendBeacon when the page goes. No cookies, no names, nothing kept on this computer. A missing server changes nothing.
 */
import { statsEnabled } from './net';
import type { Group } from './session';

const BEAT = 60_000, IDLE = 5 * 60_000;
export class Visits {
  private id = ''; private last = Date.now(); private timer = 0; private url: string; private on = false;
  constructor(base: string, group: Group) {
    this.url = `${base}/api/visit`; if (!statsEnabled()) return;
    for (const e of ['pointermove', 'keydown', 'pointerdown', 'wheel']) window.addEventListener(e, () => { this.last = Date.now(); }, { passive: true, capture: true });
    // a group participant is counted by the room, not as a solo visitor
    group.events.on('change', () => { if (group.room && this.on) this.stop(); });
    window.addEventListener('pagehide', () => this.stop());
  }
  start(): void {
    if (!statsEnabled() || this.on) return; this.on = true; const b = new Uint8Array(18); crypto.getRandomValues(b); this.id = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    this.post('s'); this.timer = window.setInterval(() => { if (!document.hidden && Date.now() - this.last < IDLE) this.post('b'); }, BEAT);
  }
  stop(): void { if (!this.on) return; this.on = false; clearInterval(this.timer); this.post('e', true); }
  private post(e: 's' | 'b' | 'e', beacon = false): void {
    const body = JSON.stringify({ id: this.id, e });
    try { if (beacon && navigator.sendBeacon?.(this.url, new Blob([body], { type: 'text/plain' }))) return; void fetch(this.url, { method: 'POST', body, headers: { 'content-type': 'text/plain' }, keepalive: true, mode: 'cors' }).catch(() => {}); } catch { /* offline */ }
  }
}
