# @averoverse/db

Single source of truth for the D1 schema. Two kinds of artefacts live here:

```
migrations/0001_init.sql   → applied by `wrangler d1 migrations apply`
src/rows.ts                → TypeScript row shapes, imported by apps/api and apps/jobs
```

## Why the schema lives outside the Worker

`wrangler.jsonc` in `apps/api` points `migrations_dir` at this folder:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "averoverse-db",
    "database_id": "<uuid>",
    "migrations_dir": "../../packages/db/migrations"
  }
]
```

So the schema has exactly one home and both Workers read the same shapes.

## Add a migration

Never edit an applied file. Add `0002_<what>.sql`, then:

```bash
pnpm db:migrate:local     # local D1 (miniflare)
pnpm db:migrate:remote    # the real database
```

## What deliberately does not live in D1

Per-player save state. A save is written on every harvest/click, and D1 bills
row writes; a Durable Object with SQLite storage bills the same operation as a
row write but keeps the player's data next to the worker that mutates it, with
strong serialisation. D1 keeps the cross-player read model instead:
identity, seasons, leaderboard, audit trail and queue idempotency receipts.
