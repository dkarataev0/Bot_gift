import { expect, test } from '@playwright/test';

/**
 * Runs the real Yandex build against a stub /sdk.js that implements the documented
 * Yandex Games SDK v2 surface and records every call. Verifies the integration contract.
 */
const STUB = `
window.__calls = [];
const log = (n, a) => window.__calls.push([n, a]);
const store = { save: null };
const purchases = [];
window.__ysdkCtl = {};
window.YaGames = { init: async () => {
  const handlers = {};
  const ysdk = {
    environment: { i18n: { lang: 'en' } },
    serverTime: () => Date.now(),
    on: (ev, cb) => { handlers[ev] = cb; log('on', ev); },
    off: () => {},
    features: {
      LoadingAPI: { ready: () => log('LoadingAPI.ready') },
      GameplayAPI: { start: () => log('GameplayAPI.start'), stop: () => log('GameplayAPI.stop') },
    },
    getPlayer: async () => ({
      getData: async (keys) => { log('getData', keys); return store.save ? { save: store.save } : {}; },
      setData: async (d, flush) => { log('setData', flush); store.save = d.save; },
      isAuthorized: () => true,
      getUniqueID: () => 'me',
    }),
    adv: {
      showFullscreenAdv: ({ callbacks }) => { log('showFullscreenAdv'); callbacks.onOpen(); setTimeout(() => callbacks.onClose(true), 200); },
      showRewardedVideo: ({ callbacks }) => { log('showRewardedVideo'); callbacks.onOpen(); setTimeout(() => { callbacks.onRewarded(); callbacks.onClose(); }, 300); },
    },
    payments: {
      getCatalog: async () => { log('getCatalog'); return ['gems_100','no_ads'].map((id) => ({ id, title: id, description: '', imageURI: '', price: '10 YAN', priceValue: '10', priceCurrencyCode: 'YAN', getPriceCurrencyImage: () => '' })); },
      purchase: async ({ id }) => { log('purchase', id); const p = { productID: id, purchaseToken: 't' + purchases.length }; purchases.push(p); return p; },
      getPurchases: async () => { log('getPurchases'); return purchases.slice(); },
      consumePurchase: async (tok) => { log('consumePurchase', tok); const i = purchases.findIndex((p) => p.purchaseToken === tok); if (i >= 0) purchases.splice(i, 1); },
    },
    leaderboards: {
      setScore: async (n, s) => log('setScore', [n, s]),
      getEntries: async () => ({ entries: [{ rank: 1, score: 10, player: { publicName: 'A', uniqueID: 'me' } }] }),
    },
  };
  window.__ysdkCtl.fire = (ev) => handlers[ev] && handlers[ev]();
  log('init');
  return ysdk;
} };
`;

test('Yandex build: SDK lifecycle, cloud save, pause events', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/sdk.js', (r) => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__calls?.some((c: any) => c[0] === 'LoadingAPI.ready'), null, { timeout: 30_000 });
  const calls = async () => (await page.evaluate(() => (window as any).__calls)).map((c: any) => c[0]);
  let c = await calls();
  expect(c).toContain('init');
  expect(c).toContain('getData');
  expect(c).toContain('GameplayAPI.start');
  expect(c.filter((x: string) => x === 'LoadingAPI.ready')).toHaveLength(1);
  expect(c).toContain('getCatalog');
  expect(c).toContain('getPurchases');
  // no debug globals in production
  expect(await page.evaluate(() => typeof (window as any).__app)).toBe('undefined');
  // cloud save happens
  await page.waitForFunction(() => (window as any).__calls.some((x: any) => x[0] === 'setData'), null, { timeout: 15_000 });
  // platform pause event stops gameplay
  await page.evaluate(() => (window as any).__ysdkCtl.fire('game_api_pause'));
  c = await calls();
  expect(c).toContain('GameplayAPI.stop');
  await page.evaluate(() => (window as any).__ysdkCtl.fire('game_api_resume'));
  c = await calls();
  expect(c.lastIndexOf('GameplayAPI.start')).toBeGreaterThan(c.lastIndexOf('GameplayAPI.stop'));
  // tab hidden -> stop + flushed save
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const flushed = await page.evaluate(() => (window as any).__calls.some((x: any) => x[0] === 'setData' && x[1] === true));
  expect(flushed).toBe(true);
  expect(errors).toEqual([]);
});

test('Yandex build: rewarded video from the shop pauses gameplay', async ({ page }) => {
  await page.route('**/sdk.js', (r) => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__calls?.some((c: any) => c[0] === 'LoadingAPI.ready'), null, { timeout: 30_000 });
  await page.waitForTimeout(800);
  const box = (await page.locator('canvas').boundingBox())!;
  const click = (x: number, y: number) => page.mouse.click(box.x + (x / 720) * box.width, box.y + (y / 1280) * box.height);
  await click(360, 640); // dismiss tutorial bubble focus / unlock audio
  await click(80, 1220); // Shop
  await page.waitForTimeout(600);
  await click(574, 328); // first "Watch" button (income x2)
  await page.waitForFunction(() => (window as any).__calls.some((c: any) => c[0] === 'showRewardedVideo'), null, { timeout: 10_000 });
  const seq = (await page.evaluate(() => (window as any).__calls)).map((c: any) => c[0]);
  const adIdx = seq.indexOf('showRewardedVideo');
  expect(seq.slice(adIdx).includes('GameplayAPI.stop')).toBe(true);
  await page.waitForTimeout(800);
  const after = (await page.evaluate(() => (window as any).__calls)).map((c: any) => c[0]);
  expect(after.lastIndexOf('GameplayAPI.start')).toBeGreaterThan(after.lastIndexOf('GameplayAPI.stop'));
});
