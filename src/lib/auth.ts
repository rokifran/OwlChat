// Auth pola Parasti: PBKDF2 password, bearer token HMAC-sha256 24 jam,
// rate-limit login per IP.
import * as crypto from 'node:crypto';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam
const LOGIN_RATE_WINDOW_MS = 60 * 1000;
const LOGIN_RATE_MAX = 5;
const PBKDF2_ITERATIONS = 120_000;

export interface TokenPayload {
  username: string;
  userId: number;
  expiresAt: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iter = Number(parts[1]);
  const salt = parts[2] ?? '';
  const expected = parts[3] ?? '';
  const hash = crypto.pbkdf2Sync(password, salt, iter, 32, 'sha256').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET belum diset');
  return secret;
}

export function issueToken(username: string, userId: number): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = `${username}:${userId}:${expiresAt}`;
  const sig = sha256Hex(`${payload}:${authSecret()}`);
  const b64 = Buffer.from(payload, 'utf8').toString('base64');
  return { token: `${b64}.${sig}`, expiresAt };
}

export function verifyToken(token: string): TokenPayload | null {
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const b64 = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  let payload: string;
  try {
    payload = Buffer.from(b64, 'base64').toString('utf8');
  } catch {
    return null;
  }
  const expectedSig = sha256Hex(`${payload}:${authSecret()}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [username, userIdStr, expStr] = parts;
  const userId = Number(userIdStr);
  const expiresAt = Number(expStr);
  if (!username || !Number.isFinite(userId) || !Number.isFinite(expiresAt)) return null;
  if (Date.now() >= expiresAt) return null;
  return { username, userId, expiresAt };
}

// Rate-limit login per IP, in-memory.
const loginAttempts = new Map<string, number[]>();

export function checkRate(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - LOGIN_RATE_WINDOW_MS;
  const arr = (loginAttempts.get(ip) ?? []).filter((t) => t > windowStart);
  if (arr.length >= LOGIN_RATE_MAX) {
    loginAttempts.set(ip, arr);
    return false;
  }
  arr.push(now);
  loginAttempts.set(ip, arr);
  return true;
}
