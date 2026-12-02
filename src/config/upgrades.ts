export type UpgradeCategory = 'income' | 'physics' | 'generator' | 'merge' | 'offline' | 'crit' | 'boost' | 'discount' | 'progress' | 'platform';

export interface UpgradeDef {
  id: string;
  cat: UpgradeCategory;
  icon: string;
  max: number;
  baseCost: number;
  growth: number;
  unlockLevel: number;
  /** Effect per level (meaning depends on id; see economy/effects.ts). */
  per: number;
}

const U = (id: string, cat: UpgradeCategory, icon: string, max: number, baseCost: number, growth: number, unlockLevel: number, per: number): UpgradeDef =>
  ({ id, cat, icon, max, baseCost, growth, unlockLevel, per });

/** 34 upgrades distributed across the 24 levels. */
export const UPGRADES: UpgradeDef[] = [
  // income per hit (additive %)
  U('hit1', 'income', 'cash', 20, 150, 1.75, 1, 0.25),
  U('hit2', 'income', 'cash', 15, 2.5e5, 1.7, 6, 0.5),
  U('hit3', 'income', 'cash', 12, 4e9, 1.8, 12, 1.0),
  U('hit4', 'income', 'cash', 10, 2e14, 1.9, 19, 2.0),
  // global multipliers (multiplicative)
  U('mult1', 'income', 'star', 8, 8_000, 4.5, 4, 1.3),
  U('mult2', 'income', 'star', 6, 1e9, 6, 10, 1.6),
  U('mult3', 'income', 'star', 5, 1e15, 8, 18, 2),
  // physics
  U('bounce', 'physics', 'arrow_up', 10, 400, 1.9, 2, 0.035),
  U('maxcoins1', 'physics', 'coinplus', 12, 300, 2.1, 1, 2),
  U('maxcoins2', 'physics', 'coinplus', 6, 1e10, 3, 14, 2),
  U('slots', 'platform', 'platplus', 10, 900, 2.6, 2, 1),
  // generator
  U('gen1', 'generator', 'gear', 10, 250, 1.85, 1, 0.08),
  U('gen2', 'generator', 'gear', 8, 2e6, 2.2, 8, 0.07),
  U('gen3', 'generator', 'gear', 6, 5e12, 2.6, 16, 0.06),
  // merge
  U('automerge', 'merge', 'merge', 1, 25_000, 1, 5, 1),
  U('automerge_spd', 'merge', 'merge', 6, 80_000, 2.6, 7, 0.15),
  U('mergebonus', 'merge', 'merge', 5, 40_000, 3, 4, 10),
  U('minttier', 'merge', 'coinplus', 9, 50_000, 9, 5, 1),
  // offline
  U('offeff', 'offline', 'clock', 5, 1_000, 2.8, 3, 0.1),
  U('offcap', 'offline', 'clock', 6, 2_500, 3, 5, 1),
  // crit
  U('critc', 'crit', 'bolt', 10, 1_500, 2.2, 3, 0.015),
  U('critm', 'crit', 'bolt', 10, 5e5, 2.6, 9, 1),
  // boosts
  U('boostdur', 'boost', 'bolt', 10, 8_000, 2.3, 4, 0.1),
  U('eventfreq', 'boost', 'star', 5, 3e6, 3, 8, 0.1),
  // discounts
  U('coindisc', 'discount', 'cart', 10, 700, 2.2, 2, 0.03),
  U('platdisc', 'discount', 'cart', 10, 3_000, 2.4, 4, 0.04),
  U('upgdisc', 'discount', 'cart', 8, 1e5, 2.8, 6, 0.05),
  // progression
  U('lvlspeed', 'progress', 'prestige', 8, 2e4, 3.5, 6, 0.04),
  U('lvlreward', 'progress', 'gift', 5, 6_000, 3, 3, 0.2),
  U('gemfind', 'progress', 'gem', 5, 1e7, 4, 11, 1),
  // platform specialisations
  U('electric', 'platform', 'bolt', 5, 3e6, 3, 9, 0.05),
  U('magnet', 'platform', 'platplus', 5, 4e7, 3, 11, 0.2),
  U('plasma', 'platform', 'bolt', 5, 1e9, 3, 14, 0.04),
  U('goldrain', 'platform', 'cash', 5, 3e10, 3, 17, 0.02),
  U('quantum', 'platform', 'prestige', 5, 1e12, 3, 20, 0.03),
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
