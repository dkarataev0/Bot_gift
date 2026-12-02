import type { Page } from '@playwright/test';

export async function boot(page: Page, query = ''): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  (page as any).__errors = errors;
  await page.goto(`/?lang=ru${query}&mockAdMs=150`);
  await page.waitForFunction(() => (window as any).__ui && (window as any).__app && (window as any).__scene, null, { timeout: 30_000 });
}

export function pageErrors(page: Page): string[] {
  return (page as any).__errors ?? [];
}

/** Skip tutorial/modals for focused tests. */
export async function quiet(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    w.__app.logic.state.tutorial.done = true;
    w.__ui.tutorial['finish']();
    w.__ui.modal?.destroy();
    w.__ui['modalQueue'] = [];
  });
}

/** Clicks a point in game coordinates (720x1280) mapped to the canvas. */
export async function clickGame(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + (x / 720) * box.width, box.y + (y / 1280) * box.height);
}
