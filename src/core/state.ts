import { BALANCE } from '../config/balance';

export const SAVE_VERSION = 3;

export interface CoinData { id: number; tier: number }
export interface PlatformData { id: number; type: number; slot: number; angle: number }
export interface QuestState { id: string; goal: number; progress: number; claimed: boolean }
export interface AchState { done: boolean; claimed: boolean }

export interface Stats {
  hits: number;
  merges: number;
  coinsBought: number;
  platformsBought: number;
  upgradesBought: number;
  crits: number;
  maxTier: number;
  eventsCaught: number;
  adsWatched: number;
  playTimeMs: number;
  daysPlayed: number;
}

export interface GameState {
  version: number;
  savedAt: number;
  /** Last time the game was active (real ms); used for offline income. */
  lastSeen: number;
  money: number;
  gems: number;
  nextId: number;
  coins: CoinData[];
  platforms: PlatformData[];
  /** Purchases counters for price growth (reset on prestige). */
  coinsBought: number;
  platformsBought: number;
  upgrades: Record<string, number>;
  level: number;
  levelEarned: number;
  runEarned: number;
  lifetimeEarned: number;
  location: number;
  /** Rolling income/sec saved for offline computation. */
  savedIps: number;
  prestige: { count: number; points: number };
  /** Remaining game-time ms for boosts. */
  boosts: { income: number; automerge: number; overclock: number };
  event: { kind: string | null; remaining: number; next: number };
  quests: { day: string; list: QuestState[] };
  daily: { streak: number; lastDay: string; claimedToday: boolean };
  achievements: Record<string, AchState>;
  stats: Stats;
  /** Highest tier ever discovered (collection). */
  discovered: number[];
  purchases: { noAds: boolean; incomeX2: boolean; premiumSkin: boolean; starterPack: boolean; tokens: string[] };
  skins: { owned: string[]; active: string };
  settings: { music: boolean; sfx: boolean; musicVol: number; sfxVol: number; quality: 'auto' | 'high' | 'low'; lang: '' | 'ru' | 'en' };
  tutorial: { step: number; done: boolean };
  /** Monotonic counter, protects from overwriting newer cloud progress. */
  saveSeq: number;
}

export function createInitialState(now = Date.now()): GameState {
  const coins: CoinData[] = [];
  let id = 1;
  for (let i = 0; i < BALANCE.startCoins; i++) coins.push({ id: id++, tier: 0 });
  const platforms: PlatformData[] = [];
  // first platform under the nozzle
  for (let i = 0; i < BALANCE.startPlatforms; i++) platforms.push({ id: id++, type: 0, slot: 7, angle: -10 });
  return {
    version: SAVE_VERSION,
    savedAt: now,
    lastSeen: now,
    money: BALANCE.startMoney,
    gems: BALANCE.startGems,
    nextId: id,
    coins,
    platforms,
    coinsBought: 0,
    platformsBought: 0,
    upgrades: {},
    level: 1,
    levelEarned: 0,
    runEarned: 0,
    lifetimeEarned: 0,
    location: 0,
    savedIps: 0,
    prestige: { count: 0, points: 0 },
    boosts: { income: 0, automerge: 0, overclock: 0 },
    event: { kind: null, remaining: 0, next: BALANCE.eventMinIntervalMs },
    quests: { day: '', list: [] },
    daily: { streak: 0, lastDay: '', claimedToday: false },
    achievements: {},
    stats: {
      hits: 0, merges: 0, coinsBought: 0, platformsBought: 0, upgradesBought: 0, crits: 0,
      maxTier: 0, eventsCaught: 0, adsWatched: 0, playTimeMs: 0, daysPlayed: 0,
    },
    discovered: [0],
    purchases: { noAds: false, incomeX2: false, premiumSkin: false, starterPack: false, tokens: [] },
    skins: { owned: ['standard'], active: 'standard' },
    settings: { music: true, sfx: true, musicVol: 0.5, sfxVol: 0.8, quality: 'auto', lang: '' },
    tutorial: { step: 0, done: false },
    saveSeq: 0,
  };
}

/** Progress score used to choose between local and cloud saves. */
export function progressScore(s: Pick<GameState, 'lifetimeEarned' | 'prestige' | 'level'>): number {
  return s.prestige.count * 1e6 + s.prestige.points * 1e3 + Math.log10(1 + s.lifetimeEarned) * 10 + s.level;
}
