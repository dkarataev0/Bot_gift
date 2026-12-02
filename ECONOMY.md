# Economy

All numbers live in `src/config/*` (balance.ts, coins.ts, platforms.ts, levels.ts, locations.ts, upgrades.ts,
retention.ts, shop.ts). Formulas: `src/economy/effects.ts`. Verified by `npm run simulate`
(full output: `docs/economy-simulation.txt`).

## Currencies
- **Money ($)** — earned by hits; spent on coins, platforms, upgrades, platform upgrades.
- **Gems** — premium: start 25; from levels (5–21 each), daily rewards, quests (6–12), achievements (5–100),
  rewarded “x2” claims and IAP. Spent on optional boosts, cash/coin packs and skins. Never required.

## Start & prices
| Parameter | Value |
|---|---|
| Start balance / coins / platforms | $100 / 2 copper / 1 metal |
| Coin price | `50 × 1.16^bought × 2^mintTier × (1 − discount)` |
| Platform price | `250 × 1.65^bought × (1 − discount)` |
| Upgrade price | `base × growth^level × (1 − engineering discount)` (35 upgrades, see upgrades.ts) |
| Platform type upgrade | fixed per type: 600 → 5e11 |
| Level 1 reward | $500 (+5 gems); later 35% of the level target |

## Income per hit
`coinValue(tier) × platformMult × (1 + Σ hit upgrades) × Π multiplier upgrades × locationMult ×
(1 + 0.05·prestigePoints) × [×2 IAP] × [×2 boost] × [×3 Gold Rush]` × crit (2% base, ×5).
Coin value: `3^tier` → merging two coins (2·v) gives 3·v (+50%) and frees a hopper slot.

## Physics-calibrated hit rates
`scripts/calibrate-physics.mjs` runs the real Matter field in Chromium (60 s per cell after warm-up) and stores
hits per coin per second for coins {2…40} × platforms {1…13} × generator level {0,10,18}
(`docs/physics-calibration.json`). Total hits/s grow with platforms (≈1.3 → 31) and saturate around
16–24 coins unless the generator is upgraded — this is what makes merging (value) more important than
raw coin count in the mid/late game.

| coins \ platforms | 1 | 4 | 9 | 13 |
|---|---|---|---|---|
| 8 (gen 0) | 3.2 | 5.5 | 6.2 | 7.8 |
| 16 (gen 0) | 4.0 | 9.2 | 11.8 | 15.1 |
| 40 (gen 18) | 4.8 | 17.0 | 25.7 | 31.7 |

## Level pacing
Level targets are fitted (`scripts/fit-levels.ts`, fixed-point iteration) so that the fast bot spends
≈4 min on level 1 ramping to ≈20 min per level at the end. Targets: 3.4K, 84K, 170K, 1.1M, 46M, 560M, 7.8B,
10B, 39B, 3.8T, 32T, 590T, 890T, 1.4Qa, 1.5Qa, 2.3Qa, 2.4Qa, 5.2Qa, 14Qa, 16Qa, 200Qa, 660Qa, 1.1Qi.

## Simulation results (active play, no ads, no purchases)
| Milestone | Target | Fast bot | Human-like bot |
|---|---|---|---|
| First purchase (coin, tutorial step 1) | 10–20 s | 0 s (start money allows it; humans follow the tutorial) | 0 s |
| First upgrade | 10–20 s | 30 s | 32 s |
| First merge | 1–2 min | 1 min 42 s | 2 min 32 s |
| First level-up | 3–5 min | 3 min 40 s | 3 min 41 s |
| New location 2 | regular unlocks | ~14 min | ~12 min |
| Full first run (level 24) | several hours | ~8 h | ~6 h |
| Second run after prestige (+69 pts = +345%) | faster | ~1 h 50 min | ~50 min |
| Longest gap between purchases | no dead ends | 25 min (late game) | 23 min |

Notes:
- Real players are slower than bots (reaction, offline time) but earn offline income (50–100%, ≤8 h),
  daily rewards, quests and event bonuses, which the simulation ignores.
- No progress gate needs ads or IAP: all rewards from ads are optional bonuses; IAP items are boosts/cosmetics.
- Prestige: `points = floor((runEarned / 1e12)^0.3)`, +5% income per point, available from level 15.
- Price growth: coins ×1.16 and platforms ×1.65 per purchase; upgrades ×1.55–9 per level depending on power.
  The hopper cap (8 → 40) and the 13-platform limit force merging and platform upgrades instead of endless buying.

## How to rebalance
1. Edit numbers in `src/config/*`.
2. If physics changed: run the calibration (`npm run build && npx vite preview --port 4174 &`,
   `URL=http://localhost:4174/ node scripts/calibrate-physics.mjs`).
3. `NO_SIM_MAIN=1 npx vite-node scripts/fit-levels.ts` → paste `LEVEL_TARGETS` into levels.ts.
4. `npm run simulate > docs/economy-simulation.txt` and update this table.
