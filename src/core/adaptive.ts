/**
 * Frame-rate governor. It only turns things that cost nothing to turn: the size of the picture that is
 * drawn inside the window, and how much is done for exhibits far from the visitor. Nothing it does needs
 * a new shader, so adapting never causes the stutter it is meant to cure. The exhibit in use and the
 * mathematics are never touched.
 */
export interface Limits { /** Frames a second to hold. */ target: number; /** Smallest and largest share of the chosen resolution. */ min: number; max: number }
export const RELIEF = 3;
const DOWN = 0.9, HOLD = 3, TRIAL = 12;

export class Governor {
  /** Share of the chosen resolution, per axis. */
  scale = 1;
  /** 0 = everything, 3 = the least work for distant exhibits. */
  relief = 0;
  private frame = 16; private work = 8;
  private slow = 0; private fast = 0; private rest = HOLD;
  /** Seconds of calm before something is given back; doubles every time that turns out to be too early. */
  private patience = TRIAL; private sinceUp = Infinity;

  /** `workMs` is what the processor spent on the frame. Returns true when a setting changed. */
  update(frameMs: number, workMs: number, dt: number, l: Limits): boolean {
    if (frameMs > 250) return false; // tab switch, not load
    const T = 1000 / l.target, cap = Math.max(T, this.frame) * 2; // a single spike says nothing about the load
    this.frame += (Math.min(cap, frameMs) - this.frame) * 0.06; this.work += (Math.min(cap, workMs) - this.work) * 0.06;
    this.rest -= dt; this.sinceUp += dt;
    if (this.scale > l.max || this.scale < l.min) { this.scale = Math.min(l.max, Math.max(l.min, this.scale)); return true; }
    this.slow = this.frame > T * 1.18 ? this.slow + dt : 0; this.fast = this.frame < T * 1.06 ? this.fast + dt : 0;
    if (this.rest > 0) return false;
    if (this.slow > 2) return this.ease(l, T);
    if (this.fast > this.patience && (this.scale < l.max || this.relief > 0)) return this.restore(l);
    return false;
  }
  /** Which side holds the frame up decides what is given up: fewer pixels do not help a busy processor. */
  private ease(l: Limits, T: number): boolean {
    const cpu = this.work > this.frame * 0.72 || this.work > T, canScale = this.scale > l.min + 1e-3, canRelief = this.relief < RELIEF;
    if (!canScale && !canRelief) return false;
    if (this.sinceUp < 10) this.patience = Math.min(240, this.patience * 2);
    if ((cpu && canRelief) || !canScale) this.relief++; else this.scale = Math.max(l.min, this.scale * DOWN);
    this.slow = this.fast = 0; this.rest = HOLD; return true;
  }
  private restore(l: Limits): boolean {
    if (this.scale < l.max && (this.relief === 0 || this.work > this.frame * 0.6)) this.scale = Math.min(l.max, this.scale / DOWN); else if (this.relief > 0) this.relief--; else this.scale = Math.min(l.max, this.scale / DOWN);
    this.slow = this.fast = 0; this.rest = HOLD; this.sinceUp = 0; return true;
  }
  reset(): void { this.scale = 1; this.relief = 0; this.slow = this.fast = 0; this.rest = HOLD; this.patience = TRIAL; this.sinceUp = Infinity; this.frame = 16; this.work = 8; }
  get average(): number { return this.frame; }
}
