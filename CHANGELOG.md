# Changelog

## 1.0.0 — 2026-12-02
First complete release candidate for Yandex Games moderation.

### Added
- Phaser 3 + Matter.js physics field with fixed 60 Hz step, generator → field → conveyor → tube loop,
  validated hits (speed threshold + cooldown), speed clamp, anti-jam (displacement windows), escape guard.
- 15 coin tiers (×3 value), manual / mass / auto merge with attraction animation and effects.
- 9 platform types with effects (spring, double, electric arcs, magnets, plasma crits, golden bundles, quantum teleport).
- Factory edit mode: drag & snap (5×6 grid), tilt, upgrade, live valid/invalid ghost, clearance rules.
- 24 levels, 8 lazily loaded locations with own backgrounds, generators, palettes, bumper layouts and income multipliers.
- 35 upgrades, prestige, 7-day daily rewards, daily quests, 30 achievements, collection, 6 skins, events, boosts, leaderboard.
- Save system: versioned envelope, checksum, migrations, 2 local slots + cloud, conflict resolution by progress.
- Offline income (≤8 h, credited immediately, ad doubles).
- Yandex SDK adapter (documented API only), MockSDK for dev/web, NullSDK offline fallback.
- Rewarded/interstitial orchestration with full pause; IAP with restore, unprocessed purchases and consume-after-save.
- Procedural pixel art generator (atlases), procedural audio (SFX + music) with voice limiting.
- RU/EN localisation, desktop side panels and keyboard shortcuts, safe-area/resize handling.
- Economy simulation (physics-calibrated) and level-target fitting; Vitest + Playwright suites.
- Store assets (icon, covers, hero, banner, 16 screenshots), store texts, Yandex zip packer with validation.

### Fixed during development
- Matter images were scaled ×2 including their bodies (coins had a 38 px radius) → textures pre-scaled in the atlas.
- Coins wedging between platforms/walls → ≥46 px clearance rule; zero static friction on statics.
- MockSDK chunk leaked into the Yandex build → statically removed (validated by the packer).
- FIT canvas did not shrink on window resize → explicit refit on resize/orientation/ResizeObserver.
- Several level-ups at once opened a chain of popups → aggregated into one.
