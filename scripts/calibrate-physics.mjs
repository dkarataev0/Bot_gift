// Measures real hit rates of the Matter.js field (in Chromium via Playwright)
// for different numbers of coins / platforms. Output feeds scripts/simulate-economy.ts.
// Usage: npm run dev (port 5173) & node scripts/calibrate-physics.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.env.URL ?? 'http://localhost:5173/?mockAdMs=50';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
await page.goto(url);
await page.waitForFunction(() => window.__scene && window.__app);
const coinsList = [2, 4, 8, 16, 24, 32, 40];
const platList = [1, 2, 4, 6, 9, 13];
const genLevels = [0, 10, 18];
const table = [];
for (const g of genLevels) for (const c of coinsList) for (const p of platList) {
  const r = await page.evaluate(({ c, p, g }) => {
    const app = window.__app;
    const st = JSON.parse(JSON.stringify(app.logic.state));
    st.coins = []; st.platforms = []; st.upgrades = { gen1: Math.min(10, g), gen2: Math.max(0, g - 10), slots: 10 }; st.tutorial.done = true;
    st.event = { kind: null, remaining: 0, next: 1e12 };
    let id = 1000;
    for (let i = 0; i < c; i++) st.coins.push({ id: id++, tier: 0 });
    st.nextId = id;
    app.logic.replaceState(st);
    for (let i = 0; i < p; i++) app.logic.buyPlatform(true);
    const scene = window.__scene;
    scene.simulate(5000); // warm-up
    const h0 = app.logic.state.stats.hits;
    scene.simulate(60000);
    return (app.logic.state.stats.hits - h0) / 60 / c;
  }, { c, p, g });
  table.push({ gen: g, coins: c, platforms: p, hitsPerCoinSec: Math.round(r * 1000) / 1000 });
  console.log(`gen${g} coins=${c} plats=${p} -> ${r.toFixed(3)} hits/coin/s`);
}
fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/physics-calibration.json', JSON.stringify(table, null, 1));
await browser.close();
