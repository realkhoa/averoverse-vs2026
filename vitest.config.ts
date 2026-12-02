import { configDefaults, defineConfig } from 'vitest/config';

/**
 * @file vitest.config.ts
 * @brief Root Vitest configuration isolating the standalone bistro-3d sub-app test suite.
 */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'bistro-3d/**'],
  },
});
