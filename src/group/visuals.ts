/**
 * What a group adds to the scene: one light marker for the leader and the marks of the pointer. Flat sprites drawn into small canvases:
 * no skeleton, no model, no physics, no colliders. They stay out of reflections and cost a handful of draw calls whatever the group size.
 */
import * as THREE from 'three/webgpu';
import { UNREFLECTED } from '../rendering/detail';
import { FONTS } from '../geometry/labels';
import type { Mark } from '../../shared/protocol';

export const LEAD_COLOR = '#ffb44a', GUEST_COLOR = '#6fd8ff';

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function sprite(tex: THREE.Texture, onTop: boolean): THREE.Sprite {
  const m = new THREE.SpriteNodeMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: !onTop }); m.toneMapped = false;
  const s = new THREE.Sprite(m); s.layers.set(UNREFLECTED); s.renderOrder = onTop ? 30 : 20; s.frustumCulled = false; s.castShadow = s.receiveShadow = false; return s;
}
/** Name plate: text with a dark rim, readable on bright and dark walls. */
function plate(g: CanvasRenderingContext2D, text: string, color: string, w: number, y: number, size: number): void {
  g.font = `600 ${size}px ${FONTS.sans}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const tw = Math.min(w - 8, g.measureText(text).width + size * 0.9);
  g.fillStyle = 'rgba(8,12,11,0.78)'; g.beginPath(); g.roundRect((w - tw) / 2, y - size * 0.72, tw, size * 1.44, size * 0.5); g.fill(); g.strokeStyle = color; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#f4f1e6'; g.fillText(text, w / 2, y + 1, w - size);
}

/** The leader: a small stylised figure with the name above, and an arrow on the floor that shows where they look. */
export class LeaderMarker {
  readonly group = new THREE.Group(); private tag: THREE.Sprite; private arrow: THREE.Mesh; private name = '';
  constructor(name: string) {
    this.group.name = 'group-leader'; this.tag = sprite(this.paint(name), false); this.tag.center.set(0.5, 0); this.group.add(this.tag);
    const shape = new THREE.Shape(); shape.moveTo(0, -0.34); shape.lineTo(0.2, 0.1); shape.lineTo(0, 0.02); shape.lineTo(-0.2, 0.1); shape.closePath();
    const ring = new THREE.Shape(); ring.absarc(0, 0, 0.34, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, 0, 0.3, 0, Math.PI * 2, true); ring.holes.push(hole);
    const geo = new THREE.ShapeGeometry([ring, shape], 24); geo.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(LEAD_COLOR), transparent: true, opacity: 0.85, depthWrite: false }); m.toneMapped = false; m.polygonOffset = true; m.polygonOffsetFactor = -4;
    this.arrow = new THREE.Mesh(geo, m); this.arrow.layers.set(UNREFLECTED); this.arrow.renderOrder = 19; this.arrow.position.y = 0.02; this.group.add(this.arrow); this.group.visible = false;
  }
  private paint(name: string): THREE.CanvasTexture {
    this.name = name;
    return canvasTexture(256, 384, (g) => {
      plate(g, name, LEAD_COLOR, 256, 34, 30);
      // a quiet silhouette: head and shoulders, half transparent so exhibits behind stay visible
      g.fillStyle = 'rgba(255,180,74,0.55)'; g.strokeStyle = 'rgba(20,14,6,0.7)'; g.lineWidth = 4;
      g.beginPath(); g.arc(128, 120, 30, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(70, 380); g.quadraticCurveTo(70, 170, 128, 165); g.quadraticCurveTo(186, 170, 186, 380); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = LEAD_COLOR; g.beginPath(); g.moveTo(112, 70); g.lineTo(144, 70); g.lineTo(128, 86); g.closePath(); g.fill();
    });
  }
  rename(name: string): void { if (name === this.name) return; const old = this.tag.material.map; this.tag.material.map = this.paint(name); this.tag.material.needsUpdate = true; old?.dispose(); }
  /** `p` is the leader's feet. The figure grows a little with distance so it can be found across a hall. */
  place(p: [number, number, number], yaw: number, eye: THREE.Vector3, away: boolean): void {
    this.group.visible = true; this.group.position.set(p[0], p[1], p[2]); this.arrow.rotation.y = yaw;
    const d = eye.distanceTo(this.group.position), k = THREE.MathUtils.clamp(d / 9, 1, 2.6), h = 1.9 * k; this.tag.scale.set(h * (256 / 384), h, 1);
    (this.tag.material as THREE.SpriteNodeMaterial).opacity = (away ? 0.45 : 1) * THREE.MathUtils.clamp((d - 1.2) / 3.5, 0.18, 1); // close by it fades, so it never hides an exhibit
  }
  hide(): void { this.group.visible = false; }
  dispose(): void { this.tag.material.map?.dispose(); this.tag.material.dispose(); this.arrow.geometry.dispose(); (this.arrow.material as THREE.Material).dispose(); this.group.removeFromParent(); }
}

/** Marks of the pointer: a glowing dot in a pulsing ring with the author's name. Seen through nothing but drawn on top, so a mark on a dark or a bright surface is found. */
export class Marks {
  readonly group = new THREE.Group(); private live = new Map<string, { s: THREE.Sprite; m: Mark; born: number }>(); private dot: THREE.CanvasTexture[] = [];
  constructor() { this.group.name = 'group-marks'; this.dot = [LEAD_COLOR, GUEST_COLOR].map((c) => canvasTexture(128, 128, (g) => { g.strokeStyle = 'rgba(0,0,0,0.65)'; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke(); g.strokeStyle = c; g.lineWidth = 8; g.stroke(); g.fillStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.arc(64, 64, 17, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(64, 64, 12, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill(); })); }
  add(m: Mark, now: number): void {
    this.remove([m.id]); const lead = m.role === 'lead', g = new THREE.Group(); g.position.set(m.p[0] / 100 + m.n[0] * 0.02, m.p[1] / 100 + m.n[1] * 0.02, m.p[2] / 100 + m.n[2] * 0.02);
    const ring = sprite(this.dot[lead ? 0 : 1], true); g.add(ring); const label = sprite(canvasTexture(256, 64, (c) => plate(c, m.name, lead ? LEAD_COLOR : GUEST_COLOR, 256, 32, 26)), true); label.center.set(0.5, -0.35); label.userData.label = true; g.add(label);
    this.group.add(g); this.live.set(m.id, { s: ring, m, born: now });
  }
  remove(ids: string[]): void { for (const id of ids) { const x = this.live.get(id); if (!x) continue; const g = x.s.parent!; for (const c of g.children as THREE.Sprite[]) { if (c.userData.label) c.material.map?.dispose(); c.material.dispose(); } g.removeFromParent(); this.live.delete(id); } }
  clear(): void { this.remove([...this.live.keys()]); }
  get count(): number { return this.live.size; }
  /** Pulse, constant size on screen, and fade in the last seconds of a mark's life. */
  update(now: number, eye: THREE.Vector3): void {
    for (const { s, m, born } of this.live.values()) {
      const g = s.parent!, d = Math.max(0.5, eye.distanceTo(g.position)), k = Math.max(0.12, d * 0.1), age = now - born, pulse = 1 + 0.18 * Math.sin(age * 6) * Math.exp(-age * 0.15);
      s.scale.setScalar(k * pulse); const label = g.children[1] as THREE.Sprite; label.scale.set(k * 3.2, k * 0.8, 1);
      const left = m.ttl ? m.ttl - age : Infinity, a = Math.min(1, left / 1.2, age / 0.15); (s.material as THREE.SpriteNodeMaterial).opacity = a; (label.material as THREE.SpriteNodeMaterial).opacity = a;
    }
  }
  dispose(): void { this.clear(); for (const t of this.dot) t.dispose(); this.group.removeFromParent(); }
}
