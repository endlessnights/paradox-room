/** Instrument screens: a canvas behind glass, redrawn a few times per second, plus a small plotting helper. */
import * as THREE from 'three/webgpu';
import { TSL } from '../rendering/tsl';
import { GLOW } from '../rendering/adapt';
import { FONTS } from '../geometry/labels';
import { i18nEvents } from '../core/i18n';
import type { ModelKit, Place } from '../geometry/kit';

export const INK = { bg: '#0b0f0e', grid: 'rgba(170,200,180,.16)', axis: 'rgba(220,235,220,.5)', text: '#dfe9dc', amber: '#ffb44a', teal: '#57d6c2', red: '#ff6a4d', blue: '#6fb0ff', violet: '#c79bff', green: '#8be07a', white: '#f4f1e6' } as const;

/** How often all instrument screens are redrawn, relative to what each of them asks for. */
export const SCREENS = { rate: 1 };

export class Screen {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalNodeMaterial>;
  readonly bright = TSL.uniform(1);
  private wait = 0; private force = true; private off: () => void;
  /** Size in metres and pixels per metre (1400 gives crisp text at arm's length). Faces local +Z. */
  constructor(readonly w: number, readonly h: number, ppm = 1200, public hz = 20) {
    this.canvas.width = Math.round(w * ppm); this.canvas.height = Math.round(h * ppm); this.g = this.canvas.getContext('2d')!;
    const t = (this.texture = new THREE.CanvasTexture(this.canvas)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x020303, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 });
    m.emissiveNode = TSL.texture(t).rgb.mul(this.bright).mul(GLOW).mul(1.05);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); this.mesh.name = 'screen';
    this.off = i18nEvents.on('change', () => { this.force = true; });
  }
  get W(): number { return this.canvas.width; } get H(): number { return this.canvas.height; }
  invalidate(): void { this.force = true; }
  /** Draws at most `hz` times per second; `dt` is real time. Returns true when it was drawn. */
  draw(dt: number, fn: (g: CanvasRenderingContext2D, W: number, H: number) => void, near = true): boolean {
    this.wait -= dt; if (!this.force && (this.wait > 0 || !near)) return false; this.wait = 1 / (this.hz * SCREENS.rate); this.force = false;
    const g = this.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = INK.bg; g.fillRect(0, 0, this.W, this.H); fn(g, this.W, this.H); g.restore(); this.texture.needsUpdate = true; return true;
  }
  dispose(): void { this.off(); this.texture.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

export interface Axis { min: number; max: number; label?: string; ticks?: number; format?: (v: number) => string; log?: boolean }
/** Axes of a chart inside a pixel rectangle; returns mapping functions. */
export class Plot {
  constructor(readonly g: CanvasRenderingContext2D, readonly r: { x: number; y: number; w: number; h: number }, readonly ax: Axis, readonly ay: Axis) {}
  private f(a: Axis, v: number): number { return a.log ? (Math.log(v) - Math.log(a.min)) / (Math.log(a.max) - Math.log(a.min)) : (v - a.min) / (a.max - a.min); }
  X = (v: number): number => this.r.x + this.f(this.ax, v) * this.r.w;
  Y = (v: number): number => this.r.y + this.r.h - this.f(this.ay, v) * this.r.h;
  frame(title = '', size = this.r.h * 0.075): this {
    const { g, r, ax, ay } = this; g.lineWidth = Math.max(1, size * 0.06); g.font = `500 ${size * 0.85}px ${FONTS.mono}`; g.textBaseline = 'middle';
    const ticks = (a: Axis) => { const n = a.ticks ?? 4, raw = (a.max - a.min) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw * 0.99)!, out: number[] = []; for (let v = Math.ceil(a.min / s - 1e-9) * s; v <= a.max + s * 1e-6; v += s) out.push(Math.abs(v) < s * 1e-6 ? 0 : v); return out; };
    const fmt = (a: Axis, v: number) => (a.format ? a.format(v) : String(+v.toPrecision(3)));
    g.strokeStyle = INK.grid; g.fillStyle = 'rgba(223,233,220,.75)'; g.textAlign = 'center'; for (const v of ax.log ? [] : ticks(ax)) { g.beginPath(); g.moveTo(this.X(v), r.y); g.lineTo(this.X(v), r.y + r.h); g.stroke(); g.fillText(fmt(ax, v), this.X(v), r.y + r.h + size * 0.75); }
    g.textAlign = 'right'; for (const v of ay.log ? [] : ticks(ay)) { g.beginPath(); g.moveTo(r.x, this.Y(v)); g.lineTo(r.x + r.w, this.Y(v)); g.stroke(); g.fillText(fmt(ay, v), r.x - size * 0.35, this.Y(v)); }
    g.strokeStyle = INK.axis; g.strokeRect(r.x, r.y, r.w, r.h); g.font = `700 ${size}px ${FONTS.sans}`; g.fillStyle = INK.text;
    if (ax.label) { g.textAlign = 'right'; g.fillText(ax.label, r.x + r.w, r.y + r.h + size * 1.9); } if (ay.label) { g.textAlign = 'left'; g.fillText(ay.label, r.x + size * 0.4, r.y + size * 0.9); } if (title) { g.textAlign = 'left'; g.font = `700 ${size * 1.25}px ${FONTS.sans}`; g.fillText(title, r.x, r.y - size * 0.95); }
    return this;
  }
  clip(fn: () => void): this { const { g, r } = this; g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); fn(); g.restore(); return this; }
  line(n: number, at: (i: number) => [number, number], color: string, width = 2, glow = true): this {
    return this.clip(() => { const g = this.g; g.strokeStyle = color; g.lineJoin = 'round'; const path = () => { g.beginPath(); let pen = false; for (let i = 0; i < n; i++) { const [x, y] = at(i); if (!Number.isFinite(x + y)) { pen = false; continue; } if (pen) g.lineTo(this.X(x), this.Y(y)); else g.moveTo(this.X(x), this.Y(y)); pen = true; } g.stroke(); }; if (glow) { g.globalAlpha = 0.25; g.lineWidth = width * 3.2; path(); g.globalAlpha = 1; } g.lineWidth = width; path(); });
  }
  fn(f: (x: number) => number, color: string, width = 2, n = 240): this { const { min, max } = this.ax; return this.line(n + 1, (i) => { const x = min + ((max - min) * i) / n; return [x, f(x)]; }, color, width); }
  dot(x: number, y: number, color: string, r = 5): this { const g = this.g; g.fillStyle = color; g.beginPath(); g.arc(this.X(x), this.Y(y), r, 0, 7); g.fill(); return this; }
}

/** Metal housing for a screen of w x h metres; the glass plane sits at the local origin facing +Z. */
export function screenCase(k: ModelKit, w: number, h: number, at: Place['p'] & object = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], o: { mat?: 'brass' | 'steelDark' | 'walnut' | 'enamelBlack' | 'brassDark'; depth?: number } = {}): void {
  const c = k.at(at[0], at[1], at[2], rot[0], rot[1], rot[2]), b = Math.min(0.03, w * 0.07), d = o.depth ?? 0.07, body = o.mat ?? 'enamelBlack', W = w + 2 * b, H = h + 2 * b;
  c.box(body, W, H, d, [0, 0, -d / 2 - 0.003], { bevel: 0.008 });
  for (const s of [-1, 1]) { c.box(body, W, b * 0.96, 0.02, [0, (s * (h + b)) / 2, 0.006], { bevel: 0.005 }); c.box(body, b * 0.96, h, 0.02, [(s * (w + b)) / 2, 0, 0.006], { bevel: 0.005 }); c.box('brass', w + 0.004, 0.003, 0.005, [0, (s * (h + 0.003)) / 2, 0.015], { bevel: 0 }); c.box('brass', 0.003, h + 0.004, 0.005, [(s * (w + 0.003)) / 2, 0, 0.015], { bevel: 0 }); }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.screw([(sx * (w + b)) / 2, (sy * (h + b)) / 2, 0.016], [Math.PI / 2, 0, 0], b * 0.2);
}
