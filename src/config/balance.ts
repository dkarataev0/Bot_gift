/**
 * Core balance. All numbers are a tunable hypothesis; verify with
 *   npm run simulate
 * See ECONOMY.md for the reasoning.
 */
export const BALANCE = {
  startMoney: 100,
  startCoins: 2,
  startPlatforms: 1,
  startGems: 25,

  coinBaseCost: 50,
  coinCostGrowth: 1.16,
  /** Buying a coin of tier k costs coinCost * tierPriceFactor^k (k from the "mint tier" upgrade). */
  tierPriceFactor: 2,

  platformBaseCost: 250,
  platformCostGrowth: 1.65,

  baseMaxCoins: 8,
  baseMaxPlatforms: 3,

  /** Generator: interval between emissions (ms). */
  generatorIntervalMs: 200,
  generatorMinIntervalMs: 40,

  critChanceBase: 0.02,
  critMultBase: 5,

  offlineEfficiencyBase: 0.5,
  offlineCapHoursBase: 2,
  offlineCapHoursMax: 8,
  /** Minimum away time before the offline popup is shown. */
  offlineMinSeconds: 60,

  autoMergeIntervalBaseMs: 9000,

  boostIncomeX2Ms: 5 * 60_000,
  boostAutoMergeMs: 3 * 60_000,
  boostOverclockMs: 2 * 60_000,

  gemCostIncomeBoost: 20,
  gemCostOverclock: 15,
  gemCostAutoMerge: 15,

  /** Rewarded ad cooldown per reward type (ms, real time). */
  adCooldownMs: 45_000,
  /** Interstitials: not in the first N ms of the session and at most once per interval. */
  interstitialGraceMs: 5 * 60_000,
  interstitialMinIntervalMs: 3 * 60_000,

  prestigeUnlockLevel: 15,
  /** prestige points = floor((runEarned / prestigeDivisor) ^ prestigeExponent) */
  prestigeDivisor: 1e12,
  prestigeExponent: 0.3,
  prestigeBonusPerPoint: 0.05,

  eventMinIntervalMs: 6 * 60_000,
  eventMaxIntervalMs: 10 * 60_000,
};
