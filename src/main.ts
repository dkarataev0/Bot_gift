import Phaser from 'phaser';
import { GAME_H, GAME_W } from './config/layout';
import { app } from './core/App';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';
import { DesktopPanels } from './ui/DesktopPanels';

async function waitFonts(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([document.fonts.load('700 20px PixelFont', 'AБ$1'), document.fonts.load('500 20px PixelFont', 'AБ$1')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch {
    /* fonts are optional: system fallback */
  }
}

function setBoot(p: number): void {
  const el = document.getElementById('boot-fill');
  if (el) el.style.width = `${Math.round(p * 100)}%`;
}

async function start(): Promise<void> {
  setBoot(0.1);
  await Promise.all([waitFonts(), app.boot().catch((e) => {
    console.error('[boot] failed', e);
    app.bootError = String(e);
  })]);
  setBoot(0.35);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_W,
    height: GAME_H,
    backgroundColor: '#0b0f1c',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: {
      default: 'matter',
      matter: { gravity: { x: 0, y: 1.15 }, autoUpdate: false, enableSleeping: false, debug: false },
    },
    input: { activePointers: 2 },
    fps: { target: 60, smoothStep: true },
    disableContextMenu: true,
    banner: false,
    scene: [BootScene, GameScene, UIScene],
  });
  (window as any).__game = import.meta.env.MODE !== 'yandex' ? game : undefined;
  // Keep the FIT canvas in sync with the container (browser resize, rotation, Yandex iframe, safe areas)
  const refit = () => {
    game.scale.getParentBounds();
    game.scale.refresh();
  };
  window.addEventListener('resize', refit);
  window.addEventListener('orientationchange', () => setTimeout(refit, 200));
  const parent = document.getElementById('game');
  if (parent && 'ResizeObserver' in window) new ResizeObserver(refit).observe(parent);
  new DesktopPanels(() => game.canvas);
  // block page scroll / pull-to-refresh / pinch zoom
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}

void start();
export { setBoot };
