// Writes docs/EXHIBITS.md from the code itself: node tools/registry.mjs <webgpu.json> <webgl2.json>   (results of tools/test-all.mjs; dev server on 5417)
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const [gpu, gl] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, 'utf8')));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] }), p = await b.newPage();
await p.goto('http://localhost:5417/?fresh&auto&solo=mug'); await p.waitForFunction(() => window.paradox?.ready(), null, { timeout: 60000 });
const list = await p.evaluate(() => window.paradox.app.catalogue.map((d) => ({ id: d.id, wing: d.wing, title: d.title, category: d.category, change: d.card.change.ru, limits: d.card.limits.ru })));
const halls = await p.evaluate(async () => (await import('/src/environment/plan.ts')).HALLS.map((h) => ({ id: h.id, name: h.name }))); await b.close();
const CAT = { exact: 'точная', simplified: 'упрощённая', artistic: 'художественная' }, cell = (s) => s.replace(/\|/g, '\\|').replace(/\n+/g, ' ');
const res = (r) => (!r ? 'не проверялся' : r.ok ? 'пройден' : 'ОШИБКА'), n = (c) => list.filter((e) => e.category === c).length, good = (R) => list.filter((e) => R?.[e.id]?.ok).length;
let s = `# Реестр установок

Файл собран из кода командой \`node tools/registry.mjs\`: тексты взяты с научных карточек самих экспонатов, столбцы проверки из прогона \`node tools/test-all.mjs\`.

Всего установок: **${list.length}**. Точная модель: ${n('exact')}, упрощённая симуляция: ${n('simplified')}, художественная визуализация: ${n('artistic')}.
Самотест пройден: WebGPU ${good(gpu)} из ${list.length}, WebGL2 ${good(gl)} из ${list.length}.

Самотест собирает экспонат в настоящем браузере, крутит каждый параметр по всему диапазону, нажимает каждую кнопку, делает паузу и сброс и ловит исключения, ошибки шейдеров и сообщения об ошибках в консоли. Он не проверяет числа на правдоподобие (это делают модульные тесты), не оценивает внешний вид (для этого снимки) и не таскает предметы мышью.

Статических макетов среди установок нет. Подробности о моделях и честных пределах: \`docs/wings/<зал>.md\`.
`;
for (const h of halls) {
  const L = list.filter((e) => e.wing === h.id); if (!L.length) continue;
  s += `\n## ${h.name.ru} (\`${h.id}\`, ${L.length})\n\n| Установка | Модель | Что можно менять | Пределы | WebGPU | WebGL2 |\n| --- | --- | --- | --- | --- | --- |\n`;
  for (const e of L) { const pic = ['jpg', 'png'].map((x) => `screenshots/${e.wing}/${e.id}.${x}`).find((f) => existsSync(`docs/${f}`)), t = `**${cell(e.title.ru)}** (${cell(e.title.en)})`; s += `| ${pic ? `[${t}](${pic})` : t}<br>\`${e.id}\` | ${CAT[e.category] ?? e.category} | ${cell(e.change)} | ${cell(e.limits)} | ${res(gpu?.[e.id])} | ${res(gl?.[e.id])} |\n`; }
}
writeFileSync('docs/EXHIBITS.md', s); console.log(list.length, 'installations', list.filter((e) => !CAT[e.category]).map((e) => e.category), 'without picture:', list.filter((e) => !['jpg', 'png'].some((x) => existsSync(`docs/screenshots/${e.wing}/${e.id}.${x}`))).map((e) => `${e.wing}/${e.id}`).join(' '));
