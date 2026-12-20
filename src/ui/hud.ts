import { h } from './dom';
import { L, t, i18nEvents } from '../core/i18n';
import type { L10n } from '../core/types';
import type { Interactable } from '../interaction/interaction';

const KEYS: [string, L10n][] = [
  ['WASD', L('идти', 'walk')], ['Shift', L('быстрее', 'run')], ['F', L('полёт', 'fly')], ['E / ЛКМ', L('взять, нажать', 'pick up, press')], ['M', L('карта', 'map')], ['P', L('фото', 'photo')], ['Tab', L('меню', 'menu')],
];
export class Hud {
  readonly root = document.getElementById('ui')!;
  private reticle = h('div', { id: 'reticle', class: 'hud' });
  private hint = h('div', { id: 'hint', class: 'hud' });
  private place = h('div', { id: 'place', class: 'hud' });
  private toastEl = h('div', { id: 'toast', class: 'hud', role: 'status' });
  private keys = h('div', { id: 'keys', class: 'hud' });
  private placeTimer = 0; private toastTimer = 0; private keysTimer = 0;
  private hover: Interactable | null = null;

  constructor() { this.root.append(this.reticle, this.hint, this.place, this.toastEl, this.keys); this.drawKeys(); i18nEvents.on('change', () => { this.drawKeys(); this.setHover(this.hover); }); }
  private drawKeys(): void { this.keys.replaceChildren(...KEYS.flatMap(([k, d]) => [h('b', {}, t({ ru: k, en: k.replace('ЛКМ', 'LMB') })), h('span', {}, t(d))])); }
  /** Shows the key list for a while. */
  showKeys(sec: number): void { this.keysTimer = sec; this.keys.style.opacity = '1'; }
  setHover(i: Interactable | null): void {
    this.hover = i;
    this.reticle.className = `hud ${i ? `on ${i.cursor}` : ''}`;
    const s = i ? t(typeof i.hint === 'function' ? i.hint() : i.hint) : '';
    if (s) this.hint.textContent = s;
    this.hint.classList.toggle('on', !!s);
  }
  moveReticle(x: number | null, y = 0): void { for (const e of [this.reticle, this.hint]) e.style.left = x === null ? '50%' : `${x}px`; this.reticle.style.top = x === null ? '50%' : `${y}px`; this.hint.style.top = x === null ? 'calc(50% + 30px)' : `${y + 30}px`; }
  showPlace(name: L10n, sub?: L10n): void { this.place.replaceChildren(t(name), sub ? h('small', {}, t(sub)) : ''); this.place.classList.add('on'); this.placeTimer = 4; }
  toast(s: L10n | string, sec = 2.4): void { this.toastEl.textContent = t(s); this.toastEl.classList.add('on'); this.toastTimer = sec; }
  setVisible(on: boolean): void { this.root.parentElement!.toggleAttribute('data-hud', on); for (const e of this.root.querySelectorAll<HTMLElement>('.hud')) e.style.visibility = on ? '' : 'hidden'; }
  update(dt: number): void {
    if (this.placeTimer > 0 && (this.placeTimer -= dt) <= 0) this.place.classList.remove('on');
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.toastEl.classList.remove('on');
    if (this.keysTimer > 0 && (this.keysTimer -= dt) <= 0) this.keys.style.opacity = '0';
  }
}
