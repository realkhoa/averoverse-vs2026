import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeAll } from 'vitest';

/**
 * Apply the real D1 migrations once per test file.
 *
 * Testing against the migration files (instead of a hand-written test schema)
 * is what makes a migration error fail CI instead of production.
 */
beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});
