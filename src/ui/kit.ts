import Phaser from 'phaser';
import { GAME_H, GAME_W, PX } from '../config/layout';
import { app } from '../core/App';

export const FONT = 'PixelFont, "Trebuchet MS", monospace';

export const COLORS = {
  text: '#f4f0e0',
  dim: '#9aa8c4',
  money: '#7dff9a',
  gold: '#ffe066',
  gem: '#8fdcff',
  red: '#ff7070',
  dark: '#0b0f1c',
};

export interface TextOpts {
  color?: string;
  bold?: boolean;
  stroke?: number;
  align?: 'left' | 'center' | 'right';
  wrap?: number;
  origin?: [number, number];
}

export function txt(scene: Phaser.Scene, x: number, y: number, s: string, size: number, o: TextOpts = {}): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, s, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: o.bold === false ? '500' : '700',
    color: o.color ?? COLORS.text,
    stroke: '#05070e',
    strokeThickness: o.stroke ?? Math.max(3, Math.round(size / 6)),
    align: o.align ?? 'center',
    wordWrap: o.wrap ? { width: o.wrap, useAdvancedWrap: true } : undefined,
    resolution: 2,
  });
  const [ox, oy] = o.origin ?? [0.5, 0.5];
  t.setOrigin(ox, oy);
  return t;
}

/** Shrinks a text object until it fits the given width. */
export function fitText(t: Phaser.GameObjects.Text, maxW: number, minSize = 12): void {
  let size = parseInt(String(t.style.fontSize), 10);
  while (t.width > maxW && size > minSize) {
    size -= 1;
    t.setFontSize(size);
  }
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, frame = 'panel'): Phaser.GameObjects.NineSlice {
  return scene.add.nineslice(x, y, 'main', frame, w / PX, h / PX, 6, 6, 6, 6).setScale(PX).setOrigin(0.5);
}

/** Global flag used by scroll lists so a drag does not trigger button clicks. */
export const scrollState = { dragging: false };

export type BtnColor = 'green' | 'yellow' | 'blue' | 'red' | 'grey' | 'purple' | 'steel';

export interface BtnOpts {
  color?: BtnColor;
  icon?: string;
  label?: string;
  sub?: string;
  size?: number;
  subSize?: number;
  onClick?: () => void;
  iconScale?: number;
  layout?: 'row' | 'stack';
  silent?: boolean;
}

/** Chunky 3D pixel button with press animation, disabled & locked states. */
export class PixelButton extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.NineSlice;
  private bgP: Phaser.GameObjects.NineSlice;
  private face: Phaser.GameObjects.Container;
  icon?: Phaser.GameObjects.Image;
  label?: Phaser.GameObjects.Text;
  sub?: Phaser.GameObjects.Text;
  private lock?: Phaser.GameObjects.Image;
  private color: BtnColor;
  private enabledState = true;
  private locked = false;
  private pressed = false;
  private badge?: Phaser.GameObjects.Container;
  onClick?: () => void;
  /** Called on click when disabled (e.g. show "not enough money"). */
  onDisabledClick?: () => void;
  w: number;
  h: number;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, o: BtnOpts = {}) {
    super(scene, x, y);
    this.w = w;
    this.h = h;
    this.color = o.color ?? 'steel';
    this.onClick = o.onClick;
    this.bg = scene.add.nineslice(0, 0, 'main', `btn_${this.color}`, w / PX, h / PX, 5, 5, 4, 7).setScale(PX);
    this.bgP = scene.add.nineslice(0, 0, 'main', `btn_${this.color}_p`, w / PX, h / PX, 5, 5, 5, 4).setScale(PX).setVisible(false);
    this.face = scene.add.container(0, -3);
    this.add([this.bg, this.bgP, this.face]);
    const size = o.size ?? 24;
    const layout = o.layout ?? (o.icon && o.label ? (h >= w * 0.7 ? 'stack' : 'row') : 'row');
    if (o.icon) {
      this.icon = scene.add.image(0, 0, 'main', o.icon).setScale(o.iconScale ?? 3);
      this.face.add(this.icon);
    }
    if (o.label !== undefined) {
      this.label = txt(scene, 0, 0, o.label, size);
      this.face.add(this.label);
    }
    if (o.sub !== undefined) {
      this.sub = txt(scene, 0, 0, o.sub, o.subSize ?? Math.round(size * 0.75), { color: COLORS.gold });
      this.face.add(this.sub);
    }
    this.layoutFace(layout);
    this.setSize(w, h);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerdown', () => {
      this.pressed = true;
      this.setPressedLook(true);
    });
    this.on('pointerout', () => {
      this.pressed = false;
      this.setPressedLook(false);
    });
    this.on('pointerup', () => {
      const was = this.pressed;
      this.pressed = false;
      this.setPressedLook(false);
      if (!was || scrollState.dragging) return;
      app.audio.unlock();
      if (!this.enabledState || this.locked) {
        if (!o.silent) app.audio.play('error', { vol: 0.5 });
        this.scene.tweens.add({ targets: this, x: this.x + 6, duration: 40, yoyo: true, repeat: 2 });
        this.onDisabledClick?.();
        return;
      }
      if (!o.silent) app.audio.play('click');
      this.onClick?.();
    });
    scene.add.existing(this);
  }

  private layoutFace(layout: 'row' | 'stack'): void {
    const { icon, label, sub } = this;
    const maxW = this.w - 20;
    if (layout === 'stack') {
      const parts = [icon, label, sub].filter(Boolean) as (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[];
      const gap = 2;
      const heights = parts.map((p) => p.displayHeight);
      let y = -(heights.reduce((a, b) => a + b, 0) + gap * (parts.length - 1)) / 2;
      parts.forEach((p, i) => {
        p.setPosition(0, y + heights[i] / 2);
        y += heights[i] + gap;
        if (p instanceof Phaser.GameObjects.Text) fitText(p, maxW);
      });
    } else {
      const iw = icon ? icon.displayWidth + 8 : 0;
      if (label) fitText(label, maxW - iw);
      if (sub) fitText(sub, maxW - iw);
      const tw = Math.max(label?.width ?? 0, sub?.width ?? 0);
      const total = iw + tw;
      const left = -total / 2;
      if (icon) icon.setPosition(left + icon.displayWidth / 2, 0);
      const cx = left + iw + tw / 2;
      if (label && sub) {
        label.setPosition(cx, -label.height / 2 + 2);
        sub.setPosition(cx, sub.height / 2 + 2);
      } else if (label) label.setPosition(cx, 0);
      else if (sub) sub.setPosition(cx, 0);
    }
  }

  relayout(layout?: 'row' | 'stack'): this {
    if (this.label) this.label.setFontSize(parseInt(String(this.label.style.fontSize), 10));
    this.layoutFace(layout ?? (this.icon && this.label ? (this.h >= this.w * 0.7 ? 'stack' : 'row') : 'row'));
    return this;
  }

  private setPressedLook(p: boolean): void {
    this.bg.setVisible(!p);
    this.bgP.setVisible(p);
    this.face.y = p ? 1 : -3;
  }

  private applyColor(): void {
    const c = this.enabledState && !this.locked ? this.color : 'grey';
    this.bg.setFrame(`btn_${c}`);
    this.bgP.setFrame(`btn_${c}_p`);
  }

  setEnabled(on: boolean): this {
    if (this.enabledState === on) return this;
    this.enabledState = on;
    this.applyColor();
    this.face.setAlpha(on ? 1 : 0.75);
    return this;
  }

  setLocked(on: boolean): this {
    if (this.locked === on) return this;
    this.locked = on;
    this.applyColor();
    if (on && !this.lock) {
      this.lock = this.scene.add.image(this.w / 2 - 16, -this.h / 2 + 16, 'main', 'ic_lock').setScale(2);
      this.add(this.lock);
    }
    this.lock?.setVisible(on);
    return this;
  }

  setColor(c: BtnColor): this {
    this.color = c;
    this.applyColor();
    return this;
  }

  setLabel(s: string): this {
    if (this.label && this.label.text !== s) {
      this.label.setText(s);
      this.relayout();
    }
    return this;
  }

  setSub(s: string, color?: string): this {
    if (this.sub && (this.sub.text !== s || (color && this.sub.style.color !== color))) {
      this.sub.setText(s);
      if (color) this.sub.setColor(color);
      this.relayout();
    }
    return this;
  }

  setBadge(on: boolean, text = '!'): this {
    if (on && !this.badge) {
      const c = this.scene.add.container(this.w / 2 - 10, -this.h / 2 + 8);
      c.add(this.scene.add.circle(0, 0, 13, 0xe8333f).setStrokeStyle(3, 0x05070e));
      c.add(txt(this.scene, 0, 0, text, 16));
      this.add(c);
      this.badge = c;
      this.scene.tweens.add({ targets: c, scale: 1.2, duration: 400, yoyo: true, repeat: -1 });
    }
    this.badge?.setVisible(on);
    return this;
  }
}

/** Progress bar (pixel style). */
export class Bar extends Phaser.GameObjects.Container {
  private fill: Phaser.GameObjects.TileSprite;
  private barW: number;
  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    super(scene, x, y);
    this.barW = w;
    const bg = scene.add.nineslice(0, 0, 'main', 'bar_bg', w / PX, h / PX, 2, 2, 2, 2).setScale(PX).setOrigin(0, 0.5);
    this.fill = scene.add.tileSprite(4, 0, (w - 8) / PX, (h - 8) / PX, 'main', 'bar_fill').setScale(PX).setOrigin(0, 0.5);
    this.add([bg, this.fill]);
    scene.add.existing(this);
  }
  setValue(v: number): this {
    const c = Math.max(0, Math.min(1, v));
    this.fill.width = Math.max(0.01, ((this.barW - 8) / PX) * c);
    this.fill.setVisible(c > 0.005);
    return this;
  }
  setFillTint(c: number): this {
    this.fill.setTint(c);
    return this;
  }
}

/** Vertical scroll area with mask, drag + wheel scrolling. */
export class ScrollList extends Phaser.GameObjects.Container {
  content: Phaser.GameObjects.Container;
  private maskG: Phaser.GameObjects.Graphics;
  private viewH: number;
  private contentH = 0;
  private startY = 0;
  private startContent = 0;
  private down = false;
  private zone: Phaser.GameObjects.Zone;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    super(scene, x, y);
    this.viewH = h;
    this.content = scene.add.container(0, 0);
    this.zone = scene.add.zone(0, 0, w, h).setOrigin(0).setInteractive();
    this.add([this.zone, this.content]);
    this.maskG = scene.make.graphics({});
    this.maskG.fillStyle(0xffffff).fillRect(0, 0, w, h);
    this.content.setMask(this.maskG.createGeometryMask());
    scene.add.existing(this);
    const onDown = (p: Phaser.Input.Pointer) => {
      const m = this.getWorldTransformMatrix();
      const lx = p.x - m.tx, ly = p.y - m.ty;
      if (lx < 0 || ly < 0 || lx > w || ly > h || !this.visible) return;
      this.down = true;
      this.startY = p.y;
      this.startContent = this.content.y;
      scrollState.dragging = false;
    };
    const onMove = (p: Phaser.Input.Pointer) => {
      if (!this.down || !p.isDown) return;
      const dy = p.y - this.startY;
      if (Math.abs(dy) > 10) scrollState.dragging = true;
      if (scrollState.dragging) this.scrollTo(this.startContent + dy);
    };
    const onUp = () => {
      this.down = false;
      setTimeout(() => (scrollState.dragging = false), 0);
    };
    const onWheel = (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      if (this.visible) this.scrollTo(this.content.y - dy * 0.6);
    };
    scene.input.on('pointerdown', onDown);
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('wheel', onWheel);
    this.once('destroy', () => {
      scene.input.off('pointerdown', onDown);
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('wheel', onWheel);
      this.maskG.destroy();
    });
  }

  /** Must be called after positioning (mask uses world coords). */
  syncMask(): void {
    const m = this.getWorldTransformMatrix();
    this.maskG.setPosition(m.tx, m.ty);
  }

  setContentHeight(h: number): void {
    this.contentH = h;
    this.scrollTo(this.content.y);
  }

  scrollTo(y: number): void {
    const min = Math.min(0, this.viewH - this.contentH);
    this.content.y = Math.max(min, Math.min(0, y));
  }
}

/** Modal window: dimmer + panel + title + close button + body container. */
export class Modal extends Phaser.GameObjects.Container {
  inner: Phaser.GameObjects.Container;
  titleText: Phaser.GameObjects.Text;
  w: number;
  h: number;
  onClose?: () => void;
  closable: boolean;

  constructor(scene: Phaser.Scene, title: string, w = 660, h = 980, closable = true) {
    super(scene, GAME_W / 2, GAME_H / 2);
    this.w = w;
    this.h = h;
    this.closable = closable;
    const dim = scene.add.rectangle(0, 0, GAME_W * 2, GAME_H * 2, 0x000000, 0.65).setInteractive();
    dim.on('pointerup', () => {
      if (this.closable && !scrollState.dragging) this.close();
    });
    const p = panel(scene, 0, 0, w, h, 'panel');
    const block = scene.add.zone(0, 0, w, h).setInteractive(); // eat clicks inside the panel
    const titleBg = scene.add.nineslice(0, -h / 2 + 34, 'main', 'panel_gold', (w - 40) / PX, 56 / PX, 6, 6, 6, 6).setScale(PX);
    this.titleText = txt(scene, 0, -h / 2 + 32, title, 30, { color: COLORS.gold });
    fitText(this.titleText, w - 160);
    this.inner = scene.add.container(-w / 2, -h / 2 + 70);
    this.add([dim, p, block, titleBg, this.titleText, this.inner]);
    if (closable) {
      const x = new PixelButton(scene, w / 2 - 36, -h / 2 + 32, 56, 52, { color: 'red', icon: 'ic_close', iconScale: 2.5, onClick: () => this.close() });
      this.add(x);
    }
    this.setDepth(100);
    scene.add.existing(this);
    this.setScale(0.85).setAlpha(0);
    scene.tweens.add({ targets: this, scale: 1, alpha: 1, duration: 160, ease: 'Back.out' });
  }

  close(): void {
    if (!this.active) return;
    this.onClose?.();
    this.scene.tweens.add({
      targets: this, scale: 0.9, alpha: 0, duration: 110, onComplete: () => this.destroy(),
    });
  }
}

export function iconImg(scene: Phaser.Scene, x: number, y: number, frame: string, scale = 3): Phaser.GameObjects.Image {
  return scene.add.image(x, y, 'main', frame).setScale(scale);
}
