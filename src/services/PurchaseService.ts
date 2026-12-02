import { PRODUCT_BY_ID } from '../config/shop';
import type { GameLogic } from '../core/GameLogic';
import type { PlatformSDK, CatalogItem, PurchaseRecord } from '../sdk/types';
import type { SaveService } from './SaveService';

const MAX_TOKENS = 100;

/**
 * In-app purchases via the platform SDK only.
 * Flow per purchase: grant -> remember token -> save (local + cloud flush) -> consume (consumables).
 * Startup: getPurchases() restores permanent items and finishes unprocessed consumables.
 */
export class PurchaseService {
  catalog: CatalogItem[] = [];
  private inFlight = new Set<string>();

  constructor(private sdk: PlatformSDK, private logic: GameLogic, private save: SaveService) {}

  get available(): boolean {
    return this.sdk.paymentsAvailable();
  }

  async loadCatalog(): Promise<void> {
    if (!this.available) return;
    try {
      this.catalog = (await this.sdk.getCatalog()).filter((c) => PRODUCT_BY_ID[c.id]);
    } catch (e) {
      console.warn('[iap] catalog failed', e);
      this.catalog = [];
    }
  }

  item(id: string): CatalogItem | undefined {
    return this.catalog.find((c) => c.id === id);
  }

  owned(id: string): boolean {
    const p = this.logic.state.purchases;
    switch (id) {
      case 'no_ads': return p.noAds;
      case 'permanent_income_x2': return p.incomeX2;
      case 'premium_factory_skin': return p.premiumSkin;
      default: return false;
    }
  }

  private async process(rec: PurchaseRecord): Promise<boolean> {
    const def = PRODUCT_BY_ID[rec.productID];
    if (!def) return false;
    const st = this.logic.state.purchases;
    if (def.consumable) {
      if (st.tokens.includes(rec.purchaseToken)) {
        // already granted earlier (consume failed / app closed) -> just finish it
        await this.safeConsume(rec.purchaseToken);
        return false;
      }
      this.logic.grantProduct(rec.productID);
      st.tokens.push(rec.purchaseToken);
      if (st.tokens.length > MAX_TOKENS) st.tokens.splice(0, st.tokens.length - MAX_TOKENS);
      this.save.saveLocal();
      await this.save.saveCloud(true);
      await this.safeConsume(rec.purchaseToken);
      return true;
    }
    if (this.owned(rec.productID)) return false;
    this.logic.grantProduct(rec.productID);
    this.save.saveLocal();
    await this.save.saveCloud(true);
    return true;
  }

  private async safeConsume(token: string): Promise<void> {
    try {
      await this.sdk.consume(token);
    } catch (e) {
      console.warn('[iap] consume failed; will retry next launch', e);
    }
  }

  async buy(id: string): Promise<boolean> {
    if (!this.available || this.inFlight.has(id)) return false;
    if (!PRODUCT_BY_ID[id].consumable && this.owned(id)) return false;
    this.inFlight.add(id);
    try {
      const rec = await this.sdk.purchase(id);
      if (!rec) return false;
      return await this.process(rec);
    } finally {
      this.inFlight.delete(id);
    }
  }

  /** Restore permanent purchases and finish unprocessed ones. Returns ids granted now. */
  async restore(): Promise<string[]> {
    if (!this.available) return [];
    const granted: string[] = [];
    try {
      const list = await this.sdk.getPurchases();
      for (const rec of list) if (await this.process(rec)) granted.push(rec.productID);
    } catch (e) {
      console.warn('[iap] getPurchases failed', e);
    }
    return granted;
  }
}
