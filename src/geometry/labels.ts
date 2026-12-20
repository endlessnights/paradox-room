import { steady } from '../rendering/fastpath';
import * as THREE from 'three/webgpu';
import { TSL } from '../rendering/tsl';
import { i18nEvents, t } from '../core/i18n';
import type { L10n } from '../core/types';

export interface LabelOptions { font?: 'serif' | 'sans' | 'mono'; color?: string; weight?: number; align?: 'left' | 'center' | 'right'; italic?: boolean }
interface Cell { text: string | L10n; o: LabelOptions; x: number; y: number; w: number; h: number; lines: number }

export const FONTS = { serif: '"Cormorant", "Georgia", serif', sans: '"PT Sans Narrow", "Arial Narrow", sans-serif', mono: '"IBM Plex Mono", "Consolas", monospace' };

/** One shared texture for all engraved lettering in the building. */
export class LabelAtlas {
  private static SIZE = 4096;
  private static LINE = 44;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private cells: Cell[] = [];
  private cache = new Map<string, Cell>();
  private x = 4;
  private y = 4;
  private rowH = 0;
  private pending = false;
  /** Called when the atlas has new lettering for the graphics card. */
  onUpload: () => void = () => {};
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshStandardNodeMaterial;

  constructor() {
    this.canvas.width = this.canvas.height = LabelAtlas.SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false })!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const s = TSL.texture(this.texture);
    m.colorNode = s.rgb;
    m.opacityNode = s.a;
    m.roughnessNode = TSL.float(0.6);
    m.metalnessNode = TSL.float(0);
    m.emissiveNode = s.rgb.mul(0.06);
    m.name = 'labels';
    this.material = steady(m);
    i18nEvents.on('change', () => this.redraw());
  }

  private font(o: LabelOptions): string { return `${o.italic ? 'italic ' : ''}${o.weight ?? 600} ${LabelAtlas.LINE * 0.78}px ${FONTS[o.font ?? 'sans']}`; }
  private measure(s: string, o: LabelOptions): number {
    this.ctx.font = this.font(o);
    return Math.max(...s.split('\n').map((l) => this.ctx.measureText(l).width));
  }

  place(text: string | L10n, o: LabelOptions): { u0: number; v0: number; u1: number; v1: number; aspect: number; lines: number } {
    const key = JSON.stringify([text, o.font, o.color, o.weight, o.align, o.italic]);
    let c = this.cache.get(key);
    if (!c) {
      const variants = typeof text === 'string' ? [text] : [text.ru, text.en];
      const lines = Math.max(...variants.map((v) => v.split('\n').length));
      const w = Math.ceil(Math.max(...variants.map((v) => this.measure(v, o)))) + 14;
      const h = LabelAtlas.LINE * lines;
      if (this.x + w > LabelAtlas.SIZE) { this.x = 4; this.y += this.rowH + 4; this.rowH = 0; }
      if (this.y + h > LabelAtlas.SIZE) console.warn('Label atlas is full');
      c = { text, o, x: this.x, y: this.y, w, h, lines };
      this.x += w + 4;
      this.rowH = Math.max(this.rowH, h);
      this.cells.push(c);
      this.cache.set(key, c);
      this.draw(c);
      this.touch();
    }
    const S = LabelAtlas.SIZE;
    return { u0: c.x / S, u1: (c.x + c.w) / S, v0: 1 - (c.y + c.h) / S, v1: 1 - c.y / S, aspect: c.w / c.h, lines: c.lines };
  }

  private draw(c: Cell): void {
    const g = this.ctx, s = t(c.text);
    g.clearRect(c.x, c.y, c.w, c.h);
    g.font = this.font(c.o);
    g.fillStyle = c.o.color ?? '#e8d6ae';
    g.textBaseline = 'middle';
    g.textAlign = c.o.align ?? 'center';
    const tx = c.o.align === 'left' ? c.x + 6 : c.o.align === 'right' ? c.x + c.w - 6 : c.x + c.w / 2;
    s.split('\n').forEach((l, i) => g.fillText(l, tx, c.y + LabelAtlas.LINE * (i + 0.54)));
  }
  redraw(): void { for (const c of this.cells) this.draw(c); this.touch(); }
  /** Uploads are batched: many labels are placed while a hall is being built. */
  private touch(): void {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; this.texture.needsUpdate = true; this.onUpload(); }, 80);
  }
  get usage(): number { return (this.y + this.rowH) / LabelAtlas.SIZE; }
}
