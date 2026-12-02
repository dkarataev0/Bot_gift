import { NullSDK } from './NullSDK';
import type { PlatformSDK } from './types';
import { YandexSDK } from './YandexSDK';

export const IS_YANDEX_BUILD = import.meta.env.MODE === 'yandex';

function loadScript(src: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    const t = setTimeout(() => reject(new Error('sdk timeout')), timeoutMs);
    s.onload = () => {
      clearTimeout(t);
      resolve();
    };
    s.onerror = () => {
      clearTimeout(t);
      reject(new Error('sdk load error'));
    };
    document.head.appendChild(s);
  });
}

/**
 * Picks the platform implementation.
 *  - Yandex build: real SDK from relative /sdk.js; on failure -> NullSDK (no ads, no purchases, local saves).
 *  - Web/dev build: MockSDK (dynamically imported so it is tree-shaken from the Yandex bundle).
 */
export async function createSDK(): Promise<PlatformSDK> {
  const params = new URLSearchParams(location.search);
  if (import.meta.env.MODE === 'yandex') {
    try {
      if (!window.YaGames) await loadScript('/sdk.js', 8000);
      const sdk = new YandexSDK();
      await sdk.init();
      return sdk;
    } catch (e) {
      console.warn('[sdk] Yandex SDK unavailable, running offline', e);
      const n = new NullSDK();
      return n;
    }
  }
  if (params.get('mockSdk') === 'fail') {
    console.warn('[sdk] simulated SDK failure');
    return new NullSDK();
  }
  if (import.meta.env.MODE !== 'yandex') {
    // statically removed from the Yandex build
    const { MockSDK } = await import('./MockSDK');
    const sdk = new MockSDK();
    await sdk.init();
    return sdk;
  }
  return new NullSDK();
}

export type { PlatformSDK } from './types';
