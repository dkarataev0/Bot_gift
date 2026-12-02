import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, SAVE_VERSION } from '../../src/core/state';
import { checksum, deserialize, pickBest, SaveService, serialize } from '../../src/services/SaveService';
import type { PlatformSDK } from '../../src/sdk/types';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

beforeEach(() => {
  (globalThis as any).localStorage = new MemStorage();
});

function fakeSdk(cloud: string | null = null): PlatformSDK & { cloud: string | null } {
  const sdk: any = {
    cloud,
    async cloudLoad() { return sdk.cloud; },
    async cloudSave(d: string) { sdk.cloud = d; return true; },
  };
  return sdk;
}

describe('serialization', () => {
  it('round-trips state', () => {
    const s = createInitialState(123);
    s.money = 4242;
    const back = deserialize(serialize(s))!;
    expect(back.money).toBe(4242);
    expect(back.version).toBe(SAVE_VERSION);
  });
  it('detects tampering via checksum', () => {
    const raw = serialize(createInitialState(1));
    const env = JSON.parse(raw);
    env.data.money = 1e30;
    expect(deserialize(JSON.stringify(env))).toBeNull();
  });
  it('rejects garbage', () => {
    expect(deserialize('{not json')).toBeNull();
    expect(deserialize('')).toBeNull();
    expect(deserialize('{"v":3}')).toBeNull();
  });
  it('migrates v1 saves (adds missing fields)', () => {
    const d: any = createInitialState(5);
    delete d.skins;
    delete d.purchases.tokens;
    d.money = 77;
    const payload = JSON.stringify(d);
    const raw = JSON.stringify({ v: 1, seq: 0, at: 5, sum: checksum(payload), data: d });
    const s = deserialize(raw)!;
    expect(s.money).toBe(77);
    expect(s.skins.active).toBe('standard');
    expect(s.purchases.tokens).toEqual([]);
  });
  it('rejects insane values', () => {
    const d: any = createInitialState(5);
    d.money = -5;
    const payload = JSON.stringify(d);
    expect(deserialize(JSON.stringify({ v: SAVE_VERSION, sum: checksum(payload), data: d }))).toBeNull();
  });
});

describe('conflict resolution', () => {
  it('prefers more progress over newer timestamp', () => {
    const a = createInitialState(1);
    a.lifetimeEarned = 1e9;
    a.savedAt = 1;
    const b = createInitialState(2);
    b.savedAt = 999;
    expect(pickBest(a, b)).toBe(a);
  });
});

describe('SaveService', () => {
  it('falls back to the second local slot if one is corrupted', async () => {
    const st = createInitialState(1);
    st.money = 555;
    const svc = new SaveService(fakeSdk(), () => st, () => 1000);
    svc.saveLocal();
    svc.saveLocal();
    localStorage.setItem('cf_save_a', 'corrupted!!');
    const { state } = await svc.load();
    expect(state.money).toBe(555);
  });
  it('does not overwrite cloud progress with a fresh state before loading', async () => {
    const rich = createInitialState(1);
    rich.lifetimeEarned = 1e12;
    rich.level = 10;
    const sdk = fakeSdk(serialize(rich));
    let current = createInitialState(2);
    const svc = new SaveService(sdk, () => current, () => 1000);
    const spy = vi.spyOn(sdk, 'cloudSave');
    await svc.saveCloud(true); // before load -> refused
    expect(spy).not.toHaveBeenCalled();
    const { state, source } = await svc.load();
    expect(source).toBe('cloud');
    expect(state.level).toBe(10);
    current = state;
    expect(await svc.saveCloud(true)).toBe(true);
  });
  it('survives cloud errors', async () => {
    const sdk: any = { cloudLoad: async () => { throw new Error('net'); }, cloudSave: async () => { throw new Error('net'); } };
    const svc = new SaveService(sdk, () => createInitialState(1), () => 1);
    const { source } = await svc.load();
    expect(source).toBe('new');
    expect(await svc.saveCloud(false)).toBe(false);
  });
});
