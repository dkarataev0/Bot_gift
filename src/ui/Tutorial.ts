import Phaser from 'phaser';
import { BUTTONS_Y, GAME_W, NAV_Y, PX } from '../config/layout';
import { app } from '../core/App';
import { t } from '../localization/i18n';
import { COLORS, PixelButton, txt } from './kit';
import * as M from './modals';
import type { UIScene } from '../scenes/UIScene';

interface Step {
  key: string;
  /** Arrow target (null = no arrow). */
  target: { x: number; y: number } | null;
  /** Event from UIScene.notify that completes the step. */
  waitFor: string | null;
  /** Optional precondition; while false the step shows its "wait" text. */
  ready?: () => boolean;
}

const BTN_Y = BUTTONS_Y + 58;

/** Non-blocking onboarding: highlights the next useful action; never blocks the game. */
export class Tutorial {
  private box: Phaser.GameObjects.Container;
  private text: Phaser.GameObjects.Text;
  private arrow: Phaser.GameObjects.Image;
  private next: PixelButton;
  private stepIdx = -1;
  private steps: Step[] = [
    { key: 'tut.welcome', target: { x: GAME_W / 2, y: 300 }, waitFor: null },
    { key: 'tut.coin', target: { x: GAME_W / 2, y: BTN_Y }, waitFor: 'coin', ready: () => app.logic.canBuyCoin().ok },
    { key: 'tut.merge', target: { x: GAME_W - 125, y: BTN_Y }, waitFor: 'merge', ready: () => app.logic.mergeablePairs() > 0 },
    { key: 'tut.platform', target: { x: 125, y: BTN_Y }, waitFor: 'platform', ready: () => app.logic.canBuyPlatform().ok },
    { key: 'tut.factory', target: { x: 12 + 68 + 2 * 140, y: NAV_Y + 50 }, waitFor: 'factory' },
    { key: 'tut.done', target: null, waitFor: null },
  ];

  constructor(private scene: UIScene) {
    this.box = scene.add.container(GAME_W / 2, 560).setDepth(150).setVisible(false);
    const bg = scene.add.nineslice(0, 0, 'main', 'panel_light', 560 / PX, 150 / PX, 6, 6, 6, 6).setScale(PX);
    this.text = txt(scene, 0, -20, '', 22, { wrap: 500 });
    this.next = new PixelButton(scene, 170, 46, 160, 48, { color: 'green', label: t('tut.ok'), size: 20, onClick: () => this.advance() });
    const skip = txt(scene, -200, 50, t('tut.skip'), 16, { color: COLORS.dim }).setInteractive({ useHandCursor: true });
    skip.on('pointerup', () => this.finish());
    this.box.add([bg, this.text, this.next, skip]);
    this.arrow = scene.add.image(0, 0, 'main', 'ic_arrow_up').setScale(5).setDepth(151).setVisible(false).setFlipY(true);
  }

  start(): void {
    if (app.logic.state.tutorial.done) return;
    this.stepIdx = Math.max(0, Math.min(app.logic.state.tutorial.step, this.steps.length - 1));
    this.show();
  }

  private show(): void {
    const st = this.steps[this.stepIdx];
    if (!st) return this.finish();
    app.logic.state.tutorial.step = this.stepIdx;
    this.box.setVisible(true);
    this.next.setVisible(st.waitFor === null);
    this.box.y = st.target && st.target.y > 900 ? 820 : 600;
    this.updateText();
    this.scene.tweens.killTweensOf(this.arrow);
    if (st.target) {
      this.arrow.setVisible(true).setPosition(st.target.x, st.target.y - 110);
      this.scene.tweens.add({ targets: this.arrow, y: st.target.y - 80, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      if (st.target.y < 400) this.arrow.setFlipY(true);
    } else this.arrow.setVisible(false);
  }

  private updateText(): void {
    const st = this.steps[this.stepIdx];
    if (!st) return;
    const ready = st.ready ? st.ready() : true;
    const key = ready ? st.key : `${st.key}.wait`;
    if (this.text.text !== t(key)) this.text.setText(t(key));
    this.arrow.setAlpha(ready ? 1 : 0.35);
  }

  update(_dt: number): void {
    if (this.stepIdx >= 0 && this.box.visible) this.updateText();
  }

  notify(ev: string): void {
    const st = this.steps[this.stepIdx];
    if (st && st.waitFor === ev) this.advance();
  }

  private advance(): void {
    this.stepIdx++;
    if (this.stepIdx >= this.steps.length) return this.finish();
    this.show();
  }

  private finish(): void {
    this.box.setVisible(false);
    this.arrow.setVisible(false);
    this.stepIdx = -1;
    const st = app.logic.state;
    if (st.tutorial.done) return;
    st.tutorial.done = true;
    st.tutorial.step = 99;
    app.logic.changed(true);
    if (app.logic.dailyAvailable) this.scene.queueModal(() => M.dailyModal(this.scene));
  }
}
