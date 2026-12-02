# Publishing on Yandex Games

Sources: official docs (sdk-about, sdk-adv, sdk-purchases, sdk-player, sdk-leaderboard, sdk-game-events,
concepts/requirements, console/add-new-game/draft), read during development. Re-check the live console form
before submitting — limits may change.

## 1. Build the archive
```bash
npm ci
npm run build:yandex      # -> dist-yandex/ and release/coin-factory-yandex.zip
```
`scripts/pack-yandex.mjs` validates: `index.html` at the archive root, no spaces/Cyrillic in file names,
< 100 MB unpacked (actual ≈1.8 MB, zip ≈0.5 MB), `/sdk.js` referenced by relative root path, no MockSDK
or debug globals in the bundle. All paths are relative (`base: './'`); no external URLs or CDNs.

## 2. Console: game card
- Title: «Монетная фабрика: Idle Bounce» / “Coin Factory: Idle Bounce”.
- Texts (RU/EN, length-checked): `store/STORE_TEXTS.md` (`node scripts/check-store-texts.mjs`).
- Icon 512×512: `store/icon_512.png`. Cover 800×470: `store/cover_800x470_{ru,en}.png`.
  Optional hero 1560×520: `store/hero_1560x520_{ru,en}.png`. Promo banner: `store/banner_1920x1080_{ru,en}.png`.
- Screenshots: mobile portrait 1080×1920 ×6 per language, desktop 1920×1080 ×2 per language (`store/screenshots/`).
  Regenerate: `npm run dev` then `URL=http://localhost:5173 node scripts/store-screenshots.mjs`.
- Video (required by the form: 16:9 MP4, height ≥ 400 px, ≤ 28 s): **not produced automatically** — record a
  20–25 s capture of gameplay (e.g. desktop 1920×1080 window with the side panels) and upload it.
- Platforms: Mobile + Desktop. Orientation: portrait (desktop shows the field centred with side panels).
- Languages: Russian, English (auto-detected from `ysdk.environment.i18n.lang`, switchable in Settings).
- Categories: Casual / Idle-Clicker. Age: 0+.

## 3. Monetization setup in the console
### Ads
1. Connect advertising for the game (Console → Monetization / ads, via the Unified License scheme or request).
2. Nothing else is needed in code: `ysdk.adv.showRewardedVideo` and `ysdk.adv.showFullscreenAdv` are used
   (`src/sdk/YandexSDK.ts`). Sticky banners are not used.
3. Placements and rules: see MONETIZATION.md.

### Purchases
1. Enable purchases for the game (Console → Purchases).
2. Create products with exactly these IDs (prices are set only in the console; the game reads them via `getCatalog()`):

| ID | Name RU | Name EN | Type (game logic) | Suggested price tier |
|---|---|---|---|---|
| gems_100 | 100 кристаллов | 100 gems | consumable | lowest |
| gems_500 | 500 кристаллов | 500 gems | consumable | low |
| gems_1200 | 1 200 кристаллов | 1,200 gems | consumable | medium |
| gems_3000 | 3 000 кристаллов | 3,000 gems | consumable | high |
| gems_7500 | 7 500 кристаллов | 7,500 gems | consumable | highest |
| starter_pack | Стартовый набор | Starter pack | consumable | low |
| no_ads | Без рекламы | No ads | permanent (not consumed) | medium |
| permanent_income_x2 | Доход x2 навсегда | Income x2 forever | permanent (not consumed) | medium-high |
| premium_factory_skin | Премиум-оформление | Premium skin | permanent (not consumed) | low-medium |

Product images: you may use `store/icon_512.png` or crops of the gem/coin sprites.
3. Test with the console's test purchases; unprocessed purchases are finished at the next launch.

### Leaderboard (optional)
Create a leaderboard with technical name **`factoryRating`** (numeric, descending). Score =
`floor(log10(1 + lifetimeEarned) × 100) + prestigePoints × 10`. Without it the game shows “unavailable”.

## 4. SDK integration summary (`src/sdk/YandexSDK.ts`)
| Requirement | Implementation |
|---|---|
| SDK script | `<script src="/sdk.js">` in index.html (yandex build only) + dynamic fallback loader |
| `YaGames.init()` | `YandexSDK.init()` |
| `LoadingAPI.ready()` | after atlases are loaded and the first frame rendered (BootScene) — once |
| `GameplayAPI.start/stop` | on gameplay start/resume and on every pause (ads, tab hidden, focus lost, platform pause, purchase dialog) |
| `game_api_pause/resume` | `ysdk.on(...)` → PauseController |
| Language | `ysdk.environment.i18n.lang` (CIS → RU, otherwise EN) |
| Cloud save | `getPlayer({scopes:false})` → `getData(['save'])` / `setData({save}, flush)` (≈10–30 KB) |
| Local backup | 2 rotating localStorage slots, checksum, migrations |
| Rewarded | `adv.showRewardedVideo({callbacks:{onOpen,onRewarded,onClose,onError}})` |
| Fullscreen | `adv.showFullscreenAdv({callbacks:{onOpen,onClose,onError}})` |
| Purchases | `ysdk.payments` (fallback `getPayments({signed:false})`): getCatalog / purchase / getPurchases / consumePurchase |
| Leaderboard | `ysdk.leaderboards.setScore / getEntries` (only when authorized) |
| Server time | `ysdk.serverTime()` for offline income and daily rewards |
| SDK failure | `NullSDK`: game fully playable, local saves, ads/IAP hidden |

## 5. Moderation checklist (requirements as of the docs read)
- [x] 1.1/1.19 SDK connected and initialised; 1.19.2 `LoadingAPI.ready()` called; 1.19.3 GameplayAPI start/stop.
- [x] 1.19.4 `game_api_pause/resume` handled.
- [x] 1.3 Sound stops when the tab/window loses focus (AudioContext suspended) and during ads (4.7).
- [x] 1.4 / 4.1 Only SDK payments and SDK ads; no third-party ads, no fake ads in the Yandex build.
- [x] 4.4 Interstitials only at logical pauses (relocation, prestige), not during the first 5 minutes/tutorial.
- [x] 4.5 Rewarded ads opt-in, the reward is a bonus, never a progress gate.
- [x] 1.9 Progress saved right after important actions and periodically; survives reload (local + cloud).
- [x] 1.13.1 Unprocessed purchases handled at every launch; consumables consumed after the grant is saved.
- [x] 1.13.2 Prices from the catalog (currency from SDK `price` string).
- [x] 1.14 No crashes on rotation/resize, ads, tab switches (e2e: tab switch, resize, ads, SDK failure).
- [x] 1.10.2 No browser scrollbars / pull-to-refresh / zoom (CSS + touchmove prevention).
- [x] 1.21 / 1.22 Zip < 100 MB, index.html at root, Latin file names.
- [x] 1.7 / 8.4 No absolute S3 URLs, no external links in game or texts.
- [x] 2.14 Language auto-detected via `i18n.lang`; RU and EN complete.
- [x] 1.23 No interactive AI in the game.
- [x] 3.7 No real-money prizes.
- [x] 5.6 / 8.3.3 Icon & covers are drawn from sprites, not screenshots; no rounded corners.
- [x] 5.1.1.2 Screenshots are real gameplay (field visible ≥ 70 %).
- [x] Sound toggles (music / SFX) and pause handling present.
- [ ] Horizontal video (16:9, ≤ 28 s) — record manually.
- [ ] Console: connect ads & purchases, create products and the `factoryRating` leaderboard.
- [ ] Final check in the console's draft preview on a real phone (Yandex iframe, real ads in test mode).

## 6. Vercel preview
`vercel.json` → `npm run build` (web mode, MockSDK with clearly labelled TEST ads/purchases). Deploy with
`vercel --prod` or by importing the repository in Vercel. Do not submit the web build to Yandex.
