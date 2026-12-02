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
export const LEVEL_TARGET_BASE = 1200;
export const LEVEL_TARGET_GROWTH = 3.05;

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
  const target = Math.round(LEVEL_TARGET_BASE * Math.pow(LEVEL_TARGET_GROWTH, i));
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
