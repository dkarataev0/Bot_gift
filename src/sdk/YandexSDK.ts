import type { CatalogItem, LeaderEntry, PlatformSDK, PurchaseRecord, RewardedOutcome } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    YaGames?: { init(opts?: any): Promise<any> };
  }
}

const SAVE_KEY = 'save';

/**
 * Yandex Games SDK v2 adapter. Uses only documented API:
 * YaGames.init, features.LoadingAPI.ready, features.GameplayAPI.start/stop,
 * environment.i18n.lang, on('game_api_pause'|'game_api_resume'), serverTime,
 * getPlayer + getData/setData, adv.showFullscreenAdv / showRewardedVideo,
 * payments (getCatalog / purchase / getPurchases / consumePurchase),
 * leaderboards.setScore / getEntries.
 */
export class YandexSDK implements PlatformSDK {
  readonly name = 'yandex' as const;
  private ysdk: any = null;
  private player: any = null;
  private payments: any = null;
  private started = false;
  readonly adsAvailable = true;

  async init(): Promise<void> {
    if (!window.YaGames) throw new Error('YaGames is not loaded');
    this.ysdk = await window.YaGames.init();
    try {
      this.player = await this.ysdk.getPlayer({ scopes: false });
    } catch (e) {
      console.warn('[sdk] getPlayer failed', e);
    }
    try {
      this.payments = this.ysdk.payments ?? (await this.ysdk.getPayments({ signed: false }));
    } catch (e) {
      console.warn('[sdk] payments unavailable', e);
      this.payments = null;
    }
  }

  lang(): string {
    return this.ysdk?.environment?.i18n?.lang ?? 'ru';
  }

  loadingReady(): void {
    this.ysdk?.features?.LoadingAPI?.ready();
  }

  gameplayStart(): void {
    if (this.started) return;
    this.started = true;
    this.ysdk?.features?.GameplayAPI?.start();
  }

  gameplayStop(): void {
    if (!this.started) return;
    this.started = false;
    this.ysdk?.features?.GameplayAPI?.stop();
  }

  serverTime(): number {
    try {
      const t = this.ysdk?.serverTime?.();
      if (typeof t === 'number' && t > 0) return t;
    } catch {
      /* ignore */
    }
    return Date.now();
  }

  onPause(cb: () => void): void {
    this.ysdk?.on?.('game_api_pause', cb);
  }

  onResume(cb: () => void): void {
    this.ysdk?.on?.('game_api_resume', cb);
  }

  async cloudLoad(): Promise<string | null> {
    if (!this.player) return null;
    const data = await this.player.getData([SAVE_KEY]);
    const v = data?.[SAVE_KEY];
    return typeof v === 'string' ? v : null;
  }

  async cloudSave(data: string, flush: boolean): Promise<boolean> {
    if (!this.player) return false;
    await this.player.setData({ [SAVE_KEY]: data }, flush);
    return true;
  }

  showInterstitial(hooks: { onOpen(): void; onClose(): void }): Promise<boolean> {
    return new Promise((resolve) => {
      let opened = false;
      const done = (shown: boolean) => {
        if (opened) hooks.onClose();
        resolve(shown);
      };
      try {
        this.ysdk.adv.showFullscreenAdv({
          callbacks: {
            onOpen: () => {
              opened = true;
              hooks.onOpen();
            },
            onClose: (wasShown: boolean) => done(!!wasShown),
            onError: () => done(false),
          },
        });
      } catch {
        resolve(false);
      }
    });
  }

  showRewarded(hooks: { onOpen(): void; onClose(): void }): Promise<RewardedOutcome> {
    return new Promise((resolve) => {
      let rewarded = false;
      let opened = false;
      let settled = false;
      const finish = (o: RewardedOutcome) => {
        if (settled) return;
        settled = true;
        if (opened) hooks.onClose();
        resolve(o);
      };
      try {
        this.ysdk.adv.showRewardedVideo({
          callbacks: {
            onOpen: () => {
              opened = true;
              hooks.onOpen();
            },
            onRewarded: () => {
              rewarded = true;
            },
            onClose: () => finish(rewarded ? 'rewarded' : 'closed'),
            onError: () => finish(rewarded ? 'rewarded' : 'error'),
          },
        });
      } catch {
        finish('error');
      }
    });
  }

  paymentsAvailable(): boolean {
    return !!this.payments;
  }

  async getCatalog(): Promise<CatalogItem[]> {
    if (!this.payments) return [];
    const list: any[] = await this.payments.getCatalog();
    return list.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      price: p.price,
      priceValue: p.priceValue,
      currency: p.priceCurrencyCode,
      currencyImage: typeof p.getPriceCurrencyImage === 'function' ? p.getPriceCurrencyImage('small') : undefined,
      imageURI: p.imageURI,
    }));
  }

  async purchase(id: string): Promise<PurchaseRecord | null> {
    if (!this.payments) return null;
    try {
      const p = await this.payments.purchase({ id });
      return { productID: p.productID, purchaseToken: p.purchaseToken, developerPayload: p.developerPayload };
    } catch (e) {
      console.warn('[sdk] purchase cancelled/failed', e);
      return null;
    }
  }

  async getPurchases(): Promise<PurchaseRecord[]> {
    if (!this.payments) return [];
    const list: any[] = await this.payments.getPurchases();
    return list.map((p) => ({ productID: p.productID, purchaseToken: p.purchaseToken, developerPayload: p.developerPayload }));
  }

  async consume(token: string): Promise<void> {
    if (!this.payments) return;
    await this.payments.consumePurchase(token);
  }

  leaderboardAvailable(): boolean {
    return !!this.ysdk?.leaderboards && !!this.player?.isAuthorized?.();
  }

  async setScore(board: string, score: number): Promise<void> {
    if (!this.leaderboardAvailable()) return;
    await this.ysdk.leaderboards.setScore(board, Math.floor(score));
  }

  async getEntries(board: string): Promise<LeaderEntry[]> {
    if (!this.ysdk?.leaderboards) return [];
    const res = await this.ysdk.leaderboards.getEntries(board, { quantityTop: 10, includeUser: true, quantityAround: 3 });
    const myId = this.player?.getUniqueID?.();
    return (res?.entries ?? []).map((e: any) => ({
      rank: e.rank,
      name: e.player?.publicName || '—',
      score: e.score,
      me: !!myId && e.player?.uniqueID === myId,
    }));
  }
}
