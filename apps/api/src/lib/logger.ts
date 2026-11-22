/**
 * The canonical logger lives in `@averoverse/observability` so that `apps/api`
 * and `apps/jobs` cannot drift apart. This module only re-exports it, keeping
 * the import path stable inside the Worker.
 */
export * from '@averoverse/observability';
