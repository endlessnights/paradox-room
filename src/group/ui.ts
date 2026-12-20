/** Everything a group session shows on screen: the badge, the chat, the invitation card, the page of the menu. Text only through textContent. */
import { L, t } from '../core/i18n';
import type { L10n } from '../core/types';
import type { App } from '../core/app';
import { h, row, seg } from '../ui/dom';
import { MARK_TTLS, type ChatLine, type ErrorCode } from '../../shared/protocol';
import { clock } from './logic';
import { saved } from './net';
import { ERRORS, type Group } from './session';

const copy = async (s: string, app: App, what: L10n) => { try { await navigator.clipboard.writeText(s); app.hud.toast(what, 1.8); } catch { prompt(t(L('Скопируйте вручную', 'Copy it by hand')), s); } };
const TTL_NAME: Record<number, L10n> = { 2: L('2 с', '2 s'), 30: L('30 с', '30 s'), 60: L('60 с', '60 s'), 0: L('до удаления', 'until removed') };
const ROLE = L('Ведущий', 'Leader');

export class GroupUI {
  private badge = h('button', { id: 'gbadge', class: 'hud hidden', onclick: () => this.app.menu.show('group' as any) });
  private chatBox = h('section', { id: 'gchat', class: 'hud hidden', 'aria-label': 'chat' }); private list = h('div', { class: 'list', role: 'log', 'aria-live': 'polite' });
  private input = h('input', { type: 'text', maxlength: '500', placeholder: '', 'aria-label': 'message' }); private more = h('button', { class: 'more hidden', onclick: () => this.scrollDown() });
  private head = h('button', { class: 'head', onclick: () => this.fold(!this.folded) }); private folded = false; private unread = 0;
  private app: App; private g: Group;
  /** What went wrong the last time a room was created or joined, for the page of the menu. */
  problem: L10n | null = null;

  constructor(app: App, g: Group) {
    this.app = app; this.g = g;
    const form = h('form', { onsubmit: (e: Event) => { e.preventDefault(); this.g.say(this.input.value); this.input.value = ''; } }, this.input);
    this.chatBox.append(this.head, this.list, this.more, form); app.hud.root.append(this.badge, this.chatBox);
    this.input.addEventListener('keydown', (e) => { if (e.code === 'Escape') { this.input.blur(); e.stopPropagation(); } });
    this.list.addEventListener('scroll', () => { if (this.atBottom()) this.more.classList.add('hidden'); });
    g.events.on('change', () => this.refresh()); g.events.on('chat', (m) => this.line(m, true));
    g.events.on('ended', (why) => this.ended(why)); g.events.on('error', (c) => { if (!g.room) { this.problem = ERRORS[c]; this.refresh(); } });
    this.refresh();
  }

  // ------------------------------------------------------------------ badge and chat
  private refresh(): void {
    const g = this.g, on = !!g.room; this.badge.classList.toggle('hidden', !on && g.net !== 'connecting'); this.chatBox.classList.toggle('hidden', !on);
    if (on) {
      const r = g.room!, net = g.net === 'online' ? '' : g.net === 'connecting' ? t(L(' · подключаюсь…', ' · connecting…')) : t(L(' · нет связи, переподключаюсь', ' · offline, reconnecting'));
      const lines: string[] = [`${g.lead ? '★' : '●'} ${r.title} · ${r.count}/${r.max}${net}`];
      if (g.guest) lines.push(r.leadOn ? t(r.set.mode === 'demo' ? L('Демонстрация ведущего', 'Leader’s demonstration') : L('Самостоятельное изучение', 'Exploring on your own')) : t(L('Ведущий не в сети', 'The leader is offline')));
      if (g.pointer) lines.push(t(L('Указка: щелчок ставит метку · Del убирает · G выключает', 'Pointer: click places a mark · Del removes · G off')));
      this.badge.replaceChildren(...lines.map((s, i) => h(i ? 'small' : 'span', {}, s))); this.badge.classList.toggle('warn', g.net !== 'online' || (g.guest && !r.leadOn));
      this.input.placeholder = t(L('Сообщение группе, Enter — отправить', 'Message to the group, Enter to send'));
      if (this.list.childElementCount !== g.chat.length) { this.list.replaceChildren(); for (const m of g.chat) this.line(m, false); this.scrollDown(); }
      this.drawHead();
    } else if (g.net === 'connecting') this.badge.replaceChildren(h('span', {}, t(L('Подключаюсь к группе…', 'Joining the group…'))));
    if (this.app.menu.open && (this.app.menu.page as string) === 'group' && !this.app.menu.busy()) this.app.menu.show('group' as any);
  }
  private drawHead(): void { this.head.replaceChildren(h('span', {}, t(L('Чат группы', 'Group chat'))), ...(this.unread ? [h('b', {}, String(this.unread))] : []), h('i', {}, this.folded ? '▴' : '▾')); }
  private atBottom(): boolean { const l = this.list; return l.scrollTop + l.clientHeight >= l.scrollHeight - 24; }
  private scrollDown(): void { this.list.scrollTop = this.list.scrollHeight; this.more.classList.add('hidden'); }
  /** One message: time in this visitor's own zone, the author, the leader marked. */
  private line(m: ChatLine, live: boolean): void {
    const stick = this.atBottom(), lead = m.role === 'lead', el = h('p', { class: lead ? 'lead' : '' }, h('time', { datetime: new Date(m.ts).toISOString() }, clock(m.ts)), ' ', h('b', {}, m.name + (lead ? ` [${t(ROLE)}]` : '')), ': ', m.text);
    this.list.append(el); while (this.list.childElementCount > 200) this.list.firstElementChild!.remove();
    if (!live) return; if (stick || m.by === this.g.me?.id) this.scrollDown(); else { this.more.textContent = t(L('↓ новые сообщения', '↓ new messages')); this.more.classList.remove('hidden'); }
    if (m.by !== this.g.me?.id && (this.folded || document.activeElement !== this.input)) { if (this.folded) { this.unread++; this.drawHead(); } this.app.hud.toast(`${m.name}: ${m.text.length > 60 ? m.text.slice(0, 57) + '…' : m.text}`, 3); }
  }
  fold(on: boolean): void { this.folded = on; this.chatBox.classList.toggle('folded', on); if (!on) { this.unread = 0; this.scrollDown(); } this.drawHead(); }
  /** Enter: write in the chat. The view lets go of the mouse while typing. */
  focusChat(): boolean { if (!this.g.room) return false; this.fold(false); document.exitPointerLock(); setTimeout(() => this.input.focus(), 0); return true; }

  // ------------------------------------------------------------------ cards
  private ended(why: L10n): void {
    const box = h('div', { class: 'gmodal' }, h('div', {}, h('h3', {}, t(L('Занятие завершено', 'The session is over'))), h('p', {}, t(why)), h('button', { class: 'btn', onclick: () => { box.remove(); this.app.lock(); } }, t(L('Продолжить самостоятельно', 'Explore on your own')))));
    document.exitPointerLock(); this.app.hud.root.append(box); this.refresh();
  }
  /** The card on the loading screen when the page was opened by an invitation. Calls `go` when the visitor is ready to enter. */
  async invite(room: string, go: () => void): Promise<HTMLElement> {
    const g = this.g, card = h('div', { id: 'ginvite' });
    if (saved(room)) { const s = saved(room)!; card.append(h('p', {}, t(L(`Возвращаю вас в занятие как «${s.name}»`, `Taking you back into the session as “${s.name}”`))), h('button', { id: 'enter', onclick: () => { g.resume(room); go(); } }, t(L('Продолжить', 'Continue'))), h('button', { class: 'link', onclick: () => { card.replaceWith(this.form(room, go)); } }, t(L('Войти под другим именем', 'Join under another name')))); return card; }
    return this.form(room, go);
  }
  private form(room: string, go: () => void): HTMLElement {
    const g = this.g, card = h('div', { id: 'ginvite' }), msg = h('p', { class: 'err', 'aria-live': 'polite' }), name = h('input', { type: 'text', maxlength: '32', autocomplete: 'nickname', placeholder: t(L('Ваше имя', 'Your name')), 'aria-label': t(L('Ваше имя', 'Your name')) }), code = h('input', { type: 'password', maxlength: '8', autocomplete: 'off', placeholder: t(L('Код ведущего (необязательно)', 'Leader code (optional)')), 'aria-label': t(L('Код ведущего', 'Leader code')) });
    const solo = h('button', { class: 'link', onclick: () => { history.replaceState(null, '', location.pathname.replace(/room\/[A-Za-z0-9]{8}\/?$/, '')); go(); } }, t(L('Изучать музей самостоятельно', 'Explore the museum on your own')));
    const join = h('button', { id: 'enter', type: 'submit' }, t(L('Подключиться', 'Join')));
    const f = h('form', { onsubmit: (e: Event) => { e.preventDefault(); const n = name.value.trim(); if (!n) { msg.textContent = t(ERRORS.bad_name); name.focus(); return; } msg.textContent = ''; join.disabled = true; let off = () => {}; const done = (err: ErrorCode | null) => { off(); join.disabled = false; if (err) { msg.textContent = t(ERRORS[err]); return; } go(); }; const a = g.events.on('change', () => { if (g.room) done(null); }), b = g.events.on('error', (c) => { if (!g.room) done(c); }); off = () => { a(); b(); }; g.join(room, n, code.value); } }, name, code, join);
    card.append(h('p', {}, t(L('Загружаю приглашение…', 'Loading the invitation…'))));
    void g.info(room).then((r) => {
      if (r.status !== 200 || !r.body) { card.replaceChildren(h('p', { class: 'err' }, t(r.status === 0 ? L('Сервер групповых занятий недоступен.', 'The group server cannot be reached.') : ERRORS.no_room)), solo); return; }
      const i = r.body; card.replaceChildren(h('h2', {}, i.title), h('p', {}, t(L(`Ведущий: ${i.lead}${i.leadOn ? '' : ' (не в сети)'} · участников ${i.count}/${i.max}`, `Leader: ${i.lead}${i.leadOn ? '' : ' (offline)'} · ${i.count}/${i.max} people`))), i.full ? h('p', { class: 'err' }, t(ERRORS.room_full)) : f, msg, h('p', { class: 'small' }, t(L('Код ведущего нужен только самому ведущему, чтобы вернуть управление на другом устройстве.', 'The leader code is only for the leader, to take the room back on another device.'))), solo);
      setTimeout(() => name.focus(), 50);
    });
    return card;
  }

  // ------------------------------------------------------------------ the page of the menu
  page(m: HTMLElement): void {
    const g = this.g, app = this.app, btn = (label: L10n, on: () => void, cls = 'btn') => h('button', { class: cls, onclick: on }, t(label)), yes = (v: boolean, on: (v: boolean) => void) => seg([{ v: '1', name: t(L('Да', 'Yes')) }, { v: '0', name: t(L('Нет', 'No')) }], v ? '1' : '0', (x) => on(x === '1'));
    if (!g.room) {
      const name = h('input', { type: 'text', maxlength: '32', class: 'field', placeholder: t(L('например, Анна Сергеевна', 'e.g. Ms Smith')) }), title = h('input', { type: 'text', maxlength: '64', class: 'field', placeholder: t(L('например, Физика, 9 «Б»', 'e.g. Physics, year 9')) }), msg = h('p', { class: 'note err' }, this.problem ? t(this.problem) : '');
      const go = h('button', { class: 'btn', type: 'submit' }, t(L('Создать комнату', 'Create the room')));
      m.append(h('h3', {}, t(L('Групповое занятие', 'Group session'))),
        h('p', { class: 'note' }, t(L('Проведите занятие в музее: до 48 человек вместе с вами. Регистрация не нужна. Участники видят, где вы, ваши метки указкой и то, как вы меняете экспонаты; физика у каждого считается на его компьютере.', 'Hold a lesson in the museum: up to 48 people including you. No sign-up. Participants see where you are, the marks of your pointer and how you change the exhibits; the physics runs on everybody’s own computer.'))),
        g.net === 'connecting' ? h('p', { class: 'note' }, t(L('Подключаюсь…', 'Connecting…'))) : h('form', { class: 'gform', onsubmit: async (e: Event) => { e.preventDefault(); go.disabled = true; this.problem = null; const err = await g.create(name.value, title.value); go.disabled = false; if (err) { this.problem = ERRORS[err]; msg.textContent = t(this.problem); } } }, row(t(L('Ваше имя', 'Your name')), name), row(t(L('Название занятия', 'Session title')), title), h('p', {}, go)), msg,
        h('p', { class: 'note' }, t(L('Чтобы присоединиться к чужому занятию, откройте ссылку-приглашение.', 'To join somebody else’s session, open their invitation link.'))));
      return;
    }
    const r = g.room, status = g.net === 'online' ? '' : t(L(' · нет связи', ' · offline'));
    m.append(h('h3', {}, r.title), h('p', { class: 'note' }, `${t(L('Участников в сети', 'People online'))}: ${r.count}/${r.max}${status}`));
    if (g.lead) {
      if (g.fresh) m.append(h('div', { class: 'gcode' }, h('p', {}, t(L('Комната создана. Отправьте участникам ссылку:', 'The room is ready. Send this link to the participants:'))), h('p', {}, h('code', {}, g.fresh.invite), ' ', btn(L('Копировать ссылку', 'Copy the link'), () => copy(g.fresh!.invite, app, L('Ссылка скопирована', 'Link copied')))),
        h('p', {}, t(L('Код ведущего: ', 'Leader code: ')), h('code', { class: 'big' }, g.fresh.code), ' ', btn(L('Копировать код', 'Copy the code'), () => copy(g.fresh!.code, app, L('Код скопирован', 'Code copied')))),
        h('p', { class: 'warn' }, t(L('Код возвращает права ведущего на другом устройстве или после очистки браузера. Сохраните его и не передавайте ученикам. Повторно он не показывается.', 'The code gives the leader’s rights back on another device or after the browser data is cleared. Keep it and do not give it to the students. It is not shown again.')))));
      else m.append(h('p', {}, btn(L('Копировать приглашение', 'Copy the invitation'), () => copy(g.inviteUrl, app, L('Ссылка скопирована', 'Link copied')))));
      m.append(h('h3', {}, t(L('Настройки', 'Settings'))),
        row(t(L('Группа переходит вслед за ведущим', 'The group follows the leader')), yes(r.set.auto, (v) => g.settings({ auto: v }))),
        row(t(L('Экспонаты', 'Exhibits')), seg([{ v: 'demo', name: t(L('Демонстрация', 'Demonstration')) }, { v: 'explore', name: t(L('Самостоятельно', 'On their own')) }], r.set.mode, (v) => g.settings({ mode: v as 'demo' | 'explore' }))),
        h('p', { class: 'note' }, t(r.set.mode === 'demo' ? L('Участники видят все ваши изменения параметров, пуски и сбросы, но сами пульты не трогают.', 'Participants see every change you make to parameters, starts and resets, but cannot touch the controls.') : L('Участники меняют экспонаты у себя, другие этого не видят. При возврате к демонстрации всё вернётся к вашим настройкам.', 'Participants change the exhibits for themselves only. Back in demonstration, everything returns to your settings.'))),
        row(t(L('Метка указки живёт', 'A pointer mark lives')), seg(MARK_TTLS.map((v) => ({ v: String(v), name: t(TTL_NAME[v]) })), String(r.set.ttl), (v) => g.settings({ ttl: +v }))),
        h('h3', {}, t(L('Указка', 'Pointer'))), h('p', { class: 'acts' }, btn(g.pointer ? L('Выключить указку (G)', 'Switch the pointer off (G)') : L('Включить указку (G)', 'Switch the pointer on (G)'), () => { g.setPointer(!g.pointer); if (g.pointer) { app.menu.close(); app.lock(); } }), btn(L('Убрать мою метку', 'Remove my mark'), () => g.unmark('me')), btn(L('Очистить метки участников', 'Clear the participants’ marks'), () => g.unmark('guests'))));
      if (g.asks.length) m.append(h('h3', {}, t(L('Просят указку', 'Asking for the pointer'))), ...g.asks.map((a) => row(a.name, h('div', { class: 'acts' }, btn(L('Разрешить', 'Allow'), () => g.allow(a.id, true)), btn(L('Отклонить', 'Decline'), () => g.allow(a.id, false))))));
      const people = g.members.filter((x) => x.role === 'guest').sort((a, b) => Number(b.on) - Number(a.on) || a.name.localeCompare(b.name));
      m.append(h('h3', {}, `${t(L('Участники', 'Participants'))} (${people.length})`), ...(people.length ? people.map((x) => h('div', { class: 'row gm' }, h('span', {}, h('i', { class: x.on ? 'on' : 'off', title: t(x.on ? L('в сети', 'online') : L('не в сети', 'offline')) }), x.name), h('div', { class: 'acts' }, btn(x.perm ? L('Забрать указку', 'Take the pointer') : L('Дать указку', 'Give the pointer'), () => g.allow(x.id, !x.perm)), btn(L('Отключить', 'Remove'), () => { if (confirm(t(L(`Отключить ${x.name} от занятия?`, `Remove ${x.name} from the session?`)))) g.kick(x.id); }, 'btn danger')), h('small', {}, t(x.on ? L('в сети', 'online') : L('не в сети', 'offline'))))) : [h('p', { class: 'note' }, t(L('Пока никого. Отправьте приглашение.', 'Nobody yet. Send the invitation.')))]),
        h('h3', {}, t(L('Завершение', 'Ending'))), h('p', { class: 'acts' }, btn(L('Завершить занятие для всех', 'End the session for everybody'), () => { if (confirm(t(L('Завершить занятие? Все участники будут отключены, ссылка и код перестанут работать.', 'End the session? Everybody is disconnected, the link and the code stop working.')))) g.end(); }, 'btn danger'), btn(L('Выйти, оставив комнату', 'Leave, keeping the room'), () => g.leave())),
        h('p', { class: 'note' }, t(L('Комната живёт, пока в ней кто-то есть, и ещё 5 минут после ухода последнего. Вернуться можно по ссылке с кодом ведущего.', 'The room lives while anybody is in it and five more minutes after the last one leaves. Come back by the link with the leader code.'))));
      return;
    }
    m.append(h('p', {}, `${t(L('Ведущий', 'Leader'))}: ${r.lead} · ${t(r.leadOn ? L('в сети', 'online') : L('не в сети', 'offline'))}`), h('p', { class: 'note' }, t(r.set.mode === 'demo' ? L('Идёт демонстрация: вы видите, как ведущий меняет экспонаты. Ходить и смотреть можно свободно.', 'A demonstration is on: you see how the leader changes the exhibits. Walk and look around freely.') : L('Самостоятельное изучение: меняйте экспонаты, другие этого не увидят.', 'Exploring on your own: change the exhibits, nobody else will see it.'))),
      h('p', { class: 'acts' }, btn(L('Телепортироваться к ведущему', 'Teleport to the leader'), () => { app.menu.close(); g.toLeader(); app.lock(); })),
      h('h3', {}, t(L('Указка', 'Pointer'))),
      g.perm ? h('p', { class: 'acts' }, btn(g.pointer ? L('Выключить указку (G)', 'Switch the pointer off (G)') : L('Включить указку (G)', 'Switch the pointer on (G)'), () => { g.setPointer(!g.pointer); if (g.pointer) { app.menu.close(); app.lock(); } }), btn(L('Убрать мою метку', 'Remove my mark'), () => g.unmark('me')))
        : h('p', { class: 'acts' }, g.asked ? h('span', { class: 'note' }, t(L('Запрос отправлен, ждём ответа ведущего', 'Request sent, waiting for the leader'))) : btn(L('Попросить указку', 'Ask for the pointer'), () => g.ask())),
      h('h3', {}, t(L('Выход', 'Leaving'))), h('p', { class: 'acts' }, btn(L('Покинуть занятие', 'Leave the session'), () => { if (confirm(t(L('Покинуть занятие?', 'Leave the session?')))) g.leave(); }, 'btn danger')));
  }
}
