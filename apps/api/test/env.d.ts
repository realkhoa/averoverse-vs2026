/**
 * Test-only bindings injected by `vitest.config.ts`.
 *
 * Kept out of `src/bindings.d.ts` on purpose: production code must never see a
 * binding that only exists in tests. Both interfaces are augmented because the
 * Worker receives the global `Env` while `cloudflare:test` exposes
 * `Cloudflare.Env`.
 */
interface Env {
  TEST_MIGRATIONS: Array<{ name: string; queries: string[] }>;
}

declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: Array<{ name: string; queries: string[] }>;
  }
}
