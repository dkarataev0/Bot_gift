export interface DailyReward {
  day: number;
  gems: number;
  /** Money expressed in seconds of current income (min 200$). */
  incomeSeconds: number;
  boost?: 'income' | 'automerge' | 'overclock';
}

export const DAILY_REWARDS: DailyReward[] = [
  { day: 1, gems: 5, incomeSeconds: 120 },
  { day: 2, gems: 8, incomeSeconds: 180 },
  { day: 3, gems: 10, incomeSeconds: 240, boost: 'overclock' },
  { day: 4, gems: 12, incomeSeconds: 300 },
  { day: 5, gems: 15, incomeSeconds: 420, boost: 'automerge' },
  { day: 6, gems: 20, incomeSeconds: 600 },
  { day: 7, gems: 50, incomeSeconds: 900, boost: 'income' },
];

export type QuestKind = 'earn' | 'merge' | 'buycoin' | 'hits' | 'upgrade' | 'platform' | 'tier' | 'event';

export interface QuestTemplate {
  id: string;
  kind: QuestKind;
  /** Base goal; earn quests scale with income. */
  goal: number;
  gems: number;
  minLevel: number;
}

export const QUEST_POOL: QuestTemplate[] = [
  { id: 'q_earn', kind: 'earn', goal: 600, gems: 10, minLevel: 1 },
  { id: 'q_merge', kind: 'merge', goal: 8, gems: 8, minLevel: 1 },
  { id: 'q_buycoin', kind: 'buycoin', goal: 6, gems: 6, minLevel: 1 },
  { id: 'q_hits', kind: 'hits', goal: 1500, gems: 8, minLevel: 1 },
  { id: 'q_upgrade', kind: 'upgrade', goal: 5, gems: 8, minLevel: 2 },
  { id: 'q_platform', kind: 'platform', goal: 2, gems: 6, minLevel: 1 },
  { id: 'q_tier', kind: 'tier', goal: 2, gems: 12, minLevel: 3 },
  { id: 'q_event', kind: 'event', goal: 1, gems: 10, minLevel: 4 },
];

export type AchKind = 'earned' | 'tier' | 'merges' | 'level' | 'platforms' | 'hits' | 'prestige' | 'crits' | 'days';

export interface AchievementDef {
  id: string;
  kind: AchKind;
  goal: number;
  gems: number;
}

const A = (id: string, kind: AchKind, goal: number, gems: number): AchievementDef => ({ id, kind, goal, gems });

export const ACHIEVEMENTS: AchievementDef[] = [
  A('earn_1k', 'earned', 1e3, 5),
  A('earn_100k', 'earned', 1e5, 10),
  A('earn_10m', 'earned', 1e7, 15),
  A('earn_1b', 'earned', 1e9, 25),
  A('earn_1t', 'earned', 1e12, 40),
  A('earn_1qa', 'earned', 1e15, 60),
  A('earn_1qi', 'earned', 1e18, 100),
  A('tier_3', 'tier', 3, 5),
  A('tier_5', 'tier', 5, 10),
  A('tier_7', 'tier', 7, 15),
  A('tier_9', 'tier', 9, 20),
  A('tier_11', 'tier', 11, 30),
  A('tier_13', 'tier', 13, 50),
  A('tier_15', 'tier', 15, 100),
  A('merge_10', 'merges', 10, 5),
  A('merge_100', 'merges', 100, 15),
  A('merge_1000', 'merges', 1000, 40),
  A('level_5', 'level', 5, 10),
  A('level_10', 'level', 10, 20),
  A('level_15', 'level', 15, 30),
  A('level_20', 'level', 20, 50),
  A('level_24', 'level', 24, 100),
  A('plat_5', 'platforms', 5, 10),
  A('plat_10', 'platforms', 10, 20),
  A('hits_10k', 'hits', 1e4, 10),
  A('hits_1m', 'hits', 1e6, 40),
  A('crit_100', 'crits', 100, 10),
  A('prestige_1', 'prestige', 1, 50),
  A('prestige_5', 'prestige', 5, 100),
  A('days_7', 'days', 7, 30),
];

export interface SkinDef {
  id: string;
  /** Frame/wall tint and HUD accent. */
  frame: number;
  accent: number;
  unlock: { type: 'default' } | { type: 'achievement'; id: string } | { type: 'gems'; cost: number } | { type: 'level'; level: number } | { type: 'purchase'; product: string };
}

export const SKINS: SkinDef[] = [
  { id: 'standard', frame: 0xffffff, accent: 0xffcc33, unlock: { type: 'default' } },
  { id: 'rust', frame: 0xe0a080, accent: 0xe8833a, unlock: { type: 'achievement', id: 'merge_100' } },
  { id: 'emerald', frame: 0xa8f0c0, accent: 0x3ccf6e, unlock: { type: 'gems', cost: 150 } },
  { id: 'neon', frame: 0xf0a8ff, accent: 0xff3dd8, unlock: { type: 'level', level: 16 } },
  { id: 'royal', frame: 0xffe08a, accent: 0xffcc33, unlock: { type: 'gems', cost: 400 } },
  { id: 'premium', frame: 0x9fe8ff, accent: 0x2ee8ff, unlock: { type: 'purchase', product: 'premium_factory_skin' } },
];

export type EventKind = 'goldrush' | 'overload' | 'meteor';
export const EVENTS: { kind: EventKind; durationMs: number }[] = [
  { kind: 'goldrush', durationMs: 30_000 },
  { kind: 'overload', durationMs: 30_000 },
  { kind: 'meteor', durationMs: 20_000 },
];
