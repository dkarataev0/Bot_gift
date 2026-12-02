/** Coin tiers. Value per hit = BASE_HIT_VALUE * 3^tier (balance hypothesis, tuned by scripts/simulate-economy.ts). */
export interface CoinTier {
  id: number;
  key: string;
  /** Hex colour used for fx / text. */
  color: number;
  /** Secondary glow colour. */
  glow: number;
  /** Rarity 0..5 drives trail/glow/sound richness. */
  rarity: number;
  /** Base hit value in $. */
  value: number;
}

const KEYS = [
  'copper', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'ruby', 'diamond',
  'plasma', 'quantum', 'cosmic', 'antimatter', 'galactic', 'singularity', 'infinity',
] as const;

const COLORS: [number, number][] = [
  [0xc0693a, 0xffb27a], [0xc98a2e, 0xffd27a], [0xb7c2d0, 0xffffff], [0xf2b318, 0xfff3a0],
  [0xd4e2f2, 0xffffff], [0x21b866, 0xb8ffd2], [0xd61f4d, 0xffb0c6], [0x6fd8ff, 0xffffff],
  [0xe83cdc, 0xffc6fb], [0x7a5cff, 0xd7ccff], [0x4a5cf0, 0x9fb4ff], [0xff3d6a, 0x2ee8ff],
  [0xa93cd6, 0xffd1ff], [0xff9a2e, 0xfff2a8], [0xfff2c0, 0xffffff],
];

export const COIN_VALUE_BASE = 1;
export const COIN_VALUE_GROWTH = 3;

export const COIN_TIERS: CoinTier[] = KEYS.map((key, i) => ({
  id: i,
  key,
  color: COLORS[i][0],
  glow: COLORS[i][1],
  rarity: Math.min(5, Math.floor(i / 3)),
  value: COIN_VALUE_BASE * Math.pow(COIN_VALUE_GROWTH, i),
}));

export const MAX_TIER = COIN_TIERS.length - 1;
