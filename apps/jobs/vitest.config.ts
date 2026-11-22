import { defineConfig } from 'vitest/config';

/**
 * Pure unit tests in Node: the queue consumers and cron dispatch are deliberately
 * dependency-injected, so they need no workerd runtime. The Worker-side
 * integration tests live in `apps/api`, where the bindings and Durable Objects
 * actually exist.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
