// Real gameplay screenshots for the store page (Yandex: long side 1280–2560 px).
// Usage: npm run dev & URL=http://localhost:5173 node scripts/store-screenshots.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.URL ?? 'http://localhost:5173';
fs.mkdirSync('store/screenshots', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl'] });

/** Prepares a believable mid-game state at a location. */
async function setup(page, { loc, level, coins, plats, types, money, boost, event }) {
  await page.evaluate((o) => {
    const app = window.__app, ui = window.__ui;
    ui.tutorial['finish']();
    ui.modal?.destroy();
    ui['modalQueue'] = [];
    const st = JSON.parse(JSON.stringify(app.logic.state));
    Object.assign(st, { level: o.level, location: o.loc, money: o.money, gems: 185, levelEarned: 0, coinsBought: o.level * 5, platformsBought: o.plats });
    st.lifetimeEarned = o.money * 3; st.stats.hits = o.level * 9000; st.stats.merges = o.level * 40; st.stats.maxTier = Math.max(...o.coins); st.discovered = Array.from({ length: Math.max(...o.coins) + 1 }, (_, i) => i); st.stats.playTimeMs = o.level * 900_000;
    st.tutorial = { step: 99, done: true };
    st.daily.lastDay = 'x'; st.daily.claimedToday = true;
    st.event.next = 1e12;
    st.upgrades = { slots: 10, maxcoins1: 10, gen1: 6, hit1: 8 };
    st.coins = o.coins.map((t, i) => ({ id: 1000 + i, tier: t }));
    st.platforms = [];
    st.nextId = 2000;
    app.logic.replaceState(st);
    for (let i = 0; i < o.plats; i++) app.logic.buyPlatform(true);
    app.logic.state.platforms.forEach((p, i) => (p.type = o.types[i % o.types.length]));
    app.logic.emit('reset');
    if (o.boost) app.logic.activateBoost('income');
    if (o.event) app.logic.startEvent(o.event);
  }, { loc, level, coins, plats, types, money, boost, event });
}

async function clean(page) {
  await page.evaluate(() => { window.__ui.modal?.destroy(); window.__ui['modalQueue'] = []; });
}

const shots = [
  { name: '1_garage', loc: 0, level: 2, coins: [0, 0, 0, 1, 1, 2, 0, 1], plats: 5, types: [0, 1, 0, 0, 1], money: 2450 },
  { name: '2_mint', loc: 2, level: 8, coins: [2, 3, 3, 4, 5, 4, 3, 2, 5, 6, 4, 3], plats: 8, types: [3, 2, 1, 3, 2, 1, 2, 3], money: 4.2e9, boost: true },
  { name: '3_lab_merge', loc: 4, level: 13, coins: [6, 6, 7, 7, 8, 5, 6, 7, 8, 9, 6, 5, 7, 8], plats: 10, types: [4, 5, 3, 4, 5, 4, 3, 5, 4, 2], money: 3.1e14, merge: true },
  { name: '4_cyber_event', loc: 5, level: 16, coins: [8, 9, 10, 9, 8, 11, 10, 9, 12, 8, 7, 9, 10, 11], plats: 11, types: [6, 5, 6, 4, 6, 5, 6, 4, 5, 6, 5], money: 7.7e15, event: 'goldrush' },
  { name: '5_factory_edit', loc: 6, level: 19, coins: [11, 12, 10, 13, 11, 12, 10, 9, 12], plats: 10, types: [7, 6, 7, 5, 7, 6, 7, 6, 5, 7], money: 2.4e16, edit: true },
  { name: '6_quantum', loc: 7, level: 22, coins: [12, 13, 14, 13, 12, 14, 11, 13, 12, 14, 13, 12, 11, 13, 14, 12], plats: 12, types: [8, 7, 8, 6, 8, 7, 8, 7, 8, 6, 8, 7], money: 8.8e17, boost: true },
];

for (const lang of ['ru', 'en']) {
  // portrait 1080x1920
  for (const s of shots) {
    const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
    await page.goto(`${URL}/?lang=${lang}`);
    await page.waitForFunction(() => window.__ui && window.__app);
    await setup(page, s);
    await page.waitForTimeout(3500);
    await clean(page);
    if (s.merge) {
      await page.evaluate(() => window.__app.bus.emit('mergeAll'));
      await page.waitForTimeout(420);
    }
    if (s.edit) {
      await page.evaluate(() => window.__ui.toggleEdit(true));
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: `store/screenshots/mobile_${lang}_${s.name}.png` });
    await page.close();
  }
  // desktop landscape 1920x1080
  for (const s of [shots[1], shots[3]]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto(`${URL}/?lang=${lang}`);
    await page.waitForFunction(() => window.__ui && window.__app);
    await setup(page, s);
    await page.waitForTimeout(3500);
    await clean(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `store/screenshots/desktop_${lang}_${s.name}.png` });
    await page.close();
  }
}
await browser.close();
console.log('done');
