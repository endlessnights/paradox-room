import * as THREE from 'three/webgpu';
import { h } from './dom';
import { t, L } from '../core/i18n';
import type { App } from '../core/app';
import { settings } from '../settings/settings';
import { HALLS } from '../environment/plan';
import { saveJson } from '../debug/profiler';
import { Benchmark, type BenchReport } from '../debug/benchmark';

/** Developer panel: timings, scene statistics, overlays and teleport. */
export class DevPanel {
  private el: HTMLElement | null = null;
  private pre = h('pre'); private cv = h('canvas', { width: 348, height: 56 });
  private timer = 0;
  private flags = { colliders: false, boxes: false, wire: false, tiers: false, zones: false };
  private bench!: Benchmark; private wide = false; private gpu = false; private table = h('div', { class: 'bench' }); private rooms = new THREE.Group();
  private lines: THREE.LineSegments | null = null;
  private boxes = new THREE.Group();
  private report = '';
  constructor(private app: App) { this.bench = new Benchmark(app); this.boxes.name = 'dev-boxes'; this.rooms.name = 'dev-zones'; }
  get open(): boolean { return !!this.el; }
  toggle(): void {
    if (this.el) { this.el.remove(); this.el = null; this.app.profiler.measureGpu(false); return; }
    const A = this.app, chk = (k: keyof DevPanel['flags'], n: string) => h('label', {}, h('input', { type: 'checkbox', checked: this.flags[k], onchange: (e: Event) => { this.flags[k] = (e.target as HTMLInputElement).checked; this.apply(); } }), n);
    const sel = h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) void A.teleport(v); } }, h('option', { value: '' }, 'teleport…'), ...A.entries.map((e) => h('option', { value: e.def.id }, `${e.def.wing} / ${t(e.def.title)}`)));
    this.el = h('div', { id: 'dev' }, this.cv, this.pre,
      h('div', { class: 'grid' }, chk('colliders', 'colliders'), chk('boxes', 'bounding boxes'), chk('wire', 'wireframe'), chk('tiers', t(L('уровни активности', 'activity levels'))), chk('zones', t(L('зоны', 'zones'))), h('label', {}, h('input', { type: 'checkbox', checked: this.wide, onchange: (e: Event) => { this.wide = (e.target as HTMLInputElement).checked; this.timer = -1; } }), t(L('подробно', 'detailed'))), h('label', {}, h('input', { type: 'checkbox', checked: this.gpu, onchange: (e: Event) => { const i = e.target as HTMLInputElement; this.gpu = i.checked && A.profiler.measureGpu(true); if (!i.checked) A.profiler.measureGpu(false); if (i.checked && !this.gpu) { i.checked = false; i.disabled = true; } } }), t(L('время видеокарты', 'GPU time'))), h('label', {}, h('input', { type: 'checkbox', checked: A.scheduler.freeze, onchange: (e: Event) => { A.scheduler.freeze = (e.target as HTMLInputElement).checked; } }), 'freeze sims'), h('label', {}, h('input', { type: 'checkbox', checked: A.player.noclip, onchange: (e: Event) => { A.player.fly = A.player.noclip = (e.target as HTMLInputElement).checked; } }), 'noclip')),
      sel, h('div', { class: 'grid', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => void this.testAll() }, t(L('Проверить все экспонаты', 'Test all exhibits'))), h('button', { class: 'btn', onclick: () => A.switchBackend() }, A.backend === 'webgpu' ? 'WebGL 2' : 'WebGPU'),
      h('button', { class: 'btn', onclick: () => void this.measure(false) }, t(L('Замер, 2 минуты', 'Benchmark, 2 min'))), h('button', { class: 'btn', onclick: () => void this.measure(true) }, t(L('Полный замер, 5 минут', 'Full benchmark, 5 min'))),
      h('button', { class: 'btn', onclick: async () => saveJson('paradox-room-profile.json', await A.profiler.report()) }, t(L('Отчёт JSON', 'JSON report')))), this.table);
    if (this.gpu) A.profiler.measureGpu(true); this.timer = -1;
    A.hud.root.append(this.el);
  }
  private apply(): void {
    this.app.scene.traverse((o) => { const m = (o as THREE.Mesh).material as any; if (m && 'wireframe' in m && o.name !== 'dev' && m.wireframe !== this.flags.wire) { m.wireframe = this.flags.wire; m.needsUpdate = true; } }); // the pipeline and the index buffer are other ones
    if (!this.flags.colliders && this.lines) { this.lines.removeFromParent(); this.lines.geometry.dispose(); this.lines = null; }
    this.boxes.clear(); this.boxes.removeFromParent(); this.rooms.clear(); this.rooms.removeFromParent();
    if (this.flags.zones) { this.app.scene.add(this.rooms); for (const z of HALLS) { const b = new THREE.Box3(new THREE.Vector3(...z.min), new THREE.Vector3(...z.max)), l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicNodeMaterial({ depthTest: false, transparent: true })); b.getCenter(l.position); b.getSize(l.scale).multiplyScalar(0.985); l.name = z.id; l.renderOrder = 98; this.rooms.add(l); } }
    if (this.flags.boxes || this.flags.tiers) this.app.scene.add(this.boxes);
  }
  frame(ms: number): void {
    if (!this.el) return; void ms;
    if (this.flags.colliders) this.drawColliders();
    if (this.flags.boxes || this.flags.tiers) this.drawBoxes();
    if (this.flags.zones) { const V = this.app.scheduler.view; for (const l of this.rooms.children as THREE.LineSegments[]) (l.material as THREE.LineBasicNodeMaterial).color.setHex(l.name === V.cell ? 0x7fff9f : V.beams.has(l.name) ? 0xffe07a : 0x4a5a6a); }
    if (++this.timer % (this.wide ? 30 : 12)) return;
    const A = this.app, X = A.profiler, i = A.renderer.info as any, g = this.cv.getContext('2d')!, s = X.sample(), S = A.scheduler, F = A.fast, q = s.frame, f1 = (v: number) => v.toFixed(1);
    g.clearRect(0, 0, 348, 56); g.fillStyle = '#31424d'; g.fillRect(0, 56 - 33.3, 348, 1); g.fillRect(0, 56 - 16.7, 348, 1);
    const cols = 348, per = Math.max(1, Math.ceil((this.wide ? q.frames : 348) / cols)), bar = new Float32Array(cols); X.recent(cols * per, (k, v) => { const c = Math.floor(k / per); bar[c] = Math.max(bar[c], v); });
    bar.forEach((v, k) => { g.fillStyle = v > 34 ? '#e0654f' : v > 20 ? '#ffb24a' : '#7fb79a'; g.fillRect(k, 56 - Math.min(56, v), 1, Math.min(56, v)); });
    const lines = [`${q.fps.toFixed(0)} fps   ${f1(q.mean)} ms   cpu ${f1(s.cpu.mean)} ms   gpu ${X.gpu === null ? '-' : f1(X.gpu) + ' ms'}`, `draw calls ${A.frameStats.calls}   triangles ${(A.frameStats.tris / 1e6).toFixed(2)} M   simulations ${S.activeCount}`,
      `${A.backend}  ${settings.get('quality')}  ${Math.round(A.renderer.domElement.width * A.governor.scale)}x${Math.round(A.renderer.domElement.height * A.governor.scale)}  scale ${Math.round(A.governor.scale * settings.profile.pixelRatio * 100)}%  relief ${A.governor.relief}`];
    if (this.wide) {
      const P = [...F.passes.values()].filter((p) => p.runs), sum = (n: RegExp) => P.filter((p) => n.test(p.name)).reduce((a, p) => [a[0] + p.runs, a[1] + p.draws, a[2] + p.ms], [0, 0, 0]), sh = sum(/shadow/), rf = sum(/reflection|probe/), mem = i.memory ?? {}, v = S.stats, long = X.longTasks.filter((l) => performance.now() - l.at < 30000), drawn = S.entries.filter((e) => e.visible).length;
      lines.push('', '30 s', `median ${f1(q.median)}   p95 ${f1(q.p95)}   p99 ${f1(q.p99)}   max ${f1(q.max)}`, `1% low ${f1(q.low1)} fps   0.1% low ${f1(q.low01)} fps   over 33/50/100 ms  ${q.over33}/${q.over50}/${q.over100}`,
        `long tasks ${long.length}${long.length ? `, longest ${Math.max(...long.map((l) => l.ms)).toFixed(0)} ms` : ''}   memory churn ${s.alloc === null ? '-' : s.alloc.toFixed(0) + ' MB/s'}`, `shaders and pipelines built ${s.shaders}   waiting ${s.waited.toFixed(1)} a frame`, '', 'cpu by part, ms a frame', ...Object.entries(s.parts).map(([k, x]) => `  ${k.padEnd(13)}${x.toFixed(2).padStart(6)}`),
        '', `passes ${P.reduce((a, p) => a + p.runs, 0)}   shadows ${sh[0]} (${sh[1]} draws)   reflections ${rf[0]} (${rf[1]} draws)   portals ${A.portals.rendered}`, `objects drawn ${F.stats.draws}, the short way ${F.stats.fast}; groups left out ${F.stats.skippedGroups}`, `GPU memory known to three.js ${((mem.total ?? 0) / 1048576).toFixed(0)} MB   textures ${mem.textures ?? 0}`,
        '', `exhibits ${S.entries.length}, in view ${drawn}`, `  active ${v.levels[0]}  nearby ${v.levels[1]}  distant ${v.levels[2]}  still ${v.levels[3]}  dormant ${v.levels[4]}`, `  active ${v.active.toFixed(2)} ms, background ${v.background.toFixed(2)} ms, put off ${v.waited}, changes of level ${v.transitions}`, `  zone ${S.view.cell ?? '-'}, sees ${[...S.view.beams.keys()].join(', ')}`,
        '', 'most expensive exhibits, ms a frame', ...X.heaviest().map((e) => `  ${e.id.padEnd(24)}${e.ms.toFixed(2).padStart(6)}  level ${e.level}`));
    }
    const p = A.player.position; lines.push(`pos ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}   ready ${A.entries.filter((e) => e.state === 'ready').length} / ${A.entries.length}`); if (F.errors.size) lines.push(`errors in passes ${[...F.errors.values()].reduce((a, b) => a + b, 0)}`); if (this.report) lines.push(this.report);
    this.pre.textContent = lines.join('\n');
  }
  private async measure(full: boolean): Promise<void> {
    if (this.bench.running) { this.bench.cancel(); return; }
    const r = await this.bench.run(full, (s) => { this.table.replaceChildren(s ? h('p', { class: 'note' }, `${t(L('Идёт замер, не трогайте мышь', 'Measuring, please leave the mouse alone'))}: ${s}`) : ''); });
    this.show(r); (window as any).__paradoxBench = r;
  }
  private show(r: BenchReport): void {
    const f = (v: number) => v.toFixed(1), s = r.setup as any, others = Object.entries(this.bench.saved()).filter(([, x]) => x.made !== r.made);
    const tr = (n: string, x: BenchReport) => { const w = x.parts.find((p) => p.name === 'second walk'); return w ? h('tr', {}, h('td', {}, n), h('td', {}, f(w.frame.fps)), h('td', {}, f(w.frame.p95)), h('td', {}, f(w.frame.p99)), h('td', {}, f(w.frame.low1)), h('td', {}, f(w.cpu.mean))) : null; }, head = (n: string) => h('tr', {}, ...[n, 'fps', 'p95', 'p99', '1%', 'cpu'].map((x) => h('th', {}, x)));
    this.table.replaceChildren(h('p', { class: 'note' }, `${s.backend} ${s.quality} ${s.drawn}, ${s.gpu}${r.complete ? '' : t(L(' (прервано)', ' (stopped)'))}`), h('table', {}, head(t(L('участок', 'part'))), ...r.parts.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, f(p.frame.fps)), h('td', {}, f(p.frame.p95)), h('td', {}, f(p.frame.p99)), h('td', {}, f(p.frame.low1)), h('td', {}, f(p.cpu.mean))))),
      ...(others.length ? [h('p', { class: 'note' }, t(L('Прежние замеры, второй обход', 'Earlier results, second walk'))), h('table', {}, head(''), ...others.map(([n, x]) => tr(n, x)))] : []), h('button', { class: 'btn', onclick: () => saveJson(`paradox-room-benchmark-${s.backend}-${s.quality}.json`, r) }, t(L('Сохранить отчёт', 'Save the report'))));
  }
  private drawColliders(): void {
    const d = this.app.physics.debugLines();
    if (!this.lines) { this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ vertexColors: true, depthTest: false, transparent: true })); this.lines.name = 'dev'; this.lines.frustumCulled = false; this.lines.renderOrder = 99; this.app.scene.add(this.lines); }
    const g = this.lines.geometry, a = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!a || a.array.length !== d.vertices.length) { g.dispose(); this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(d.vertices.slice(), 3)).setAttribute('color', new THREE.BufferAttribute(d.colors.slice(), 4)); } else { a.array.set(d.vertices); a.needsUpdate = true; }
  }
  private drawBoxes(): void {
    const C = [0x7fff9f, 0xffe07a, 0xff9a5a, 0xc07ad8, 0x6688aa]; // active, nearby, distant, still, dormant
    const E = this.app.scheduler.entries;
    while (this.boxes.children.length < E.length) { const b = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicNodeMaterial({ color: 0xffffff })); b.name = 'dev'; this.boxes.add(b); }
    E.forEach((e, k) => { const b = this.boxes.children[k] as THREE.LineSegments; b.position.copy(e.center); b.quaternion.copy(e.exp.root.quaternion); b.scale.copy(e.half).multiplyScalar(2); (b.material as THREE.LineBasicNodeMaterial).color.setHex(this.flags.tiers ? C[e.level] : 0xffffff); });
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
