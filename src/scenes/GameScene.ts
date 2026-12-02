import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { COIN_TIERS } from '../config/coins';
import { FIELD, GAME_W, PX, SLOTS } from '../config/layout';
import { LOCATIONS } from '../config/locations';
import { CAT, PHYS } from '../config/physics';
import { PLATFORM_ANGLES, PLATFORM_THICKNESS, PLATFORM_TYPES } from '../config/platforms';
import { SKINS } from '../config/retention';
import { app } from '../core/App';
import type { HitResult } from '../core/GameLogic';
import type { CoinData, PlatformData } from '../core/state';
import { bounceBonus, generatorInterval } from '../economy/effects';
import { fmtMoney } from '../economy/format';
import { t } from '../localization/i18n';
import { FONT } from '../ui/kit';
import { ensureLocation } from './BootScene';

type MImage = Phaser.Physics.Matter.Image;

interface CoinView {
  id: number;
  tier: number;
  img: MImage;
  active: boolean;
  idleMs: number;
  merging: boolean;
  virtual: boolean;
  /** Remaining life for virtual (event) coins. */
  life: number;
  lastX: number;
  lastY: number;
  stuckWindows: number;
  trailTick: number;
}

interface PlatView {
  data: PlatformData;
  img: Phaser.GameObjects.Image;
  body: MatterJS.BodyType;
  glow?: Phaser.GameObjects.Image;
  label?: Phaser.GameObjects.Text;
}

const DEPTH = { bg: 0, glass: 1, glow: 2, slot: 3, plat: 4, coin: 5, fx: 6, wall: 7, gen: 8, popup: 9, ghost: 10 };

/**
 * The physical money machine: Matter.js world stepped with a fixed timestep,
 * coins, platforms, generator, effects and edit mode.
 */
export class GameScene extends Phaser.Scene {
  private coins = new Map<number, CoinView>();
  private bodyToCoin = new Map<number, CoinView>();
  private plats = new Map<number, PlatView>();
  private bodyToPlat = new Map<number, PlatView>();
  private queue: number[] = [];
  private pool: MImage[] = [];
  private acc = 0;
  private genTimer = 0;
  private gameTime = 0;
  private hitCooldown = new Map<string, number>();
  private pendingFx: (() => void)[] = [];
  private mergeSpots = new Map<number, { x: number; y: number }>();
  private virtualId = -1;
  /** Diagnostics for tests / calibration. */
  dbg = { collected: 0, stuck: 0, escaped: 0, nudges: 0, spawned: 0 };
  stuckLog: [number, number][] = [];

  // scenery
  private scenery: Phaser.GameObjects.GameObject[] = [];
  private staticBodies: MatterJS.BodyType[] = [];
  private gen!: Phaser.GameObjects.Image;
  private genGears: Phaser.GameObjects.Image[] = [];
  private genLights: Phaser.GameObjects.Rectangle[] = [];
  private queueText!: Phaser.GameObjects.Text;
  private conveyor!: Phaser.GameObjects.TileSprite;
  private walls: Phaser.GameObjects.TileSprite[] = [];
  private eventOverlay!: Phaser.GameObjects.Rectangle;

  // fx
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private bills!: Phaser.GameObjects.Particles.ParticleEmitter;
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private confetti!: Phaser.GameObjects.Particles.ParticleEmitter;
  private stars!: Phaser.GameObjects.Particles.ParticleEmitter;
  private popups: Phaser.GameObjects.Text[] = [];
  private popupBudget = 0;
  private tubeCoins: Phaser.GameObjects.Image[] = [];
  quality: 'high' | 'low' = 'high';
  private fpsLow = 0;

  // edit mode
  editMode = false;
  private selected: PlatView | null = null;
  private dragging = false;
  private ghost!: Phaser.GameObjects.Image;
  private slotMarkers: Phaser.GameObjects.Image[] = [];
  private ghostSlot = -1;

  constructor() {
    super('Game');
  }

  create(): void {
    const logic = app.logic;
    this.matter.world.engine.positionIterations = 8;
    this.matter.world.engine.velocityIterations = 6;
    this.quality = logic.state.settings.quality === 'low' ? 'low' : 'high';

    this.buildFx();
    this.buildScenery();
    this.rebuildAll();

    this.matter.world.on('collisionstart', (ev: Phaser.Physics.Matter.Events.CollisionStartEvent) => this.onCollisions(ev));

    // logic events -> view
    const offs = [
      logic.on('coinAdded', (c: CoinData) => this.onCoinAdded(c)),
      logic.on('merged', (e: { a: number; b: number; coin: CoinData; bonus: number; deltaValue: number }) => this.onMerged(e)),
      logic.on('platformAdded', (p: PlatformData) => this.addPlatformView(p, true)),
      logic.on('platformChanged', (p: PlatformData) => this.refreshPlatform(p)),
      logic.on('autoMerge', (pair: [CoinData, CoinData]) => this.startMerge(pair[0].id, pair[1].id)),
      logic.on('levelUp', () => this.celebrate()),
      logic.on('relocated', (loc: number) => void this.changeLocation(loc)),
      logic.on('reset', () => this.rebuildAll()),
      logic.on('skin', () => this.applySkin()),
      logic.on('eventStart', (k: string) => this.onEventStart(k)),
      logic.on('eventEnd', () => this.eventOverlay.setVisible(false)),
      logic.on('boost', () => this.cameras.main.flash(150, 255, 220, 120)),
      app.bus.on('edit', (on: boolean) => this.setEditMode(on)),
      app.bus.on('edit:rotate', (dir: number) => this.rotateSelected(dir)),
      app.bus.on('edit:upgrade', () => this.upgradeSelected()),
      app.bus.on('mergeAll', () => this.mergeAll()),
      app.bus.on('quality', () => (this.quality = app.logic.state.settings.quality === 'low' ? 'low' : 'high')),
    ];
    this.events.once('shutdown', () => offs.forEach((f) => f()));

    app.pause.on('pause', () => {
      this.tweens.pauseAll();
      this.time.paused = true;
    });
    app.pause.on('resume', () => {
      this.tweens.resumeAll();
      this.time.paused = false;
    });

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onPointerUp(p));
    if (import.meta.env.MODE !== 'yandex') (window as any).__scene = this;
  }

  // ===================================================================== scenery
  private buildScenery(): void {
    for (const o of this.scenery) o.destroy();
    this.scenery = [];
    for (const b of this.staticBodies) this.matter.world.remove(b);
    this.staticBodies = [];
    this.genGears = [];
    this.genLights = [];
    this.walls = [];

    const loc = LOCATIONS[app.logic.state.location];
    const key = `loc${loc.id}`;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.scenery.push(o);
      return o;
    };

    add(this.add.image(0, 0, key, 'bg').setOrigin(0).setScale(PX).setDepth(DEPTH.bg));
    // field glass
    add(this.add.rectangle(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top, loc.fieldTint, 0.62).setOrigin(0).setDepth(DEPTH.glass));
    // light shafts
    const shaft = add(this.add.image(GAME_W / 2, FIELD.top + 380, 'main', 'fx_glow').setScale(16, 26).setAlpha(0.06).setTint(loc.light).setDepth(DEPTH.glass));
    shaft.setBlendMode(Phaser.BlendModes.ADD);

    // walls (tile sprites) + bodies
    const wallH = FIELD.bottom - FIELD.top;
    for (const x of [FIELD.left - 12, FIELD.right + 12]) {
      const w = add(this.add.tileSprite(x, FIELD.top + wallH / 2, 12, wallH / PX, key, 'wall').setScale(PX).setDepth(DEPTH.wall));
      this.walls.push(w);
    }
    const wallOpts = { isStatic: true, restitution: 0.4, friction: 0, frictionStatic: 0, label: 'wall', collisionFilter: { category: CAT.WALL, mask: CAT.COIN } };
    this.staticBodies.push(
      this.matter.add.rectangle(FIELD.left - 40, FIELD.top + wallH / 2, 80, wallH + 400, wallOpts),
      this.matter.add.rectangle(FIELD.right + 40, FIELD.top + wallH / 2, 80, wallH + 400, wallOpts),
      this.matter.add.rectangle(GAME_W / 2, FIELD.top - 40, GAME_W, 80, wallOpts),
    );

    // bumpers (location layout)
    for (const b of loc.bumpers) {
      if (b.kind === 'peg') {
        const r = b.r ?? 9;
        const g = add(this.add.image(b.x, b.y, 'main', 'gear_s').setScale((r * 2) / 14).setDepth(DEPTH.plat).setTint(loc.accent));
        this.tweens.add({ targets: g, angle: 360, duration: 4000, repeat: -1 });
        this.staticBodies.push(this.matter.add.circle(b.x, b.y, r, { ...wallOpts, restitution: 0.7, label: 'bumper', collisionFilter: { category: CAT.BUMPER, mask: CAT.COIN } }));
      } else {
        const len = b.len ?? 70;
        const ang = ((b.angle ?? 0) * Math.PI) / 180;
        const s = add(this.add.image(b.x, b.y, 'main', 'plat_2').setDisplaySize(len, PLATFORM_THICKNESS).setRotation(ang).setDepth(DEPTH.plat).setTint(0xb0b8c8));
        s.setData('bumper', true);
        this.staticBodies.push(this.matter.add.rectangle(b.x, b.y, len, PLATFORM_THICKNESS, { ...wallOpts, angle: ang, restitution: 0.5, label: 'bumper', collisionFilter: { category: CAT.BUMPER, mask: CAT.COIN } }));
      }
    }

    // generator
    const gy = FIELD.top + 56;
    this.gen = add(this.add.image(GAME_W / 2, gy, key, 'gen').setScale(PX).setDepth(DEPTH.gen));
    this.gen.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.tapGenerator());
    this.staticBodies.push(this.matter.add.rectangle(GAME_W / 2, gy - 4, 180, 100, { ...wallOpts, chamfer: { radius: 20 }, label: 'gen' }));
    for (const [dx, dy, f, dir] of [[-118, -10, 'gear_l', 1], [118, -10, 'gear_l', -1], [-76, 40, 'gear_m', -1], [76, 40, 'gear_m', 1]] as const) {
      const g = add(this.add.image(GAME_W / 2 + dx, gy + dy, 'main', f).setScale(PX).setDepth(DEPTH.gen - 0.5).setTint(loc.accent));
      g.setData('dir', dir);
      this.genGears.push(g);
    }
    for (let i = 0; i < 3; i++) {
      const l = add(this.add.rectangle(GAME_W / 2 - 20 + i * 20, gy + 74, 8, 8, loc.light).setDepth(DEPTH.gen));
      this.genLights.push(l);
    }
    this.queueText = add(this.add.text(GAME_W / 2, gy - 4, '', { fontFamily: FONT, fontSize: '22px', fontStyle: '700', color: '#ffe066', stroke: '#000', strokeThickness: 5 }).setOrigin(0.5).setDepth(DEPTH.gen + 0.1));

    // conveyor / collector at the bottom
    this.conveyor = add(this.add.tileSprite(GAME_W / 2, FIELD.bottom - 10, (FIELD.right - FIELD.left) / PX, 10, 'main', 'conveyor').setScale(PX).setDepth(DEPTH.wall));
    // return tube on the right wall
    add(this.add.rectangle(FIELD.right + 12, FIELD.top + wallH / 2, 10, wallH - 40, 0x9fe8ff, 0.12).setDepth(DEPTH.wall + 0.1));

    this.eventOverlay = add(this.add.rectangle(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top, 0xffcc33, 0.08).setOrigin(0).setDepth(DEPTH.glass + 0.5).setVisible(false));
    this.eventOverlay.setBlendMode(Phaser.BlendModes.ADD);

    this.applySkin();
  }

  private applySkin(): void {
    const skin = SKINS.find((s) => s.id === app.logic.state.skins.active) ?? SKINS[0];
    for (const w of this.walls) w.setTint(skin.frame);
    this.conveyor?.setTint(skin.frame);
  }

  private async changeLocation(loc: number, celebrate = true): Promise<void> {
    const cam = this.cameras.main;
    cam.fadeOut(250, 0, 0, 0);
    await Promise.all([ensureLocation(this, loc), new Promise((r) => this.time.delayedCall(260, r))]);
    this.buildScenery();
    this.rebuildPlatforms();
    cam.fadeIn(400, 0, 0, 0);
    if (celebrate) this.celebrate();
  }

  // ===================================================================== fx
  private buildFx(): void {
    this.sparks = this.add.particles(0, 0, 'main', {
      frame: 'fx_spark', lifespan: 380, speed: { min: 80, max: 260 }, scale: { start: 2, end: 0 }, gravityY: 700,
      blendMode: 'ADD', emitting: false,
    }).setDepth(DEPTH.fx);
    this.bills = this.add.particles(0, 0, 'main', {
      frame: ['fx_bill', 'fx_cashstack'], lifespan: 900, speed: { min: 120, max: 320 }, angle: { min: 220, max: 320 },
      rotate: { min: -180, max: 180 }, scale: 2, alpha: { start: 1, end: 0 }, gravityY: 600, emitting: false,
    }).setDepth(DEPTH.fx);
    this.trail = this.add.particles(0, 0, 'main', {
      frame: 'fx_px', lifespan: 320, scale: { start: 3, end: 0 }, alpha: { start: 0.8, end: 0 }, blendMode: 'ADD', emitting: false,
    }).setDepth(DEPTH.coin - 0.5);
    this.confetti = this.add.particles(0, 0, 'main', {
      frame: 'fx_confetti', lifespan: 3200, speedY: { min: 80, max: 220 }, speedX: { min: -60, max: 60 },
      rotate: { min: 0, max: 360 }, scale: 2.5, gravityY: 160,
      tint: [0xffcc33, 0x3ccf6e, 0x33b6ff, 0xff3dd8, 0xffffff, 0xe8333f], emitting: false,
    }).setDepth(DEPTH.popup);
    this.stars = this.add.particles(0, 0, 'main', {
      frame: 'fx_star', lifespan: 700, speed: { min: 60, max: 220 }, scale: { start: 2.5, end: 0 }, blendMode: 'ADD', emitting: false,
    }).setDepth(DEPTH.fx);
    for (let i = 0; i < 28; i++) {
      const tx = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '22px', fontStyle: '700', color: '#7dff9a', stroke: '#06210f', strokeThickness: 5, resolution: 2 })
        .setOrigin(0.5).setDepth(DEPTH.popup).setVisible(false);
      this.popups.push(tx);
    }
    for (let i = 0; i < 10; i++) this.tubeCoins.push(this.add.image(0, 0, 'main', 'coin_0_s').setScale(PX).setDepth(DEPTH.wall + 0.2).setVisible(false));
  }

  private fxScale(): number {
    return this.quality === 'low' ? 0.4 : 1;
  }

  popup(x: number, y: number, text: string, color = '#7dff9a', size = 22): void {
    if (this.popupBudget <= 0) return;
    this.popupBudget--;
    const tx = this.popups.find((p) => !p.visible);
    if (!tx) return;
    tx.setText(text).setPosition(x, y).setVisible(true).setAlpha(1).setScale(0.6).setColor(color).setFontSize(size);
    this.tweens.add({ targets: tx, scale: 1, duration: 120, ease: 'Back.out' });
    this.tweens.add({ targets: tx, y: y - 70, alpha: 0, delay: 250, duration: 650, ease: 'Quad.in', onComplete: () => tx.setVisible(false) });
  }

  private celebrate(): void {
    const n = Math.round(70 * this.fxScale());
    for (let i = 0; i < n; i++) this.confetti.emitParticleAt(FIELD.left + Math.random() * (FIELD.right - FIELD.left), FIELD.top - 20 - Math.random() * 60, 1);
    this.cameras.main.shake(260, 0.006);
  }

  private onEventStart(kind: string): void {
    this.eventOverlay.setVisible(true).setFillStyle(kind === 'goldrush' ? 0xffcc33 : kind === 'overload' ? 0x2ee8ff : 0xff6a2e, 0.08);
    this.cameras.main.shake(300, 0.004);
    if (kind === 'meteor') {
      const tier = Math.max(0, app.logic.state.stats.maxTier);
      for (let i = 0; i < 6; i++) this.time.delayedCall(i * 400, () => this.spawnVirtual(tier));
    }
  }

  // ===================================================================== coins
  private rebuildAll(): void {
    for (const c of this.coins.values()) this.releaseCoin(c);
    this.coins.clear();
    this.bodyToCoin.clear();
    this.queue = [];
    for (const c of app.logic.state.coins) {
      this.coins.set(c.id, this.makeCoinView(c));
      this.queue.push(c.id);
    }
    this.rebuildPlatforms();
    if (this.gen && this.gen.texture.key !== `loc${app.logic.state.location}`) void this.changeLocation(app.logic.state.location, false);
  }

  private makeCoinView(c: CoinData, virtual = false): CoinView {
    let img = this.pool.pop();
    if (!img) {
      img = this.matter.add.image(-100, -100, 'main', `coin_${c.tier}`, {
        shape: { type: 'circle', radius: PHYS.coinRadius },
        restitution: PHYS.coinRestitution,
        friction: PHYS.coinFriction,
        frictionStatic: PHYS.coinFrictionStatic,
        frictionAir: PHYS.coinFrictionAir,
        density: PHYS.coinDensity,
        label: 'coin',
        collisionFilter: { category: CAT.COIN, mask: CAT.COIN | CAT.WALL | CAT.PLATFORM | CAT.BUMPER, group: 0 },
      });
      img.setDepth(DEPTH.coin);
      img.setInteractive({ useHandCursor: true });
      img.on('pointerdown', () => this.onCoinTap(img!));
    }
    img.setFrame(`coin_${c.tier}`);
    img.setVisible(false);
    img.setActive(true);
    this.matter.world.remove(img.body as MatterJS.BodyType);
    const view: CoinView = { id: c.id, tier: c.tier, img, active: false, idleMs: 0, merging: false, virtual, life: 0, trailTick: 0, lastX: 0, lastY: 0, stuckWindows: 0 };
    img.setData('coinId', c.id);
    this.bodyToCoin.set((img.body as MatterJS.BodyType).id, view);
    return view;
  }

  private releaseCoin(v: CoinView): void {
    this.bodyToCoin.delete((v.img.body as MatterJS.BodyType).id);
    if (v.active) this.matter.world.remove(v.img.body as MatterJS.BodyType);
    v.active = false;
    v.img.setVisible(false).setActive(false).setAlpha(1);
    v.img.setCollidesWith(CAT.COIN | CAT.WALL | CAT.PLATFORM | CAT.BUMPER);
    v.img.setIgnoreGravity(false);
    this.tweens.killTweensOf(v.img);
    this.pool.push(v.img);
  }

  private spawn(v: CoinView, x = FIELD.spawnX, y = FIELD.spawnY, vx?: number, vy?: number): void {
    const body = v.img.body as MatterJS.BodyType;
    if (!v.active) this.matter.world.add(body);
    v.active = true;
    this.dbg.spawned++;
    v.idleMs = 0;
    v.stuckWindows = 0;
    v.lastX = x;
    v.lastY = y;
    v.img.setVisible(true).setAlpha(1);
    v.img.setPosition(x, y);
    // random direction within +-spread of straight down
    const a = ((Math.random() * 2 - 1) * PHYS.spawnSpreadDeg * Math.PI) / 180;
    const sp = PHYS.spawnSpeedMin + Math.random() * (PHYS.spawnSpeedMax - PHYS.spawnSpeedMin);
    v.img.setVelocity(vx ?? Math.sin(a) * sp, vy ?? Math.cos(a) * sp);
    v.img.setAngularVelocity((Math.random() - 0.5) * 0.3);
  }

  private collect(v: CoinView, toTube = true): void {
    if (v.virtual) {
      this.coins.delete(v.id);
      this.releaseCoin(v);
      return;
    }
    if (v.active) this.matter.world.remove(v.img.body as MatterJS.BodyType);
    v.active = false;
    v.img.setVisible(false);
    if (!this.queue.includes(v.id)) this.queue.push(v.id);
    if (toTube && this.quality === 'high') this.tubeRide(v.tier);
  }

  private tubeRide(tier: number): void {
    const img = this.tubeCoins.find((i) => !i.visible);
    if (!img) return;
    img.setFrame(`coin_${tier}_s`).setVisible(true).setPosition(FIELD.right + 12, FIELD.bottom - 20);
    this.tweens.add({ targets: img, y: FIELD.top + 60, duration: 700, ease: 'Sine.in', onComplete: () => img.setVisible(false) });
  }

  private onCoinAdded(c: CoinData): void {
    const v = this.makeCoinView(c);
    this.coins.set(c.id, v);
    // new coins drop right away
    this.spawn(v);
    this.puff(FIELD.spawnX, FIELD.spawnY, COIN_TIERS[c.tier].glow);
    app.audio.play('buy');
  }

  private spawnVirtual(tier: number): void {
    const id = this.virtualId--;
    const v = this.makeCoinView({ id, tier }, true);
    v.life = 12_000;
    this.coins.set(id, v);
    this.spawn(v, FIELD.left + 40 + Math.random() * (FIELD.right - FIELD.left - 80), FIELD.top + 140, (Math.random() - 0.5) * 4, 2);
    v.img.setTint(0xffb070);
  }

  private puff(x: number, y: number, tint: number): void {
    this.stars.setParticleTint(tint);
    this.stars.explode(Math.max(1, Math.round(6 * this.fxScale())), x, y);
  }

  private tapGenerator(): void {
    if (this.editMode) return;
    const id = this.queue.shift();
    app.audio.play('gen', { vol: 0.8 });
    this.tweens.add({ targets: this.gen, scaleY: PX * 0.94, duration: 60, yoyo: true });
    if (id !== undefined) {
      const v = this.coins.get(id);
      if (v) this.spawn(v);
    }
  }

  // ----------------------------------------------------------------- merge
  private onCoinTap(img: MImage): void {
    if (this.editMode) return;
    const id = img.getData('coinId') as number;
    const v = this.coins.get(id);
    if (!v || v.virtual || v.merging) return;
    const partner = app.logic.partnerFor(id);
    if (!partner) {
      app.audio.play('error', { vol: 0.5 });
      this.popup(img.x, img.y - 30, t('toast.noPair'), '#ffb0b0', 18);
      return;
    }
    this.startMerge(id, partner.id);
  }

  private mergeAll(): void {
    const logic = app.logic;
    const pairs: [number, number][] = [];
    const used = new Set<number>();
    const byTier = new Map<number, number[]>();
    for (const c of logic.state.coins) {
      if (logic.busy.has(c.id) || c.tier >= COIN_TIERS.length - 1) continue;
      const arr = byTier.get(c.tier) ?? [];
      arr.push(c.id);
      byTier.set(c.tier, arr);
    }
    byTier.forEach((arr) => {
      for (let i = 0; i + 1 < arr.length; i += 2) {
        pairs.push([arr[i], arr[i + 1]]);
        used.add(arr[i]);
        used.add(arr[i + 1]);
      }
    });
    pairs.forEach(([a, b], i) => this.time.delayedCall(i * 60, () => this.startMerge(a, b)));
  }

  /** Attraction animation, then the logic merge. */
  startMerge(aId: number, bId: number): void {
    const logic = app.logic;
    if (logic.busy.has(aId) || logic.busy.has(bId)) return;
    const a = this.coins.get(aId);
    const b = this.coins.get(bId);
    if (!a || !b) {
      logic.merge(aId, bId);
      return;
    }
    logic.busy.add(aId);
    logic.busy.add(bId);
    // queued coins appear at the nozzle first
    for (const v of [a, b]) {
      if (!v.active) {
        this.queue = this.queue.filter((q) => q !== v.id);
        this.spawn(v, FIELD.spawnX + (v === a ? -30 : 30), FIELD.spawnY + 20, 0, 0);
      }
      v.merging = true;
      v.img.setCollidesWith(0);
      v.img.setIgnoreGravity(true);
      v.img.setVelocity(0, 0);
    }
    const mx = (a.img.x + b.img.x) / 2;
    const my = Math.min(FIELD.collectY - 60, Math.max(FIELD.spawnY, (a.img.y + b.img.y) / 2));
    this.mergeSpots.set(aId, { x: mx, y: my });
    app.audio.play('merge', { vol: 0.6 });
    const dur = 320;
    this.tweens.add({ targets: [a.img, b.img], x: mx, y: my, duration: dur, ease: 'Back.in', onUpdate: () => {
      a.img.setVelocity(0, 0);
      b.img.setVelocity(0, 0);
    } });
    this.tweens.add({ targets: [a.img, b.img], angle: '+=540', duration: dur });
    this.time.delayedCall(dur + 10, () => {
      if (!logic.merge(aId, bId)) {
        // could not merge anymore (state changed) -> restore
        logic.busy.delete(aId);
        logic.busy.delete(bId);
        for (const v of [a, b]) {
          v.merging = false;
          v.img.setCollidesWith(CAT.COIN | CAT.WALL | CAT.PLATFORM | CAT.BUMPER);
          v.img.setIgnoreGravity(false);
        }
      }
    });
  }

  private onMerged(e: { a: number; b: number; coin: CoinData; bonus: number; deltaValue: number }): void {
    const spot = this.mergeSpots.get(e.a) ?? { x: FIELD.spawnX, y: FIELD.spawnY + 20 };
    this.mergeSpots.delete(e.a);
    for (const id of [e.a, e.b]) {
      const v = this.coins.get(id);
      if (v) {
        this.coins.delete(id);
        this.queue = this.queue.filter((q) => q !== id);
        this.releaseCoin(v);
      }
    }
    const nv = this.makeCoinView(e.coin);
    this.coins.set(e.coin.id, nv);
    this.spawn(nv, spot.x, spot.y, (Math.random() - 0.5) * 2, -3);
    const tier = COIN_TIERS[e.coin.tier];
    // flash + particles
    const flash = this.add.image(spot.x, spot.y, 'main', 'fx_glow').setScale(1).setTint(tier.glow).setDepth(DEPTH.fx).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: flash, scale: 7, alpha: 0, duration: 420, onComplete: () => flash.destroy() });
    const ring = this.add.image(spot.x, spot.y, 'main', 'fx_ring').setScale(1).setTint(tier.color).setDepth(DEPTH.fx);
    this.tweens.add({ targets: ring, scale: 5, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
    this.sparks.setParticleTint(tier.glow);
    this.sparks.explode(Math.round(18 * this.fxScale()), spot.x, spot.y);
    this.puff(spot.x, spot.y, tier.color);
    this.popup(spot.x, spot.y - 40, `+${fmtMoney(e.deltaValue)} ${t('hud.perHit')}`, '#ffe066', 20);
    if (e.bonus > 0) this.popup(spot.x, spot.y - 70, `+${fmtMoney(e.bonus)}`, '#7dff9a', 22);
    if (e.coin.tier >= 5) this.cameras.main.shake(180, 0.003 + e.coin.tier * 0.0003);
    app.audio.play('reward', { vol: 0.4, rate: 0.9 + e.coin.tier * 0.02 });
  }

  // ===================================================================== platforms
  private rebuildPlatforms(): void {
    for (const pv of this.plats.values()) this.destroyPlatformView(pv);
    this.plats.clear();
    this.bodyToPlat.clear();
    for (const p of app.logic.state.platforms) this.addPlatformView(p, false);
  }

  private destroyPlatformView(pv: PlatView): void {
    this.bodyToPlat.delete(pv.body.id);
    this.matter.world.remove(pv.body);
    pv.img.destroy();
    pv.glow?.destroy();
    pv.label?.destroy();
  }

  private addPlatformView(p: PlatformData, animate: boolean): void {
    const type = PLATFORM_TYPES[p.type];
    const pos = SLOTS[p.slot];
    const ang = (p.angle * Math.PI) / 180;
    const img = this.add.image(pos.x, pos.y, 'main', `plat_${p.type}`).setScale(PX).setRotation(ang).setDepth(DEPTH.plat);
    // sprite has 1px padding + optional decoration below the body: align body top with sprite top
    const decoOffset = type.effect === 'spring' ? 6 : 0;
    img.setOrigin(0.5, (1 + 4) / (10 + decoOffset));
    const body = this.matter.add.rectangle(pos.x, pos.y, type.length, PLATFORM_THICKNESS, {
      isStatic: true,
      angle: ang,
      restitution: Math.min(0.98, type.restitution + bounceBonus(app.logic.state)),
      friction: 0.01,
      frictionStatic: 0,
      label: 'platform',
      collisionFilter: { category: CAT.PLATFORM, mask: CAT.COIN },
    });
    const pv: PlatView = { data: p, img, body };
    if (type.glow) {
      pv.glow = this.add.image(pos.x, pos.y, 'main', 'fx_glow').setDepth(DEPTH.glow).setTint(type.glow).setBlendMode(Phaser.BlendModes.ADD)
        .setScale(type.length / 16, 2.2).setRotation(ang).setAlpha(0.35);
      this.tweens.add({ targets: pv.glow, alpha: 0.6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    img.setInteractive({ useHandCursor: true, pixelPerfect: false });
    img.on('pointerdown', (ptr: Phaser.Input.Pointer) => this.onPlatformDown(pv, ptr));
    this.plats.set(p.id, pv);
    this.bodyToPlat.set(body.id, pv);
    if (this.editMode) this.addPlatLabel(pv);
    if (animate) {
      img.setScale(PX * 0.2);
      this.tweens.add({ targets: img, scale: PX, duration: 300, ease: 'Back.out' });
      this.sparks.setParticleTint(0xffe066);
      this.sparks.explode(14, pos.x, pos.y);
      app.audio.play('upgrade', { vol: 0.5 });
    }
  }

  private addPlatLabel(pv: PlatView): void {
    const type = PLATFORM_TYPES[pv.data.type];
    pv.label = this.add.text(pv.img.x, pv.img.y - 26, `x${type.mult}`, { fontFamily: FONT, fontSize: '18px', fontStyle: '700', color: '#ffe066', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5).setDepth(DEPTH.popup);
  }

  private refreshPlatform(p: PlatformData): void {
    const old = this.plats.get(p.id);
    const wasSel = this.selected?.data.id === p.id;
    if (old) this.destroyPlatformView(old);
    this.plats.delete(p.id);
    this.addPlatformView(p, false);
    const pv = this.plats.get(p.id)!;
    this.sparks.setParticleTint(0xffffff);
    this.sparks.explode(10, pv.img.x, pv.img.y);
    if (wasSel) this.select(pv);
  }

  // ===================================================================== edit mode
  setEditMode(on: boolean): void {
    this.editMode = on;
    for (const m of this.slotMarkers) m.destroy();
    this.slotMarkers = [];
    this.ghost?.destroy();
    for (const pv of this.plats.values()) {
      pv.label?.destroy();
      pv.label = undefined;
      pv.img.clearTint();
    }
    if (on) {
      for (const s of SLOTS) this.slotMarkers.push(this.add.image(s.x, s.y, 'main', 'slot').setScale(PX).setAlpha(0.25).setDepth(DEPTH.slot));
      for (const pv of this.plats.values()) this.addPlatLabel(pv);
      this.ghost = this.add.image(0, 0, 'main', 'plat_0').setScale(PX).setAlpha(0.6).setVisible(false).setDepth(DEPTH.ghost);
      const first = this.selected && this.plats.get(this.selected.data.id) ? this.selected : [...this.plats.values()][0];
      if (first) this.select(first);
    } else {
      this.selected = null;
      this.dragging = false;
      app.bus.emit('edit:selected', null);
    }
  }

  private select(pv: PlatView): void {
    for (const o of this.plats.values()) o.img.clearTint();
    this.selected = pv;
    pv.img.setTint(0xfff0a0);
    app.bus.emit('edit:selected', pv.data.id);
  }

  private onPlatformDown(pv: PlatView, _ptr: Phaser.Input.Pointer): void {
    if (!this.editMode) return;
    this.select(pv);
    this.dragging = true;
    this.ghostSlot = pv.data.slot;
    app.audio.play('click');
  }

  private nearestSlot(x: number, y: number): number {
    let best = 0, bd = Infinity;
    SLOTS.forEach((s, i) => {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (!this.editMode || !this.dragging || !this.selected || !p.isDown) return;
    const slot = this.nearestSlot(p.worldX, p.worldY);
    const d = this.selected.data;
    this.ghostSlot = slot;
    const ok = app.logic.canPlace(d.id, slot, d.angle);
    this.ghost.setFrame(`plat_${d.type}`).setPosition(SLOTS[slot].x, SLOTS[slot].y).setRotation((d.angle * Math.PI) / 180)
      .setVisible(slot !== d.slot).setTint(ok ? 0x80ff80 : 0xff5050);
    this.slotMarkers.forEach((m, i) => m.setAlpha(i === slot ? 0.8 : 0.25));
  }

  private onPointerUp(_p: Phaser.Input.Pointer): void {
    if (!this.editMode || !this.dragging || !this.selected) return;
    this.dragging = false;
    this.ghost.setVisible(false);
    this.slotMarkers.forEach((m) => m.setAlpha(0.25));
    const d = this.selected.data;
    if (this.ghostSlot >= 0 && this.ghostSlot !== d.slot) {
      const r = app.logic.movePlatform(d.id, this.ghostSlot, d.angle);
      app.audio.play(r.ok ? 'buy' : 'error', { vol: 0.6 });
      if (!r.ok) app.bus.emit('toast', t('toast.blocked'));
    }
  }

  private rotateSelected(dir: number): void {
    if (!this.selected) return;
    const d = this.selected.data;
    let idx = PLATFORM_ANGLES.indexOf(d.angle);
    for (let k = 0; k < PLATFORM_ANGLES.length; k++) {
      idx += dir;
      if (idx < 0 || idx >= PLATFORM_ANGLES.length) break;
      if (app.logic.movePlatform(d.id, d.slot, PLATFORM_ANGLES[idx]).ok) {
        app.audio.play('click');
        return;
      }
    }
    app.audio.play('error', { vol: 0.5 });
    app.bus.emit('toast', t('toast.blocked'));
  }

  private upgradeSelected(): void {
    if (!this.selected) return;
    const r = app.logic.upgradePlatform(this.selected.data.id);
    if (r.ok) {
      app.audio.play('upgrade');
      const pv = this.plats.get(this.selected.data.id)!;
      this.stars.setParticleTint(PLATFORM_TYPES[pv.data.type].glow || 0xffe066);
      this.stars.explode(16, pv.img.x, pv.img.y);
      this.cameras.main.shake(120, 0.003);
    } else {
      app.audio.play('error', { vol: 0.6 });
      app.bus.emit('toast', t(`fail.${r.reason}`));
    }
  }

  get selectedId(): number | null {
    return this.selected?.data.id ?? null;
  }

  // ===================================================================== physics
  private onCollisions(ev: Phaser.Physics.Matter.Events.CollisionStartEvent): void {
    for (const pair of ev.pairs) {
      const A = pair.bodyA as MatterJS.BodyType, B = pair.bodyB as MatterJS.BodyType;
      let coin = this.bodyToCoin.get(A.id) ?? this.bodyToCoin.get(A.parent?.id);
      let other = B;
      if (!coin) {
        coin = this.bodyToCoin.get(B.id) ?? this.bodyToCoin.get(B.parent?.id);
        other = A;
      }
      if (!coin || !coin.active || coin.merging) continue;
      const pv = this.bodyToPlat.get(other.id);
      const vel = (coin.img.body as MatterJS.BodyType).velocity;
      if (!pv) {
        // coin-coin or wall: small clink, no income
        const sp = Math.hypot(vel.x, vel.y);
        if (sp > 4 && this.bodyToCoin.has(other.id)) app.audio.play('clink', { vol: 0.25, pan: (coin.img.x - 360) / 360 });
        continue;
      }
      // normal approach speed
      const n = pair.collision.normal;
      const vn = Math.abs(vel.x * n.x + vel.y * n.y);
      if (vn < PHYS.minHitSpeed) continue;
      const key = `${coin.id}:${pv.data.id}`;
      const last = this.hitCooldown.get(key) ?? -1e9;
      if (this.gameTime - last < PHYS.hitCooldownMs) continue;
      this.hitCooldown.set(key, this.gameTime);
      const res = app.logic.registerHit(coin.id, pv.data.id, coin.virtual ? coin.tier : undefined);
      if (res) this.onHit(coin, pv, res, n);
    }
  }

  private onHit(coin: CoinView, pv: PlatView, res: HitResult, n: { x: number; y: number }): void {
    const x = coin.img.x, y = coin.img.y;
    const type = PLATFORM_TYPES[pv.data.type];
    const tier = COIN_TIERS[coin.tier];
    const s = this.fxScale();
    // fx
    this.sparks.setParticleTint(res.crit ? 0xffe066 : tier.glow);
    this.sparks.explode(Math.max(1, Math.round((3 + tier.rarity * 2 + (res.crit ? 8 : 0)) * s)), x, y + 14);
    this.popup(x, y - 26, (res.crit ? t('hud.crit') + ' ' : '') + '+' + fmtMoney(res.amount), res.crit ? '#ffe066' : '#7dff9a', res.crit ? 28 : 22);
    if (res.crit || tier.rarity >= 2) {
      this.bills.explode(Math.max(1, Math.round((res.crit ? 6 : 2) * s)), x, y);
    }
    if (res.crit) this.cameras.main.shake(90, 0.0025);
    app.audio.hit(coin.tier, (x - 360) / 360, res.crit);
    // platform bump animation
    this.tweens.add({ targets: pv.img, scaleY: PX * 0.8, duration: 50, yoyo: true });
    // effects that change physics are applied after the step
    const dirX = coin.img.x - pv.img.x, dirY = coin.img.y - pv.img.y;
    const sign = n.x * dirX + n.y * dirY >= 0 ? 1 : -1;
    if (type.effect === 'spring') {
      this.pendingFx.push(() => {
        if (!coin.active) return;
        const v = (coin.img.body as MatterJS.BodyType).velocity;
        coin.img.setVelocity(v.x + n.x * sign * 1.5, Math.min(v.y, n.y * sign * PHYS.springImpulse));
      });
      app.audio.play('bounce', { vol: 0.4 });
    }
    if (res.chain) this.zap(coin);
    if (res.pack) {
      this.bills.explode(10, x, y);
      app.audio.play('cash', { vol: 0.6 });
    }
    if (res.teleport) {
      this.pendingFx.push(() => {
        if (!coin.active) return;
        this.puff(coin.img.x, coin.img.y, 0x2ee8c8);
        this.spawn(coin, FIELD.spawnX + (Math.random() - 0.5) * 80, FIELD.spawnY + 20);
        this.puff(coin.img.x, coin.img.y, 0x2ee8c8);
      });
    }
    if (res.double) this.time.delayedCall(90, () => this.popup(x + 20, y - 40, 'x2', '#9fd8ff', 18));
  }

  private zap(from: CoinView): void {
    let best: CoinView | null = null, bd = 260 * 260;
    for (const c of this.coins.values()) {
      if (c === from || !c.active) continue;
      const d = (c.img.x - from.img.x) ** 2 + (c.img.y - from.img.y) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return;
    const g = this.add.graphics().setDepth(DEPTH.fx);
    g.lineStyle(3, 0xbff8ff, 1);
    const x1 = from.img.x, y1 = from.img.y, x2 = best.img.x, y2 = best.img.y;
    g.beginPath();
    g.moveTo(x1, y1);
    for (let i = 1; i < 6; i++) g.lineTo(x1 + ((x2 - x1) * i) / 6 + (Math.random() - 0.5) * 18, y1 + ((y2 - y1) * i) / 6 + (Math.random() - 0.5) * 18);
    g.lineTo(x2, y2);
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
    app.audio.play('zap', { vol: 0.35 });
  }

  update(_time: number, delta: number): void {
    // adaptive quality
    if (app.logic.state.settings.quality === 'auto') {
      const fps = this.game.loop.actualFps;
      this.fpsLow = fps < 42 ? this.fpsLow + delta : Math.max(0, this.fpsLow - delta * 0.5);
      if (this.fpsLow > 3000 && this.quality === 'high') this.quality = 'low';
    }
    if (app.pause.paused) return;
    this.acc += Math.min(delta, 100);
    let steps = 0;
    while (this.acc >= PHYS.stepMs && steps < PHYS.maxStepsPerFrame) {
      this.fixedStep(PHYS.stepMs);
      this.acc -= PHYS.stepMs;
      steps++;
    }
    if (steps === PHYS.maxStepsPerFrame) this.acc = 0; // avoid spiral of death
    this.visualUpdate(delta);
  }

  private fixedStep(dt: number): void {
    this.gameTime += dt;
    this.applyMagnets();
    this.matter.world.step(dt);
    if (this.pendingFx.length) {
      const fxs = this.pendingFx;
      this.pendingFx = [];
      fxs.forEach((f) => f());
    }
    const maxV = PHYS.maxSpeed;
    for (const v of this.coins.values()) {
      if (!v.active || v.merging) continue;
      const body = v.img.body as MatterJS.BodyType;
      const vx = body.velocity.x, vy = body.velocity.y;
      const sp = Math.hypot(vx, vy);
      if (sp > maxV) v.img.setVelocity((vx / sp) * maxV, (vy / sp) * maxV);
      const x = v.img.x, y = v.img.y;
      // collected at the bottom
      if (y > FIELD.collectY) {
        this.dbg.collected++;
        this.collect(v);
        continue;
      }
      // escaped the field (tunnelling / NaN): recycle
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < FIELD.left - 30 || x > FIELD.right + 30 || y < FIELD.top - 60) {
        this.dbg.escaped++;
        this.collect(v, false);
        continue;
      }
      // anti-stuck: judged by displacement over 1s windows (robust against jitter / piles)
      v.idleMs += dt;
      if (v.idleMs >= 1000) {
        const moved = Math.hypot(x - v.lastX, y - v.lastY);
        v.lastX = x;
        v.lastY = y;
        v.idleMs = 0;
        v.stuckWindows = moved < PHYS.stuckDistance ? v.stuckWindows + 1 : 0;
        if (v.stuckWindows >= PHYS.recycleWindows) {
          this.dbg.stuck++;
          if (this.stuckLog.length < 200) this.stuckLog.push([Math.round(x), Math.round(y)]);
          this.collect(v, false);
          continue;
        }
        if (v.stuckWindows >= PHYS.nudgeWindows) {
          this.dbg.nudges++;
          v.img.setVelocity((x < FIELD.spawnX ? 1 : -1) * (2.5 + Math.random() * 2), -3);
        }
      }
      if (v.virtual) {
        v.life -= dt;
        if (v.life <= 0) this.collect(v);
      }
    }
    // generator emission
    this.genTimer += dt;
    const interval = generatorInterval(app.logic.state);
    if (this.genTimer >= interval) {
      this.genTimer = 0;
      const id = this.queue.shift();
      if (id !== undefined) {
        const v = this.coins.get(id);
        if (v && !v.merging) {
          this.spawn(v);
          if (this.quality === 'high') app.audio.play('gen', { vol: 0.25 });
        }
      }
    }
    app.logic.tick(dt);
    // clean hit cooldowns occasionally
    if (this.hitCooldown.size > 4000) this.hitCooldown.clear();
  }

  private applyMagnets(): void {
    for (const pv of this.plats.values()) {
      if (PLATFORM_TYPES[pv.data.type].effect !== 'magnetic') continue;
      const px = pv.img.x, py = pv.img.y;
      for (const v of this.coins.values()) {
        if (!v.active || v.merging) continue;
        const dx = px - v.img.x, dy = py - v.img.y;
        if (dy < 0 || dy > PHYS.magnetRange || Math.abs(dx) > PHYS.magnetRange) continue;
        const body = v.img.body as MatterJS.BodyType;
        this.matter.body.applyForce(body, body.position, { x: Math.sign(dx) * PHYS.magnetForce * body.mass * 10, y: 0 });
      }
    }
  }

  private visualUpdate(delta: number): void {
    this.popupBudget = Math.min(14, this.popupBudget + delta * 0.012);
    const genSpeed = BALANCE.generatorIntervalMs / generatorInterval(app.logic.state);
    for (const g of this.genGears) g.rotation += (g.getData('dir') as number) * delta * 0.002 * genSpeed;
    const blink = Math.floor(this.gameTime / 250);
    this.genLights.forEach((l, i) => l.setAlpha((blink + i) % 3 === 0 ? 1 : 0.3));
    this.conveyor.tilePositionX += delta * 0.03;
    const q = this.queue.length;
    this.queueText.setText(q > 0 ? `+${q}` : '');
    // trails for rare coins
    if (this.quality === 'high') {
      for (const v of this.coins.values()) {
        if (!v.active || v.tier < 5) continue;
        v.trailTick += delta;
        if (v.trailTick > 40) {
          v.trailTick = 0;
          this.trail.setParticleTint(COIN_TIERS[v.tier].glow);
          this.trail.emitParticleAt(v.img.x, v.img.y, 1);
        }
      }
    }
  }

  // ===================================================================== testing helpers
  /** Runs the fixed-step simulation synchronously (calibration / long-run tests). */
  simulate(ms: number): void {
    const steps = Math.floor(ms / PHYS.stepMs);
    for (let i = 0; i < steps; i++) this.fixedStep(PHYS.stepMs);
  }

  debugInfo(): { active: number; queued: number; bodies: number; platforms: number } {
    let active = 0;
    for (const v of this.coins.values()) if (v.active) active++;
    return { active, queued: this.queue.length, bodies: this.matter.world.getAllBodies().length, platforms: this.plats.size };
  }
}
