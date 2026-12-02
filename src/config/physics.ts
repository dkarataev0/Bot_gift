/** Physics tuning shared by the game and the headless calibration script. */
export const PHYS = {
  stepMs: 1000 / 60,
  maxStepsPerFrame: 5,
  gravityY: 1.15,
  coinRadius: 19,
  coinRestitution: 0.35,
  coinFriction: 0.02,
  coinFrictionStatic: 0.5,
  coinFrictionAir: 0.004,
  coinDensity: 0.002,
  /** Max speed (px per step). */
  maxSpeed: 22,
  /** Minimum normal approach speed for a hit to pay out (px/step). */
  minHitSpeed: 1.2,
  /** Cooldown per coin+platform pair (ms of game time). */
  hitCooldownMs: 260,
  /** A coin that moved less than this in a 1s window counts as jammed. */
  stuckDistance: 30,
  /** Consecutive jammed windows before a nudge / a recycle to the generator. */
  nudgeWindows: 1,
  recycleWindows: 3,
  /** Spawn velocity (px/step). */
  spawnSpeedMin: 1.5,
  spawnSpeedMax: 4.5,
  spawnSpreadDeg: 50,
  springImpulse: 7,
  magnetRange: 150,
  magnetForce: 0.00009,
};

/** Collision categories. */
export const CAT = {
  WALL: 0x0001,
  COIN: 0x0002,
  PLATFORM: 0x0004,
  BUMPER: 0x0008,
  GHOST: 0x0010,
};

/** Hard limit of simultaneously simulated coins (safety for low-end devices). */
export const HARD_COIN_LIMIT = 60;

// Dev/test builds only: ?phys=coinRadius:16,maxSpeed:20 overrides tuning at startup.
if (import.meta.env.MODE !== 'yandex' && typeof location !== 'undefined') {
  const p = new URLSearchParams(location.search).get('phys');
  if (p) {
    for (const kv of p.split(',')) {
      const [k, v] = kv.split(':');
      if (k in PHYS) (PHYS as Record<string, number>)[k] = Number(v);
    }
  }
}
