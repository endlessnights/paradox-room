import { test, expect, type Page } from '@playwright/test';

// Two visitors in one room: needs the group server of playwright.config.ts (port 8787).
const Q = 'solo=pendulum-wave,foucault&t=15&server=http://127.0.0.1:8787';
const ready = (p: Page) => p.waitForFunction(() => (window as any).paradox?.ready?.(), null, { timeout: 120_000 });
const errors = (p: Page) => { const e: string[] = []; p.on('pageerror', (x) => e.push(String(x))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) e.push(m.text()); }); return e; };

test('leader and participant: invitation, following, demonstration, pointer, chat, end', async ({ browser }) => {
  const A = await (await browser.newContext({ timezoneId: 'Europe/Belgrade' })).newPage(), ea = errors(A);
  await A.goto(`/?fresh&auto&${Q}`); await ready(A);
  await A.evaluate(() => (window as any).paradox.app.menu.show('group'));
  await A.locator('#menu input.field').nth(0).fill('Alex'); await A.locator('#menu input.field').nth(1).fill('Физика'); await A.locator('#menu form.gform button[type=submit]').click();
  await expect(A.locator('#menu .gcode code.big')).toHaveText(/^[2-9A-HJ-NP-Z]{6}$/);
  const room = await A.evaluate(() => (window as any).paradox.app.group.room.id);
  await A.evaluate(() => { const P = (window as any).paradox; P.app.menu.close(); P.teleport('pendulum-wave'); });

  const B = await (await browser.newContext({ timezoneId: 'Asia/Tokyo' })).newPage(), eb = errors(B);
  await B.goto(`/room/${room}?fresh&${Q}`); await B.locator('#ginvite input').first().fill('Anna'); await B.locator('#ginvite button#enter').click(); await ready(B);
  await B.waitForFunction(() => (window as any).paradox.app.group.room && (window as any).paradox.app.hall?.id === 'waves');

  await A.evaluate(() => (window as any).paradox.teleport('foucault'));
  await B.waitForFunction(() => (window as any).paradox.app.hall?.id === 'lounge', null, { timeout: 20_000 });
  await A.evaluate(() => (window as any).paradox.set('foucault', 'lat', 90));
  await B.waitForFunction(() => (window as any).paradox.get('foucault', 'lat') === 90);

  await A.evaluate(() => { const P = (window as any).paradox, A = P.app, T = P.THREE; A.group.setPointer(true); const o = new T.Vector3(); A.camera.getWorldPosition(o); const d = new T.Vector3(); A.camera.getWorldDirection(d); A.group.place(new T.Ray(o, d)); });
  await B.waitForFunction(() => (window as any).paradox.app.group.markCount === 1);
  await B.evaluate(() => (window as any).paradox.app.group.say('Почему?')); await A.waitForFunction(() => (window as any).paradox.app.group.chat.length === 1);

  await A.evaluate(() => (window as any).paradox.app.group.end()); await expect(B.locator('.gmodal')).toBeVisible();
  expect([...ea, ...eb]).toEqual([]);
});
