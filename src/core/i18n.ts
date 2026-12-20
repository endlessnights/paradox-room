import { Emitter } from './events';
import type { L10n, Lang } from './types';

export const i18nEvents = new Emitter<{ change: Lang }>();
let current: Lang = 'ru';

export const getLang = (): Lang => current;
export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  i18nEvents.emit('change', lang);
}
export const t = (s: L10n | string | undefined): string => (s === undefined ? '' : typeof s === 'string' ? s : s[current]);
/** Shorthand constructor: L('Русский', 'English'). */
export const L = (ru: string, en: string): L10n => ({ ru, en });
