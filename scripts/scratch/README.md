# Scratch Utilities Registry (`scripts/scratch/`)

## 1. Overview & Purpose
Repository-local diagnostic and exploratory TypeScript scripts executed via the embedded or host Bun runtime (`bun run scripts/scratch/<script-name>.ts`). Per AveroVerse workspace conventions, zero temporary scripts are stored outside the repository.

## 2. Prerequisites & Dependencies
- **Runtime:** Bun `>= 1.3` (`bun` on `PATH` or `runtime/bun.exe`).
- **Network Access:** Required only when probing public third-party endpoints (`probe-stock-feeds.ts`).

## 3. CLI Options & Arguments Reference
| Script | Purpose | Arguments / Flags |
| :--- | :--- | :--- |
| `probe-stock-feeds.ts` | Benchmarks latency and HTTP status of open Vietnamese stock news JSON/RSS endpoints with strict `2.5s` timeout. | None (uses built-in target list). |
| `export-species-base-stats.ts` | Generates compact `src/pokemon/speciesBaseStatsStatic.json` (`[hp, atk, def, spa, spd, spe]`) from `src/pokemon/pokedexStatic.json`. | None (reads/writes workspace `src/pokemon/`). |

## 4. Usage Examples
```powershell
bun run scripts/scratch/probe-stock-feeds.ts
bun run scripts/scratch/export-species-base-stats.ts
```

## 5. Output Structure & Schema
Each probed endpoint prints one diagnostic line formatted as:
```text
[<HTTP_STATUS|ERR>] <elapsedMs>ms | <Feed Name> | len=<bytes> | <first 140 chars>
```

## 6. Troubleshooting & Edge Cases
- Endpoints returning `403` (Cloudflare bot challenge) or `401` (auth required) are reported verbatim without bypassing security checks.
- Strict `AbortSignal.timeout(2500)` guarantees probes terminate within 3 seconds even when upstream servers hang.
