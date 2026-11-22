/**
 * Workers Static Assets requires the configured directory to exist at config
 * parse time. The directory is a build artefact, so make sure it exists before
 * `wrangler dev` / `wrangler deploy --dry-run` on a fresh clone.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const distUrl = new URL('../apps/web/dist', import.meta.url);
mkdirSync(fileURLToPath(distUrl), { recursive: true });
