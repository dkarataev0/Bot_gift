import { describe, expect, it } from 'vitest';
import { MAX_LEVEL } from '../../src/config/levels';
import { GameLogic, dayKey } from '../../src/core/GameLogic';
import { createInitialState } from '../../src/core/state';
import { isPlacementValid, findFreeSlot } from '../../src/physics/geometry';

const mk = (now = 1_700_000_000_000, rng = () => 0.5) => {
  let t = now;
  const l = new GameLogic(createInitialState(now), { now: () => t, rng });
  return { l, advance: (ms: number) => (t += ms) };
};

describe('GameLogic: buying', () => {
  it('buys a coin and charges money', () => {
    const { l } = mk();
    const before = l.state.money;
    expect(l.buyCoin().ok).toBe(true);
    expect(l.state.coins).toHaveLength(3);
    expect(l.state.money).toBe(before - 50);
  });
  it('refuses when money is insufficient', () => {
    const { l } = mk();
    l.state.money = 10;
    const r = l.buyCoin();
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('money');
    expect(l.state.coins).toHaveLength(2);
    expect(l.state.money).toBe(10);
  });
  it('respects the coin cap', () => {
    const { l } = mk();
    l.state.money = 1e12;
    while (l.buyCoin().ok);
    expect(l.state.coins.length).toBe(l.maxCoins);
    expect(l.buyCoin().reason).toBe('cap');
  });
  it('buys platforms into valid non-overlapping slots', () => {
    const { l } = mk();
    l.state.money = 1e12;
    l.state.upgrades.slots = 10;
    let n = 0;
    while (l.buyPlatform().ok) n++;
    expect(n).toBeGreaterThan(5);
    for (const p of l.state.platforms) {
      expect(isPlacementValid({ type: p.type, slot: p.slot, angle: p.angle, ignoreId: p.id }, l.state.platforms, 0)).toBe(true);
    }
  });
});

describe('GameLogic: merging', () => {
  it('merges two equal coins into the next tier', () => {
    const { l } = mk();
    const [a, b] = l.state.coins;
    const c = l.merge(a.id, b.id)!;
    expect(c.tier).toBe(1);
    expect(l.state.coins).toHaveLength(1);
    expect(l.state.discovered).toContain(1);
    expect(l.state.stats.merges).toBe(1);
  });
  it('does not merge different tiers', () => {
    const { l } = mk();
    l.state.coins[1].tier = 2;
    expect(l.merge(l.state.coins[0].id, l.state.coins[1].id)).toBeNull();
  });
  it('mass merge merges every pair once', () => {
    const { l } = mk();
    l.state.coins = [0, 0, 0, 0, 1, 1, 2].map((tier, i) => ({ id: 100 + i, tier }));
    expect(l.mergeablePairs()).toBe(3);
    expect(l.mergeAll()).toBe(3);
    expect(l.state.coins.map((c) => c.tier).sort()).toEqual([1, 1, 2, 2]);
  });
});

describe('GameLogic: income & levels', () => {
  it('registers hits and pays coin value x platform mult', () => {
    const { l } = mk(undefined, () => 0.99); // no crit
    const coin = l.state.coins[0];
    const plat = l.state.platforms[0];
    const r = l.registerHit(coin.id, plat.id)!;
    expect(r.amount).toBeCloseTo(1);
    expect(r.crit).toBe(false);
    expect(l.state.money).toBeCloseTo(101);
  });
  it('crit multiplies income', () => {
    const { l } = mk(undefined, () => 0.0);
    const r = l.registerHit(l.state.coins[0].id, l.state.platforms[0].id)!;
    expect(r.crit).toBe(true);
    expect(r.amount).toBe(5);
  });
  it('levels up with rewards and carries over excess', () => {
    const { l } = mk();
    const events: number[] = [];
    l.on('levelUp', (e: { level: number }) => events.push(e.level));
    const target = l.levelTarget;
    l.earn(target + 10);
    expect(l.state.level).toBe(2);
    expect(events).toEqual([2]);
    expect(l.state.levelEarned).toBe(10);
  });
  it('never goes beyond the max level', () => {
    const { l } = mk();
    l.earn(1e300);
    expect(l.state.level).toBe(MAX_LEVEL);
  });
  it('ips tracks per-second income', () => {
    const { l } = mk();
    for (let i = 0; i < 10; i++) {
      l.earn(10);
      l.tick(1000);
    }
    expect(l.ips).toBeCloseTo(10);
  });
});

describe('GameLogic: offline', () => {
  it('grants offline income once, capped, with efficiency', () => {
    const { l, advance } = mk();
    l.state.savedIps = 10;
    l.state.lastSeen = l.now();
    advance(3600_000);
    const r = l.applyOffline()!;
    expect(r.amount).toBe(Math.floor(10 * 3600 * 0.5));
    // second call: nothing (lastSeen moved)
    expect(l.applyOffline()).toBeNull();
  });
  it('caps at the offline limit', () => {
    const { l, advance } = mk();
    l.state.savedIps = 1;
    advance(48 * 3600_000);
    const r = l.computeOffline()!;
    expect(r.elapsedMs).toBe(2 * 3600_000);
  });
  it('ignores clock going backwards', () => {
    const { l, advance } = mk();
    l.state.savedIps = 100;
    advance(-3600_000);
    expect(l.applyOffline()).toBeNull();
  });
});

describe('GameLogic: daily, quests, achievements', () => {
  it('daily reward once per day, streak resets after a gap', () => {
    const { l, advance } = mk();
    l.refreshDay();
    expect(l.dailyAvailable).toBe(true);
    const g0 = l.state.gems;
    expect(l.claimDaily()).not.toBeNull();
    expect(l.state.gems).toBeGreaterThan(g0);
    expect(l.claimDaily()).toBeNull();
    advance(86400_000);
    l.refreshDay();
    expect(l.dailyAvailable).toBe(true);
    l.claimDaily();
    expect(l.state.daily.streak).toBe(2);
    advance(3 * 86400_000);
    l.refreshDay();
    expect(l.state.daily.streak).toBe(0);
  });
  it('generates 3 daily quests deterministically per day', () => {
    const { l } = mk();
    l.state.level = 5;
    l.generateQuests('2026-01-01');
    const a = JSON.stringify(l.state.quests.list.map((q) => q.id));
    l.generateQuests('2026-01-01');
    expect(JSON.stringify(l.state.quests.list.map((q) => q.id))).toBe(a);
    expect(l.state.quests.list).toHaveLength(3);
  });
  it('unlocks achievements and claims gems once', () => {
    const { l } = mk();
    l.earn(1500);
    l.checkAchievements();
    expect(l.state.achievements.earn_1k?.done).toBe(true);
    const g = l.claimAchievement('earn_1k');
    expect(g).toBe(5);
    expect(l.claimAchievement('earn_1k')).toBe(0);
  });
  it('dayKey formats local date', () => {
    expect(dayKey(new Date(2026, 0, 5).getTime())).toBe('2026-01-05');
  });
});

describe('GameLogic: prestige, relocation, purchases', () => {
  it('relocates when the level allows', () => {
    const { l } = mk();
    expect(l.relocate().ok).toBe(false);
    l.state.level = 4;
    expect(l.relocate().ok).toBe(true);
    expect(l.state.location).toBe(1);
  });
  it('prestige resets run but keeps gems & purchases', () => {
    const { l } = mk();
    l.state.level = 15;
    l.state.runEarned = 1e15;
    l.state.gems = 77;
    l.state.purchases.noAds = true;
    const gain = l.prestigeGain;
    expect(l.prestigeReset().ok).toBe(true);
    expect(l.state.level).toBe(1);
    expect(l.state.gems).toBe(77);
    expect(l.state.purchases.noAds).toBe(true);
    expect(l.state.prestige.points).toBe(gain);
    expect(l.state.coins).toHaveLength(2);
  });
  it('grants permanent products idempotently', () => {
    const { l } = mk();
    l.grantProduct('permanent_income_x2');
    l.grantProduct('permanent_income_x2');
    expect(l.state.purchases.incomeX2).toBe(true);
    const g = l.state.gems;
    l.grantProduct('gems_500');
    expect(l.state.gems).toBe(g + 500);
  });
});

describe('geometry', () => {
  it('rejects overlapping platforms and wall collisions', () => {
    const others = [{ id: 1, type: 0, slot: 7, angle: 0 }];
    expect(isPlacementValid({ type: 0, slot: 7, angle: 0 }, others, 0)).toBe(false); // same slot
    expect(isPlacementValid({ type: 0, slot: 8, angle: 0 }, others, 0)).toBe(false); // too close
    expect(isPlacementValid({ type: 0, slot: 17, angle: 0 }, others, 0)).toBe(true);
  });
  it('findFreeSlot returns a valid spot', () => {
    const spot = findFreeSlot(0, [], 0)!;
    expect(spot).not.toBeNull();
    expect(isPlacementValid({ type: 0, ...spot }, [], 0)).toBe(true);
  });
});
