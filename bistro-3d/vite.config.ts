import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * @file bistro-3d/vite.config.ts
 * @brief Vite config for AveroVerse Bistro 3D (Isometric Cozy Low-Poly Web client).
 */
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/bistro3d/' : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@averoverse-shared': path.resolve(__dirname, '../shared'),
      '@averoverse-restaurant': path.resolve(__dirname, '../src/restaurant/restaurantEngine.ts'),
      '@averoverse-spatial': path.resolve(__dirname, '../src/restaurant/bistroSpatialEngine.ts'),
      '@averoverse-market': path.resolve(__dirname, '../src/market/marketEngine.ts'),
      '@averoverse-music': path.resolve(__dirname, '../music'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand', 'lucide-react'],
          'vendor-three': ['three'],
        },
      },
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: ['..'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        ws: true,
      },
    },
  },
}));
