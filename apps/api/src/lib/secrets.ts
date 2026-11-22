/**
 * Secrets are invisible to `wrangler types`.
 *
 * `wrangler secret put` values live in the account, not in `wrangler.jsonc`, so
 * the generated `Env` interface only knows them when a developer happens to have
 * them in `.dev.vars` — which would make typechecking depend on local files.
 * They are read through one narrow, optional accessor instead, so the type is
 * the same everywhere and "missing secret" stays a runtime state the code has to
 * handle rather than a compile-time lie.
 */
export interface EnvSecrets {
  SESSION_SECRET?: string;
  TURNSTILE_SECRET?: string;
  ADMIN_TOKEN?: string;
}

export function readSecrets(env: Env): EnvSecrets {
  return env as unknown as EnvSecrets;
}
