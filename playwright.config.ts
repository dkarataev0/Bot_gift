import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    launchOptions: { args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: [
    {
      command: 'npx vite build --mode web --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npx vite build --mode yandex --outDir dist-e2e-yandex && npx vite preview --outDir dist-e2e-yandex --port 4176 --strictPort',
      url: 'http://localhost:4176',
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
  projects: [
    { name: 'phone', testIgnore: /yandex\.spec/, use: { viewport: { width: 405, height: 720 } } },
    { name: 'yandex-build', testMatch: /yandex\.spec/, use: { baseURL: 'http://localhost:4176', viewport: { width: 405, height: 720 } } },
  ],
});
