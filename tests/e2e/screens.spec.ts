import { expect, test } from '@playwright/test';
import { boot, pageErrors, quiet } from './helpers';

const sizes = [
  { name: 'phone-small', w: 360, h: 640 },
  { name: 'phone-tall', w: 390, h: 844 },
  { name: 'tablet', w: 820, h: 1180 },
  { name: 'desktop', w: 1366, h: 768 },
  { name: 'desktop-wide', w: 1920, h: 1080 },
];

for (const s of sizes) {
  test(`layout fits ${s.name}`, async ({ page }) => {
    await page.setViewportSize({ width: s.w, height: s.h });
    await boot(page);
    await quiet(page);
    await page.waitForTimeout(1500);
    const box = await page.locator('canvas').boundingBox();
    expect(box).not.toBeNull();
    // canvas fully visible and 9:16
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(s.w + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(s.h + 1);
    expect(Math.abs(box!.width / box!.height - 720 / 1280)).toBeLessThan(0.02);
    await page.screenshot({ path: `test-results/screens/${s.name}.png` });
    expect(pageErrors(page)).toEqual([]);
  });
}

test('resize keeps canvas inside viewport', async ({ page }) => {
  await boot(page);
  await page.setViewportSize({ width: 900, height: 500 });
  await page.waitForTimeout(500);
  const box = await page.locator('canvas').boundingBox();
  expect(box!.height).toBeLessThanOrEqual(501);
});
