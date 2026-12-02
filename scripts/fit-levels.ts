/**
 * Fits level targets so that the OPTIMAL bot spends a designed amount of time on each level.
 * target(L) = income_at_level_start(L) * desiredSeconds(L), iterated to a fixed point.
 * Prints the array to paste into src/config/levels.ts (LEVEL_TARGETS).
 *   npx vite-node scripts/fit-levels.ts
 */
import { LEVELS } from '../src/config/levels';
import { runSim, expectedIps } from './simulate-economy';
import { GameLogic } from '../src/core/GameLogic';

void GameLogic;
void expectedIps;

const desired = (L: number) => Math.round(240 + (L - 1) * 45); // 4 min -> ~21 min
for (let iter = 0; iter < 40; iter++) {
  const res = runSim({ maxSeconds: 60 * 60 * 30, prestigeRuns: 0 });
  // reconstruct ips at level start from milestone text
  const ipsAt: number[] = [];
  let prevT = 0;
  const durations: number[] = [];
  for (const m of res.ms) {
    const mm = /^level (\d+)\s+\(ips \$([\d.]+)([KMBTQaQiSxSpOcNoDc]*)/.exec(m.what);
    if (!mm) continue;
    const mult: Record<string, number> = { '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12, Qa: 1e15, Qi: 1e18, Sx: 1e21, Sp: 1e24, Oc: 1e27, No: 1e30, Dc: 1e33 };
    ipsAt[Number(mm[1])] = Number(mm[2]) * mult[mm[3]];
    durations.push(m.t - prevT);
    prevT = m.t;
  }
  let err = 0;
  // durations[i] = time spent on level i+1 (level 1 -> 2 is durations[0])
  for (let L = 1; L < LEVELS.length; L++) {
    const actual = Math.max(5, durations[L - 1] ?? 5);
    const ratio = Math.min(30, Math.max(1 / 30, desired(L) / actual));
    err += Math.abs(Math.log(ratio));
    // within-level growth is exponential -> scale target by a power of the ratio
    LEVELS[L - 1].target *= Math.pow(ratio, 1.2);
  }
  console.log(`iter ${iter}: total ${(res.tEnd / 3600).toFixed(2)}h, err ${err.toFixed(2)}, durations(min) ${durations.map((d) => (d / 60).toFixed(0)).join(' ')}`);
}
const nice = (v: number) => { const e = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / e) * e; };
console.log('export const LEVEL_TARGETS = [' + LEVELS.map((l) => nice(l.target)).map((v) => v.toPrecision(2).replace('+', '')).join(', ') + '];');
