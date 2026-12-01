/**
 * @file scripts/scratch/audit-and-move-overcap-to-pc.ts
 * @brief Audits all players in Cloudflare D1 (`pokemon_trainers`) and moves over-cap party Pokémon into PC Box.
 * @details Uses `wrangler d1 execute averoverse-db --remote --json` to inspect every trainer's `state_json`,
 *          computes their unlocked `getTrainerLevelCap`, and moves any party Pokémon exceeding that cap
 *          into `box` via `normalizeTrainerState`. Pass `--apply` to persist updates back to remote D1.
 */

import { execSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PokemonTrainerState } from '../../shared/types';
import { getTrainerLevelCap, normalizeTrainerState } from '../../src/pokemon/pokemonEngine';

interface TrainerRow {
  owner_id: string;
  username: string;
  display_name: string;
  state_json: string;
}

/**
 * @brief Executes a SQL query against remote D1 `averoverse-db` and parses JSON results.
 * @param sql SQL statement to execute.
 * @return Array of result rows from the first statement.
 * @throws Error if wrangler execution or JSON parsing fails.
 */
function queryRemoteD1<T>(sql: string): T[] {
  const escaped = sql.replace(/"/g, '\\"');
  const raw = execSync(`npx wrangler d1 execute averoverse-db --remote --json --command "${escaped}"`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(raw) as Array<{ results?: T[] }>;
  return parsed[0]?.results ?? [];
}

/**
 * @brief Escapes single quotes for SQL string literals.
 * @param val Raw string value.
 * @return SQL-safe single-quoted string content.
 */
function sqlEscape(val: string): string {
  return val.replace(/'/g, "''");
}

/**
 * @brief Main audit and migration entrypoint.
 * @return Exit code 0 on completion.
 */
function main(): void {
  const apply = process.argv.includes('--apply');
  console.log(`[1/2] Fetching all pokemon_trainers from remote D1 (mode: ${apply ? 'APPLY' : 'DRY-RUN'})...`);
  const rows = queryRemoteD1<TrainerRow>(
    'SELECT owner_id, username, display_name, state_json FROM pokemon_trainers ORDER BY username ASC',
  );
  console.log(`Found ${rows.length} trainer records.\n`);

  let updatedCount = 0;

  for (const row of rows) {
    let rawState: PokemonTrainerState;
    try {
      rawState = JSON.parse(row.state_json) as PokemonTrainerState;
    } catch {
      console.log(`- ${row.username}: [CORRUPT JSON] skipped`);
      continue;
    }

    const cap = getTrainerLevelCap(rawState);
    const overCap = (rawState.party ?? []).filter((m) => m.level > cap);
    const partySummary = (rawState.party ?? []).map((m) => `${m.name}(Lv.${m.level})`).join(', ') || '(empty)';

    console.log(
      `- ${row.username} (${row.owner_id}) | Cap: Lv.${cap} | Bosses: [${(rawState.defeatedBossZones ?? []).join(', ')}] | Party(${rawState.party?.length ?? 0}): ${partySummary} | Box: ${rawState.box?.length ?? 0}`,
    );

    if (overCap.length === 0) continue;

    // Move all over-cap Pokémon to PC Box (even if all party members are over-cap, user requested moving all high-level ones)
    const normalized = normalizeTrainerState(rawState);
    let finalState = normalized;
    const stillOver = finalState.party.filter((m) => m.level > cap);
    if (stillOver.length > 0) {
      const existingUids = new Set(finalState.box.map((m) => m.uid));
      const moved = stillOver.filter((m) => !existingUids.has(m.uid));
      finalState = {
        ...finalState,
        party: finalState.party.filter((m) => m.level <= cap),
        box: [...finalState.box, ...moved],
        activePartyIndex: 0,
      };
    }

    const movedNames = overCap.map((m) => `${m.name}(Lv.${m.level})`).join(', ');
    console.log(`  -> OVER-CAP DETECTED: moving [${movedNames}] to PC Box!`);

    if (apply) {
      const tmpSqlPath = resolve('scripts/scratch/.tmp-update-trainer.sql');
      const sql = `UPDATE pokemon_trainers SET state_json = '${sqlEscape(JSON.stringify(finalState))}', updated_at = '${new Date().toISOString()}' WHERE owner_id = '${sqlEscape(row.owner_id)}';\n`;
      writeFileSync(tmpSqlPath, sql, 'utf8');
      try {
        execSync(`npx wrangler d1 execute averoverse-db --remote --file "${tmpSqlPath}"`, {
          stdio: 'inherit',
        });
        updatedCount += 1;
      } finally {
        try {
          unlinkSync(tmpSqlPath);
        } catch {
          // Ignore cleanup error
        }
      }
    }
  }

  console.log(`\n[2/2] Done. ${apply ? `Updated ${updatedCount} trainer(s) in D1.` : 'Dry-run complete (pass --apply to write).'}`);
}

main();
