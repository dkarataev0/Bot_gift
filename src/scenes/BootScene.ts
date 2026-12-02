import Phaser from 'phaser';
import { app } from '../core/App';

function setBoot(p: number): void {
  const el = document.getElementById('boot-fill');
  if (el) el.style.width = `${Math.round(p * 100)}%`;
}

/** Loads the shared atlas + the current location (other locations are lazy-loaded). */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    this.load.atlas('main', 'assets/atlas/main.png', 'assets/atlas/main.json');
    const loc = app.logic.state.location;
    this.load.atlas(`loc${loc}`, `assets/atlas/loc${loc}.png`, `assets/atlas/loc${loc}.json`);
    this.load.on('progress', (p: number) => setBoot(0.35 + p * 0.6));
  }

  create(): void {
    setBoot(1);
    this.scene.start('Game');
    this.scene.launch('UI');
    // signal readiness after the first real frames were rendered
    this.game.events.once('postrender', () => {
      setTimeout(() => {
        document.getElementById('boot')?.remove();
        app.sdk.loadingReady();
        if (!app.pause.paused) app.sdk.gameplayStart();
      }, 50);
    });
  }
}

/** Loads a location atlas on demand. */
export function ensureLocation(scene: Phaser.Scene, idx: number): Promise<void> {
  const key = `loc${idx}`;
  if (scene.textures.exists(key)) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.atlas(key, `assets/atlas/${key}.png`, `assets/atlas/${key}.json`);
    scene.load.once('complete', () => resolve());
    scene.load.once('loaderror', () => resolve());
    scene.load.start();
  });
}
