import { COIN_TIERS } from '../config/coins';
import { app } from '../core/App';
import { fmt, fmtMoney, fmtTime } from '../economy/format';
import { t } from '../localization/i18n';

/**
 * Desktop-only DOM side panels shown when the window is wide enough
 * (the 9:16 game field stays centred). Pure HTML/CSS in the pixel style.
 */
export class DesktopPanels {
  private left = document.createElement('div');
  private right = document.createElement('div');
  private stats = document.createElement('div');

  constructor(private canvas: () => HTMLCanvasElement | null) {
    const style = document.createElement('style');
    style.textContent = `
      .side { position: fixed; top: 50%; transform: translateY(-50%); width: 280px; z-index: 2; display: none;
        font: 500 16px PixelFont, monospace; color: #f4f0e0; image-rendering: pixelated;
        background: #1b2236; border: 4px solid #0d0f1a; box-shadow: inset 0 0 0 4px #4c5c80, 0 8px 0 #05070e;
        padding: 18px 18px 14px; line-height: 1.35; user-select: none; }
      .side h3 { margin: 0 0 10px; color: #ffe066; font: 700 20px PixelFont, monospace; text-shadow: 2px 2px 0 #000; }
      .side .logo { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; color: #ffe066; font: 700 22px PixelFont, monospace; text-shadow: 2px 2px 0 #000; }
      .side .logo img { width: 48px; height: 48px; image-rendering: pixelated; }
      .side ul { margin: 0 0 12px; padding-left: 18px; }
      .side li { margin-bottom: 6px; }
      .side .k { color: #9fd8ff; }
      .side .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 5px; }
      .side .row b { color: #7dff9a; font-weight: 700; }
      .side hr { border: 0; border-top: 3px dashed #2e3a58; margin: 10px 0; }
    `;
    document.head.appendChild(style);
    this.left.className = 'side';
    this.right.className = 'side';
    this.right.appendChild(this.stats);
    document.body.append(this.left, this.right);
    this.renderStatic();
    app.bus.on('lang', () => this.renderStatic());
    window.addEventListener('resize', () => this.layout());
    setInterval(() => {
      this.layout();
      this.renderStats();
    }, 1000);
    this.layout();
  }

  private renderStatic(): void {
    this.left.innerHTML = `
      <div class="logo"><img src="./assets/icon-64.png" alt="">${t('game.title').split(':')[0]}</div>
      <h3>${t('desk.howto')}</h3>
      <ul><li>${t('desk.tip1')}</li><li>${t('desk.tip2')}</li><li>${t('desk.tip3')}</li><li>${t('desk.tip4')}</li></ul>
      <hr><h3>${t('desk.keys')}</h3>
      <div class="k">${t('desk.key.coin')}<br>${t('desk.key.platform')}<br>${t('desk.key.merge')}<br>${t('desk.key.factory')}<br>${t('desk.key.esc')}</div>`;
    this.renderStats();
  }

  private renderStats(): void {
    if (this.right.style.display === 'none') return;
    const s = app.logic.state;
    const row = (k: string, v: string) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
    this.stats.innerHTML = `<h3>${t('desk.stats')}</h3>` +
      row(t('stat.earned'), fmtMoney(s.lifetimeEarned)) +
      row(t('stat.hits'), fmt(s.stats.hits)) +
      row(t('stat.merges'), fmt(s.stats.merges)) +
      row(t('stat.best'), t(`coin.${s.stats.maxTier}`)) +
      row(t('stat.collection'), `${s.discovered.length}/${COIN_TIERS.length}`) +
      row(t('stat.prestige'), `${s.prestige.count} / ${s.prestige.points}`) +
      row(t('stat.time'), fmtTime(s.stats.playTimeMs));
  }

  private layout(): void {
    const c = this.canvas();
    if (!c) return;
    const r = c.getBoundingClientRect();
    const free = (window.innerWidth - r.width) / 2;
    const show = free >= 300 && window.innerHeight >= 480;
    const w = Math.min(320, free - 40);
    for (const el of [this.left, this.right]) {
      el.style.display = show ? 'block' : 'none';
      el.style.width = `${w - 36}px`;
    }
    if (show) {
      this.left.style.left = `${Math.max(16, r.left - w - 24)}px`;
      this.right.style.left = `${r.right + 24}px`;
      this.renderStats();
    }
  }
}
