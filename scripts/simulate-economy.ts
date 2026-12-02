/**
 * Economy simulation: a greedy "reasonable player" bot plays the real GameLogic
 * using hit rates measured from the physics engine (docs/physics-calibration.json).
 *
 *   npm run simulate              -> first run + one prestige run, milestones table
 *   npm run simulate -- --json    -> machine readable
 *
 * The bot buys whatever has the best payback time (cost / Δincome), merges all
 * pairs, relocates as soon as possible and prestiges at max level.
 */
import fs from 'node:fs';
import { BALANCE } from '../src/config/balance';
import { MAX_LEVEL } from '../src/config/levels';
import { PLATFORM_TYPES } from '../src/config/platforms';
import { UPGRADES } from '../src/config/upgrades';
import { GameLogic } from '../src/core/GameLogic';
import { createInitialState, type GameState } from '../src/core/state';
import * as fx from '../src/economy/effects';
import { fmtMoney } from '../src/economy/format';

interface CalRow { gen: number; coins: number; platforms: number; hitsPerCoinSec: number }
const CAL: CalRow[] = JSON.parse(fs.readFileSync(new URL('../docs/physics-calibration.json', import.meta.url), 'utf8'));
const GENS = [...new Set(CAL.map((r) => r.gen))].sort((a, b) => a - b);
const COINS = [...new Set(CAL.map((r) => r.coins))].sort((a, b) => a - b);
const PLATS = [...new Set(CAL.map((r) => r.platforms))].sort((a, b) => a - b);

function lookup(g: number, c: number, p: number): number {
  return CAL.find((r) => r.gen === g && r.coins === c && r.platforms === p)?.hitsPerCoinSec ?? 0.3;
}
function bracket(arr: number[], v: number): [number, number, number] {
  if (v <= arr[0]) return [arr[0], arr[0], 0];
  if (v >= arr[arr.length - 1]) return [arr[arr.length - 1], arr[arr.length - 1], 0];
  for (let i = 0; i < arr.length - 1; i++) if (v >= arr[i] && v <= arr[i + 1]) return [arr[i], arr[i + 1], (v - arr[i]) / (arr[i + 1] - arr[i])];
  return [arr[0], arr[0], 0];
}
/** Hits per coin per second (trilinear interpolation of measured data). */
export function hitsPerCoin(gen: number, coins: number, plats: number): number {
  const [g0, g1, tg] = bracket(GENS, gen);
  const [c0, c1, tc] = bracket(COINS, coins);
  const [p0, p1, tp] = bracket(PLATS, plats);
  const bi = (g: number) => {
    const a = lookup(g, c0, p0) * (1 - tp) + lookup(g, c0, p1) * tp;
    const b = lookup(g, c1, p0) * (1 - tp) + lookup(g, c1, p1) * tp;
    return a * (1 - tc) + b * tc;
  };
  return bi(g0) * (1 - tg) + bi(g1) * tg;
}

function genLevel(s: GameState): number {
  return fx.lvl(s, 'gen1') + fx.lvl(s, 'gen2') + fx.lvl(s, 'gen3');
}

/** Expected income per second of a state (no boosts / events). */
export function expectedIps(s: GameState): number {
  if (!s.coins.length || !s.platforms.length) return 0;
  const hpc = hitsPerCoin(genLevel(s), s.coins.length, s.platforms.length) * (1 + fx.bounceBonus(s) * 0.5);
  const avgMult = s.platforms.reduce((a, p) => a + PLATFORM_TYPES[p.type].mult, 0) / s.platforms.length;
  const crit = 1 + fx.critChance(s) * (fx.critMult(s) - 1);
  const m = fx.incomeMultiplier(s, false);
  return s.coins.reduce((a, c) => a + fx.coinValue(c.tier), 0) * hpc * avgMult * crit * m;
}

type Action = { kind: string; cost: number; apply: (l: GameLogic) => boolean; label: string };

function candidates(l: GameLogic): Action[] {
  const s = l.state;
  const out: Action[] = [];
  if (s.coins.length < l.maxCoins) out.push({ kind: 'coin', label: 'coin', cost: l.coinCost, apply: (x) => x.buyCoin().ok });
  if (s.platforms.length < l.maxPlatforms) out.push({ kind: 'platform', label: 'platform', cost: l.platformCost, apply: (x) => x.buyPlatform().ok });
  for (const u of UPGRADES) {
    const st = l.upgradeState(u.id);
    if (!st.locked && !st.maxed) out.push({ kind: 'upgrade', label: u.id, cost: st.cost, apply: (x) => x.buyUpgrade(u.id).ok });
  }
  const low = [...s.platforms].sort((a, b) => a.type - b.type)[0];
  if (low) {
    const info = l.platformUpgradeInfo(low.id);
    if (info && s.level >= info.unlockLevel) out.push({ kind: 'platup', label: `plat->${info.next}`, cost: info.cost, apply: (x) => x.upgradePlatform(low.id).ok });
  }
  return out;
}

/** Value of an action = Δips, with heuristics for actions whose value is indirect. */
function gain(l: GameLogic, a: Action, base: number): number {
  const clone = new GameLogic(JSON.parse(JSON.stringify(l.state)), { rng: () => 0.99 });
  clone.state.money = 1e300;
  if (!a.apply(clone)) return 0;
  while (clone.mergeAll() > 0) { /* cascade */ }
  let d = expectedIps(clone.state) - base;
  const s = l.state;
  // capacity upgrades unlock future purchases: value them when capped
  if (a.label === 'maxcoins1' || a.label === 'maxcoins2') d = s.coins.length >= l.maxCoins - 1 ? base * 0.25 : base * 0.02;
  if (a.label === 'slots') d = s.platforms.length >= l.maxPlatforms ? base * 0.2 : base * 0.01;
  if (a.label === 'minttier') d = base * 0.15;
  if (a.label === 'lvlspeed' || a.label === 'lvlreward' || a.label === 'offeff' || a.label === 'offcap' || a.label === 'automerge' || a.label === 'automerge_spd') d = base * 0.03;
  if (a.label === 'mergebonus' || a.label === 'boostdur' || a.label === 'eventfreq' || a.label === 'gemfind') d = base * 0.02;
  if (a.label === 'coindisc' || a.label === 'platdisc' || a.label === 'upgdisc') d = base * 0.04;
  return Math.max(0, d);
}

interface Milestone { t: number; what: string }

export function runSim(opts: { maxSeconds: number; prestigeRuns: number; verbose?: boolean; human?: boolean }) {
  const logic = new GameLogic(createInitialState(0), { now: () => 0, rng: Math.random });
  logic.state.tutorial.done = true;
  const ms: Milestone[] = [];
  const mark = (t: number, what: string) => ms.push({ t, what });
  let firstPurchase = -1, firstMerge = -1, firstUpgrade = -1;
  logic.on('levelUp', (e: { level: number }) => mark(tNow, `level ${e.level}  (ips ${fmtMoney(expectedIps(logic.state))}, coins ${logic.state.coins.length}, top tier ${Math.max(...logic.state.coins.map((c) => c.tier))}, plats ${logic.state.platforms.length})`));
  logic.on('relocated', (loc: number) => mark(tNow, `location ${loc + 1}`));
  logic.on('prestige', (g: number) => mark(tNow, `PRESTIGE +${g}`));
  let tNow = 0;
  let runs = 0;
  let decisionTimer = 0;
  let longestWait = 0, waitStart = 0;
  const purchases: Record<string, number> = {};
  while (tNow < opts.maxSeconds) {
    const s = logic.state;
    // merging (bot always merges)
    // both bots fill the hopper with coins and merge when it is full (keeps hits high)
    if (s.coins.length >= logic.maxCoins || (opts.human ? false : s.coins.length >= logic.maxCoins - 1)) {
      while (logic.mergeAll() > 0) if (firstMerge < 0) { firstMerge = tNow; mark(tNow, 'first merge'); }
    }
    if (logic.canRelocate) logic.relocate();
    if (s.level >= MAX_LEVEL && logic.canPrestige) {
      if (runs >= opts.prestigeRuns) break;
      runs++;
      logic.prestigeReset();
      logic.state.tutorial.done = true;
      continue;
    }
    decisionTimer -= 1;
    if (decisionTimer <= 0) {
      decisionTimer = opts.human ? 6 : 2;
      const base = Math.max(1e-9, expectedIps(s));
      let best: Action | null = null, bestScore = Infinity;
      for (const a of candidates(logic)) {
        const g = gain(logic, a, base);
        if (g <= 0) continue;
        const wait = Math.max(0, a.cost - s.money) / base;
        const score = a.cost / g + wait; // payback + waiting time
        if (score < bestScore) { bestScore = score; best = a; }
      }
      if (best && s.money >= best.cost) {
        if (best.apply(logic)) {
          purchases[best.label] = (purchases[best.label] ?? 0) + 1;
          if (firstPurchase < 0) { firstPurchase = tNow; mark(tNow, `first purchase (${best.label})`); }
          if (firstUpgrade < 0 && best.kind === 'upgrade') { firstUpgrade = tNow; mark(tNow, `first upgrade (${best.label})`); }
          longestWait = Math.max(longestWait, tNow - waitStart);
          waitStart = tNow;
          decisionTimer = 0;
        }
      }
    }
    const ips = expectedIps(logic.state);
    logic.earn(ips);
    logic.tick(1000);
    tNow += 1;
  }
  return { ms, firstPurchase, firstUpgrade, firstMerge, longestWait, purchases, end: logic.state, tEnd: tNow };
}

const fmtT = (s: number) => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m${String(Math.floor(s % 60)).padStart(2, '0')}s`;

if (!process.env.VITEST && !process.env.NO_SIM_MAIN) {
  const json = process.argv.includes('--json');
  const out: Record<string, unknown> = {};
  for (const human of [false, true]) {
    const res = runSim({ maxSeconds: 60 * 60 * 40, prestigeRuns: 1, human });
    out[human ? 'human' : 'optimal'] = res.ms;
    if (json) continue;
    console.log(`\n=== ${human ? 'HUMAN-LIKE bot (decides every 6s, merges when the hopper is full)' : 'FAST bot (decides every 2s)'} — active play, no ads/IAP ===`);
    for (const m of res.ms) console.log(fmtT(m.t).padStart(10), ' ', m.what);
    console.log('first purchase', res.firstPurchase, 's | first upgrade', res.firstUpgrade, 's | first merge', res.firstMerge, 's');
    console.log('longest gap between purchases:', fmtT(res.longestWait));
    console.log('end level', res.end.level, 'prestige', JSON.stringify(res.end.prestige), 'lifetime', fmtMoney(res.end.lifetimeEarned), 'time', fmtT(res.tEnd));
  }
  if (json) console.log(JSON.stringify(out));
  else console.log('\ntargets: first upgrade 10–20s, first merge 60–120s, first level 180–300s, run: several hours; start money', BALANCE.startMoney);
}
