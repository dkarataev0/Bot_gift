import type { CatalogItem, LeaderEntry, PlatformSDK, PurchaseRecord, RewardedOutcome } from './types';

/** Fallback when the platform SDK failed to load: game stays fully playable offline. */
export class NullSDK implements PlatformSDK {
  readonly name = 'none' as const;
  readonly adsAvailable = false;
  async init(): Promise<void> {}
  lang(): string {
    return navigator.language?.toLowerCase().startsWith('ru') ? 'ru' : 'en';
  }
  loadingReady(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  serverTime(): number {
    return Date.now();
  }
  onPause(): void {}
  onResume(): void {}
  async cloudLoad(): Promise<string | null> {
    return null;
  }
  async cloudSave(): Promise<boolean> {
    return false;
  }
  async showInterstitial(): Promise<boolean> {
    return false;
  }
  async showRewarded(): Promise<RewardedOutcome> {
    return 'error';
  }
  paymentsAvailable(): boolean {
    return false;
  }
  async getCatalog(): Promise<CatalogItem[]> {
    return [];
  }
  async purchase(): Promise<PurchaseRecord | null> {
    return null;
  }
  async getPurchases(): Promise<PurchaseRecord[]> {
    return [];
  }
  async consume(): Promise<void> {}
  leaderboardAvailable(): boolean {
    return false;
  }
  async setScore(): Promise<void> {}
  async getEntries(): Promise<LeaderEntry[]> {
    return [];
  }
}
