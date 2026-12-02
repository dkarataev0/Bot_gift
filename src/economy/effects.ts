import { BALANCE } from '../config/balance';
import { COIN_TIERS, MAX_TIER } from '../config/coins';
import { LEVELS, MAX_LEVEL } from '../config/levels';
import { LOCATIONS } from '../config/locations';
import { PLATFORM_TYPES } from '../config/platforms';
import { UPGRADE_BY_ID } from '../config/upgrades';
import type { GameState } from '../core/state';

type S = Pick<GameState, 'upgrades'>;

export const lvl = (s: S, id: string): number => s.upgrades[id] ?? 0;
const per = (id: string): number => UPGRADE_BY_ID[id].per;

/** Additive bonus on base hit value. */
export function hitValueMult(s: S): number {
  return 1 + lvl(s, 'hit1') * per('hit1') + lvl(s, 'hit2') * per('hit2') + lvl(s, 'hit3') * per('hit3') + lvl(s, 'hit4') * per('hit4');
}

/** Multiplicative global multipliers from upgrades. */
export function globalUpgradeMult(s: S): number {
  return Math.pow(per('mult1'), lvl(s, 'mult1')) * Math.pow(per('mult2'), lvl(s, 'mult2')) * Math.pow(per('mult3'), lvl(s, 'mult3'));
}

export function prestigeMult(s: Pick<GameState, 'prestige'>): number {
  return 1 + s.prestige.points * BALANCE.prestigeBonusPerPoint;
}

/** Everything except per-hit randomness (crit) and platform type. */
export function incomeMultiplier(s: GameState, includeBoosts = true): number {
  let m = hitValueMult(s) * globalUpgradeMult(s) * prestigeMult(s) * LOCATIONS[s.location].incomeMult;
  if (s.purchases.incomeX2) m *= 2;
  if (includeBoosts) {
    if (s.boosts.income > 0) m *= 2;
    if (s.event.kind === 'goldrush' && s.event.remaining > 0) m *= 3;
  }
  return m;
}

export function coinValue(tier: number): number {
  return COIN_TIERS[Math.min(MAX_TIER, tier)].value;
}

export function maxCoins(s: S): number {
  return BALANCE.baseMaxCoins + lvl(s, 'maxcoins1') * per('maxcoins1') + lvl(s, 'maxcoins2') * per('maxcoins2');
}

export function maxPlatforms(s: S): number {
  return BALANCE.baseMaxPlatforms + lvl(s, 'slots') * per('slots');
}

export function generatorInterval(s: GameState): number {
  const f = Math.pow(1 - per('gen1'), lvl(s, 'gen1')) * Math.pow(1 - per('gen2'), lvl(s, 'gen2')) * Math.pow(1 - per('gen3'), lvl(s, 'gen3'));
  let ms = BALANCE.generatorIntervalMs * f;
  if (s.boosts.overclock > 0) ms *= 0.5;
  if (s.event.kind === 'overload' && s.event.remaining > 0) ms *= 0.35;
  return Math.max(BALANCE.generatorMinIntervalMs, ms);
}

export function bounceBonus(s: S): number {
  return lvl(s, 'bounce') * per('bounce');
}

export function critChance(s: S): number {
  return BALANCE.critChanceBase + lvl(s, 'critc') * per('critc');
}
export function critMult(s: S): number {
  return BALANCE.critMultBase + lvl(s, 'critm') * per('critm');
}

export function mintTier(s: S): number {
  return lvl(s, 'minttier');
}

export function coinCost(s: GameState): number {
  const disc = 1 - lvl(s, 'coindisc') * per('coindisc');
  return Math.ceil(BALANCE.coinBaseCost * Math.pow(BALANCE.coinCostGrowth, s.coinsBought) * Math.pow(BALANCE.tierPriceFactor, mintTier(s)) * disc);
}

export function platformCost(s: GameState): number {
  const disc = 1 - lvl(s, 'platdisc') * per('platdisc');
  return Math.ceil(BALANCE.platformBaseCost * Math.pow(BALANCE.platformCostGrowth, s.platformsBought) * disc);
}

export function upgradeCost(s: S, id: string): number {
  const u = UPGRADE_BY_ID[id];
  const disc = 1 - lvl(s, 'upgdisc') * per('upgdisc');
  return Math.ceil(u.baseCost * Math.pow(u.growth, lvl(s, id)) * disc);
}

export function platformUpgradeCost(s: S, toType: number): number {
  const disc = 1 - lvl(s, 'upgdisc') * per('upgdisc');
  return Math.ceil(PLATFORM_TYPES[toType].upgradeCost * disc);
}

export function levelTarget(s: GameState): number {
  const def = LEVELS[Math.min(MAX_LEVEL, s.level) - 1];
  return Math.ceil(def.target * (1 - lvl(s, 'lvlspeed') * per('lvlspeed')));
}

export function levelRewardMult(s: S): number {
  return 1 + lvl(s, 'lvlreward') * per('lvlreward');
}

export function offlineEfficiency(s: S): number {
  return Math.min(1, BALANCE.offlineEfficiencyBase + lvl(s, 'offeff') * per('offeff'));
}

export function offlineCapMs(s: S): number {
  return Math.min(BALANCE.offlineCapHoursMax, BALANCE.offlineCapHoursBase + lvl(s, 'offcap') * per('offcap')) * 3600_000;
}

export function autoMergeInterval(s: S): number {
  return BALANCE.autoMergeIntervalBaseMs * Math.pow(1 - per('automerge_spd'), lvl(s, 'automerge_spd'));
}

export function boostDurationMult(s: S): number {
  return 1 + lvl(s, 'boostdur') * per('boostdur');
}

export function prestigePointsFor(runEarned: number): number {
  if (runEarned < BALANCE.prestigeDivisor) return 0;
  return Math.floor(Math.pow(runEarned / BALANCE.prestigeDivisor, BALANCE.prestigeExponent));
}

/** Platform-type specific chances. */
export const platformBonus = {
  electricChain: (s: S) => 0.12 + lvl(s, 'electric') * per('electric'),
  magnetMult: (s: S) => 1 + lvl(s, 'magnet') * per('magnet'),
  plasmaCrit: (s: S) => 0.08 + lvl(s, 'plasma') * per('plasma'),
  goldPack: (s: S) => 0.04 + lvl(s, 'goldrain') * per('goldrain'),
  quantumTeleport: (s: S) => 0.08 + lvl(s, 'quantum') * per('quantum'),
};
