import * as THREE from 'three/webgpu';
import { h } from './dom';
import { t, L } from '../core/i18n';
import type { App } from '../core/app';

/** Developer panel: timings, scene statistics, overlays and teleport. */
export class DevPanel {
  private el: HTMLElement | null = null;
  private pre = h('pre'); private cv = h('canvas', { width: 348, height: 56 });
  private hist: number[] = []; private timer = 0;
  private flags = { colliders: false, boxes: false, wire: false, tiers: false };
  private lines: THREE.LineSegments | null = null;
  private boxes = new THREE.Group();
  private report = '';
  constructor(private app: App) { this.boxes.name = 'dev-boxes'; }
  get open(): boolean { return !!this.el; }
  toggle(): void {
    if (this.el) { this.el.remove(); this.el = null; return; }
    const A = this.app, chk = (k: keyof DevPanel['flags'], n: string) => h('label', {}, h('input', { type: 'checkbox', checked: this.flags[k], onchange: (e: Event) => { this.flags[k] = (e.target as HTMLInputElement).checked; this.apply(); } }), n);
    const sel = h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) void A.teleport(v); } }, h('option', { value: '' }, 'teleport…'), ...A.entries.map((e) => h('option', { value: e.def.id }, `${e.def.wing} / ${t(e.def.title)}`)));
    this.el = h('div', { id: 'dev' }, this.cv, this.pre,
      h('div', { class: 'grid' }, chk('colliders', 'colliders'), chk('boxes', 'bounding boxes'), chk('wire', 'wireframe'), chk('tiers', 'LOD / tiers'), h('label', {}, h('input', { type: 'checkbox', checked: A.scheduler.freeze, onchange: (e: Event) => { A.scheduler.freeze = (e.target as HTMLInputElement).checked; } }), 'freeze sims'), h('label', {}, h('input', { type: 'checkbox', checked: A.player.noclip, onchange: (e: Event) => { A.player.fly = A.player.noclip = (e.target as HTMLInputElement).checked; } }), 'noclip')),
      sel, h('div', { class: 'grid', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => void this.testAll() }, t(L('Проверить все экспонаты', 'Test all exhibits'))), h('button', { class: 'btn', onclick: () => A.switchBackend() }, A.backend === 'webgpu' ? 'WebGL 2' : 'WebGPU')));
    A.hud.root.append(this.el);
  }
  private apply(): void {
    this.app.scene.traverse((o) => { const m = (o as THREE.Mesh).material as any; if (m && 'wireframe' in m && o.name !== 'dev') m.wireframe = this.flags.wire; });
    if (!this.flags.colliders && this.lines) { this.lines.removeFromParent(); this.lines.geometry.dispose(); this.lines = null; }
    this.boxes.clear(); this.boxes.removeFromParent();
    if (this.flags.boxes || this.flags.tiers) this.app.scene.add(this.boxes);
  }
  frame(ms: number): void {
    this.hist.push(ms); if (this.hist.length > 174) this.hist.shift();
    if (!this.el) return;
    if (this.flags.colliders) this.drawColliders();
    if (this.flags.boxes || this.flags.tiers) this.drawBoxes();
    if (++this.timer % 12) return;
    const A = this.app, i = A.renderer.info as any, g = this.cv.getContext('2d')!, s = [...this.hist].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length;
    g.clearRect(0, 0, 348, 56); g.fillStyle = '#31424d'; g.fillRect(0, 56 - 33.3, 348, 1); g.fillRect(0, 56 - 16.7, 348, 1);
    this.hist.forEach((v, k) => { g.fillStyle = v > 34 ? '#e0654f' : v > 20 ? '#ffb24a' : '#7fb79a'; g.fillRect(k * 2, 56 - Math.min(56, v), 1.6, Math.min(56, v)); });
    const tiers = { active: 0, near: 0, far: 0, sleep: 0 } as Record<string, number>; for (const e of A.scheduler.entries) tiers[e.tier]++;
    const top = [...A.scheduler.entries].filter((e) => e.tier !== 'sleep').sort((a, b) => b.lastCost - a.lastCost).slice(0, 4).map((e) => `${e.exp.id} ${e.lastCost.toFixed(2)}`).join(', ');
    const p = A.player.position, mem = i.memory ?? {};
    this.pre.textContent = [`${(1000 / avg).toFixed(0)} fps   ${avg.toFixed(1)} ms   p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)}`, `draw calls ${A.frameStats.calls}   triangles ${(A.frameStats.tris / 1e6).toFixed(2)} M   compute ${A.frameStats.compute}`,
      `cpu frame ${A.frameStats.cpu.toFixed(1)} ms   sims ${A.scheduler.activeCount} / ${A.scheduler.lastMs.toFixed(2)} ms`, `tiers  active ${tiers.active}  near ${tiers.near}  far ${tiers.far}  sleep ${tiers.sleep}`, `heaviest  ${top}`,
      `GPU memory about ${((mem.total ?? 0) / 1048576).toFixed(0)} MB   geometries ${mem.geometries ?? 0}   textures ${mem.textures ?? 0}`, `portals ${A.portals.rendered}   render scale ${Math.round(A.governor.scale * 100)}%  relief ${A.governor.relief}   ${A.backend}  ${A.renderer.domElement.width}x${A.renderer.domElement.height}`, `pos ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}   exhibits ${A.entries.filter((e) => e.state === 'ready').length}/${A.entries.length}`, this.report].filter(Boolean).join('\n');
  }
  private drawColliders(): void {
    const d = this.app.physics.debugLines();
    if (!this.lines) { this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ vertexColors: true, depthTest: false, transparent: true })); this.lines.name = 'dev'; this.lines.frustumCulled = false; this.lines.renderOrder = 99; this.app.scene.add(this.lines); }
    const g = this.lines.geometry, a = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!a || a.array.length !== d.vertices.length) { g.dispose(); this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(d.vertices.slice(), 3)).setAttribute('color', new THREE.BufferAttribute(d.colors.slice(), 4)); } else { a.array.set(d.vertices); a.needsUpdate = true; }
  }
  private drawBoxes(): void {
    const C: Record<string, number> = { active: 0x7fff9f, near: 0xffe07a, far: 0xff9a5a, sleep: 0x6688aa };
    const E = this.app.scheduler.entries;
    while (this.boxes.children.length < E.length) { const b = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicNodeMaterial({ color: 0xffffff })); b.name = 'dev'; this.boxes.add(b); }
    E.forEach((e, k) => { const b = this.boxes.children[k] as THREE.LineSegments; b.position.copy(e.center); b.quaternion.copy(e.exp.root.quaternion); b.scale.copy(e.half).multiplyScalar(2); (b.material as THREE.LineBasicNodeMaterial).color.setHex(this.flags.tiers ? C[e.tier] : 0xffffff); });
  }
  /** Wakes every exhibit, turns every control and reports failures. */
  async testAll(): Promise<void> {
    const bad: string[] = [];
    for (const e of this.app.entries) {
      this.report = `testing ${e.def.id}`; const r = await this.app.selfTest(e.def.id); if (r) bad.push(`${e.def.id}: ${r}`);
    }
    this.report = bad.length ? `FAILED ${bad.length}\n${bad.join('\n')}` : `all ${this.app.entries.length} exhibits passed`;
  }
}
