import type { AuthLoginRequest, AuthRegisterRequest, AuthUser } from '../shared/types';

/**
 * @file worker/auth.ts
 * @brief Independent Cloudflare D1 authentication module using Web Crypto PBKDF2 and HMAC-SHA256 cookies.
 */

const SESSION_COOKIE_NAME = 'averoverse_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const PBKDF2_ITERATIONS = 100_000;

interface UserRow {
  id: string;
  username: string;
  email: string;
  display_name: string;
  password_hash: string;
  salt: string;
  created_at: string;
}

interface SessionPayload {
  sub: string;
  username: string;
  email: string;
  displayName: string;
  createdAt: string;
  exp: number;
}

/**
 * @brief Encodes an ArrayBuffer or Uint8Array into a lowercase hexadecimal string.
 * @param bytes Binary buffer to encode.
 * @return Hexadecimal representation.
 */
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @brief Decodes a hexadecimal string into a Uint8Array.
 * @param hex Even-length hexadecimal string.
 * @return Decoded byte array.
 */
function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * @brief Encodes a UTF-8 string into URL-safe Base64 without padding.
 * @param input Plaintext string.
 * @return Base64URL string.
 */
function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * @brief Decodes a URL-safe Base64 string into UTF-8 text.
 * @param input Base64URL string.
 * @return Decoded UTF-8 string.
 */
function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * @brief Performs constant-time string comparison to mitigate timing side-channels.
 * @param a First string.
 * @param b Second string.
 * @return True if both strings have identical length and contents.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * @brief Generates a cryptographically random 16-byte hexadecimal salt.
 * @return 32-character hex salt string.
 */
export function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/**
 * @brief Derives a PBKDF2-SHA256 password hash using Web Crypto.
 * @param password Plaintext password.
 * @param saltHex 16-byte salt encoded as hex.
 * @return Derived 32-byte key encoded as hex.
 */
export async function hashPassword(password: string, saltHex: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: fromHex(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return toHex(new Uint8Array(derived));
}

/**
 * @brief Verifies a plaintext password against a stored salt and PBKDF2 hash.
 * @param password Candidate plaintext password.
 * @param saltHex Stored hex salt.
 * @param expectedHashHex Stored hex PBKDF2 hash.
 * @return True if the password matches.
 */
export async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  const candidate = await hashPassword(password, saltHex);
  return timingSafeEqual(candidate, expectedHashHex);
}

/**
 * @brief Imports an HMAC-SHA256 signing key from the configured session secret.
 * @param secret Secret string from environment bindings.
 * @return CryptoKey suitable for sign and verify operations.
 */
async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * @brief Signs an authenticated user session into a compact HMAC-SHA256 token.
 * @param user Public AuthUser profile.
 * @param secret Signing secret.
 * @return Signed token string (`payload.signature`).
 */
export async function signSessionToken(user: AuthUser, secret: string): Promise<string> {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const key = await getHmacKey(secret);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  const sigHex = toHex(new Uint8Array(sigBuffer));
  return `${encodedPayload}.${sigHex}`;
}

/**
 * @brief Verifies an HMAC-SHA256 session token and extracts the AuthUser if valid and unexpired.
 * @param token Raw session token string.
 * @param secret Signing secret.
 * @return AuthUser or null if invalid/expired.
 */
export async function verifySessionToken(token: string, secret: string): Promise<AuthUser | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sigHex] = parts;
  if (!encodedPayload || !/^[0-9a-f]+$/i.test(sigHex)) return null;

  try {
    const key = await getHmacKey(secret);
    const expectedSig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
    if (!timingSafeEqual(toHex(new Uint8Array(expectedSig)), sigHex.toLowerCase())) {
      return null;
    }
    const parsed = JSON.parse(fromBase64Url(encodedPayload)) as SessionPayload;
    if (!parsed.sub || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      id: parsed.sub,
      username: parsed.username,
      email: parsed.email,
      displayName: parsed.displayName,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

/**
 * @brief Parses a named cookie value from the Cookie request header.
 * @param request Incoming HTTP request.
 * @param name Cookie name to look up.
 * @return Decoded cookie value or null.
 */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

/**
 * @brief Extracts a signed session token from Authorization: Bearer, URL ?token=, or session cookie.
 * @param request Incoming HTTP or WebSocket upgrade request.
 * @return Token string or null if absent.
 */
export function extractAuthToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get('token')?.trim();
    if (queryToken) return queryToken;
  } catch {
    // Ignore malformed URL
  }
  return readCookie(request, SESSION_COOKIE_NAME);
}

/**
 * @brief Builds standard CORS headers allowing browser, WebGL, and native external clients to call APIs.
 * @param request Optional incoming HTTP request used to echo Origin when credentials are allowed.
 * @return Headers dictionary with CORS directives.
 */
export function buildCorsHeaders(request?: Request): Record<string, string> {
  const origin = request?.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Guest-Id, X-File-Name, X-File-Size, X-Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

/**
 * @brief Builds a Set-Cookie header value for setting or clearing the session cookie.
 * @param token Signed token string, or empty string to clear.
 * @param isSecure Whether the request arrived over HTTPS.
 * @param maxAge Cookie max-age in seconds.
 * @return Formatted Set-Cookie header string.
 */
function buildSessionCookie(token: string, isSecure: boolean, maxAge: number): string {
  const flags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isSecure) {
    flags.push('Secure');
  }
  return flags.join('; ');
}

/**
 * @brief Maps a database UserRow to a public AuthUser DTO.
 * @param row D1 user row.
 * @return Sanitized AuthUser object.
 */
function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

/**
 * @brief Creates a JSON response with an optional Set-Cookie header.
 * @param data Serializable payload.
 * @param status HTTP status code.
 * @param setCookie Optional Set-Cookie header string.
 * @return Constructed Response.
 */
function authJson(
  data: unknown,
  status = 200,
  setCookie?: string,
  request?: Request,
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildCorsHeaders(request),
  };
  if (setCookie) {
    headers['Set-Cookie'] = setCookie;
  }
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * @brief Handles POST /api/auth/register to create an independent user account in Cloudflare D1.
 * @param request Incoming HTTP request.
 * @param db Cloudflare D1 database binding.
 * @param secret Session signing secret.
 * @return JSON response with created AuthUser and session cookie.
 */
export async function handleRegister(
  request: Request,
  db: D1Database,
  secret: string,
): Promise<Response> {
  let body: AuthRegisterRequest;
  try {
    body = (await request.json()) as AuthRegisterRequest;
  } catch {
    return authJson({ error: 'Invalid JSON request body.' }, 400, undefined, request);
  }

  const username = (body.username ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const displayName = (body.displayName ?? username).trim() || username;
  const password = body.password ?? '';

  if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username)) {
    return authJson(
      { error: 'Username must be 3-24 characters (letters, numbers, _, -).' },
      400,
      undefined,
      request,
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authJson({ error: 'Please provide a valid email address.' }, 400, undefined, request);
  }
  if (password.length < 6) {
    return authJson({ error: 'Password must be at least 6 characters.' }, 400, undefined, request);
  }

  const existing = await db
    .prepare('SELECT id FROM users WHERE username = ?1 OR email = ?2 LIMIT 1')
    .bind(username, email)
    .first<{ id: string }>();

  if (existing) {
    return authJson({ error: 'Username or email is already registered.' }, 409, undefined, request);
  }

  const id = crypto.randomUUID();
  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);
  const createdAt = new Date().toISOString();

  await db
    .prepare(
      'INSERT INTO users (id, username, email, display_name, password_hash, salt, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    )
    .bind(id, username, email, displayName, passwordHash, salt, createdAt)
    .run();

  const user: AuthUser = { id, username, email, displayName, createdAt };
  const token = await signSessionToken(user, secret);
  const isSecure = new URL(request.url).protocol === 'https:';

  return authJson(
    { user, token },
    201,
    buildSessionCookie(token, isSecure, SESSION_TTL_SECONDS),
    request,
  );
}

/**
 * @brief Handles POST /api/auth/login against Cloudflare D1 user records.
 * @param request Incoming HTTP request.
 * @param db Cloudflare D1 database binding.
 * @param secret Session signing secret.
 * @return JSON response with authenticated AuthUser and session cookie.
 */
export async function handleLogin(
  request: Request,
  db: D1Database,
  secret: string,
): Promise<Response> {
  let body: AuthLoginRequest;
  try {
    body = (await request.json()) as AuthLoginRequest;
  } catch {
    return authJson({ error: 'Invalid JSON request body.' }, 400, undefined, request);
  }

  const identifier = (body.identifier ?? '').trim();
  const password = body.password ?? '';

  if (!identifier || !password) {
    return authJson({ error: 'Username/email and password are required.' }, 400, undefined, request);
  }

  const row = await db
    .prepare(
      'SELECT id, username, email, display_name, password_hash, salt, created_at FROM users WHERE username = ?1 OR email = ?2 LIMIT 1',
    )
    .bind(identifier, identifier.toLowerCase())
    .first<UserRow>();

  if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
    return authJson({ error: 'Invalid username/email or password.' }, 401, undefined, request);
  }

  const user = toAuthUser(row);
  const token = await signSessionToken(user, secret);
  const isSecure = new URL(request.url).protocol === 'https:';

  return authJson(
    { user, token },
    200,
    buildSessionCookie(token, isSecure, SESSION_TTL_SECONDS),
    request,
  );
}

/**
 * @brief Handles POST /api/auth/logout by clearing the session cookie.
 * @param request Incoming HTTP request.
 * @return JSON response with user: null.
 */
export function handleLogout(request: Request): Response {
  const isSecure = new URL(request.url).protocol === 'https:';
  return authJson({ user: null }, 200, buildSessionCookie('', isSecure, 0), request);
}

/**
 * @brief Handles GET /api/auth/me by validating Bearer token, query token, or session cookie.
 * @param request Incoming HTTP request.
 * @param secret Session signing secret.
 * @return JSON response with current AuthUser or null.
 */
export async function handleAuthMe(request: Request, secret: string): Promise<Response> {
  const token = extractAuthToken(request);
  if (!token) {
    return authJson({ user: null }, 200, undefined, request);
  }
  const user = await verifySessionToken(token, secret);
  return authJson({ user }, 200, undefined, request);
}
