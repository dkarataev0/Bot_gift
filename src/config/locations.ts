export interface Bumper {
  /** 'peg' = small static circle, 'wedge' = static deflector near a wall. */
  kind: 'peg' | 'wedge';
  x: number;
  y: number;
  r?: number;
  angle?: number;
  len?: number;
}

export interface LocationDef {
  id: number;
  key: string;
  /** Level at which the location becomes available. */
  unlockLevel: number;
  /** Permanent income multiplier while in this location. */
  incomeMult: number;
  accent: number;
  light: number;
  /** Field glass tint. */
  fieldTint: number;
  bumpers: Bumper[];
}

const W = (x: number, y: number, angle: number, len = 70): Bumper => ({ kind: 'wedge', x, y, angle, len });
const P = (x: number, y: number, r = 9): Bumper => ({ kind: 'peg', x, y, r });

export const LOCATIONS: LocationDef[] = [
  { id: 0, key: 'garage', unlockLevel: 1, incomeMult: 1, accent: 0xe8833a, light: 0xffcc66, fieldTint: 0x0b1020, bumpers: [] },
  { id: 1, key: 'workshop', unlockLevel: 4, incomeMult: 1.5, accent: 0x3ccf6e, light: 0xc8ffb0, fieldTint: 0x08151a,
    bumpers: [W(58, 520, 30), W(662, 520, -30)] },
  { id: 2, key: 'mint', unlockLevel: 7, incomeMult: 2.25, accent: 0xffcc33, light: 0xfff0a0, fieldTint: 0x140f1c,
    bumpers: [W(58, 420, 30), W(662, 420, -30), W(58, 720, 30), W(662, 720, -30)] },
  { id: 3, key: 'vault', unlockLevel: 10, incomeMult: 3.5, accent: 0xc8d0dc, light: 0xffffff, fieldTint: 0x0a0d14,
    bumpers: [W(58, 600, 35, 80), W(662, 600, -35, 80), P(187, 320), P(533, 320)] },
  { id: 4, key: 'lab', unlockLevel: 13, incomeMult: 5, accent: 0x2ee8c8, light: 0xd0fff6, fieldTint: 0x07161c,
    bumpers: [W(58, 470, 30), W(662, 470, -30), W(58, 800, 30), W(662, 800, -30), P(302, 320), P(418, 320)] },
  { id: 5, key: 'cyber', unlockLevel: 16, incomeMult: 7.5, accent: 0xff3dd8, light: 0x2ee8ff, fieldTint: 0x0d0818,
    bumpers: [W(58, 420, 30), W(662, 420, -30), W(58, 650, 30), W(662, 650, -30), W(58, 880, 30), W(662, 880, -30)] },
  { id: 6, key: 'space', unlockLevel: 19, incomeMult: 11, accent: 0xff9a2e, light: 0x9fb4ff, fieldTint: 0x04060f,
    bumpers: [W(58, 560, 32, 80), W(662, 560, -32, 80), P(187, 320), P(533, 320), P(360, 325, 7)] },
  { id: 7, key: 'quantum', unlockLevel: 22, incomeMult: 17, accent: 0xa36cff, light: 0x2ee8ff, fieldTint: 0x0a0518,
    bumpers: [W(58, 420, 30), W(662, 420, -30), W(58, 720, 30), W(662, 720, -30), P(245, 320), P(475, 320), P(130, 920, 8), P(590, 920, 8)] },
];
