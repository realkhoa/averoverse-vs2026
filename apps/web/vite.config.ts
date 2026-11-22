import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Dev server proxies the API and the websocket to `wrangler dev` on 8787, so
 * the browser always talks to one origin: no CORS in development, and cookies
 * behave exactly like they will in production where the Worker serves both the
 * assets and the API.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false },
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
});
