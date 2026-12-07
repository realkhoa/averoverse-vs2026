import { generateSalt, hashPassword, verifyPassword } from './auth';

/**
 * @file worker/chatRooms.ts
 * @brief Persistent chat room password hashing, access token verification,
 *        and runtime schema backfill for Cloudflare D1.
 * @details Uses PBKDF2-SHA256 room password hashes plus HMAC-SHA256 room access tokens
 *          without altering SQL files in `migrations/`. On first initialization per D1 database,
 *          adds password columns and sets existing unprotected rooms to `123456`.
 */

/** @brief Default password applied during one-time backfill to all pre-existing chat rooms. */
export const EXISTING_ROOMS_DEFAULT_PASSWORD = '123456';

/** @brief Idempotent migration marker recorded in `chat_room_migrations` after backfill completes. */
export const EXISTING_ROOMS_PASSWORD_MIGRATION_ID = 'set-existing-rooms-pass-123456';

/** @brief Maximum allowed character length for a custom chat room password. */
export const MAX_CHAT_ROOM_PASSWORD_LENGTH = 64;

const ROOM_ACCESS_TTL_SECONDS = 60 * 60 * 24;

/** @brief Signed payload embedded inside a per-room WebSocket access token. */
interface RoomAccessPayload {
  roomId: string;
  exp: number;
}

/** @brief Tracks D1 bindings already migrated in this Worker isolate. */
const initializedChatDbs = new WeakSet<D1Database>();

/**
 * @brief Encodes a binary buffer into a lowercase hexadecimal string.
 * @param bytes Binary byte array to encode.
 * @return Lowercase hexadecimal string.
 */
function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * @brief Encodes a UTF-8 string into URL-safe Base64 without padding.
 * @param input Plaintext UTF-8 string.
 * @return Base64URL-encoded string.
 */
function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * @brief Decodes a URL-safe Base64 string back into UTF-8 text.
 * @param input Base64URL-encoded payload segment.
 * @return Decoded UTF-8 plaintext string.
 */
function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * @brief Performs constant-time equality comparison between two strings.
 * @param a First string to compare.
 * @param b Second string to compare.
 * @return True if both strings match identically.
 */
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * @brief Imports an HMAC-SHA256 CryptoKey derived from the Worker session secret.
 * @param secret Server signing secret string.
 * @return Imported HMAC CryptoKey.
 */
async function importRoomHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * @brief Ensures D1 `chat_rooms` supports password columns and backfills pre-existing rooms to `123456` once.
 * @param db Cloudflare D1Database binding.
 */
export async function ensureChatRoomsSchema(db: D1Database): Promise<void> {
  if (initializedChatDbs.has(db)) return;

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS chat_rooms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        password_hash TEXT,
        password_salt TEXT
      )`,
    )
    .run();

  try {
    await db.prepare('ALTER TABLE chat_rooms ADD COLUMN password_hash TEXT').run();
  } catch {
    // Column already exists on pre-existing D1 table
  }
  try {
    await db.prepare('ALTER TABLE chat_rooms ADD COLUMN password_salt TEXT').run();
  } catch {
    // Column already exists on pre-existing D1 table
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS chat_room_migrations (
        migration_id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )`,
    )
    .run();

  const applied = await db
    .prepare('SELECT migration_id FROM chat_room_migrations WHERE migration_id = ?1 LIMIT 1')
    .bind(EXISTING_ROOMS_PASSWORD_MIGRATION_ID)
    .first<{ migration_id: string }>();

  if (!applied) {
    const salt = generateSalt();
    const hash = await hashPassword(EXISTING_ROOMS_DEFAULT_PASSWORD, salt);
    await db
      .prepare(
        "UPDATE chat_rooms SET password_hash = ?1, password_salt = ?2 WHERE password_hash IS NULL OR password_hash = ''",
      )
      .bind(hash, salt)
      .run();
    await db
      .prepare('INSERT OR IGNORE INTO chat_room_migrations (migration_id, applied_at) VALUES (?1, ?2)')
      .bind(EXISTING_ROOMS_PASSWORD_MIGRATION_ID, new Date().toISOString())
      .run();
  }

  initializedChatDbs.add(db);
}

/**
 * @brief Generates a fresh cryptographic salt and PBKDF2-SHA256 hash for a chat room password.
 * @param password Non-empty plaintext room password.
 * @return Object containing hexadecimal `hash` and `salt`.
 */
export async function hashChatRoomPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = generateSalt();
  const hash = await hashPassword(password, salt);
  return { hash, salt };
}

/**
 * @brief Verifies a candidate room password against a stored PBKDF2 salt and hash.
 * @param password Candidate plaintext password entered by a user.
 * @param salt Stored hexadecimal salt from `chat_rooms.password_salt`.
 * @param expectedHash Stored hexadecimal PBKDF2 hash from `chat_rooms.password_hash`.
 * @return True if the password matches identically.
 */
export async function verifyChatRoomPassword(
  password: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  return verifyPassword(password, salt, expectedHash);
}

/**
 * @brief Signs a scoped 24-hour HMAC-SHA256 token granting WebSocket access to a specific chat room.
 * @param roomId Canonical room identifier slug.
 * @param secret Server signing secret.
 * @return Signed room access token formatted as `payload.signature`.
 */
export async function signChatRoomAccessToken(roomId: string, secret: string): Promise<string> {
  const payload: RoomAccessPayload = {
    roomId,
    exp: Math.floor(Date.now() / 1000) + ROOM_ACCESS_TTL_SECONDS,
  };
  const encodedPayload = encodeBase64Url(JSON.stringify(payload));
  const key = await importRoomHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  return `${encodedPayload}.${bytesToHex(new Uint8Array(sigBuf))}`;
}

/**
 * @brief Verifies a room access token against the target room ID, HMAC signature, and expiry timestamp.
 * @param token Candidate room access token from URL query string.
 * @param expectedRoomId Target room slug requested by the WebSocket client.
 * @param secret Server signing secret.
 * @return True when signature, expiry, and `roomId` scope all match.
 */
export async function verifyChatRoomAccessToken(
  token: string,
  expectedRoomId: string,
  secret: string,
): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, sigHex] = parts;
  if (!encodedPayload || !/^[0-9a-f]+$/i.test(sigHex ?? '')) return false;

  try {
    const key = await importRoomHmacKey(secret);
    const expectedSig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
    if (!constantTimeEquals(bytesToHex(new Uint8Array(expectedSig)), sigHex!.toLowerCase())) {
      return false;
    }
    const parsed = JSON.parse(decodeBase64Url(encodedPayload)) as RoomAccessPayload;
    if (!parsed.roomId || parsed.roomId !== expectedRoomId) return false;
    return parsed.exp >= Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
