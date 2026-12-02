import { createInitialState, progressScore, SAVE_VERSION, type GameState } from '../core/state';
import type { PlatformSDK } from '../sdk/types';

const LOCAL_KEYS = ['cf_save_a', 'cf_save_b'];

interface Envelope {
  v: number;
  seq: number;
  at: number;
  sum: string;
  data: GameState;
}

/** FNV-1a checksum of the payload (detects truncated / hand-edited saves). */
export function checksum(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function serialize(state: GameState): string {
  const data = JSON.stringify(state);
  return JSON.stringify({ v: SAVE_VERSION, seq: state.saveSeq, at: state.savedAt, sum: checksum(data), data: JSON.parse(data) });
}

/** Migrations from older save versions. Each step mutates a plain object. */
const MIGRATIONS: Record<number, (d: any) => void> = {
  1: (d) => {
    // v1 had no skins / purchases.tokens
    d.skins ??= { owned: ['standard'], active: 'standard' };
    d.purchases ??= {};
    d.purchases.tokens ??= [];
  },
  2: (d) => {
    // v2 stored boosts as absolute timestamps; convert to remaining ms
    if (d.boosts && typeof d.boosts.income === 'number' && d.boosts.income > 1e12) {
      const now = Date.now();
      for (const k of Object.keys(d.boosts)) d.boosts[k] = Math.max(0, d.boosts[k] - now);
    }
    d.saveSeq ??= 0;
  },
};

/** Deep-merge loaded data over defaults so new fields always exist. */
function withDefaults(d: any): GameState {
  const base = createInitialState(d?.savedAt ?? Date.now()) as any;
  const merge = (dst: any, src: any) => {
    for (const k of Object.keys(src)) {
      const v = src[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && dst[k] && typeof dst[k] === 'object' && !Array.isArray(dst[k])) merge(dst[k], v);
      else if (v !== undefined && v !== null) dst[k] = v;
    }
  };
  merge(base, d);
  return base as GameState;
}

function sane(s: GameState): boolean {
  return (
    Number.isFinite(s.money) && s.money >= 0 &&
    Number.isFinite(s.gems) && s.gems >= 0 &&
    Array.isArray(s.coins) && Array.isArray(s.platforms) &&
    s.level >= 1 && s.level <= 99 &&
    s.coins.every((c) => Number.isInteger(c.tier) && c.tier >= 0 && c.tier < 15)
  );
}

export function deserialize(raw: string | null | undefined): GameState | null {
  if (!raw) return null;
  try {
    const env = JSON.parse(raw) as Envelope;
    if (!env || typeof env !== 'object' || !env.data) return null;
    const payload = JSON.stringify(env.data);
    if (env.sum && checksum(payload) !== env.sum) {
      console.warn('[save] checksum mismatch');
      return null;
    }
    const d: any = env.data;
    let v = env.v ?? 1;
    if (v > SAVE_VERSION) {
      console.warn('[save] save from a newer version; loading with defaults');
    }
    while (v < SAVE_VERSION) {
      MIGRATIONS[v]?.(d);
      v++;
    }
    d.version = SAVE_VERSION;
    const st = withDefaults(d);
    // fix ids
    const maxId = Math.max(0, ...st.coins.map((c) => c.id), ...st.platforms.map((p) => p.id));
    if (st.nextId <= maxId) st.nextId = maxId + 1;
    return sane(st) ? st : null;
  } catch (e) {
    console.warn('[save] corrupted', e);
    return null;
  }
}

export function pickBest(a: GameState | null, b: GameState | null): GameState | null {
  if (!a) return b;
  if (!b) return a;
  const sa = progressScore(a), sb = progressScore(b);
  if (Math.abs(sa - sb) > 1e-6) return sa > sb ? a : b;
  if (a.saveSeq !== b.saveSeq) return a.saveSeq > b.saveSeq ? a : b;
  return a.savedAt >= b.savedAt ? a : b;
}

export class SaveService {
  private slot = 0;
  private cloudTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCloud = 0;
  /** Cloud writes are disabled until the initial load finished, so a fresh state never overwrites cloud progress. */
  private cloudReady = false;
  lastError: string | null = null;

  constructor(private sdk: PlatformSDK, private getState: () => GameState, private now: () => number = () => Date.now()) {}

  loadLocal(): GameState | null {
    let best: GameState | null = null;
    for (const k of LOCAL_KEYS) {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(k);
      } catch {
        /* storage blocked */
      }
      best = pickBest(best, deserialize(raw));
    }
    return best;
  }

  async loadCloud(): Promise<GameState | null> {
    try {
      return deserialize(await this.sdk.cloudLoad());
    } catch (e) {
      console.warn('[save] cloud load failed', e);
      this.lastError = 'cloud';
      return null;
    }
  }

  /** Loads local + cloud and returns the most advanced valid save. */
  async load(): Promise<{ state: GameState; source: 'local' | 'cloud' | 'new' }> {
    const local = this.loadLocal();
    const cloud = await this.loadCloud();
    this.cloudReady = true;
    const best = pickBest(local, cloud);
    if (!best) return { state: createInitialState(this.now()), source: 'new' };
    return { state: best, source: best === cloud && cloud !== local ? 'cloud' : 'local' };
  }

  saveLocal(): void {
    const st = this.getState();
    st.saveSeq++;
    st.savedAt = this.now();
    st.lastSeen = this.now();
    const raw = serialize(st);
    try {
      localStorage.setItem(LOCAL_KEYS[this.slot], raw);
      this.slot = 1 - this.slot;
    } catch (e) {
      this.lastError = 'local';
      console.warn('[save] local save failed', e);
    }
  }

  /** Saves locally now and schedules a (rate-limited) cloud write. */
  save(important = false, flush = false): void {
    this.saveLocal();
    if (!this.cloudReady) return;
    if (flush) {
      void this.saveCloud(true);
      return;
    }
    const minGap = important ? 4000 : 30_000;
    const wait = Math.max(0, this.lastCloud + minGap - this.now());
    if (this.cloudTimer) return;
    this.cloudTimer = setTimeout(() => {
      this.cloudTimer = null;
      void this.saveCloud(false);
    }, wait);
  }

  async saveCloud(flush: boolean): Promise<boolean> {
    if (!this.cloudReady) return false;
    this.lastCloud = this.now();
    try {
      return await this.sdk.cloudSave(serialize(this.getState()), flush);
    } catch (e) {
      this.lastError = 'cloud';
      console.warn('[save] cloud save failed', e);
      return false;
    }
  }

  wipe(): void {
    for (const k of LOCAL_KEYS) localStorage.removeItem(k);
  }
}
