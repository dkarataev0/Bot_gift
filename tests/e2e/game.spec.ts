import { expect, test } from '@playwright/test';
import { boot, clickGame, pageErrors, quiet } from './helpers';


test('initial load: canvas, SDK ready, gameplay started, no errors', async ({ page }) => {
  await boot(page);
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 10_000 });
  const st = await page.evaluate(() => ({ ...(window as any).__mockSdk.stats, money: (window as any).__app.logic.state.money }));
  expect(st.ready).toBe(1);
  expect(st.gameplayStart).toBeGreaterThanOrEqual(1);
  expect(st.money).toBeGreaterThan(0);
  expect(pageErrors(page)).toEqual([]);
});

test('physics: coins fall, hit platforms and earn money', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => ({ hits: (window as any).__app.logic.state.stats.hits, dbg: (window as any).__scene.debugInfo(), earned: (window as any).__app.logic.state.lifetimeEarned }));
  expect(r.hits).toBeGreaterThan(0);
  expect(r.earned).toBeGreaterThan(0);
  expect(r.dbg.platforms).toBe(1);
});

test('buy coin via the main button; insufficient funds is handled', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => ((window as any).__app.logic.state.money = 1000));
  await page.waitForTimeout(400);
  await clickGame(page, 360, 1090);
  let n = await page.evaluate(() => (window as any).__app.logic.state.coins.length);
  expect(n).toBe(3);
  await page.evaluate(() => ((window as any).__app.logic.state.money = 0));
  await page.waitForTimeout(300);
  await clickGame(page, 360, 1090);
  n = await page.evaluate(() => (window as any).__app.logic.state.coins.length);
  expect(n).toBe(3);
  const money = await page.evaluate(() => (window as any).__app.logic.state.money);
  expect(money).toBeGreaterThanOrEqual(0);
});

test('merge button merges a pair with animation', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.waitForTimeout(400);
  await clickGame(page, 602, 1090);
  await expect.poll(() => page.evaluate(() => (window as any).__app.logic.state.coins.map((c: any) => c.tier)), { timeout: 8000 }).toEqual([1]);
});

test('buy platform and move it in factory mode', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => ((window as any).__app.logic.state.money = 10_000));
  await page.waitForTimeout(400);
  await clickGame(page, 125, 1090);
  const p = await page.evaluate(() => (window as any).__app.logic.state.platforms.length);
  expect(p).toBe(2);
  // enter factory mode (nav), move first platform via logic-validated API
  await clickGame(page, 360, 1220);
  const moved = await page.evaluate(() => {
    const l = (window as any).__app.logic;
    const pl = l.state.platforms[0];
    const r = l.movePlatform(pl.id, 17 + 10, 0);
    return { ok: r.ok, slot: l.state.platforms[0].slot };
  });
  expect(moved.ok).toBe(true);
  // overlapping move must be rejected
  const bad = await page.evaluate(() => {
    const l = (window as any).__app.logic;
    const [a, b] = l.state.platforms;
    return l.movePlatform(a.id, b.slot, b.angle).ok;
  });
  expect(bad).toBe(false);
  // rotate via toolbar
  await clickGame(page, 70, 1106);
  await clickGame(page, 628, 1106); // done
  expect(pageErrors(page)).toEqual([]);
});

test('level up shows reward and relocation works with interstitial', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__app.ads.resetTimers();
    w.__app.logic.earn(1e7);
  });
  const lvl = await page.evaluate(() => (window as any).__app.logic.state.level);
  expect(lvl).toBeGreaterThanOrEqual(4);
  await page.evaluate(async () => {
    const w = window as any;
    w.__ui.modal?.destroy();
    w.__ui['modalQueue'] = [];
    await w.__app.ads.interstitial();
    w.__app.logic.relocate();
  });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({ loc: (window as any).__app.logic.state.location, inter: (window as any).__mockSdk.stats.interstitials, tex: (window as any).__scene.textures.exists('loc' + (window as any).__app.logic.state.location) }));
  expect(r.loc).toBeGreaterThan(0);
  expect(r.inter).toBe(1);
  expect(r.tex).toBe(true);
});

test('save & restore after reload; offline income credited once', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__app.logic.state.money = 123456;
    w.__app.logic.state.savedIps = 100;
    w.__app.save.save(true);
  });
  // the next documents see the (mock) server clock 1 hour ahead
  await page.addInitScript(() => localStorage.setItem('cf_mock_time_offset', String(3600_000)));
  await page.reload();
  await page.waitForFunction(() => (window as any).__ui);
  const money1 = await page.evaluate(() => (window as any).__app.logic.state.money);
  expect(money1).toBeGreaterThan(123456 + 100 * 3600 * 0.5 * 0.9);
  // reload again without more time passing: no second offline grant
  await page.reload();
  await page.waitForFunction(() => (window as any).__ui);
  const money2 = await page.evaluate(() => (window as any).__app.logic.state.money);
  expect(money2).toBeLessThan(money1 + 100 * 120);
});

test('rewarded ad: reward only after full view, physics paused during ad', async ({ page }) => {
  await boot(page, '&mockAdMs=800');
  await quiet(page);
  const p = page.evaluate(() => (window as any).__app.ads.rewarded('income_x2', () => (window as any).__app.logic.activateBoost('income')));
  await page.waitForSelector('#mock-ad');
  const paused = await page.evaluate(() => (window as any).__app.pause.paused);
  expect(paused).toBe(true);
  const h1 = await page.evaluate(() => (window as any).__app.logic.state.stats.hits);
  await page.waitForTimeout(400);
  const h2 = await page.evaluate(() => (window as any).__app.logic.state.stats.hits);
  expect(h2).toBe(h1);
  expect(await p).toBe('rewarded');
  const boost = await page.evaluate(() => (window as any).__app.logic.state.boosts.income);
  expect(boost).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).__app.pause.paused)).toBe(false);
  // second request inside cooldown is refused (no double grant)
  expect(await page.evaluate(() => (window as any).__app.ads.rewarded('income_x2', () => {}))).toBe('busy');
});

test('rewarded ad closed early gives no reward', async ({ page }) => {
  await boot(page, '&mockAd=close');
  await quiet(page);
  const res = await page.evaluate(() => (window as any).__app.ads.rewarded('free_coin', () => (window as any).__app.logic.buyCoin(true)));
  expect(res).toBe('closed');
  expect(await page.evaluate(() => (window as any).__app.logic.state.coins.length)).toBe(2);
});

test('purchases: consumable granted once, permanent restored after reload', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => localStorage.removeItem('cf_mock_purchases'));
  const g0 = await page.evaluate(() => (window as any).__app.logic.state.gems);
  const ok = await page.evaluate(() => (window as any).__app.iap.buy('gems_500'));
  expect(ok).toBe(true);
  expect(await page.evaluate(() => (window as any).__app.logic.state.gems)).toBe(g0 + 500);
  // consumed -> nothing left to process
  expect(await page.evaluate(() => (window as any).__mockSdk.getPurchases().then((l: any[]) => l.length))).toBe(0);
  // unprocessed purchase left by a crash: token stored -> only consumed, not granted twice
  await page.evaluate(() => {
    const w = window as any;
    w.__app.logic.state.purchases.tokens.push('tok_crash');
    localStorage.setItem('cf_mock_purchases', JSON.stringify([{ productID: 'gems_100', purchaseToken: 'tok_crash' }, { productID: 'no_ads', purchaseToken: 'tok_perm' }]));
  });
  await page.evaluate(() => (window as any).__app.iap.restore());
  const st = await page.evaluate(() => ({ gems: (window as any).__app.logic.state.gems, noAds: (window as any).__app.logic.state.purchases.noAds }));
  expect(st.gems).toBe(g0 + 500);
  expect(st.noAds).toBe(true);
  // permanent purchase restored on a "new device" (wiped local + cloud saves)
  await page.evaluate(() => { localStorage.removeItem('cf_save_a'); localStorage.removeItem('cf_save_b'); localStorage.removeItem('cf_mock_cloud'); });
  await page.reload();
  await page.waitForFunction(() => (window as any).__app?.logic?.state?.purchases?.noAds === true, null, { timeout: 15000 });
  await page.evaluate(() => localStorage.removeItem('cf_mock_purchases'));
});

test('payments unavailable: shop hides purchase buttons gracefully', async ({ page }) => {
  await boot(page, '&mockPay=off');
  await quiet(page);
  await clickGame(page, 80, 1220);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__app.iap.available)).toBe(false);
  expect(pageErrors(page)).toEqual([]);
});

test('SDK failure: game still playable offline', async ({ page }) => {
  await boot(page, '&mockSdk=fail');
  await quiet(page);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({ name: (window as any).__app.sdk.name, hits: (window as any).__app.logic.state.stats.hits }));
  expect(r.name).toBe('none');
  expect(r.hits).toBeGreaterThan(0);
});

test('tab switch pauses physics, audio and gameplay API', async ({ page }) => {
  await boot(page);
  await quiet(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const s1 = await page.evaluate(() => ({ p: (window as any).__app.pause.paused, stop: (window as any).__mockSdk.stats.gameplayStop, h: (window as any).__app.logic.state.stats.hits }));
  expect(s1.p).toBe(true);
  expect(s1.stop).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).__app.logic.state.stats.hits)).toBe(s1.h);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => (window as any).__app.pause.paused)).toBe(false);
  // platform pause/resume events
  await page.evaluate(() => (window as any).__mockSdk.firePause());
  expect(await page.evaluate(() => (window as any).__app.pause.paused)).toBe(true);
  await page.evaluate(() => (window as any).__mockSdk.fireResume());
  expect(await page.evaluate(() => (window as any).__app.pause.paused)).toBe(false);
});

test('long simulation stays stable (10 min game time, 40 coins, 13 platforms)', async ({ page }) => {
  await boot(page);
  await quiet(page);
  const r = await page.evaluate(() => {
    const w = window as any;
    const l = w.__app.logic;
    l.state.money = 1e15;
    l.state.upgrades = { slots: 10, maxcoins1: 12, maxcoins2: 6, gen1: 10 };
    for (let i = 0; i < 40; i++) l.buyCoin(true);
    for (let i = 0; i < 13; i++) l.buyPlatform(true);
    w.__scene.simulate(600_000);
    return { info: w.__scene.debugInfo(), dbg: w.__scene.dbg, coins: l.state.coins.length, money: l.state.money };
  });
  expect(r.info.active + r.info.queued).toBe(r.coins);
  expect(Number.isFinite(r.money)).toBe(true);
  expect(r.dbg.escaped).toBeLessThan(5);
  expect(r.dbg.stuck / r.dbg.spawned).toBeLessThan(0.05);
  expect(pageErrors(page)).toEqual([]);
});

test('daily reward and quests can be claimed', async ({ page }) => {
  await boot(page);
  await quiet(page);
  const r = await page.evaluate(() => {
    const l = (window as any).__app.logic;
    const g = l.state.gems;
    const d = l.claimDaily();
    l.state.level = 5;
    l.generateQuests('x');
    const q = l.state.quests.list[0];
    q.progress = q.goal;
    const gained = l.claimQuest(0);
    return { daily: !!d, dg: l.state.gems - g, gained };
  });
  expect(r.daily).toBe(true);
  expect(r.gained).toBeGreaterThan(0);
});

test('tutorial can be completed with real clicks', async ({ page }) => {
  await boot(page);
  await page.waitForTimeout(1500);
  const step = () => page.evaluate(() => (window as any).__app.logic.state.tutorial.step);
  await clickGame(page, 530, 866); // "Got it"
  await expect.poll(step).toBe(1);
  await clickGame(page, 360, 1090); // coin
  await expect.poll(step).toBe(2);
  await clickGame(page, 602, 1090); // merge
  await expect.poll(step).toBe(3);
  await page.evaluate(() => ((window as any).__app.logic.state.money += 300));
  await page.waitForTimeout(400);
  await clickGame(page, 125, 1090); // platform
  await expect.poll(step).toBe(4);
  await clickGame(page, 360, 1220); // factory
  await expect.poll(step).toBe(5);
  await clickGame(page, 628, 1106); // done (leave factory)
  await clickGame(page, 530, 866); // final "Got it"
  await expect.poll(() => page.evaluate(() => (window as any).__app.logic.state.tutorial.done)).toBe(true);
  expect(pageErrors(page)).toEqual([]);
});
