import { LOCATIONS } from './locations';

export interface LevelDef {
  level: number;
  /** Money that must be earned during this level to reach the next one. */
  target: number;
  rewardMoney: number;
  rewardGems: number;
  /** Feature unlocked when this level is reached (localisation key). */
  unlocks: string[];
}

export const MAX_LEVEL = 24;
/**
 * Money to earn on each level. Fitted by scripts/fit-levels.ts so the optimal bot
 * spends ~4 min on level 1 ramping to ~20 min on level 23 (≈4.7 h per first run).
 */
export const LEVEL_TARGETS = [3.4e3, 8.4e4, 1.7e5, 1.1e6, 4.6e7, 5.6e8, 7.8e9, 1.0e10, 3.9e10, 3.8e12, 3.2e13, 5.9e14, 8.9e14, 1.4e15, 1.5e15, 2.3e15, 2.4e15, 5.2e15, 1.4e16, 1.6e16, 2.0e17, 6.6e17, 1.1e18, 2.5e18];

const UNLOCKS: Record<number, string[]> = {
  2: ['unlock.spring', 'unlock.upgrades'],
  3: ['unlock.quests'],
  4: ['unlock.location', 'unlock.reinforced'],
  5: ['unlock.automerge', 'unlock.minttier'],
  6: ['unlock.double'],
  7: ['unlock.location'],
  9: ['unlock.electric'],
  10: ['unlock.location'],
  11: ['unlock.magnetic'],
  13: ['unlock.location'],
  14: ['unlock.plasma'],
  15: ['unlock.prestige'],
  16: ['unlock.location'],
  17: ['unlock.gold'],
  19: ['unlock.location'],
  20: ['unlock.quantum'],
  22: ['unlock.location'],
};

export const LEVELS: LevelDef[] = Array.from({ length: MAX_LEVEL }, (_, i) => {
  const level = i + 1;
  const target = LEVEL_TARGETS[i];
  return {
    level,
    target,
    rewardMoney: level === 1 ? 500 : Math.round(target * 0.35),
    rewardGems: 5 + Math.floor(level / 3) * 2,
    unlocks: UNLOCKS[level + 1] ?? [],
  };
});

export function locationForLevel(level: number): number {
  let loc = 0;
  for (const l of LOCATIONS) if (level >= l.unlockLevel) loc = l.id;
  return loc;
}
