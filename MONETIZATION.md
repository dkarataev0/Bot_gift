# Monetization

Principle: the game is fully playable and completable without ads or purchases. Ads and IAP only accelerate
or decorate. Nothing earned is lost when the player declines an ad (offline income and level rewards are
credited first; the ad adds a bonus copy).

## Rewarded video (`ysdk.adv.showRewardedVideo`)
| Placement id | Where | Reward |
|---|---|---|
| `offline_x2` | Offline popup | +100% of the offline income (base already credited) |
| `income_x2` | Shop → Free | Income ×2 for 5 min (+booster duration upgrade) |
| `free_coin` | Shop → Free | One coin of the current mint tier |
| `free_platform` | Shop → Free | One platform (if a slot is free) |
| `achievement_x2` | Tasks → Achievements | Double gems for an achievement |
| `automerge` | Shop → Free | Temporary auto-merge 3 min |
| `level_x2` | Level-up popup | Level money reward again |
| `daily_x2` | Daily reward | Double daily reward |

Guarantees (`src/services/AdService.ts`):
- reward granted **only** after `onRewarded`, evaluated when `onClose` fires; closed early → no reward, toast;
- one grant per request id; only one ad at a time; 45 s cooldown per placement (`BALANCE.adCooldownMs`);
- `onOpen` → `pause('ad')`: physics step stops, income/boost/event timers stop, tweens & scene time paused,
  AudioContext suspended, `GameplayAPI.stop()`; `onClose`/`onError` → full restore + `GameplayAPI.start()`;
- errors → toast, game continues.

## Interstitial (`ysdk.adv.showFullscreenAdv`)
Only at natural pauses: relocating to a new location and after prestige. Never during the first 5 minutes of a
session, never before the tutorial is finished, at most once per 3 minutes, never for `no_ads` owners.
The platform's own start-of-game fullscreen ad is handled by `game_api_pause/resume`.
No ads on timers, no banners, no fake ad imitation in the Yandex build (MockSDK exists only in dev/web builds).

## In-app purchases (`ysdk.payments`)
| Product id | Type | Grant |
|---|---|---|
| `gems_100` | consumable | 100 gems |
| `gems_500` | consumable | 500 gems |
| `gems_1200` | consumable | 1 200 gems |
| `gems_3000` | consumable | 3 000 gems |
| `gems_7500` | consumable | 7 500 gems |
| `starter_pack` | consumable | 300 gems + 30 min of income (min $5 000) + income ×2 for 30 min |
| `no_ads` | permanent | disables interstitials (rewarded stay available, opt-in) |
| `permanent_income_x2` | permanent | income ×2 forever |
| `premium_factory_skin` | permanent | “Premium ice” factory skin |

Flow (`src/services/PurchaseService.ts`):
1. Prices/titles come only from `payments.getCatalog()` (no hard-coded prices). If payments are unavailable
   or the catalog is empty, the shop shows “Purchases are unavailable” and hides buy buttons.
2. `purchase({id})` → grant → store `purchaseToken` in the save → save locally + cloud with `flush=true` →
   **then** `consumePurchase(token)` for consumables.
3. Startup `getPurchases()`: permanent items re-applied (restores on any browser/device of the same account);
   unconsumed consumables are granted once (token not in the save) or only consumed (token already in the save).
4. “Restore purchases” button runs step 3 manually. Double-tap guarded by an in-flight set.

Gem sinks (all optional): income ×2 (20), overclock (15), auto-merge (15), cash bundle (30), rare coin (40), skins (150/400).
