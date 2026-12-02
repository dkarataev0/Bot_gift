import { BALANCE } from '../config/balance';
import type { GameLogic } from '../core/GameLogic';
import type { PauseController } from '../core/PauseController';
import type { PlatformSDK } from '../sdk/types';

export type RewardPlacement = 'offline_x2' | 'income_x2' | 'free_coin' | 'free_platform' | 'achievement_x2' | 'automerge' | 'level_x2' | 'daily_x2';

/**
 * Rewarded / interstitial orchestration.
 *  - pauses physics, income, timers and audio while an ad is open;
 *  - grants rewards ONLY after onRewarded, exactly once per request;
 *  - interstitials only at natural pauses, never during the first minutes or for no_ads owners.
 */
export class AdService {
  private busy = false;
  private cooldowns = new Map<RewardPlacement, number>();
  private lastInterstitial = 0;
  private sessionStart = Date.now();
  private grantedRequests = new Set<number>();
  private reqId = 0;

  constructor(private sdk: PlatformSDK, private pause: PauseController, private logic: GameLogic) {}

  get available(): boolean {
    return this.sdk.adsAvailable;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  cooldownLeft(p: RewardPlacement): number {
    return Math.max(0, (this.cooldowns.get(p) ?? 0) - Date.now());
  }

  canShowRewarded(p: RewardPlacement): boolean {
    return this.available && !this.busy && this.cooldownLeft(p) === 0;
  }

  /**
   * Shows a rewarded video; calls grant() at most once and only when the
   * platform confirmed the view via onRewarded.
   */
  async rewarded(p: RewardPlacement, grant: () => void): Promise<'rewarded' | 'closed' | 'error' | 'busy'> {
    if (!this.canShowRewarded(p)) return 'busy';
    this.busy = true;
    const id = ++this.reqId;
    try {
      const outcome = await this.sdk.showRewarded({
        onOpen: () => this.pause.pause('ad'),
        onClose: () => this.pause.resume('ad'),
      });
      if (outcome === 'rewarded' && !this.grantedRequests.has(id)) {
        this.grantedRequests.add(id);
        this.cooldowns.set(p, Date.now() + BALANCE.adCooldownMs);
        this.logic.state.stats.adsWatched++;
        grant();
      }
      return outcome;
    } finally {
      this.pause.resume('ad');
      this.busy = false;
    }
  }

  /** Interstitial at a natural pause (relocation, prestige). Returns true if shown. */
  async interstitial(): Promise<boolean> {
    if (!this.available || this.busy || this.logic.state.purchases.noAds) return false;
    const now = Date.now();
    if (now - this.sessionStart < BALANCE.interstitialGraceMs) return false;
    if (now - this.lastInterstitial < BALANCE.interstitialMinIntervalMs) return false;
    if (!this.logic.state.tutorial.done) return false;
    this.busy = true;
    try {
      const shown = await this.sdk.showInterstitial({
        onOpen: () => this.pause.pause('ad'),
        onClose: () => this.pause.resume('ad'),
      });
      if (shown) this.lastInterstitial = Date.now();
      return shown;
    } finally {
      this.pause.resume('ad');
      this.busy = false;
    }
  }

  /** Test hook. */
  resetTimers(): void {
    this.sessionStart = 0;
    this.lastInterstitial = 0;
    this.cooldowns.clear();
  }
}
