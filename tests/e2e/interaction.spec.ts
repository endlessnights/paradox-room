import { test, expect } from '@playwright/test';
import { aim, open } from './hall';

test('handwheel turns the four-dimensional body, then coasts', async ({ page }) => {
  const errors = await open(page, 'solo=hypersculpture&t=15');
  await page.evaluate(() => (window as any).paradox.teleport('hypersculpture'));
  const at = await aim(page, 'hypersculpture', 'XW');
  const omega = () => page.evaluate(() => (window as any).paradox.app.entries[0].exp.omega[2]);
  expect(Math.abs(await omega())).toBeLessThan(1e-6);
  await page.mouse.move(at.x, at.y); await page.mouse.down();
  for (let i = 1; i <= 14; i++) { await page.mouse.move(at.x + i * 14, at.y); await page.waitForTimeout(16); }
  await page.mouse.up();
  const fast = Math.abs(await omega()); expect(fast).toBeGreaterThan(0.2);
  await page.waitForTimeout(1500); const later = Math.abs(await omega()); expect(later).toBeLessThan(fast); expect(later).toBeGreaterThan(0.01);
  expect(errors).toEqual([]);
});

test('a console knob changes its parameter and the plaque opens', async ({ page }) => {
  const errors = await open(page, 'solo=hypersculpture&t=15');
  await page.evaluate(() => (window as any).paradox.cam(2.45, 1.75, 9.35, 2.4, 0.98, 8.5));
  await page.evaluate(() => (window as any).paradox.frames(20));
  const knob = await aim(page, 'hypersculpture', 'Скругление');
  await page.mouse.move(knob.x, knob.y); for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(30); }
  expect(await page.evaluate(() => (window as any).paradox.get('hypersculpture', 'round'))).toBeGreaterThan(0.02);
  const plaque = await aim(page, 'hypersculpture', 'прочитать');
  await page.mouse.move(plaque.x, plaque.y); await page.mouse.down(); await page.mouse.up();
  await expect(page.locator('#reader')).toBeVisible();
  expect(errors).toEqual([]);
});
