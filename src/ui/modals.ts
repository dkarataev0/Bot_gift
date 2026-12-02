import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { COIN_TIERS } from '../config/coins';
import { PX } from '../config/layout';
import { LEVELS, MAX_LEVEL } from '../config/levels';
import { LOCATIONS } from '../config/locations';
import { ACHIEVEMENTS, DAILY_REWARDS, QUEST_POOL, SKINS } from '../config/retention';
import { GEM_OFFERS, PRODUCTS } from '../config/shop';
import { UPGRADES, UPGRADE_BY_ID } from '../config/upgrades';
import { app } from '../core/App';
import * as fx from '../economy/effects';
import { fmt, fmtMoney, fmtTime } from '../economy/format';
import { getLang, t } from '../localization/i18n';
import type { RewardPlacement } from '../services/AdService';
import { COLORS, Modal, PixelButton, ScrollList, fitText, iconImg, txt } from './kit';

type Scene = Phaser.Scene & { toast(s: string, icon?: string): void; openModal(f: () => Modal): void; queueModal(f: () => Modal): void };

export const upgradeIds = (): string[] => UPGRADES.map((u) => u.id);

// ------------------------------------------------------------------ helpers
async function watchAd(scene: Scene, placement: RewardPlacement, grant: () => void): Promise<boolean> {
  if (!app.ads.available) {
    scene.toast(t('ads.unavailable'));
    return false;
  }
  if (app.ads.cooldownLeft(placement) > 0) {
    scene.toast(t('ads.cooldown', { s: Math.ceil(app.ads.cooldownLeft(placement) / 1000) }));
    return false;
  }
  const res = await app.ads.rewarded(placement, grant);
  if (res === 'rewarded') {
    app.audio.play('reward');
    return true;
  }
  if (res === 'closed') scene.toast(t('ads.notRewarded'));
  else if (res === 'error') scene.toast(t('ads.error'));
  return false;
}

function rowBg(scene: Phaser.Scene, x: number, y: number, w: number, h: number, frame = 'panel_dark'): Phaser.GameObjects.NineSlice {
  return scene.add.nineslice(x, y, 'main', frame, w / PX, h / PX, 6, 6, 6, 6).setScale(PX).setOrigin(0, 0);
}

function sectionTitle(scene: Phaser.Scene, x: number, y: number, s: string): Phaser.GameObjects.Text {
  return txt(scene, x, y, s, 22, { color: COLORS.gold, origin: [0, 0.5] });
}

function tabs(scene: Scene, m: Modal, names: string[], active: number, onPick: (i: number) => void): void {
  const w = (m.w - 40) / names.length;
  names.forEach((n, i) => {
    const b = new PixelButton(scene, 20 + w / 2 + i * w, 30, w - 8, 52, { color: i === active ? 'yellow' : 'steel', label: n, size: 18, onClick: () => onPick(i) });
    m.inner.add(b);
  });
}

// ------------------------------------------------------------------ upgrades
export function upgradeEffect(id: string, level: number): string {
  const u = UPGRADE_BY_ID[id];
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  const v = u.per * level;
  switch (id) {
    case 'hit1': case 'hit2': case 'hit3': case 'hit4': return `+${pct(v)}`;
    case 'mult1': case 'mult2': case 'mult3': return `x${fmt(Math.pow(u.per, level))}`;
    case 'maxcoins1': case 'maxcoins2': case 'slots': return `+${v}`;
    case 'gen1': case 'gen2': case 'gen3': return `-${pct(1 - Math.pow(1 - u.per, level))}`;
    case 'bounce': return `+${pct(v)}`;
    case 'automerge': return level > 0 ? t('common.on') : t('common.off');
    case 'automerge_spd': return `-${pct(1 - Math.pow(1 - u.per, level))}`;
    case 'mergebonus': return `${v} ${t('upg.hits')}`;
    case 'minttier': return t(`coin.${level}`);
    case 'offeff': return pct(Math.min(1, BALANCE.offlineEfficiencyBase + v));
    case 'offcap': return `${Math.min(BALANCE.offlineCapHoursMax, BALANCE.offlineCapHoursBase + v)} ${t('common.hours')}`;
    case 'critc': return pct(BALANCE.critChanceBase + v);
    case 'critm': return `x${BALANCE.critMultBase + v}`;
    case 'boostdur': case 'eventfreq': case 'lvlreward': case 'magnet': return `+${pct(v)}`;
    case 'coindisc': case 'platdisc': case 'upgdisc': case 'lvlspeed': return `-${pct(v)}`;
    case 'gemfind': return `+${v}`;
    default: return `+${pct(v)}`;
  }
}

export function upgradesModal(scene: Scene): Modal {
  const m = new Modal(scene, t('nav.upgrades'));
  const list = new ScrollList(scene, 16, 10, m.w - 32, m.h - 100);
  m.inner.add(list);
  const rows: { id: string; btn: PixelButton; lvl: Phaser.GameObjects.Text; eff: Phaser.GameObjects.Text }[] = [];
  const sorted = [...UPGRADES].sort((a, b) => (a.unlockLevel - b.unlockLevel) || (a.baseCost - b.baseCost));
  const rh = 118;
  sorted.forEach((u, i) => {
    const y = i * (rh + 8);
    const c = scene.add.container(0, y);
    c.add(rowBg(scene, 0, 0, m.w - 32, rh));
    c.add(iconImg(scene, 46, rh / 2, `ic_${u.icon}`, 4));
    const name = txt(scene, 90, 26, t(`upg.${u.id}`), 22, { origin: [0, 0.5] });
    fitText(name, 300);
    const desc = txt(scene, 90, 56, t(`upg.${u.id}.d`), 16, { origin: [0, 0.5], color: COLORS.dim, bold: false, wrap: 300 });
    const lvl = txt(scene, 90, 92, '', 17, { origin: [0, 0.5], color: COLORS.gem });
    const eff = txt(scene, 230, 92, '', 17, { origin: [0, 0.5], color: COLORS.money });
    const btn = new PixelButton(scene, m.w - 32 - 110, rh / 2, 196, 84, {
      color: 'green', icon: 'ic_cash', label: '', size: 20, iconScale: 2.5, onClick: () => {
        const r = app.logic.buyUpgrade(u.id);
        if (r.ok) {
          app.audio.play('upgrade');
          refresh();
        } else scene.toast(t(`fail.${r.reason}`));
      },
    });
    c.add([name, desc, lvl, eff, btn]);
    list.content.add(c);
    rows.push({ id: u.id, btn, lvl, eff });
  });
  list.setContentHeight(sorted.length * (rh + 8));
  const refresh = () => {
    for (const r of rows) {
      const st = app.logic.upgradeState(r.id);
      r.lvl.setText(`${t('common.lv')} ${st.level}/${st.max}`);
      r.eff.setText(upgradeEffect(r.id, st.level) + (st.maxed ? '' : `  →  ${upgradeEffect(r.id, st.level + 1)}`));
      fitText(r.eff, 200, 12);
      if (st.maxed) {
        r.btn.setLocked(false).setEnabled(false).setLabel(t('common.max'));
      } else if (st.locked) {
        r.btn.setLocked(true).setLabel(t('common.levelReq', { n: UPGRADE_BY_ID[r.id].unlockLevel }));
      } else {
        r.btn.setLocked(false).setEnabled(app.logic.state.money >= st.cost).setLabel(fmtMoney(st.cost));
      }
    }
  };
  refresh();
  const timer = scene.time.addEvent({ delay: 300, loop: true, callback: refresh });
  m.once('destroy', () => timer.remove());
  scene.time.delayedCall(170, () => list.syncMask());
  list.syncMask();
  return m;
}

// ------------------------------------------------------------------ shop
export function shopModal(scene: Scene, focus?: 'gems'): Modal {
  const m = new Modal(scene, t('nav.shop'));
  const list = new ScrollList(scene, 16, 10, m.w - 32, m.h - 100);
  m.inner.add(list);
  const W = m.w - 32;
  let y = 10;
  const add = (o: Phaser.GameObjects.GameObject) => list.content.add(o);

  // --- free rewards (ads)
  add(sectionTitle(scene, 10, y + 14, t('shop.free')));
  y += 40;
  const adItems: { p: RewardPlacement; icon: string; key: string; grant: () => void }[] = [
    { p: 'income_x2', icon: 'ic_star', key: 'shop.ad.income', grant: () => app.logic.activateBoost('income') },
    { p: 'free_coin', icon: 'ic_coinplus', key: 'shop.ad.coin', grant: () => { if (!app.logic.buyCoin(true).ok) scene.toast(t('fail.capCoins')); } },
    { p: 'free_platform', icon: 'ic_platplus', key: 'shop.ad.platform', grant: () => { const r = app.logic.buyPlatform(true); if (!r.ok) scene.toast(t('fail.capPlatforms')); } },
    { p: 'automerge', icon: 'ic_merge', key: 'shop.ad.automerge', grant: () => app.logic.activateBoost('automerge') },
  ];
  const adBtns: { b: PixelButton; p: RewardPlacement }[] = [];
  for (const it of adItems) {
    const c = scene.add.container(0, y);
    c.add(rowBg(scene, 0, 0, W, 96));
    c.add(iconImg(scene, 46, 48, it.icon, 4));
    const tt = txt(scene, 90, 34, t(it.key), 20, { origin: [0, 0.5] });
    fitText(tt, W - 320);
    c.add(tt);
    c.add(txt(scene, 90, 66, t(`${it.key}.d`), 15, { origin: [0, 0.5], color: COLORS.dim, bold: false }));
    const b = new PixelButton(scene, W - 100, 48, 180, 72, { color: 'blue', icon: 'ic_tv', label: t('ads.watch'), size: 18, iconScale: 2.5, onClick: () => void watchAd(scene, it.p, it.grant) });
    c.add(b);
    adBtns.push({ b, p: it.p });
    add(c);
    y += 104;
  }

  // --- gem offers
  y += 10;
  const gemsY = y;
  add(sectionTitle(scene, 10, y + 14, t('shop.gems')));
  y += 40;
  for (const g of GEM_OFFERS) {
    const c = scene.add.container(0, y);
    c.add(rowBg(scene, 0, 0, W, 96));
    c.add(iconImg(scene, 46, 48, `ic_${g.icon}`, 4));
    const tt = txt(scene, 90, 34, t(`gem.${g.id}`), 20, { origin: [0, 0.5] });
    fitText(tt, W - 320);
    c.add(tt);
    c.add(txt(scene, 90, 66, t(`gem.${g.id}.d`), 15, { origin: [0, 0.5], color: COLORS.dim, bold: false }));
    c.add(new PixelButton(scene, W - 100, 48, 180, 72, {
      color: 'purple', icon: 'ic_gem', label: String(g.cost), size: 22, iconScale: 2.5, onClick: () => {
        const r = app.logic.buyGemOffer(g.id, g.cost);
        if (r.ok) {
          app.audio.play('reward');
          scene.toast(t('toast.bought'));
        } else scene.toast(t(`fail.${r.reason}`));
      },
    }));
    add(c);
    y += 104;
  }

  // --- real purchases (prices from SDK catalog only)
  y += 10;
  add(sectionTitle(scene, 10, y + 14, t('shop.premium')));
  y += 40;
  if (!app.iap.available || app.iap.catalog.length === 0) {
    add(txt(scene, W / 2, y + 30, t('shop.unavailable'), 18, { color: COLORS.dim, wrap: W - 40 }));
    y += 70;
  } else {
    for (const p of PRODUCTS) {
      const item = app.iap.item(p.id);
      if (!item) continue;
      const c = scene.add.container(0, y);
      c.add(rowBg(scene, 0, 0, W, 96, p.consumable ? 'panel_dark' : 'panel_gold'));
      c.add(iconImg(scene, 46, 48, `ic_${p.icon}`, 4));
      const tt = txt(scene, 90, 34, t(`iap.${p.id}`), 20, { origin: [0, 0.5] });
      fitText(tt, W - 320);
      c.add(tt);
      const dd = txt(scene, 90, 66, t(`iap.${p.id}.d`), 15, { origin: [0, 0.5], color: COLORS.dim, bold: false });
      fitText(dd, W - 320, 11);
      c.add(dd);
      const owned = app.iap.owned(p.id);
      const b = new PixelButton(scene, W - 100, 48, 180, 72, {
        color: 'yellow', label: owned ? t('common.owned') : item.price, size: 18, onClick: async () => {
          app.pause.pause('purchase');
          try {
            const ok = await app.iap.buy(p.id);
            if (ok) {
              app.audio.play('reward');
              scene.toast(t('toast.purchased'), 'ic_gift');
              b.setLabel(app.iap.owned(p.id) ? t('common.owned') : item.price);
            } else scene.toast(t('toast.purchaseCancelled'));
          } finally {
            app.pause.resume('purchase');
          }
        },
      });
      if (owned) b.setEnabled(false);
      c.add(b);
      add(c);
      y += 104;
    }
    const rb = new PixelButton(scene, W / 2, y + 36, 320, 60, {
      color: 'steel', label: t('shop.restore'), size: 18, onClick: async () => {
        const ids = await app.iap.restore();
        scene.toast(ids.length ? t('toast.restored', { n: ids.length }) : t('toast.nothingRestore'));
      },
    });
    add(rb);
    y += 90;
  }
  list.setContentHeight(y + 20);
  const timer = scene.time.addEvent({ delay: 500, loop: true, callback: () => {
    for (const a of adBtns) {
      const cd = app.ads.cooldownLeft(a.p);
      a.b.setEnabled(app.ads.available && cd === 0).setLabel(cd > 0 ? fmtTime(cd) : t('ads.watch'));
    }
  } });
  m.once('destroy', () => timer.remove());
  if (focus === 'gems') list.scrollTo(-gemsY + 10);
  scene.time.delayedCall(170, () => list.syncMask());
  list.syncMask();
  return m;
}

// ------------------------------------------------------------------ locations + prestige
export function locationsModal(scene: Scene): Modal {
  const m = new Modal(scene, t('nav.locations'));
  const list = new ScrollList(scene, 16, 10, m.w - 32, m.h - 100);
  m.inner.add(list);
  const W = m.w - 32;
  const logic = app.logic;
  let y = 0;
  // quick links
  const links: [string, string, () => void][] = [
    ['ic_book', t('col.title'), () => scene.openModal(() => collectionModal(scene))],
    ['ic_skin', t('skins.title'), () => scene.openModal(() => skinsModal(scene))],
  ];
  links.forEach(([ic, label, fn], i) => list.content.add(new PixelButton(scene, W / 4 + i * (W / 2), y + 36, W / 2 - 12, 64, { color: 'purple', icon: ic, label, size: 20, iconScale: 3, onClick: fn })));
  y += 84;
  for (const loc of LOCATIONS) {
    const c = scene.add.container(0, y);
    const cur = logic.state.location === loc.id;
    const unlocked = logic.state.level >= loc.unlockLevel;
    c.add(rowBg(scene, 0, 0, W, 110, cur ? 'panel_gold' : 'panel_dark'));
    const sw = scene.add.rectangle(56, 55, 72, 72, loc.accent).setStrokeStyle(4, 0x05070e);
    c.add(sw);
    c.add(iconImg(scene, 56, 55, unlocked ? 'ic_map' : 'ic_lock', 4));
    c.add(txt(scene, 106, 30, `${loc.id + 1}. ${t(`loc.${loc.key}`)}`, 22, { origin: [0, 0.5], color: unlocked ? COLORS.text : COLORS.dim }));
    c.add(txt(scene, 106, 62, t(`loc.${loc.key}.d`), 15, { origin: [0, 0.5], color: COLORS.dim, bold: false, wrap: W - 330 }));
    c.add(txt(scene, 106, 90, t('loc.mult', { m: loc.incomeMult }), 16, { origin: [0, 0.5], color: COLORS.money }));
    if (cur) c.add(txt(scene, W - 100, 55, t('loc.here'), 20, { color: COLORS.gold }));
    else if (!unlocked) c.add(txt(scene, W - 100, 55, t('common.levelReq', { n: loc.unlockLevel }), 18, { color: COLORS.red }));
    else if (loc.id === logic.unlockedLocation && logic.canRelocate) {
      c.add(new PixelButton(scene, W - 100, 55, 180, 76, {
        color: 'green', label: t('loc.move'), size: 22, onClick: async () => {
          m.close();
          await app.ads.interstitial(); // natural pause between locations
          logic.relocate();
          app.audio.play('levelup');
        },
      }));
    } else c.add(txt(scene, W - 100, 55, t('loc.passed'), 18, { color: COLORS.dim }));
    list.content.add(c);
    y += 118;
  }
  // prestige
  y += 10;
  const pc = scene.add.container(0, y);
  pc.add(rowBg(scene, 0, 0, W, 210, 'panel_gold'));
  pc.add(iconImg(scene, 56, 60, 'ic_prestige', 5));
  pc.add(txt(scene, 110, 30, t('prestige.title'), 24, { origin: [0, 0.5], color: COLORS.gold }));
  const pts = logic.state.prestige.points;
  pc.add(txt(scene, 110, 66, t('prestige.current', { p: pts, b: Math.round(pts * BALANCE.prestigeBonusPerPoint * 100) }), 17, { origin: [0, 0.5], wrap: W - 140 }));
  pc.add(txt(scene, 20, 120, t('prestige.desc', { l: BALANCE.prestigeUnlockLevel }), 15, { origin: [0, 0.5], color: COLORS.dim, bold: false, wrap: W - 40 }));
  const gain = logic.prestigeGain;
  const pb = new PixelButton(scene, W / 2, 172, W - 60, 60, {
    color: 'purple', icon: 'ic_prestige', size: 20, iconScale: 3,
    label: logic.canPrestige ? t('prestige.do', { p: gain }) : logic.state.level < BALANCE.prestigeUnlockLevel ? t('common.levelReq', { n: BALANCE.prestigeUnlockLevel }) : t('prestige.notEnough'),
    onClick: () => scene.openModal(() => confirmModal(scene, t('prestige.confirm', { p: gain }), async () => {
      if (logic.prestigeReset().ok) {
        app.audio.play('levelup');
        await app.ads.interstitial();
      }
    })),
  });
  pb.setEnabled(logic.canPrestige);
  pc.add(pb);
  list.content.add(pc);
  y += 230;
  list.setContentHeight(y);
  scene.time.delayedCall(170, () => list.syncMask());
  list.syncMask();
  return m;
}

export function confirmModal(scene: Scene, text: string, onYes: () => void): Modal {
  const m = new Modal(scene, t('common.confirm'), 600, 400);
  m.inner.add(txt(scene, 300, 110, text, 22, { wrap: 540 }));
  m.inner.add(new PixelButton(scene, 160, 250, 220, 72, { color: 'red', label: t('common.no'), size: 24, onClick: () => m.close() }));
  m.inner.add(new PixelButton(scene, 440, 250, 220, 72, { color: 'green', label: t('common.yes'), size: 24, onClick: () => { m.close(); onYes(); } }));
  return m;
}

// ------------------------------------------------------------------ collection / skins
export function collectionModal(scene: Scene): Modal {
  const m = new Modal(scene, t('col.title'));
  const W = m.w - 32;
  const disc = app.logic.state.discovered;
  m.inner.add(txt(scene, m.w / 2, 24, t('col.progress', { n: disc.length, m: COIN_TIERS.length }), 20, { color: COLORS.gem }));
  COIN_TIERS.forEach((ct, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const cw = W / 3;
    const x = 16 + col * cw, y = 56 + row * 168;
    const known = disc.includes(i);
    m.inner.add(rowBg(scene, x + 4, y, cw - 8, 160));
    const img = scene.add.image(x + cw / 2, y + 52, 'main', `coin_${i}`).setScale(1.75);
    if (!known) img.setTintFill(0x1a2030);
    else scene.tweens.add({ targets: img, scaleX: 0.15, duration: 900 + i * 40, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    m.inner.add(img);
    const nm = txt(scene, x + cw / 2, y + 108, known ? t(`coin.${i}`) : '???', 18, { color: known ? COLORS.text : COLORS.dim });
    fitText(nm, cw - 20);
    m.inner.add(nm);
    m.inner.add(txt(scene, x + cw / 2, y + 136, known ? `${fmtMoney(ct.value)} ${t('hud.perHit')}` : '', 15, { color: COLORS.money }));
  });
  return m;
}

export function skinsModal(scene: Scene): Modal {
  const m = new Modal(scene, t('skins.title'));
  const W = m.w - 32;
  const logic = app.logic;
  const build = () => {
    m.inner.removeAll(true);
    SKINS.forEach((sk, i) => {
      const y = 10 + i * 136;
      const owned = logic.skinAvailable(sk.id);
      const active = logic.state.skins.active === sk.id;
      m.inner.add(rowBg(scene, 16, y, W, 128, active ? 'panel_gold' : 'panel_dark'));
      const sw = scene.add.image(76, y + 64, 'main', 'plat_3').setScale(1.8).setTint(sk.frame);
      m.inner.add(sw);
      m.inner.add(scene.add.rectangle(76, y + 30, 90, 10, sk.accent));
      m.inner.add(txt(scene, 140, y + 40, t(`skin.${sk.id}`), 22, { origin: [0, 0.5] }));
      let how = '';
      const u = sk.unlock;
      if (u.type === 'achievement') how = t('skins.byAch', { a: t(`ach.${u.id}`) });
      else if (u.type === 'gems') how = t('skins.byGems', { n: u.cost });
      else if (u.type === 'level') how = t('common.levelReq', { n: u.level });
      else if (u.type === 'purchase') how = t('skins.byPurchase');
      else how = t('skins.default');
      const hw = txt(scene, 140, y + 80, how, 15, { origin: [0, 0.5], color: COLORS.dim, bold: false });
      fitText(hw, W - 350);
      m.inner.add(hw);
      let btn: PixelButton;
      if (active) btn = new PixelButton(scene, W - 90, y + 64, 170, 70, { color: 'grey', label: t('skins.active'), size: 18 });
      else if (owned) btn = new PixelButton(scene, W - 90, y + 64, 170, 70, { color: 'green', label: t('skins.use'), size: 20, onClick: () => { logic.setSkin(sk.id); build(); } });
      else if (u.type === 'gems') btn = new PixelButton(scene, W - 90, y + 64, 170, 70, {
        color: 'purple', icon: 'ic_gem', label: String(u.cost), size: 20, iconScale: 2.5, onClick: () => {
          const r = logic.buySkin(sk.id);
          if (r.ok) { logic.setSkin(sk.id); app.audio.play('reward'); build(); } else scene.toast(t(`fail.${r.reason}`));
        },
      });
      else if (u.type === 'purchase' && app.iap.available && app.iap.item(u.product)) btn = new PixelButton(scene, W - 90, y + 64, 170, 70, {
        color: 'yellow', label: app.iap.item(u.product)!.price, size: 18, onClick: async () => {
          if (await app.iap.buy(u.product)) { logic.setSkin(sk.id); build(); }
        },
      });
      else btn = new PixelButton(scene, W - 90, y + 64, 170, 70, { color: 'grey', icon: 'ic_lock', iconScale: 3 }).setEnabled(false);
      m.inner.add(btn);
    });
  };
  build();
  return m;
}

// ------------------------------------------------------------------ tasks (daily, quests, achievements)
export function tasksModal(scene: Scene, tab = -1): Modal {
  const logic = app.logic;
  logic.refreshDay();
  if (tab < 0) tab = logic.dailyAvailable ? 0 : logic.state.quests.list.some((q) => !q.claimed && q.progress >= q.goal) ? 1 : ACHIEVEMENTS.some((a) => logic.state.achievements[a.id]?.done && !logic.state.achievements[a.id]?.claimed) ? 2 : 1;
  const m = new Modal(scene, t('nav.tasks'));
  tabs(scene, m, [t('tasks.daily'), t('tasks.quests'), t('tasks.ach')], tab, (i) => scene.openModal(() => tasksModal(scene, i)));
  const W = m.w - 32;
  if (tab === 0) buildDaily(scene, m, 80);
  else if (tab === 1) {
    if (logic.state.level < 3) {
      m.inner.add(txt(scene, m.w / 2, 200, t('common.levelReq', { n: 3 }), 24, { color: COLORS.dim }));
      return m;
    }
    m.inner.add(txt(scene, m.w / 2, 90, t('tasks.resets'), 16, { color: COLORS.dim, bold: false }));
    logic.state.quests.list.forEach((q, i) => {
      const def = QUEST_POOL.find((d) => d.id === q.id)!;
      const y = 120 + i * 150;
      m.inner.add(rowBg(scene, 16, y, W, 140));
      m.inner.add(iconImg(scene, 66, y + 70, 'ic_list', 4));
      const goalStr = def.kind === 'earn' ? fmtMoney(q.goal) : def.kind === 'tier' ? t(`coin.${Math.min(14, q.goal)}`) : fmt(q.goal);
      const title = txt(scene, 116, y + 34, t(`quest.${def.kind}`, { n: goalStr }), 20, { origin: [0, 0.5], wrap: W - 320 });
      fitText(title, W - 330);
      m.inner.add(title);
      const prog = def.kind === 'tier' ? (q.progress >= q.goal ? 1 : 0) : q.progress / q.goal;
      const bar = scene.add.rectangle(116, y + 88, (W - 340) * Math.min(1, prog), 18, 0x3ccf6e).setOrigin(0, 0.5);
      m.inner.add(scene.add.rectangle(116, y + 88, W - 340, 18, 0x0a0e1c).setOrigin(0, 0.5).setStrokeStyle(2, 0x05070e));
      m.inner.add(bar);
      const progLabel = def.kind === 'earn' ? `${fmtMoney(q.progress)}/${fmtMoney(q.goal)}` : def.kind === 'tier' ? '' : `${fmt(q.progress)}/${fmt(q.goal)}`;
      m.inner.add(txt(scene, 116, y + 116, progLabel, 15, { origin: [0, 0.5], color: COLORS.dim }));
      const done = q.progress >= q.goal;
      const b = new PixelButton(scene, W - 90, y + 70, 170, 80, {
        color: q.claimed ? 'grey' : 'green', icon: 'ic_gem', label: q.claimed ? t('common.claimed') : `+${def.gems}`, size: 20, iconScale: 2.5,
        onClick: () => {
          if (logic.claimQuest(i) > 0) { app.audio.play('reward'); scene.openModal(() => tasksModal(scene, 1)); }
        },
      });
      b.setEnabled(done && !q.claimed);
      m.inner.add(b);
    });
  } else {
    const list = new ScrollList(scene, 16, 70, W, m.h - 160);
    m.inner.add(list);
    const sorted = [...ACHIEVEMENTS].sort((a, b) => {
      const sa = logic.state.achievements[a.id], sb = logic.state.achievements[b.id];
      const ra = sa?.done && !sa.claimed ? 0 : !sa?.done ? 1 : 2;
      const rb = sb?.done && !sb.claimed ? 0 : !sb?.done ? 1 : 2;
      return ra - rb;
    });
    sorted.forEach((a, i) => {
      const y = i * 108;
      const st = logic.state.achievements[a.id];
      const c = scene.add.container(0, y);
      c.add(rowBg(scene, 0, 0, W, 100, st?.done && !st.claimed ? 'panel_gold' : 'panel_dark'));
      c.add(iconImg(scene, 46, 50, st?.done ? 'ic_trophy' : 'ic_lock', 4));
      const nm = txt(scene, 90, 30, t(`ach.${a.id}`), 19, { origin: [0, 0.5] });
      fitText(nm, W - 330);
      c.add(nm);
      const cur = Math.min(a.goal, logic.achMetric(a.kind));
      const fmtV = (v: number) => (a.kind === 'earned' ? fmtMoney(v) : fmt(v));
      c.add(txt(scene, 90, 66, `${fmtV(cur)} / ${fmtV(a.goal)}`, 15, { origin: [0, 0.5], color: COLORS.dim }));
      if (st?.done && !st.claimed) {
        c.add(new PixelButton(scene, W - 230, 50, 120, 70, {
          color: 'green', icon: 'ic_gem', label: `+${a.gems}`, size: 18, iconScale: 2, onClick: () => {
            logic.claimAchievement(a.id);
            app.audio.play('reward');
            scene.openModal(() => tasksModal(scene, 2));
          },
        }));
        c.add(new PixelButton(scene, W - 80, 50, 140, 70, {
          color: 'blue', icon: 'ic_tv', label: `+${a.gems * 2}`, size: 18, iconScale: 2, onClick: () => void watchAd(scene, 'achievement_x2', () => {
            logic.claimAchievement(a.id, 2);
            scene.openModal(() => tasksModal(scene, 2));
          }),
        }));
      } else c.add(txt(scene, W - 90, 50, st?.claimed ? t('common.claimed') : `+${a.gems}`, 18, { color: st?.claimed ? COLORS.dim : COLORS.gem }));
      list.content.add(c);
    });
    list.setContentHeight(sorted.length * 108);
    scene.time.delayedCall(170, () => list.syncMask());
    list.syncMask();
  }
  return m;
}

function buildDaily(scene: Scene, m: Modal, top: number): void {
  const logic = app.logic;
  const W = m.w - 32;
  const idx = logic.dailyIndex;
  const avail = logic.dailyAvailable;
  m.inner.add(txt(scene, m.w / 2, top + 20, t('daily.streak', { n: logic.state.daily.streak }), 20, { color: COLORS.gem }));
  DAILY_REWARDS.forEach((r, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const cw = W / 4;
    const x = 16 + col * cw + (row === 1 ? cw / 2 : 0), y = top + 50 + row * 200;
    const done = i < idx || (i === idx && !avail && logic.state.daily.claimedToday);
    const today = i === idx && avail;
    m.inner.add(rowBg(scene, x + 4, y, cw - 8, 190, today ? 'panel_gold' : 'panel_dark'));
    m.inner.add(txt(scene, x + cw / 2, y + 24, t('daily.day', { n: r.day }), 18, { color: today ? COLORS.gold : COLORS.text }));
    m.inner.add(iconImg(scene, x + cw / 2, y + 76, r.day === 7 ? 'ic_gift' : 'ic_gem', 4.5));
    m.inner.add(txt(scene, x + cw / 2, y + 124, `+${r.gems}`, 20, { color: COLORS.gem }));
    if (r.boost) m.inner.add(txt(scene, x + cw / 2, y + 152, t(`boost.${r.boost}`), 14, { color: COLORS.gold }));
    if (done) m.inner.add(iconImg(scene, x + cw - 24, y + 24, 'ic_check', 3));
  });
  const by = top + 520;
  if (avail) {
    m.inner.add(new PixelButton(scene, m.w / 2 - 150, by, 260, 84, {
      color: 'green', icon: 'ic_gift', label: t('daily.claim'), size: 22, iconScale: 3, onClick: () => {
        const r = logic.claimDaily(1);
        if (r) { app.audio.play('reward'); scene.toast(t('daily.got', { g: r.gems, m: fmtMoney(r.money) }), 'ic_gem'); m.close(); }
      },
    }));
    m.inner.add(new PixelButton(scene, m.w / 2 + 150, by, 260, 84, {
      color: 'blue', icon: 'ic_tv', label: t('daily.claimX2'), size: 22, iconScale: 3, onClick: () => void watchAd(scene, 'daily_x2', () => {
        const r = logic.claimDaily(2);
        if (r) { scene.toast(t('daily.got', { g: r.gems, m: fmtMoney(r.money) }), 'ic_gem'); m.close(); }
      }),
    }));
  } else m.inner.add(txt(scene, m.w / 2, by, t('daily.comeBack'), 22, { color: COLORS.dim }));
  m.inner.add(txt(scene, m.w / 2, by + 80, t('daily.note'), 15, { color: COLORS.dim, bold: false, wrap: W - 40 }));
}

export function dailyModal(scene: Scene): Modal {
  const m = new Modal(scene, t('daily.title'), 660, 820);
  buildDaily(scene, m, 0);
  return m;
}

// ------------------------------------------------------------------ settings
export function settingsModal(scene: Scene): Modal {
  const m = new Modal(scene, t('settings.title'));
  const s = app.logic.state.settings;
  const W = m.w;
  let y = 40;
  const toggle = (label: string, icon: string, get: () => boolean, set: (v: boolean) => void) => {
    m.inner.add(rowBg(scene, 16, y - 34, W - 32, 72));
    m.inner.add(iconImg(scene, 56, y + 2, icon, 3.5));
    m.inner.add(txt(scene, 96, y + 2, label, 22, { origin: [0, 0.5] }));
    const b = new PixelButton(scene, W - 110, y + 2, 160, 56, { color: get() ? 'green' : 'red', label: get() ? t('common.on') : t('common.off'), size: 20 });
    b.onClick = () => {
      set(!get());
      b.setColor(get() ? 'green' : 'red').setLabel(get() ? t('common.on') : t('common.off'));
      app.audio.sfxOn = s.sfx;
      app.audio.musicOn = s.music;
      app.audio.applyVolumes();
      app.logic.changed(true);
    };
    m.inner.add(b);
    y += 84;
  };
  toggle(t('settings.music'), 'ic_music', () => s.music, (v) => (s.music = v));
  toggle(t('settings.sfx'), 'ic_sound', () => s.sfx, (v) => (s.sfx = v));
  // volume steps
  const vol = (label: string, get: () => number, set: (v: number) => void) => {
    m.inner.add(rowBg(scene, 16, y - 34, W - 32, 72));
    m.inner.add(txt(scene, 40, y + 2, label, 20, { origin: [0, 0.5] }));
    const val = txt(scene, W - 190, y + 2, '', 22, { color: COLORS.gold });
    const upd = () => val.setText(`${Math.round(get() * 100)}%`);
    upd();
    m.inner.add(val);
    m.inner.add(new PixelButton(scene, W - 270, y + 2, 60, 52, { color: 'steel', label: '-', size: 26, onClick: () => { set(Math.max(0, Math.round((get() - 0.1) * 10) / 10)); upd(); app.audio.sfxVol = s.sfxVol; app.audio.musicVol = s.musicVol; app.audio.applyVolumes(); } }));
    m.inner.add(new PixelButton(scene, W - 110, y + 2, 60, 52, { color: 'steel', label: '+', size: 26, onClick: () => { set(Math.min(1, Math.round((get() + 0.1) * 10) / 10)); upd(); app.audio.sfxVol = s.sfxVol; app.audio.musicVol = s.musicVol; app.audio.applyVolumes(); } }));
    y += 84;
  };
  vol(t('settings.musicVol'), () => s.musicVol, (v) => (s.musicVol = v));
  vol(t('settings.sfxVol'), () => s.sfxVol, (v) => (s.sfxVol = v));
  // language
  m.inner.add(rowBg(scene, 16, y - 34, W - 32, 72));
  m.inner.add(txt(scene, 40, y + 2, t('settings.lang'), 20, { origin: [0, 0.5] }));
  (['ru', 'en'] as const).forEach((l, i) => {
    m.inner.add(new PixelButton(scene, W - 270 + i * 160, y + 2, 140, 56, { color: getLang() === l ? 'yellow' : 'steel', label: l === 'ru' ? 'Русский' : 'English', size: 18, onClick: () => { m.close(); app.setLanguage(l); } }));
  });
  y += 84;
  // quality
  m.inner.add(rowBg(scene, 16, y - 34, W - 32, 72));
  m.inner.add(txt(scene, 40, y + 2, t('settings.quality'), 20, { origin: [0, 0.5] }));
  (['auto', 'high', 'low'] as const).forEach((q, i) => {
    const b = new PixelButton(scene, W - 330 + i * 110, y + 2, 100, 56, { color: s.quality === q ? 'yellow' : 'steel', label: t(`settings.q.${q}`), size: 16, onClick: () => { s.quality = q; app.bus.emit('quality'); app.logic.changed(true); m.close(); scene.openModal(() => settingsModal(scene)); } });
    m.inner.add(b);
  });
  y += 100;
  const links: [string, string, () => void][] = [
    ['ic_info', t('howto.title'), () => scene.openModal(() => howToModal(scene))],
    ['ic_book', t('col.title'), () => scene.openModal(() => collectionModal(scene))],
    ['ic_leader', t('lb.title'), () => scene.openModal(() => leaderboardModal(scene))],
  ];
  links.forEach(([ic, label, fn]) => {
    m.inner.add(new PixelButton(scene, W / 2, y, W - 80, 66, { color: 'purple', icon: ic, label, size: 20, iconScale: 3, onClick: fn }));
    y += 78;
  });
  const sdkName = app.sdk.name === 'yandex' ? 'Yandex Games' : app.sdk.name === 'mock' ? 'Mock SDK (dev)' : t('settings.offline');
  m.inner.add(txt(scene, W / 2, m.h - 110, `v1.0.0 · ${sdkName}`, 14, { color: COLORS.dim, bold: false }));
  return m;
}

export function howToModal(scene: Scene): Modal {
  const m = new Modal(scene, t('howto.title'));
  const list = new ScrollList(scene, 16, 10, m.w - 32, m.h - 100);
  m.inner.add(list);
  const tx = txt(scene, 10, 0, t('howto.text'), 19, { origin: [0, 0], wrap: m.w - 60, bold: false, align: 'left' });
  tx.setLineSpacing(6);
  list.content.add(tx);
  list.setContentHeight(tx.height + 40);
  scene.time.delayedCall(170, () => list.syncMask());
  list.syncMask();
  return m;
}

// ------------------------------------------------------------------ leaderboard
export function leaderboardModal(scene: Scene): Modal {
  const m = new Modal(scene, t('lb.title'));
  const W = m.w - 32;
  const score = Math.floor(Math.log10(1 + app.logic.state.lifetimeEarned) * 100 + app.logic.state.prestige.points * 10);
  m.inner.add(txt(scene, m.w / 2, 30, t('lb.score', { s: score }), 22, { color: COLORS.gold }));
  m.inner.add(txt(scene, m.w / 2, 62, t('lb.hint'), 15, { color: COLORS.dim, bold: false, wrap: W - 20 }));
  const status = txt(scene, m.w / 2, 300, t('common.loading'), 20, { color: COLORS.dim });
  m.inner.add(status);
  void (async () => {
    try {
      await app.sdk.setScore('factoryRating', score);
      const entries = await app.sdk.getEntries('factoryRating');
      if (!m.active) return;
      if (!entries.length) {
        status.setText(app.sdk.leaderboardAvailable() ? t('lb.empty') : t('lb.unavailable'));
        return;
      }
      status.destroy();
      entries.slice(0, 11).forEach((e, i) => {
        const y = 100 + i * 70;
        m.inner.add(rowBg(scene, 16, y, W, 62, e.me ? 'panel_gold' : 'panel_dark'));
        m.inner.add(txt(scene, 60, y + 31, `#${e.rank}`, 20, { color: COLORS.gold }));
        const nm = txt(scene, 110, y + 31, e.name, 20, { origin: [0, 0.5] });
        fitText(nm, W - 260);
        m.inner.add(nm);
        m.inner.add(txt(scene, W - 20, y + 31, fmt(e.score), 20, { origin: [1, 0.5], color: COLORS.money }));
      });
    } catch {
      if (m.active) status.setText(t('lb.unavailable'));
    }
  })();
  return m;
}

// ------------------------------------------------------------------ popups
export function levelUpModal(scene: Scene, e: { level: number; money: number; gems: number; unlocks: string[]; location: boolean }): Modal {
  const m = new Modal(scene, t('lvl.title', { n: e.level }), 620, 680);
  const W = m.w;
  m.inner.add(iconImg(scene, W / 2, 90, 'ic_star', 8));
  m.inner.add(txt(scene, W / 2, 180, t('lvl.reward'), 22, { color: COLORS.dim }));
  m.inner.add(txt(scene, W / 2, 222, `+${fmtMoney(e.money)}   +${e.gems}`, 32, { color: COLORS.money }));
  m.inner.add(iconImg(scene, W / 2 + 140, 222, 'ic_gem', 3));
  let y = 280;
  const unl = LEVELS[e.level - 2]?.unlocks ?? [];
  for (const u of unl.length ? unl : e.unlocks) {
    m.inner.add(txt(scene, W / 2, y, '★ ' + t(u), 19, { color: COLORS.gold, wrap: W - 60 }));
    y += 34;
  }
  if (e.location) {
    m.inner.add(txt(scene, W / 2, y + 10, t('lvl.newLocation'), 20, { color: COLORS.gem, wrap: W - 60 }));
  }
  if (e.level >= MAX_LEVEL) m.inner.add(txt(scene, W / 2, y + 50, t('lvl.max'), 18, { color: COLORS.gold, wrap: W - 60 }));
  m.inner.add(new PixelButton(scene, W / 2 - 140, 520, 240, 80, { color: 'green', label: t('common.great'), size: 24, onClick: () => m.close() }));
  m.inner.add(new PixelButton(scene, W / 2 + 140, 520, 240, 80, {
    color: 'blue', icon: 'ic_tv', label: t('lvl.x2'), size: 20, iconScale: 2.5, onClick: () => void watchAd(scene, 'level_x2', () => {
      app.logic.grantMoney(e.money);
      scene.toast(`+${fmtMoney(e.money)}`, 'ic_cash');
      m.close();
    }),
  }));
  if (e.location) {
    m.inner.add(new PixelButton(scene, W / 2, 440, 400, 64, { color: 'yellow', icon: 'ic_map', label: t('loc.go'), size: 20, iconScale: 3, onClick: () => scene.openModal(() => locationsModal(scene)) }));
  }
  return m;
}

export function offlineModal(scene: Scene, r: { amount: number; elapsedMs: number }): Modal {
  const m = new Modal(scene, t('offline.title'), 620, 560);
  const W = m.w;
  m.inner.add(iconImg(scene, W / 2, 80, 'ic_clock', 7));
  m.inner.add(txt(scene, W / 2, 160, t('offline.away', { t: fmtTime(r.elapsedMs) }), 20, { color: COLORS.dim }));
  m.inner.add(txt(scene, W / 2, 210, `+${fmtMoney(r.amount)}`, 40, { color: COLORS.money }));
  m.inner.add(txt(scene, W / 2, 260, t('offline.note', { e: Math.round(fx.offlineEfficiency(app.logic.state) * 100) }), 15, { color: COLORS.dim, bold: false, wrap: W - 60 }));
  m.inner.add(new PixelButton(scene, W / 2 - 140, 400, 240, 84, { color: 'green', label: t('common.collect'), size: 24, onClick: () => { app.audio.play('cash'); m.close(); } }));
  m.inner.add(new PixelButton(scene, W / 2 + 140, 400, 240, 84, {
    color: 'blue', icon: 'ic_tv', label: t('offline.x2'), size: 20, iconScale: 2.5, onClick: () => void watchAd(scene, 'offline_x2', () => {
      app.logic.grantMoney(r.amount);
      scene.toast(`+${fmtMoney(r.amount)}`, 'ic_cash');
      m.close();
    }),
  }));
  return m;
}
