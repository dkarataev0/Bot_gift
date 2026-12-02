import type { CatalogItem, LeaderEntry, PlatformSDK, PurchaseRecord, RewardedOutcome } from './types';

/**
 * Development / test-only SDK. NEVER bundled into the Yandex build
 * (see src/sdk/index.ts — guarded by import.meta.env.MODE).
 *
 * Behaviour can be tuned with URL params:
 *   ?mockAd=ok|close|error   rewarded result (default ok)
 *   ?mockPay=off             payments unavailable
 *   ?mockPayFail=1           purchase dialog "cancelled"
 *   ?mockCloud=off           cloud storage unavailable
 *   ?mockAdMs=200            ad duration
 *   ?lang=en                 platform language
 */
export class MockSDK implements PlatformSDK {
  readonly name = 'mock' as const;
  readonly adsAvailable = true;
  private params = new URLSearchParams(location.search);
  private pauseCbs: (() => void)[] = [];
  private resumeCbs: (() => void)[] = [];
  started = false;
  /** Counters for tests. */
  stats = { interstitials: 0, rewarded: 0, gameplayStart: 0, gameplayStop: 0, ready: 0 };

  async init(): Promise<void> {
    await new Promise((r) => setTimeout(r, 30));
    (window as any).__mockSdk = this;
  }

  lang(): string {
    return this.params.get('lang') ?? (navigator.language?.startsWith('ru') ? 'ru' : 'en');
  }

  loadingReady(): void {
    this.stats.ready++;
  }

  gameplayStart(): void {
    if (this.started) return;
    this.started = true;
    this.stats.gameplayStart++;
  }

  gameplayStop(): void {
    if (!this.started) return;
    this.started = false;
    this.stats.gameplayStop++;
  }

  serverTime(): number {
    return Date.now() + Number(localStorage.getItem('cf_mock_time_offset') ?? 0);
  }

  onPause(cb: () => void): void {
    this.pauseCbs.push(cb);
  }
  onResume(cb: () => void): void {
    this.resumeCbs.push(cb);
  }
  /** Test helper: emulate platform pause/resume events. */
  firePause(): void {
    this.pauseCbs.forEach((c) => c());
  }
  fireResume(): void {
    this.resumeCbs.forEach((c) => c());
  }

  async cloudLoad(): Promise<string | null> {
    if (this.params.get('mockCloud') === 'off') throw new Error('cloud unavailable');
    return localStorage.getItem('cf_mock_cloud');
  }

  async cloudSave(data: string): Promise<boolean> {
    if (this.params.get('mockCloud') === 'off') return false;
    localStorage.setItem('cf_mock_cloud', data);
    return true;
  }

  private overlay(label: string, ms: number, closable: boolean): Promise<'full' | 'early'> {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.id = 'mock-ad';
      el.style.cssText =
        'position:fixed;inset:0;z-index:9999;background:rgba(5,8,20,.92);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:20px "Pixelify Sans",monospace;gap:16px';
      el.innerHTML = `<div style="border:4px solid #ffcc33;padding:24px 32px;text-align:center;background:#1b2236">
        <div style="color:#ffcc33;font-size:14px;margin-bottom:8px">MOCK SDK — TEST ONLY</div>
        <div>${label}</div><div id="mock-ad-t" style="margin-top:8px"></div></div>`;
      if (closable) {
        const b = document.createElement('button');
        b.id = 'mock-ad-close';
        b.textContent = 'Close early';
        b.style.cssText = 'font:inherit;padding:8px 16px';
        b.onclick = () => {
          clearInterval(t);
          el.remove();
          resolve('early');
        };
        el.appendChild(b);
      }
      document.body.appendChild(el);
      const end = Date.now() + ms;
      const t = setInterval(() => {
        const left = end - Date.now();
        const tEl = el.querySelector('#mock-ad-t');
        if (tEl) tEl.textContent = Math.max(0, Math.ceil(left / 1000)) + 's';
        if (left <= 0) {
          clearInterval(t);
          el.remove();
          resolve('full');
        }
      }, 50);
    });
  }

  async showInterstitial(hooks: { onOpen(): void; onClose(): void }): Promise<boolean> {
    this.stats.interstitials++;
    hooks.onOpen();
    await this.overlay('Interstitial ad', Number(this.params.get('mockAdMs') ?? 1200), false);
    hooks.onClose();
    return true;
  }

  async showRewarded(hooks: { onOpen(): void; onClose(): void }): Promise<RewardedOutcome> {
    this.stats.rewarded++;
    const mode = this.params.get('mockAd') ?? 'ok';
    if (mode === 'error') return 'error';
    hooks.onOpen();
    const r = await this.overlay('Rewarded video', Number(this.params.get('mockAdMs') ?? 1500), true);
    hooks.onClose();
    if (mode === 'close') return 'closed';
    return r === 'full' ? 'rewarded' : 'closed';
  }

  paymentsAvailable(): boolean {
    return this.params.get('mockPay') !== 'off';
  }

  async getCatalog(): Promise<CatalogItem[]> {
    const prices: Record<string, number> = {
      gems_100: 19, gems_500: 79, gems_1200: 159, gems_3000: 349, gems_7500: 749,
      starter_pack: 49, no_ads: 199, permanent_income_x2: 299, premium_factory_skin: 99,
    };
    return Object.entries(prices).map(([id, v]) => ({
      id, title: id, description: '', price: `${v} TEST`, priceValue: String(v), currency: 'TEST',
    }));
  }

  private stored(): PurchaseRecord[] {
    try {
      return JSON.parse(localStorage.getItem('cf_mock_purchases') ?? '[]');
    } catch {
      return [];
    }
  }

  async purchase(id: string): Promise<PurchaseRecord | null> {
    if (this.params.get('mockPayFail')) return null;
    const ok = await this.overlay(`Purchase: ${id}`, 600, true);
    if (ok === 'early') return null;
    const rec = { productID: id, purchaseToken: 'tok_' + Math.random().toString(36).slice(2) };
    localStorage.setItem('cf_mock_purchases', JSON.stringify([...this.stored(), rec]));
    return rec;
  }

  async getPurchases(): Promise<PurchaseRecord[]> {
    return this.stored();
  }

  async consume(token: string): Promise<void> {
    localStorage.setItem('cf_mock_purchases', JSON.stringify(this.stored().filter((p) => p.purchaseToken !== token)));
  }

  leaderboardAvailable(): boolean {
    return true;
  }

  async setScore(board: string, score: number): Promise<void> {
    localStorage.setItem('cf_mock_lb_' + board, String(score));
  }

  async getEntries(board: string): Promise<LeaderEntry[]> {
    const mine = Number(localStorage.getItem('cf_mock_lb_' + board) ?? 0);
    const others = [2400, 1800, 1500, 1200, 900, 700, 520, 300].map((s, i) => ({ rank: 0, name: `Player ${i + 1}`, score: s, me: false }));
    const all = [...others, { rank: 0, name: 'You', score: mine, me: true }].sort((a, b) => b.score - a.score);
    all.forEach((e, i) => (e.rank = i + 1));
    return all;
  }
}
