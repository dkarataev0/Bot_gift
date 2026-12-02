import { AudioEngine } from '../audio/AudioEngine';
import { setNumberLocale } from '../economy/format';
import { resolveLang, setLang } from '../localization/i18n';
import { createSDK } from '../sdk';
import type { PlatformSDK } from '../sdk/types';
import { AdService } from '../services/AdService';
import { PurchaseService } from '../services/PurchaseService';
import { SaveService } from '../services/SaveService';
import { Emitter } from './events';
import { GameLogic } from './GameLogic';
import { PauseController } from './PauseController';

/** Service container shared by scenes. */
export class App {
  sdk!: PlatformSDK;
  logic = new GameLogic();
  pause = new PauseController();
  audio = new AudioEngine();
  save!: SaveService;
  ads!: AdService;
  iap!: PurchaseService;
  /** UI <-> field bus (edit mode, fx requests, ...). */
  bus = new Emitter();
  offlineResult: { amount: number; elapsedMs: number } | null = null;
  loadSource: 'local' | 'cloud' | 'new' = 'new';
  restoredProducts: string[] = [];
  bootError: string | null = null;

  async boot(): Promise<void> {
    this.sdk = await createSDK();
    this.logic.now = () => this.sdk.serverTime();
    this.save = new SaveService(this.sdk, () => this.logic.state, () => this.sdk.serverTime());
    const { state, source } = await this.save.load();
    this.loadSource = source;
    this.logic.replaceState(state);
    const s = this.logic.state;
    setLang(s.settings.lang || resolveLang(this.sdk.lang()));
    setNumberLocale(s.settings.lang || resolveLang(this.sdk.lang()));
    this.ads = new AdService(this.sdk, this.pause, this.logic);
    this.iap = new PurchaseService(this.sdk, this.logic, this.save);

    // offline income: granted immediately; lastSeen moves forward and is saved at once
    this.offlineResult = source === 'new' ? null : this.logic.applyOffline(this.sdk.serverTime());
    this.logic.refreshDay();
    this.logic.checkAchievements();
    this.save.save(true);

    // purchases: catalog + restore (non-blocking for gameplay)
    void (async () => {
      await this.iap.loadCatalog();
      this.restoredProducts = await this.iap.restore();
      if (this.restoredProducts.length) this.bus.emit('productsRestored', this.restoredProducts);
    })();

    this.audio.sfxOn = s.settings.sfx;
    this.audio.musicOn = s.settings.music;
    this.audio.sfxVol = s.settings.sfxVol;
    this.audio.musicVol = s.settings.musicVol;
    void this.audio.init().then(() => this.audio.applyVolumes());

    this.wireLifecycle();
  }

  private wireLifecycle(): void {
    const p = this.pause;
    p.on('pause', () => {
      this.audio.setPaused(true);
      this.sdk.gameplayStop();
    });
    p.on('resume', () => {
      this.audio.setPaused(false);
      this.sdk.gameplayStart();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        p.pause('hidden');
        this.save.save(true, true);
      } else p.resume('hidden');
    });
    window.addEventListener('blur', () => p.pause('blur'));
    window.addEventListener('focus', () => p.resume('blur'));
    window.addEventListener('pagehide', () => this.save.save(true, true));
    this.sdk.onPause(() => p.pause('platform'));
    this.sdk.onResume(() => p.resume('platform'));

    // persistence policy: important actions -> soon; otherwise periodic
    let lastLocal = 0;
    this.logic.on('changed', (important: boolean) => {
      const now = Date.now();
      if (important || now - lastLocal > 10_000) {
        lastLocal = now;
        this.save.save(important);
      }
    });
    setInterval(() => {
      if (!p.paused) this.save.save(false);
    }, 15_000);
  }

  setLanguage(l: 'ru' | 'en'): void {
    this.logic.state.settings.lang = l;
    setLang(l);
    setNumberLocale(l);
    this.bus.emit('lang');
    this.logic.changed(true);
  }
}

export const app = new App();
if (import.meta.env.MODE !== 'yandex') (window as any).__app = app;
