import * as THREE from 'three/webgpu';
import { h, row, seg, slider } from '../ui/dom';
import { L, t } from '../core/i18n';
import type { App } from '../core/app';

/** Free camera with lens controls, frozen time and large stills. */
export class PhotoMode {
  active = false;
  fov = 50; roll = 0; exposure = 0; aperture = 0; focus = 3;
  private el: HTMLElement | null = null;
  private back: { p: THREE.Vector3; yaw: number; pitch: number; fly: boolean; noclip: boolean } | null = null;
  private scale = 2;
  private traceBtn: HTMLElement | null = null; private traceNote: HTMLElement | null = null;
  constructor(private app: App) {}
  toggle(): void { if (this.active) this.exit(); else this.enter(); }
  enter(): void {
    if (this.active) return;
    const P = this.app.player; this.active = true; this.fov = this.app.camera.fov; this.roll = 0; this.exposure = 0; this.aperture = 0;
    this.back = { p: P.position.clone(), yaw: P.yaw, pitch: P.pitch, fly: P.fly, noclip: P.noclip };
    P.fly = P.noclip = true; this.app.scheduler.freeze = true; document.body.classList.add('photo'); this.draw();
  }
  exit(): void {
    if (!this.active) return;
    const P = this.app.player, b = this.back!; this.active = false; this.app.tracer?.stop(); this.app.scheduler.freeze = false;
    P.teleport(b.p, b.yaw, b.pitch); P.fly = b.fly; P.noclip = b.noclip; this.app.pipe.setDof(false); this.el?.remove(); this.el = null; document.body.classList.remove('photo');
  }
  redraw(): void { if (this.active) this.draw(); }
  private draw(): void {
    this.el?.remove(); const S = (n: string, a: number, b: number, st: number, v: number, f: (x: number) => string, on: (x: number) => void) => row(n, ...slider(a, b, st, v, f, on, n));
    const act = (n: string, fn: () => void) => h('button', { class: 'btn', onclick: fn }, n);
    this.el = h('div', { id: 'photo' }, h('h3', {}, t(L('Фоторежим', 'Photo mode'))),
      S(t(L('Угол', 'Field of view')), 12, 110, 1, this.fov, (v) => `${v}°`, (v) => { this.fov = v; }),
      S(t(L('Экспозиция', 'Exposure')), -3, 3, 0.05, this.exposure, (v) => v.toFixed(1), (v) => { this.exposure = v; }),
      S(t(L('Размытие', 'Blur')), 0, 8, 0.1, this.aperture, (v) => v.toFixed(1), (v) => { this.aperture = v; this.app.pipe.setDof(v > 0); }),
      S(t(L('Фокус, м', 'Focus, m')), 0, 1, 0.002, Math.sqrt(this.focus / 40), (v) => (v * v * 40).toFixed(2), (v) => { this.focus = Math.max(0.1, v * v * 40); }),
      S(t(L('Наклон', 'Roll')), -45, 45, 0.5, this.roll, (v) => `${v}°`, (v) => { this.roll = v; }),
      row(t(L('Время', 'Time')), seg([{ v: '1', name: t(L('Стоит', 'Frozen')) }, { v: '0', name: t(L('Идёт', 'Runs')) }], this.app.scheduler.freeze ? '1' : '0', (v) => { this.app.scheduler.freeze = v === '1'; })),
      row(t(L('Размер кадра', 'Still size')), seg([{ v: '1', name: '×1' }, { v: '2', name: '×2' }, { v: '3', name: '×3' }], String(this.scale), (v) => { this.scale = +v; const T = this.app.tracer; if (T?.active) { T.scale = this.scale; T.resize(); } })),
      h('div', { class: 'acts' }, act(t(L('Навести на центр', 'Focus on centre')), () => { this.autofocus(); this.draw(); }), act(t(L('Снять', 'Take the shot')), () => void this.shoot()), this.app.tracer ? (this.traceBtn = act('', () => { this.app.tracer!.scale = this.scale; void this.app.tracer!.toggle(); })) : null, act(t(L('Скрыть панель (H)', 'Hide the panel (H)')), () => this.hidePanel()), act(t(L('Выйти (P)', 'Leave (P)')), () => this.exit())),
      this.app.tracer ? (this.traceNote = h('p', { class: 'note', style: 'margin:12px 0 0' })) : null,
      h('p', { class: 'note', style: 'margin:12px 0 0' }, t(L('Камера летает свободно: WASD, Space, C. Правая кнопка мыши: поворот.', 'The camera flies freely: WASD, Space, C. Hold the right mouse button to look.'))));
    this.app.hud.root.append(this.el);
    if (this.app.tracer) { this.app.tracer.onChange = () => this.traceState(); this.traceState(); }
  }
  private traceState(): void {
    const T = this.app.tracer!, n = T.triangles.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
    if (!this.traceNote || !this.traceBtn) return;
    this.traceBtn.textContent = t(T.status === 'off' ? L('Трассировка пути', 'Path tracing') : L('Обычный рендер', 'Normal rendering'));
    this.traceNote.textContent = t({ off: L('Трассировка пути: экспериментальный режим для неподвижных кадров. Лучи считает вычислительный шейдер, без RT-ядер видеокарты.', 'Path tracing is an experimental mode for stills. A compute shader follows the rays, the RT cores of the card are not used.'), gather: L('Собираю геометрию зала…', 'Collecting the geometry of the hall…'), build: L(`Строю дерево объёмов, треугольников: ${n}`, `Building the volume tree, triangles: ${n}`), bake: L('Готовлю материалы и шейдеры…', 'Preparing materials and shaders…'), run: L(`Проходов: ${T.samples}. Стойте неподвижно: шум уходит с каждым проходом.`, `Samples: ${T.samples}. Keep still: the noise fades with every pass.`), done: L(`Готово, проходов: ${T.samples}`, `Finished, samples: ${T.samples}`) }[T.status]);
  }
  hidePanel(): void { this.el?.classList.toggle('hidden'); }
  autofocus(): void {
    const c = this.app.camera, ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(0, 0), c); ray.layers.enableAll(); ray.far = 60;
    const hit = ray.intersectObjects(this.app.scene.children, true).find((i) => i.distance > 0.1 && !((i.object as THREE.Mesh).material as THREE.Material)?.transparent);
    if (hit) this.focus = hit.distance;
  }
  async shoot(): Promise<void> {
    const blob = await this.app.still(this.scale), a = h('a', { href: URL.createObjectURL(blob), download: `paradox-room-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); this.app.hud.toast(L('Снимок сохранён', 'The picture is saved'));
  }
}
