/** Logical resolution (portrait 9:16). Everything is laid out in these units. */
export const GAME_W = 720;
export const GAME_H = 1280;
/** Pixel-art scale: native sprite pixel -> game units. */
export const PX = 2;

export const HUD_H = 150;
export const FIELD = {
  left: 36,
  right: 684,
  top: 150,
  bottom: 1000,
  /** Generator nozzle (spawn point). */
  spawnX: 360,
  spawnY: 282,
  /** Coins below this y enter the collector and return to the generator. */
  collectY: 975,
};

/** Snap grid for platforms (5 columns x 6 rows). */
export const SLOT_COLS = [150, 255, 360, 465, 570];
export const SLOT_ROWS = [370, 470, 570, 670, 770, 870];
export const SLOTS: { x: number; y: number }[] = SLOT_ROWS.flatMap((y) => SLOT_COLS.map((x) => ({ x, y })));

export const BUTTONS_Y = 1032;
export const NAV_Y = 1170;
