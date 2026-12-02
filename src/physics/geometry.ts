import { FIELD, SLOTS } from '../config/layout';
import { LOCATIONS } from '../config/locations';
import { PLATFORM_TYPES, PLATFORM_THICKNESS } from '../config/platforms';

export interface Seg { x1: number; y1: number; x2: number; y2: number }

export function platformSegment(type: number, slot: number, angleDeg: number): Seg {
  const p = SLOTS[slot];
  const half = PLATFORM_TYPES[type].length / 2;
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(a) * half;
  const dy = Math.sin(a) * half;
  return { x1: p.x - dx, y1: p.y - dy, x2: p.x + dx, y2: p.y + dy };
}

function distPointSeg(px: number, py: number, s: Seg): number {
  const vx = s.x2 - s.x1, vy = s.y2 - s.y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - s.x1) * vx + (py - s.y1) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = s.x1 + vx * t, cy = s.y1 + vy * t;
  return Math.hypot(px - cx, py - cy);
}

function segsIntersect(a: Seg, b: Seg): boolean {
  const d = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d1 = d(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1);
  const d2 = d(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
  const d3 = d(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1);
  const d4 = d(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function segDistance(a: Seg, b: Seg): number {
  if (segsIntersect(a, b)) return 0;
  return Math.min(
    distPointSeg(a.x1, a.y1, b), distPointSeg(a.x2, a.y2, b),
    distPointSeg(b.x1, b.y1, a), distPointSeg(b.x2, b.y2, a),
  );
}

/**
 * Minimum clearance between platform surfaces / walls. Must exceed the coin
 * diameter (38) so a coin can never get wedged in a gap.
 */
export const MIN_CLEARANCE = 46;
export const WALL_CLEARANCE = 46;

export interface PlacementQuery { type: number; slot: number; angle: number; ignoreId?: number }

export function isPlacementValid(
  q: PlacementQuery,
  others: { id: number; type: number; slot: number; angle: number }[],
  location: number,
): boolean {
  const s = platformSegment(q.type, q.slot, q.angle);
  const half = PLATFORM_THICKNESS / 2;
  if (Math.min(s.x1, s.x2) - half < FIELD.left + WALL_CLEARANCE || Math.max(s.x1, s.x2) + half > FIELD.right - WALL_CLEARANCE) return false;
  for (const o of others) {
    if (o.id === q.ignoreId) continue;
    if (o.slot === q.slot) return false;
    if (segDistance(s, platformSegment(o.type, o.slot, o.angle)) < MIN_CLEARANCE + PLATFORM_THICKNESS) return false;
  }
  for (const b of LOCATIONS[location].bumpers) {
    if (b.kind === 'peg') {
      if (distPointSeg(b.x, b.y, s) < (b.r ?? 9) + half + MIN_CLEARANCE) return false;
    } else {
      const a = ((b.angle ?? 0) * Math.PI) / 180;
      const h = (b.len ?? 70) / 2;
      const bs = { x1: b.x - Math.cos(a) * h, y1: b.y - Math.sin(a) * h, x2: b.x + Math.cos(a) * h, y2: b.y + Math.sin(a) * h };
      if (segDistance(s, bs) < MIN_CLEARANCE + PLATFORM_THICKNESS) return false;
    }
  }
  return true;
}

/** Designed cascade used for automatic placement (slot index = row*5 + col). */
const PREFERRED: [number, number][] = [
  [7, -10], [11, 10], [13, -10], [17, 10], [21, -20], [23, 20], [1, -20], [3, 20],
  [27, -10], [15, 20], [19, -20], [25, 20], [29, -20], [5, 20], [9, -20],
];

/** Finds a free slot for a new platform: designed cascade first, then nearest valid spot. */
export function findFreeSlot(
  type: number,
  others: { id: number; type: number; slot: number; angle: number }[],
  location: number,
): { slot: number; angle: number } | null {
  for (const [slot, angle] of PREFERRED) {
    for (const a of [angle, -angle, 0]) {
      if (isPlacementValid({ type, slot, angle: a }, others, location)) return { slot, angle: a };
    }
  }
  const order = SLOTS.map((p, i) => ({ i, score: Math.abs(p.x - FIELD.spawnX) * 0.8 + (p.y - 370) * 0.35 + (i % 2) * 3 }))
    .sort((a, b) => a.score - b.score);
  for (const { i } of order) {
    const p = SLOTS[i];
    const pref = p.x < FIELD.spawnX ? [10, 20, 0, -10] : p.x > FIELD.spawnX ? [-10, -20, 0, 10] : [-10, 10, 0];
    for (const angle of pref) {
      if (isPlacementValid({ type, slot: i, angle }, others, location)) return { slot: i, angle };
    }
  }
  return null;
}
