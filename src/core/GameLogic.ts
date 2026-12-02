import { BALANCE } from '../config/balance';
import { MAX_TIER } from '../config/coins';
import { LEVELS, MAX_LEVEL } from '../config/levels';
import { LOCATIONS } from '../config/locations';
import { PLATFORM_TYPES } from '../config/platforms';
import { ACHIEVEMENTS, DAILY_REWARDS, EVENTS, QUEST_POOL, SKINS, type AchKind, type QuestKind } from '../config/retention';
import { PRODUCT_BY_ID } from '../config/shop';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { HARD_COIN_LIMIT } from '../config/physics';
import * as fx from '../economy/effects';
import { findFreeSlot, isPlacementValid } from '../physics/geometry';
import { Emitter } from './events';
import { createInitialState, type CoinData, type GameState, type PlatformData } from './state';

export type Fail = 'money' | 'cap' | 'level' | 'max' | 'slot' | 'gems' | 'none';
export interface Result { ok: boolean; reason?: Fail }

export interface HitResult {
  amount: number;
  crit: boolean;
  chain: boolean;
  pack: boolean;
  teleport: boolean;
  double: boolean;
}

export interface LogicOptions {
  now?: () => number;
  rng?: () => number;
}

const OK: Result = { ok: true };
const fail = (reason: Fail): Result => ({ ok: false, reason });

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure game logic. Owns GameState; the Phaser layer listens to events and
 * reports physics hits. No rendering / Phaser imports here.
 */
export class GameLogic extends Emitter {
  state: GameState;
  now: () => number;
  rng: () => number;

  private ipsBuckets: number[] = [];
  private ipsCurrent = 0;
  private ipsTimer = 0;
  private autoMergeTimer = 0;
  private achCheckTimer = 0;
  /** Coins temporarily reserved by the view (merge animation). */
  readonly busy = new Set<number>();

  constructor(state?: GameState, opts: LogicOptions = {}) {
    super();
    this.state = state ?? createInitialState();
    this.now = opts.now ?? (() => Date.now());
    this.rng = opts.rng ?? Math.random;
  }

  // ------------------------------------------------------------------ getters
  get coinCost(): number { return fx.coinCost(this.state); }
  get platformCost(): number { return fx.platformCost(this.state); }
  get maxCoins(): number { return Math.min(HARD_COIN_LIMIT, fx.maxCoins(this.state)); }
  get maxPlatforms(): number { return fx.maxPlatforms(this.state); }
  get ips(): number {
    if (this.ipsBuckets.length === 0) return this.state.savedIps;
    return this.ipsBuckets.reduce((a, b) => a + b, 0) / this.ipsBuckets.length;
  }
  get levelTarget(): number { return fx.levelTarget(this.state); }
  get levelProgress(): number {
    if (this.state.level >= MAX_LEVEL) return 1;
    return Math.min(1, this.state.levelEarned / this.levelTarget);
  }
  /** Highest location unlocked by level. */
  get unlockedLocation(): number {
    let loc = 0;
    for (const l of LOCATIONS) if (this.state.level >= l.unlockLevel) loc = l.id;
    return loc;
  }
  get canRelocate(): boolean { return this.unlockedLocation > this.state.location; }
  get prestigeGain(): number { return fx.prestigePointsFor(this.state.runEarned); }
  get canPrestige(): boolean { return this.state.level >= BALANCE.prestigeUnlockLevel && this.prestigeGain > 0; }
  get autoMergeActive(): boolean { return fx.lvl(this.state, 'automerge') > 0 || this.state.boosts.automerge > 0; }

  /** Potential income of all coins per single hit on a basic platform (for UI). */
  potentialPerHit(coins: CoinData[] = this.state.coins): number {
    const m = fx.incomeMultiplier(this.state);
    return coins.reduce((a, c) => a + fx.coinValue(c.tier) * m, 0);
  }

  canBuyCoin(): Result {
    if (this.state.coins.length >= this.maxCoins) return fail('cap');
    if (this.state.money < this.coinCost) return fail('money');
    return OK;
  }

  canBuyPlatform(): Result {
    if (this.state.platforms.length >= this.maxPlatforms) return fail('cap');
    if (!findFreeSlot(0, this.state.platforms, this.state.location)) return fail('slot');
    if (this.state.money < this.platformCost) return fail('money');
    return OK;
  }

  // ------------------------------------------------------------------ coins
  private addCoin(tier: number): CoinData {
    const coin = { id: this.state.nextId++, tier: Math.min(MAX_TIER, tier) };
    this.state.coins.push(coin);
    this.discover(coin.tier);
    return coin;
  }

  private discover(tier: number): void {
    if (!this.state.discovered.includes(tier)) {
      this.state.discovered.push(tier);
      this.state.discovered.sort((a, b) => a - b);
      this.emit('discovered', tier);
    }
    if (tier > this.state.stats.maxTier) this.state.stats.maxTier = tier;
  }

  buyCoin(free = false): Result {
    if (this.state.coins.length >= this.maxCoins) return fail('cap');
    if (!free) {
      const cost = this.coinCost;
      if (this.state.money < cost) return fail('money');
      this.state.money -= cost;
      this.state.coinsBought++;
    }
    const coin = this.addCoin(fx.mintTier(this.state));
    this.state.stats.coinsBought++;
    this.questProgress('buycoin', 1);
    this.emit('coinAdded', coin);
    this.changed(true);
    return OK;
  }

  /** Lowest-tier mergeable pair not reserved by the view. */
  findMergePair(): [CoinData, CoinData] | null {
    const byTier = new Map<number, CoinData>();
    const sorted = [...this.state.coins].sort((a, b) => a.tier - b.tier);
    for (const c of sorted) {
      if (this.busy.has(c.id) || c.tier >= MAX_TIER) continue;
      const other = byTier.get(c.tier);
      if (other) return [other, c];
      byTier.set(c.tier, c);
    }
    return null;
  }

  mergeablePairs(): number {
    const counts = new Map<number, number>();
    for (const c of this.state.coins) {
      if (this.busy.has(c.id) || c.tier >= MAX_TIER) continue;
      counts.set(c.tier, (counts.get(c.tier) ?? 0) + 1);
    }
    let n = 0;
    counts.forEach((v) => (n += Math.floor(v / 2)));
    return n;
  }

  /** Finds a partner of the same tier for a tapped coin. */
  partnerFor(coinId: number): CoinData | null {
    const c = this.state.coins.find((x) => x.id === coinId);
    if (!c || c.tier >= MAX_TIER) return null;
    return this.state.coins.find((x) => x.id !== coinId && x.tier === c.tier && !this.busy.has(x.id)) ?? null;
  }

  merge(aId: number, bId: number): CoinData | null {
    const s = this.state;
    const ai = s.coins.findIndex((c) => c.id === aId);
    const bi = s.coins.findIndex((c) => c.id === bId);
    if (ai < 0 || bi < 0 || aId === bId) return null;
    const a = s.coins[ai];
    const b = s.coins[bi];
    if (a.tier !== b.tier || a.tier >= MAX_TIER) return null;
    s.coins = s.coins.filter((c) => c.id !== aId && c.id !== bId);
    this.busy.delete(aId);
    this.busy.delete(bId);
    const coin = this.addCoin(a.tier + 1);
    s.stats.merges++;
    const bonusLvl = fx.lvl(s, 'mergebonus');
    let bonus = 0;
    if (bonusLvl > 0) {
      bonus = fx.coinValue(coin.tier) * fx.incomeMultiplier(s) * bonusLvl * UPGRADE_BY_ID.mergebonus.per;
      this.earn(bonus);
    }
    this.questProgress('merge', 1);
    if (coin.tier >= 2) this.questProgress('tier', 0, coin.tier);
    const delta = fx.coinValue(coin.tier) - 2 * fx.coinValue(a.tier);
    this.emit('merged', { a: aId, b: bId, coin, bonus, deltaValue: delta * fx.incomeMultiplier(s) });
    this.changed(true);
    return coin;
  }

  /** Mass merge: every available pair once (no cascade within one press). */
  mergeAll(): number {
    const byTier = new Map<number, CoinData[]>();
    for (const c of this.state.coins) {
      if (this.busy.has(c.id) || c.tier >= MAX_TIER) continue;
      const arr = byTier.get(c.tier) ?? [];
      arr.push(c);
      byTier.set(c.tier, arr);
    }
    const pairs: [number, number][] = [];
    byTier.forEach((arr) => {
      for (let i = 0; i + 1 < arr.length; i += 2) pairs.push([arr[i].id, arr[i + 1].id]);
    });
    let n = 0;
    for (const [a, b] of pairs) if (this.merge(a, b)) n++;
    return n;
  }

  // ------------------------------------------------------------------ platforms
  buyPlatform(free = false): Result {
    const s = this.state;
    if (s.platforms.length >= this.maxPlatforms) return fail('cap');
    const spot = findFreeSlot(0, s.platforms, s.location);
    if (!spot) return fail('slot');
    if (!free) {
      const cost = this.platformCost;
      if (s.money < cost) return fail('money');
      s.money -= cost;
      s.platformsBought++;
    }
    const p: PlatformData = { id: s.nextId++, type: 0, slot: spot.slot, angle: spot.angle };
    s.platforms.push(p);
    s.stats.platformsBought++;
    this.questProgress('platform', 1);
    this.emit('platformAdded', p);
    this.changed(true);
    return OK;
  }

  canPlace(id: number, slot: number, angle: number): boolean {
    const p = this.state.platforms.find((x) => x.id === id);
    if (!p) return false;
    return isPlacementValid({ type: p.type, slot, angle, ignoreId: id }, this.state.platforms, this.state.location);
  }

  movePlatform(id: number, slot: number, angle: number): Result {
    const p = this.state.platforms.find((x) => x.id === id);
    if (!p) return fail('none');
    if (!this.canPlace(id, slot, angle)) return fail('slot');
    p.slot = slot;
    p.angle = angle;
    this.emit('platformChanged', p);
    this.changed(true);
    return OK;
  }

  platformUpgradeInfo(id: number): { next: number; cost: number; unlockLevel: number } | null {
    const p = this.state.platforms.find((x) => x.id === id);
    if (!p || p.type >= PLATFORM_TYPES.length - 1) return null;
    const next = p.type + 1;
    return { next, cost: fx.platformUpgradeCost(this.state, next), unlockLevel: PLATFORM_TYPES[next].unlockLevel };
  }

  upgradePlatform(id: number): Result {
    const p = this.state.platforms.find((x) => x.id === id);
    if (!p) return fail('none');
    const info = this.platformUpgradeInfo(id);
    if (!info) return fail('max');
    if (this.state.level < info.unlockLevel) return fail('level');
    if (this.state.money < info.cost) return fail('money');
    // longer platform may not fit: try current spot, then neighbouring angles, then any free slot
    const tryFit = (): { slot: number; angle: number } | null => {
      const others = this.state.platforms;
      if (isPlacementValid({ type: info.next, slot: p.slot, angle: p.angle, ignoreId: p.id }, others, this.state.location)) return { slot: p.slot, angle: p.angle };
      for (const a of [0, -10, 10, -20, 20, -30, 30]) {
        if (isPlacementValid({ type: info.next, slot: p.slot, angle: a, ignoreId: p.id }, others, this.state.location)) return { slot: p.slot, angle: a };
      }
      return findFreeSlot(info.next, others.filter((o) => o.id !== p.id), this.state.location);
    };
    const spot = tryFit();
    if (!spot) return fail('slot');
    this.state.money -= info.cost;
    p.type = info.next;
    p.slot = spot.slot;
    p.angle = spot.angle;
    this.questProgress('upgrade', 1);
    this.emit('platformChanged', p);
    this.changed(true);
    return OK;
  }

  // ------------------------------------------------------------------ upgrades
  upgradeState(id: string): { level: number; max: number; cost: number; locked: boolean; maxed: boolean } {
    const u = UPGRADE_BY_ID[id];
    const level = fx.lvl(this.state, id);
    return { level, max: u.max, cost: fx.upgradeCost(this.state, id), locked: this.state.level < u.unlockLevel, maxed: level >= u.max };
  }

  buyUpgrade(id: string): Result {
    const st = this.upgradeState(id);
    if (st.locked) return fail('level');
    if (st.maxed) return fail('max');
    if (this.state.money < st.cost) return fail('money');
    this.state.money -= st.cost;
    this.state.upgrades[id] = st.level + 1;
    this.state.stats.upgradesBought++;
    this.questProgress('upgrade', 1);
    this.emit('upgraded', id);
    this.changed(true);
    return OK;
  }

  // ------------------------------------------------------------------ income
  /**
   * Called by the physics layer for each validated coin->platform impact.
   * virtualTier: for event coins that are not part of the state (meteor shower).
   */
  registerHit(coinId: number, platformId: number, virtualTier?: number): HitResult | null {
    const s = this.state;
    const tier = virtualTier ?? s.coins.find((c) => c.id === coinId)?.tier;
    const plat = s.platforms.find((p) => p.id === platformId);
    if (tier === undefined || !plat) return null;
    const type = PLATFORM_TYPES[plat.type];
    let amount = fx.coinValue(tier) * fx.incomeMultiplier(s) * type.mult;
    let critChance = fx.critChance(s);
    if (type.effect === 'plasma') critChance += fx.platformBonus.plasmaCrit(s);
    if (type.effect === 'magnetic') amount *= fx.platformBonus.magnetMult(s);
    const crit = this.rng() < critChance;
    if (crit) {
      amount *= fx.critMult(s);
      s.stats.crits++;
    }
    const res: HitResult = {
      amount, crit, chain: false, pack: false, teleport: false, double: type.effect === 'double',
    };
    if (type.effect === 'electric' && this.rng() < fx.platformBonus.electricChain(s)) {
      res.chain = true;
      res.amount += amount * 0.5;
    }
    if (type.effect === 'gold' && this.rng() < fx.platformBonus.goldPack(s)) {
      res.pack = true;
      res.amount += amount * 10;
    }
    if (type.effect === 'quantum' && this.rng() < fx.platformBonus.quantumTeleport(s)) res.teleport = true;
    s.stats.hits++;
    this.questProgress('hits', 1);
    this.earn(res.amount);
    return res;
  }

  /** Adds earned money (counts toward level and statistics). */
  earn(amount: number): void {
    if (!(amount > 0) || !isFinite(amount)) return;
    const s = this.state;
    s.money += amount;
    s.levelEarned += amount;
    s.runEarned += amount;
    s.lifetimeEarned += amount;
    this.ipsCurrent += amount;
    this.questProgress('earn', amount);
    this.checkLevel();
  }

  /** Grants money that should not count as "earned" income for the rate (rewards). */
  grantMoney(amount: number): void {
    if (!(amount > 0) || !isFinite(amount)) return;
    this.state.money += amount;
    this.state.lifetimeEarned += amount;
    this.state.runEarned += amount;
    this.changed(false);
  }

  private checkLevel(): void {
    const s = this.state;
    while (s.level < MAX_LEVEL && s.levelEarned >= this.levelTarget) {
      const target = this.levelTarget;
      const def = LEVELS[s.level - 1];
      s.levelEarned -= target;
      s.level++;
      const mult = fx.levelRewardMult(s);
      const money = Math.round(def.rewardMoney * mult);
      const gems = def.rewardGems + fx.lvl(s, 'gemfind');
      s.money += money;
      s.gems += gems;
      this.emit('levelUp', { level: s.level, money, gems, unlocks: def.unlocks, location: this.unlockedLocation > s.location });
      this.checkAchievements();
      this.changed(true);
    }
  }

  // ------------------------------------------------------------------ tick
  tick(dtMs: number): void {
    const s = this.state;
    s.stats.playTimeMs += dtMs;
    s.boosts.income = Math.max(0, s.boosts.income - dtMs);
    s.boosts.automerge = Math.max(0, s.boosts.automerge - dtMs);
    s.boosts.overclock = Math.max(0, s.boosts.overclock - dtMs);

    // income per second buckets
    this.ipsTimer += dtMs;
    while (this.ipsTimer >= 1000) {
      this.ipsTimer -= 1000;
      this.ipsBuckets.push(this.ipsCurrent);
      this.ipsCurrent = 0;
      if (this.ipsBuckets.length > 30) this.ipsBuckets.shift();
      if (this.ipsBuckets.length >= 5) s.savedIps = this.ips;
    }

    // special events
    if (s.event.kind) {
      s.event.remaining -= dtMs;
      if (s.event.remaining <= 0) {
        const kind = s.event.kind;
        s.event.kind = null;
        s.event.remaining = 0;
        this.emit('eventEnd', kind);
      }
    } else if (s.level >= 3 && s.tutorial.done) {
      s.event.next -= dtMs * (1 + fx.lvl(s, 'eventfreq') * UPGRADE_BY_ID.eventfreq.per);
      if (s.event.next <= 0) this.startEvent();
    }

    // auto merge
    if (this.autoMergeActive) {
      this.autoMergeTimer += dtMs;
      const interval = s.boosts.automerge > 0 ? Math.min(3000, fx.autoMergeInterval(s)) : fx.autoMergeInterval(s);
      if (this.autoMergeTimer >= interval) {
        this.autoMergeTimer = 0;
        const pair = this.findMergePair();
        if (pair) this.emit('autoMerge', pair);
      }
    }

    this.achCheckTimer += dtMs;
    if (this.achCheckTimer > 2000) {
      this.achCheckTimer = 0;
      this.checkAchievements();
    }
  }

  startEvent(kind?: string): void {
    const s = this.state;
    const def = kind ? EVENTS.find((e) => e.kind === kind)! : EVENTS[Math.floor(this.rng() * EVENTS.length)];
    s.event.kind = def.kind;
    s.event.remaining = def.durationMs * fx.boostDurationMult(s);
    s.event.next = BALANCE.eventMinIntervalMs + this.rng() * (BALANCE.eventMaxIntervalMs - BALANCE.eventMinIntervalMs);
    s.stats.eventsCaught++;
    this.questProgress('event', 1);
    this.emit('eventStart', def.kind);
    this.changed(false);
  }

  // ------------------------------------------------------------------ boosts / gems
  activateBoost(kind: 'income' | 'automerge' | 'overclock', baseMs?: number): void {
    const ms = baseMs ?? (kind === 'income' ? BALANCE.boostIncomeX2Ms : kind === 'automerge' ? BALANCE.boostAutoMergeMs : BALANCE.boostOverclockMs);
    this.state.boosts[kind] += ms * fx.boostDurationMult(this.state);
    this.emit('boost', kind);
    this.changed(true);
  }

  spendGems(n: number): boolean {
    if (this.state.gems < n) return false;
    this.state.gems -= n;
    this.changed(true);
    return true;
  }

  addGems(n: number): void {
    this.state.gems += n;
    this.emit('gems', n);
    this.changed(true);
  }

  buyGemOffer(id: string, cost: number): Result {
    if (this.state.gems < cost) return fail('gems');
    if (id === 'coin_pack' && this.state.coins.length >= this.maxCoins) return fail('cap');
    this.state.gems -= cost;
    switch (id) {
      case 'boost_income': this.activateBoost('income'); break;
      case 'boost_overclock': this.activateBoost('overclock'); break;
      case 'boost_automerge': this.activateBoost('automerge'); break;
      case 'cash_pack': this.grantMoney(Math.max(1000, this.ips * 600)); break;
      case 'coin_pack': {
        const tier = Math.max(fx.mintTier(this.state), this.state.stats.maxTier - 2, 0);
        const coin = this.addCoin(tier);
        this.emit('coinAdded', coin);
        break;
      }
    }
    this.changed(true);
    return OK;
  }

  // ------------------------------------------------------------------ location / prestige
  relocate(): Result {
    if (!this.canRelocate) return fail('level');
    const s = this.state;
    s.location = this.unlockedLocation;
    // re-validate platforms against new bumpers
    for (const p of s.platforms) {
      if (!isPlacementValid({ type: p.type, slot: p.slot, angle: p.angle, ignoreId: p.id }, s.platforms, s.location)) {
        const spot = findFreeSlot(p.type, s.platforms.filter((o) => o.id !== p.id), s.location);
        if (spot) {
          p.slot = spot.slot;
          p.angle = spot.angle;
        }
      }
    }
    this.emit('relocated', s.location);
    this.changed(true);
    return OK;
  }

  prestigeReset(): Result {
    if (!this.canPrestige) return fail('level');
    const gain = this.prestigeGain;
    const old = this.state;
    const fresh = createInitialState(this.now());
    const keep: GameState = {
      ...fresh,
      gems: old.gems,
      prestige: { count: old.prestige.count + 1, points: old.prestige.points + gain },
      quests: old.quests,
      daily: old.daily,
      achievements: old.achievements,
      stats: old.stats,
      discovered: old.discovered,
      purchases: old.purchases,
      skins: old.skins,
      settings: old.settings,
      tutorial: { step: 99, done: true },
      lifetimeEarned: old.lifetimeEarned,
      saveSeq: old.saveSeq,
      nextId: old.nextId + 10,
      event: { kind: null, remaining: 0, next: BALANCE.eventMinIntervalMs },
    };
    // re-id the starting coins/platforms to avoid id reuse with view objects
    let id = keep.nextId;
    keep.coins = fresh.coins.map((c) => ({ ...c, id: id++ }));
    keep.platforms = fresh.platforms.map((p) => ({ ...p, id: id++ }));
    keep.nextId = id;
    this.state = keep;
    this.ipsBuckets = [];
    this.checkAchievements();
    this.emit('prestige', gain);
    this.emit('reset');
    this.changed(true);
    return OK;
  }

  // ------------------------------------------------------------------ offline
  computeOffline(nowMs = this.now()): { amount: number; elapsedMs: number } | null {
    const s = this.state;
    const elapsed = nowMs - s.lastSeen;
    if (!(elapsed > BALANCE.offlineMinSeconds * 1000)) return null;
    const capped = Math.min(elapsed, fx.offlineCapMs(s));
    const amount = Math.floor(s.savedIps * (capped / 1000) * fx.offlineEfficiency(s));
    if (amount <= 0) return null;
    return { amount, elapsedMs: capped };
  }

  /** Grants offline income once, moving lastSeen so it can never be granted twice. */
  applyOffline(nowMs = this.now()): { amount: number; elapsedMs: number } | null {
    const res = this.computeOffline(nowMs);
    this.state.lastSeen = nowMs;
    if (!res) return null;
    this.grantMoney(res.amount);
    this.changed(true);
    return res;
  }

  // ------------------------------------------------------------------ daily
  refreshDay(): void {
    const s = this.state;
    const today = dayKey(this.now());
    if (s.daily.lastDay !== today) {
      const yesterday = dayKey(this.now() - 86400_000);
      if (s.daily.lastDay && s.daily.lastDay !== yesterday) s.daily.streak = 0;
      s.daily.claimedToday = false;
    }
    if (s.quests.day !== today) this.generateQuests(today);
  }

  get dailyIndex(): number { return this.state.daily.streak % DAILY_REWARDS.length; }

  get dailyAvailable(): boolean {
    return !this.state.daily.claimedToday && this.state.daily.lastDay !== dayKey(this.now());
  }

  claimDaily(mult = 1): { gems: number; money: number; boost?: string } | null {
    this.refreshDay();
    if (!this.dailyAvailable) return null;
    const s = this.state;
    const r = DAILY_REWARDS[this.dailyIndex];
    const money = Math.max(200, this.ips * r.incomeSeconds) * mult;
    s.gems += r.gems * mult;
    this.grantMoney(money);
    if (r.boost) this.activateBoost(r.boost);
    s.daily.streak++;
    s.daily.lastDay = dayKey(this.now());
    s.daily.claimedToday = true;
    s.stats.daysPlayed++;
    this.checkAchievements();
    this.changed(true);
    return { gems: r.gems * mult, money, boost: r.boost };
  }

  // ------------------------------------------------------------------ quests
  generateQuests(day: string): void {
    const s = this.state;
    const rnd = seeded(hashStr(day) ^ (s.prestige.count * 7919));
    const pool = QUEST_POOL.filter((q) => s.level >= q.minLevel);
    const picked: typeof pool = [];
    while (picked.length < 3 && pool.length) picked.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    const lvlScale = 1 + Math.floor(s.level / 4) * 0.5;
    s.quests = {
      day,
      list: picked.map((q) => {
        let goal = q.goal;
        if (q.kind === 'earn') goal = Math.max(q.goal, Math.round(this.ips * 900)) || q.goal;
        else if (q.kind === 'tier') goal = Math.min(MAX_TIER, Math.max(q.goal, s.stats.maxTier + 1));
        else if (q.kind !== 'event' && q.kind !== 'platform') goal = Math.round(q.goal * lvlScale);
        return { id: q.id, goal, progress: 0, claimed: false };
      }),
    };
  }

  questProgress(kind: QuestKind, n: number, absolute?: number): void {
    for (const q of this.state.quests.list) {
      const def = QUEST_POOL.find((d) => d.id === q.id);
      if (!def || def.kind !== kind || q.claimed) continue;
      if (absolute !== undefined) q.progress = Math.max(q.progress, absolute);
      else q.progress = Math.min(q.goal, q.progress + n);
    }
  }

  claimQuest(index: number): number {
    const q = this.state.quests.list[index];
    if (!q || q.claimed || q.progress < q.goal) return 0;
    const def = QUEST_POOL.find((d) => d.id === q.id)!;
    q.claimed = true;
    this.addGems(def.gems);
    this.grantMoney(Math.max(300, this.ips * 120));
    return def.gems;
  }

  // ------------------------------------------------------------------ achievements
  achMetric(kind: AchKind): number {
    const s = this.state;
    switch (kind) {
      case 'earned': return s.lifetimeEarned;
      case 'tier': return s.stats.maxTier + 1;
      case 'merges': return s.stats.merges;
      case 'level': return s.level;
      case 'platforms': return s.platforms.length;
      case 'hits': return s.stats.hits;
      case 'prestige': return s.prestige.count;
      case 'crits': return s.stats.crits;
      case 'days': return s.stats.daysPlayed;
    }
  }

  checkAchievements(): void {
    for (const a of ACHIEVEMENTS) {
      const st = this.state.achievements[a.id];
      if (st?.done) continue;
      if (this.achMetric(a.kind) >= a.goal) {
        this.state.achievements[a.id] = { done: true, claimed: false };
        this.emit('achievement', a.id);
        // skins unlocked by achievements
        for (const sk of SKINS) {
          if (sk.unlock.type === 'achievement' && sk.unlock.id === a.id && !this.state.skins.owned.includes(sk.id)) this.state.skins.owned.push(sk.id);
        }
      }
    }
    for (const sk of SKINS) {
      if (sk.unlock.type === 'level' && this.state.level >= sk.unlock.level && !this.state.skins.owned.includes(sk.id)) this.state.skins.owned.push(sk.id);
    }
  }

  claimAchievement(id: string, mult = 1): number {
    const st = this.state.achievements[id];
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!st || !def || !st.done || st.claimed) return 0;
    st.claimed = true;
    this.addGems(def.gems * mult);
    return def.gems * mult;
  }

  // ------------------------------------------------------------------ skins
  skinAvailable(id: string): boolean { return this.state.skins.owned.includes(id); }

  buySkin(id: string): Result {
    const sk = SKINS.find((x) => x.id === id);
    if (!sk || sk.unlock.type !== 'gems') return fail('none');
    if (this.skinAvailable(id)) return OK;
    if (!this.spendGems(sk.unlock.cost)) return fail('gems');
    this.state.skins.owned.push(id);
    this.changed(true);
    return OK;
  }

  setSkin(id: string): Result {
    if (!this.skinAvailable(id)) return fail('none');
    this.state.skins.active = id;
    this.emit('skin', id);
    this.changed(true);
    return OK;
  }

  // ------------------------------------------------------------------ purchases
  /**
   * Applies a purchased product. Idempotent for permanent products; for
   * consumables the caller must check/record the purchase token.
   */
  grantProduct(productId: string): boolean {
    const p = PRODUCT_BY_ID[productId];
    if (!p) return false;
    const s = this.state;
    switch (p.kind) {
      case 'gems': s.gems += p.gems ?? 0; break;
      case 'starter':
        s.gems += p.gems ?? 0;
        s.purchases.starterPack = true;
        this.grantMoney(Math.max(5000, this.ips * 1800));
        this.activateBoost('income', 30 * 60_000);
        break;
      case 'noads': s.purchases.noAds = true; break;
      case 'income2': s.purchases.incomeX2 = true; break;
      case 'skin':
        s.purchases.premiumSkin = true;
        if (!s.skins.owned.includes('premium')) s.skins.owned.push('premium');
        break;
    }
    this.emit('productGranted', productId);
    this.changed(true);
    return true;
  }

  // ------------------------------------------------------------------ misc
  /** important=true asks the save service to persist soon. */
  changed(important: boolean): void {
    this.emit('changed', important);
  }

  replaceState(st: GameState): void {
    this.state = st;
    this.ipsBuckets = [];
    this.busy.clear();
    this.emit('reset');
    this.changed(false);
  }
}
