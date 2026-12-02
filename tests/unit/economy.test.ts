import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../src/config/balance';
import { COIN_TIERS } from '../../src/config/coins';
import { LEVELS } from '../../src/config/levels';
import { UPGRADES } from '../../src/config/upgrades';
import { createInitialState } from '../../src/core/state';
import * as fx from '../../src/economy/effects';
import { fmt, fmtMoney, fmtTime } from '../../src/economy/format';

describe('config sanity', () => {
  it('has 15 coin tiers with x3 value growth', () => {
    expect(COIN_TIERS).toHaveLength(15);
    expect(COIN_TIERS[0].value).toBe(1);
    expect(COIN_TIERS[14].value).toBe(4782969);
    for (let i = 1; i < 15; i++) expect(COIN_TIERS[i].value / COIN_TIERS[i - 1].value).toBe(3);
  });
  it('has at least 30 upgrades with unique ids and >=20 levels', () => {
    expect(UPGRADES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    expect(LEVELS.length).toBeGreaterThanOrEqual(20);
  });
  it('level targets grow monotonically and first reward is $500', () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].target).toBeGreaterThan(LEVELS[i - 1].target);
    expect(LEVELS[0].rewardMoney).toBe(500);
  });
});

describe('prices', () => {
  it('coin and platform costs follow growth factors', () => {
    const s = createInitialState(0);
    expect(fx.coinCost(s)).toBe(BALANCE.coinBaseCost);
    s.coinsBought = 3;
    expect(fx.coinCost(s)).toBe(Math.ceil(50 * 1.16 ** 3));
    expect(fx.platformCost(s)).toBe(250);
    s.platformsBought = 2;
    expect(fx.platformCost(s)).toBe(Math.ceil(250 * 1.65 ** 2));
  });
  it('discount upgrades reduce prices', () => {
    const s = createInitialState(0);
    s.upgrades.coindisc = 5;
    expect(fx.coinCost(s)).toBeLessThan(50);
  });
  it('merging always increases potential income (2 x v -> 3v)', () => {
    for (let t = 0; t < 14; t++) expect(fx.coinValue(t + 1)).toBeGreaterThan(2 * fx.coinValue(t));
  });
  it('prestige points need at least the divisor', () => {
    expect(fx.prestigePointsFor(BALANCE.prestigeDivisor / 10)).toBe(0);
    expect(fx.prestigePointsFor(BALANCE.prestigeDivisor)).toBe(1);
    expect(fx.prestigePointsFor(BALANCE.prestigeDivisor * 1e6)).toBeGreaterThan(5);
  });
  it('offline cap never exceeds 8 hours', () => {
    const s = createInitialState(0);
    s.upgrades.offcap = 99;
    expect(fx.offlineCapMs(s)).toBe(8 * 3600_000);
  });
});

describe('format', () => {
  it('formats compact numbers', () => {
    expect(fmt(999)).toBe('999');
    expect(fmt(1500)).toBe('1.50K');
    expect(fmt(2.5e6)).toBe('2.50M');
    expect(fmtMoney(12)).toBe('$12');
    expect(fmt(1e40)).toMatch(/e40/);
    expect(fmtTime(61_000)).toBe('1:01');
    expect(fmtTime(3_661_000)).toBe('1:01:01');
  });
});
