/** Frame-rate governor: secondary effects go first, resolution last, mathematics never. */
export interface AdaptiveState { stage: number }
export const STAGES = 6;
export class Governor {
  stage = 0;
  private ema = 16;
  private slow = 0;
  private fast = 0;
  private raises = 0;
  /** Returns true when the stage changed. */
  update(frameMs: number, dt: number): boolean {
    if (frameMs > 250) return false; // tab switch, not load
    this.ema += (frameMs - this.ema) * 0.08;
    this.slow = this.ema > 27 ? this.slow + dt : 0;
    this.fast = this.ema < 17.5 ? this.fast + dt : 0;
    if (this.slow > 2 && this.stage < STAGES - 1) { this.stage++; this.slow = 0; this.ema = 20; return true; }
    if (this.fast > 14 && this.stage > 0 && this.raises < 4) { this.stage--; this.raises++; this.fast = 0; return true; }
    return false;
  }
  reset(): void { this.stage = 0; this.slow = this.fast = this.raises = 0; this.ema = 16; }
  get average(): number { return this.ema; }
}
