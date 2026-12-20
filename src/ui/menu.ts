import { h, row, seg, slider } from './dom';
import { L, t } from '../core/i18n';
import { TUNES, type Tune } from '../settings/advanced';
import { settings, PROFILES, type LampMode } from '../settings/settings';
import { CATEGORY } from '../interaction/consoles';
import { HALLS, PLAN } from '../environment/plan';
import type { App } from '../core/app';
import type { Lang, QualityName } from '../core/types';

type Page = 'map' | 'group' | 'settings' | 'keys' | 'about';
const QN: Record<QualityName, [string, string]> = { compatibility: ['Совместимость', 'Compatibility'], performance: ['Производительность', 'Performance'], balanced: ['Баланс', 'Balanced'], high: ['Высокое', 'High'], ultra: ['Ультра', 'Ultra'], cinematic: ['Кино', 'Cinematic'] };

const FMT: Record<string, (v: number) => string> = { pc: (v) => `${Math.round(v * 100)} %`, m: (v) => t(L(`${v} м`, `${v} m`)), hz: (v) => t(L(`${v} Гц`, `${v} Hz`)), ms: (v) => t(L(`${v} мс`, `${v} ms`)), x: (v) => `${+v.toFixed(2)}x`, ev: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`, px: (v) => `${v}` };

export class Menu {
  private el: HTMLElement | null = null;
  page: Page = 'map';
  private kept: Page | null = null; private opened = new Set<number>();
  private floor: 0 | 1 = 0;
  private hall = 'atrium';
  constructor(private app: App, private root: HTMLElement) {}
  get open(): boolean { return !!this.el; }
  toggle(page?: Page): void { if (this.el && (!page || page === this.page)) this.close(); else this.show(page ?? this.page); }
  close(): void { this.el?.remove(); this.el = null; this.app.onMenu(false); }
  show(page: Page): void {
    this.page = page;
    if (!this.el) { const p = this.app.player.position; this.floor = p.y > 4 ? 1 : 0; this.hall = this.app.hall?.id ?? 'atrium'; }
    const top = this.el && this.kept === page ? this.el.querySelector('main')?.scrollTop ?? 0 : 0; this.kept = page;
    this.el?.remove();
    const nav = h('nav', {}, h('h2', {}, t(L('Комната парадоксов', 'The Paradox Room'))),
      ...([['map', L('Карта', 'Map')], ...(this.app.group ? [['group', L('Группа', 'Group')] as const] : []), ['settings', L('Настройки', 'Settings')], ['keys', L('Управление', 'Controls')], ['about', L('О музее', 'About')]] as const).map(([id, n]) => h('button', { 'aria-current': String(id === page), onclick: () => this.show(id) }, t(n))),
      h('button', { onclick: () => { this.close(); this.app.photo.enter(); } }, t(L('Фоторежим', 'Photo mode'))),
      h('div', { class: 'sp' }), h('button', { onclick: () => { this.close(); this.app.lock(); } }, t(L('Вернуться в зал', 'Back to the hall'))));
    const main = h('main', {});
    this[page](main);
    this.el = h('div', { id: 'menu', role: 'dialog', class: page === 'settings' ? 'half' : '' }, nav, main);
    this.root.append(this.el); main.scrollTop = top; this.app.onMenu(true);
  }
  /** Somebody is typing in the menu: do not redraw it under their fingers. */
  busy(): boolean { const a = document.activeElement; return !!this.el && !!a && this.el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); }
  private group(m: HTMLElement): void { if (this.app.groupUI) this.app.groupUI.page(m); else this.show('map'); }
  private map(m: HTMLElement): void {
    const NS = 'http://www.w3.org/2000/svg', s = (n: string, a: Record<string, any>, txt?: string) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; return e; };
    const svg = s('svg', { viewBox: '-37 -25 74 50' }), list = h('div', { class: 'list' }), side = h('div', {});
    const fill = () => {
      const hl = HALLS.find((x) => x.id === this.hall)!;
      const items = this.app.entries.filter((e) => e.def && !e.def.hidden && e.def.wing === hl.id);
      list.replaceChildren(...items.map((e) => h('button', { class: e.state === 'ready' ? '' : 'wait', onclick: () => { this.close(); void this.app.teleport(e.def.id); this.app.lock(); } }, h('i', { style: `background:${CATEGORY[e.def.category].color}` }), t(e.def.title))));
      side.replaceChildren(h('h3', {}, t(hl.name)), list, h('p', { class: 'note' }, h('button', { class: 'btn', onclick: () => { this.close(); this.app.teleportHall(hl.id); this.app.lock(); } }, t(L('Войти в зал', 'Enter the hall')))));
    };
    const draw = () => {
      svg.replaceChildren();
      for (const hl of HALLS) {
        const up = hl.min[1] >= PLAN.galleryY - 0.1, centre = Math.abs(hl.min[0]) <= PLAN.innerX + 0.1 && Math.abs(hl.max[0]) <= PLAN.innerX + 0.1;
        if (!centre && up !== (this.floor === 1)) continue;
        const r = s('rect', { x: hl.min[0], y: hl.min[2], width: hl.max[0] - hl.min[0], height: hl.max[2] - hl.min[2], class: `hall ${hl.id === this.hall ? 'on' : ''}`, 'fill-opacity': 1 });
        r.addEventListener('click', () => { this.hall = hl.id; draw(); fill(); });
        const name = t(hl.name).split(' '), cx = (hl.min[0] + hl.max[0]) / 2, y0 = hl.min[2] + 2.2; svg.append(r);
        const lines: string[] = []; for (const w of name) if (lines.length && (lines[lines.length - 1] + ' ' + w).length < 22) lines[lines.length - 1] += ' ' + w; else lines.push(w);
        lines.forEach((l, i) => svg.append(s('text', { x: cx, y: y0 + i * 1.4 }, l)));
      }
      for (const e of this.app.entries) {
        if (e.def.hidden || (e.at[1] > 4) !== (this.floor === 1)) continue;
        const c = s('circle', { cx: e.at[0], cy: e.at[2], r: 0.55, class: 'pt', style: `fill:${CATEGORY[e.def.category].color}` });
        const ti = s('title', {}, t(e.def.title)); c.append(ti);
        c.addEventListener('click', () => { this.close(); void this.app.teleport(e.def.id); this.app.lock(); }); svg.append(c);
      }
      const p = this.app.player.position; if ((p.y > 4) === (this.floor === 1)) { const a = this.app.player.yaw; svg.append(s('path', { class: 'me', d: 'M0 -1.3 L.8 .9 L0 .45 L-.8 .9 Z', transform: `translate(${p.x} ${p.z}) rotate(${(-a * 180) / Math.PI})` })); }
    };
    draw(); fill();
    m.append(h('div', { class: 'legend' }, ...Object.values(CATEGORY).map((c) => h('span', {}, h('i', { style: `background:${c.color}` }), t(c.name)))),
      h('div', { style: 'margin-bottom:14px' }, seg([{ v: '0', name: t(L('Первый этаж', 'Ground floor')) }, { v: '1', name: t(L('Галереи', 'Galleries')) }], String(this.floor), (v) => { this.floor = +v as 0 | 1; draw(); })),
      h('div', { id: 'map' }, svg as any, side));
  }
  private settings(m: HTMLElement): void {
    const S = settings, hm = (v: number) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.floor((v % 1) * 60)).padStart(2, '0')}`, pc = (v: number) => `${Math.round(v * 100)}%`;
    const num = (name: string, k: any, a: number, b: number, st: number, f: (v: number) => string) => row(name, ...slider(a, b, st, S.get(k as 'fov') as number, f, (v) => S.set(k as 'fov', v), name));
    const yes = (name: string, k: any) => row(name, seg([{ v: '1', name: t(L('Да', 'Yes')) }, { v: '0', name: t(L('Нет', 'No')) }], S.get(k as 'adaptive') ? '1' : '0', (v) => S.set(k as 'adaptive', v === '1')));
    m.append(
      h('h3', {}, t(L('Время и свет', 'Time and light'))),
      num(t(L('Время суток', 'Time of day')), 'timeOfDay', 0, 23.98, 0.05, hm), yes(t(L('Время идёт само', 'Time passes by itself')), 'autoTime'),
      row(t(L('Освещение', 'Lighting')), seg<LampMode>([{ v: 'auto', name: t(L('Само', 'Auto')) }, { v: 'gallery', name: t(L('Полное', 'Full')) }, { v: 'warm', name: t(L('Тёплое', 'Warm')) }, { v: 'dim', name: t(L('Приглушённое', 'Dim')) }, { v: 'off', name: t(L('Выключено', 'Off')) }], S.get('lamps'), (v) => S.set('lamps', v))),
      h('h3', {}, t(L('Изображение', 'Image'))),
      row(t(L('Качество', 'Quality')), (this.preset = h('div', {}))),
      yes(t(L('Подстраивать под скорость', 'Adapt to frame rate')), 'adaptive'), num(t(L('Угол обзора', 'Field of view')), 'fov', 45, 100, 1, (v) => `${v}°`),
      row(t(L('Графический режим', 'Graphics backend')), seg([{ v: 'auto', name: t(L('Сам', 'Auto')) }, { v: 'webgpu', name: 'WebGPU' }, { v: 'webgl2', name: 'WebGL 2' }], S.get('backend'), (v) => { S.set('backend', v as any); this.app.persist(); location.reload(); })),
      h('p', { class: 'note' }, t(L(`Сейчас работает ${this.app.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'}. Смена режима перезагрузит страницу, состояние зала сохранится.`, `Running on ${this.app.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'}. Switching reloads the page; the hall keeps its state.`))),
      this.advanced(),
      h('h3', {}, t(L('Звук', 'Sound'))), num(t(L('Общая громкость', 'Master volume')), 'volMaster', 0, 1, 0.01, pc), num(t(L('Музыка', 'Music')), 'volMusic', 0, 1, 0.01, pc), num(t(L('Звуки зала', 'Hall sounds')), 'volFx', 0, 1, 0.01, pc),
      h('h3', {}, t(L('Движение', 'Movement'))), num(t(L('Чувствительность мыши', 'Mouse sensitivity')), 'sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2)), yes(t(L('Инверсия по вертикали', 'Invert vertical look')), 'invertY'), yes(t(L('Покачивание при ходьбе', 'Head bob')), 'headBob'),
      h('h3', {}, t(L('Прочее', 'Other'))), row(t(L('Язык', 'Language')), seg<Lang>([{ v: 'ru', name: 'Русский' }, { v: 'en', name: 'English' }], S.get('lang'), (v) => { S.set('lang', v); this.show('settings'); })),
      yes(t(L('Режим разработчика', 'Developer mode')), 'dev'), h('p', { class: 'note' }, t(L('Панель с частотой кадров, нагрузкой, самыми тяжёлыми экспонатами и встроенным замером скорости. Включается и клавишей F3. Чтобы нажимать её кнопки на ходу, освободите мышь клавишей Q.', 'A panel with the frame rate, the load, the heaviest exhibits and a built-in speed test. F3 does the same. To press its buttons while walking, free the mouse with Q.'))),
      row(t(L('Сбросить все экспонаты', 'Reset all exhibits')), h('button', { class: 'btn danger', onclick: () => { this.app.resetAll(); this.app.hud.toast(L('Все экспонаты в исходном состоянии', 'All exhibits are back to their initial state')); } }, t(L('Сбросить', 'Reset')))));
  }
  private preset!: HTMLElement;
  /** The presets, and "Custom" once something was changed by hand. */
  private drawPreset(): void {
    const q = settings.get('quality'), list: { v: string; name: string }[] = PROFILES.map((p) => ({ v: p.name, name: t(L(...QN[p.name])) })); if (q === 'custom') list.push({ v: 'custom', name: t(L('Своё', 'Custom')) });
    this.preset.replaceChildren(seg(list, q, (v) => { if (v === 'custom') return; settings.set('quality', v as QualityName); this.show('settings'); }));
  }
  private advanced(): HTMLElement {
    this.drawPreset(); const gpu = this.app.backend === 'webgpu', box = h('div', { class: 'tunes' });
    box.append(h('h3', {}, t(L('Подробные настройки графики', 'Detailed graphics settings'))), h('p', { class: 'note' }, t(L('Любая правка превращает выбранное качество в профиль «Своё». Он сохраняется; чтобы вернуться, выберите готовое качество выше.', 'Any change turns the chosen quality into the profile "Custom". It is remembered; to go back pick a preset above.'))));
    TUNES.forEach((g, i) => {
      const d = h('details', this.opened.has(i) ? { open: true } : {}, h('summary', {}, t(g.title)), ...g.items.map((x) => this.tuneRow(x, gpu)));
      d.addEventListener('toggle', () => { if (d.open) this.opened.add(i); else this.opened.delete(i); }); box.append(d);
    });
    return box;
  }
  private tuneRow(x: Tune, gpu: boolean): HTMLElement {
    const now = settings.profile[x.key] as number | boolean, off = !!x.gpu && !gpu, name = t(x.label), put = (v: number | boolean) => { const was = settings.get('quality'); settings.tune(x.key, v); if (was !== 'custom') this.drawPreset(); };
    const control = x.kind === 'range' ? slider(x.min, x.max, x.step, now as number, FMT[x.fmt ?? 'x'], put, name)
      : x.kind === 'bool' ? [seg([{ v: '1', name: t(L('Да', 'Yes')) }, { v: '0', name: t(L('Нет', 'No')) }], now ? '1' : '0', (v) => put(v === '1'))]
      : [seg(x.options.map((o) => ({ v: String(o.v), name: t(o.name) })), String(now), (v) => put(+v))];
    const r = row(name, ...control, h('small', {}, off ? t(L('Работает только с WebGPU, сейчас включён WebGL 2.', 'Works only with WebGPU; WebGL 2 is running now.')) : t(x.hint)));
    if (off) { r.classList.add('off'); for (const e of r.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')) e.disabled = true; } return r;
  }
  private keys(m: HTMLElement): void {
    const K: [string, string, string][] = [['W A S D', 'Идти', 'Walk'], ['Shift', 'Быстрее', 'Run'], ['Мышь / Mouse', 'Смотреть; без захвата курсора: правая кнопка', 'Look; with a free cursor hold the right button'], ['E / ЛКМ', 'Нажать, повернуть, взять, положить', 'Press, turn, pick up, put down'], ['Колесо / Wheel', 'Крутить ручку или листать табличку; с предметом в руках: ближе и дальше', 'Turn a knob or a plaque page; with an object in hand: nearer and farther'], ['ПКМ / RMB', 'Вертеть предмет в руках', 'Rotate the object in hand'], ['Ctrl', 'Точная настройка ручек', 'Fine knob adjustment'], ['F', 'Свободный полёт (Space вверх, C вниз, N сквозь стены)', 'Free flight (Space up, C down, N through walls)'], ['V', 'Взглянуть изнутри ближайшей установки, если у неё есть камера', 'Look from inside the nearest installation when it has a camera'], ['X', 'Пауза ближайшего экспоната', 'Pause the nearest exhibit'], ['R', 'Сбросить ближайший экспонат', 'Reset the nearest exhibit'], ['[ ]', 'Замедлить и ускорить ближайший экспонат', 'Slow down and speed up the nearest exhibit'], ['L', 'Сменить освещение зала', 'Change hall lighting'], ['T', 'Перевести время на два часа', 'Move the clock two hours'], ['M', 'Карта', 'Map'], ['P', 'Фоторежим', 'Photo mode'], ['Q', 'Освободить курсор, не открывая меню', 'Free the cursor without a menu'], ['H', 'Скрыть подсказки', 'Hide the hints'], ['` / F3', 'Панель разработчика', 'Developer panel']];
    m.append(h('h3', {}, t(L('Управление', 'Controls'))), h('table', { class: 'k' }, ...K.map(([k, ru, en]) => h('tr', {}, h('td', {}, k), h('td', {}, t(L(ru, en)))))));
  }
  private about(m: HTMLElement): void {
    const P = (ru: string, en: string) => h('p', { class: 'note' }, t(L(ru, en)));
    m.append(h('h3', {}, t(L('О музее', 'About'))), P('Здесь нет заданий и правильного маршрута. Почти всё можно трогать: крутить ручки на пультах, сдвигать детали на оптическом столе, брать в руки предметы, заглядывать за обманы зрения.', 'There are no tasks and no right route. Almost everything can be touched: turn the knobs on the consoles, move parts on the optical table, pick things up, walk round the illusions and look behind them.'),
      h('h3', {}, t(L('Цвет точки на табличке', 'The coloured dot on a plaque'))), ...([['exact', 'Формула или алгоритм считается честно, погрешность только численная.', 'The formula or algorithm is really computed; the only error is numerical.'], ['simplified', 'Настоящие уравнения, но с упрощениями: они перечислены на вкладке «Границы».', 'Real equations with simplifications, all listed on the Limits tab.'], ['artistic', 'Образ или аналогия. Красиво и похоже, но считать по нему нельзя.', 'An image or an analogy. It looks right, but do not calculate with it.']] as const).map(([k, ru, en]) => h('div', { class: 'row' }, h('span', {}, h('i', { style: `display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:9px;background:${CATEGORY[k].color}` }), t(CATEGORY[k].name)), h('span', { style: 'grid-column:span 2' }, t(L(ru, en))))),
      h('h3', {}, t(L('Как это сделано', 'How it is made'))), P('Все модели, материалы и звуки рождаются из кода. Ни одной скачанной модели, фотографии или записи. Музей работает без интернета и ничего никуда не отправляет.', 'Every model, material and sound is generated by code. No downloaded models, photographs or recordings. The museum works offline and sends nothing anywhere.'));
  }
}
