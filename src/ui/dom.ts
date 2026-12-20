type Child = Node | string | null | undefined | false;
/** Minimal hyperscript. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v; else if (v === false || v === undefined || v === null) continue;
    else if (k in e && typeof v !== 'string') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
export function seg<T extends string>(options: { v: T; name: string }[], value: T, on: (v: T) => void): HTMLElement {
  const box = h('div', { class: 'seg', role: 'group' });
  const draw = (cur: T) => { box.replaceChildren(...options.map((o) => h('button', { 'aria-pressed': String(o.v === cur), onclick: () => { draw(o.v); on(o.v); } }, o.name))); };
  draw(value); return box;
}
export function slider(min: number, max: number, step: number, value: number, fmt: (v: number) => string, on: (v: number) => void, name: string): [HTMLInputElement, HTMLOutputElement] {
  const out = h('output', {}, fmt(value)), i = h('input', { type: 'range', 'aria-label': name });
  i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(value);
  i.addEventListener('input', () => { out.textContent = fmt(+i.value); on(+i.value); });
  return [i, out];
}
export const row = (name: string, ...kids: Child[]): HTMLElement => h('div', { class: 'row' }, h('span', {}, name), ...kids);
