import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/**
 * Worker tests run inside workerd through Miniflare, not in Node.
 *
 * The value of that is concrete: Durable Object hibernation, SQLite-backed DO
 * storage, alarms, D1 migrations and Queue producers only exist in the real
 * runtime, so a fake-runtime test would assert nothing about production.
 */
const migrations = await readD1Migrations('../../packages/db/migrations');

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          ENVIRONMENT: 'local',
          GAME_MODE: 'free-safe',
          ALLOWED_ORIGINS: 'http://localhost:5173',
          ASSETS_BASE_URL: '',
          SESSION_SECRET: 'test-session-secret-at-least-32-chars-long',
          ADMIN_TOKEN: 'test-admin-token',
          // Pinned empty on purpose: a developer's local `.dev.vars` may contain
          // a real Turnstile secret, and tests must not start calling the live
          // siteverify endpoint because of it.
          TURNSTILE_SECRET: '',
          TEST_MIGRATIONS: migrations,
        },
      },
    }),
  ],
  test: {
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.ts'],
  },
});
