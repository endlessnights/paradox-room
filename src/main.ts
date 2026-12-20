import './ui/style.css';
import { App } from './core/app';
import { h } from './ui/dom';
import { L, setLang, t } from './core/i18n';
import { settings } from './settings/settings';
import { mountTestApi } from './debug/testApi';
import { inviteRoom } from './group/net';

setLang((new URLSearchParams(location.search).get('lang') as any) ?? settings.get('lang'));
const bar = h('i'), note = h('p', { 'aria-live': 'polite' }), slot = h('div', { style: 'min-height:56px' });
const loader = h('div', { id: 'loader' }, h('h1', {}, t(L('Комната парадоксов', 'The Paradox Room'))), h('p', {}, t(L('Зал, где можно потрогать то, чего не может быть.', 'A hall where you can touch what cannot be.'))), h('div', { class: 'bar' }, bar), note, slot);
document.body.append(loader);
const fail = (e: unknown) => { console.error(e); note.className = 'err'; note.textContent = `${t(L('Не удалось запустить зал. Нужен браузер с WebGPU или WebGL 2: свежие Chrome, Edge, Firefox или Safari.', 'The hall could not start. It needs a browser with WebGPU or WebGL 2: a recent Chrome, Edge, Firefox or Safari.'))}\n${String((e as Error)?.message ?? e)}`; };
document.addEventListener('paradox-lost', () => { loader.classList.remove('gone'); document.body.append(loader); note.className = 'err'; note.textContent = t(L('Видеокарта перезапустилась. Состояние зала сохранено.', 'The graphics card restarted. The hall state is saved.')); slot.replaceChildren(h('button', { id: 'enter', onclick: () => location.reload() }, t(L('Открыть зал снова', 'Reopen the hall')))); });

const app = new App();
mountTestApi(app);
app.init(document.getElementById('view') as HTMLCanvasElement, (k, s) => { bar.style.width = `${k * 100}%`; note.textContent = s; }).then(() => {
  const enter = () => { app.start(); loader.classList.add('gone'); setTimeout(() => loader.remove(), 1200); if (!app.group?.active) app.visits?.start(); };
  const room = inviteRoom();
  const auto = new URLSearchParams(location.search).has('auto');
  // an invitation: the room, the leader, a name, then straight into the session
  if (room && app.groupUI && !auto) { void app.groupUI.invite(room, enter).then((card) => slot.replaceChildren(card)); return; }
  if (auto || app.solo) { loader.remove(); if (room) app.group?.resume(room); return; }
  const b = h('button', { id: 'enter', onclick: enter }, t(L('Войти', 'Enter'))); slot.replaceChildren(b); b.focus();
}, fail);
