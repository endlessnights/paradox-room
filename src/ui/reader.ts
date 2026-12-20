import { h } from './dom';
import { L, t } from '../core/i18n';
import { CATEGORY } from '../interaction/consoles';
import type { ExperimentDef } from '../core/types';

/** The plaque, enlarged. Walking away closes it. */
export class Reader {
  private el: HTMLElement | null = null;
  constructor(private root: HTMLElement) {}
  get open(): boolean { return !!this.el; }
  close(): void { this.el?.remove(); this.el = null; }
  show(d: ExperimentDef): void {
    this.close(); const c = d.card, P = (name: [string, string], text: string, cls = '') => h('section', { class: cls }, h('h4', {}, t(L(...name))), ...text.split('\n').map((x) => h('p', {}, x)));
    this.el = h('article', { id: 'reader' }, h('h3', {}, t(d.title)), h('p', { class: 'cat', style: `--c:${CATEGORY[d.category].color}` }, t(CATEGORY[d.category].name)), h('p', { class: 'lead' }, t(c.summary)),
      P(['Что можно менять', 'What you can change'], t(c.change)), P(['За чем следить', 'What to watch'], t(c.observe)), c.math ? P(['Модель', 'Model'], t(c.math), 'math') : null, P(['Границы модели', 'Limits of the model'], t(c.limits)));
    this.root.append(this.el);
  }
}
