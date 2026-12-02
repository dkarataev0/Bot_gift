# Development status

_Last update: 2026-12-02 · version 1.0.0 (release candidate)_

## Done (all 10 stages)
| Stage | Status | Notes |
|---|---|---|
| 1. Reference analysis, architecture, docs | ✅ | GAME_DESIGN.md, CLAUDE.md |
| 2. Field & physics | ✅ | fixed step, validated hits, anti-jam, calibration script |
| 3. Economy, coins, merge, platforms | ✅ | src/config/*, GameLogic, Factory mode |
| 4. Pixel art, UI, animations | ✅ | scripts/gen_assets.py, src/ui/* |
| 5. Levels, upgrades, locations, quests, prestige | ✅ | 24 levels, 8 locations, 35 upgrades, 30 achievements |
| 6. Saves, offline, audio | ✅ | SaveService, procedural AudioEngine |
| 7. Yandex SDK, ads, purchases | ✅ | YandexSDK + contract e2e with a stub sdk.js |
| 8. Balance & optimisation | ✅ | physics calibration → simulation → fitted level targets (ECONOMY.md) |
| 9. Testing | ✅ | 42 unit, 24 e2e (Chromium) incl. long-run stability, resize, tab switch, ads, IAP, SDK failure |
| 10. Release materials | ✅ | release/coin-factory-yandex.zip, store/ (icon, covers, banner, screenshots, texts) |

## Verified
- `npx tsc --noEmit` clean · `npm test` 42/42 · `npm run test:e2e` 24/24.
- Yandex bundle: 1.8 MB unpacked / 0.5 MB zip, no mock/debug code, boots offline when `/sdk.js` is unavailable.
- 10 min game-time simulation with 40 coins & 13 platforms: no escapes, <5% recycled jams, stable body count.

## Known limitations / not done
- **Real Yandex environment not tested**: no console access from the dev environment. Ads/IAP/cloud save
  were verified against MockSDK and a stub implementing the documented API. Test in the console draft before release.
- **Gameplay video** for the store (16:9 ≤28 s, required by the form) must be recorded manually.
- Vercel preview: `vercel.json` ready; not deployed (needs the owner's confirmation / account).
- Performance measured only in headless Chromium with software WebGL (~30–60 FPS); verify on a low-end
  Android device. Adaptive quality drops particles/trails automatically below ~42 FPS.
- Image generation AI tools were not available; all art is procedural pixel art (script-generated).
- Economy is tuned for active play by bots; real-player telemetry should guide later tuning.

## Next steps (suggested)
1. Upload `release/coin-factory-yandex.zip` to a console draft, set up products / ads / leaderboard (YANDEX_PUBLISH.md).
2. Record the store video; check on real phones (iOS Safari, Android Chrome, Yandex Browser).
3. Post-launch: tune LEVEL_TARGETS from analytics; add more events/skins; seasonal content.

## How to continue in a new session
Read CLAUDE.md (architecture & rules) → this file → run `npm i && npm test && npm run dev`.
