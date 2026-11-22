#!/usr/bin/env node
/**
 * Deploy AveroVerse to Cloudflare — one script, every entry point.
 *
 * Gitea Actions, GitHub Actions and a human laptop all call this file, so the
 * deploy sequence exists once: verify → migrate → build web → deploy api →
 * deploy jobs. A CI YAML that re-implements those steps is a CI YAML that
 * silently drifts from what a human does by hand.
 *
 * Usage:
 *   node scripts/deploy.mjs                        # full deploy
 *   node scripts/deploy.mjs --game-mode=free-safe   # never bills
 *   node scripts/deploy.mjs --skip-migrations
 *   node scripts/deploy.mjs --skip-verify
 *   node scripts/deploy.mjs --dry-run               # preflight only, no network
 *
 * Auth (either works, wrangler decides):
 *   pnpm exec wrangler login                      # OAuth, local development
 *   CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID  # CI / headless
 *
 * Environment:
 *   GAME_MODE              full | free-safe (flag wins)
 *   SKIP_MIGRATIONS        "true" to skip D1 migrations
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';
const PNPM = IS_WINDOWS ? 'pnpm.cmd' : 'pnpm';
const GAME_MODES = ['full', 'free-safe'];

/** Values that ship in the repo and must be replaced before a real deploy. */
const PLACEHOLDERS = [
  { value: '00000000-0000-4000-8000-000000000000', what: 'D1 database_id' },
  { value: '00000000000000000000000000000000', what: 'KV namespace id' },
];

const CONFIG_FILES = ['apps/api/wrangler.jsonc', 'apps/jobs/wrangler.jsonc'];

function log(message) {
  console.log(`\n[deploy] ${message}`);
}

function parseArgs(argv) {
  const envMode = process.env.GAME_MODE?.trim();
  const options = {
    gameMode: envMode && envMode.length > 0 ? envMode : 'full',
    dryRun: false,
    skipVerify: false,
    skipMigrations: process.env.SKIP_MIGRATIONS === 'true',
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--skip-verify') options.skipVerify = true;
    else if (arg === '--skip-migrations') options.skipMigrations = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('--game-mode=')) options.gameMode = arg.slice('--game-mode='.length);
    else throw new Error(`unknown argument: ${arg}`);
  }

  if (!GAME_MODES.includes(options.gameMode)) {
    throw new Error(
      `--game-mode must be one of ${GAME_MODES.join(' | ')}, got "${options.gameMode}"`,
    );
  }

  return options;
}

function printHelp() {
  console.log(`AveroVerse deploy

  node scripts/deploy.mjs [options]

Options
  --game-mode=<full|free-safe>  Runtime cost mode written into both Workers (default: $GAME_MODE or full)
  --skip-migrations             Do not apply D1 migrations
  --skip-verify                 Do not run typecheck + lint + test before deploying
  --dry-run                     Validate configuration and toolchain only; touch nothing
  -h, --help                    This text

Required environment (not needed with --dry-run)
  CLOUDFLARE_API_TOKEN          optional: API token with Workers Scripts:Edit + D1:Edit
  CLOUDFLARE_ACCOUNT_ID         optional: account id (required together with the token)

  Không có token vẫn deploy được nếu đã chạy: pnpm exec wrangler login
`);
}

/**
 * Run a command with no shell in between.
 *
 * `shell: true` on Windows is how most scripts "solve" `.cmd` resolution, and it
 * is also how arguments get re-interpreted (and how Node's DEP0190 fires). This
 * runner never uses a shell for POSIX/Wrangler, and only uses `cmd.exe /c` — with
 * pre-quoted tokens — as the documented fallback for pnpm on Windows.
 */
function runExec(command, args, options = {}) {
  const label = [command, ...args].join(' ');
  log(label);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...options.env },
  });

  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${label} exited with code ${result.status}`);
}

function quoteToken(token) {
  return /[\s"]/.test(token) ? `"${token.replaceAll('"', '\\"')}"` : token;
}

/**
 * pnpm, resolved without a shell wherever possible:
 *   1. inside a pnpm script, `npm_execpath` points at pnpm.cjs → run it with node;
 *   2. otherwise fall back to `cmd.exe /d /s /c` on Windows (quoted tokens) or
 *      direct exec on POSIX.
 */
function runPnpm(args, options = {}) {
  const execPath = process.env.npm_execpath;
  if (execPath && /pnpm/i.test(execPath)) {
    return runExec(process.execPath, [execPath, ...args], options);
  }
  if (IS_WINDOWS) {
    const commandLine = [PNPM, ...args].map(quoteToken).join(' ');
    return runExec(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', commandLine], options);
  }
  return runExec('pnpm', args, options);
}

/** Wrangler's JS entry point, executed by node so no binary shim is involved. */
const WRANGLER_BIN = join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

function runWrangler(args, options = {}) {
  if (existsSync(WRANGLER_BIN)) {
    return runExec(process.execPath, [WRANGLER_BIN, ...args], options);
  }
  return runPnpm(['exec', 'wrangler', ...args], options);
}

/** Configuration problems that would produce a deploy pointing at nothing. */
function configProblems() {
  const problems = [];

  for (const relative of CONFIG_FILES) {
    const text = readFileSync(join(ROOT, relative), 'utf8');
    for (const placeholder of PLACEHOLDERS) {
      if (text.includes(placeholder.value)) {
        problems.push(`${relative}: ${placeholder.what} vẫn là placeholder ${placeholder.value}`);
      }
    }
    if (!text.includes('"database_name"')) {
      problems.push(`${relative}: không thấy cấu hình D1 (database_name)`);
    }
  }

  return problems;
}

/**
 * Auth preflight.
 *
 * Wrangler supports two authentication paths — an OAuth login on a developer
 * machine and an API token in CI — so the script asks wrangler instead of
 * demanding one specific environment variable. A deploy that fails at the first
 * `wrangler deploy` after three minutes of tests is a worse failure mode.
 */
function authProblems() {
  const args = ['whoami'];
  const result = existsSync(WRANGLER_BIN)
    ? spawnSync(process.execPath, [WRANGLER_BIN, ...args], { cwd: ROOT, encoding: 'utf8' })
    : spawnSync(PNPM, ['exec', 'wrangler', ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        shell: IS_WINDOWS,
      });

  if (result.status === 0) return [];

  const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(-2)
    .join(' ');

  return [
    `chưa đăng nhập Cloudflare — chạy \`pnpm exec wrangler login\` hoặc đặt CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID${detail ? ` (${detail})` : ''}`,
  ];
}

function reportProblems(problems) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  log(`mode=${options.gameMode} dryRun=${options.dryRun} migrations=${!options.skipMigrations}`);

  // Preflight: a wrong resource id must fail here, not halfway through a deploy
  // with the API already updated and the jobs Worker still on the old version.
  const problems = configProblems();
  if (!options.dryRun) problems.push(...authProblems());

  if (problems.length > 0) {
    console.error(`\n[deploy] cấu hình chưa sẵn sàng (${problems.length} vấn đề):`);
    reportProblems(problems);
    console.error('\nXem docs/deploy.md để tạo tài nguyên và điền id thật vào wrangler.jsonc.');
    process.exitCode = 1;
    return;
  }

  log('cấu hình hợp lệ');

  if (options.dryRun) {
    // Preflight also proves the two tools the real deploy depends on resolve in
    // this environment (local shell, CI runner, Windows vs Linux).
    runPnpm(['--version']);
    runWrangler(['--version']);
    runExec(process.execPath, ['scripts/ensure-web-dist.mjs']);
    log('dry-run xong: chưa deploy gì cả');
    return;
  }

  if (!options.skipVerify) {
    runPnpm(['verify']);
  } else {
    log('bỏ qua verify (--skip-verify)');
  }

  runExec(process.execPath, ['scripts/ensure-web-dist.mjs']);
  runPnpm(['--filter', '@averoverse/web', 'build']);

  if (options.skipMigrations) {
    log('bỏ qua D1 migrations (--skip-migrations)');
  } else {
    runWrangler(['d1', 'migrations', 'apply', 'DB', '--remote'], {
      cwd: join(ROOT, 'apps/api'),
    });
  }

  // Deploy api first: it owns the Durable Object migrations recorded in
  // wrangler.jsonc. Jobs only consumes queues, so it can follow safely.
  runWrangler(['deploy', '--var', `GAME_MODE:${options.gameMode}`], {
    cwd: join(ROOT, 'apps/api'),
  });
  runWrangler(['deploy', '--var', `GAME_MODE:${options.gameMode}`], {
    cwd: join(ROOT, 'apps/jobs'),
  });

  log('deploy xong');
  console.log(`
  Kiểm tra:
    curl -s <worker-url>/api/health
    curl -s <worker-url>/api/config        # xem gameMode + feature flag thật

  Rollback:
    (cd apps/api && pnpm exec wrangler rollback)
    (cd apps/jobs && pnpm exec wrangler rollback)

  D1 migration không tự rollback — mỗi migration phải tương thích ngược.
`);
}

try {
  main();
} catch (error) {
  console.error(`\n[deploy] thất bại: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
