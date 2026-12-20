import { expect, type Page } from '@playwright/test';

/** Opens the hall and fails the test on any page error or GPU validation message. */
export async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  await page.goto(`/?fresh&auto&${query}`);
  await page.waitForFunction(() => (window as any).paradox?.ready(), null, { timeout: 100_000 });
  await page.evaluate(() => (window as any).paradox.frames(30));
  expect(await page.evaluate(() => (window as any).paradox.failed())).toEqual([]);
  return errors;
}
/** Turns the visitor towards an object and returns where it is on the screen. */
export const aim = (page: Page, id: string, hint: string) => page.evaluate(async ([id, hint]) => {
  const P = (window as any).paradox, A = P.app, T = P.THREE;
  const x = [...A.interaction.items].find((i: any) => (i.hint ? (typeof i.hint === 'function' ? i.hint() : i.hint) : { ru: '' }).ru.includes(hint)); if (!x) throw new Error('no interactable: ' + hint);
  const o = x.object; o.updateWorldMatrix(true, false); const v = new T.Vector3().setFromMatrixPosition(o.matrixWorld); if (x.box) { const c = x.box.getCenter(new T.Vector3()); o.localToWorld(v.copy(c)); }
  A.player.lookAt(v); await P.frames(6); v.project(A.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
}, [id, hint] as const);
