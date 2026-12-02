export interface CatalogItem {
  id: string;
  title: string;
  description: string;
  /** Formatted price string from the platform (never hard-coded). */
  price: string;
  priceValue: string;
  currency: string;
  currencyImage?: string;
  imageURI?: string;
}

export interface PurchaseRecord {
  productID: string;
  purchaseToken: string;
  developerPayload?: string;
}

export type RewardedOutcome = 'rewarded' | 'closed' | 'error';

export interface LeaderEntry { rank: number; name: string; score: number; me: boolean }

export interface PlatformSDK {
  readonly name: 'yandex' | 'mock' | 'none';
  init(): Promise<void>;
  lang(): string;
  loadingReady(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  serverTime(): number;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;

  cloudLoad(): Promise<string | null>;
  cloudSave(data: string, flush: boolean): Promise<boolean>;

  readonly adsAvailable: boolean;
  /** Resolves with wasShown. Must call onOpen before the ad covers the game. */
  showInterstitial(hooks: { onOpen(): void; onClose(): void }): Promise<boolean>;
  showRewarded(hooks: { onOpen(): void; onClose(): void }): Promise<RewardedOutcome>;

  paymentsAvailable(): boolean;
  getCatalog(): Promise<CatalogItem[]>;
  purchase(id: string): Promise<PurchaseRecord | null>;
  getPurchases(): Promise<PurchaseRecord[]>;
  consume(token: string): Promise<void>;

  leaderboardAvailable(): boolean;
  setScore(board: string, score: number): Promise<void>;
  getEntries(board: string): Promise<LeaderEntry[]>;
}
