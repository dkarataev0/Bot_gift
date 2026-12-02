import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: 'es2019',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    sourcemap: false,
    rollupOptions: {
      output: { manualChunks: { phaser: ['phaser'] } },
    },
  },
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    {
      name: 'yandex-sdk-tag',
      transformIndexHtml(html: string) {
        // The real SDK is only referenced in the Yandex build (relative /sdk.js as documented).
        return html.replace('<!--YANDEX_SDK-->', mode === 'yandex' ? '<script src="/sdk.js"></script>' : '');
      },
    },
  ],
  server: { host: true, port: 5173 },
}));
