import { test, expect } from '@playwright/test';
import { open } from './hall';
const P = 'window.paradox';

test('photo mode freezes time, traces paths and gives everything back', async ({ page }) => {
  const errors = await open(page, 'solo=foucault&t=15&lang=ru');
  await page.keyboard.press('KeyP'); await expect(page.locator('#photo')).toBeVisible();
  expect(await page.evaluate(`${P}.app.scheduler.freeze`)).toBe(true);
  await page.getByRole('button', { name: 'Трассировка пути' }).click();
  await page.waitForFunction(() => (window as any).paradox.app.tracer.samples >= 4, null, { timeout: 60_000 });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Снять' }).click(); expect((await download).suggestedFilename()).toMatch(/^paradox-room-.*\.png$/);
  await page.keyboard.press('KeyP'); await expect(page.locator('#photo')).toHaveCount(0);
  expect(await page.evaluate(`[${P}.app.tracer.active, ${P}.app.scheduler.freeze, ${P}.app.floor.reflectStrength.value]`)).toEqual([false, false, 1]);
  expect(errors).toEqual([]);
});

test('state survives a reload', async ({ page }) => {
  await page.goto('/?auto&wing=lounge&t=15'); await page.waitForFunction(() => (window as any).paradox?.ready?.(), null, { timeout: 90_000 });
  await page.evaluate(`${P}.set('foucault', 'lat', 30)`); await page.evaluate(`${P}.app.persist()`);
  await page.goto('/?auto&wing=lounge&t=15'); await page.waitForFunction(() => (window as any).paradox?.ready?.(), null, { timeout: 90_000 });
  expect(await page.evaluate(`${P}.get('foucault', 'lat')`)).toBe(30);
});

test('keys: pause, speed, reset, flight and the menu', async ({ page }) => {
  const errors = await open(page, 'solo=foucault&t=15'); await page.evaluate(`${P}.teleport('foucault')`); await page.evaluate(`${P}.frames(10)`);
  const exp = `${P}.app.entries[0].exp`;
  await page.keyboard.press('KeyX'); expect(await page.evaluate(`${exp}.paused`)).toBe(true);
  await page.keyboard.press('BracketRight'); expect(await page.evaluate(`${exp}.speed`)).toBeGreaterThan(1);
  await page.keyboard.press('KeyR'); expect(await page.evaluate(`[${exp}.paused, ${exp}.speed]`)).toEqual([false, 1]);
  await page.keyboard.press('KeyF'); expect(await page.evaluate(`${P}.app.player.fly`)).toBe(true); await page.keyboard.press('KeyF');
  await page.keyboard.press('Tab'); expect(await page.evaluate(`${P}.app.menu.open`)).toBe(true); await page.keyboard.press('Tab'); expect(await page.evaluate(`${P}.app.menu.open`)).toBe(false);
  expect(errors).toEqual([]);
});

test('walking: the visitor moves, and walls stop them', async ({ page }) => {
  const errors = await open(page, 'solo=foucault&t=15'); await page.evaluate(`${P}.cam(-10, 1.7, 8, -30, 1.7, 8)`); await page.evaluate(`${P}.app.player.fly = false`);
  const x = () => page.evaluate(`${P}.app.player.position.x`) as Promise<number>; const a = await x();
  await page.keyboard.down('KeyW'); await page.waitForTimeout(900); const b = await x(); expect(b).toBeLessThan(a - 0.8);
  await page.waitForTimeout(7000); const c = await x(); await page.waitForTimeout(600); const d = await x(); await page.keyboard.up('KeyW'); expect(Math.abs(d - c)).toBeLessThan(0.05); expect(errors).toEqual([]);
});
