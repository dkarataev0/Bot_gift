export type PlatformEffect = 'none' | 'spring' | 'double' | 'electric' | 'magnetic' | 'plasma' | 'gold' | 'quantum';

export interface PlatformType {
  id: number;
  key: string;
  /** Length in game px (sprite native length * 2). */
  length: number;
  /** Matter restitution of the platform surface. */
  restitution: number;
  /** Income multiplier for hits on this platform. */
  mult: number;
  effect: PlatformEffect;
  /** Player level required to upgrade to this type. */
  unlockLevel: number;
  /** Cost to upgrade a platform from the previous type to this one. */
  upgradeCost: number;
  glow: number;
}

export const PLATFORM_TYPES: PlatformType[] = [
  { id: 0, key: 'metal', length: 112, restitution: 0.55, mult: 1, effect: 'none', unlockLevel: 1, upgradeCost: 0, glow: 0 },
  { id: 1, key: 'spring', length: 112, restitution: 0.85, mult: 1.5, effect: 'spring', unlockLevel: 2, upgradeCost: 600, glow: 0 },
  { id: 2, key: 'reinforced', length: 128, restitution: 0.65, mult: 2.2, effect: 'none', unlockLevel: 4, upgradeCost: 6_000, glow: 0 },
  { id: 3, key: 'double', length: 128, restitution: 0.7, mult: 3.2, effect: 'double', unlockLevel: 6, upgradeCost: 60_000, glow: 0 },
  { id: 4, key: 'electric', length: 128, restitution: 0.7, mult: 4.8, effect: 'electric', unlockLevel: 9, upgradeCost: 900_000, glow: 0x2ee8ff },
  { id: 5, key: 'magnetic', length: 128, restitution: 0.65, mult: 7, effect: 'magnetic', unlockLevel: 11, upgradeCost: 1.5e7, glow: 0x6f9bff },
  { id: 6, key: 'plasma', length: 136, restitution: 0.75, mult: 10, effect: 'plasma', unlockLevel: 14, upgradeCost: 4e8, glow: 0xff4df0 },
  { id: 7, key: 'gold', length: 136, restitution: 0.75, mult: 15, effect: 'gold', unlockLevel: 17, upgradeCost: 1.2e10, glow: 0xffcc33 },
  { id: 8, key: 'quantum', length: 144, restitution: 0.8, mult: 22, effect: 'quantum', unlockLevel: 20, upgradeCost: 5e11, glow: 0x2ee8c8 },
];

export const PLATFORM_THICKNESS = 16;
/** Allowed tilt angles (degrees). */
export const PLATFORM_ANGLES = [-30, -20, -10, 0, 10, 20, 30];
