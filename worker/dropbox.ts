import type { AuthUser, DropboxFileItem } from '../shared/types';

/**
 * @file worker/dropbox.ts
 * @brief Authenticated 1-hour ephemeral file dropbox backed by Cloudflare R2 and D1 metadata with Cron purge.
 */

/** @brief Fixed 1-hour time-to-live for every uploaded Dropbox file (3,600,000 ms). */
export const DROPBOX_TTL_MS = 60 * 60_000;

/** @brief Maximum upload size per file (95 MiB, staying safely under Cloudflare's 100 MB request limit). */
export const MAX_DROPBOX_FILE_BYTES = 95 * 1024 * 1024;

/** @brief Maximum files cleaned up per batch query during lazy or cron purge. */
const DROPBOX_PURGE_BATCH = 100;

interface DropboxFileRow {
  id: string;
  owner_id: string;
  owner_username: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  r2_key: string;
  created_at_ms: number;
  expires_at_ms: number;
  pin_code?: string | null;
}

let dropboxSchemaInitialized = false;

/**
 * @brief Ensures the `dropbox_files` D1 metadata table and optional `pin_code` column exist idempotently.
 * @param db Cloudflare D1 database binding.
 */
export async function ensureDropboxSchema(db: D1Database): Promise<void> {
  if (dropboxSchemaInitialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS dropbox_files (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          owner_username TEXT NOT NULL,
          file_name TEXT NOT NULL,
          content_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          r2_key TEXT NOT NULL,
          created_at_ms INTEGER NOT NULL,
          expires_at_ms INTEGER NOT NULL,
          pin_code TEXT
        )`,
      )
      .run();
    try {
      await db.prepare('ALTER TABLE dropbox_files ADD COLUMN pin_code TEXT').run();
    } catch {
      // Column already present on freshly created tables
    }
    dropboxSchemaInitialized = true;
  } catch {
    // Allow retry on transient failures
  }
}

/**
 * @brief Sanitizes an uploaded filename by stripping directories, quotes, and control characters.
 * @param raw Raw filename supplied by client header or form data.
 * @return Safe normalized filename limited to 140 characters.
 */
export function sanitizeDropboxFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'file.bin';
  const cleaned = base.replace(/[\x00-\x1f"<>|:*?]/g, '_').trim();
  if (!cleaned) return 'upload.bin';
  return cleaned.slice(0, 140);
}

/**
 * @brief Computes a WebCrypto HMAC-SHA256 hex digest for expiring share/download links.
 * @param message Payload to authenticate.
 * @param secret Signing secret.
 * @return Hexadecimal signature string.
 */
async function hmacHex(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @brief Creates a signed expiring download URL path valid strictly up to the file's 1-hour TTL.
 * @param fileId Unique file ID.
 * @param expiresAtMs Exact expiration epoch milliseconds.
 * @param secret HMAC signing secret.
 * @return Signed relative API path with expiry and HMAC query parameters.
 */
export async function buildSignedDropboxUrl(
  fileId: string,
  expiresAtMs: number,
  secret: string,
): Promise<string> {
  const sig = await hmacHex(`dropbox:${fileId}:${expiresAtMs}`, secret);
  return `/api/dropbox/download/${encodeURIComponent(fileId)}?exp=${expiresAtMs}&sig=${sig}`;
}

/**
 * @brief Verifies an expiring download URL signature against file ID, timestamp, and secret.
 * @param fileId File identifier.
 * @param expiresAtMs Claimed expiration timestamp in ms.
 * @param sig Hex signature from query string.
 * @param secret HMAC signing secret.
 * @param now Current clock timestamp in ms.
 * @return True if signature is authentic and unexpired.
 */
export async function verifyDropboxDownloadSig(
  fileId: string,
  expiresAtMs: number,
  sig: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now || !sig) return false;
  const expected = await hmacHex(`dropbox:${fileId}:${expiresAtMs}`, secret);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * @brief Permanently removes expired Dropbox objects from both Cloudflare R2 and D1 metadata.
 * @param db Cloudflare D1 database binding.
 * @param bucket Cloudflare R2 bucket binding (`DROPBOX_BUCKET`).
 * @param now Current timestamp in milliseconds.
 * @return Count and keys of purged expired objects.
 */
export async function purgeExpiredDropboxFiles(
  db: D1Database,
  bucket: R2Bucket | undefined,
  now = Date.now(),
): Promise<{ readonly purgedCount: number; readonly keys: readonly string[] }> {
  await ensureDropboxSchema(db);
  const res = await db
    .prepare('SELECT id, r2_key FROM dropbox_files WHERE expires_at_ms <= ?1 LIMIT ?2')
    .bind(now, DROPBOX_PURGE_BATCH)
    .all<{ id: string; r2_key: string }>();

  const rows = res.results ?? [];
  if (rows.length === 0) return { purgedCount: 0, keys: [] };

  const keys = rows.map((r) => r.r2_key);
  if (bucket) {
    try {
      await bucket.delete(keys);
    } catch {
      await Promise.allSettled(keys.map((k) => bucket.delete(k)));
    }
  }

  for (const row of rows) {
    await db.prepare('DELETE FROM dropbox_files WHERE id = ?1').bind(row.id).run();
  }

  return { purgedCount: rows.length, keys };
}

/**
 * @brief Lists active (non-expired) Dropbox files uploaded by the authenticated owner after cleaning expired entries.
 * @param db Cloudflare D1 database binding.
 * @param bucket Cloudflare R2 bucket binding.
 * @param ownerId Authenticated user ID.
 * @param secret Signing secret for download links.
 * @param now Current clock timestamp in milliseconds.
 * @return Array of {@link DropboxFileItem} sorted newest first.
 */
export async function listUserDropboxFiles(
  db: D1Database,
  bucket: R2Bucket | undefined,
  ownerId: string,
  secret: string,
  now = Date.now(),
): Promise<DropboxFileItem[]> {
  await purgeExpiredDropboxFiles(db, bucket, now);
  const res = await db
    .prepare(
      `SELECT id, owner_id, owner_username, file_name, content_type, size_bytes, r2_key, created_at_ms, expires_at_ms, pin_code
       FROM dropbox_files
       WHERE owner_id = ?1 AND expires_at_ms > ?2
       ORDER BY created_at_ms DESC`,
    )
    .bind(ownerId, now)
    .all<DropboxFileRow>();

  const rows = res.results ?? [];
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      ownerId: row.owner_id,
      ownerUsername: row.owner_username,
      fileName: row.file_name,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      createdAt: new Date(row.created_at_ms).toISOString(),
      expiresAt: new Date(row.expires_at_ms).toISOString(),
      expiresAtMs: row.expires_at_ms,
      remainingSeconds: Math.max(0, Math.ceil((row.expires_at_ms - now) / 1000)),
      downloadUrl: await buildSignedDropboxUrl(row.id, row.expires_at_ms, secret),
      hasPin: Boolean(row.pin_code),
    })),
  );
}

/**
 * @brief Uploads one file into Cloudflare R2 (`DROPBOX_BUCKET`) with an exact 1-hour expiration in D1.
 * @param db Cloudflare D1 database binding.
 * @param bucket Cloudflare R2 bucket binding.
 * @param user Verified authenticated user.
 * @param rawFileName Requested filename.
 * @param contentType MIME type string.
 * @param bytes Uploaded binary bytes buffer.
 * @param sizeBytes Byte count.
 * @param secret HMAC secret for generating signed download link and optional PIN digest.
 * @param now Current clock timestamp in ms.
 * @param rawPin Optional 4-8 digit access PIN protecting download.
 * @return Stored {@link DropboxFileItem} metadata.
 */
export async function saveDropboxFile(
  db: D1Database,
  bucket: R2Bucket,
  user: AuthUser,
  rawFileName: string,
  contentType: string,
  bytes: ArrayBuffer | Uint8Array | ReadableStream,
  sizeBytes: number,
  secret: string,
  now = Date.now(),
  rawPin?: string | null,
): Promise<DropboxFileItem> {
  await ensureDropboxSchema(db);
  await purgeExpiredDropboxFiles(db, bucket, now);

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error('Empty file cannot be uploaded.');
  }
  if (sizeBytes > MAX_DROPBOX_FILE_BYTES) {
    throw new Error(`File exceeds maximum 95 MiB limit (Worker HTTP 100 MB cap).`);
  }

  const cleanPin = (rawPin ?? '').trim();
  if (cleanPin && !/^\d{4,8}$/.test(cleanPin)) {
    throw new Error('PIN must be 4-8 numeric digits.');
  }
  const pinDigest = cleanPin ? await hmacHex(`pin:${cleanPin}`, secret) : null;

  const fileName = sanitizeDropboxFileName(rawFileName);
  const safeContentType = contentType.trim() || 'application/octet-stream';
  const id = crypto.randomUUID();
  const r2Key = `dropbox/${user.id}/${id}-${fileName}`;
  const expiresAtMs = now + DROPBOX_TTL_MS;

  await bucket.put(r2Key, bytes, {
    httpMetadata: {
      contentType: safeContentType,
    },
    customMetadata: {
      ownerId: user.id,
      ownerUsername: user.username,
      fileName,
      expiresAtMs: String(expiresAtMs),
    },
  });

  await db
    .prepare(
      `INSERT INTO dropbox_files
        (id, owner_id, owner_username, file_name, content_type, size_bytes, r2_key, created_at_ms, expires_at_ms, pin_code)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    )
    .bind(
      id,
      user.id,
      user.username,
      fileName,
      safeContentType,
      sizeBytes,
      r2Key,
      now,
      expiresAtMs,
      pinDigest,
    )
    .run();

  return {
    id,
    ownerId: user.id,
    ownerUsername: user.username,
    fileName,
    contentType: safeContentType,
    sizeBytes,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
    remainingSeconds: Math.ceil(DROPBOX_TTL_MS / 1000),
    downloadUrl: await buildSignedDropboxUrl(id, expiresAtMs, secret),
    hasPin: Boolean(pinDigest),
  };
}

/**
 * @brief Deletes an owned Dropbox file immediately from both R2 and D1.
 * @param db Cloudflare D1 database binding.
 * @param bucket Cloudflare R2 bucket binding.
 * @param ownerId Authenticated owner user ID.
 * @param fileId Target file UUID.
 * @return Outcome code ('deleted' | 'not_found' | 'forbidden') and removed file name if deleted.
 */
export async function deleteUserDropboxFile(
  db: D1Database,
  bucket: R2Bucket | undefined,
  ownerId: string,
  fileId: string,
): Promise<{ readonly status: 'deleted' | 'not_found' | 'forbidden'; readonly fileName?: string }> {
  await ensureDropboxSchema(db);
  const row = await db
    .prepare('SELECT id, owner_id, r2_key, file_name FROM dropbox_files WHERE id = ?1 LIMIT 1')
    .bind(fileId)
    .first<{ id: string; owner_id: string; r2_key: string; file_name: string }>();

  if (!row) return { status: 'not_found' };
  if (row.owner_id !== ownerId) return { status: 'forbidden' };

  if (bucket) {
    await bucket.delete(row.r2_key);
  }
  await db.prepare('DELETE FROM dropbox_files WHERE id = ?1').bind(fileId).run();
  return { status: 'deleted', fileName: row.file_name };
}

/**
 * @brief Authorizes and streams an unexpired Dropbox file from R2, verifying optional PIN lock and deleting expired items.
 * @param db Cloudflare D1 database binding.
 * @param bucket Cloudflare R2 bucket binding.
 * @param fileId File UUID.
 * @param expParam Query expiry timestamp when using a signed share URL.
 * @param sigParam Query HMAC signature when using a signed share URL.
 * @param authUser Authenticated user if logged in.
 * @param secret HMAC signing secret.
 * @param now Current clock timestamp in milliseconds.
 * @param pinParam Optional PIN passed via query param or header for PIN-locked files.
 * @return Structured status + R2 object/row when permitted.
 */
export async function resolveDropboxDownload(
  db: D1Database,
  bucket: R2Bucket | undefined,
  fileId: string,
  expParam: string | null,
  sigParam: string | null,
  authUser: AuthUser | null,
  secret: string,
  now = Date.now(),
  pinParam: string | null = null,
): Promise<
  | { readonly ok: false; readonly status: 401 | 403 | 404 | 410 | 503; readonly error: string }
  | { readonly ok: true; readonly row: DropboxFileRow; readonly object: R2ObjectBody }
> {
  await ensureDropboxSchema(db);
  const row = await db
    .prepare(
      `SELECT id, owner_id, owner_username, file_name, content_type, size_bytes, r2_key, created_at_ms, expires_at_ms, pin_code
       FROM dropbox_files WHERE id = ?1 LIMIT 1`,
    )
    .bind(fileId)
    .first<DropboxFileRow>();

  if (!row) {
    return { ok: false, status: 404, error: 'File not found or already deleted.' };
  }

  if (now >= row.expires_at_ms) {
    if (bucket) await bucket.delete(row.r2_key);
    await db.prepare('DELETE FROM dropbox_files WHERE id = ?1').bind(row.id).run();
    return { ok: false, status: 410, error: 'File expired after 1 hour and has been deleted.' };
  }

  const expNum = expParam ? Number(expParam) : Number.NaN;
  const sigValid =
    sigParam !== null &&
    Number.isFinite(expNum) &&
    (await verifyDropboxDownloadSig(row.id, expNum, sigParam, secret, now));

  const isOwner = authUser !== null && authUser.id === row.owner_id;
  if (!sigValid && !isOwner) {
    return {
      ok: false,
      status: authUser ? 403 : 401,
      error: authUser ? 'Forbidden: you do not own this file.' : 'Unauthorized download link.',
    };
  }

  if (row.pin_code && !isOwner) {
    const submittedPin = (pinParam ?? '').trim();
    const submittedDigest = submittedPin ? await hmacHex(`pin:${submittedPin}`, secret) : '';
    if (!submittedPin || submittedDigest !== row.pin_code) {
      return { ok: false, status: 403, error: 'PIN required or incorrect for this Dropbox link.' };
    }
  }

  if (!bucket) {
    return { ok: false, status: 503, error: 'R2 Dropbox bucket binding is unavailable.' };
  }
  const object = await bucket.get(row.r2_key);
  if (!object) {
    await db.prepare('DELETE FROM dropbox_files WHERE id = ?1').bind(row.id).run();
    return { ok: false, status: 404, error: 'Stored object missing in R2.' };
  }

  return { ok: true, row, object };
}
