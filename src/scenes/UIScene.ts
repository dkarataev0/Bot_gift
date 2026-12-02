import Phaser from 'phaser';
import { BUTTONS_Y, GAME_W, HUD_H, NAV_Y, PX } from '../config/layout';
import { MAX_LEVEL } from '../config/levels';
import { PLATFORM_TYPES } from '../config/platforms';
import { ACHIEVEMENTS } from '../config/retention';
import { app } from '../core/App';
import { fmt, fmtMoney, fmtTime } from '../economy/format';
import { t } from '../localization/i18n';
import { Bar, COLORS, Modal, PixelButton, fitText, panel, txt } from '../ui/kit';
import * as M from '../ui/modals';
import { Tutorial } from '../ui/Tutorial';

/** HUD, main action buttons, navigation, toasts and modal host. */
export class UIScene extends Phaser.Scene {
  private moneyText!: Phaser.GameObjects.Text;
  private ipsText!: Phaser.GameObjects.Text;
  private gemText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private levelBar!: Bar;
  private levelTargetText!: Phaser.GameObjects.Text;
  private btnPlatform!: PixelButton;
  private btnCoin!: PixelButton;
  private btnMerge!: PixelButton;
  private nav: Record<string, PixelButton> = {};
  private boostRow!: Phaser.GameObjects.Container;
  private mainRow!: Phaser.GameObjects.Container;
  private editRow!: Phaser.GameObjects.Container;
  private editInfo!: Phaser.GameObjects.Text;
  private editUpgrade!: PixelButton;
  private selectedPlatform: number | null = null;
  private toastBox!: Phaser.GameObjects.Container;
  private toastText!: Phaser.GameObjects.Text;
  private eventBanner!: Phaser.GameObjects.Container;
  private eventText!: Phaser.GameObjects.Text;
  private refreshTimer = 0;
  private shownMoney = 0;
  modal: Modal | null = null;
  private modalQueue: (() => Modal)[] = [];
  tutorial!: Tutorial;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private levelAgg: { level: number; money: number; gems: number; unlocks: string[]; location: boolean } | null = null;

  constructor() {
    super('UI');
  }

  create(): void {
    this.buildHud();
    this.buildButtons();
    this.buildNav();
    this.buildEditRow();
    this.buildToast();
    this.buildPauseOverlay();
    this.tutorial = new Tutorial(this);

    const logic = app.logic;
    this.shownMoney = logic.state.money;
    const offs = [
      logic.on('levelUp', (e: { level: number; money: number; gems: number; unlocks: string[]; location: boolean }) => {
        app.audio.play('levelup');
        // several level-ups in a row are shown as one popup
        if (this.levelAgg) {
          const a = this.levelAgg;
          a.level = e.level;
          a.money += e.money;
          a.gems += e.gems;
          a.unlocks.push(...e.unlocks);
          a.location = a.location || e.location;
          return;
        }
        this.levelAgg = { ...e, unlocks: [...e.unlocks] };
        this.time.delayedCall(250, () => this.queueModal(() => {
          const agg = this.levelAgg!;
          this.levelAgg = null;
          return M.levelUpModal(this, agg);
        }));
      }),
      logic.on('achievement', (id: string) => {
        this.toast(t('toast.achievement', { name: t(`ach.${id}`) }), 'ic_trophy');
        app.audio.play('reward', { vol: 0.5 });
      }),
      logic.on('discovered', (tier: number) => {
        if (tier > 0) this.toast(t('toast.newCoin', { name: t(`coin.${tier}`) }), `coin_${tier}_s`);
      }),
      logic.on('eventStart', (k: string) => {
        app.audio.play('event', { vol: 0.6 });
        this.eventText.setText(t(`event.${k}`));
        this.eventBanner.setVisible(true).setScale(0.5);
        this.tweens.add({ targets: this.eventBanner, scale: 1, duration: 300, ease: 'Back.out' });
      }),
      logic.on('eventEnd', () => this.eventBanner.setVisible(false)),
      logic.on('prestige', () => this.toast(t('toast.prestige'), 'ic_prestige')),
      app.bus.on('toast', (s: string, icon?: string) => this.toast(s, icon)),
      app.bus.on('edit:selected', (id: number | null) => {
        this.selectedPlatform = id;
        this.refreshEdit();
      }),
      app.bus.on('lang', () => this.scene.restart()),
      app.bus.on('productsRestored', (ids: string[]) => this.toast(t('toast.restored', { n: ids.length }), 'ic_gift')),
    ];
    this.events.once('shutdown', () => offs.forEach((f) => f()));
    app.pause.on('pause', () => this.refreshPauseOverlay());
    app.pause.on('resume', () => this.refreshPauseOverlay());

    // first input unlocks audio
    this.input.once('pointerdown', () => app.audio.unlock());
    // desktop keyboard shortcuts
    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      app.audio.unlock();
      if (ev.key === 'Escape') {
        if (this.modal?.active && this.modal.closable) this.modal.close();
        else if (this.editRow.visible) this.toggleEdit(false);
        return;
      }
      if (this.modal?.active) return;
      const k = ev.key.toLowerCase();
      if (k === 'c' || k === 'с') this.doBuyCoin();
      else if (k === 'p' || k === 'з') this.doBuyPlatform();
      else if (k === 'm' || k === 'ь') this.doMerge();
      else if (k === 'f' || k === 'а') this.toggleEdit();
    });

    // start-of-session popups
    if (app.offlineResult) {
      const r = app.offlineResult;
      app.offlineResult = null;
      this.queueModal(() => M.offlineModal(this, r));
    }
    if (logic.state.tutorial.done && logic.dailyAvailable) this.queueModal(() => M.dailyModal(this));
    if (!logic.state.tutorial.done) this.time.delayedCall(600, () => this.tutorial.start());
    this.refresh(true);
    if (import.meta.env.MODE !== 'yandex') Object.assign(window as any, { __ui: this, __M: M });
  }

  // ------------------------------------------------------------------ HUD
  private buildHud(): void {
    panel(this, GAME_W / 2, HUD_H / 2 - 4, GAME_W + 8, HUD_H + 4, 'panel_dark');
    // money
    this.add.image(40, 42, 'main', 'ic_cash').setScale(4);
    this.moneyText = txt(this, 76, 42, '$0', 40, { color: COLORS.money, origin: [0, 0.5] });
    this.ipsText = txt(this, 78, 80, '', 20, { color: COLORS.dim, origin: [0, 0.5], bold: false });
    // gems (tap -> shop)
    const gemBtn = new PixelButton(this, 512, 44, 150, 56, { color: 'steel', icon: 'ic_gem', label: '0', size: 24, iconScale: 3, onClick: () => this.openModal(() => M.shopModal(this, 'gems')) });
    this.gemText = gemBtn.label!;
    this.gemText.setColor(COLORS.gem);
    new PixelButton(this, 664, 44, 64, 56, { color: 'steel', icon: 'ic_gear', iconScale: 3, onClick: () => this.openModal(() => M.settingsModal(this)) });
    // level
    this.levelText = txt(this, 20, 116, '', 22, { color: COLORS.gold, origin: [0, 0.5] });
    this.levelBar = new Bar(this, 150, 116, 420, 30);
    this.levelTargetText = txt(this, 360, 116, '', 16, { bold: true });
    const lb = new PixelButton(this, 664, 116, 64, 44, { color: 'purple', icon: 'ic_leader', iconScale: 2.5, onClick: () => this.openModal(() => M.leaderboardModal(this)) });
    lb.setDepth(1);
    // boosts row
    this.boostRow = this.add.container(0, HUD_H + 22).setDepth(5);
    // event banner
    this.eventBanner = this.add.container(GAME_W / 2, HUD_H + 70).setDepth(6).setVisible(false);
    const eb = panel(this, 0, 0, 420, 52, 'panel_gold');
    this.eventText = txt(this, 0, 0, '', 22, { color: COLORS.gold });
    this.eventBanner.add([eb, this.eventText]);
  }

  private boostChip(x: number, icon: string, label: string, color: string): Phaser.GameObjects.Container {
    const c = this.add.container(x, 0);
    const bg = this.add.nineslice(0, 0, 'main', 'panel_dark', 130 / PX, 36 / PX, 6, 6, 6, 6).setScale(PX);
    const ic = this.add.image(-46, 0, 'main', icon).setScale(2);
    const tx = txt(this, 10, 0, label, 17, { color });
    c.add([bg, ic, tx]);
    return c;
  }

  // ------------------------------------------------------------------ buttons
  private buildButtons(): void {
    this.mainRow = this.add.container(0, 0);
    const w = 218, h = 116, y = BUTTONS_Y + h / 2;
    this.btnPlatform = new PixelButton(this, 16 + w / 2, y, w, h, {
      color: 'blue', icon: 'ic_platplus', label: t('btn.platform'), sub: '', size: 22, subSize: 22, layout: 'stack', iconScale: 3.5,
      onClick: () => this.doBuyPlatform(),
    });
    this.btnCoin = new PixelButton(this, GAME_W / 2, y, w, h, {
      color: 'green', icon: 'ic_coinplus', label: t('btn.coin'), sub: '', size: 22, subSize: 22, layout: 'stack', iconScale: 3.5,
      onClick: () => this.doBuyCoin(),
    });
    this.btnMerge = new PixelButton(this, GAME_W - 16 - w / 2, y, w, h, {
      color: 'yellow', icon: 'ic_merge', label: t('btn.merge'), sub: '', size: 22, subSize: 20, layout: 'stack', iconScale: 3.5,
      onClick: () => this.doMerge(),
    });
    this.btnCoin.onDisabledClick = () => this.explainFail(app.logic.canBuyCoin().reason);
    this.btnPlatform.onDisabledClick = () => this.explainFail(app.logic.canBuyPlatform().reason);
    this.btnMerge.onDisabledClick = () => this.toast(t('toast.noPairs'));
    this.mainRow.add([this.btnPlatform, this.btnCoin, this.btnMerge]);
  }

  private explainFail(reason?: string): void {
    if (reason === 'cap') this.toast(t('fail.capCoins'));
    else if (reason === 'slot') this.toast(t('fail.slot'));
    else if (reason) this.toast(t(`fail.${reason}`));
  }

  doBuyCoin(): void {
    const r = app.logic.buyCoin();
    if (!r.ok) this.explainFail(r.reason);
    else this.tutorial.notify('coin');
  }

  doBuyPlatform(): void {
    const s = app.logic.state;
    if (s.platforms.length >= app.logic.maxPlatforms) {
      this.toast(t('fail.capPlatforms'));
      return;
    }
    const r = app.logic.buyPlatform();
    if (!r.ok) this.explainFail(r.reason === 'cap' ? 'slot' : r.reason);
    else this.tutorial.notify('platform');
  }

  doMerge(): void {
    if (app.logic.mergeablePairs() === 0) {
      this.toast(t('toast.noPairs'));
      return;
    }
    app.bus.emit('mergeAll');
    this.tutorial.notify('merge');
  }

  private buildNav(): void {
    const items: [string, string, () => void][] = [
      ['shop', 'ic_cart', () => this.openModal(() => M.shopModal(this))],
      ['upgrades', 'ic_arrow_up', () => this.openModal(() => M.upgradesModal(this))],
      ['factory', 'ic_wrench', () => this.toggleEdit()],
      ['locations', 'ic_map', () => this.openModal(() => M.locationsModal(this))],
      ['tasks', 'ic_list', () => this.openModal(() => M.tasksModal(this))],
    ];
    const w = 136, h = 100;
    items.forEach(([key, icon, fn], i) => {
      const b = new PixelButton(this, 12 + w / 2 + i * (w + 4), NAV_Y + h / 2, w, h, {
        color: 'steel', icon, label: t(`nav.${key}`), size: 17, layout: 'stack', iconScale: 3.5, onClick: fn,
      });
      this.nav[key] = b;
    });
  }

  private buildEditRow(): void {
    this.editRow = this.add.container(0, 0).setVisible(false);
    const y = BUTTONS_Y + 58;
    const bg = panel(this, GAME_W / 2, y, GAME_W - 16, 124, 'panel_dark');
    this.editInfo = txt(this, GAME_W / 2, BUTTONS_Y + 18, '', 18, { color: COLORS.gold });
    const rl = new PixelButton(this, 70, y + 16, 96, 76, { color: 'blue', icon: 'ic_rotate_l', iconScale: 3.5, onClick: () => app.bus.emit('edit:rotate', -1) });
    const rr = new PixelButton(this, 176, y + 16, 96, 76, { color: 'blue', icon: 'ic_rotate_l', iconScale: 3.5, onClick: () => app.bus.emit('edit:rotate', 1) });
    rr.icon!.setFlipX(true);
    this.editUpgrade = new PixelButton(this, 388, y + 16, 300, 76, { color: 'green', icon: 'ic_arrow_up', label: t('edit.upgrade'), sub: '', size: 20, subSize: 18, iconScale: 3, onClick: () => app.bus.emit('edit:upgrade') });
    const done = new PixelButton(this, 628, y + 16, 140, 76, { color: 'yellow', icon: 'ic_check', label: t('edit.done'), size: 20, iconScale: 3, onClick: () => this.toggleEdit(false) });
    this.editRow.add([bg, this.editInfo, rl, rr, this.editUpgrade, done]);
  }

  toggleEdit(on?: boolean): void {
    const game = this.scene.get('Game') as unknown as { editMode: boolean };
    const next = on ?? !game.editMode;
    app.bus.emit('edit', next);
    this.mainRow.setVisible(!next);
    this.editRow.setVisible(next);
    this.nav.factory.setColor(next ? 'yellow' : 'steel');
    if (next) {
      this.toast(t('edit.hint'));
      this.tutorial.notify('factory');
    }
    this.refreshEdit();
  }

  private refreshEdit(): void {
    if (!this.editRow.visible) return;
    const logic = app.logic;
    const p = logic.state.platforms.find((x) => x.id === this.selectedPlatform);
    if (!p) {
      this.editInfo.setText(t('edit.select'));
      this.editUpgrade.setEnabled(false).setSub('');
      return;
    }
    const type = PLATFORM_TYPES[p.type];
    const info = logic.platformUpgradeInfo(p.id);
    if (!info) {
      this.editInfo.setText(`${t(`plat.${type.key}`)} x${type.mult} — ${t('edit.max')}`);
      this.editUpgrade.setEnabled(false).setSub(t('edit.max'));
      return;
    }
    const next = PLATFORM_TYPES[info.next];
    this.editInfo.setText(`${t(`plat.${type.key}`)} x${type.mult}  →  ${t(`plat.${next.key}`)} x${next.mult}`);
    fitText(this.editInfo, GAME_W - 40);
    if (logic.state.level < info.unlockLevel) {
      this.editUpgrade.setLocked(true).setSub(t('common.levelReq', { n: info.unlockLevel }), COLORS.red);
    } else {
      this.editUpgrade.setLocked(false).setEnabled(logic.state.money >= info.cost).setSub(fmtMoney(info.cost), logic.state.money >= info.cost ? COLORS.gold : COLORS.red);
    }
  }

  // ------------------------------------------------------------------ toast / overlays
  private buildToast(): void {
    this.toastBox = this.add.container(GAME_W / 2, BUTTONS_Y - 46).setDepth(200).setVisible(false);
    const bg = this.add.nineslice(0, 0, 'main', 'panel_light', 600 / PX, 56 / PX, 6, 6, 6, 6).setScale(PX);
    this.toastText = txt(this, 0, 0, '', 20, { wrap: 560 });
    this.toastBox.add([bg, this.toastText]);
  }

  toast(s: string, icon?: string): void {
    this.toastBox.list.filter((o) => o.getData?.('ic')).forEach((o) => o.destroy());
    this.toastText.setText(s).setX(icon ? 20 : 0);
    fitText(this.toastText, icon ? 520 : 580, 14);
    if (icon) {
      const ic = this.add.image(-this.toastText.width / 2 - 8, 0, 'main', icon).setScale(icon.startsWith('coin') ? 3 : 2.5).setData('ic', true);
      this.toastBox.add(ic);
    }
    this.tweens.killTweensOf(this.toastBox);
    this.toastBox.setVisible(true).setAlpha(0).setY(BUTTONS_Y - 30);
    this.tweens.add({ targets: this.toastBox, alpha: 1, y: BUTTONS_Y - 46, duration: 150 });
    this.tweens.add({ targets: this.toastBox, alpha: 0, delay: 2200, duration: 300, onComplete: () => this.toastBox.setVisible(false) });
  }

  private buildPauseOverlay(): void {
    this.pauseOverlay = this.add.container(GAME_W / 2, 640).setDepth(500).setVisible(false);
    const dim = this.add.rectangle(0, 0, GAME_W * 2, 3000, 0x000000, 0.55);
    const tx = txt(this, 0, 0, t('common.paused'), 40, { color: COLORS.gold });
    this.pauseOverlay.add([dim, tx]);
  }

  private refreshPauseOverlay(): void {
    // ads draw their own UI; show overlay for platform/visibility pauses only
    this.pauseOverlay.setVisible(app.pause.paused && !app.pause.has('ad') && (app.pause.has('platform') || app.pause.has('hidden') || app.pause.has('blur')));
  }

  // ------------------------------------------------------------------ modal host
  openModal(factory: () => Modal): void {
    if (this.modal?.active) this.modal.destroy();
    if (this.editRow.visible) this.toggleEdit(false);
    this.modal = factory();
    this.modal.once('destroy', () => {
      this.modal = null;
      this.refresh(true);
      const next = this.modalQueue.shift();
      if (next) this.time.delayedCall(150, () => this.openModal(next));
    });
  }

  queueModal(factory: () => Modal): void {
    if (this.modal?.active) this.modalQueue.push(factory);
    else this.openModal(factory);
  }

  // ------------------------------------------------------------------ refresh
  update(_t: number, delta: number): void {
    // smooth money counter
    const target = app.logic.state.money;
    this.shownMoney += (target - this.shownMoney) * Math.min(1, delta * 0.012);
    if (Math.abs(target - this.shownMoney) < 1) this.shownMoney = target;
    this.moneyText.setText(fmtMoney(this.shownMoney));
    this.refreshTimer += delta;
    if (this.refreshTimer > 200) {
      this.refreshTimer = 0;
      this.refresh(false);
    }
    this.tutorial.update(delta);
  }

  refresh(full: boolean): void {
    const logic = app.logic;
    const s = logic.state;
    this.ipsText.setText(t('hud.ips', { v: fmtMoney(logic.ips) }));
    this.gemText.setText(fmt(s.gems));
    this.levelText.setText(t('hud.level', { n: s.level }));
    this.levelBar.setValue(logic.levelProgress);
    this.levelTargetText.setText(s.level >= MAX_LEVEL ? t('hud.maxLevel') : `${fmtMoney(s.levelEarned)} / ${fmtMoney(logic.levelTarget)}`);

    // main buttons
    const cc = logic.canBuyCoin();
    this.btnCoin.setEnabled(cc.ok);
    this.btnCoin.setSub(cc.reason === 'cap' ? t('btn.full', { n: s.coins.length, m: logic.maxCoins }) : fmtMoney(logic.coinCost), cc.ok ? COLORS.gold : COLORS.red);
    const cp = logic.canBuyPlatform();
    this.btnPlatform.setEnabled(cp.ok);
    this.btnPlatform.setSub(
      cp.reason === 'cap' ? t('btn.full', { n: s.platforms.length, m: logic.maxPlatforms }) : cp.reason === 'slot' ? t('btn.noSlot') : fmtMoney(logic.platformCost),
      cp.ok ? COLORS.gold : COLORS.red,
    );
    const pairs = logic.mergeablePairs();
    this.btnMerge.setEnabled(pairs > 0);
    this.btnMerge.setSub(pairs > 0 ? t('btn.pairs', { n: pairs }) : t('btn.free'), pairs > 0 ? COLORS.gold : COLORS.dim);
    this.btnMerge.setBadge(pairs > 0 && s.coins.length >= logic.maxCoins);

    // nav badges
    this.nav.tasks.setBadge(this.tasksBadge());
    this.nav.locations.setBadge(logic.canRelocate || logic.canPrestige);
    this.nav.upgrades.setBadge(this.cheapUpgradeAvailable());

    this.refreshBoosts();
    if (full || this.editRow.visible) this.refreshEdit();
  }

  private tasksBadge(): boolean {
    const s = app.logic.state;
    if (app.logic.dailyAvailable) return true;
    if (s.quests.list.some((q) => !q.claimed && q.progress >= q.goal)) return true;
    return ACHIEVEMENTS.some((a) => s.achievements[a.id]?.done && !s.achievements[a.id]?.claimed);
  }

  private cheapUpgradeAvailable(): boolean {
    // highlight only when an upgrade costs less than 40% of the balance
    return M.upgradeIds().some((id) => {
      const st = app.logic.upgradeState(id);
      return !st.locked && !st.maxed && st.cost <= app.logic.state.money * 0.4;
    });
  }

  private refreshBoosts(): void {
    const s = app.logic.state;
    this.boostRow.removeAll(true);
    let x = 80;
    const add = (icon: string, ms: number, color: string) => {
      this.boostRow.add(this.boostChip(x, icon, fmtTime(ms), color));
      x += 140;
    };
    if (s.boosts.income > 0) add('ic_star', s.boosts.income, COLORS.gold);
    if (s.boosts.automerge > 0) add('ic_merge', s.boosts.automerge, COLORS.gold);
    if (s.boosts.overclock > 0) add('ic_gear', s.boosts.overclock, COLORS.gem);
    if (s.event.kind) add('ic_bolt', s.event.remaining, '#ff9a6a');
    if (s.purchases.incomeX2) {
      const c = this.add.container(GAME_W - 60, 0);
      c.add(this.add.nineslice(0, 0, 'main', 'panel_gold', 90 / PX, 36 / PX, 6, 6, 6, 6).setScale(PX));
      c.add(txt(this, 0, 0, 'x2', 18, { color: COLORS.gold }));
      this.boostRow.add(c);
    }
  }
}
